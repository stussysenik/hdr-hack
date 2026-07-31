# Proposal: concepts

## Why

One concept per page, in the sli.dev sense: a page that argues two things
argues neither. Twelve pages, each with a claim in one editorial line and a
live demo that could falsify it.

The through-line is that the reader's own machine is the instrument. The deck
opens by measuring their display and closes by measuring itself. In between,
every number on screen was computed from pixels that exist, not quoted from a
benchmark run on somebody else's laptop.

## What Changes

Twelve modules in `src/slides/`, each declaring one `SLIDE_*` object.

| # | id | Concept | The live demo |
|---|---|---|---|
| 01 | `boot` | This machine | capability probe; sRGB and P3 red side by side |
| 02 | `ratio` | White is a ratio | code→nits for sRGB vs PQ, reference white draggable |
| 03 | `headroom` | Headroom | clipped vs headroom render, log2 histogram |
| 04 | `volume` | The colour volume | CIE 1931 horseshoe from an analytic CMF fit |
| 05 | `map` | Gamut mapping | clip / map / flag on Rec.2020 emitters, measured hue shift |
| 06 | `curve` | Transfer functions | sRGB/PQ/HLG, and step size against the visibility threshold |
| 07 | `tone` | Tone mapping | six operators, per-channel ↔ luminance mix |
| 08 | `gain` | Gain maps | base, map, reconstruction; byte cost and error |
| 09 | `band` | Banding | quantise + dither, loupe, measured flat-run length |
| 10 | `optimize` | The optimizer | live encode across formats and qualities, knee |
| 11 | `cost` | The budget | measured decode latency vs transfer, LCP verdict |
| 12 | `applet` | One file | the artifact measuring itself against one photograph |

47 flashcards are declared across the twelve, seeded into the ledger.

## Falsifier

Each slide's claim is falsifiable by its own readout. Concretely: slide 05
claims chroma-search mapping beats per-channel clipping on hue, and prints both
figures. When that ratio read `0.4x better`, the slide was wrong — and it said
so out loud, which is the property being bought.

## Non-goals

- No photographs. The artifact has no network, so scenes are computed. The
  cost is that synthetic scenes have hard edges real photographs do not, which
  is a live finding — see NOTES.md.
- No WebGL. Everything is 2D canvas and typed arrays; a shader would be faster
  and would put the maths somewhere the reader cannot read it.
- No video, no HDR canvas output. `configureHighDynamicRange` is detected and
  reported on slide 01, and used nowhere — support is too thin to build on.
- No thirteenth concept without deleting one. Twelve is the budget.
