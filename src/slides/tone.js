/**
 * 07 · TONE MAPPING
 *
 * Six operators, one scene, and a slider that exposes the trade nobody puts in
 * the UI: whether to apply the curve per channel or to luminance.
 *
 *   per channel   red saturates before green, so a hot orange slides yellow
 *                 and then white. Highlights keep their punch and lose their
 *                 identity. This is what "filmic" mostly means.
 *   luminance     scale all three channels by one factor. Hue is preserved
 *                 exactly — provably, and the kernel test asserts it — but a
 *                 highlight that should bloom to white stays stubbornly
 *                 coloured and reads as plastic.
 *
 * Neither is right. Every shipping colour pipeline sits somewhere between, and
 * the mix slider here is that dial made explicit rather than baked into a LUT.
 *
 * The default operator is Khronos PBR Neutral because this deck is about image
 * optimization: it is the only one of the six that leaves in-gamut colour
 * completely untouched below its knee, so a product photo's brand red survives.
 */

const SLIDE_TONE = {
  id: 'tone',
  title: 'Tone mapping',
  claim:
    'Fitting an unbounded scene into a bounded display is a choice about what to throw away. ' +
    'Applied <b>per channel</b> a curve shifts hue and keeps punch; applied to <b>luminance</b> it ' +
    'holds hue exactly and goes plastic. Everything shipping lives between the two.',

  params: [
    {
      k: 'op', kind: 'seg', label: 'Operator', value: 'neutral', showNote: true,
      options: Object.entries(TONE_OPERATORS).map(([v, o]) => ({ v, label: o.label, note: o.note })),
    },
    {
      k: 'scene', kind: 'seg', label: 'Scene', value: 'sunset',
      options: Object.entries(SCENES).map(([v, s]) => ({ v, label: s.label })),
    },
    {
      k: 'ev', kind: 'range', label: 'Exposure', min: -3, max: 4, step: 0.05, value: 0,
      unit: 'stops', fmt: fmtStops,
      note: 'Applied in linear light, before the curve. The other order breaks it.',
    },
    {
      k: 'mix', kind: 'range', label: 'Hue preservation', min: 0, max: 1, step: 0.01, value: 0.5,
      fmt: (v) => (v === 0 ? 'per channel' : v === 1 ? 'luminance' : v.toFixed(2)),
      note: '0 shifts hue and keeps punch. 1 holds hue and desaturates.',
    },
  ],

  cards: [
    {
      front: 'Why must exposure be applied before the tone curve, not after?',
      back: 'The curve is non-linear and saturating. After it, anything above the knee has already been compressed to nearly the same value, so multiplying does almost nothing — the control goes dead exactly where you need it.',
    },
    {
      front: 'What makes Khronos PBR Neutral the right default for product and commerce imagery?',
      back: 'It is the <b>identity function</b> below its knee at 0.76, so an in-gamut brand colour comes out bit-exact. ACES and Hable move every value, including ones that never needed touching.',
    },
    {
      front: 'Why does per-channel tone mapping shift hue?',
      back: 'Each channel hits the curve\'s shoulder at a different input level. Once red is compressed and green is not, their ratio changes — and hue is that ratio. A hot orange walks toward yellow, then white.',
    },
    {
      front: 'What is the visual cost of tone mapping luminance only?',
      back: 'Hue is preserved exactly, but highlights <b>do not desaturate</b>. Real bright light bleaches toward white; a highlight that stays fully saturated reads as plastic or cartoon-like.',
    },
    {
      front: 'What does plain Reinhard, x/(1+x), never do?',
      back: 'Reach 1.0. It approaches white asymptotically, so nothing in the image is ever pure white and the result looks flat and slightly grey.',
    },
  ],

  mount(work, api) {
    const capImg = caption('Tone mapped', '');
    const canvas = h('canvas');
    const capCurve = caption('Operator curves', 'linear in, display out');
    const curve = h('canvas', { style: { height: '182px' } });

    work.append(
      h('div.frame.grow', [capImg, canvas]),
      h('div.frame', [capCurve, curve]),
    );

    let P = deck.params;
    let buf = null;
    let key = '';
    const source = (w, hh) => {
      const k = `${P.scene}:${w}x${hh}`;
      if (k !== key) {
        buf = renderScene(P.scene, w, hh);
        key = k;
      }
      return buf;
    };

    const raster = new Raster(canvas, (w, hh) =>
      floatToImageData(source(w, hh), w, hh, {
        exposure: P.ev,
        tone: TONE_OPERATORS[P.op].fn,
        mode: P.mix,
      }),
    );

    const plot = new Plot(curve, { pad: { l: 38, r: 12, t: 12, b: 22 }, draw: (p) => toneDrawCurves(p, P) });

    return {
      render(params, fast) {
        P = params;
        raster.update(fast);
        plot.render();

        // Measure the consequence on a small probe: how much is pinned at
        // white, and how far the hue moved from the linear original.
        const probe = source(140, 90);
        const fn = TONE_OPERATORS[P.op].fn;
        let white = 0;
        let black = 0;
        let shift = 0;
        let n = 0;
        const total = probe.length / 3;

        for (let i = 0; i < probe.length; i += 3) {
          const src = exposure([probe[i], probe[i + 1], probe[i + 2]], P.ev);
          const out = toneApply(src, fn, P.mix);
          if (out.every((c) => c > 0.998)) white++;
          if (out.every((c) => c < 0.004)) black++;
          const Y = luminance(src);
          if (Y > 0.15 && n < 500) {
            n++;
            const a = linearToOklch(src.map((c) => Math.max(0, c)), 'srgb')[2];
            const b = linearToOklch(out.map((c) => Math.max(1e-6, c)), 'srgb')[2];
            const d = Math.abs(((a - b + 540) % 360) - 180);
            if (isFinite(d)) shift += d;
          }
        }

        const hueShift = n ? shift / n : 0;
        capImg.set(`${TONE_OPERATORS[P.op].label} · ${TONE_OPERATORS[P.op].note}`);
        capCurve.set(`${TONE_OPERATORS[P.op].label} highlighted`);

        api.status([
          ['operator', TONE_OPERATORS[P.op].label],
          ['exposure', fmtStops(P.ev)],
          ['clipped white', fmtPct(white / total, 2), white / total > 0.02 ? 'bad' : ''],
          ['crushed black', fmtPct(black / total, 2), black / total > 0.05 ? 'warn' : ''],
          ['hue shift', `${hueShift.toFixed(1)} deg`, hueShift > 5 ? 'warn' : 'hot'],
          ['mode', P.mix === 0 ? 'per channel' : P.mix === 1 ? 'luminance' : `mix ${P.mix.toFixed(2)}`],
        ]);
      },
      destroy() {
        raster.destroy();
        plot.destroy();
      },
    };
  },
};

