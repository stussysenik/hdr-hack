/**
 * 06 · TRANSFER FUNCTIONS
 *
 * A transfer function decides how the code values in a file are spread across
 * the luminances a display can make. It is a budgeting problem: you have
 * 256 or 1024 numbers and several orders of magnitude to cover, and the eye's
 * sensitivity is not uniform across them.
 *
 *   sRGB  ~2.2 gamma with a linear toe. Tuned for 0-100 nits, 8 bits, CRTs.
 *         Runs out of precision immediately if you stretch it to 1000 nits.
 *   PQ    fitted to the Barten contrast sensitivity model, so every code step
 *         is roughly one just-noticeable difference from 0.005 to 10,000 nits.
 *         That is why 10-bit PQ does not band and 10-bit gamma does.
 *   HLG   scene-referred and relative: the bottom half is a square root, the
 *         top half a log. An SDR display can show an HLG signal directly and
 *         get something reasonable, which is the entire reason broadcast chose
 *         it over PQ.
 *
 * The lower plot is the payoff: the size of one code step, in nits, at every
 * level. Where the step is larger than the eye's threshold, the image bands.
 */

const CURVE_ENCODINGS = {
  srgb: {
    label: 'sRGB',
    color: '#5cc8ff',
    // Relative: scaled by whatever the display calls white.
    nits: (code, white) => srgbToLinear(code) * white,
    note: 'relative, ~2.2 gamma with a linear toe',
  },
  pq: {
    label: 'PQ',
    color: '#ffb454',
    nits: (code) => pqDecode(code),
    note: 'absolute, 0 to 10,000 nits, Barten-fitted',
  },
  hlg: {
    label: 'HLG',
    color: '#ff6b6b',
    // HLG's OOTF maps scene-linear to display-linear with a system gamma that
    // depends on peak luminance. 1.2 at 1000 nits is the BT.2100 reference.
    nits: (code, white, peak) => {
      const scene = hlgDecode(code);
      const gamma = 1.2 + 0.42 * Math.log10(peak / 1000);
      return Math.pow(scene, gamma) * peak;
    },
    note: 'relative, scene-referred, SDR-compatible',
  },
};

const SLIDE_CURVE = {
  id: 'curve',
  title: 'Transfer functions',
  claim:
    'You have 1024 numbers and four orders of magnitude to spend them on. <b>PQ</b> spends them ' +
    'where the eye can tell them apart; <b>sRGB gamma</b> spends them where a 1996 CRT could. ' +
    'That difference is why 10-bit PQ holds a smooth sky and 10-bit gamma does not.',

  params: [
    {
      k: 'bits', kind: 'seg', label: 'Bit depth', value: 10, showNote: true,
      options: [
        { v: 8, label: '8 bit', note: '256 steps — the web default.' },
        { v: 10, label: '10 bit', note: '1024 steps — HDR10 minimum.' },
        { v: 12, label: '12 bit', note: '4096 steps — Dolby Vision.' },
      ],
    },
    {
      k: 'peak', kind: 'range', label: 'Display peak', min: 100, max: 4000, step: 10, value: 1000,
      unit: 'nits', fmt: (v) => v.toFixed(0),
    },
    {
      k: 'white', kind: 'range', label: 'SDR white', min: 60, max: 600, step: 1, value: 203,
      unit: 'nits', fmt: (v) => v.toFixed(0),
      note: 'Only the relative encodings depend on this.',
    },
    {
      k: 'code', kind: 'range', label: 'Code value', min: 0, max: 1, step: 0.001, value: 0.5,
      fmt: (v) => v.toFixed(3),
    },
  ],

  cards: [
    {
      front: 'What is PQ fitted to, and why does that matter?',
      back: 'The <b>Barten contrast sensitivity model</b> — the smallest luminance difference a human can detect at each level. Fitting the curve to it means one code step is about one just-noticeable difference everywhere, so the available bits are spent uniformly in perceptual terms rather than in physical ones.',
    },
    {
      front: 'Why is HLG backwards-compatible with SDR displays and PQ is not?',
      back: 'HLG is <b>relative and scene-referred</b>: its lower half is very close to the classic 0.5-gamma camera curve, so an SDR display showing an HLG signal directly produces a watchable picture. PQ is absolute; an SDR display interpreting PQ code values as gamma gets a badly wrong image.',
    },
    {
      front: 'Where does the HLG curve change from one function to another?',
      back: 'At scene value <b>1/12</b>, which is signal <b>0.5</b>. Below it the OETF is <code>sqrt(3x)</code>; above it a logarithm. Exactly half the code range covers the bottom 1/12 of the scene.',
    },
    {
      front: 'Why does stretching the sRGB transfer function to 1000 nits cause banding?',
      back: 'It was designed to distribute 256 codes over about 100 nits. Stretched over 1000, each code step covers ten times the luminance, and the steps in dark areas become larger than the eye\'s detection threshold — which is visible banding.',
    },
  ],

  mount(work, api) {
    const capTop = caption('Code value to luminance', '');
    const top = h('canvas');
    const capBot = caption('One code step', 'nits per step — below the line is invisible');
    const bot = h('canvas', { style: { height: '176px' } });

    work.append(
      h('div.frame.grow', [capTop, top]),
      h('div.frame', [capBot, bot, h('div.legend',
        Object.values(CURVE_ENCODINGS).map((e) => h('span', { style: { color: e.color } }, [h('i'), `${e.label} — ${e.note}`])),
      )]),
    );

    let P = deck.params;
    const pTop = new Plot(top, { pad: { l: 46, r: 12, t: 12, b: 24 }, draw: (p) => curveDrawTop(p, P) });
    const pBot = new Plot(bot, { pad: { l: 46, r: 12, t: 12, b: 24 }, draw: (p) => curveDrawStep(p, P) });

    return {
      render(params) {
        P = params;
        pTop.render();
        pBot.render();

        const steps = Math.pow(2, P.bits);
        const q = 1 / (steps - 1);
        const rows = Object.entries(CURVE_ENCODINGS).map(([k, e]) => {
          const a = e.nits(P.code, P.white, P.peak);
          const b = e.nits(Math.min(1, P.code + q), P.white, P.peak);
          return [k, a, b - a];
        });

        capTop.set(rows.map(([k, a]) => `${CURVE_ENCODINGS[k].label} ${fmtNits(a)}`).join(' · '));
        capBot.set(`${steps} steps`);

        api.status([
          ['code', P.code.toFixed(3)],
          ['steps', String(steps)],
          ...rows.map(([k, a, d]) => [
            CURVE_ENCODINGS[k].label.toLowerCase(),
            `${fmtNits(a)} ±${d < 0.01 ? d.toExponential(1) : d.toFixed(2)}`,
            d > curveBartenThreshold(a) ? 'bad' : 'hot',
          ]),
        ]);
      },
      destroy() {
        pTop.destroy();
        pBot.destroy();
      },
    };
  },
};

