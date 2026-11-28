# Void: product requirements (PRD)

Version 1.0 · 2026-11-19 · Status: **draft for Vikram's review**
Sources: the story doc "AI Buddy — A Story for the Build", `decisions.md` and `plan.md`.

---

## 1. Summary

Void is a private companion that sits beside therapy. It listens, asks good questions, remembers your story, connects the dots, helps in bad moments, and prepares a brief so any therapist can get up to speed fast. Everything stays on your device. The builders cannot see it, even if they tried.

**First platform:** a web app (PWA) in Chrome on a Mac, installable to the Dock. Phones come later from the same code.

**Users** (the story's personas):
- **Meera** has done therapy before and is switching therapists. She needs her story ready so she doesn't retell "2TB" of it.
- **Arjun** is new to therapy and doesn't have the words yet. He needs a safe place to start, and a record of what he felt and when.
- No screen may assume the user has a therapist.

## 2. Product principles

1. **Friendly first.** Calm colours, one main thing per screen, big clear buttons, plain words, and nothing technical unless asked. Every empty screen explains itself in one sentence.
2. **Private by design.** No server of ours ever receives user content. See section 4.
3. **The user is in charge.** Void proposes and the user confirms: cards, chapters, labels, transcripts, sharing. Everything can be edited or deleted.
4. **Gentle, never pushy.** Every nudge has an easy "no", and Void backs off after a no.
5. **Honest.** Void is an aid that sits beside therapy. It makes no clinical claims and does not replace a therapist.
6. **Self-claimed labels.** Labels like "People pleasing" or "Insecurities" come from the user's own words, never from Void's diagnosis.

## 3. Out of scope

- The intelligence layer (Epilogue): predictions and early signals. Data is kept clean for it (timestamped, linked, one history).
- Phone apps, WhatsApp share-to-app, fingerprint lock and push notifications while the browser is closed.
- Any server, account system or cloud sync.
- Clinical claims, diagnosis or scoring interpretation.

---

## 4. Platform and privacy requirements

| ID | Requirement |
|---|---|
| P1 | The app is static files (HTML, JS and CSS) on GitHub Pages. No backend. |
| P2 | All user data lives in the browser's IndexedDB, encrypted with AES-GCM. The key comes from the user's passphrase (PBKDF2 or Argon2). The passphrase is never stored. |
| P3 | The only network calls with user content go directly from the browser to the AI provider the user chose, with the user's key. |
| P4 | No analytics, no crash reporting and no third-party scripts at runtime. Fonts and libraries are bundled with the app. |
| P5 | The AI key is stored inside the encrypted store, never in plain localStorage. |
| P6 | Locking: the app asks for the passphrase on open and locks after 10 minutes idle (adjustable from 5 to 60). On lock, decrypted data is cleared from memory. |
| P7 | Backup: "Save a backup" downloads one encrypted file (`void-backup-YYYY-MM-DD.void`). Restore works from the welcome screen or Settings. A gentle weekly reminder can be snoozed or turned off. |
| P8 | Delete everything: Settings has a two-step confirm (type DELETE). It wipes IndexedDB, caches and the service worker data. |
| P9 | Forgot passphrase: the data can't be recovered by design. The welcome screen offers "Restore from backup" or "Start fresh". This is said plainly at setup. |
| P10 | The privacy promise appears in plain words at setup, and Settings has a "What leaves my device?" page. |

## 5. AI provider layer

- **Providers:** Google Gemini (default) and OpenAI. One internal interface: `chat()`, `transcribe()`, `embed()`, `classify()`. More providers can be added later.
- **Key check:** a cheap test call when the key is pasted. Plain errors: "This key didn't work. Check you copied all of it", "This key has run out of credit", "Can't reach Google right now".
- **Free-tier notice (Gemini):** one plain sentence at setup. "On Google's free plan, Google may use what you write to improve its products. For more privacy, turn on billing in Google AI Studio or use an OpenAI key." It includes a link to how.
- **Cost display:** Settings shows a rough count of AI calls this month. Exact prices aren't shown, because they change.
- **Memory retrieval:** cards and messages are embedded with the user's key and stored encrypted, so Void can pull relevant past material into a prompt. If embedding fails, it falls back to keyword search.
- **Every AI result that creates data is made automatically, shown as new with its source quote, and can be undone, edited or deleted (decision C35, Vikram 2026-11-28: "magical, no manual work").** Void asks first only for: (1) anything that leaves the device (sharing, messages), (2) self-claimed labels such as chapters (People pleasing, Insecurities), (3) anything from a heavy-flagged message, which is never sent to the card or thread jobs. Joining two existing cards is also asked first, because it is the hardest change to take back.

---

## 6. Information model

All records carry `id`, `createdAt` and `updatedAt`, plus links to the records they come from.

| Entity | Key fields |
|---|---|
| Profile | display name, 18+ confirmed, language hint, whether in therapy (yes / no / not sure) |
| Settings | provider, key, lock timeout, backup reminder, nudge and ping settings |
| Message | role (user or void), text, source (typed, voice or file), flags (overthinking, low mood, heavy) |
| VoiceCapture | audio blob, transcript, confirmed parts, "group chat" flag, speaker selections |
| Card | title, summary, main points, whole story, source message ids, status (proposed, kept or dismissed) |
| Thread | a link between cards: label ("same person: manager", "sleep"), card ids, who proposed it |
| Chapter | name, description, user-created or proposed, order |
| Episode | chapter id, name (for example "Ep1 Childhood"), order, time span |
| Moment | episode id, what happened, how it felt, what I wish happened, blame (who, if anyone), feeling image (colour, emoji, optional photo), linked mentions (message and card ids) |
| CopingStep | type (friend, walk, music, food, swim/gym, other), detail ("called Tanvi"), used at, felt-after (1 to 5 plus a note) |
| FeelingLog | when, rating 1 to 5, words, trigger link |
| Win | text, date, source (user-added or proposed from chat and confirmed) |
| HabitLog | date, workout (yes/no plus a note), food (meals eaten 0 to 3), water (glasses) |
| SafeSpacePerson | name, WhatsApp number or phone, preferred channel, default message |
| NudgeEvent | type (8-minute, booster ping, therapist), shown at, response (Do it, Me strong, Sure why not, Lemme overthink, ignored) |
| Therapist | name, booking link, WhatsApp, email, phone, mode (in-person or online), status (current, past or considering), notes |
| Brief | version number, STAR sections, generated at, edited by user (yes/no), sources |
| ShareRecord | brief version, therapist, how (download, email or WhatsApp), extras included (storyboards, threads) |
| Session | therapist id, date (exact or approximate), status (attended, skipped, cancelled), skip reason, what helped after, rejoin reason |
| RecordDoc | type (bill, prescription, medicine, score, other), file, date, amount, medicine names, score name and value |
| Preference | therapist traits, gender preference, mode, language, budget |

---

## 7. Navigation

A left sidebar on the Mac (bottom tabs on phones later):

1. **Talk.** The chat. It's the home screen.
2. **Board.** Cards and threads.
3. **Chapters.** Your story.
4. **Feel better.** Coping, wins and habits.
5. **Therapy.** Briefs, therapists, sessions and records.
6. **Settings.** Privacy, key, backup, lock, people and help.

A "Talk to my people" link always sits at the bottom of the sidebar. It opens the user's safe-space person and therapist, ready to message.

---

## 8. Features by milestone

Each feature lists what it does and how we'll know it works (**Done when**). Scene numbers refer to the story doc.

### M1. Foundation (Scenes 1 and 2)

**F1. Welcome and setup**
- Screen 1: "A calm place to start." One line on what Void is: an aid that sits beside therapy. Buttons: **Get started**, **Look around first** and *Restore from backup*.
- Screen 2: "Are you 18 or older?" No means a kind message that Void is for adults.
- Screen 3: Choose a passphrase, with a strength hint and the "we can't recover this" note.
- Screen 4: "Are you seeing a therapist?" The answers are Yes / Not right now / Never have. The answer only changes wording; no screen assumes a therapist.
- Screen 5: Connect your AI (F2).
- Screen 6: "Here's our promise" in three plain lines, then into Talk with Void's first message.
- **Done when:** a non-technical person gets from first open to their first chat in under 3 minutes, and every screen has a Back button.

**F2. Bring your own key**
- A provider choice (Gemini recommended, OpenAI), "Get my free key" (opens the provider's key page in a new tab), three illustrated steps, a paste box, an instant check, and the free-tier notice for Gemini.
- "I'll do this later" leads to the demo.
- **Done when:** a valid key is accepted in under 5 seconds, every error is in plain words with a retry, and the key never appears in plain text after saving (it's shown as `AIza…x7Q`).

**F3. Demo mode**
- A sample story ("Riya") with chats, cards, chapters, a brief and records, all read-only. A banner says "This is a sample. Add your key to start yours".
- **Done when:** every main screen can be explored without a key, and demo data never mixes with real data.

**F4. Lock, backup, restore and delete**
- Implements P6 to P9.
- **Done when:** a backup restores into a fresh browser with all data intact, and a wrong passphrase on restore shows a plain error.

### M2. The chat (Scene 3)

**F5. Inquisitive chat**
- Void replies with **one** short, direct question at a time, as in the story: "Which part of that meeting is still with you?" It drills down where something looks worth a deeper dive, and it uses past cards and threads to pick its next question ("Last week you mentioned your manager too. Same feeling?").
- It replies in the user's language, Hinglish included.
- It never diagnoses, and never gives generic advice like "just breathe".
- "Just listen" toggle: Void only acknowledges and doesn't ask anything.
- Long messages are fine. Up to about 5,000 words in one rant.
- **Done when:** in tests with 10 sample rants, at least 8 replies are a single specific question tied to the user's words, and at least one in three replies references relevant past material once history exists.

**F6. Void steps back (heavy moments)**
- No helplines and no generic crisis screen. Void is an aid built from the user's own life, so the response comes from the user's own people.
- Every message (and every confirmed voice transcript) is checked for signs that the user may be thinking of hurting themselves. The check uses the AI plus a small local word list, so it still works if the AI call fails.
- When it fires, Void **stops drilling**. No probing questions, no "tell me more", no digging into details. In its own voice it says something like "That sounds really heavy. I'm here." Then it offers the user's own people from their records: **Talk to Kabir** (their safe-space person) or **Message Shriya** (their therapist), drafted and ready, the same way as F20 and F22. If neither is set, it offers to add one.
- The user can carry on talking. Void stays gentle and follows the user's lead.
- **Done when:** all 20 test phrases (English and Hinglish) switch Void out of drill-down mode, fewer than 1 in 20 ordinary venting phrases do, and it works with no network.

**F7. Conversation memory**
- Past chats are stored by day and searchable. "Start a new topic" clears the immediate context but not memory.
- **Done when:** Void can answer "what did I say about sleep last month?" correctly from history.

### M3. Cards and voice (Scene 3)

**F8. Voice notes**
- A big mic button in Talk: press to record and press to stop, with a live timer.
- Drag-and-drop or "Add audio file" (mp3, m4a, ogg/opus from WhatsApp, wav), up to 20 minutes each.
- Transcription uses the user's key. The transcript is shown for confirmation, editable, before it's saved.
- A "this is from a group chat" checkbox splits the transcript by speaker turn (best effort). The user ticks which parts are their own words, and only those are used for cards. Others' words are kept only if the user chooses.
- Unclear audio: "I couldn't hear parts of this clearly. Please check the transcript." Low-confidence words are highlighted.
- **Done when:** a WhatsApp .opus voice note dragged in becomes a confirmed transcript in under a minute, and nothing becomes a card before the user confirms.

**F9. Cards**
- After a chat session or confirmed voice note, Void proposes cards: one issue each, with a title, summary, main points and the whole story (the full text, with links to the sources).
- Cards are made automatically (C35). A "Void did this for you" strip lists each new card or update with an Undo. The user can edit or delete any card on the Board. Joining two existing cards still waits for a yes.
- Existing cards update when new material arrives, and the change is listed with an Undo.
- **Done when:** every card links back to the exact messages it came from. ~~No card is created without a Keep.~~ (Superseded by C35: no card waits for a Keep.)
- Cards show inside Talk in a "Your story so far" panel while the user is still talking (C40): the card job runs after a long message or every 3 messages, in the background.
- **Done when (added 2026-11-28):** each scripted rant names the issues it contains (Meera's holds 2: the review with her manager, and her sleep). Every named issue becomes its own card with 0 user taps, and at most 1 extra card appears. Each card links to its exact source messages.

**F10. Threads board**
- A board view like a detective's evidence board: cards as pinned notes, with threads as labelled lines between cards that share something (a person, a feeling, a place or a pattern).
- Void links cards by itself (C35) and lists each link with an Undo. The user can unlink, rename, or draw their own by dragging from card to card. An unlinked pair is never linked again.
- Filter by person, feeling or chapter. Zoom and pan. List view for people who prefer lists.
- **Done when:** the story example works. Meera's fight with her manager and her sleep trouble get linked, with the reason shown on the thread.
- **Done when (added 2026-11-28, C36):** a year after a job change, a card about the new manager (Priya) is not linked to the old manager (Raj) as the same person, and a repeated feeling is linked as a pattern.
- **Done when (added 2026-11-28):** a Meera session that mentions sleep makes a thread to her existing manager card with 0 taps, and the reason quotes both cards.

### M4. The brief (Scenes 7 and 8)

**F11. Versioned STAR brief**
- **Generate brief** creates a brief in STAR format (situation, task, action, result) from cards, chapters, coping history and sessions. It opens with a one-paragraph overview and "What I'd like help with".
- Each generation is a new version (v1, v2 and so on), and **each version stands alone**. Version history lets the user compare versions.
- The user edits any part before sharing. Their edits are marked and kept when regenerating ("keep my edits" is the default).
- Briefs update automatically after boosters (F21) as a proposed new version.
- **Done when:** a brief can be read by a stranger in under 5 minutes and tells them the main issues, history and what the user wants. The user can remove anything before it leaves.

**F12. PDF and sharing**
- **Download PDF**: clean and printable, with the user's chosen name, the date and the version. A footer says "Prepared by [name] with Void. Not a clinical document."
- **Email it** downloads the PDF and opens the mail app with a drafted message, prompting the user to attach the file. Browsers can't attach files automatically, so the screen says so plainly.
- **WhatsApp it** downloads the PDF and opens WhatsApp Web with a drafted message.
- Sharing choices: the brief always goes. Storyboards (chapters) and threads are opt-in per share, off by default, and appear as extra pages in the PDF.
- Every share is logged (ShareRecord) and visible under Therapy, then Shared.
- **Done when:** the user can see exactly what was shared, with whom and when.

### M5. Your story (Scene 4)

**F13. Chapters and episodes**
- Once there are about 5 kept cards, or when the user opens Chapters, Void proposes chapters. These are the main topics a therapist keeps returning to, and they vary per person. Examples from the story: Familia (Ep1 Childhood, Ep2 Tween, Ep3 Teen, Ep4 College years, Ep5 Jobber life), Love life, People pleasing, Insecurities, Sisyphus's Boulders.
- Void only proposes self-claimed chapters (People pleasing, Insecurities) when the user has used such words themselves. The proposal quotes them: "You said 'I always say yes even when I don't want to'."
- The user can rename, merge, reorder, delete or create chapters and episodes.
- **Done when:** proposals are always explained with quotes, and nothing appears as a chapter until the user keeps it.

**F14. Formative moments**
- Each episode holds moments. Each moment has what happened, how it felt, what I wish had happened differently, whether I blame someone (and who), and a feeling image.
- **Feeling image:** a colour and an emoji, picked by the user (Void suggests), plus an optional photo the user adds.
- Each moment links to every other place it was mentioned: messages, cards and other moments. One click shows all mentions.
- Void can draft a moment from chat ("This sounds like an important moment. Save it to Familia, Ep1 Childhood?"), and the user fills in or corrects it.
- **Done when:** the story example works. The school recital moment links to the fear of disappointing the manager.

**F15. Two story views**
- **Flowchart blast:** every chapter, episode and moment on one zoomable canvas, with links drawn. Click to open.
- **Read one episode:** a calm reading view of one episode's moments in order, like reading a chapter of a book.
- **Done when:** both views work with 200+ moments without lag.

### M6. Coping (Scene 5)

**F16. Overthinking and low-mood detection**
- Each message is classified for overthinking (looping, "what if" spirals, catastrophising) and low mood. Tone-of-voice analysis is out of scope for now.
- Detection only triggers gentle features (F17, F18 and F20). It never labels the user.
- **Done when:** the story's 2:04 am example ("What if they think I'm useless. What if it's over.") is detected, and the user can turn detection off.

**F17. "This helped last time"**
- When overthinking is detected, or the user taps "I'm having a bad moment", Void suggests **one** thing from the user's own history: a specific friend, a walk, music, food, swimming or the gym. For example: "A walk at 2am helped last time. You felt lighter after."
- New users with no history get asked "What usually helps you?" instead, and the answer is saved.
- Afterwards (when the user returns, or after 30 minutes if the app is open), Void asks "How do you feel now?" on a 1 to 5 scale with a note, and logs it against that step.
- Steps that didn't help are ranked down and not repeated blindly.
- **Done when:** suggestions always come from the user's own logged steps, and the ranking changes after a "didn't help" rating.

**F18. Wins flash**
- The user adds wins in Feel better ("Got through the review", "Called Mom"), and Void proposes wins it spots in chat for the user to confirm.
- When overwhelmed (F16), one past win appears on a calm card: "Remember 3 Oct: you gave that presentation even though you were scared."
- **Done when:** wins never repeat within 7 days unless there are fewer than 3.

**F19. Habit tracker**
- A quiet daily row for workout (yes/no), food (meals 0 to 3) and water (glasses, with a + button). Logging takes one click.
- A weekly view, with no streak-shaming and no red marks.
- **Done when:** today can be logged in under 10 seconds.

### M7. Reaching out (Scenes 6, 7 and 8)

**F20. Safe-space person and the 8-minute nudge**
- Settings, then People: add a safe-space person (SSP) with a name, WhatsApp number or phone, and an editable default message: "Hey, got 8 minutes to talk? Nothing serious, just need a chat."
- **When the nudge shows:** low mood is detected in chat (F16), or the user's feeling log is 2/5 or below, or the user taps "I'm low". At most once a day. Never again within 3 days of a **Me strong**.
- The pop-up reads "You know you don't have to sit in this. Send 8 mins to Kabir." The buttons are **Do it** and **Me strong**.
- **Do it** opens WhatsApp Web (or WhatsApp desktop) with the message already written to the SSP. The user presses Send there. Browsers can't send messages silently, so this is the one extra tap. Without WhatsApp, the message is copied to the clipboard with the number shown.
- **Me strong** closes the pop-up, and nothing else happens.
- Later, Void asks "How did that go?" and logs it with the coping steps.
- **Done when:** a missing contact or a failure is told to the user at once (no silent failures), and the frequency limits hold.

**F21. Booster sessions and pings**
- **Booster:** when the user opens the app after 14+ days away (adjustable), or taps a ping, Void starts a booster. It remembers the last threads ("Last time the Sunday calls home drained you. Still?"), draws out what has changed, then comes back with 2 to 4 points it has thought about, and suggests past techniques that worked.
- After a booster, a new brief version is proposed (F11).
- **Pings:** at random times, at most one every 3 days, between 10 am and 9 pm. A Mac notification says "I found something I wanna talk about." Pings only work while Chrome is running, because true background pings need a server and that breaks the privacy promise. This is explained in Settings.
- **Backing off:** each ignored ping doubles the gap. After 3 ignored pings in a row, pings stop until the user opens the app. It never escalates.
- Settings: pings on/off, quiet hours and frequency.
- **Done when:** the story example works. Arjun returns after 3 months, and Void asks about the Sunday calls home.

**F22. "Just talk to Shriya?"**
- Therapy, then Therapists: add a therapist with a name, booking link, WhatsApp, email, phone, mode and status.
- **When the nudge shows:** after a booster, after a low spell, or when the user taps "Book a session". At most once a week. Not again within 7 days of **No, lemme overthink this**.
- The prompt reads "Just talk to Shriya?", with **Sure, why not** and **No, lemme overthink this**.
- **Sure, why not** prepares the latest brief, then opens the booking link (with the user's details copied, ready to paste) **or** WhatsApp Web with a drafted request plus the brief PDF to attach **or** the email draft (as in F12), depending on what the therapist has. The user finishes the booking.
- **Therapist book:** the list of therapists is built only from the user's own past and current therapists, kept in their record book (F24). "Who should I talk to?" shows that book, sorted by what worked for the user (F25). No outside directories. With an empty book, Void offers to add a therapist.
- **Done when:** a therapist with only an email still works (the email fallback), and the brief that goes is always the latest version.

### M8. Records (Scene 9)

**F23. Session tracker and trends**
- A timeline of first session, attended, skipped, cancelled, breaks and rejoining, with approximate dates allowed ("around March 2024").
- When a skip or break is logged, Void asks the story's why-questions: "Why did you skip?", "What helped after?", "What made you rejoin?", "Why did it pause?"
- A trends view shows how often skips happen and why, gaps between sessions, and common reasons. In plain words, for example: "Most of your breaks started in busy months at work." This describes patterns only and never diagnoses.
- **Done when:** the story example works. Meera's first session, a skip, a long break and a rejoin show with her answers beside each gap.

**F24. Records hub (the record book)**
- One place for psych bills (amount and date), medicine names, prescriptions, scores and other documents. Add a file or photo (PDF, JPG, PNG or HEIC), or type it in.
- **Scores:** assumed to mean questionnaire scores (for example PHQ-9 or GAD-7), stored as name, value and date, with a simple chart over time. There is no interpretation.
- **Therapist book:** every therapist the user has seen or is considering, with contact details, dates, and notes on what worked. "Contact again" and "Hand over my brief" are one click away. This book is the only therapist directory in Void (F22).
- Search across everything. All files are encrypted like everything else.
- **Done when:** a photo of a prescription can be added in under 30 seconds and found later by searching a medicine name.

**F25. Preferences vs what works**
- The user states preferences: therapist traits, gender, in-person or online, language and budget.
- Void compares them with attendance per therapist, using real records only. In plain words, for example: "You prefer online, but you attended in-person sessions more regularly."
- Recommendations based on preferences belong to the later intelligence layer.
- **Done when:** the comparison only appears with at least 2 therapists or 8 sessions logged, and otherwise explains why it isn't shown yet.

---

## 9. AI behaviour (prompt rules)

These apply to every AI call:

1. **Voice:** warm, short and direct, like a perceptive friend rather than a clinician. One question at a time in chat.
2. **Never:** diagnose, name disorders, give medication advice, promise outcomes, or claim to be a therapist.
3. **Self-claimed labels only** (principle 6).
4. **Quote the user** when proposing anything (a card, chapter, moment or win), so they can see why.
5. **Heavy moments:** if the input suggests self-harm, stop drilling and switch to F6. Never ask probing questions about it.
6. **Language:** reply in the user's language and mix.
7. **Structured outputs** (cards, chapters, briefs and so on) use a fixed JSON schema and are validated before display. Invalid output means one retry, then a plain "Void couldn't do that right now".

## 10. Design and usability

- **Look (Vikram, 2026-11-19): very low-stimulation.** Near-monochrome cool greys with one muted, desaturated accent. **No classic "calm app" palettes**: no beige, cream, sand, terracotta, sage or pastel gradients. Few borders, no shadows, no bright colours, no decoration or illustrations. Motion is minimal: short fades only, and Reduce Motion is respected. Dark mode is the default, with light mode following the Mac setting. A dedicated design skill may be applied later.
- **Text:** 16 px minimum, with an "Larger text" option. Plain English at roughly a Class 8 reading level.
- **Keyboard:** Enter to send, ⌘K to search, Esc to close.
- **Accessibility:** works with VoiceOver, has visible focus, meets colour contrast AA, and nothing relies on colour alone.
- **Empty states:** one sentence plus one button each.
- **Speed:** opens in under 2 seconds once installed, chat feels instant (a typing indicator while the AI replies), and it works offline for everything except AI calls.
- **Errors:** always in plain words, with what to do next. Never lose what the user typed.

## 11. Testing and launch checklist

- An automated test for each "Done when" above, plus browser tests on Chrome for macOS.
- A privacy check: watch every network request in a full session, and the only destination should be the chosen AI provider.
- A set of sample personas (Meera, Arjun and Riya) with scripted chats, used to tune prompts.
- A 20-phrase test set for F6.
- A try-out with 3 to 5 people after M8.

## 12. Remaining questions (not blocking)

1. **Design skill:** set aside for now (Vikram, 2026-11-19). Section 10 sets the look until then.
