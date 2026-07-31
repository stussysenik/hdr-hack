# NOTES: kernel

Findings that cost something to learn. Do not re-derive; cite.

## Tolerances that look sloppy and are not

- **Derived sRGB matrix vs published IEC constants: 1e-3, not 1e-9.** The
  published matrix was computed from a D65 white rounded to four decimals.
  Deriving from the exact primaries lands ~2e-4 away on the blue-Z term
  (0.9505322 derived vs 0.9503041 published). Matching the published rounding
  would mean hardcoding three matrices and losing the ability to derive a
  fourth space from the same eight lines.

- **`maxChroma`: P3 may exceed Rec.2020 by up to 0.0015.** Containment holds
  for the 2D chromaticity triangles, but `maxChroma` slices the 3D volume at
  fixed OKLab lightness, and near the red primary at L=0.6 the P3 slice pokes
  outside the Rec.2020 one. Worst case measured across 96 hue/lightness pairs:
  0.00151 at h=30, L=0.6. Asserting strict order there would assert something
  false.

- **`pqEncode(0)` is 7.3e-7, not 0.** Falls out of the standard's own
  constants: `(c1/1)^m2` with c1=0.8359 and m2=78.84. Below the 12-bit code
  floor (2.4e-4), so it quantises to code 0 and no signal ever carries it.

## Defects found by the gate

1. **`toneReinhardExtended` returned 1.005 above its white point.** Broke the
   0..1 contract every other operator keeps. A caller writing into a
   `Uint8ClampedArray` would never notice until an HDR canvas did. Now clamped.

2. **The neon scene was authored in non-negative sRGB** while claiming
   out-of-gamut emitters, so every downstream gamut demo had nothing to map.
   Emitters are now authored in Rec.2020 and converted, producing genuine
   negative channels. This is why `scene.js` imports from `color.js` — the only
   cross-module dependency inside the kernel.

## SM-2 ordering, the one place implementations differ

The ease adjustment lands **before** the interval multiply, so `easy` compounds
its own bonus into the current interval: 10 days at ease 2.5 gives
`10 × (2.5 + 0.15) × 1.3 = 34`, not `10 × 2.5 × 1.3 = 33`. Anki does the same.
Pinned by a test with the arithmetic in the assertion message.

`hard` uses a 1.2 multiplier, not a value below 1. A multiplier under 1 turns
"hard" into a slow lapse and the deck stalls.

## Out-of-gamut share of the neon scene, by brightness

Measured on a 64x48 render, negative channels only (magnitude above 1 is
headroom, not gamut — conflating the two is the most common HDR mistake):

| luminance threshold | lit pixels | out of gamut |
|---|---|---|
| Y > 1.0 | 86 | **100%** |
| Y > 0.2 | 131 | 97% |
| Y > 0.02 | 1022 | 37% |

The 37% is not a failure. Four differently coloured halos overlapping average
back toward neutral, which is physically right. Banding the statistic by
brightness says more than one average would.

## Architecture note

`display.js` started in `src/kernel/` and was moved to `src/shell/` when the
purity gate caught it touching `document`, `screen` and `navigator`. It is a
probe, not maths. The gate found a real misplacement on its first run.
