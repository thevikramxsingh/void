# Void: the agent system, the Anthropic way

Plan for Vikram's approval. Nothing has been built or changed.
Written 2026-11-28. Revised 2026-11-28 after Vikram's feedback.

> **The whole interface stays exactly as the PRD specifies.**
> All 21 features across M1 to M8 stay: Talk, the threads Board, Chapters with episodes and moments, the flowchart and single-episode views, Feel better (coping, wins, habits), nudges, boosters, Therapy and Records, and toggles like "Just listen".
> Only the **AI plumbing** behind them is kept lean. This plan decides how many AI calls each screen needs. It never removes a screen or a link between screens.
> Section 3 now lists the AI job behind every feature, F1 to F25, by milestone.

**Tags used below**
- **[P]** = published by Anthropic. I read the page today. Link given.
- **[I]** = my own inference. My judgement for Void, not Anthropic's words.

---

## 0. The short answer

- A great Anthropic engineer would build **less** than you expect.
- Their first rule [P]: "find the simplest solution possible, and only increasing complexity when needed."
- For Void that means:
  - **Inside the product:** a full interface where every AI feature is one small, named job with a fixed output the user confirms. Chat is one call per message. Most screens (board layout, flowchart, habits, nudges, PDFs) need no AI call at all. No swarm of agents.
  - **Building the product:** a short CLAUDE.md, a few hooks, a feature list, and a test-running reviewer. No long-running overnight agents.
- Every extra layer below has a "when to add it" and a "skip it if".

---

## 1. Words I will use (plain definitions)

- **LLM call**: you send text to the AI, it sends text back. One round trip.
  - Example: you type a rant, Void sends it to Gemini, Gemini returns one question.
- **Workflow** [P]: several LLM calls wired together by **your code** in a fixed order.
  - Example: call 1 pulls out cards, code checks them, call 2 writes the brief.
- **Agent** [P]: the **AI itself decides** the next step and which tools to use, in a loop, until done.
  - Example: you ask "what did I say about sleep last month?" and the AI decides to search memory, reads results, searches again, then answers.
- **Tool**: a function the AI is allowed to call.
  - Example: `search_memory("sleep")`.
- **Subagent**: a helper AI with its own fresh notebook (context window). It does one job and returns a short summary.
  - Example: a "privacy checker" reads all your network code and reports back in five lines.
- **Evaluator / corrector**: a second AI call that checks the first one's output against rules.
  - Example: "Does this brief name any disorder? Is every claim backed by a quote?"
- **Guardrail**: a check that runs on every input or output to block something bad.
  - Example: the local word list that spots self-harm phrases.
- **Context window**: how much text the AI can hold in mind at once. When it fills, it forgets.
- **Harness**: the scaffolding around the AI: its instructions, tools, files, tests, and checks.
  - Example: CLAUDE.md plus a hook that runs tests before Claude can say "done".
- **Hook** [P]: a small script Claude Code runs automatically at a fixed moment. It cannot be talked out of it.
  - Example: "before finishing, always run the type check."
- **Worktree** [P]: a second copy of your project folder on its own git branch, so two sessions don't trip over each other.

---

## 2. What Anthropic actually says (the evidence)

### 2.1 Building effective agents
Link: https://www.anthropic.com/engineering/building-effective-agents (published Dec 19, 2024; page carries a note that tooling has changed since)

- [P] Workflow = "predefined code paths". Agent = "LLMs dynamically direct their own processes and tool usage".
- [P] Agents cost more and errors compound. They recommend testing in a sandbox.
- [P] The patterns, with Anthropic's own "use when":
  - **Prompt chaining**: ideal when the task "can be easily and cleanly decomposed into fixed subtasks".
  - **Routing**: when there are "distinct categories that are better handled separately".
  - **Parallelization**: split into parts for speed (sectioning), or run the same thing several times for more confidence (voting).
  - **Orchestrator-workers**: when "you can't predict the subtasks needed".
  - **Evaluator-optimizer**: "particularly effective when we have clear evaluation criteria".
- [P] Three principles: keep it simple, show the agent's planning, and craft the tool interface carefully.
- [P] They "spent more time optimizing our tools than the overall prompt".

