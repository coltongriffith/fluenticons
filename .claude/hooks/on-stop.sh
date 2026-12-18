#!/usr/bin/env bash
# Stop hook (.claude/settings.json): before a cloud session finishes, run
# scripts/check.sh on the branch. Exit 2 sends the failures back to Claude to
# fix; after three failed tries in a row it lets the session stop so a person
# can look. Local sessions skip it (hooks run outside the sandbox), as do
# sessions with no changes against origin/main.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 2

base=$(git merge-base HEAD origin/main 2>/dev/null) || base=""
if [ -n "$base" ] && git diff --quiet "$base" && [ -z "$(git ls-files --others --exclude-standard)" ]; then
  exit 0
fi

tries_file="${TMPDIR:-/tmp}/fluenticons-check.tries"
log="${TMPDIR:-/tmp}/fluenticons-check.log"

if bash scripts/check.sh >"$log" 2>&1; then
  rm -f "$tries_file"
  exit 0
fi

tries=$(( $(cat "$tries_file" 2>/dev/null || echo 0) + 1 ))
echo "$tries" >"$tries_file"
if [ "$tries" -ge 3 ]; then
  rm -f "$tries_file"
  echo "scripts/check.sh still fails after 3 tries; stopping so a person can look. Say so in your reply. Log: $log" >&2
  exit 0
fi

{
  echo "scripts/check.sh failed (try $tries of 3). Fix the cause; don't skip, weaken or work around a check."
  echo "Last 80 lines of $log:"
  tail -n 80 "$log"
} >&2
echo "Checks failed"
exit 2
