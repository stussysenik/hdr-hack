#!/usr/bin/env bash
# The cumulative gate.
#
#   ./verify.sh
#
# Exits non-zero on any failure. Ends by printing what it did NOT prove — a
# green run that implies more than it tested is worth less than a green run
# with its gaps named.
set -uo pipefail
cd "$(dirname "$0")"

FAIL=0
pass() { printf '  \033[32mPASS\033[0m  %s\n' "$1"; }
fail() { printf '  \033[31mFAIL\033[0m  %s\n' "$1"; FAIL=1; }

printf '\n\033[1mhdr-hack verify\033[0m\n\n'

# ---------------------------------------------------------------- kernel ---
OUT=$(node --test 'test/*.test.js' 2>&1)
T=$(printf '%s' "$OUT" | sed -n 's/^# tests \([0-9]*\)/\1/p')
P=$(printf '%s' "$OUT" | sed -n 's/^# pass \([0-9]*\)/\1/p')
F=$(printf '%s' "$OUT" | sed -n 's/^# fail \([0-9]*\)/\1/p')
if [ "${F:-1}" = "0" ] && [ "${P:-0}" -gt 0 ]; then
  pass "kernel — ${P}/${T} tests"
else
  fail "kernel — ${P:-0}/${T:-0} tests, ${F:-?} failing"
  printf '%s\n' "$OUT" | grep -A6 '^not ok' | head -40
fi

# ------------------------------------------------------------- manifest ---
# Drift gate: a file in src/ that the build never reads is dead code that
# still looks alive. A file in MANIFEST that does not exist fails the build
# already, so only the one direction needs checking here.
MISSING=""
while IFS= read -r f; do
  grep -q "'${f}'" forge.mjs || MISSING="${MISSING} ${f}"
done < <(find src -name '*.js' | sort)
if [ -z "$MISSING" ]; then
  pass "manifest — every src/*.js is welded"
else
  fail "manifest — not in forge.mjs MANIFEST:${MISSING}"
fi

# ---------------------------------------------------------------- slides ---
# A slide can be in MANIFEST and still never render, if its constant was not
# added to SLIDES in deck.js. Loud at build time is better than absent at run.
ORPHAN=""
while IFS= read -r c; do
  grep -q "^  ${c}," src/shell/deck.js || ORPHAN="${ORPHAN} ${c}"