### 2.2 Multi-agent research system
Link: https://www.anthropic.com/engineering/multi-agent-research-system (published Jun 13, 2025)

- [P] A lead agent spawns parallel subagents, each with its own context. They return condensed findings.
- [P] Cost: "agents typically use about 4× more tokens than chat interactions, and multi-agent systems use about 15× more."
- [P] Poor fit: tasks where "all agents share the same context or involve many dependencies".
- [P] On coding: "most coding tasks involve fewer truly parallelizable tasks than research."
- [P] Evals: start with about 20 real-looking test queries. Small samples are enough early.
- [P] LLM-as-judge works with a clear rubric. Humans still catch what automation misses.
- [P] Their tracing monitors decision patterns "without monitoring conversation contents, for privacy".

### 2.3 Harnesses for long-running agents
- Post 1: https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents (Nov 26, 2025)
- Post 2: https://www.anthropic.com/engineering/harness-design-long-running-apps (Mar 24, 2026)
- [P] Problem: each new session starts with no memory of the last.
- [P] Fix: an **initializer** session sets up `init.sh`, a `claude-progress.txt` log, a first git commit, and a **feature list in JSON** (every item starts as `"passes": false`).
- [P] Later sessions do **one feature at a time**, commit, and update the progress file. They may only flip `passes`.
- [P] Failure modes they saw: trying to build everything at once, declaring victory too early, marking features done without real end-to-end tests.
- [P] Fix for the last one: make the agent test through a real browser (Puppeteer or Playwright).
- [P] Post 2: models "confidently praise" their own work. A **separate skeptical evaluator** is easier to tune than self-review.
- [P] Post 2 (planner + builder + evaluator): one run cost about $9 solo versus $200 with the full harness, and the solo one had a broken core feature. The evaluator "is worth the cost when the task sits beyond what the current model does reliably solo."
- [P] "Every component in a harness encodes an assumption about what the model can't do on its own." Strip out parts that stop being needed as models improve.

### 2.4 Claude Code docs (read today)
- Best practices: https://code.claude.com/docs/en/best-practices (the older Anthropic engineering URL redirects here)
- CLAUDE.md: https://code.claude.com/docs/en/memory
- Subagents: https://code.claude.com/docs/en/sub-agents
- Hooks: https://code.claude.com/docs/en/hooks-guide
- Worktrees: https://code.claude.com/docs/en/worktrees
- [P] CLAUDE.md is advice that Claude reads each session. Aim for under 200 lines. Include only what Claude "can't find by reading the repo".
- [P] Rules that must never fail belong in **hooks**, not in CLAUDE.md prose.
- [P] Subagents are Markdown files in `.claude/agents/`. You can restrict their tools and pick a cheaper model.
- [P] Hooks live in `.claude/settings.json`. Exit code 2 blocks the action and tells Claude why.
- [P] `claude --worktree <name>` makes an isolated copy on its own branch.

---

## 3. Inside Void: the AI behind every feature

**Read this first**
- **The whole interface stays exactly as the PRD specifies.** Talk, Board, Chapters, Feel better, Therapy, Settings. Threads board, flowchart and single-episode views, moments with feeling images, coping, wins, habits, nudges, boosters, Records, and toggles like "Just listen". Nothing is cut or merged.
- **Only the AI plumbing is kept lean.** This section is about *how many AI calls sit behind each screen*, not how many screens there are.
- Rule of thumb [I]: a screen can be rich while its AI is one cheap call, or no call at all.

**Constraints that shape everything [I]**
- No backend. Everything runs in the browser.
- The user pays for every call with their own key. Extra calls cost them money and time.
- No Void server may ever see content. No agent tracing or logging to us. Ever.

### 3.1 Shared plumbing: build once in M2, every feature reuses it

- **AI job**: one named AI task with a fixed input, a fixed JSON output, and a rule for who confirms it.
  - Example: "extract cards" takes today's messages and returns proposed cards.
- **Job runner** (one small module):
  - builds the prompt from the 7 rules in PRD section 9 plus the job's inputs
  - calls the user's provider
  - validates the JSON against the job's schema
  - retries once, then shows the plain "Void couldn't do that right now" error
  - runs **code checks** (see below)
