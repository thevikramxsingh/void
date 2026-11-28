#!/usr/bin/env bash
# Builds one milestone with no input from Vikram. Usage: scripts/run-milestone.sh M3 [--dry-run]
# One FRESH Claude session per feature (state lives in files, not in a long chat), then a separate
# skeptical reviewer session. Stops on the first blocker. Never pushes to main and never merges.
# Env: FEATURE_TIMEOUT (seconds per session, default 2400), MAX_BUDGET_USD (per session, API-key users only, default unset).
set -u
cd "$(dirname "$0")/.."
M="${1:-}"; DRY="${2:-}"
[[ "$M" =~ ^M[0-9]+$ ]] || { echo "usage: scripts/run-milestone.sh M3 [--dry-run]" >&2; exit 64; }
TO="${FEATURE_TIMEOUT:-2400}"
BUDGET=(); [ -n "${MAX_BUDGET_USD:-}" ] && BUDGET=(--max-budget-usd "$MAX_BUDGET_USD")
BRANCH="build/$(echo "$M" | tr 'A-Z' 'a-z')"

# Gates before anything runs.
[ -z "$(git status --porcelain)" ] || { echo "run-milestone: working tree not clean. Commit or stash first." >&2; exit 1; }
node scripts/check-features.mjs || exit 1
prev=$(( ${M#M} - 1 ))
if [ "$prev" -ge 1 ] && [ -n "$(node -e "const f=require('./docs/features.json').features;console.log(f.filter(x=>x.milestone==='M$prev'&&!x.passes).map(x=>x.id).join(' '))")" ]; then
  echo "run-milestone: earlier milestone M$prev still has unfinished features. Refusing to start $M." >&2
  echo "  (a feature that needs a real AI key may stay open on purpose; Vikram can pass ALLOW_OPEN_PREV=1 after seeing why.)" >&2
  [ "${ALLOW_OPEN_PREV:-}" = "1" ] || exit 1
fi
command -v claude >/dev/null || { echo "run-milestone: claude CLI not found" >&2; exit 1; }
[ "$DRY" = "--dry-run" ] && { echo "would build on branch $BRANCH:"; node -e "for(const f of require('./docs/features.json').features.filter(x=>x.milestone==='$M'&&!x.passes))console.log(' ',f.id,f.name)"; exit 0; }

git rev-parse --verify -q "$BRANCH" >/dev/null && git checkout -q "$BRANCH" || git checkout -q -b "$BRANCH"
BUILD_TOOLS=(--permission-mode acceptEdits --allowedTools 'Bash(npm:*)' 'Bash(npx:*)' 'Bash(node:*)' 'Bash(./scripts/*)' 'Bash(git add:*)' 'Bash(git commit:*)' 'Bash(git status:*)' 'Bash(git diff:*)' 'Bash(git log:*)' 'Bash(ls:*)' 'Bash(cat:*)' 'Bash(grep:*)' --disallowedTools 'Bash(git push:*)' 'Bash(gh:*)' 'Bash(git checkout:*)' 'Bash(git reset:*)' 'Bash(rm -rf:*)')
REVIEW_TOOLS=(--agent reviewer --permission-mode dontAsk --allowedTools 'Read' 'Grep' 'Glob' 'Bash(git diff:*)' 'Bash(git log:*)' 'Bash(git show:*)' 'Bash(./scripts/*)' 'Bash(npm test:*)' 'Bash(cat:*)')

SKIP="${SKIP:-}"
while :; do
  next=$(SKIP="$SKIP" node scripts/next-feature.mjs "$M")
  [ "$next" = "none" ] && { echo "run-milestone: all $M features pass."; break; }
  id=$(echo "$next" | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).id')
  echo "=== $id: building ==="
  timeout "$TO" claude -p "$(cat docs/runner-prompt.md)

YOUR FEATURE: $next" "${BUILD_TOOLS[@]}" "${BUDGET[@]}" || { echo "run-milestone: build session for $id failed or timed out. Stopping." >&2; break; }
  if [ -n "$(git status --porcelain)" ]; then echo "run-milestone: $id left uncommitted changes. Stopping." >&2; break; fi
  echo "=== $id: review ==="
  out=$(timeout "$TO" claude -p "Review feature $id. Commits: git log origin/main..HEAD." "${REVIEW_TOOLS[@]}" "${BUDGET[@]}") ; echo "$out"
  accept() { # reviewer passed $id. If the feature stays open on purpose (needs a real model or a human), skip it from now on and carry on.
    echo "$id accepted."
    still=$(node -e "console.log(require('./docs/features.json').features.find(f=>f.id==='$id').passes)")
    [ "$still" = "true" ] || { echo "$id accepted but left open on purpose (see docs/progress.md). Moving on."; SKIP="$SKIP $id"; }
  }
  echo "$out" | tail -3 | grep -q '^VERDICT: PASS' && { accept; continue; }
  echo "=== $id: reviewer said FAIL, one repair attempt ==="
  timeout "$TO" claude -p "$(cat docs/runner-prompt.md)

The reviewer rejected $id. Repair it at the root cause, then commit. Reviewer report:
$out" "${BUILD_TOOLS[@]}" "${BUDGET[@]}" || break
  out=$(timeout "$TO" claude -p "Re-review feature $id after a repair. Commits: git log origin/main..HEAD." "${REVIEW_TOOLS[@]}" "${BUDGET[@]}"); echo "$out"
  echo "$out" | tail -3 | grep -q '^VERDICT: PASS' || { echo "run-milestone: $id still rejected. Stopping; see report above and docs/progress.md." >&2; break; }
  accept
done

./scripts/check.sh && echo "run-milestone: milestone branch $BRANCH ready. Push it and open a pull request (the first one is yours to merge)."
