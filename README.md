# btw for Paseo

A [Paseo](https://paseo.sh) plugin that adds `/btw <question>`: a side question about the current agent session, answered in its own panel while the agent keeps working. Nothing is written to the main conversation.

See [OVERVIEW.md](OVERVIEW.md) for what it does and its limits. The specification is in [docs/SPEC.md](docs/SPEC.md) and the task list in [docs/TASKS.md](docs/TASKS.md).

## Layout

| Path                  | Role                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------- |
| `index.client.tsx`    | Registers the `/btw` slash command, the btw agent panel, and a Command Center item    |
| `client/panel.tsx`    | The panel: question list, streamed Markdown answers, follow-up input                  |
| `client/picker.tsx`   | The pill-and-modal picker used for model and effort                                   |
| `index.server.ts`     | RPC and subscription handlers                                                         |
| `server/threads.ts`   | One side conversation per main agent: queueing, the hidden side agent, answer polling |
| `server/context.ts`   | Reads the main session's timeline and builds the prompts                              |
| `shared/contracts.ts` | `btw.ask`, `btw.clear`, and the `btw.watch` subscription                              |

## Develop

```bash
npm install
./check                       # Prettier, ESLint, tsc, Vitest
paseo plugin install "$PWD"   # once
paseo plugin reload btw       # after each edit
paseo plugin logs btw
```

Requires Paseo 0.18.2 or later on both the daemon and the app.

The idea follows [Moyf/paseo-sidechat](https://github.com/Moyf/paseo-sidechat); the code is written independently.
