# hdr-hack

An interactive technical essay on HDR and real-world image optimization.
Twelve concepts, one per page, each with a live demo that computes its own
numbers. Plus a spaced-repetition ledger, so the twelve things survive Thursday.

**It is one HTML file.** No dependencies, no server, no network, no install.
Double-click `dist/hdr.html`, or open
**<https://hdr-hack-kappa.vercel.app>** — the deployed page is that file byte
for byte, and it makes no request after the one that fetched it.

```sh
node --test 'test/*.test.js'   # the colour kernel — 50 tests
node forge.mjs                 # src/ -> dist/hdr.html
node lint.mjs                  # oxlint over the welded scope
./verify.sh                    # twelve gates, then a NOT PROVEN block
node serve.mjs                 # http://localhost:8137
```

## What it measures on your machine

| # | Concept | The live demo |
|---|---|---|
| 01 | This machine | your display's capabilities; sRGB and P3 red side by side |
| 02 | White is a ratio | code→nits, sRGB against PQ, reference white draggable |
| 03 | Headroom | clipped against headroom render, log2 histogram |
| 04 | The colour volume | CIE 1931 horseshoe from an analytic CMF fit |
| 05 | Gamut mapping | clip / map / flag, with the hue shift each costs |
| 06 | Transfer functions | sRGB, PQ, HLG, and step size against visibility |
| 07 | Tone mapping | six operators, per-channel ↔ luminance as one dial |
| 08 | Gain maps | base, map, reconstruction; byte cost and error |
| 09 | Banding | quantise and dither, with a loupe and a flat-run count |
| 10 | The optimizer | drop an image; live encode across formats, find the knee |
| 11 | The budget | measured decode latency against transfer, LCP verdict |
| 12 | One file | the artifact measuring itself against one photograph |

Sample readings from one run: Rec.2020 covers **1.89x** the xy area of sRGB.
Chroma-search gamut mapping holds hue **7.0x** better than per-channel
clipping. A quarter-resolution gain map costs **+6.8%** and beats shipping two
files by **60%**. The optimizer picked **WebP q70, 17 KB, 90% smaller than
PNG**. The whole application is **256 KB** against a 4 MP JPEG at **563 KB**.

## The hack surface

`window.HDR` exposes the colour kernel. The console is a REPL over the same
functions the slides use:

```js
HDR.gamutMap(HDR.linearToOklch([1, 0, 0], 'rec2020'), 'srgb')
HDR.sceneStats(HDR.renderScene('chrome', 256, 256))
HDR.deck.go('gain')
```

## Layout

```
src/kernel/   pure maths — colour, tone, gain maps, metrics, scenes, SM-2
src/shell/    the applet — display probe, DOM, controls, plot, raster, deck
src/slides/   twelve concepts, one file each
forge.mjs     the weld — ~60 lines, node builtins, refuses a network reference
lint.mjs      oxlint via npx, on the weld — nothing is installed, ever
verify.sh     twelve gates, ending in what they did NOT prove
dist/hdr.html the artifact
```

## Working on it

Read `AGENTS.md` first, then `CLAUDE.md` (the law) and `DOCS/FACTORY.md` (the
mechanism). The queue is the unchecked boxes:

```sh
grep -n '^- \[ \]' openspec/changes/*/tasks.md
```

Nothing is committed by an agent. The visual gate is the owner's and is never
self-certified.
