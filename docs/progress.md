# Progress log

Newest first. One line per working session: what changed, what's next.

- 2026-11-28: Build system built on branch `claude/project-thread-fbffhb` (stacked on `m2-chat`, PR #9): reviewer subagent, `scripts/run-milestone.sh`, `docs/runner-prompt.md`, features-file and fix-commit guards in `check.sh` and CI, advisory PR review workflow (needs a repo secret), no-band-aid rule, steward skill, plan rewritten. F3 got its missing test. Not done: branch rule on `main`, real-key evals for F5 and F7, proof the hooks fire in an interactive session. Next: Vikram merges PR #8 (M2), then this; then `scripts/run-milestone.sh M3`.
- 2026-11-28: Browser walk-through saved in the repo (`npm run e2e`, AI mocked). Hook commands tested by hand (guard blocks `.env`, loop guard works); not yet proven to fire inside a Claude Code session.
- 2026-11-28: M2 code complete on `m2-chat`, waiting for a real-key check. Built: provider chat and embeddings (Gemini, OpenAI), job runner, local heavy-moment check, chat reply with one-question and Just listen rules, memory search (embeddings with keyword fallback, "last month" windows), Talk screen, "Your people" in Settings, AI-use counter. 29 tests pass. F6 passes (all 20 phrases caught, 0 of 20 ordinary lines fire, no AI call on a local hit). F5 and F7 stay false: their "Done when" lines need a real model (8 of 10 rants get one specific question; the sleep question answered from history). Next: try a real Gemini key, check model names and the MIN_COSINE threshold, then M3.
- 2026-11-28: M2 (the chat) started on branch `m2-chat`. Builder setup added: CLAUDE.md, privacy and check scripts, Stop hook, features list.
- 2026-11-19: M1 (foundation) built, 13 tests passing.
