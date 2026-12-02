import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { type BtwQuestion, EFFORT_KEY, MODEL_KEY } from "../shared/contracts";
import {
  SIDE_SYSTEM_PROMPT,
  firstPrompt,
  followUpPrompt,
  readMainContext,
} from "./context";

type PaseoApi = PluginHandlerContext["paseo"];
type AgentHandle = ReturnType<PaseoApi["agents"]["ref"]>;
type TurnResult = Awaited<ReturnType<AgentHandle["waitForFinish"]>>;
type Listener = (questions: BtwQuestion[]) => void;

const ANSWER_TIMEOUT_MS = 4 * 60_000;
const POLL_MS = 700;
const MAX_QUESTIONS = 50;
const TITLE_MAX = 60;

/** One main agent's side conversation. The side agent keeps the Q&A history between questions. */
interface Thread {
  mainAgentId: string;
  questions: BtwQuestion[];
  listeners: Set<Listener>;
  /** Serializes questions: each one waits for the one before it. */
  tail: Promise<void>;
  side: { id: string; provider: string; model: string; effort: string } | null;
  /** Main-session timeline position already given to the side agent. */
  contextSeq: number;
  /** Bumped by clear, so a question that is still running cannot write into the new state. */
  generation: number;
}

const threads = new Map<string, Thread>();
let lastPaseo: PaseoApi | null = null;
let nextId = 0;

function thread(mainAgentId: string): Thread {
  let found = threads.get(mainAgentId);
  if (!found) {
    found = {
      mainAgentId,
      questions: [],
      listeners: new Set(),
      tail: Promise.resolve(),
      side: null,
      contextSeq: 0,
      generation: 0,
    };
    threads.set(mainAgentId, found);
  }
  return found;
}

function notify(t: Thread): void {
  const snapshot = t.questions.map((question) => ({ ...question }));
  for (const listener of t.listeners) listener(snapshot);
}

export function watch(mainAgentId: string, listener: Listener): () => void {
  const t = thread(mainAgentId);
  t.listeners.add(listener);
  listener(t.questions.map((question) => ({ ...question })));
  return () => {
    t.listeners.delete(listener);
  };
}

export function ask(paseo: PaseoApi, mainAgentId: string, question: string): string {
  lastPaseo = paseo;
  const t = thread(mainAgentId);
  const entry: BtwQuestion = {
    id: `q${Date.now().toString(36)}${(nextId += 1)}`,
    question,
    answer: "",
    status: "running",
    error: null,
    model: null,
    effort: null,
    contextTrimmed: false,
    startedAt: Date.now(),
    finishedAt: null,
  };
  t.questions.push(entry);
  if (t.questions.length > MAX_QUESTIONS) {
    const drop = t.questions.findIndex((candidate) => candidate.status !== "running");
    if (drop !== -1) t.questions.splice(drop, 1);
  }
  notify(t);
  const generation = t.generation;
  t.tail = t.tail.then(() => answer(paseo, t, entry, generation));
  return entry.id;
}

export async function clear(paseo: PaseoApi, mainAgentId: string): Promise<number> {
  const t = threads.get(mainAgentId);
  if (!t) return 0;
  const cleared = t.questions.length;
  const side = t.side;
  t.generation += 1;
  t.questions = [];
  t.side = null;
  t.contextSeq = 0;
  notify(t);
  if (side) await archive(paseo, side.id);
  return cleared;
}

/** Archives every side agent. Called when the plugin stops, because the state is in memory. */
export async function shutdown(): Promise<void> {
  const paseo = lastPaseo;
  const ids = [...threads.values()].flatMap((t) => (t.side ? [t.side.id] : []));
  threads.clear();
  if (!paseo) return;
  await Promise.all(ids.map((id) => archive(paseo, id)));
}

async function archive(paseo: PaseoApi, sideAgentId: string): Promise<void> {
  try {
    await paseo.agents.ref(sideAgentId).archive();
  } catch (error) {
    console.error("[btw] could not archive side agent", sideAgentId, error);
  }
}

function title(question: string): string {
  const oneLine = question.replace(/\s+/g, " ").trim();
  return `btw: ${oneLine.length <= TITLE_MAX ? oneLine : `${oneLine.slice(0, TITLE_MAX)}…`}`;
}

/** A plan or read-only mode keeps the side agent from changing files; undefined when the provider has none. */
async function readOnlyMode(paseo: PaseoApi, provider: string): Promise<string | undefined> {
  try {
    const { modes } = await paseo.providers.listModes(provider);
    return (modes ?? []).find((mode) => /plan|read/i.test(`${mode.id} ${mode.label}`))?.id;
  } catch {
    return undefined;
  }
}

function chosen(metadata: Record<string, unknown> | null | undefined, key: string): string | null {
  const value = metadata?.[key];
  return typeof value === "string" && value ? value : null;
}

/**
 * The effort to run `model` with: `wanted` when the model offers it, else none, which leaves the
 * model on its own default. An inherited effort can be one the chosen model does not have.
 */
