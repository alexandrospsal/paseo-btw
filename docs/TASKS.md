# Tasks

Small slices in build order. Each leaves the project runnable. Tick when done.

- [x] T0: first version — acceptance: `/btw`, the panel, full-session context, and the model and effort pickers work as `docs/SPEC.md` describes (built before this task list; checked end to end against a live daemon, no automated tests)
- [ ] T1: invariant tests — acceptance: one test per row of the Invariants table, each seen failing once; the plugin still loads with the test files in place
- [ ] T2: keep history — acceptance: after `paseo plugin reload btw` and after a daemon restart, the panel shows the earlier side questions and answers, and a follow-up still gets an answer
- [ ] T3: tool calls in context — acceptance: the context has one line per tool call of the main session with the tool name and its target, and no tool output
- [ ] T4: ceiling from the model — acceptance: the context ceiling is derived from the context window of the model in effect, with the current 600,000 characters as the fallback when the window is unknown
- [ ] T5: publish to the registry — acceptance: the repo has a licence, an icon and a screenshot, and the plugin is submitted to the Paseo plugin registry
