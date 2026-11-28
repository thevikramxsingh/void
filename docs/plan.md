# Void: build plan

Written 2026-11-19. Decisions are in `decisions.md`. The guiding rule is **friendly first**: calm colours, big clear buttons, one thing per screen, plain words, nothing technical shown unless asked.

## What version 1 (R1) is

A web app on your Mac that you open from the Dock. In it you can:

1. **Set up in under 3 minutes.** Confirm 18+, choose a passphrase, get a free Gemini key with a guided walkthrough (or look around a demo first).
2. **Talk.** Type or speak a rant. Void answers with one small, sharp question at a time and digs where it matters.
3. **Add voice notes.** Record, or drop in an audio file. Confirm the transcript before it's saved.
4. **See your story as cards.** Each issue becomes a card (summary, main points, the whole story). Threads link cards that share something, like an evidence board.
5. **Make a brief for a therapist.** It uses STAR format and is versioned (v1, v2 and so on). Edit it, then download or email it as a PDF.
6. **Stay safe and in control.** That means Void stepping back and offering your own people in heavy moments, passphrase lock, backup and restore, and delete everything.

Everything else in the story comes in R2 to R4, listed in the table below.


## Every feature from the story, and when it lands

Nothing is dropped. All 21 features from the story doc's feature list are here. Each release adds one or two scenes, and everything runs on the Mac. Where a feature originally assumed a phone, the "On the laptop" column says how it works instead.

| # | Feature | Scene | Release | On the laptop |
|---|---|---|---|---|
| 1 | Bring your own key | 2 | R1 | Same |
| 2 | On-device storage | 2 | R1 | Encrypted in the browser |
| 3 | Inquisitive chat | 3 | R1 | Same |
| 4 | Voice notes | 3 | R1 | Mic or a dropped audio file. WhatsApp share comes with phones |
| 5 | Thread-board (cards and threads) | 3 | R1 | Same |
| 6 | Versioned STAR brief | 7, 8 | R1 | Same |
| 7 | User-controlled sharing | 8 | R1 (brief), R3 (storyboards and threads) | PDF download or email |
| 8 | Chapters and episodes | 4 | R2 | Same |
| 9 | Formative moments | 4 | R2 | Same |
| 10 | Two story views (flowchart blast, single episode) | 4 | R2 | Same |
| 11 | Habit tracker (workout, food, water) | 5 | R2 | Same |
| 12 | Overthinking detection | 5 | R2 | From the words, as in the story |
| 13 | "This helped last time" | 5 | R2 | Same |
| 14 | Wins flash | 5 | R2 | Same |
| 15 | 8-minute nudge to your safe-space person | 6 | R3 | Opens WhatsApp Web or Messages with the text already written. You press Send |
| 16 | Booster sessions and pings | 7 | R3 | Mac notifications while the app is installed |
| 17 | "Just talk to Shriya?" booking | 8 | R3 | Opens the booking link, WhatsApp Web or email, with your info filled in |
| 18 | Session tracker and trends | 9 | R4 | Same |
| 19 | Records (bills, medicines, scores, prescriptions, past therapists) | 9 | R4 | Upload files or photos |
| 20 | Preferences vs what works | 9 | R4 | Same |
| 21 | Intelligence layer | Epilogue | Later | Data is kept clean for it from R1 |

**Releases:** R1 is the core (Scenes 1 to 3 plus the brief). R2 is your story and coping (Scenes 4 and 5). R3 is reaching out (Scenes 6 to 8). R4 is the records hub (Scene 9). The privacy rules apply from R1 onward.

## Steps

### Step 1: PRD (about a day)
Every screen and flow written out, with what "working" means for each, a rough look and feel, and the exact wording for heavy moments. **You review it before any code.**

### Step 2: Build everything, in eight milestones (about 6 to 9 weeks of my work)
Decided 2026-11-19: all four releases are built before the first try-out. I'll still keep you posted after each milestone, and a link is there if you want to peek, but the first full try is at the end.

| Milestone | Release | What's added |
|---|---|---|
| M1. Foundation | R1 | Welcome, 18+ check, passphrase and lock, key setup with the guide, the demo, encrypted storage, backup and restore, delete everything |
| M2. The chat | R1 | The inquisitive chat, stepping back in heavy moments, and memory of past conversations |
| M3. Cards and voice | R1 | Cards and the threads board, the mic and audio drop, transcript confirm |
| M4. The brief | R1 | STAR brief with versions, editing, PDF download and email |
| M5. Your story | R2 | Chapters, episodes, formative moments, the flowchart and single-episode views |
| M6. Coping | R2 | Overthinking detection, "this helped last time", the feeling log, wins flash, habit tracker |
| M7. Reaching out | R3 | Safe-space person, the 8-minute nudge, boosters and pings, "Just talk to Shriya?", sharing choices |
| M8. Records | R4 | Session tracker and trends, records and documents, past therapists, preferences vs what works |

### Step 3: Polish and try it with 3 to 5 people (about a week)
Fix what confuses them.

### Step 4: Phones (later)
Wrap the same app for Android and iPhone with Capacitor, then add WhatsApp sharing, fingerprint lock and phone notifications.

## How you'll open it

I'll put the app online as plain files on GitHub Pages (free). That only hosts the app's code. Your data never goes there, because it stays in your browser on your Mac. You open the link in Chrome and click "Install" to get a Dock icon.

**What I need from you before the first link:** a GitHub account connected to Claude, and an empty repository called `void`. I'll walk you through it when we get there.

## Risks I'm watching

- **Browser data gets cleared.** Covered by backups and the weekly reminder.
- **Free-tier privacy.** Covered by being plain about it at setup, with a one-tap switch to OpenAI or a paid Gemini key.
- **The AI asking poor questions.** I'll tune the prompts with sample stories in M2, before you see it.
- **Heavy-moment detection misses or overreacts.** It leans cautious, and the only effect is that Void stops drilling and offers your own people.
