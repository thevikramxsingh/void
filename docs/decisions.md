# Void: decisions

Locked 2026-11-19. Vikram asked Claude to make every call. The guiding rule is **as user-friendly as possible, without breaking the privacy promise.** Each line says what was decided and why. Change any of them by saying so in the thread.

## Part A: settled for version 1

| # | Question | Decision | Why |
|---|---|---|---|
| A1 | Where it runs first | **A web app in the browser on your Mac (M1 Air), installable as a Dock icon** | No phone for now. A web app is the fastest thing to build and to try, and it can't harm your Mac. |
| A2 | Language and tools | **TypeScript, React and Vite, as a Progressive Web App (PWA). Phones come later with Capacitor**, which wraps this same code into Android and iPhone apps. | It's the quickest route to a polished, friendly interface. It also gives a real phone path with no rewrite. I dropped the Expo idea: on the web it adds friction for no gain right now. |
| A3 | Storage | **Everything is encrypted inside the browser (IndexedDB, AES-GCM) with a key derived from a passphrase you set.** | Nothing leaves the Mac except calls to your own AI provider. |
| A4 | Backup | **One-tap "Save a backup": an encrypted file you keep, plus a gentle weekly reminder. "Restore from backup" sits on the welcome screen.** | Clearing browser data would otherwise wipe everything. The builders still can't read the file. |
| A5 | AI provider | **Google Gemini is the default; OpenAI is the second choice in Settings.** | A Gemini key is free, takes about a minute with a Google account, and one key handles both chat and voice notes. That's the friendliest start for the general public. **Privacy note:** on Google's free tier, Google may use the data to improve its products, so setup says so plainly and shows how to switch to paid. The code keeps providers swappable, so Claude and others can be added. |
| A6 | Getting a key | **A guided screen: a "Get my free key" button opens the right page, then three illustrated steps, paste, an instant check and a plain error if it fails.** You can also tap "Look around first" to see a demo filled with a sample story before adding a key. | People see the value before they do anything technical. |
| A7 | Voice notes | **A big mic button in the chat, plus drag-and-drop for audio files (such as a voice note saved from WhatsApp Web). The app transcribes it with your key and shows the text to confirm before it becomes a card.** | No server is needed, which keeps the promise. Sharing from WhatsApp comes with the phone app. |
| A8 | Group-chat voice notes | **Only notes you choose to add. Before saving, you confirm which parts are your own words.** | It respects the other people in the chat. |
| A9 | When words suggest danger | **No helplines and no generic crisis screen** (Vikram, 2026-11-19). Void stops drilling, says it's there, and offers the user's own safe-space person or therapist, drafted and ready. | Void is an aid built from the user's own life, not a generic wellness app. |
| A10 | Sharing the brief | **The brief is a nicely formatted PDF made on the Mac. "Download" and "Email it" (which opens your mail app with the file ready to attach).** No hosted links. | No server is needed. |
| A11 | Privacy rule 4 | **"You can lock it, and you can wipe it."** The app asks for the passphrase on open and locks itself after 10 minutes idle. One tap deletes everything, after a confirm. No analytics or crash reports carry user content. | It makes the promise easy to see and to use. |
| A12 | Language | **English screens. Void replies in whatever language you write in, Hinglish included.** | That's how people actually talk. |
| A13 | Who it's for | **Adults 18 and over, confirmed at setup. Void is framed as an aid beside therapy, with no clinical claims.** | Honest framing, as the story asks. |
| A14 | Version 1 scope | **Scenes 1 to 3 plus the brief from Scene 8.** Detailed in plan.md. | That's the smallest version that delivers the core promise: a new therapist gets up to speed fast. |

## Part B: deferred until after version 1

| # | Question | Default for now |
|---|---|---|
| B0 | Therapist directory | **Built only from the user's own past and current therapists (the record book). No outside directories** (Vikram, 2026-11-19). |
| B1 | "Scores" in Records | Assume questionnaire scores (PHQ-9, GAD-7). Decide when Records is built. |
| B2 | Ping frequency | Not in v1. Decide with booster sessions. |
| B3 | 8-minute nudge | Not in v1. Note that an app can't send a WhatsApp message on its own, so the user will need one tap to confirm. |
| B4 | "Images of the feelings" | Not in v1. Lean towards a user-picked colour and emoji per moment. |
| B5 | Intelligence layer | Not in v1. Keep data timestamped and linked so it's ready. |
| B6 | Money | Not decided. Users already pay their AI provider, if anything. |

## Part C: how Void is built (2026-11-28, Claude's calls, agreed direction from Vikram)

