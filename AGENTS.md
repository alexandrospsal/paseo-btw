# Project instructions

## How we work here

- What to build: `docs/SPEC.md`. What to do next: the first unticked task in `docs/TASKS.md`.
- One task at a time, committed straight to `main` (a branch only for big or risky changes). Write the tests first, then the code.
- `./check` must pass before you commit. Never skip it or the git hooks (`--no-verify`).
- Never weaken, skip or delete a test to make it pass. If a test looks wrong, ask.
- If the spec is unclear or wrong, say so and propose a change to `docs/SPEC.md`; do not guess silently.
- After a source change, run `paseo plugin reload btw` and make sure `paseo plugin ls btw` shows `running`. Never restart the daemon to load changes.

## Rules

- Always send the full session as context to the side agent, never only the last N messages.
- The model and effort of side questions default to the main chat's (inherit).
- Do not add or change files under `.github/workflows/`. The `gh` token has no `workflow` scope on purpose, so GitHub rejects any push that contains such a commit.

## Known pitfalls

<!-- One line per mistake an agent made more than once. -->