- **Code checks** (free, exact):
  - every quote really appears in the user's own text
  - every linked message or card id really exists
  - no diagnosis words
- **Proposal**: every AI result that creates data is saved as `proposed`, then the user hits Keep, Edit, Merge or Dismiss. This is the "Void noticed 2 things" tray the PRD already describes. **One tray component serves cards, threads, chapters, moments, wins, coping steps and brief versions.**
- **Memory index**: embeddings of messages and cards, stored encrypted, with keyword search as fallback (PRD section 5). Chat, thread linking, boosters and Records search all share it.
- **Two model sizes** [I]: a small, fast model for sorting and extracting. A larger one for the chat reply and the brief. Providers stay swappable.
- **When background jobs run** [I]: at the **end of a session**, not after every message. A session ends when the user leaves Talk, taps "Start a new topic", or is idle 10 minutes. This is the biggest saving.

### 3.2 Every AI job, by milestone

Tags: **[P]** pattern is published by Anthropic. **[I]** my mapping.
"Calls" means calls to the user's AI provider.

#### M1: Foundation
- **F1 Welcome, F3 Demo, F4 Lock/backup/delete: no AI.** Demo data is pre-written, so zero calls.
- **F2 Key check:** one tiny test call when the key is pasted. Plain errors, as the PRD says.

#### M2: The chat

**Job: Chat reply** (F5 Inquisitive chat, F7 Conversation memory)
- Screen: Talk.
- Runs: on every message.
- How: one call. The prompt holds the rules, the recent messages, and a few past cards or messages found by the memory index. Anthropic calls this an "augmented LLM" [P].
- It returns JSON: `{ reply, flags }`. The `flags` field (overthinking, low mood, heavy, possible formative moment) is **free**. It rides on the same call. It is built now and used by M6 to M7.
- "Just listen" toggle: swaps in a prompt that only acknowledges. Same call, no extra cost. Cards still get extracted afterwards.
- "What did I say about sleep last month?": the memory index finds the material first, then the same single call answers.
- Calls: 1 per message, plus a tiny embedding call.

**Job: Heavy-moment guard** (F6)
- Screen: Talk.
- Runs: on every message and every confirmed voice transcript.
- How: a local word list (English and Hinglish) runs **first**, free and offline. The AI flag from the chat call is the second check.
- If either fires, Void throws away any drilling reply and uses a fixed, warm, pre-written line, then "Talk to Kabir / Message Shriya", drafted and ready.
- Why a fixed line [I]: it must work with no network and can never be a probing question.
- Calls: 0 extra.
- Add a separate classifier call only if the 20-phrase test fails.

**Job: Memory index** (F7, and everything that searches)
- Runs in the background when a message or card is saved.
- Calls: 1 embedding per message or card. Very cheap.

#### M3: Cards and voice

**Job: Voice transcript** (F8)
- Screen: the mic button and drag-and-drop in Talk.
- How: one transcription call using the user's key. It returns text, speaker turns (best effort) and low-confidence words.
- The user confirms and edits the transcript. For group chats they tick which parts are their own words. **Only ticked parts go on to cards.** Nothing becomes a card before the user confirms.
- Calls: 1 per voice note.

**Job: Extract cards** (F9)
- Screen: the "Void noticed 2 things" tray, then Board.
- Runs: at session end, and after a confirmed voice note.
- How: one call. Input is the session's messages plus the titles of nearby existing cards (found by the memory index).
- Output is one of three things per issue: a **new card**, an **update to an existing card** (shown as a change to accept), or a **merge suggestion**. Each carries its quotes and source message ids. It also returns **tags**: people, feelings, places. The tags power the Board filters in F10 for free.
- Code checks reject any card whose quotes or message ids don't exist.
- User decides: Keep, Edit, Merge, Dismiss. No card without Keep.
- Calls: 1 per session.

