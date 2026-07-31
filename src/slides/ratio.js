/**
 * 02 · WHITE IS A RATIO
 *
 * The idea that unlocks everything else: in sRGB, `1.0` is not a brightness.
 * It is "whatever this display calls white". The same PNG is 80 nits on a
 * laptop at minimum backlight and 500 nits on the same laptop outdoors, and
 * neither is wrong, because the file never said.
 *
 * PQ made the opposite choice. A PQ code value maps to an absolute nit count,
 * fixed at encode time. That is why PQ content needs tone mapping when the
 * display cannot reach the nits the file asked for, and why sRGB content never
 * did — it was asking for a ratio all along.
 *
 * The plot is the argument: one axis is the number in the file, the other is
 * photons. Drag the reference white and watch the sRGB curve slide bodily up
 * and down while the PQ curve does not move at all.
 */

const SLIDE_RATIO = {
  id: 'ratio',
  title: 'White is a ratio',
  claim:
    'An sRGB <code>1.0</code> carries no unit. It means "display white", and display white is a ' +
    'setting, a room, and a battery level. <b>PQ</b> is the first web-relevant encoding to fix a code ' +
    'value to an absolute number of nits — which is a promise a display often cannot keep.',

  params: [
    {
      k: 'white', kind: 'range', label: 'Reference white', min: 60, max: 600, step: 1, value: 203,
      unit: 'nits',
      fmt: (v) => v.toFixed(0),
      note: 'ITU-R BT.2408 puts graphics white at 203 nits. A phone outdoors runs far past it.',
    },
    {
      k: 'peak', kind: 'range', label: 'Display peak', min: 100, max: 4000, step: 10, value: 1000,
      unit: 'nits', fmt: (v) => v.toFixed(0),
    },
    {
      k: 'code', kind: 'range', label: 'Code value', min: 0, max: 1, step: 0.002, value: 1,
      fmt: (v) => v.toFixed(3),
      note: 'The number actually stored in the file, 0 to 1.',
    },
  ],

  cards: [
    {
      front: 'What does the value 1.0 mean in an sRGB image?',
      back: '"Display white" — a <b>ratio</b>, not a luminance. The file does not say how many nits that is; the display, its brightness setting and the room decide.',
    },
    {
      front: 'How does PQ (SMPTE ST 2084) differ from sRGB in what a code value means?',
      back: 'PQ is <b>absolute</b>: a code value maps to a fixed nit count from 0 to 10,000, decided at encode time. sRGB is <b>relative</b> to whatever the display calls white.',
    },
    {
      front: 'Why does PQ content need tone mapping but classic sRGB content does not?',
      back: 'PQ can ask for 4000 nits from a 600-nit panel — the file states an absolute target the display cannot meet, so something must decide what to do with the excess. sRGB only ever asked for a fraction of whatever the display could already do.',
    },
    {
      front: 'What is the reference white level for HDR graphics in ITU-R BT.2408?',
      back: '<b>203 nits</b>. It is the anchor that lets SDR graphics — subtitles, UI, logos — sit at a sane brightness inside an HDR signal instead of glowing.',
    },
  ],

  mount(work, api) {
    const capPlot = caption('Code value to luminance', '');
    const canvas = h('canvas');
    const capLadder = caption('The same file, three displays', 'code 1.0');
    const ladder = h('canvas', { style: { height: '128px' } });

    work.append(
      h('div.frame.grow', [capPlot, canvas]),
      h('div.frame', [capLadder, ladder, h('div.legend', [
        h('span', 'Every patch below holds the identical stored value.'),
      ])]),
    );

    let P = deck.params;
    const plot = new Plot(canvas, {
      pad: { l: 48, r: 12, t: 12, b: 24 },
      draw: (p) => ratioDrawPlot(p, P),
    });

    return {
      render(params) {
        P = params;
        plot.render();
        ratioDrawLadder(ladder, params);

        const srgbNits = srgbToLinear(params.code) * params.white;
        const pqNits = pqDecode(params.code);
        const stops = headroomStops(params.peak, params.white);

        capPlot.set(`${fmtNits(srgbNits)} nits sRGB · ${fmtNits(pqNits)} nits PQ`);
        capLadder.set(`code ${params.code.toFixed(3)}`);

        api.status([
          ['code', params.code.toFixed(3)],
          ['srgb', `${fmtNits(srgbNits)} nits`],
          ['pq', `${fmtNits(pqNits)} nits`, pqNits > params.peak ? 'bad' : 'hot'],
          ['white', `${params.white} nits`],
          ['headroom', `${stops.toFixed(2)} stops`],
          ['pq clipped', pqNits > params.peak ? 'yes' : 'no', pqNits > params.peak ? 'bad' : ''],
        ]);
      },
      destroy() {
        plot.destroy();
      },
    };
  },
};