/**
 * Barten's threshold, approximated.
 *
 * The full model is an integral over spatial frequency. This is the widely
 * used engineering shorthand — roughly 1% of the local luminance, floored so
 * it does not vanish in the deep shadows where the eye's absolute sensitivity
 * runs out. Good to about a factor of two, which is enough to draw a line
 * showing where banding starts and to be labelled an approximation.
 */
function curveBartenThreshold(nits) {
  return Math.max(0.0008, nits * 0.01);
}

function curveDrawTop(p, P) {
  p.scales({ xmin: 0, xmax: 1, ymin: 0.005, ymax: 10000, ylog: true });
  p.grid({
    xticks: [0, 0.25, 0.5, 0.75, 1],
    yticks: logTicks(0.005, 10000),
    xfmt: (v) => v.toFixed(2),
    yfmt: (v) => (v >= 1000 ? `${v / 1000}k` : v >= 1 ? String(v) : v.toString()),
    xlabel: 'code',
    ylabel: 'nits',
  });

  const g = p.g;
  const b = p.box;
  g.save();
  g.fillStyle = 'rgba(255,107,107,0.05)';
  g.fillRect(b.x, b.y, b.w, Math.max(0, p.Y(P.peak) - b.y));
  g.restore();
  p.text(`beyond ${P.peak} nits`, b.x + 6, p.Y(P.peak) - 8, { color: 'rgba(255,107,107,0.5)', size: 9 });

  for (const e of Object.values(CURVE_ENCODINGS)) {
    p.fn((x) => Math.max(0.005, e.nits(x, P.white, P.peak)), { color: e.color, width: 1.6 });
  }

  p.vline(P.code, { label: `code ${P.code.toFixed(3)}` });
  for (const e of Object.values(CURVE_ENCODINGS)) {
    p.dots([[P.code, Math.max(0.005, e.nits(P.code, P.white, P.peak))]], { color: e.color, r: 3 });
  }
  p.frame();
}

/**
 * The step plot. For each encoding, the luminance difference between adjacent
 * code values at the chosen bit depth, against the eye's threshold at that
 * luminance. A curve above the dashed line is producing visible banding.
 */
function curveDrawStep(p, P) {
  const steps = Math.pow(2, P.bits);
  const q = 1 / (steps - 1);

  p.scales({ xmin: 0.01, xmax: 4000, ymin: 1e-5, ymax: 100, xlog: true, ylog: true });
  p.grid({
    xticks: logTicks(0.01, 4000),
    yticks: logTicks(1e-5, 100),
    xfmt: (v) => (v >= 1000 ? `${v / 1000}k` : String(v)),
    yfmt: (v) => (v >= 1 ? String(v) : v.toExponential(0).replace('e-', 'e-')),
    xlabel: 'nits',
    ylabel: 'step',
  });

  for (const e of Object.values(CURVE_ENCODINGS)) {
    const pts = [];
    for (let i = 0; i < steps; i += Math.max(1, Math.floor(steps / 400))) {
      const c = i / (steps - 1);
      const a = e.nits(c, P.white, P.peak);
      const b = e.nits(Math.min(1, c + q), P.white, P.peak);
      if (a > 0.01 && b > a) pts.push([a, b - a]);
    }
    p.line(pts, { color: e.color, width: 1.5 });
  }

  p.fn((x) => curveBartenThreshold(x), { color: 'rgba(242,242,245,0.55)', width: 1, dash: [4, 3] });
  p.text('visibility threshold', p.box.x + p.box.w - 6, p.Y(curveBartenThreshold(2000)) - 9, {
    color: 'rgba(242,242,245,0.55)', align: 'right', size: 9,
  });
  p.frame();
}