| # | Decision | Why |
|---|---|---|
| C1 | **Say yes once, agents build.** One fresh Claude session per feature, driven by `scripts/run-milestone.sh`, state kept in files. | Anthropic's long-running-harness pattern; keeps each session small and restartable. A bash loop, not a swarm. |
| C2 | **Separate skeptical reviewer subagent after every feature.** | Models over-praise their own work; a separate evaluator is easier to tune (Anthropic). |
| C3 | **No band-aid fixes, everywhere.** Root cause, symptom-or-cause, alternatives before any fix; "fix" commits carry `Root cause:`, `Not a band-aid because:`, `Alternatives:` (CI-enforced); reviewer rejects band-aids. | Vikram's standing rule. |
| C4 | **Feature list is guarded by code** (`scripts/check-features.mjs`): each feature names its test, later milestones cannot pass before earlier ones, names and Done-when text cannot be edited. | The checklist is the contract; an agent must not be able to move the goalposts. |
| C5 | **Human gates are only:** approving plans or scope, a real AI key once, heavy-moment wording, merging the first milestone pull request. Auto-merge after that, when CI and the reviewer pass. | Vikram: minimal prompting; agreed 2026-11-28. |
| C6 | **PR review in CI uses `anthropics/claude-code-action@v1`, advisory only, skips without a secret.** | MIT, runs on our runner, solo-friendly. Managed Code Review and the org Claude Ship agents are Team/Enterprise only. |
| C7 | **`/ship` is optional, local only.** | Real Claude Code CLI command (needs `gh`); not in cloud sessions; personal-plan availability unconfirmed. |
| C8 | **M3 does not start until the loop is on `main`.** `run-milestone.sh` also refuses to start a milestone while an earlier one has unfinished features. | The build system comes before more app code. |
| C9 | **F3 (demo mode) was marked passing with no test.** Added `demo.test.ts` (no storage, every screen has content) so the guard has something to check. Browser proof of "every main screen explorable" is still thin. | Found by the new guard. |

| C10 | **Interview-style learnings record is kept private, outside the public repo** (`learnings.md` in the project folder, git-ignored here). Build sessions feed it through `docs/decisions.md` and `LEARNED:` lines in `docs/progress.md`; the project-thread Claude copies them in at each milestone end. | Vikram wants to explain his thinking and the trade-offs in interviews. It is candid about mistakes and open gaps, so it should not be public. Drawback: sessions on his own machine cannot see the project folder, hence the two-step feed. |

| C11 | **Gemini chat model is `gemini-3.5-flash`** (was `gemini-2.5-flash`). Embeddings stay `gemini-embedding-001`. | First real-key run: `gemini-2.5-flash` still shows in Google's model list but every call returns 404 "no longer available to new users". Listing a model does not mean new keys can call it. Rejected: the `gemini-flash-latest` alias (drifts silently under a privacy-sensitive prompt, and returned 503 when tried), `gemini-3.8-flash` (call hung when tried). Drawback: Google retires models often, so this line will need re-checking; the eval script catches it. |
| C12 | **Real-model check is an opt-in vitest file, `app/evals/real-ai.eval.ts`, run with `npm run eval:real`** and its own config, so `npm test` and CI never see it. The key comes from `GEMINI_API_KEY` only. The report (made-up text and scores) goes to git-ignored `app/evals/last-run.md`. | Done-when lines for F5 and F7 need a real model; CI has no key and must stay free and deterministic. Rejected: a CI job with a secret (cost, flakiness, key in CI). Drawback: nothing forces anyone to re-run it, so a model retirement shows up only when someone runs it. |
| C13 | **`MIN_COSINE` is 0.62** (was a guess of 0.5). | Measured with the real embedding model on 15 made-up pairs: related 0.64 to 0.75, unrelated 0.51 to 0.60. At 0.5 every earlier message came back as "related" (even banana bread, for a rant about packing boxes), which would put noise in front of the chat model. 0.62 is the middle of the gap. Rejected: a rank-only cut (top k always), which would still surface unrelated lines when nothing fits. Drawback: small sample; the gap is only about 0.04 wide either side, so re-measure if the embedding model changes. |
| C14 | **Risk against A5 (free Gemini key as the friendly default): the free tier allows only about 20 chat requests per model per day** (seen 2026-11-28 on `gemini-3.5-flash`: "GenerateRequestsPerDayPerProjectPerModel-FreeTier, limit 20"). A free-key user gets roughly 20 Void replies a day, plus memory embeddings drawing on their own limit. No code change yet. Options to weigh before M3 adds more calls per message (cards, voice): tell the user the daily cap plainly in setup and when it is hit (the 429 message today says "run out of credit", which is misleading for a daily cap); spread work across two models; or point heavy users at a paid key. Drawback of the status quo: first impressions on a free key could end mid-conversation. | Found by the first real-key run. Limits change often, so re-check Google's rate-limit page before relying on the number. |