done < <(grep -ho '^const SLIDE_[A-Z_]*' src/slides/*.js | awk '{print $2}' | sort)
if [ -z "$ORPHAN" ]; then
  pass "slides — every SLIDE_* is registered in deck.js"
else
  fail "slides — declared but not in the SLIDES array:${ORPHAN}"
fi

# --------------------------------------------------------------- purity ---
# Strip comments and string literals before grepping. The naive version fired
# on the word "window" inside a doc comment and on a scene literally named
# 'window' — a gate that cries wolf gets disabled, which is worse than no gate.
HITS=$(node -e '
const fs=require("fs");
const bad=/\b(document|window|navigator|localStorage|screen|matchMedia|requestAnimationFrame)\b/;
let out=[];
for (const f of fs.readdirSync("src/kernel")) {
  const src=fs.readFileSync("src/kernel/"+f,"utf8")
    .replace(/\/\*[\s\S]*?\*\//g,"")
    .replace(/\/\/.*$/gm,"")
    .replace(/(["\x27`])(?:\\.|(?!\1)[^\\])*\1/g,"");
  if (bad.test(src)) out.push(f);
}
process.stdout.write(out.join(" "));
')
if [ -z "$HITS" ]; then
  pass "purity — src/kernel/ is DOM-free"
else
  fail "purity — src/kernel/ touches the DOM: $HITS"
fi

# --------------------------------------------------------- slide bounds ---
if grep -nE "'#(bar|rail|status|inspector)" src/slides/*.js >/dev/null 2>&1; then
  fail "bounds — a slide reaches outside its work element"
  grep -nE "'#(bar|rail|status|inspector)" src/slides/*.js | head
else
  pass "bounds — no slide reaches into the shell"
fi

# --------------------------------------------------------------- palette ---
# The surface has one home: the :root block in shell.css. A colour literal in
# JS is a second copy that no theme change can reach — which is exactly how
# the dark palette survived in twelve canvases. ink.js resolves the tokens;
# anything else spelling one is the defect this gate names.
PAL=$(grep -rnE "#(0a6ed1|a35f00|cc302a|5cc8ff|f2f2f5|9d9da6|61616b|3d3d45|ffb454|ff6b6b|08080a|0c0c0f|131317|1a1a1f|23232a)|rgba?\\(\\s*[0-9]+\\s*,\\s*[0-9]+\\s*,\\s*[0-9]+" src --include='*.js' | grep -v '^src/shell/ink.js:' || true)
if [ -n "$PAL" ]; then
  fail "palette — a colour literal lives outside shell.css"
  printf '%s\n' "$PAL" | head
else
  pass "palette — one home, $(grep -c -- '--' src/shell/shell.css >/dev/null 2>&1; grep -cE '^\s+--[a-z0-9-]+:' src/shell/shell.css) tokens in :root"
fi

# ------------------------------------------------------------------ lint ---
# oxlint over the welded scope, not over src/ file-by-file — see lint.mjs for
# why. Exit 2 means the linter could not be fetched, which is a SKIP and not a
# pass; a gate that goes quiet when it cannot run is a gate that lies.
LINT=$(node lint.mjs 2>&1)
case $? in
  0) pass "lint — oxlint clean over the weld" ;;
  2) printf '  \033[33mSKIP\033[0m  lint — oxlint unreachable (offline)\n' ;;
  *) fail "lint — oxlint diagnostics"; printf '%s\n' "$LINT" | head -20 ;;
esac

# ------------------------------------------------------------------ deps ---
if [ -f package.json ] && grep -q '"dependencies"' package.json; then
  fail "deps — package.json declares dependencies"
else
  pass "deps — zero, in the artifact and in the build"
fi

# ----------------------------------------------------------------- build ---
if BUILD=$(node forge.mjs --quiet 2>&1); then
  pass "forge — welded, self-contained gate passed"
else
  fail "forge — build refused"
  printf '%s\n' "$BUILD"
fi

# ------------------------------------------------- self-measurement ------
if [ -f dist/hdr.html ]; then
  ACTUAL=$(wc -c < dist/hdr.html | tr -d ' ')
  STAMP=$(grep -o "parseInt('[0-9]\{9\}'" dist/hdr.html | head -1 | grep -o '[0-9]\{9\}')
  if [ "$((10#${STAMP:-0}))" = "$ACTUAL" ]; then
    pass "self-measurement — reports ${ACTUAL} B, is ${ACTUAL} B"
  else
    fail "self-measurement — reports $((10#${STAMP:-0})) B, is ${ACTUAL} B"
  fi

  # Budget derived, not invented: slide 12's closing claim is that the whole
  # application is smaller than one photograph, measured live against a 4 MP
  # JPEG at 563 KB. Half of that keeps the claim true by a factor of two rather
  # than by a hair, and leaves room for roughly three more concepts.
  BUDGET=288256
  if [ "$ACTUAL" -le "$BUDGET" ]; then
    pass "size — $((ACTUAL / 1024)) KB of a $((BUDGET / 1024)) KB budget"
  else
    fail "size — $((ACTUAL / 1024)) KB, over the $((BUDGET / 1024)) KB budget"
  fi

  # Re-check the artifact on disk, independently of the build that made it.
  OFFENDERS=$(grep -oE 'https?://(www\.w3\.org/2000/svg)?|<link |@import|XMLHttpRequest' dist/hdr.html \
    | grep -v 'www.w3.org/2000/svg' | sort -u | tr '\n' ' ')
  if [ -z "$(printf '%s' "$OFFENDERS" | tr -d ' ')" ]; then
    pass "artifact — zero off-machine references"
  else
    fail "artifact — reaches off-machine: ${OFFENDERS}"
  fi
else
  fail "artifact — dist/hdr.html absent"
fi

# ---------------------------------------------------------------- ledger ---
DONE=$(grep -ch '^- \[x\]' openspec/changes/*/tasks.md | paste -sd+ - | bc)
OPEN=$(grep -ch '^- \[ \]' openspec/changes/*/tasks.md | paste -sd+ - | bc)
printf '\n  ledger — %s done, %s open across %s changes\n' \
  "$DONE" "$OPEN" "$(ls -d openspec/changes/*/ | wc -l | tr -d ' ')"

# ------------------------------------------------------------ NOT PROVEN ---
cat <<'GAPS'

  NOT PROVEN
    · how anything looks — the visual gate is the owner's and is never
      self-certified. `node serve.mjs`, then walk all twelve concepts.
    · any HDR-present code path. Every reading on record was taken on a panel
      reporting `dynamic-range: standard`. The wide-gamut swatch seam and an
      api-sourced headroom figure have never been seen.
    · butteraugliLite against real Butteraugli. It is an approximation with a
      fitted scale constant; the ladder is in changes/concepts/NOTES.md.
    · browser encoder behaviour on any engine but the measuring one. AVIF was
      not encodable there, so every optimizer figure excludes it.
    · the Import button's own click path. A native file picker cannot be
      driven headlessly; the symbols and the rendered button were verified,
      the picker was not. changes/ledger task 11.
    · that quarter-resolution gain maps are as bad as this deck's synthetic
      scenes suggest. They are a worst case. changes/concepts task 16.

GAPS

if [ "$FAIL" = "0" ]; then
  printf '\033[32m  green\033[0m — with the gaps above named, not closed.\n\n'
else
  printf '\033[31m  red\033[0m\n\n'
fi
exit "$FAIL"