**Job: Link cards into threads** (F10)
- Screen: Board (the detective-board view), list view too.
- Runs: when a card is kept.
- How:
  1. The **memory index** picks the 3 to 5 most similar existing cards. This part is free.
  2. One call judges only those few pairs: do they share a person, a feeling, a place or a pattern? It returns a short label ("same person: manager") and a **reason quoting both cards**.
- This is the Meera case: the manager fight and the sleep trouble get linked, with the reason shown on the thread.
- The user can also draw threads by hand, drag card to card. **No AI for that.** Filters (person, feeling, chapter), zoom, pan and list view are all code.
- Calls: 1 small call per kept card.

#### M4: The brief

**Job: Write the brief** (F11)
- Screen: Therapy, then Brief, with version history.
- Runs: when the user taps Generate, or after a booster (as a proposed new version).
- How, as a **prompt chain** [P]:
  1. Code gathers kept cards, chapters, coping history and sessions. Free.
  2. One call drafts the overview, "What I'd like help with", and the STAR sections (situation, task, action, result).
  3. Code checks: every claim has a real quote, and no diagnosis words.
  4. **A corrector call** [P: evaluator-optimizer] reads the draft against a short rubric. The rubric says: no diagnosis, every claim backed by a quote, neutral tone, nothing invented. If it fails, one retry.
- **"Keep my edits":** sections the user has edited are passed in as fixed text and never rewritten. Only untouched sections are regenerated. (Code decides which. No AI.)
- **Each version stands alone** and compare-versions is a code diff.
- Why a corrector here and nowhere in chat [I]: this is the one output a new therapist reads and acts on, and the user triggers it rarely.
- Calls: about 3 per brief.

**F12 PDF and sharing: no AI.**
- The PDF, the email draft, the WhatsApp draft and the ShareRecord log are all code and templates.
- Storyboard and thread pages in the PDF are opt-in and code-drawn.

#### M5: Your story

**Job: Propose chapters and episodes** (F13)
- Screen: Chapters.
- Runs: once there are about 5 kept cards, or when the user opens Chapters. After that, new cards get a cheap "where does this belong?" suggestion inside the card job above.
- How: one call. Input is card titles, summaries and tags, plus the user's own phrases.
- Output is chapters with episodes (for example Familia: Ep1 Childhood, Ep2 Tween) and the cards that belong in each.
- **Self-claimed labels only.** A chapter like "People pleasing" is allowed only when the user used such words. The proposal quotes them. A code check confirms the quote exists, or the label is dropped.
- User decides: rename, merge, reorder, delete or create, everything. Nothing appears until Keep.
- Calls: 1 per run.

**Job: Draft a moment** (F14)
- Screen: inside an episode, and the nudge in Talk ("This sounds like an important moment. Save it to Familia, Ep1 Childhood?").
- Runs: when the chat flag says "possible formative moment" **and** the user taps Save, or when the user adds a moment by hand.
- How: one call fills what happened, how it felt, what I wish had happened, and blame (who, if anyone), all from the user's own messages. The same call **suggests a colour and an emoji** for the feeling image. The user fills in or corrects. The optional photo is theirs.
- **Linked mentions** ("one click shows all mentions") come from the memory index plus the user's confirmations. Free. The user can remove a link.
- Calls: 1 per moment.

**F15 Flowchart blast and single-episode view: no AI.**
- Both are code views over the saved links. The 200+ moments without lag target is a front-end task.

#### M6: Coping

**Detection** (F16 Overthinking and low mood)
- Runs on **chat flags that already exist from M2**. No new call.
- Voice transcripts are classified inside the card job.
- It only triggers gentle features (F17, F18, F20). It never labels the user.
- The "turn detection off" toggle removes those fields from the job schema and stops the triggers.

**F17 "This helped last time": no AI to pick.**
- Code ranks the user's own logged coping steps by their felt-after ratings. A step rated "didn't help" drops down.
- The sentence is a template: "A walk at 2am helped last time. You felt lighter after."
- New users get a fixed question: "What usually helps you?"
- Coping steps mentioned in chat ("I called Tanvi") are proposed by the card job, and the user confirms.

**F18 Wins flash**
- Win proposals ("Got through the review") come from the card job with a quote. The user confirms.
- Which win to show, and the "never repeat within 7 days" rule, are code.

