#!/usr/bin/env bash
# Every check a change must pass before it goes to main, where it deploys.
# Runs from a fresh clone on Ubuntu (Node from .nvmrc, yarn 1), offline apart
# from `yarn install`. Runs every check, lists the failures at the end and
# exits 1 if any failed.
#
#   scripts/check.sh            unit tests, then build and check the sites this
#                               branch can change (compared with origin/main)
#   scripts/check.sh all        every site (what CI runs on each pull request)
#   scripts/check.sh fluent lucide material   just those sites
#
# Site builds take about 45s (fluent), 55s (lucide) and 100s (material).
# The site rules follow the paths-ignore lists of the deploy workflows.
set -uo pipefail
cd "$(dirname "$0")/.."

failed=()
run() {
  local label=$1 rc=0
  shift
  echo "::group::$label"
  "$@" || rc=$?
  echo "::endgroup::"
  if [ $rc = 0 ]; then
    echo "ok   $label"
  else
    echo "FAIL $label"
    failed+=("$label")
  fi
  return $rc
}

# Sites to build.
sites=()
if [ $# -gt 0 ]; then
  for s in "$@"; do
    case $s in
      all) sites=(fluent lucide material) ;;
      fluent | lucide | material) sites+=("$s") ;;
      *) echo "Unknown site: $s (use fluent, lucide, material or all)" >&2; exit 2 ;;
    esac
  done
elif base=$(git merge-base HEAD origin/main 2>/dev/null); then
  changed=$( { git diff --name-only "$base"; git ls-files --others --exclude-standard; } | sort -u)
  fluent=0 lucide=0 material=0
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    case $f in
      # Can't change a built site (unit tests cover test/).
      README.md | docs/* | test/* | .claude/* | .github/* | scripts/check.sh | .editorconfig | .gitignore) continue ;;
    esac
    case $f in
      sites/material/* | sites/lucide/* | scripts/import-material.mjs | scripts/import-lucide.mjs) ;;
      *) fluent=1 ;;
    esac
    case $f in
      data/* | public/* | content/* | agent/* | functions/* | packages/* | scripts/import-material.mjs) ;;
      sites/material/app/* | sites/material/public/* | sites/material/content/*) ;;
      *) lucide=1 ;;
    esac
    case $f in
      data/* | public/* | content/* | agent/* | functions/* | packages/* | scripts/import-lucide.mjs) ;;
      sites/lucide/app/* | sites/lucide/public/* | sites/lucide/content/*) ;;
      *) material=1 ;;
    esac
  done <<<"$changed"
  [ $fluent = 1 ] && sites+=(fluent)
  [ $lucide = 1 ] && sites+=(lucide)
  [ $material = 1 ] && sites+=(material)
else
  echo "No origin/main to compare with: checking every site."
  sites=(fluent lucide material)
fi
echo "Sites: ${sites[*]:-none}"

# Dependencies: install when missing or older than the lockfile.
if [ ! -f node_modules/.yarn-integrity ] || [ yarn.lock -nt node_modules/.yarn-integrity ]; then
  run "yarn install" yarn install --frozen-lockfile --non-interactive
fi

run "unit tests (yarn test)" yarn test

# Required files, the Cloudflare Pages file limit and a build id.
check_dist() {
  local dist=$1 title=$2
  shift 2
  local ok=0 f files
  for f in "$@"; do
    test -s "$dist/$f" || { echo "Missing $dist/$f"; ok=1; }
  done
  files=$(find "$dist" -type f | wc -l)
  echo "Files: $files (limit 20000)"
  [ "$files" -lt 20000 ] || ok=1
  [ -z "$title" ] || grep -qF "<title>$title" "$dist/index.html" || { echo "Title is not '$title...'"; ok=1; }
  grep -q 'buildId:"[^"]*"' "$dist/index.html" || { echo "No buildId in $dist/index.html"; ok=1; }
  return $ok
}

for site in "${sites[@]}"; do
  case $site in
    fluent)
      if run "fluenticons.co build (yarn generate)" yarn generate; then
        run "fluenticons.co agent API (scripts/test-agent.mjs)" node scripts/test-agent.mjs
        run "fluenticons.co build output" check_dist dist "" \
          index.html outlined/index.html color/index.html tag/index.html icon/fire/index.html \
          guides/index.html ai/index.html ai/SKILL.md llms.txt cli.tgz ads.txt sitemap.xml \
          _redirects _headers _routes.json icons/ic_fluent_add_24_filled.svg
        run "fluenticons.co ads.txt" grep -q "pub-9128081695641229" dist/ads.txt
      fi
      ;;
    lucide)
      run "lucideicons.co build (yarn lucide:generate)" yarn lucide:generate &&
        run "lucideicons.co build output" check_dist sites/lucide/dist "Lucide Icons" \
          index.html icon/house/index.html guides/index.html license/index.html category/index.html \
          browse/index.html og/house.png sitemap.xml _headers _redirects icons/house.svg
      ;;
    material)
      run "materialicons.co build (yarn material:generate)" yarn material:generate &&
        run "materialicons.co build output" check_dist sites/material/dist "Material Icons &amp; Symbols" \
          index.html filled/index.html icon/home/index.html guides/index.html license/index.html \
          material-symbols/index.html category/index.html material-icons-vs-material-symbols/index.html \
          og/home.png sitemap.xml _headers _redirects icons/home.svg
      ;;
  esac
done

echo
if [ ${#failed[@]} -gt 0 ]; then
  echo "Failed checks:"
  printf '  - %s\n' "${failed[@]}"
  exit 1
fi
echo "All checks passed (sites: ${sites[*]:-none})."
