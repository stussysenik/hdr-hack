# Tasks: deck

Gate: the artifact boots with **zero console errors**, and every slide mounts,
accepts every control input, and tears down without stranding the deck.

- [x] 1. `shell.html` + `shell.css` — the five-region grid, token set, controls,
      modal, review face, ledger. 11/12/14 chrome type, 24px rows, 8px gutters,
      1px hairlines, 2/4/6 radii, monochrome plus one state accent declared
      twice so a P3 panel gets the wider value and sRGB gets an exact fallback.
- [x] 2. `dom.js` — `h`, `icon`, formatters, modal with focus return. Copy uses
      `execCommand` rather than the Clipboard API because the latter prompts on
      a `file://` origin.
- [x] 3. `controls.js` — range (with shift-arrow ten-step, and a filled track),
      seg, toggle, button, drop (all four drag handlers, including the
      `preventDefault` on `dragover` that stops the browser navigating away).
      Plus `caption` and `factGrid`.
- [x] 4. `plot.js` — DPR-scaled backing store, half-pixel hairlines,
      ResizeObserver, log and linear scales, curves, dots, vlines, tick
      generation.
- [x] 5. `raster.js` — `floatToImageData`, `imageDataToFloat`, box downsample,
      bilinear gain upsample, `Raster` with coarse-then-refine, `blit`.
- [x] 6. `raster.js` — **defect found and fixed:** the pipeline ran gamut
      mapping *before* the tone curve. `gamutMap` sees OKLab L > 1 on any
      above-white value, correctly answers "no such colour", and returns white
      — so every highlight became a white blob and the mapper measured *worse*
      than clipping. Order is now exposure → tone → gamut, documented at the
      top of the file with all three swap failures named.
- [x] 7. `deck.js` + `main.js` — slide contract, hash routing, rail with
      per-slide due dots, status bar, key map, `window.HDR`. Verified: boot to
      interactive **60 ms**, all 12 slides mount, and a sweep driving every
      range to min/max/mid, clicking every seg option and toggling every switch
      produced **0 errors**.

## Open

- [ ] 8. The slide boundary is convention, not a gate. Add a lint to
      `verify.sh`: no file in `src/slides/` may reference `#bar`, `#rail`,
      `#status` or `#inspector` by selector. One grep.
- [ ] 9. `deck.render` catches a slide's mount/render failure and prints a note
      into the work area, but the failure is only visible in the console. The
      caught error should also land in the status bar, or the deck looks fine
      while a concept is silently dead.
- [ ] 10. Slide parameter state is rebuilt on every visit by design (a slide is
      an argument; re-entering restates it). Confirm this is wanted before
      anyone "fixes" it into persistence — it is a decision, not an oversight.

## Owner

- [ ] 11. **Visual gate, not yet run.** `node serve.mjs`, walk all twelve
      concepts, and judge density, rhythm, colour and motion. No agent has
      looked at this surface and none may. This is the gate that matters.

## Session log

- 2026-07-31 — `display.js` moved `src/kernel/` → `src/shell/`. The purity gate
  caught it touching `document`, `screen` and `navigator` on its first run. It
  is a probe, not maths. MANIFEST updated; no import sites changed because the
  weld shares one scope.