**F19 Habit tracker: no AI.**

#### M7: Reaching out

**F20 Safe-space person and the 8-minute nudge: no AI.**
- The triggers are code: low-mood flag, feeling log of 2/5 or below, or the user taps "I'm low". At most once a day. Not within 3 days of Me strong.
- The message is the user's editable default text. Do it opens WhatsApp with it written. No silent failures.

**Job: Booster opener and points** (F21)
- Screen: a booster session in Talk, started by returning after 14+ days or tapping a ping.
- How:
  - **Opener:** code picks the last threads and cards through the memory index. One call words it ("Last time the Sunday calls home drained you. Still?").
  - **During the booster:** normal chat reply, with a booster-mode prompt.
  - **Closing:** one call produces the 2 to 4 points Void "thought about". Code first selects which past coping techniques worked. The call only words them.
  - Then a new brief version is **proposed** (the M4 chain).
- Calls: about 2 per booster, plus the brief chain.

**Job: Ping topic** (F21)
- A ping says "I found something I wanna talk about." That must be true.
- Code picks an open thread or recurring card. One tiny call words the teaser. **No real topic means no ping.**
- Timing, the 10 am to 9 pm window, the 3-day gap, doubling after ignored pings, and the stop after 3 ignored: all code.
- Calls: at most 1 per ping.

**F22 "Just talk to Shriya?": no AI.**
- Triggers and weekly limits are code.
- The drafted request is a template filled from the therapist's details and the latest brief.
- The therapist book is sorted by what worked, using F25 data.

#### M8: Records

**F23 Session tracker and trends**
- The why-questions ("Why did you skip?") are fixed templates.
- Counts, gaps and groupings are **code**.
- **Job: Pattern words.** One call turns the user's free-text skip reasons into plain sentences ("Most of your breaks started in busy months at work"). Code supplies the numbers, and a code check confirms every number in the sentence matches. It describes patterns and never diagnoses.
- Calls: 1 per trends refresh.

**Job: Read a document** (F24 Records hub)
- Screen: Records, then add a file or photo.
- How: one vision call reads a bill, prescription or score photo and fills **proposed** fields: amount, date, medicine names, score name and value. The user checks and saves. The extracted words go in the search index, so "found later by searching a medicine name" works.
- If the call fails, the user types the fields. Nothing breaks.
- Charts of scores are code. No interpretation.
- Calls: 1 per document.

**F25 Preferences vs what works: no AI.**
- Code compares stated preferences with real attendance. It appears only with 2+ therapists or 8+ sessions, otherwise it says why not yet. Wording is templates.

### 3.3 Call counts, so you can see the real cost [I]

Estimates. I will measure these in M2 and M3. Settings already plans to show a monthly call count.

| Event | Calls to the user's provider |
|---|---|
| Send a chat message | 1 chat + 1 tiny embedding |
| End of a session | 1 card extraction (+ 1 small link call per kept card) |
| Voice note | 1 transcription (+ the card job after confirm) |
| Open Chapters (first time or refresh) | 1 |
| Save a moment | 1 |
| Generate a brief | about 3 |
| Booster | about 2 + brief chain |
| Ping | 0 to 1 |
| Add a document photo | 1 |
| Trends refresh | 1 |

- A typical day of 20 messages and 1 or 2 sessions is about **20 chat calls plus 2 to 5 background calls**.
- Most of the interface (Board layout, flowchart, reading view, habits, nudges, filters, PDFs, comparisons) costs **zero** calls.

### 3.4 One risk: overloading the card job [I]

- The card job could also return tags, win proposals, coping steps and moment hints in one pass. That is cheap, but too many tasks in one prompt can lower quality.
- Plan: start M3 with cards and tags only. Add the other outputs one by one. Split into a second call if the persona tests show quality dropping.
- Anthropic's own advice fits [P]: add complexity "only when it demonstrably improves outcomes".

### 3.5 Optional upper rungs (add only if tests show a need)

