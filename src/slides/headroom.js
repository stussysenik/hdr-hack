/**
 * 03 · HEADROOM
 *
 * Headroom is the only HDR number that matters at authoring time: how many
 * stops a display can go above the white it is already showing.
 *
 *     headroom = log2(peak / SDR white)
 *
 * A 1600-nit panel referencing white at 200 nits has three stops. The same
 * panel with the brightness slider at maximum, so white is 500 nits, has two.
 * Headroom is not a property of the hardware — it is a property of the moment.
 *
 * The pair of images is the argument. Both come from the same float buffer.
 * The left one throws away everything above 1.0, which is what an SDR pipeline
 * does. The right one keeps N stops of it. On this SDR page the right image
 * must be compressed to fit, so it looks *dimmer* — and the caption says so,
 * because the alternative is faking a brightness the page cannot produce.
 */

const SLIDE_HEADROOM = {
  id: 'headroom',
  title: 'Headroom',
  claim:
    'Headroom is <code>log2(peak / white)</code> — and it moves. Turning up the brightness ' +
    'raises white faster than it raises peak, so a bright room <b>costs</b> HDR. The same file ' +
    'is a different picture at 09:00 and 22:00.',

  params: [
    {
      k: 'scene', kind: 'seg', label: 'Scene', value: 'sunset', showNote: true,
      options: Object.entries(SCENES).map(([v, s]) => ({ v, label: s.label, note: s.note })),
    },
    {
      k: 'stops', kind: 'range', label: 'Headroom', min: 0, max: 5, step: 0.05, value: 2,
      unit: 'stops', fmt: (v) => v.toFixed(2),
      note: 'How far above white the display can go.',
    },
    {
      k: 'ev', kind: 'range', label: 'Exposure', min: -3, max: 3, step: 0.05, value: 0,
      unit: 'stops', fmt: fmtStops,
    },
  ],

  cards: [
    {
      front: 'Write the definition of display headroom.',
      back: '<code>headroom = log2(peak / SDR&nbsp;white)</code>, in stops. A 1600-nit peak against 200-nit white is <b>3 stops</b>.',
    },
    {
      front: 'Why does raising screen brightness usually reduce HDR headroom?',
      back: 'Brightness raises the level the display calls white, while peak luminance is capped by the panel. The ratio shrinks. This is why HDR looks flatter outdoors — the room took the headroom.',
    },
    {
      front: 'An SDR pipeline clips at 1.0. What information is lost?',
      back: 'Everything about the <b>relative</b> brightness of highlights. A sun at 200x white and a cloud at 1.1x both become exactly 1.0, so they stop being distinguishable — the shape inside the highlight is gone, not merely dimmed.',
    },
  ],

  mount(work, api) {
    const capL = caption('Clipped at white', 'SDR');
    const capR = caption('With headroom', '');
    const cL = h('canvas');
    const cR = h('canvas');
    const hist = h('canvas', { style: { height: '124px' } });
    const capH = caption('Luminance histogram', 'log2 relative to white');

    work.append(
      h('div.split.two.grow', [
        h('div.frame.grow', [capL, cL]),
        h('div.frame.grow', [capR, cR]),
      ]),
      h('div.frame', [capH, hist]),
    );

    let buf = null;
    let bufKey = '';
    let P = deck.params;

    const source = (w, hh) => {
      const key = `${P.scene}:${w}x${hh}`;
      if (key !== bufKey) {
        buf = renderScene(P.scene, w, hh);
        bufKey = key;
      }
      return buf;
    };

    // Left: the SDR truth. Clip, nothing else.
    const rl = new Raster(cL, (w, hh) =>
      floatToImageData(source(w, hh), w, hh, { exposure: P.ev, tone: toneClip, mode: 'channel' }),
    );

    // Right: the same buffer with `stops` of headroom, then scaled to fit an
    // SDR page. `toneReinhardExtended` with the white point at 2^stops maps
    // exactly that value to 1.0 and preserves ordering below it.
    const rr = new Raster(cR, (w, hh) => {
      const ceiling = Math.pow(2, P.stops);
      return floatToImageData(source(w, hh), w, hh, {
        exposure: P.ev,
        tone: (x) => toneReinhardExtended(x, ceiling),
        mode: 0.35,
      });
    });

    const plot = new Plot(hist, {
      pad: { l: 34, r: 10, t: 10, b: 22 },
      draw: (p) => headroomDrawHist(p, buf, P),
    });

    return {
      render(params, fast) {
        P = params;
        rl.update(fast);
        rr.update(fast);
        plot.render();

        const s = sceneStats(buf || renderScene(P.scene, 96, 64));
        const k = Math.pow(2, P.ev);
        const ceiling = Math.pow(2, P.stops);
        const b = buf || renderScene(P.scene, 96, 64);

        let above = 0;
        let clipped = 0;
        const n = b.length / 3;
        for (let i = 0; i < b.length; i += 3) {
          const Y = (0.2126 * b[i] + 0.7152 * b[i + 1] + 0.0722 * b[i + 2]) * k;
          if (Y > 1) above++;
          if (Y > ceiling) clipped++;
        }

        capR.set(`${P.stops.toFixed(2)} stops · compressed to fit this SDR page`);
        capL.set(`${fmtPct(above / n, 1)} of pixels lost`, 'clip', 'bad');
        capH.set(`peak ${(Math.log2(Math.max(s.peak * k, 1e-6))).toFixed(1)} stops`);

        api.status([
          ['scene', SCENES[P.scene].label],
          ['peak', `${fmtNum(s.peak * k)}x white`],
          ['range', `${s.stops.toFixed(1)} stops`],
          ['above white', fmtPct(above / n, 1), above ? 'warn' : ''],
          ['still clipped', fmtPct(clipped / n, 2), clipped ? 'bad' : 'hot'],
          ['ceiling', `${ceiling.toFixed(1)}x`],
        ]);
      },
      destroy() {
        rl.destroy();
        rr.destroy();
        plot.destroy();
      },
    };
  },
};

