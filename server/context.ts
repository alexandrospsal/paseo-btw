import type { PluginHandlerContext } from "@getpaseo/plugin/server";

type PaseoApi = PluginHandlerContext["paseo"];

const TIMELINE_PAGE = 200;
/**
 * Safety ceiling, not a window: about 150k tokens, so the whole session is sent unless it could
 * not fit the side agent's own context. Past it the oldest messages are dropped and the answer
 * is marked as trimmed.
 */
const MAX_TOTAL_CHARS = 600_000;

export interface MainContext {
  /** Every user, assistant and agent-to-agent message newer than `afterSeq`, oldest first, in full. */
  text: string;
  /** Highest timeline sequence number read; pass it back as `afterSeq` for the next question. */
  lastSeq: number;
  /** True when the session exceeded the ceiling and its oldest messages were left out. */
  trimmed: boolean;
}

type TimelineItem = Awaited<
  ReturnType<ReturnType<PaseoApi["agents"]["ref"]>["timeline"]["refetch"]>
>["entries"][number]["item"];

function render(item: TimelineItem): string | null {
  let role: string;
  let text: string;
  if (item.type === "user_message") {
    [role, text] = ["User", item.text];
  } else if (item.type === "assistant_message") {
    [role, text] = ["Assistant", item.text];
  } else if (item.type === "tool_call" && item.agentMessage) {
    // a prompt or report that another agent sent to the main agent
    [role, text] = [
      `Agent "${item.agentMessage.sender.title ?? "unnamed"}"`,
      item.agentMessage.text,
    ];
  } else {
    return null;
  }
  return text.trim() ? `${role}: ${text.trim()}` : null;
}

/**
 * Reads the main agent's whole conversation newer than `afterSeq`, paging back through the
 * timeline from its end. Read-only: nothing is written to the main agent.
 */
export async function readMainContext(
  paseo: PaseoApi,
  agentId: string,
  afterSeq: number,
  pageSize: number = TIMELINE_PAGE,
): Promise<MainContext> {
  const timeline = paseo.agents.ref(agentId).timeline;
  const newestFirst: string[] = [];
  let lastSeq = afterSeq;
  let total = 0;
  let trimmed = false;
  let page = await timeline.refetch({ direction: "tail", limit: pageSize });
  paging: for (;;) {
    for (let i = page.entries.length - 1; i >= 0; i -= 1) {
      const entry = page.entries[i];
      if (entry.seqEnd <= afterSeq) break paging;
      lastSeq = Math.max(lastSeq, entry.seqEnd);
      const message = render(entry.item);
      if (!message) continue;
      if (total + message.length > MAX_TOTAL_CHARS && newestFirst.length > 0) {
        trimmed = true;
        break paging;
      }
      total += message.length;
      newestFirst.push(message);
    }
    if (!page.hasOlder || !page.startCursor || page.entries.length === 0) break;
    page = await timeline.refetch({
      direction: "before",
      cursor: page.startCursor,
      limit: pageSize,
    });
  }
  return { text: newestFirst.reverse().join("\n\n"), lastSeq, trimmed };
}

export const SIDE_SYSTEM_PROMPT = [
  'You answer quick side questions ("by the way" questions) about another agent\'s coding session.',
  "You receive that session's conversation as context, then the user's question.",
  "Answer in text only: do not call tools, read or write files, run commands, or make plans.",
  "Be direct and brief. If the context does not contain the answer, say so instead of guessing.",
].join(" ");

export function firstPrompt(context: MainContext, question: string): string {
  const omitted = context.trimmed
    ? "(The session is too long to include in full; its oldest messages are omitted.)\n\n"
    : "";
  const block = context.text
    ? `The main session's conversation so far:\n\n<main_session>\n${omitted}${context.text}\n</main_session>`
    : "The main session has no conversation yet; answer from the question alone.";
  return `${block}\n\nSide question:\n\n<question>\n${question}\n</question>\n\nAnswer in text only. Do not use tools.`;
}

export function followUpPrompt(context: MainContext, question: string): string {
  const block = context.text
    ? `The main session has continued since the last side question:\n\n<main_session_update>\n${context.text}\n</main_session_update>\n\n`
    : "";
  return `${block}Side question:\n\n<question>\n${question}\n</question>\n\nAnswer in text only. Do not use tools.`;
}