function ratioDrawPlot(p, P) {
  const maxNits = Math.max(P.peak, 1200);
  p.scales({ xmin: 0, xmax: 1, ymin: 0.05, ymax: 10000, ylog: true });

  p.grid({
    xticks: [0, 0.25, 0.5, 0.75, 1],
    yticks: logTicks(0.05, 10000),
    xfmt: (v) => v.toFixed(2),
    yfmt: (v) => (v >= 1000 ? `${v / 1000}k` : String(v)),
    xlabel: 'code',
    ylabel: 'nits',
  });

  // The band the display can actually reproduce. Everything above it is a
  // request the panel will refuse.
  const g = p.g;
  const b = p.box;
  g.save();
  g.fillStyle = 'rgba(255,107,107,0.055)';
  g.fillRect(b.x, b.y, b.w, p.Y(P.peak) - b.y);
  g.restore();
  p.text(`above ${P.peak} nits — not reproducible`, b.x + 6, p.Y(P.peak) - 8, { color: 'rgba(255,107,107,0.55)', size: 9 });

  // PQ: absolute. Independent of every control except its own code value.
  p.fn((x) => Math.max(0.05, pqDecode(x)), { color: '#ffb454', width: 1.75 });
  // sRGB at the chosen reference white.
  p.fn((x) => Math.max(0.05, srgbToLinear(x) * P.white), { color: '#5cc8ff', width: 1.75 });
  // sRGB at two other plausible reference whites, to show the family it lives in.
  for (const w of [80, 500]) {
    p.fn((x) => Math.max(0.05, srgbToLinear(x) * w), {
      color: 'rgba(92,200,255,0.28)', width: 1, dash: [3, 3],
    });
  }

  p.vline(P.code, { label: `code ${P.code.toFixed(2)}` });
  p.dots([[P.code, Math.max(0.05, srgbToLinear(P.code) * P.white)]], { color: '#5cc8ff', r: 3 });
  p.dots([[P.code, Math.max(0.05, pqDecode(P.code))]], { color: '#ffb454', r: 3 });

  p.text('PQ · absolute', b.x + b.w - 6, p.Y(pqDecode(0.86)), { color: '#ffb454', align: 'right', size: 10 });
  p.text('sRGB · relative', b.x + b.w - 6, p.Y(P.white) - 12, { color: '#5cc8ff', align: 'right', size: 10 });
  p.frame();
}

/**
 * Three panels, one stored value, three reference whites. Because the page
 * itself is SDR, the patches cannot literally differ in luminance — so the
 * demonstration is the *number*, printed on each panel, with the patch drawn
 * at the relative level each display would show. Faking the brightness
 * difference in pixels would be a lie the reader could not check.
 */
function ratioDrawLadder(canvas, P) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width));
  const hgt = Math.max(1, Math.round(rect.height));
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(hgt * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hgt);

  const displays = [
    { name: 'Laptop, dim', white: 80 },
    { name: 'Reference', white: P.white },
    { name: 'Phone, sunlight', white: 900 },
  ];
  const gap = 8;
  const cw = (w - gap * (displays.length + 1)) / displays.length;
  const linear = srgbToLinear(P.code);

  displays.forEach((d, i) => {
    const x = gap + i * (cw + gap);
    const y = 10;
    const ch = hgt - 42;

    // The patch renders the code value as the page can render it: the same
    // pixel in all three. What differs is the label underneath.
    g.fillStyle = `rgb(${[0, 0, 0].map(() => Math.round(linearToSrgb(linear) * 255)).join(',')})`;
    g.fillRect(x, y, cw, ch);

    g.strokeStyle = 'rgba(255,255,255,0.09)';
    g.lineWidth = 1;
    g.strokeRect(Plot.crisp(x), Plot.crisp(y), Math.round(cw), Math.round(ch));

    g.font = '10px -apple-system, system-ui, sans-serif';
    g.fillStyle = '#61616b';
    g.textAlign = 'left';
    g.fillText(d.name, x, hgt - 16);

    g.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
    g.fillStyle = i === 1 ? '#5cc8ff' : '#f2f2f5';
    g.fillText(`${fmtNits(linear * d.white)} nits`, x, hgt - 3);
  });
}
