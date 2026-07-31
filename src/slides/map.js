/**
 * 05 · GAMUT MAPPING
 *
 * The decision every wide-gamut image forces: a colour exists in the file that
 * this display cannot make. Three answers, and only one of them is defensible.
 *
 *   Clip     clamp each channel to 0..1 independently. Free, and wrong: the
 *            channels saturate at different times, so the hue rotates. A
 *            Rec.2020 blue clipped to sRGB moves ~19 degrees toward cyan.
 *   Map      hold lightness and hue, reduce chroma until the colour fits.
 *            This is the CSS Color 4 algorithm and the one implemented in
 *            `gamutMap`. Costs a binary search per pixel.
 *   Flag     do not render — mark the pixel. Not a shipping strategy; a
 *            diagnostic, and the fastest way to see how much of a photograph
 *            was actually outside the target.
 *
 * The measurement under the images is the point. Both hue-shift figures are
 * computed live from the pixels on screen, so the claim in the caption is
 * falsifiable by dragging a slider.
 */

const SLIDE_MAP = {
  id: 'map',
  title: 'Gamut mapping',
  claim:
    'Clipping each channel independently is the default in most pipelines and it <b>rotates hue</b> — ' +
    'channels saturate at different moments. Holding lightness and hue while reducing chroma costs a ' +
    'binary search per pixel and keeps the colour recognisably itself.',

  params: [
    {
      k: 'mode', kind: 'seg', label: 'Strategy', value: 'map', showNote: true,
      options: [
        { v: 'clip', label: 'Clip', note: 'Per-channel clamp. Free, shifts hue.' },
        { v: 'map', label: 'Map', note: 'Chroma search in OKLCh. Holds hue.' },
        { v: 'flag', label: 'Flag', note: 'Mark what does not fit. Diagnostic only.' },
      ],
    },
    {
      k: 'hue', kind: 'range', label: 'Hue slice', min: 0, max: 359, step: 1, value: 264,
      unit: 'deg', fmt: (v) => v.toFixed(0),
      note: 'Which vertical slice of the colour volume the plot cuts.',
    },
    {
      // 1.6, not 1.0. At boost 1 the excursion is small enough that the chroma
      // search's JND early exit accepts the clipped candidate, so both
      // strategies read 4.3 deg and the slide opens on `1.0x better` — correct
      // arithmetic, and the exact opposite of the point. Measured ladder:
      // 1.0 -> 1.0x, 1.2 -> 3.5x, 1.6 -> 5.9x, 2.0 -> 7.0x, 2.5 -> 7.9x.
      k: 'boost', kind: 'range', label: 'Chroma boost', min: 1, max: 2.5, step: 0.01, value: 1.6,
      unit: 'x', fmt: (v) => v.toFixed(2),
      note: 'Push the source further out of gamut.',
    },
  ],

  cards: [
    {
      front: 'Why does per-channel clipping shift hue?',
      back: 'The three channels reach 1.0 at different input levels. Once red clamps and green has not, their <b>ratio</b> changes — and hue is a ratio. A Rec.2020 blue clipped into sRGB rotates about 19 degrees toward cyan.',
    },
    {
      front: 'Describe the CSS Color 4 gamut mapping algorithm in one sentence.',
      back: 'Hold OKLCh <b>lightness and hue</b> constant and binary-search <b>chroma</b> downward until the colour is in gamut, accepting a clipped candidate early once it is within a just-noticeable difference (0.02 OKLab) of the search point.',
    },
    {
      front: 'What does a negative channel value in linear sRGB mean?',
      back: 'The colour is <b>outside</b> the sRGB triangle. It is not an error or an underflow — the negative number is exactly how far outside the primaries cannot reach.',
    },
    {
      front: 'Why is gamut mapping done in OKLCh rather than HSL?',
      back: 'HSL\'s "lightness" is not perceptual, so reducing HSL saturation changes apparent brightness and hue too. OKLab was fitted to perceptual data specifically so that holding L and h means what it says.',
    },
  ],

  mount(work, api) {
    const capImg = caption('Neon · authored in Rec.2020', '');
    const canvas = h('canvas');
    const capSlice = caption('Gamut boundary at this hue', 'OKLCh');
    const slice = h('canvas', { style: { height: '190px' } });

    work.append(
      h('div.frame.grow', [capImg, canvas]),
      h('div.frame', [capSlice, slice, h('div.legend', [
        h('span', { style: { color: '#f2f2f5' } }, [h('i'), 'sRGB']),
        h('span', { style: { color: '#5cc8ff' } }, [h('i'), 'Display P3']),
        h('span', { style: { color: '#ffb454' } }, [h('i'), 'Rec.2020']),
      ])]),
    );

    let P = deck.params;
    let buf = null;
    let key = '';

    const source = (w, hh) => {
      const k = `${w}x${hh}:${P.boost}`;
      if (k !== key) {
        const base = renderScene('neon', w, hh);
        if (P.boost === 1) {
          buf = base;
        } else {
          // Boost chroma in OKLCh so the source moves further outside sRGB
          // without changing lightness — the honest way to make the demo
          // harder rather than just multiplying and calling it saturation.
          buf = new Float32Array(base.length);
          for (let i = 0; i < base.length; i += 3) {
            const lch = linearToOklch([base[i], base[i + 1], base[i + 2]], 'srgb');
            const out = oklchToLinear([lch[0], lch[1] * P.boost, lch[2]], 'srgb');
            buf[i] = out[0];
            buf[i + 1] = out[1];
            buf[i + 2] = out[2];
          }
        }
        key = k;
      }
      return buf;
    };

    const raster = new Raster(canvas, (w, hh, fast) => {
      const src = source(w, hh);
      // `mode: 'luminance'` is required, not stylistic: per-channel tone
      // mapping clamps negative channels to zero on the way through, which
      // erases the out-of-gamut information the gamut stage exists to act on.
      // Holding it means the three strategies are compared on identical input.
      //
      // The chroma search is 32 iterations per out-of-gamut pixel. During a
      // drag the coarse pass falls back to clip; at rest it renders fully.
      return floatToImageData(src, w, hh, {
        exposure: 0,
        tone: toneNeutral,
        mode: 'luminance',
        gamut: P.mode === 'map' && fast ? 'clip' : P.mode,
      });
    }, { maxPixels: 420000 });

    const plot = new Plot(slice, {
      pad: { l: 34, r: 12, t: 12, b: 22 },
      draw: (p) => mapDrawSlice(p, P),
    });

    return {
      render(params, fast) {
        P = params;
        raster.update(fast);
        plot.render();

        // Measure the actual consequence at a resolution cheap enough to run
        // on every change: how much is out, and what each strategy costs.
        const probe = source(160, 100);
        let out = 0;
        let lit = 0;
        let clipShift = 0;
        let mapShift = 0;
        let n = 0;
        for (let i = 0; i < probe.length; i += 3) {
          const scene = [probe[i], probe[i + 1], probe[i + 2]];
          const Y = luminance(scene);
          if (Y < 0.02) continue;
          lit++;
          if (!scene.some((c) => c < -1e-4)) continue;
          out++;
          if (n >= 400) continue; // the hue statistic converges long before this
          n++;

          // Measure the same pipeline the canvas renders: tone map FIRST, in
          // luminance mode, then decide the gamut question. Comparing the two
          // strategies on raw scene values is meaningless — above display white
          // OKLab L exceeds 1, `gamutMap` correctly answers "no such colour"
          // and returns white, and the mapper scores worse than clipping.
          // That was a real defect in this slide, not a property of the mapper.
          const px = toneApply(scene, toneNeutral, 'luminance');
          const lch = linearToOklch(px, 'srgb');
          const clipped = px.map((c) => Math.min(1, Math.max(0, c)));
          const mapped = gamutMap(lch, 'srgb').rgb;
          const dh = (a) => {
            const d = Math.abs(((linearToOklch(a, 'srgb')[2] - lch[2] + 540) % 360) - 180);
            return isFinite(d) ? d : 0;
          };
          clipShift += dh(clipped);
          mapShift += dh(mapped);
        }
        const cs = n ? clipShift / n : 0;
        const ms = n ? mapShift / n : 0;

        capImg.set(
          `${fmtPct(out / Math.max(1, lit), 0)} of lit pixels outside sRGB`,
          P.mode,
          P.mode === 'flag' ? 'hot' : P.mode === 'clip' ? 'bad' : '',
        );
        capSlice.set(`hue ${P.hue}deg`);

        api.status([
          ['strategy', P.mode],
          ['out of gamut', fmtPct(out / Math.max(1, lit), 1), out ? 'warn' : ''],
          ['clip hue shift', `${cs.toFixed(1)} deg`, cs > 3 ? 'bad' : ''],
          ['map hue shift', `${ms.toFixed(1)} deg`, 'hot'],
          ['ratio', cs > 0 && ms > 0 ? `${(cs / ms).toFixed(1)}x better` : '—'],
          ['render', raster.renderedAt === 1 ? 'full' : 'coarse'],
        ]);
      },
      destroy() {
        raster.destroy();
        plot.destroy();
      },
    };
  },
};

/**
 * A vertical slice through the colour volume at one hue: lightness up, maximum
 * chroma across. The three curves are the three gamut boundaries, computed by
 * the same binary search the mapper uses — so the plot and the image cannot
 * disagree, because they call the same function.
 */
function mapDrawSlice(p, P) {
  p.scales({ xmin: 0, xmax: 0.4, ymin: 0, ymax: 1 });
  p.grid({
    xticks: [0, 0.1, 0.2, 0.3, 0.4],
    yticks: [0, 0.25, 0.5, 0.75, 1],
    xfmt: (v) => v.toFixed(1),
    yfmt: (v) => v.toFixed(2),
    xlabel: 'chroma',
    ylabel: 'L',
  });

  for (const [space, color] of [['rec2020', '#ffb454'], ['p3', '#5cc8ff'], ['srgb', '#f2f2f5']]) {
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const L = i / 48;
      pts.push([maxChroma(L, P.hue, space), L]);
    }
    p.line(pts, { color, width: 1.4 });
  }

  // The gap between the white curve and the others is the region this slide is
  // about: colours that exist in the file and not on an sRGB display.
  p.frame();
}