function toneDrawCurves(p, P) {
  p.scales({ xmin: 0, xmax: 8, ymin: 0, ymax: 1.05 });
  p.grid({
    xticks: [0, 1, 2, 4, 6, 8],
    yticks: [0, 0.25, 0.5, 0.75, 1],
    xfmt: (v) => (v === 1 ? 'white' : String(v)),
    yfmt: (v) => v.toFixed(2),
    xlabel: 'linear in',
    ylabel: 'out',
  });

  // Every operator, dim, so the chosen one is read against its alternatives
  // rather than in isolation.
  for (const [k, op] of Object.entries(TONE_OPERATORS)) {
    if (k === P.op) continue;
    p.fn(op.fn, { color: 'rgba(157,157,166,0.28)', width: 1 });
  }
  p.fn(TONE_OPERATORS[P.op].fn, { color: '#5cc8ff', width: 2 });

  // Identity, to show exactly where each curve departs from doing nothing.
  p.fn((x) => Math.min(1.05, x), { color: 'rgba(242,242,245,0.2)', width: 1, dash: [3, 3] });
  p.vline(1, { color: 'rgba(242,242,245,0.3)', dash: [2, 3], label: 'display white' });

  // The exposure the image is actually using, marked on the input axis.
  const k = Math.pow(2, P.ev);
  if (k > p.s.xmin && k < p.s.xmax) {
    p.vline(k, { color: '#ffb454', dash: [2, 2], label: `1.0 lands at ${k.toFixed(2)}` });
  }

  p.frame();
}
