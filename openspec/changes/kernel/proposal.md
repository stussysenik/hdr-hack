# Proposal: kernel

## Why

Every claim the deck makes about colour is either measured or it is decoration.
A slide that prints "Rec.2020 is about twice sRGB" without computing it is a
blog post with a canvas element. So the maths lives in one pure layer with no
DOM, and `node --test` is the thing that decides whether a claim may be shown.

The second reason is size. Deriving the RGB↔XYZ matrix from five chromaticity
pairs is eight lines and yields sRGB, Display P3 and Rec.2020 from one function.
Hardcoding three matrices is three constants that cannot produce a fourth space
and cannot be checked against their own primaries.

## What Changes

- `src/kernel/color.js` — 3x3 algebra, primaries→matrix derivation, sRGB
  transfer (IEC 61966-2-1), OKLab/OKLCh (Ottosson), gamut membership, CSS
  Color 4 chroma-search gamut mapping, PQ (SMPTE ST 2084), HLG (ITU-R BT.2100),
  headroom in stops.
- `src/kernel/tone.js` — six operators sharing one contract (0..1 out,
  monotonic, f(0)=0), plus `toneApply` exposing the per-channel ↔ luminance mix
  as a single parameter.
- `src/kernel/gainmap.js` — ISO 21496-1 style scalar log-ratio encode/decode,
  headroom-derived weight, byte cost model.
- `src/kernel/metric.js` — PSNR, SSIM, `butteraugliLite`, elbow finder.
- `src/kernel/scene.js` — four synthetic HDR scenes from a seeded PRNG, each
  chosen to break a different stage of the pipeline.
- `src/kernel/srs.js` — SM-2 with Anki's four-button front end. `now` is always
  a parameter; a scheduler that reads the wall clock can only be tested by
  waiting.
- `test/kernel.test.js` — the gate.

## Falsifier

The central claim is "the deck's colour numbers are correct". It is falsified by
any kernel test failing, or by a slide printing a figure the kernel cannot
reproduce. Both are mechanical.

## Non-goals

- No DOM, no canvas, no rendering. Anything that needs a browser belongs in
  `deck` or `concepts`.
- No real Butteraugli. `butteraugliLite` is an approximation and is named as
  one everywhere it appears.
- No ICC profile parsing, no CMM, no chromatic adaptation. Every space here
  shares D65, which is exactly why they are directly comparable.
