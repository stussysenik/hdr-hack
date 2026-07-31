# Tasks: light-surface

Gate: `./verify.sh` green, plus a `palette` gate whose grep for palette
literals in `src/**/*.js` returns nothing.

- [x] 1. `src/shell/ink.js` — `INK` resolved once from the `:root` token block
      via `getComputedStyle`, `INK.wash(a)` for the neutral overlay, and
      `withAlpha` for every other alpha. **97 lines, 2 top-level names.**
      Welded seventh, ahead of `plot.js`, whose `SERIES` ramp is built at
      module scope. Confirmed live: `--hot` arrives as
      `color(display-p3 0.11 0.42 0.8)`, so the wide-gamut declaration
      survives the trip that a hardcoded hex would have discarded.
- [x] 2. **74 literals codemodded, 0 needing hand repair on the first pass.**
      The `palette` gate then found **10 more** the codemod's table did not
      know — `rgba(157,157,166,·)` and `rgba(242,242,245,·)` were `--t1` and
      `--t0` at alpha, spelled as raw channels. Repaired to `withAlpha`, and
      the four `INK.xA(a)` helpers collapsed into that one function: **84
      literals gone, 4 concepts replaced by 1.** Two sites were judgement, not
      mapping — `cost.js:256` and `:258` are labels drawn *on* a filled bar,
      so one became `withAlpha(INK.t0, 0.75)` over the pale transfer bar and
      the other `INK.onHot` over the saturated one.
- [x] 3. `:root` inverted. The text ramp is fitted, not eyeballed — `--t1` is
      `#545462` because it solves for **7.44:1** on `--v0`, which is what
      `#9d9da6` measured on `#08080a`. Measured, dark → light:
      `--t0` 17.91 → **18.02**, `--t1` 7.44 → **7.44**, `--t2` 3.27 → **3.33**,
      `--t3` 1.86 → **1.97**. Every step within **0.11**.
      The accents cannot follow and the proposal says so: `--hot` 10.63 →
      **5.04**, `--warn` 11.35 → **5.01**, `--bad` 7.21 → **5.22**. A hue held
      at 10.6:1 on white is black; AA with the hue intact is the trade.
- [x] 4. Eight non-token colours resolved. Five became tokens (`--wash`,
      `--on-hot`, `--thumb-hi`, `--warn-dim`, `--bad-dim`); the two shadows
      and the modal scrim became `--wash` at an alpha, as did `--line` and
      `--line-2`. **30 tokens in `:root`, 0 colours anywhere else.**
- [x] 5. `<meta name="color-scheme" content="light">`; `<noscript>` to
      `#16161c`. Confirmed served: the deployed HTML carries `content="light"`.
- [x] 6. `palette` gate in `verify.sh` between `bounds` and `lint`. Proven by
      catching 10 sites the codemod missed before it ever passed — a gate that
      was green on its first run would have proven nothing.
- [x] 7. All green. **50/50 kernel tests, 12/12 gates, 0 console errors across
      all twelve slides**, walked by clicking each rail item and reading the
      console — not by looking at any of them. Artifact **270560 → 270546 B**
      (264.2 KB of a 281 KB budget); the palette got one home and the file got
      **14 bytes smaller**. 27 → **28 modules**, 192 top-level names.

## Owner

- [ ] Walk all twelve concepts at `node serve.mjs` and judge the light surface
      against Linear and Resolve. Every value is reversible from the token
      block; nothing below it needs to change to re-tune the theme.
- [ ] Decide whether `--hot` at `#0a6ed1` still reads as *state* rather than as
      a link. It is the one value that changed job description, not just value.
- [ ] Five slides draw opaque rasters whose corners stay dark on the light
      surface (03, 05, 07, 08, 09). That is content — they are the images the
      deck is about — but whether a dark plate on a white ground reads as
      *subject* or as *leftover* is a look, and looks are yours.