/**
 * Histogram in stops, not in code values.
 *
 * A linear-axis histogram of an HDR image is useless: 99% of the pixels pile
 * into the first bin and the sun is a single count at the far right. In log2
 * the distribution is legible, and the two vertical lines — white and the
 * headroom ceiling — say exactly what is kept and what is thrown away.
 */
function headroomDrawHist(p, buf, P) {
  if (!buf) return;
  const LO = -12;
  const HI = 9;
  const BINS = 120;
  const bins = new Float32Array(BINS);
  const k = Math.pow(2, P.ev);
  let total = 0;

  for (let i = 0; i < buf.length; i += 3) {
    const Y = (0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]) * k;
    if (!(Y > 0)) continue;
    const stops = Math.log2(Y);
    const t = (stops - LO) / (HI - LO);
    if (t < 0 || t >= 1) continue;
    bins[Math.floor(t * BINS)]++;
    total++;
  }
  if (!total) return;

  // Square root, not log: log makes a single-pixel bin as tall as a thousand
  // and the shape stops meaning anything. Square root keeps the tail visible
  // without pretending it is the subject.
  let peak = 0;
  for (let i = 0; i < BINS; i++) {
    bins[i] = Math.sqrt(bins[i] / total);
    if (bins[i] > peak) peak = bins[i];
  }

  p.scales({ xmin: LO, xmax: HI, ymin: 0, ymax: peak * 1.06 });
  p.grid({
    xticks: [-12, -9, -6, -3, 0, 3, 6, 9],
    yticks: [],
    xfmt: (v) => (v === 0 ? 'white' : `${v > 0 ? '+' : ''}${v}`),
    xlabel: 'stops',
  });

  const pts = [];
  for (let i = 0; i < BINS; i++) {
    const x0 = LO + (i / BINS) * (HI - LO);
    const x1 = LO + ((i + 1) / BINS) * (HI - LO);
    pts.push([x0, bins[i]], [x1, bins[i]]);
  }
  p.line([[LO, 0], ...pts, [HI, 0]], {
    color: 'rgba(92,200,255,0.85)',
    width: 1,
    close: true,
    fill: 'rgba(92,200,255,0.13)',
  });

  p.vline(0, { color: 'rgba(242,242,245,0.5)', dash: null, label: 'white' });
  p.vline(P.stops, { color: '#ff6b6b', label: `ceiling +${P.stops.toFixed(1)}` });

  // Shade what the display cannot reach.
  const g = p.g;
  const b = p.box;
  const x = Math.min(b.x + b.w, Math.max(b.x, p.X(P.stops)));
  g.save();
  g.fillStyle = 'rgba(255,107,107,0.07)';
  g.fillRect(x, b.y, b.x + b.w - x, b.h);
  g.restore();

  p.frame();
}
