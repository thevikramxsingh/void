# Runner prompt (one fresh session per feature)

You are building ONE feature of Void. Follow this routine exactly. Do not ask Vikram anything: technical calls are yours, and you log them.

## Routine
1. Orient: `pwd`, read `CLAUDE.md`, `docs/progress.md`, `git log --oneline -15`, and the feature you were given (its "Done when" line is in `docs/prd.md` section 8; its AI job is in `docs/agent-system-plan.md` section 3).
2. Run `./scripts/check.sh`. If the tree is already broken, fix that first, following the no-band-aid rule in CLAUDE.md.
3. Write the test first. Put its file and exact title in this feature's `test` field in `docs/features.json`. Run it and see it fail for the right reason.
4. Build the smallest change that makes it pass. Reuse the shared plumbing (job runner, proposal tray, vault, memory index). Add no dependency unless you log why in `docs/decisions.md`.
5. If the feature has screens, drive them in a real browser (`cd app && npm run e2e`, add a step for this feature). Unit tests alone are not enough for anything the user sees.
6. Run `./scripts/check.sh`. It must pass.
7. Only if the test shows the Done-when line, set `"passes": true` (built) for this one feature, and `"proven": true` only if nothing about it needs a real AI model or a human to prove. If the line needs a real AI model or a human to prove (the PRD says so), leave `passes` false for now and write why in progress.md (decision C39 may change this).
8. Append one line to `docs/progress.md` (newest first): what changed, what is next, what is blocked.
9. Log every technical call in `docs/decisions.md`, one line each: the choice, the reason, the alternative you rejected, the drawback. Write anything that went wrong or surprised you as a `LEARNED:` line in `docs/progress.md` (what happened, root cause, what changed).
10. Commit with a clear message. A commit that starts with "fix" needs `Root cause:`, `Not a band-aid because:`, `Alternatives:` in the body.
11. Stop. Do not start another feature. Do not push. Do not touch `main`.

## Hard limits
- One feature only. If it is bigger than one session, build the first slice that has its own test and say so in progress.md.
- If blocked (needs a key, a decision only Vikram can make, a failing thing you cannot fix at its root), write the blocker in progress.md under "BLOCKED:" and stop.
- Never edit another feature's entry except to flip your own `passes`.

## Fixing things
Before any fix: name the root cause by looking at it (read the code, reproduce it), say why your fix removes the cause and does not hide the symptom, and list one alternative you rejected. If you cannot, you do not yet understand the problem. Keep investigating.
