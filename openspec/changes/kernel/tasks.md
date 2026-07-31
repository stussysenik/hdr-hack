# Tasks: kernel

One step → run → inspect → next. Never commit or stage. Ambiguity goes to
`NOTES.md`, never improvised around. `[x]` means verified-and-wired.

Gate: `node --test 'test/*.test.js'` — **49 passing, 0 failing.**

- [x] 1. `color.js` — 3x3 algebra with a singular-matrix refusal; primaries →
      matrix derivation for sRGB, P3, Rec.2020. Verified: all three map white
      to D65 at Y=1 within 1e-4, and the derived sRGB matrix matches the
      published IEC constants within 1e-3. The 1e-3 (not 1e-9) is real and
      explained in the test: the published matrix used a rounded D65.
- [x] 2. `color.js` — sRGB transfer, piecewise. Round-trips across 101 samples
      at 1e-9; anchors at 0, 1, and 0.5 → 0.21404114.
- [x] 3. `color.js` — OKLab/OKLCh. Round-trips at 1e-9, white is L=1 C=0,
      lightness monotonic in luminance over 41 steps.
- [x] 4. `color.js` — `gamutMap`, CSS Color 4 chroma search. Verified on all
      three Rec.2020 primaries: mapped hue shift < 3 deg, clipping shifts
      5x–9x more. No-op on an in-gamut colour (0 steps).
- [x] 5. `color.js` — PQ and HLG. PQ round-trips 7 reference nit values,
      monotonic over 271 samples, unity at 10000 nits. HLG round-trips both
      segments and they meet exactly at 0.5.
- [x] 6. `tone.js` — six operators. All anchored at 0, bounded in 0..1 and
      monotonic over 2001 samples. **Defect found and fixed:** extended
      Reinhard returned 1.005 above its white point, breaking the contract
      every other operator keeps. Now clamped.
- [x] 7. `tone.js` — `toneApply`. Luminance mode holds hue to 1e-6; per-channel
      shifts it by more than 2 deg. This is the property slides 05 and 08
      depend on.
- [x] 8. `gainmap.js` — encode/decode round trip. Worst relative error **1.4%**
      on a 6-stop ramp, inside the 2% budget set by 8-bit quantisation.
      Weight 0 returns the base untouched; weight clamps at full gain.
- [x] 9. `metric.js` — PSNR infinite on identity and refusing size mismatch;
      SSIM 1.0 on identity and dropping below 0.9 on contrast loss; the elbow
      finder locating q70 in a synthetic five-point curve.
- [x] 10. `scene.js` — four scenes, deterministic across two renders, finite,
      each spanning more than 4 stops with peak above display white.
- [x] 11. `scene.js` — **defect found and fixed:** the neon scene claimed
      out-of-gamut emitters while being authored in non-negative sRGB, so every
      downstream gamut demo had nothing to map. Emitters are now authored in
      Rec.2020 and converted, producing genuine negative channels. Verified:
      100% of above-white pixels and >90% of bright pixels are out of sRGB,
      while the other three scenes are exactly 0%.
- [x] 12. `srs.js` — SM-2. Learning steps, easy-skip to 4 days, review growth by
      ease, lapse keeping 30% of the old interval, ease floor at 1.3 after 40
      failures, purity (grading never mutates its input), queue ordering and
      new-card cap, retention, forecast, pack/unpack, Anki TSV export.

## Open

- [x] 13. `butteraugliLite` has no test pinning its **absolute scale** — only
      its inputs. The calibration constant (45) was fitted in a browser against
      a JPEG quality ladder and that ladder is recorded in
      `../concepts/NOTES.md`, but node cannot encode JPEG so the fit cannot be
      re-derived by the gate. Monotonicity is pinned instead. Verified: zero
      on identity to 1e-9, and strictly rising across a five-rung damage ladder
      at amplitudes 2, 6, 12, 24, 48. The damage alternates sign per pixel so
      the block mean is preserved and only local contrast moves — the failure
      PSNR is blind to and this metric exists to catch. **50/50 tests.**

## Owner

- Nothing outstanding.