async function supportedEffort(
  paseo: PaseoApi,
  provider: string,
  model: string,
  wanted: string | null,
): Promise<string> {
  if (!wanted) return "";
  try {
    const { models } = await paseo.providers.listModels(provider);
    const found = (models ?? []).find(
      (candidate) => candidate.id === model || candidate.aliases?.includes(model),
    );
    if (!found) return wanted; // unknown model: let the provider decide
    return found.thinkingOptions?.some((option) => option.id === wanted) ? wanted : "";
  } catch {
    return wanted;
  }
}

/** The assistant text after the side agent's latest user message. */
async function readAnswer(side: AgentHandle): Promise<string | null> {
  try {
    const page = await side.timeline.refetch({ direction: "tail", limit: 60 });
    let texts: string[] = [];
    for (const entry of page.entries) {
      if (entry.item.type === "user_message") texts = [];
      else if (entry.item.type === "assistant_message") texts.push(entry.item.text);
    }
    return texts.join("\n\n");
  } catch {
    return null; // transient; the next poll retries
  }
}

async function answer(
  paseo: PaseoApi,
  t: Thread,
  entry: BtwQuestion,
  generation: number,
): Promise<void> {
  const live = () => t.generation === generation;
  let sideId: string | null = null;
  let keepSide = false;
  try {
    const main = (await paseo.agents.ref(t.mainAgentId).refresh())?.agent;
    if (!main) throw new Error("The main agent no longer exists.");
    const provider = main.provider;
    // the model and effort picked in the panel, else the main chat's own
    const model = chosen(main.metadata, MODEL_KEY) ?? main.model ?? "";
    const effort = await supportedEffort(
      paseo,
      provider,
      model,
      chosen(main.metadata, EFFORT_KEY) ?? main.thinkingOptionId ?? null,
    );
    entry.model = model || null;
    entry.effort = effort || null;

    if (
      t.side &&
      (t.side.provider !== provider || t.side.model !== model || t.side.effort !== effort)
    ) {
      // the model or effort changed: start a fresh side agent, which gets the session again
      void archive(paseo, t.side.id);
      t.side = null;
      t.contextSeq = 0;
    }

    const context = await readMainContext(paseo, t.mainAgentId, t.contextSeq);
    if (!live()) return;
    entry.contextTrimmed = context.trimmed;

    let side: AgentHandle;
    let turn: Promise<TurnResult>;
    if (t.side) {
      side = paseo.agents.ref(t.side.id);
      turn = side.run(followUpPrompt(context, entry.question), {
        timeoutMs: ANSWER_TIMEOUT_MS,
      });
    } else {
      const modeId = await readOnlyMode(paseo, provider);
      const options = {
        config: {
          provider: model ? `${provider}/${model}` : provider,
          systemPrompt: SIDE_SYSTEM_PROMPT,
          ...(modeId ? { modeId } : {}),
          ...(effort ? { thinkingOptionId: effort } : {}),
        },
        title: title(entry.question),
        prompt: firstPrompt(context, entry.question),
        // hidden from tabs, lists and notifications; no `parent`, so the main agent never hears of it
        background: true,
        labels: { btw: "side" },
      };
      side = main.workspaceId
        ? await paseo.workspaces.ref(main.workspaceId).agents.create(options)
        : await paseo.agents.create({ ...options, cwd: main.cwd });
      if (!live()) {
        void archive(paseo, side.id);
        return;
      }
      t.side = { id: side.id, provider, model, effort };
      turn = side.waitForFinish(ANSWER_TIMEOUT_MS);
    }
    sideId = side.id;
    t.contextSeq = context.lastSeq;

    const poll = setInterval(() => {
      void readAnswer(side).then((text) => {
        if (text && live() && entry.status === "running" && text !== entry.answer) {
          entry.answer = text;
          notify(t);
        }
      });
    }, POLL_MS);
    let result: TurnResult;
    try {
      result = await turn;
    } finally {
      clearInterval(poll);
    }
    if (!live()) return;

    const finalText = (await readAnswer(side)) || result.lastMessage || entry.answer;
    entry.answer = finalText;
    if (result.status === "idle") {
      entry.status = "done";
      keepSide = true;
    } else if (result.status === "permission") {
      // the side agent tried to use a tool; keep what it wrote and retire it
      entry.status = finalText.trim() ? "done" : "error";
      entry.error = finalText.trim()
        ? null
        : "The side agent asked for a tool permission instead of answering. Ask again.";
    } else if (result.status === "timeout") {
      entry.status = "error";
      entry.error = "The answer timed out.";
    } else {
      entry.status = "error";
      entry.error = result.error ?? "The side agent stopped with an error.";
    }
  } catch (error) {
    if (!live()) return;
    console.error("[btw] question failed", entry.id, error);
    entry.status = "error";
    entry.error = error instanceof Error ? error.message : String(error);
  } finally {
    if (live()) {
      if (!keepSide && sideId && t.side?.id === sideId) {
        t.side = null;
        t.contextSeq = 0;
        void archive(paseo, sideId);
      }
      entry.finishedAt = Date.now();
      notify(t);
    }
  }
}
