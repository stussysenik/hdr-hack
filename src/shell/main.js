/**
 * BOOT — the last module in the weld, and the only one that runs at load.
 *
 * Order matters and is short enough to read in one breath:
 *   1. probe the display once, so slide `boot` and every later slide agree
 *   2. load the ledger, reconcile it against the slides declared in code
 *   3. bind keys, paint the rail, open whatever the URL hash asked for
 *
 * Everything is synchronous. There is nothing to await: no network, no fonts,
 * no module graph. The applet is interactive on the first frame after parse,
 * which is the actual argument for shipping one file.
 */

/** Read once. Media queries are live, so re-reading mid-session is allowed —
 *  slide `boot` re-probes on demand to show a display change taking effect. */
let DISPLAY = null;

function boot() {
  const t0 = performance.now();

  DISPLAY = probeDisplay();
  ledger.load();
  const seeded = ledger.seed(SLIDES, Date.now());

  bindKeys();
  deck.refreshCounts();

  const fromHash = location.hash.slice(1);
  const start = SLIDES.findIndex((s) => s.id === fromHash);
  deck.go(start >= 0 ? start : 0);

  document.documentElement.dataset.boot = 'ready';

  // The boot cost is a fact the applet is entitled to state about itself, and
  // slide `applet` quotes it. Measured, not asserted.
  window.BOOT_MS = performance.now() - t0;
  window.SEEDED = seeded;

  // The hack surface.
  //
  // Deliberate, not a leak. This applet's argument is that a single file can
  // be a complete instrument, and an instrument you cannot poke is a poster.
  // Everything below is already visible in view-source; binding it to one
  // global makes the console a REPL over the same colour kernel the slides
  // use, with no build step between a question and its answer:
  //
  //     HDR.gamutMap(HDR.linearToOklch([1,0,0],'rec2020'), 'srgb')
  //     HDR.sceneStats(HDR.renderScene('chrome', 256, 256))
  //     HDR.deck.go('gain')
  //
  // The cost is one name on `window`. The benefit is that the deck's claims
  // are checkable by the reader rather than merely readable.
  window.HDR = {
    // colour
    srgbToLinear, linearToSrgb, linearToXyz, xyzToLinear, xyzToOklab, oklabToXyz,
    linearToOklch, oklchToLinear, gamutMap, maxChroma, inGamut, PRIMARIES,
    pqEncode, pqDecode, hlgEncode, hlgDecode, headroomStops,
    // pixels
    TONE_OPERATORS, toneApply, exposure, renderScene, sceneStats, SCENES,
    gainEncode, gainDecode, gainWeight, gainCost,
    psnr, ssim, butteraugliLite, knee, efficiency,
    // Formatters, so a kernel result can be pasted somewhere that wants a
    // colour rather than three floats.
    hex, cssColor,
    // machine
    probeDisplay, estimateHeadroom, display: () => DISPLAY,
    // shell
    deck, ledger, slides: SLIDES, build: { bytes: FORGE_BYTES, modules: FORGE_MODULES, names: FORGE_NAMES, deps: FORGE_DEPS },
  };

  // A media-query change means the display genuinely changed underneath us —
  // an HDR video started, the user dragged the window to another monitor, or
  // battery saver dimmed the panel. Re-probe and repaint the current slide.
  for (const q of ['(dynamic-range: high)', '(color-gamut: p3)', '(prefers-reduced-motion: reduce)']) {
    const m = window.matchMedia(q);
    if (m.media === 'not all') continue;
    m.addEventListener('change', () => {
      DISPLAY = probeDisplay();
      deck.live?.render?.(deck.params, false);
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
