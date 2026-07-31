# Tasks: harden

Gate: `./verify.sh` is green with a `lint` line that says `PASS`, not `SKIP`,
and a `size` line carrying a number and a budget.

- [x] 1. `.gitignore` and `git init`. Baseline commit `1ebfdfa` is the tree at
      its 9-gate green state, so the first diff in history is against a
      verified point rather than against nothing. 55 files tracked.
- [x] 2. `.oxlintrc.json`. JSONC — oxlint parses comments, so each departure
      from default carries its reason in the file that holds the departure.
      Browser globals for the weld, node globals for `forge.mjs`, `serve.mjs`,
      `lint.mjs` and `test/`.
- [x] 3. **First run: 113 findings over `src/` file-by-file, of which 42 were
      structural false positives** — a function defined in `raster.js` and
      called from `slides/gain.js` is dead code to every file-scoped analysis.
      Corrected by linting the weld instead (task 3a). Second run: **107**.
      After fixes: **0**.
- [x] 3a. `forge.mjs --emit-js` writes `dist/.weld.js` plus a line-offset map,
      and `lint.mjs` translates oxlint's weld line numbers back to `src/`.
      Verified exact: a tripwire appended at `src/kernel/tone.js:125` was
      reported at `src/kernel/tone.js:125`.
- [x] 3b. Fixed, not suppressed — **7 dead top-level names deleted**
      (`lerp`, `srgbToLinear3`, `linearToSrgb3`, `STATES`, `perFrame`,
      `imageDataToFloat`, `downsampleFloat`), 195 → **188 names**, 256.5 →
      **255.1 KB**. `hex`, `cssColor` and `efficiency` were unused in the
      artifact but covered by tests, so they joined `window.HDR` rather than
      being deleted — the console is the documented hack surface and a
      formatter is what a reader needs there.
      Repaired in place: an unused `catch` binding, an unused `force`
      parameter and its three call-site arguments, `new Array(n).fill(0)`,
      a ternary used as a statement, an empty spread fallback, a mutating
      `sort` on a spread copy, and two `onload`/`onerror` assignments on
      freshly constructed `Image` objects.
      Two inline disables, each naming its reason: `veil.onclick` (one
      persistent node reused by every modal — `addEventListener` would stack
      handlers) and one `map` spread over at most three rows.
      Four rules narrowed or off, reasons in `.oxlintrc.json`: `eqeqeq`
      narrowed to `{ null: "ignore" }` because all 18 hits were the deliberate
      `== null` idiom; `no-shadow` off because 20 of 24 hits were a `(w, h)`
      raster signature shadowing the hyperscript builder; `no-underscore-dangle`
      off; `no-await-in-loop` off where sequential encoding *is* the
      measurement.
- [x] 4. `lint` gate in `verify.sh`, three outcomes. Falsifier run: an unused
      binding took the suite **red, exit 1**, and reverting took it green.
- [x] 5. `size` gate. **255 KB of a 281 KB budget.** The budget is derived, not
      picked: slide 12 measures the artifact against a 4 MP JPEG at 563 KB, and
      half of that keeps the closing claim true by a factor of two. Closes
      `forge` task 8.
- [x] 6. Private GitHub repo, pushed:
      `https://github.com/stussysenik/hdr-hack` — visibility **PRIVATE**,
      default branch `main`, three commits.

## Open

- [ ] 7. `no-shadow` is off, so a *new* `(w, h)` function that also calls the
      hyperscript builder `h()` would not be caught. No current site does both.
      The narrow gate — no function may both shadow `h` and call `h(` — is one
      grep, and is worth more than the rule it replaces.

## Owner

- [ ] 8. `dist/hdr.html` is committed, which decides `forge` task 9 by default
      rather than by judgement — the README says "double-click
      `dist/hdr.html`" and that instruction is false in a clone that does not
      carry it. Reversing costs one `.gitignore` line and a `git rm --cached`.
- [ ] 9. Repo visibility and licence. Private with no `LICENSE` file is the
      current state; publishing needs both decided together.

## Session log

- 2026-07-31 — the linter was pointed at `src/` first and reported 42 dead
  functions that are load-bearing. The weld is the program, so the weld is the
  unit of analysis; per-file linting of a one-scope build measures the wrong
  thing at a 37% false-positive rate, which is the rate at which a team turns
  the rule off.
