import type { PluginHandlerContext } from "@getpaseo/plugin/server";

type PaseoApi = PluginHandlerContext["paseo"];

const TIMELINE_PAGE = 200;
const MAX_MESSAGES = 30;
const MAX_CHARS_PER_MESSAGE = 4000;
const MAX_TOTAL_CHARS = 40_000;

export interface MainContext {
  /** Rendered user, assistant and agent-to-agent messages, oldest first. Empty when there is nothing new. */
  text: string;
  /** Highest timeline sequence number read; pass it back as `afterSeq` for the next question. */
  lastSeq: number;
}

function truncate(text: string, max: number): string {
  const clean = text.trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}…`;
}

/**
 * Reads the main agent's recent conversation messages newer than `afterSeq`.
 * Read-only: nothing is written to the main agent.
 */
export async function readMainContext(
  paseo: PaseoApi,
  agentId: string,
  afterSeq: number,
): Promise<MainContext> {
  const page = await paseo.agents
    .ref(agentId)
    .timeline.refetch({ direction: "tail", limit: TIMELINE_PAGE });
  let lastSeq = afterSeq;
  const messages: string[] = [];
  for (const entry of page.entries) {
    if (entry.seqEnd <= afterSeq) continue;
    lastSeq = Math.max(lastSeq, entry.seqEnd);
    const item = entry.item;
    let role: string;
    let text: string;
    if (item.type === "user_message") {
      [role, text] = ["User", item.text];
    } else if (item.type === "assistant_message") {
      [role, text] = ["Assistant", item.text];
    } else if (item.type === "tool_call" && item.agentMessage) {
      // a prompt or report that another agent sent to the main agent
      [role, text] = [`Agent "${item.agentMessage.sender.title ?? "unnamed"}"`, item.agentMessage.text];
    } else {
      continue;
    }
    if (!text.trim()) continue;
    messages.push(`${role}: ${truncate(text, MAX_CHARS_PER_MESSAGE)}`);
  }
  // keep the newest messages that fit the budget
  const kept: string[] = [];
  let total = 0;
  for (let i = messages.length - 1; i >= 0 && kept.length < MAX_MESSAGES; i -= 1) {
    if (total + messages[i].length > MAX_TOTAL_CHARS && kept.length > 0) break;
    total += messages[i].length;
    kept.unshift(messages[i]);
  }
  return { text: kept.join("\n\n"), lastSeq };
}

export const SIDE_SYSTEM_PROMPT = [
  "You answer quick side questions (\"by the way\" questions) about another agent's coding session.",
  "You receive excerpts of that session's conversation as context, then the user's question.",
  "Answer in text only: do not call tools, read or write files, run commands, or make plans.",
  "Be direct and brief. If the context does not contain the answer, say so instead of guessing.",
].join(" ");

export function firstPrompt(context: string, question: string): string {
  const block = context
    ? `Recent conversation in the main session:\n\n<main_session>\n${context}\n</main_session>`
    : "The main session has no conversation yet; answer from the question alone.";
  return `${block}\n\nSide question:\n\n<question>\n${question}\n</question>\n\nAnswer in text only. Do not use tools.`;
}

export function followUpPrompt(newContext: string, question: string): string {
  const block = newContext
    ? `The main session has continued since the last side question:\n\n<main_session_update>\n${newContext}\n</main_session_update>\n\n`
    : "";
  return `${block}Side question:\n\n<question>\n${question}\n</question>\n\nAnswer in text only. Do not use tools.`;
}
