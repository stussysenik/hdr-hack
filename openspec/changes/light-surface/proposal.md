# Proposal: light-surface

## Why

The surface is dark and the owner asked for light. Flipping it is not a CSS
edit, because the palette has two homes.

`shell.css` declares thirteen tokens at `:root`. Every canvas in the applet
then restates them as literals: `'#f2f2f5'` in `plot.js` is `--t0` spelled a
second time, `'#5cc8ff'` in `ratio.js` is `--hot` spelled a third. **74 palette
literals across 12 JS files, 8 more inside `shell.css` past the token block.**
Nothing binds the copies together, so a theme change edits thirteen values and
leaves eighty-two lying about what the surface is.

The literals are also the reason a theme could not be flipped by hand and
trusted: a canvas drawing `#3d3d45` gridlines onto a white ground is invisible,
and no gate in `verify.sh` can see a colour.

So the change is one deletion, not a repaint: **the second copy of the palette
goes away**, canvas reads the same custom properties CSS does, and the theme
becomes the thirteen values it always claimed to be.

## What Changes

- `src/shell/ink.js` — new. Resolves the token block once at boot via
  `getComputedStyle(document.documentElement)` into `INK`, plus `INK.wash(a)`
  for the neutral overlay whose base flips with the theme. One home.
- Every palette literal in `src/shell/*.js` and `src/slides/*.js` becomes an
  `INK` read. Target: **0 palette literals outside `shell.css`.**
- `shell.css` `:root` inverts. The ramp is semantic, not positional — `--v0`
  stays *the ground* and `--v4` stays *the most raised*, so on light `v` runs
  white → grey rather than dark → light. The text ramp is fitted to the dark
  theme's contrast rather than eyeballed: `--t1` is `#545462` because that is
  the value solving for 7.44:1 on white, which is what `#9d9da6` measured on
  `#08080a`. The accents cannot follow — a hue at 10.6:1 on white is a hue no
  longer, so they land at 5.0–5.2:1 and the ratio is the thing that changes.
- The 8 non-token colours in `shell.css` stop being colours. Five become
  tokens — `--wash`, `--on-hot`, `--thumb-hi`, `--warn-dim`, `--bad-dim` — and
  the other three (two shadows and the modal scrim) become `--wash` at an
  alpha, which is what they always were. `--line` and `--line-2` join them,
  so the neutral overlay has exactly one value on the surface.
- `<meta name="color-scheme" content="light">`, and the `<noscript>` colour
  drops to a token-free near-black.

## Falsifier

"The palette has one home" is falsified by any palette literal surviving
outside `shell.css`. The gate is mechanical and goes in `verify.sh`:

```sh
grep -rnE '#(5cc8ff|f2f2f5|9d9da6|61616b|3d3d45|ffb454|ff6b6b)' src/ --include='*.js'
```

Non-empty output fails. Second falsifier: change one token in `:root` and
every canvas must move with it. If a chart keeps its colour, `INK` is not
wired and the copy is still there.

## Non-goals

- **No toggle, no `prefers-color-scheme`.** Two themes is two palettes to keep
  honest and doubles the surface the owner has to review. The applet is light.
  A toggle is a later change, cheap once the palette has one home — which is
  the actual deliverable here.
- **No re-tuning of what the colours mean.** `--hot` still marks state and
  nothing else; it changes value, not job.
- **No visual self-certification.** The gates prove the literals are gone and
  the build is clean. Whether light *reads* well is the owner's call, taken in
  a browser, and is listed under `## Owner`.
