# Specification

## Purpose

A Paseo plugin for one user (Alex) that adds `/btw <question>`: a quick side question about the agent session he is in, answered in a panel beside the chat while the agent keeps working. It exists so that a clarifying question does not interrupt the agent or grow its conversation.

It works when a side question about something said earlier in the session is answered correctly in the btw panel, and the main agent's conversation is the same before and after.

## Scope

Built in the first version:

- `/btw <question>` in an agent's composer asks and opens the btw panel. `/btw` alone opens the panel.
- The panel lists the side questions of that agent with Markdown answers, has an input for follow-ups, Copy on each answer, and Clear.
- A Command Center item opens the panel.
- The answer comes from a hidden side agent that is given the main session's conversation.
- Model and Effort pickers in the panel, both defaulting to "Same as main chat".

Planned next, in `docs/TASKS.md`:

- Side questions and answers survive a plugin reload and a daemon restart.
- A compact line per tool call (tool name and target, not the output) in the context.
- The context ceiling follows the picked model's context window.
- Publishing to the Paseo plugin registry.

Not built:

- A different provider for the side agent than the main chat's.
- Tool output, file contents, or reasoning in the context.
- A side agent that uses tools or changes files.
- A separate `/btw` skill. The plugin's slash command is the only entry point.

## Behavior

**Stack.** TypeScript, as a Paseo plugin (`@getpaseo/plugin`, Paseo 0.18.2 or later on the daemon and the app). Client code is React Native and must run on desktop, web, iOS and Android. Server code runs in a daemon subprocess. `./check` runs Prettier, ESLint, `tsc` and Vitest. The plugin talks only to the Paseo daemon through the plugin SDK; it opens no network connections and reads no files of its own.

**Asking.** A question is 1 to 8,000 characters after trimming. `btw.ask` returns at once; the answer arrives on the `btw.watch` subscription, which sends the full question list on subscribe and on each change. Questions asked while one is running are answered in order. At most 50 questions are kept per agent; the oldest finished one is dropped first.

**Context.** The first side question sends every user, assistant and agent-to-agent message of the main session, each in full, oldest first, read by paging back through the main agent's timeline. A follow-up sends only the messages newer than the previous side question. If the text exceeds 600,000 characters, the oldest messages are dropped, the side agent is told so, and the answer is marked "oldest context trimmed".

**Side agent.** One per main agent, created on the first question in the main agent's workspace: a background agent with no parent, label `btw=side`, the provider's plan or read-only mode when it has one, and a system prompt that asks for text-only answers. Follow-ups go to the same side agent, so it remembers earlier side questions. It is archived on Clear, on an error, and when the plugin stops.

**Model and effort.** Each defaults to the main chat's and follows it when it changes. A pick is saved on the main agent as metadata (`btw.model`, `btw.effort`) and applies to `/btw` and to the panel. The pickers list the models of the main chat's provider and the efforts of the model in effect. An effort that the model in effect does not offer, picked or inherited, falls back to that model's default. Changing the model or effort in effect starts a new side agent, which is sent the whole session again.

**Failures.**

| Situation                                 | Result                                                                                                          |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| The main agent no longer exists           | The question ends as an error with a message                                                                    |
| The answer takes longer than four minutes | Error "The answer timed out"; the side agent is archived                                                        |
| The side agent asks for a tool permission | Any text it wrote is kept as the answer, otherwise an error; the side agent is archived                         |
| The side agent stops with an error        | The question shows the provider's error; the side agent is archived                                             |
| Clear while an answer is running          | The list empties at once and the running answer is discarded                                                    |
| The plugin reloads or the daemon restarts | Side questions are lost (until the "keep history" task); side agents are archived on reload, the picks are kept |
| The subscription drops                    | The panel header shows "Disconnected" with the error                                                            |

## Invariants

| ID  | Property                                                                                                                                                                                                  | Test                                             |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| I1  | Main chat untouched: a side question never sends a message to the main agent and never appends to its timeline. The only write to the main agent is the `btw.model` and `btw.effort` metadata.            | `server/threads.test.ts`: "main chat untouched"  |
| I2  | Full context: the first side question sends every message of the main session in full, never a last-N window. The only exception is the 600,000 character ceiling, and then the answer is marked trimmed. | `server/context.test.ts`: "full context"         |
| I3  | Inherit by default: with nothing picked, the side agent runs on the main chat's model and effort.                                                                                                         | `server/threads.test.ts`: "inherit by default"   |
| I4  | Side agent is hidden: it is created as a background agent with no parent.                                                                                                                                 | `server/threads.test.ts`: "side agent is hidden" |