- **Separate heavy-moment classifier call** [I]: +1 small call per message. Add if rung "word list + flag" misses phrases in the 20-phrase test, or false alarms exceed 1 in 20.
- **Memory as a tool** [P pattern, I use]: the AI calls `search_memory` itself in a short loop, for hard questions. 2 to 4 calls. Add if retrieve-first misses real questions.
- **Light routing** [P]: tag a message as venting, asking about the past, or wanting a coping tool, and pick the prompt to match. Free if folded into the chat flags.
- **Corrector for chapters or moments** [I]: only if testing shows invented labels slipping past the quote check.

### 3.6 Not for Void [I]

- **Orchestrator with subagents inside the product.** [P] says about 15× the tokens, and it fits badly when everything shares one conversation. Void's features already run as separate small jobs. That is the cheap version of the same idea.
- **A supervisor agent watching every chat turn.** Doubles cost for little gain over the guard above.
- **Any logging of conversations to improve the product.** It breaks the promise.

### 3.7 Test and tune the AI jobs [P + I]

- [P] Start with about 20 test cases, a rubric and a human check.
- [I] Your PRD already has the sets: 10 sample rants, 20 heavy-moment phrases, and personas Meera, Arjun and Riya.
- [I] Each job gets its own small test file, mapped to the "Done when" lines:
  - card job: every card links to real messages
  - thread job: Meera's manager and sleep cards link, with the reason
  - chapter job: proposals always quote the user
  - moment job: the school recital links to the fear of disappointing the manager
  - booster: Arjun after 3 months gets asked about the Sunday calls
  - brief: a stranger can read it in 5 minutes, and it has no diagnosis words
- [I] Use **made-up data only**. Never real user content.
- [I] The heavy-moment wording needs a human reader, not just an AI judge. See question 2 in the thread.

---

## 4. Building Void: the agents that build the product

**Context [I]:** You are solo. Your biggest risks are not scale. They are: Claude forgetting your rules between sessions, claiming "done" when it isn't, and a privacy slip creeping in. The ladder targets those.

### Ladder, building the product

