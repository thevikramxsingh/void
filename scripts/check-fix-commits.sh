#!/usr/bin/env bash
# No band-aid fixes. Any commit whose subject starts with "fix" must explain itself in the body:
#   Root cause: <what actually went wrong, found by looking, not guessed>
#   Not a band-aid because: <why this removes the cause and does not just hide the symptom>
#   Alternatives: <at least one other fix considered, and why not>
# Range: BASE..HEAD (BASE defaults to origin/main). Skipped quietly if there is no base to compare with.
set -u
cd "$(dirname "$0")/.."
base="${BASE:-origin/main}"
git rev-parse --verify -q "$base" >/dev/null || { echo "check-fix-commits: no $base here, skipping" >&2; exit 0; }
bad=0
for c in $(git rev-list --no-merges "$base..HEAD"); do
  subj=$(git log -1 --format=%s "$c")
  echo "$subj" | grep -qiE '^fix' || continue
  body=$(git log -1 --format=%B "$c")
  for key in 'Root cause:' 'Not a band-aid because:' 'Alternatives:'; do
    echo "$body" | grep -q "$key" || { echo "check-fix-commits: ${c:0:8} \"$subj\" is missing \"$key\"" >&2; bad=1; }
  done
done
[ $bad -eq 0 ] && echo "check-fix-commits: ok" >&2
exit $bad
