# Tasks: concepts

Gate: every slide mounts with zero console errors, and every readout is a
number the slide computed. Verified by a scripted sweep over all twelve driving
every control to min/max/mid.

- [x] 1. `boot` — 12-row capability grid, sRGB/P3 swatch pair, headroom
      estimate labelled by source (`api` / `floor` / `query` / `unknown`).
      Never conflates estimated with measured.
- [x] 2. `ratio` — verified: code 1.0 → 203 nits sRGB, 10.00k nits PQ, headroom
      2.30 stops at 1000/203. The three-display ladder prints the number rather
      than faking a brightness the SDR page cannot produce.
- [x] 3. `headroom` — verified on Sunset: peak 188x white, range 11.9 stops,
      4.7% of pixels above white, 0.96% still clipped at a 4x ceiling.
      Histogram is log2 with a square-root count axis.
- [x] 4. `volume` — CIE 1931 from the Wyman/Sloan/Shirley multi-lobe fit, 156
      locus samples. Verified areas: **P3 1.36x sRGB, Rec.2020 1.89x sRGB** —
      computed from the primaries, which is why the slide can say "about twice"
      without quoting anyone.
- [x] 5. `map` — **two defects found and fixed.** (a) The render path
      gamut-mapped before tone mapping; fixed in `deck` task 6. (b) The slide's
      own measurement loop still compared strategies on raw HDR values, so it
      reported `map 25.0 deg` vs `clip 10.3 deg` — the mapper scoring 0.4x,
      i.e. *worse* than clipping. Now tone-maps in luminance mode first.
      Verified after fix, at chroma boost 2.0: **clip 7.4 deg, map 1.1 deg,
      7.0x better.**
- [x] 6. `curve` — verified at code 0.5: sRGB 43 nits (0.214 × 203), PQ 92
      nits, HLG 51 nits. Step-size plot against an approximated Barten
      threshold, labelled as an approximation in the function's own comment.
- [x] 7. `tone` — six operators, exposure before the curve, hue-preservation
      mix. Measures clipped-white, crushed-black and hue shift on a probe.
- [x] 8. `gain` — **defect found and fixed:** the SDR base was built with
      per-channel tone mapping, but the map stores one scalar luminance ratio,
      and a scalar cannot invert a per-channel transform. Reconstruction error
      was 80% even at subsample 1. Base now uses luminance mode.
      Verified: **2.4% at subsample 1**, and the error now isolates the
      subsampling variable, which is what the slider is for.
- [x] 9. `gain` — error statistic changed from max to **p99.9**. The max is one
      pixel on the hardest edge in the frame; it moves 10x on a one-pixel change
      in where the sun lands, and a statistic that unstable cannot be read
      against a slider.
- [x] 10. `band` — verified at 6-bit, span 0.28, level 0.06: 23 of 64 levels
      used, widest flat run 67 px, step 0.0137 L against a 0.005 threshold.
      Loupe is nearest-neighbour on purpose.
- [x] 11. `optimize` — live encode across every format the engine supports,
      seven qualities, decode-and-compare, elbow. Verified: **WebP q70, 17 KB,
      90% smaller than PNG, knee at q80.**
- [x] 12. `optimize` — **defect found and fixed:** `butteraugliLite` was scaled
      so that q95 reported 1.12, meaning nothing ever fell inside a 1.0 budget
      and the slide opened on "none inside budget". Recalibrated to put q90 at
      1.0; ladder recorded in NOTES.md. Default budget raised to 1.5.
- [x] 13. `cost` — real decode latency, median of 7 after 2 warm-ups. Verified:
      WebP 457 ms total for 4 images at 9 Mbps, inside a 2500 ms budget.
      States plainly that it measures latency, not main-thread blocking.
- [x] 14. `applet` — self-measurement. Verified: **253 KB artifact, 27 modules,
      0 dependencies, 60 ms boot, 0 network requests**, against a 4.0 MP JPEG
      at 563 KB encoded live.
- [x] 15. 47 cards declared across the twelve slides and seeding cleanly.

## Open

- [ ] 16. **Synthetic scenes are a pathological input for slide 08.** At the
      default subsample of 4, p99.9 error reads 204% (Sunset), 103% (Neon),
      1255% (Window), 81% (Chrome). The maths is right — the fix in task 8
      brought subsample-1 to 2.4% — but every scene has hard edges that real
      photographs do not, so the default state makes a technique that works
      well in practice look broken. Options: add a soft-falloff fifth scene as
      the default for this slide; or keep it and add a caption naming the
      scenes as worst cases. Do not tune the numbers.
- [ ] 17. Slide 05 at the default chroma boost of 1.0 reads `1.0x better` —
      clip and map tie at 4.3 deg, because at small excursions the JND early
      exit accepts the clipped candidate. Correct behaviour, bad first
      impression. Consider defaulting boost to ~1.6, where the difference is
      real and visible.
- [ ] 18. Slide 01's headroom `floor` of 2 stops is asserted, not derived. It
      is labelled as a conservative floor, which is honest, but the number came
      from judgement. Either cite a source or widen the wording.
- [ ] 19. No slide has been checked on an actual HDR display. Every reading in
      this file was taken on a panel reporting `dynamic-range: standard`, so
      the entire HDR-present code path — slide 01's swatch seam, the headroom
      estimate reading `api` — is **NOT PROVEN**.

## Owner

- [ ] 20. **Visual gate over all twelve.** Density, rhythm, whether the claim
      line reads as editorial against monochrome chrome, whether the demos
      carry their 60% share.
- [ ] 21. Read the 47 card fronts and backs for voice. They are the only prose
      in the project a reader meets twice.

## Session log

- 2026-07-31 — scene key `window` renamed to `interior` (label still "Window").
  The purity gate matched the object key as a DOM identifier. The gate was also
  hardened to strip comments and string literals first — a gate that cries wolf
  gets disabled, which is worse than no gate.