**Rung 0: Git, GitHub, and a short CLAUDE.md (do now)**
- **Git + GitHub** (decided: public repo https://github.com/thevikramxsingh/void, and all work flows through it): version history, backup, and the thing you post on LinkedIn.
  - One branch per milestone, work in small commits, a pull request to merge each one.
  - CLAUDE.md, hooks, features.json and the docs all live in the repo, so any session starts from the same files.
  - Public repo rule: no keys, `.env` files or personal data are ever committed. A hook scans for them.
- **CLAUDE.md** [P]: a Markdown file Claude reads at the start of every session.
  - Keep under 200 lines. Only what Claude can't learn from the code.
  - Candidate contents [I]:
    - How to run, test, and build (`npm test`, `npm run build`).
    - Privacy rules: "No network calls except to the user's chosen AI provider. No analytics. No third-party scripts."
    - Void rules: the 7 AI rules from PRD section 9, and "no helplines".
    - Design rule: low-stimulation, no beige.
    - Gotcha: "the project folder mount doesn't support `npm install`. Work in a local copy and sync back."
    - Working style: "plan first, wait for approval, do the hands-on work yourself."
- Cost: free. Do it first.

**Rung 1: Hooks (add at M2)**
- What [P]: scripts Claude Code runs automatically. Unlike CLAUDE.md, they **cannot be ignored**.
- Candidates [I]:
  - **Stop hook**: run type check and tests. If they fail, Claude is blocked from finishing and told why. This is the answer to "claims done when it isn't".
  - **Privacy hook**: scan changed files for new `fetch(` hosts, analytics packages, or script tags. Block if found.
  - **Format hook**: auto-format after each edit.
- Cost: a few small files. Seconds per run.
- Add when: you have working tests (M1 already has 13).

**Rung 2: Feature list + progress file (add at M2, before the chat)**
- What [P]: the harness posts' core trick, scaled down.
  - `features.json`: your PRD features F1 to F25, each `"passes": false` until a real end-to-end test passes.
  - `progress.md`: a short log: what was done, what's next.
  - Rule: one feature at a time, commit after each.
- Why [I]: the PRD already lists the features. This turns it into a checklist Claude can't quietly skip, and any new session can pick up where the last stopped.
- Cost: free. A few files.
- You already do part of this with plan.md and the thread history.

**Rung 3: Subagents (add at M3 or when the main chat gets cluttered)**
- What [P]: Markdown files in `.claude/agents/`, each with limited tools and optionally a cheaper model.
- Candidates [I]:
  - `privacy-auditor`: read-only. Lists every network call and every place user text could leave the browser.
  - `heavy-moment-tester`: runs the 20 phrases and reports pass/fail.
  - `persona-runner`: runs Meera/Arjun/Riya scripted chats and flags replies that break the 7 rules.
- Cost: each run uses its own tokens, but keeps the main session clean.
- Skip it if: a plain test script does the same job. Prefer scripts for anything checkable by code.

**Rung 4: A separate QA evaluator at milestone ends (add at M4)**
- What [P]: a fresh session, with a skeptical prompt, drives the real app in a browser (Playwright) and tries to break it, checking against the milestone's "Done when" lines.
- Why [P]: models over-praise their own work. A separate evaluator is easier to make strict.
- Cost [P]: their harness runs were expensive. Mine would be much smaller, but one QA pass per milestone is still real usage. Do it at the end of each milestone, not each feature.
- You already did a Playwright walk-through at M1. This formalizes it.

**Rung 5: Worktrees (only if you run two sessions at once)**
- What [P]: `claude --worktree <name>` gives each session its own branch and folder.
- Use when: two independent pieces are in flight, such as Coping (M6) and Records (M8).
- Overkill for you now [I]: solo, one thing at a time.

**Rung 6: Long-running unattended agents and multi-agent builders (don't)**
- What [P]: planner, builder, evaluator running for hours.
- Anthropic's own evidence: it worked, at roughly $124 to $200 per big run, and they say to strip parts out as models improve.
- Overkill for you [I]: your milestones are small and you want to review each step. You also said you want to approve plans before building.

### A rule that applies to every rung [P]
- Re-check the harness every few milestones. Delete any piece that is no longer needed. Anthropic: "every component in a harness encodes an assumption about what the model can't do on its own."

---

## 5. Suggested order

| When | Add | Why |
|---|---|---|
| Now | GitHub repo as the home of all work, CLAUDE.md | Backup, history, LinkedIn |
| Start of M2 | Stop hook (tests + types), privacy hook, features.json, progress.md | Guards the chat build |
| M2 | Shared AI plumbing (job runner, proposal tray, memory index) + Chat reply + Heavy-moment guard | Every later feature reuses it |
| M3 | Voice transcript, Extract cards, Link cards into threads; persona and heavy-phrase test scripts | Board and threads |
| M4 | Brief writer + corrector; QA evaluator pass | The brief is the high-stakes output |
| M5 | Propose chapters, Draft a moment | Chapters, episodes, moments |
| M6 | Detection and wins use flags already built; no new AI job | Coping |
| M7 | Booster opener and points, Ping topic | Boosters and pings |
| M8 | Pattern words, Read a document | Records |
| Later, if needed | Classifier call, memory tool, subagents, worktrees | Only if a test shows the need |
| Never (for now) | Multi-agent swarm, overnight agents, conversation logging | Cost, shared context, privacy |

---

## 6. What is published vs my own call

- **Published:** the workflow vs agent definition, the six patterns, the 4× and 15× token numbers, the poor fit for shared context, the initializer + feature-list + progress-file design, the separate evaluator idea, the CLAUDE.md length advice, hooks vs CLAUDE.md, subagent files, and worktrees.
- **My inference:** every specific mapping to Void. That includes the fixed heavy-moment reply, folding the flag into the chat call, the brief-only corrector, code-based quote checks, and the order of the ladder. Anthropic has not written about therapy-adjacent, bring-your-own-key, no-backend products.

## 7. What I could not confirm

- The Anthropic building-effective-agents page says some tooling has changed since 2024 and points to a newer Managed Agents post. I did not read that post. It is about server-hosted agents, which Void does not use.
- The Claude Code best-practices page was read mostly in full; the last part came via a summary.
- I have not tested any of this with a real Gemini or OpenAI key.
