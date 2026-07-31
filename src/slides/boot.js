/**
 * 01 · THIS MACHINE
 *
 * The deck opens by measuring the reader's display, because every argument
 * that follows is conditional on it. A page that explains HDR to someone on an
 * SDR panel and never says so is teaching them to nod.
 *
 * The two swatches are the load-bearing demo. Both are pure red. One is
 * `rgb(255 0 0)`, one is `color(display-p3 1 0 0)`. On an sRGB panel they are
 * the same pixel and the reader sees one rectangle. On a P3 panel the second
 * is visibly more saturated. No API reports this as reliably as the reader's
 * own eye, and it takes zero code to ask.
 */

/** Render a capability as a value plus the state that colours it. */
function bootRow(label, value, good) {
  const state = value == null ? '' : good === false ? 'no' : good === true ? 'yes' : '';
  return [label, value == null ? 'unknown' : value, state];
}

const SLIDE_BOOT = {
  id: 'boot',
  title: 'This machine',
  claim:
    'Every claim in this deck is conditional on the panel in front of you. ' +
    'These numbers are read live from the engine, not inferred from a user-agent string.',

  params: [
    {
      kind: 'button',
      icon: 'reset',
      label: 'Re-probe',
      act: () => {
        DISPLAY = probeDisplay();
        deck.live?.render?.(deck.params, false);
      },
    },
  ],

  cards: [
    {
      front: 'Which CSS media query asks whether the display can present HDR?',
      back: '<code>@media (dynamic-range: high)</code> — and its video-only sibling <code>(video-dynamic-range: high)</code>. A panel can answer <code>high</code> for video and <code>standard</code> for CSS, so the two are not interchangeable.',
    },
    {
      front: 'Why can a media query the browser does not understand not be treated as a "no"?',
      back: 'An unknown query parses to <code>not all</code>, which never matches — indistinguishable from a genuine negative. Check <code>matchMedia(q).media !== "not all"</code> to tell "the answer is no" from "the question was not understood".',
    },
    {
      front: 'Is there a web API that reports a display\'s HDR headroom in stops?',
      back: 'Not one that has shipped broadly. <code>(dynamic-range: high)</code> is a boolean, and <code>screen.highDynamicRangeHeadroom</code> is a proposal. Everything else is an estimate and should be labelled as one.',
    },
  ],

  mount(work, api) {
    const swatches = h('div.frame', [
      caption('Same red, two colour spaces', 'rgb(255 0 0) · color(display-p3 1 0 0)'),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', height: '132px' } }, [
        h('div', {
          style: {
            background: 'rgb(255 0 0)',
            display: 'flex',
            alignItems: 'flex-end',
            padding: '8px',
            font: '10px ui-monospace, monospace',
            color: 'rgba(0,0,0,0.65)',
          },
        }, 'sRGB'),
        h('div', {
          style: {
            background: 'color(display-p3 1 0 0)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'flex-end',
            padding: '8px',
            font: '10px ui-monospace, monospace',
            color: 'rgba(0,0,0,0.65)',
          },
        }, 'Display P3'),
      ]),
      h('div.legend', [
        h('span', 'One rectangle — sRGB panel.'),
        h('span', 'A visible seam — wide-gamut panel.'),
      ]),
    ]);

    const grid = factGrid([
      ['Dynamic range', '—'],
      ['Video range', '—'],
      ['Colour gamut', '—'],
      ['Bit depth', '—'],
      ['Pixel ratio', '—'],
      ['Canvas P3', '—'],
      ['Canvas HDR', '—'],
      ['CSS oklch()', '—'],
      ['dynamic-range-limit', '—'],
      ['AVIF encode', '—'],
      ['WebP encode', '—'],
      ['Cores', '—'],
    ]);

    const headroomNote = h('p.note');

    work.append(
      grid,
      h('div.split.two.grow', [
        swatches,
        h('div.frame', [
          caption('Headroom', 'estimate'),
          h('div', { style: { padding: '10px 12px' } }, [headroomNote]),
        ]),
      ]),
    );

    return {
      render() {
        const d = DISPLAY;
        const yn = (v) => (v == null ? null : v ? 'yes' : 'no');

        for (const [label, value, state] of [
          bootRow('Dynamic range', yn(d.dynamicRange) && (d.dynamicRange ? 'high' : 'standard'), d.dynamicRange),
          bootRow('Video range', yn(d.videoDynamicRange) && (d.videoDynamicRange ? 'high' : 'standard'), d.videoDynamicRange),
          bootRow('Colour gamut', d.gamutRec2020 ? 'rec2020' : d.gamutP3 ? 'p3' : d.gamutP3 === false ? 'srgb' : null, d.gamutP3),
          bootRow('Bit depth', d.colorDepth ? `${d.colorDepth} bit` : null, d.colorDepth >= 30),
          bootRow('Pixel ratio', `${d.pixelRatio}x`, null),
          bootRow('Canvas P3', yn(d.canvasP3), d.canvasP3),
          bootRow('Canvas HDR', yn(d.canvasHdr), d.canvasHdr),
          bootRow('CSS oklch()', yn(d.cssOklch), d.cssOklch),
          bootRow('dynamic-range-limit', yn(d.cssDynamicRangeLimit), d.cssDynamicRangeLimit),
          bootRow('AVIF encode', yn(d.encoders['image/avif']), d.encoders['image/avif']),
          bootRow('WebP encode', yn(d.encoders['image/webp']), d.encoders['image/webp']),
          bootRow('Cores', d.cores ? String(d.cores) : null, null),
        ]) {
          grid.set(label, value, state);
        }

        const est = estimateHeadroom(d);
        const source = {
          api: 'reported by the engine',
          floor: 'a conservative guess, not a reading — the media query carries no number, and the real figure is higher and unmeasurable from script',
          query: 'the display answered <code>standard</code>, so there is nothing above white',
          unknown: 'this engine cannot answer the question at all',
        }[est.source];

        headroomNote.innerHTML =
          `<b>${est.stops.toFixed(1)} stops</b> above SDR white — ${source}. ` +
          `At that figure, display white sits at <b>1.0</b> and the brightest ` +
          `representable value at <b>${Math.pow(2, est.stops).toFixed(1)}x</b> it. ` +
          `Concept 03 replaces this estimate with something your own eye confirms.`;

        api.status([
          ['range', d.dynamicRange == null ? 'unknown' : d.dynamicRange ? 'high' : 'standard', d.dynamicRange ? 'hot' : ''],
          ['gamut', d.gamutRec2020 ? 'rec2020' : d.gamutP3 ? 'p3' : 'srgb', d.gamutP3 ? 'hot' : ''],
          ['depth', d.colorDepth ? `${d.colorDepth}bit` : '—'],
          ['dpr', `${d.pixelRatio}x`],
          ['headroom', `${est.stops.toFixed(1)} stops`, est.source === 'api' ? 'hot' : 'warn'],
          ['source', est.source],
        ]);
      },
    };
  },
};
