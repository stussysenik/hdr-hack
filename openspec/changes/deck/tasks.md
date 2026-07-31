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

- [x] 8. `bounds` gate in `verify.sh` — no file in `src/slides/` may name
      `#bar`, `#rail`, `#status` or `#inspector`. One grep, passing.
- [x] 9. `deck.fault(stage, e)` takes over the status bar on a caught mount,
      render or first-render failure, printing `fault` and `reason` marked
      `bad`. Appending would have left the dead slide's last readings beside
      the error, and a stale reading next to a fault is a reading nothing
      produced. All three catch sites now route through it.
- [x] 10. Recorded as a decision in `proposal.md` under Non-goals, so it is
      spec rather than an unlabelled behaviour a future pass could "fix".
      Open to the owner's veto; the code comment at `deck.js:85` says the same
      thing at the site.

## Owner

- [ ] 11. **Visual gate, not yet run.** `node serve.mjs`, walk all twelve
      concepts, and judge density, rhythm, colour and motion. No agent has
      looked at this surface and none may. This is the gate that matters.

## Session log

- 2026-07-31 — `display.js` moved `src/kernel/` → `src/shell/`. The purity gate
  caught it touching `document`, `screen` and `navigator` on its first run. It
  is a probe, not maths. MANIFEST updated; no import sites changed because the
  weld shares one scope.
