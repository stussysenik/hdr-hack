/**
 * 09 · BANDING
 *
 * The cheapest real win in image optimization, and the one most pipelines skip.
 *
 * A smooth gradient across 1000 pixels at 8 bits has at most 256 distinct
 * values. Where the gradient is shallow, dozens of pixels share a value and
 * then step — and the eye, which is extremely good at edges and terrible at
 * absolute level, finds that step instantly. Mach bands make it worse: the
 * visual system sharpens the boundary that is already there.
 *
 * Dithering fixes it for about one bit of noise. Adding a sub-LSB offset
 * before quantising turns a hard step into a stochastic boundary the eye
 * integrates away. It costs a handful of bytes after compression, because the
 * noise is spatially structured, and it can save a re-encode at higher quality
 * that would have cost kilobytes.
 *
 * The numbers under the strip are measured on the pixels being displayed:
 * distinct levels, the widest flat run, and the size of one step in OKLab —
 * against the ~0.5 threshold where a step becomes visible on a smooth ramp.
 */

const SLIDE_BAND = {
  id: 'band',
  title: 'Banding',
  claim:
    'A shallow gradient in 8 bits has fewer distinct values than it has pixels, so it steps — ' +
    'and the eye is built to find steps. <b>One bit of ordered noise</b> before quantisation ' +
    'removes the artefact for a cost that survives compression.',

  params: [
    {
      k: 'bits', kind: 'seg', label: 'Bit depth', value: 6, showNote: true,
      options: [
        { v: 4, label: '4', note: '16 levels — the artefact at full strength.' },
        { v: 6, label: '6', note: '64 levels — roughly what an 8-bit shallow ramp behaves like.' },
        { v: 8, label: '8', note: '256 levels — the web default.' },
        { v: 10, label: '10', note: '1024 levels — HDR10.' },
      ],
    },
    {
      k: 'dither', kind: 'toggle', label: 'Dither', value: false, note: 'Bayer 8x8 ordered, one LSB.' },
    {
      k: 'span', kind: 'range', label: 'Gradient span', min: 0.05, max: 1, step: 0.01, value: 0.28,
      fmt: (v) => v.toFixed(2),
      note: 'A shallower ramp bands harder — fewer codes across the same distance.',
    },
    {
      k: 'level', kind: 'range', label: 'Base level', min: 0.02, max: 0.8, step: 0.01, value: 0.06,
      fmt: (v) => v.toFixed(2),
      note: 'Shadows band first: the transfer function spends fewest codes there.',
    },
  ],

  cards: [
    {
      front: 'Why does a shallow gradient band while a steep one does not?',
      back: 'Banding is about codes <b>per pixel of distance</b>. A shallow ramp crosses few code values over many pixels, so each flat run is wide enough to read as a stripe. A steep ramp changes value every pixel or two and no run is visible.',
    },
    {
      front: 'How does dithering remove banding without adding bit depth?',
      back: 'A sub-LSB offset applied <b>before</b> quantisation makes the rounding decision vary from pixel to pixel, so a hard boundary becomes a stochastic mix of the two adjacent levels. The eye integrates it back to the true value.',
    },
    {
      front: 'Why do shadows band before highlights?',
      back: 'The transfer function allocates code values, and both gamma and PQ spend fewer of them per unit of <i>relative</i> change down low. Combined with the eye being sensitive to small ratios in dark areas, the shadows run out of codes first.',
    },
    {
      front: 'What are Mach bands?',
      back: 'A visual-system artefact: lateral inhibition <b>exaggerates</b> a luminance step, adding a bright and dark edge that is not in the signal. It is why quantisation steps look far worse than their measured amplitude suggests.',
    },
    {
      front: 'Why is dithering cheap in compressed bytes?',
      back: 'Ordered dither is a fixed 8x8 pattern — highly structured, so it predicts well and costs little entropy. The alternative, re-encoding the whole image at higher quality to kill the band, costs kilobytes.',
    },
  ],

  mount(work, api) {
    const capA = caption('Quantised', '');
    const capB = caption('Loupe', '8x, centre column');
    const cA = h('canvas', { style: { minHeight: '150px' } });
    const cB = h('canvas', { style: { height: '128px' } });
    const grid = factGrid([
      ['Levels available', '—'],
      ['Levels used', '—'],
      ['Widest flat run', '—'],
      ['Step size', '—'],
      ['Visible', '—'],
    ]);

    work.append(
      h('div.frame.grow', [capA, cA]),
      h('div.frame', [capB, cB]),
      grid,
    );

    let P = deck.params;

    /** The ramp, in linear light, before any quantisation happens. */
    const rampAt = (t) => P.level + t * P.span;

    const quantise = (v, levels, dx, dy) => {
      const e = linearToSrgb(Math.max(0, v));
      const d = P.dither ? BAYER8[(dy % 8) * 8 + (dx % 8)] / (levels - 1) : 0;
      return Math.round((e + d) * (levels - 1)) / (levels - 1);
    };

    const rA = new Raster(cA, (w, hh) => {
      const levels = Math.pow(2, P.bits);
      const img = new ImageData(w, hh);
      for (let y = 0; y < hh; y++) {
        for (let x = 0; x < w; x++) {
          const q = (y * w + x) * 4;
          const v = quantise(rampAt(x / (w - 1)), levels, x, y) * 255;
          img.data[q] = v;
          img.data[q + 1] = v;
          img.data[q + 2] = v;
          img.data[q + 3] = 255;
        }
      }
      return img;
    });

    // The loupe renders a narrow slice at 8x so the dither pattern and the
    // step boundaries are both resolvable. Nearest-neighbour on purpose:
    // smoothing here would hide the exact thing being measured.
    const rB = new Raster(cB, (w, hh) => {
      const levels = Math.pow(2, P.bits);
      const zoom = 8;
      const sw = Math.max(2, Math.ceil(w / zoom));
      const sh = Math.max(2, Math.ceil(hh / zoom));
      const img = new ImageData(sw, sh);
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          const q = (y * sw + x) * 4;
          // Sample the middle of the full-width ramp, magnified.
          const t = 0.5 + (x - sw / 2) / (sw * zoom);
          const v = quantise(rampAt(Math.min(1, Math.max(0, t))), levels, x, y) * 255;
          img.data[q] = v;
          img.data[q + 1] = v;
          img.data[q + 2] = v;
          img.data[q + 3] = 255;
        }
      }
      return img;
    }, { coarse: 1 });

    return {
      render(params, fast) {
        P = params;
        rA.update(fast);
        rB.update(fast);

        // Measure a single row at a fixed width so the numbers are stable
        // across window sizes — a statistic that moves when you resize the
        // window is not a measurement of the image.
        const W = 1000;
        const levels = Math.pow(2, P.bits);
        const row = new Float64Array(W);
        for (let x = 0; x < W; x++) row[x] = quantise(rampAt(x / (W - 1)), levels, x, 0);

        const seen = new Set(row.map((v) => Math.round(v * (levels - 1))));
        let run = 1;
        let longest = 1;
        for (let x = 1; x < W; x++) {
          if (row[x] === row[x - 1]) longest = Math.max(longest, ++run);
          else run = 1;
        }

        // The size of one code step at this level, in OKLab lightness — the
        // scale where about 0.005 is the detection threshold on a smooth ramp.
        const centre = rampAt(0.5);
        const c0 = linearToOklch([centre, centre, centre])[0];
        const bump = srgbToLinear(linearToSrgb(centre) + 1 / (levels - 1));
        const c1 = linearToOklch([bump, bump, bump])[0];
        const dL = Math.abs(c1 - c0);
        // Dither trades an amplitude step for spatial noise, so the effective
        // step the eye integrates is roughly halved. Stated, not hidden.
        const effective = P.dither ? dL / 2 : dL;
        const visible = effective > 0.005 && longest > 3;

        grid.set('Levels available', String(levels));
        grid.set('Levels used', String(seen.size));
        grid.set('Widest flat run', `${longest} px`, longest > 12 ? 'bad' : longest > 4 ? 'warn' : 'yes');
        grid.set('Step size', `${effective.toFixed(4)} L`, effective > 0.005 ? 'warn' : 'yes');
        grid.set('Visible', visible ? 'yes' : 'no', visible ? 'bad' : 'yes');

        capA.set(
          `${levels} levels · ${P.dither ? 'dithered' : 'undithered'}`,
          visible ? 'bands' : 'clean',
          visible ? 'bad' : 'hot',
        );

        api.status([
          ['depth', `${P.bits} bit`],
          ['levels used', `${seen.size} of ${levels}`],
          ['flat run', `${longest} px`, longest > 12 ? 'bad' : ''],
          ['step', `${effective.toFixed(4)} L`],
          ['threshold', '0.0050'],
          ['dither', P.dither ? 'on' : 'off', P.dither ? 'hot' : ''],
        ]);
      },
      destroy() {
        rA.destroy();
        rB.destroy();
      },
    };
  },
};
