#!/usr/bin/env bash
# Types + tests + privacy. Used by the Stop hook and CI. Exit 2 blocks Claude from finishing (Claude Code hook rule).
set -u
# If a Stop hook already ran once this turn and Claude could not fix it, do not loop forever.
if [ ! -t 0 ] && command -v jq >/dev/null 2>&1; then
  input=$(timeout 2 cat 2>/dev/null || true)
  [ "$(echo "$input" | jq -r '.stop_hook_active // false' 2>/dev/null)" = "true" ] && exit 0
fi
cd "$(dirname "$0")/.."
./scripts/privacy-check.sh || exit 2
node scripts/check-features.mjs || exit 2
./scripts/check-fix-commits.sh || exit 2
if [ ! -d app/node_modules ]; then echo "check: app/node_modules missing, run 'cd app && npm ci' first. Skipping types and tests." >&2; exit 0; fi
cd app
npx tsc --noEmit 1>&2 || { echo "check: type errors" >&2; exit 2; }
npm test --silent 1>&2 || { echo "check: tests failed" >&2; exit 2; }
echo "check: ok" >&2
