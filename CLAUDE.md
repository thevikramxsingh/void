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
- Every AI result that creates data is a proposal the user can accept, edit or dismiss (PRD section 9).
- Heavy moments (self-harm signs): stop drilling, no helplines, no crisis screen. Offer the user's own safe-space person or therapist. Must work offline (local word list first).
- Void never diagnoses, names disorders, or gives medication advice. Labels come from the user's own words.
- Look: very low-stimulation, cool greys, no beige or classic calm-app palettes, no shadows or decoration.
- Therapist "directory" is only the user's own record book. No outside directories.

## How we work
- One branch per milestone (`m2-chat`), small commits, a pull request to merge. Do not push to `main`.
- One feature at a time. Flip a feature to `"passes": true` in `docs/features.json` only after a test shows its "Done when" line. Never edit or delete a feature's description to make it pass.
- Plan first and wait for Vikram's approval on anything that changes scope. When building, do the hands-on work; do not hand him manual steps.
- Keep answers to Vikram short, in plain words, with every new term explained.

## Gotchas
- AI model names are in one place, `app/src/lib/providers.ts`. Check them against the provider's current docs when a real key is first tried.
- In the old shared project folder `npm install` fails (no symlinks). Work in this clone.
