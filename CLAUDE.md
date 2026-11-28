# Void

A private aid that sits beside therapy. Web app (TypeScript, React, Vite, PWA). The builders can never see a user's data.
Owner and only developer: Vikram. Public repo, so never commit secrets or personal data.

## Read first
- `docs/prd.md` is the source of truth (features F1 to F25, AI rules in section 9).
- `docs/decisions.md` has locked decisions. `docs/agent-system-plan.md` has the AI design (one small named AI job per feature).
- `docs/features.json` is the checklist. `docs/progress.md` is the log. Update both at the end of every feature.

## Commands (run in `app/`)
- `npm ci` then `npm test` (vitest), `npm run build` (types + bundle), `npm run dev`.
- `npm run e2e` runs the browser walk-through with the AI mocked (needs Playwright's Chromium; on a machine with one elsewhere set `CHROMIUM_PATH`). Run it before finishing a milestone.
- `./scripts/check.sh` runs privacy scan, types and tests. A Stop hook runs it, so "done" is blocked while it fails.

## Rules that must never break
- No server. The only network calls with user content go from the browser to the user's chosen AI provider with their key.
- No analytics, crash reporting or third-party scripts. All user data is encrypted in IndexedDB (`vault.put/get/list/remove`). The key lives only inside the vault.
- Never log, print or commit user text, keys, backups or `.env`. Tests use made-up data only.
- Every AI result that creates data is made automatically, shown with its source quote and an Undo (PRD section 9, decision C35). Ask first only for: anything that leaves the device, self-claimed labels (chapters), and joining existing cards. Heavy-flagged messages are never sent to a card or thread job.
- Heavy moments (self-harm signs): stop drilling, no helplines, no crisis screen. Offer the user's own safe-space person or therapist. Must work offline (local word list first).
- Void never diagnoses, names disorders, or gives medication advice. Labels come from the user's own words.
- Look: very low-stimulation, cool greys, no beige or classic calm-app palettes, no shadows or decoration.
- Therapist "directory" is only the user's own record book. No outside directories.

## How we work
- Vikram says yes once; Claude builds. Technical calls are yours: make them, and log each in `docs/decisions.md` with the reason. Do not ask him. He is asked only for the human gates below.
- **One pull request per feature**, small commits, branched from the latest `main`. Never push to `main`. When CI is green and the reviewer passes, the PR is merged (Vikram authorised this on 2026-11-28), then the next feature starts from the updated `main`. Every PR opens with a plain-language summary (see `.github/pull_request_template.md`).
- One feature at a time, in a fresh session, by the routine in `docs/runner-prompt.md` (orient, check, write the test first, build, run it in a browser if it has screens, check, log, commit, stop).
- `docs/features.json` is the checklist. Flip a feature to `"passes": true` only after its named test shows its "Done when" line. Never edit or delete a feature's name, milestone or description. `scripts/check-features.mjs` enforces this and blocks a later milestone passing before an earlier one.
- A feature that needs a real AI model or a human to prove never gets `"proven": true` from a mock. `"passes"` is the **built** mark (its test passes with the AI mocked and the reviewer passed); `"proven"` is the **proven** mark (the quality rubric and a real-model story-walker run pass, or for a feature with no AI, its test shows the Done-when line). `proven` may be true only if `passes` is true. Today `passes` is still held back for a feature whose Done-when line needs a real model (F5, F8 to F10) until Vikram agrees to count those as built (open decision, decision C39).
- Plan first and wait for Vikram's approval only on anything that changes scope or a rule above.
- Keep answers to Vikram short, in plain words, with every new term explained. Do the hands-on work yourself; do not hand him manual steps.

- **Learnings habit.** Vikram keeps a private interview-style record of what we decided, why, the trade-offs, who decided (him or Claude) and what went wrong (`learnings.md` in the project folder, never in this public repo). You feed it: log every real technical decision in `docs/decisions.md` (with the alternative rejected and the drawback), and write each mistake or surprise as a `LEARNED:` line in `docs/progress.md`. The Claude session in the project thread copies them into the learnings file at the end of each milestone.

## No band-aid fixes (standing rule from Vikram, applies everywhere in this project)
Question every fix before implementing it:
1. **Root cause.** What actually went wrong? Find it by looking (read the code, reproduce it). A guess is not a cause.
2. **Symptom or cause?** Does the fix remove the cause, or only hide the symptom? Band-aids: catch-and-ignore, retry or sleep instead of fixing the order of events, a special case for the failing input, a loosened or skipped test, `any` to silence a type error, a longer timeout, a TODO.
3. **Alternatives.** Name at least one other fix and why not.
4. **Elsewhere.** Could the same cause bite somewhere else? Look.
A commit that starts with "fix" must have `Root cause:`, `Not a band-aid because:` and `Alternatives:` lines in its body (`scripts/check-fix-commits.sh` fails CI otherwise). The `reviewer` subagent rejects band-aids.

## Review and human gates
- After each feature, the `reviewer` subagent (`.claude/agents/reviewer.md`) checks it in a fresh context. Its `VERDICT: FAIL` blocks acceptance. It never edits code.
- `scripts/run-milestone.sh M3` runs the whole loop for a milestone (one fresh session per feature, reviewer after each, stops on a blocker).
- Vikram is asked only for: (1) approving a plan or a scope change, (2) pasting a real AI key once for the real-model checks, (3) wording for heavy moments, (4) anything that cannot be undone. Pull requests are merged without him when CI and the reviewer pass (his decision, 2026-11-28).
- Nothing in M3 or later starts until the loop (this file, the reviewer, `run-milestone.sh`, the checks) is on `main`.
- On your own machine, after a pull request is open, `/ship` (Claude Code CLI, needs `gh auth login`) can babysit CI failures and review comments. It never merges. It is optional and its availability on a personal plan is not confirmed.

## No manual work (Vikram, 2026-11-28: "magical, no manual work")
`npm run e2e` also runs the story walker (`app/e2e/story.mjs`), which plays a made-up persona and counts the taps a person needs to see value. Baselines are in `app/e2e/tap-baseline.json` and can only go down. The reviewer's check F fails any feature that adds a manual step.

## Gotchas
- AI model names are in one place, `app/src/lib/providers.ts`. Check them against the provider's current docs when a real key is first tried.
- In the old shared project folder `npm install` fails (no symlinks). Work in this clone.
