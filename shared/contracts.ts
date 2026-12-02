import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const MAX_QUESTION_CHARS = 8000;

/**
 * Main-agent metadata keys holding the model and effort chosen for its side questions.
 * A missing key means "same as the main chat".
 */
export const MODEL_KEY = "btw.model";
export const EFFORT_KEY = "btw.effort";

export const btwQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  status: z.enum(["running", "done", "error"]),
  error: z.string().nullable(),
  model: z.string().nullable(),
  /** The thinking option the answer ran with; null when the model has none or used its default. */
  effort: z.string().nullable(),
  /** The session was too long to send whole; its oldest messages were left out. */
  contextTrimmed: z.boolean(),
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
});
export type BtwQuestion = z.infer<typeof btwQuestionSchema>;

const agentInput = z.object({ agentId: z.string().min(1) });

/** Asks a side question about the agent's session. Returns at once; the answer arrives on `btwWatch`. */
export const btwAsk = defineRpc({
  name: "btw.ask",
  input: agentInput.extend({ question: z.string().trim().min(1).max(MAX_QUESTION_CHARS) }),
  output: z.object({ questionId: z.string() }),
});

/** Drops the agent's side questions and archives its side agent. */
export const btwClear = defineRpc({
  name: "btw.clear",
  input: agentInput,
  output: z.object({ cleared: z.number() }),
});

/** The agent's side questions: the current list on subscribe, then the full list on each change. */
export const btwWatch = defineSubscription({
  name: "btw.watch",
  input: agentInput,
  event: z.object({ questions: z.array(btwQuestionSchema) }),
});
