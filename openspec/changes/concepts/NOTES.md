# NOTES: concepts

Measurements taken from the running artifact. Do not re-derive these; cite them.

Machine at time of measurement: macOS 26.3, Chrome via devtools MCP, DPR 2,
`dynamic-range: standard`, `color-gamut: srgb`, colour depth 30-bit.

**Everything HDR-present is therefore NOT PROVEN.** Slide 01's swatch seam, an
`api`-sourced headroom reading, and any wide-gamut rendering have never been
seen on a display that reports `high`. This is the single largest gap.

---

## The butteraugliLite calibration ladder

Fitted, not derived. 320x200 Sunset frame, JPEG, measured in-browser:

| q | KB | jnd @ scale 60 | jnd @ scale 45 | SSIM | PSNR |
|---|---|---|---|---|---|
| 0.25 | 4.5 | 4.60 | 3.45 | 0.8700 | 24.9 |
| 0.50 | 7.3 | 3.07 | 2.30 | 0.9326 | 27.8 |
| 0.70 | 9.6 | 2.17 | 1.63 | 0.9605 | 30.4 |
| 0.80 | 11.7 | 1.73 | 1.30 | 0.9749 | 32.2 |
| 0.90 | 16.1 | 1.34 | **1.00** | 0.9890 | 34.1 |
| 0.95 | 21.7 | 1.12 | 0.84 | 0.9947 | 35.0 |

Scale **45** was chosen to put q90 at 1.0, matching the Butteraugli convention
where 1.0 is "just noticeable". At the original 60, nothing fell inside a 1.0
budget and the optimizer opened on "none inside budget".

This makes the figure comparable **across images inside this applet**. It does
not make it comparable to real Butteraugli, which this is not, and which it has
never been validated against.

---

## Gamut mapping, after the pipeline-order fix

Neon scene, 160x100 probe, hue shift in degrees, mean over out-of-gamut pixels:

| chroma boost | out of gamut | clip shift | map shift | ratio |
|---|---|---|---|---|
| 1.0 | 37.4% | 4.3 | 4.3 | 1.0x |
| 2.0 | 81.4% | 7.4 | **1.1** | **7.0x** |

Before the fix the same probe read clip 10.3 / map 25.0 — the mapper scoring
0.4x, i.e. worse than clipping. Cause in `tasks.md` step 5.

At boost 1.0 the two tie, and that is correct: at small excursions the CSS
Color 4 JND early exit accepts the clipped candidate, so the two strategies
converge. It is a bad first impression, not a bug — see open task 17.

Kernel-side, on pure Rec.2020 primaries into sRGB (from `kernel.test.js`):

| primary | mapped shift | clipped shift |
|---|---|---|
| red | 0.04 | 5.05 |
| green | 1.67 | 10.10 |
| blue | 2.96 | 18.99 |

---

## Gain map error against subsample

Sunset, 220x140, p99.9 of relative error, weight 1, after the luminance-base fix:

| subsample | overhead | p99.9 error |
|---|---|---|
| 1/1 | +107.3% | **2.4%** |
| 1/4 | +6.8% | 204.4% |
| 1/16 | +0.5% | 230.2% |

At 1/4, by scene: Sunset 204%, Neon 103%, Window **1255%**, Chrome 81%.

Before the fix (per-channel tone-mapped base), subsample 1 read ~80% — the
scalar map could not invert a per-channel transform at any resolution.

**Open finding:** every synthetic scene has hard edges that real photographs do
not — a 210x sun disk, mullion bars against a 30x sky, sub-pixel speculars.
Quarter-resolution gain maps ship successfully in practice; this input set is a
worst case and the default state misrepresents the technique. Open task 16.
**Do not tune the numbers to fix this.**

---

## Colour volume areas

Computed from the primaries, not quoted:

| gamut | xy triangle area | vs sRGB |
|---|---|---|
| sRGB | 0.1122 | 1.00x |
| Display P3 | 0.1522 | 1.36x |
| Rec.2020 | 0.2124 | 1.89x |

Spectral locus: 156 samples, 390–700nm at 2nm, from the Wyman/Sloan/Shirley
multi-lobe Gaussian fit.

---

## Transfer functions, spot check at code 0.5

SDR white 203 nits, peak 1000 nits:

| encoding | nits | one 10-bit step |
|---|---|---|
| sRGB | 43 | ±0.18 |
| PQ | 92 | ±0.91 |
| HLG | 51 | ±0.24 |

sRGB checks out by hand: `srgbToLinear(0.5) = 0.21404 × 203 = 43.4`.

The Barten threshold drawn on the step plot is the ~1% engineering shorthand,
floored at 0.0008. Good to about a factor of two. Labelled as an approximation
in the function's own comment; the full model is an integral over spatial
frequency and is not implemented.

---

## Optimizer and budget

Sunset 480x300, error budget 1.5 jnd: winner **WebP q70, 17 KB, 90% smaller
than the lossless PNG reference**, knee at q80.

Decode, 1280x800 at q78, median of 7 after 2 warm-ups, 4 images at 9 Mbps:
WebP total 457 ms, inside a 2500 ms LCP budget.

AVIF was **not encodable** on the measuring engine — `canvas.toDataURL` returned
a PNG for `image/avif`, which is exactly the lie the prefix check exists to
catch. The AVIF series is therefore absent from every reading above, not zero.

---

## The artifact, measuring itself

253 KB · 27 modules · 195 top-level names · **0 dependencies** ·
60 ms boot to interactive · **0 document-initiated network requests** ·
against one 4.0 MP JPEG at q78 = 563 KB.

Self-reported byte count is exact — verified against `wc -c`.
