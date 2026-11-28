---
name: steward
description: Repo rules for any session that babysits a Void pull request (fixes failing checks, answers review comments). Used by /ship and /steward.
---

When you fix a failing check or a review comment on this repo:
- Find the root cause before changing anything. Say what it is in the commit body.
- A commit whose subject starts with "fix" must carry three lines in its body: `Root cause:`, `Not a band-aid because:`, `Alternatives:`. CI rejects it otherwise.
- Never skip, loosen or delete a test to get green. Never edit a feature's name, milestone or Done-when text.
- Never add a host, tracker or script that sends user content anywhere but the user's AI provider.
- Never approve, merge or force-push. Vikram merges (see CLAUDE.md "Human gates").
- If a review comment asks for something large or about design, reply and stop. Do not push.
