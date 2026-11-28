# Void

A private aid that sits beside therapy (formerly "AI Buddy"). Core promise: the builders can never see a user's data.

## What's in this folder

| Path | What it is | Status |
|---|---|---|
| `docs/decisions.md` | Every decision, with the reason | Locked |
| `docs/plan.md` | Build plan, step by step | Agreed: all four releases in one go |
| `docs/prd.md` | Product requirements for all 21 features | Waiting for Vikram |
| `app/` | The app's code | M1 foundation built (see app/README.md) |

## Source of truth for the product story

The Claude Doc "AI Buddy — A Story for the Build":
https://claude.ai/artifact/DGe8qYGSyg6xZb3zRppczK

## Order of work

1. Decisions: settle the checklist.
2. Plan and PRD: write both from the decisions.
3. Build version 1.
4. Test it with 3 to 5 people, then pick the next slice.

## Starting a new chat on this project

Everything needed is in this folder. A new chat should:
1. Read this README, then `docs/decisions.md`, `docs/plan.md` and `docs/prd.md`. The PRD is the source of truth.
2. Check `app/` and the GitHub repo `void` (once it exists) for code already written.
3. Carry on from the next unfinished milestone in `docs/plan.md`.

**Status on 2026-11-19:** M1 (foundation) is built and tested. Next is M2, the chat. Waiting on Vikram for the GitHub repo `void`. The design skill is set aside: use the low-stimulation look in PRD section 10.

**Standing rules from Vikram:**
- The name is Void.
- No helplines or generic crisis screens.
- The therapist directory comes only from the user's own record book.
- Low-stimulation design with no beige or classic palettes.
- Build all four releases before the first try.
- Claude makes the technical calls.
