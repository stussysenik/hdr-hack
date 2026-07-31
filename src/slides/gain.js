/**
 * 08 · GAIN MAPS
 *
 * The mechanism that actually ships HDR photographs on the web today, and the
 * single most useful thing on this deck for anyone doing image optimization.
 *
 * One file carries two pictures:
 *
 *     base   a normal, correct, pleasing SDR image. Old decoders stop here.
 *     map    a greyscale log-ratio image, usually at quarter resolution.
 *     HDR    = base * 2^(map * (maxLog - minLog) + minLog)
 *
 * Three properties make it win:
 *
 *   1. Backwards compatibility is structural, not negotiated. A decoder that
 *      has never heard of gain maps renders a correct picture.
 *   2. The map is smooth and low-frequency, so it survives brutal subsampling
 *      and compresses to a fraction of the base.
 *   3. It degrades **continuously**. A display with 1.5 stops of headroom
 *      applies a fraction of the gain. There is no cliff between "HDR device"
 *      and "SDR device" — the same file suits every panel.
 *
 * Standardised as ISO 21496-1. Apple shipped it first, Adobe and Google
 * followed, Chrome renders it natively.
 *
 * The subsample slider exists to show where it breaks. Push it to 16 on the
 * `chrome` scene and watch the reconstruction error explode: sub-pixel
 * speculars are exactly the signal a low-frequency map cannot carry.
 */

const SLIDE_GAIN = {
  id: 'gain',
  title: 'Gain maps',
  claim:
    'One SDR base plus a small greyscale <b>log-ratio</b> map reconstructs the HDR render by ' +
    'multiplication. Old decoders render the base and never know. The map subsamples to a quarter ' +
    'and costs about a tenth of a second full encode — this is how HDR photos ship in 2026.',

  params: [
    {
      k: 'scene', kind: 'seg', label: 'Scene', value: 'sunset', showNote: true,
      options: Object.entries(SCENES).map(([v, s]) => ({ v, label: s.label, note: s.note })),
    },
    {
      k: 'sub', kind: 'range', label: 'Map subsample', min: 1, max: 16, step: 1, value: 4,
      unit: 'x', fmt: (v) => `1/${v.toFixed(0)}`,
      note:
        'Quarter resolution is the common shipping choice. Push it to see the failure. ' +
        'These four scenes are synthetic and every one has hard edges a photograph does not, ' +
        'so the error at any subsample above 1 is a worst case, not a typical figure.',
    },
    {
      k: 'stops', kind: 'range', label: 'Viewer headroom', min: 0, max: 4, step: 0.05, value: 2,
      unit: 'stops', fmt: (v) => v.toFixed(2),
      note: 'The gain applied scales with this. Zero returns the base exactly.',
    },
  ],

  cards: [
    {
      front: 'Write the gain map reconstruction formula.',
      back: '<code>HDR = SDR * 2^(gain * (maxLog - minLog) + minLog)</code>, where <code>gain</code> is the map value normalised to 0..1. The metadata carries <code>minLog</code> and <code>maxLog</code>.',
    },
    {
      front: 'Why is a gain map stored as a log ratio rather than a difference?',
      back: 'Because brightness is multiplicative. A log ratio quantises evenly across the whole range — the same 8-bit map serves a 1-stop and a 6-stop image — while a linear difference would spend nearly all its precision on the highlights.',
    },
    {
      front: 'How does one gain-mapped file serve both a 1-stop and a 4-stop display?',
      back: 'The decoder applies a <b>weight</b> derived from the display\'s headroom: <code>min(1, headroom / maxLog)</code>. Partial headroom applies partial gain, so the file degrades continuously instead of falling off a cliff.',
    },
    {
      front: 'Why can a gain map be stored at quarter resolution almost losslessly?',
      back: 'The ratio between the HDR and SDR renders is a <b>smooth, low-frequency</b> signal — real highlight falloff is gradual. Only sub-pixel speculars break this, which is why a chrome or jewellery shot needs a finer map than a landscape.',
    },
    {
      front: 'What standard defines gain maps, and what happens in a decoder that ignores it?',
      back: '<b>ISO 21496-1</b>. A decoder that does not implement it renders the SDR base image and produces a correct picture — backwards compatibility is structural, not a fallback path anyone has to write.',
    },
  ],

  mount(work, api) {
    const capBase = caption('SDR base', 'what an old decoder shows');
    const capMap = caption('Gain map', '');
    const capOut = caption('Reconstruction', '');
    const cBase = h('canvas');
    const cMap = h('canvas');
    const cOut = h('canvas');
    const grid = factGrid([
      ['Base pixels', '—'],
      ['Map pixels', '—'],
      ['Map payload', '—'],
      ['Overhead', '—'],
      ['Two-file cost', '—'],
      ['Saved', '—'],
      ['Error p99.9', '—'],
      ['Gain applied', '—'],
    ]);

    work.append(
      h('div.split.three.grow', [
        h('div.frame.grow', [capBase, cBase]),
        h('div.frame.grow', [capMap, cMap]),
        h('div.frame.grow', [capOut, cOut]),
      ]),
      grid,
    );

    let P = deck.params;
    let model = null;

    /**
     * Build the whole encode/decode round trip at a working resolution.
     * Cached on scene and subsample, because it is the expensive part and the
     * headroom slider does not change it — only the weight applied at decode.
     */
    function build(w, hh) {
      const key = `${P.scene}:${w}x${hh}:${P.sub}`;
      if (model && model.key === key) return model;

      const hdr = renderScene(P.scene, w, hh);

      // The SDR base: a real tone map, because the base has to be a good
      // picture in its own right.
      //
      // `mode: 'luminance'` is a correctness requirement, not a preference.
      // The map stores ONE scalar per pixel — a luminance ratio. A scalar can
      // only invert a transform that scaled all three channels by the same
      // factor, which is exactly what luminance-mode tone mapping does. Build
      // the base with per-channel tone mapping instead and each channel has
      // its own ratio; a single number cannot carry three, and reconstruction
      // error runs to 80% even at subsample 1. Measured, not assumed — that
      // figure is in NOTES.md.
      //
      // This is precisely why ISO 21496-1 also permits three-channel gain
      // maps: they exist for pipelines that will not give up per-channel
      // highlight rolloff in the base.
      const sdr = new Float32Array(hdr.length);
      for (let i = 0; i < hdr.length; i += 3) {
        const t = toneApply([hdr[i], hdr[i + 1], hdr[i + 2]], toneNeutral, 'luminance');
        sdr[i] = Math.max(0, t[0]);
        sdr[i + 1] = Math.max(0, t[1]);
        sdr[i + 2] = Math.max(0, t[2]);
      }

      // Encode the map at full resolution, then subsample it — the order real
      // encoders use, because subsampling the *inputs* first would compute a
      // ratio between two differently blurred images.
      const full = gainEncode(hdr, sdr, w, hh);
      const mw = Math.max(1, Math.ceil(w / P.sub));
      const mh = Math.max(1, Math.ceil(hh / P.sub));
      const small = new Uint8ClampedArray(mw * mh);
      for (let y = 0; y < mh; y++) {
        for (let x = 0; x < mw; x++) {
          let sum = 0;
          let n = 0;
          for (let j = 0; j < P.sub; j++) {
            const sy = y * P.sub + j;
            if (sy >= hh) break;
            for (let i = 0; i < P.sub; i++) {
              const sx = x * P.sub + i;
              if (sx >= w) break;
              sum += full.map[sy * w + sx];
              n++;
            }
          }
          small[y * mw + x] = Math.round(sum / n);
        }
      }
      const restored = upsampleGain(small, mw, mh, w, hh);
      const asBytes = new Uint8ClampedArray(w * hh);
      for (let i = 0; i < asBytes.length; i++) asBytes[i] = restored[i];

      model = { key, w, h: hh, hdr, sdr, full, small, mw, mh, asBytes };
      return model;
    }

    const rBase = new Raster(cBase, (w, hh) => {
      const m = build(w, hh);
      return floatToImageData(m.sdr, w, hh, { tone: toneClip, mode: 'channel' });
    }, { maxPixels: 220000 });

    const rMap = new Raster(cMap, (w, hh) => {
      const m = build(w, hh);
      // The map itself, shown as the greyscale image it is. Drawn from the
      // subsampled copy at its own resolution so the block structure is
      // visible rather than hidden by the upsample.
      const img = new ImageData(m.mw, m.mh);
      for (let i = 0; i < m.small.length; i++) {
        const v = m.small[i];
        img.data[i * 4] = v;
        img.data[i * 4 + 1] = v;
        img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 255;
      }
      return img;
    }, { maxPixels: 220000 });

    const rOut = new Raster(cOut, (w, hh) => {
      const m = build(w, hh);
      const weight = gainWeight(P.stops, m.full.maxLog, m.full.minLog);
      const back = gainDecode(m.sdr, m.asBytes, w, hh, m.full.minLog, m.full.maxLog, weight);
      // Show the reconstruction the way the viewer's display would: compress
      // whatever headroom they have into this SDR page, honestly captioned.
      const ceiling = Math.max(1.001, Math.pow(2, P.stops));
      return floatToImageData(back, w, hh, {
        tone: (x) => toneReinhardExtended(x, ceiling),
        mode: 0.35,
      });
    }, { maxPixels: 220000 });

    return {
      render(params, fast) {
        P = params;
        rBase.update(fast);
        rMap.update(fast);
        rOut.update(fast);

        const m = build(220, 140);
        const weight = gainWeight(P.stops, m.full.maxLog, m.full.minLog);

        // Reconstruction error at the working resolution: the honest cost of
        // the chosen subsample factor.
        //
        // Reported at the 99.9th percentile rather than the maximum. The max
        // is a single pixel on the hardest edge in the frame — it is real, but
        // it moves by 10x on a one-pixel change in where the sun lands, and a
        // statistic that unstable cannot be read against a slider.
        const back = gainDecode(m.sdr, m.asBytes, m.w, m.h, m.full.minLog, m.full.maxLog, 1);
        const errs = new Float64Array(m.hdr.length);
        for (let i = 0; i < m.hdr.length; i++) {
          errs[i] = Math.abs(back[i] - m.hdr[i]) / Math.max(0.08, Math.abs(m.hdr[i]));
        }
        errs.sort();
        const worst = errs[Math.floor(errs.length * 0.999)];

        // Byte model at a realistic delivery size rather than the preview size.
        const W = 3000;
        const H = 2000;
        const baseBytes = 420000;
        const cost = gainCost(baseBytes, W, H, P.sub);
        const saved = 1 - cost.totalBytes / cost.twoFileBytes;

        grid.set('Base pixels', `${W}x${H}`);
        grid.set('Map pixels', `${Math.ceil(W / P.sub)}x${Math.ceil(H / P.sub)}`);
        grid.set('Map payload', fmtBytes(cost.mapBytes));
        grid.set('Overhead', `+${cost.overheadPct.toFixed(1)}%`, cost.overheadPct < 20 ? 'yes' : 'warn');
        grid.set('Two-file cost', fmtBytes(cost.twoFileBytes));
        grid.set('Saved', fmtPct(saved, 0), 'yes');
        grid.set('Error p99.9', fmtPct(worst, 1), worst > 0.1 ? 'bad' : worst > 0.03 ? 'warn' : 'yes');
        grid.set('Gain applied', fmtPct(weight, 0), weight >= 1 ? 'yes' : 'warn');

        capMap.set(`1/${P.sub} · ${m.mw}x${m.mh}`, `${(m.full.maxLog - m.full.minLog).toFixed(1)} stops`, 'hot');
        capOut.set(`${fmtPct(weight, 0)} of gain · ${P.stops.toFixed(2)} stops`);

        api.status([
          ['scene', SCENES[P.scene].label],
          ['map range', `${m.full.minLog.toFixed(2)} … ${m.full.maxLog.toFixed(2)} stops`],
          ['subsample', `1/${P.sub}`],
          ['overhead', `+${cost.overheadPct.toFixed(1)}%`, cost.overheadPct < 20 ? 'hot' : 'warn'],
          ['error p99.9', fmtPct(worst, 1), worst > 0.1 ? 'bad' : 'hot'],
          ['vs two files', `${fmtPct(saved, 0)} smaller`, 'hot'],
        ]);
      },
      destroy() {
        rBase.destroy();
        rMap.destroy();
        rOut.destroy();
      },
    };
  },
};
