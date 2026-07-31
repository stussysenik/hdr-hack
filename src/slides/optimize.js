/**
 * 10 · THE OPTIMIZER
 *
 * Everything above this slide is theory. This one runs the actual loop, on
 * your machine, with your browser's own encoders, on an image you supply.
 *
 *   for each format the engine can encode
 *     for each quality setting
 *       encode  -> real bytes
 *       decode  -> real pixels
 *       compare -> SSIM, PSNR, and a perceptual error estimate
 *   plot bytes against error, find the knee, name the winner
 *
 * The knee is the answer to the only question that matters: the last quality
 * setting before more bytes stop buying visible quality. Everything to the
 * right of it is money spent on nothing; everything to the left is visible
 * damage. Most teams pick a fixed quality number for the whole site and are
 * wrong twice — too high on photographs, too low on flat graphics.
 *
 * Honest about its instrument: `butteraugliLite` is an approximation, named as
 * one. It is a two-scale local contrast difference in OKLab, not Google's
 * Butteraugli, and it is not validated against it. It tracks visible artefacts
 * far better than PSNR, and that is the whole claim being made for it.
 */

const OPT_QUALITIES = [0.25, 0.4, 0.55, 0.7, 0.8, 0.88, 0.95];
const OPT_FORMATS = [
  { mime: 'image/jpeg', label: 'JPEG', color: '#ffb454' },
  { mime: 'image/webp', label: 'WebP', color: '#5cc8ff' },
  { mime: 'image/avif', label: 'AVIF', color: '#f2f2f5' },
];

/**
 * Assigned by `mount`, declared here so the control descriptors above can
 * close over them. Declared before the slide object so there is no doubt about
 * initialisation order once the modules are welded into one scope.
 */
let optRun = () => {};
let optLoadFile = () => {};

const SLIDE_OPTIMIZE = {
  id: 'optimize',
  title: 'The optimizer',
  claim:
    'The only defensible quality setting is the <b>knee</b> of the bytes-against-error curve, and it ' +
    'moves with the image. This runs the whole search live in your browser, with your engine\'s ' +
    'encoders, and reports measured bytes rather than a rule of thumb.',

  params: [
    {
      k: 'scene', kind: 'seg', label: 'Source', value: 'sunset',
      options: Object.entries(SCENES).map(([v, s]) => ({ v, label: s.label })),
    },
    {
      kind: 'drop', label: 'Drop an image',
      onFile: (f) => optLoadFile(f),
    },
    {
      k: 'threshold', kind: 'range', label: 'Error budget', min: 0.2, max: 4, step: 0.05, value: 1.5,
      unit: 'jnd', fmt: (v) => v.toFixed(2),
      note: 'The largest perceptual error you will accept. 1.0 is about "just visible".',
    },
    {
      kind: 'button', icon: 'play', label: 'Run again',
      act: () => optRun(),
    },
  ],

  cards: [
    {
      front: 'What is the "knee" of a bytes-against-quality curve, and why aim for it?',
      back: 'The point of maximum distance from the chord joining the cheapest and most expensive samples — where returns flatten. Past it, extra bytes buy error reduction the eye cannot resolve; before it, savings cost visible damage.',
    },
    {
      front: 'Why is PSNR a poor guide for choosing image quality?',
      back: 'It averages squared error over every pixel equally. Ringing around one face and a uniform tiny shift across a sky can score identically, but only one is visible. Structural or perceptual metrics weight <b>where</b> the error is.',
    },
    {
      front: 'Why does a single site-wide quality setting waste bytes?',
      back: 'The knee moves with content. Flat graphics and screenshots hit it very low; textured photographs need much more. One number is simultaneously too generous for half the library and too aggressive for the other half.',
    },
    {
      front: 'How do you detect whether a browser can actually encode a given format?',
      back: 'Call <code>canvas.toDataURL(type)</code> and check the returned prefix. An engine that does not recognise the type silently returns a PNG, so a MIME lookup table will confidently lie about AVIF support.',
    },
    {
      front: 'What does SSIM measure that PSNR does not?',
      back: 'Local <b>structure</b> — it compares mean, variance and covariance in a sliding window, so it notices blurring, blocking and contrast loss rather than just per-pixel amplitude.',
    },
  ],

  mount(work, api) {
    const capPlot = caption('Bytes against perceptual error', 'live encode');
    const canvas = h('canvas');
    const capSrc = caption('Source', '');
    const cSrc = h('canvas', { style: { height: '150px' } });
    const grid = factGrid([
      ['Source', '—'],
      ['Reference PNG', '—'],
      ['Best format', '—'],
      ['Best quality', '—'],
      ['Bytes at budget', '—'],
      ['Saved vs PNG', '—'],
      ['SSIM there', '—'],
      ['Encoders', '—'],
    ]);
    const progress = h('div.ctl-note');

    work.append(
      h('div.split.two.grow', [
        h('div.frame.grow', [capPlot, canvas]),
        h('div.frame.grow', [capSrc, cSrc, h('div.legend', [progress])]),
      ]),
      grid,
    );

    let P = deck.params;
    let results = [];
    let refBytes = 0;
    let sourceName = '';
    let token = 0;
    let srcImage = null;

    const plot = new Plot(canvas, {
      pad: { l: 48, r: 14, t: 12, b: 24 },
      draw: (p) => optDrawPlot(p, results, P, refBytes),
    });

    /** Build the analysis bitmap: a scene render, or the user's file. */
    function sceneImage() {
      const W = 480;
      const H = 300;
      const buf = renderScene(P.scene, W, H);
      return {
        img: floatToImageData(buf, W, H, { tone: toneNeutral, mode: 0.4 }),
        name: `${SCENES[P.scene].label} ${W}x${H}`,
      };
    }

    optLoadFile = (file) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.addEventListener('load', () => {
        // Cap the analysis size. A 6000px phone photo would take a minute to
        // run seven qualities across three formats and prove nothing extra.
        const scale = Math.min(1, 640 / Math.max(im.width, im.height));
        const W = Math.max(8, Math.round(im.width * scale));
        const H = Math.max(8, Math.round(im.height * scale));
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const g = c.getContext('2d', { alpha: false });
        g.drawImage(im, 0, 0, W, H);
        srcImage = { img: g.getImageData(0, 0, W, H), name: `${file.name} · ${W}x${H}` };
        URL.revokeObjectURL(url);
        optRun();
      });
      im.addEventListener('error', () => {
        URL.revokeObjectURL(url);
        progress.textContent = 'That file did not decode.';
      });
      im.src = url;
    };

    /** The measurement loop. Async, cancellable, and it reports as it goes. */
    optRun = async () => {
      const mine = ++token;
      const source = srcImage || sceneImage();
      sourceName = source.name;
      const { img } = source;
      const W = img.width;
      const H = img.height;

      blit(cSrc, img, true);
      capSrc.set(sourceName);

      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      c.getContext('2d', { alpha: false }).putImageData(img, 0, 0);

      // PNG is the reference: lossless, so its byte count is the honest
      // baseline every saving is measured against.
      refBytes = await optBlobSize(c, 'image/png', 1);
      if (mine !== token) return;

      const available = OPT_FORMATS.filter((f) => DISPLAY.encoders[f.mime]);
      results = [];
      let step = 0;
      const totalSteps = available.length * OPT_QUALITIES.length;

      for (const fmt of available) {
        const series = { ...fmt, points: [] };
        results.push(series);
        for (const q of OPT_QUALITIES) {
          if (mine !== token) return;
          progress.textContent = `${fmt.label} q${Math.round(q * 100)} — ${++step} of ${totalSteps}`;

          const blob = await optToBlob(c, fmt.mime, q);
          if (!blob) continue;
          const back = await optDecode(blob, W, H);
          if (mine !== token) return;
          if (!back) continue;

          series.points.push({
            q,
            bytes: blob.size,
            jnd: butteraugliLite(img.data, back.data, W, H),
            ssim: ssim(img.data, back.data, W, H),
            psnr: psnr(img.data, back.data),
          });
          series.points.sort((a, b) => a.bytes - b.bytes);
          plot.render();
          report();
          // Yield so the shell stays responsive across a long run.
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      if (mine !== token) return;
      progress.textContent = `${totalSteps} encodes · ${available.length} formats`;
      plot.render();
      report();
    };

    function report() {
      // Cheapest encode, in any format, that stays inside the error budget.
      let best = null;
      for (const s of results) {
        for (const pt of s.points) {
          if (pt.jnd > P.threshold) continue;
          if (!best || pt.bytes < best.bytes) best = { ...pt, format: s.label };
        }
      }

      grid.set('Source', sourceName || '—');
      grid.set('Reference PNG', refBytes ? fmtBytes(refBytes) : '—');
      grid.set('Encoders', OPT_FORMATS.filter((f) => DISPLAY.encoders[f.mime]).map((f) => f.label).join(' ') || 'none');

      if (!best) {
        grid.set('Best format', 'none inside budget', 'bad');
        grid.set('Best quality', '—');
        grid.set('Bytes at budget', '—');
        grid.set('Saved vs PNG', '—');
        grid.set('SSIM there', '—');
        api.status([
          ['source', sourceName || '—'],
          ['budget', `${P.threshold.toFixed(2)} jnd`],
          ['inside budget', 'none', 'bad'],
        ]);
        return;
      }

      const saved = refBytes ? 1 - best.bytes / refBytes : 0;
      grid.set('Best format', best.format, 'yes');
      grid.set('Best quality', `q${Math.round(best.q * 100)}`);
      grid.set('Bytes at budget', fmtBytes(best.bytes), 'yes');
      grid.set('Saved vs PNG', fmtPct(saved, 1), 'yes');
      grid.set('SSIM there', best.ssim.toFixed(4), best.ssim > 0.98 ? 'yes' : 'warn');

      const kneePt = results.length ? knee(results[0].points) : null;
      capPlot.set(`${results.reduce((a, s) => a + s.points.length, 0)} encodes measured`);

      api.status([
        ['source', sourceName.split(' · ')[0]],
        ['budget', `${P.threshold.toFixed(2)} jnd`],
        ['winner', `${best.format} q${Math.round(best.q * 100)}`, 'hot'],
        ['bytes', fmtBytes(best.bytes), 'hot'],
        ['vs png', `${fmtPct(saved, 0)} smaller`],
        ['knee', kneePt ? `q${Math.round(kneePt.q * 100)}` : '—'],
      ]);
    }

    optRun();

    return {
      render(params) {
        P = params;
        // Only the source and the budget change what has to be recomputed.
        // The budget is free — it reads the results already measured.
        const sceneChanged = !srcImage && sourceName && !sourceName.startsWith(SCENES[P.scene].label);
        if (sceneChanged) optRun();
        else {
          plot.render();
          report();
        }
      },
      destroy() {
        token++;
        plot.destroy();
      },
    };
  },
};

function optToBlob(canvas, mime, q) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b && b.type === mime ? b : null), mime, q);
    } catch {
      resolve(null);
    }
  });
}

async function optBlobSize(canvas, mime, q) {
  const b = await optToBlob(canvas, mime, q);
  return b ? b.size : 0;
}

/** Decode a blob back to pixels so the error is measured, not assumed. */
async function optDecode(blob, w, h) {
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { alpha: false });
    g.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    return g.getImageData(0, 0, w, h);
  } catch {
    return null;
  }
}

function optDrawPlot(p, results, P, refBytes) {
  const all = results.flatMap((s) => s.points);
  if (!all.length) {
    p.text('measuring', p.box.x + p.box.w / 2, p.box.y + p.box.h / 2, { color: '#3d3d45', align: 'center', size: 11 });
    p.frame();
    return;
  }

  const maxBytes = Math.max(refBytes || 0, ...all.map((d) => d.bytes)) * 1.05;
  const maxJnd = Math.max(P.threshold * 1.4, ...all.map((d) => d.jnd)) * 1.05;

  p.scales({ xmin: 0, xmax: maxBytes, ymin: 0, ymax: maxJnd });
  p.grid({
    xticks: ticks(0, maxBytes, 4),
    yticks: ticks(0, maxJnd, 5),
    xfmt: (v) => fmtBytes(v),
    yfmt: (v) => v.toFixed(1),
    xlabel: 'bytes',
    ylabel: 'jnd',
  });

  // Everything under the budget line is acceptable. Everything to the left of
  // the crossing is the saving.
  const g = p.g;
  const b = p.box;
  const yb = Math.max(b.y, Math.min(b.y + b.h, p.Y(P.threshold)));
  g.save();
  g.fillStyle = 'rgba(92,200,255,0.05)';
  g.fillRect(b.x, yb, b.w, b.y + b.h - yb);
  g.restore();
  g.save();
  g.strokeStyle = 'rgba(92,200,255,0.5)';
  g.setLineDash([4, 3]);
  g.beginPath();
  g.moveTo(b.x, Plot.crisp(yb));
  g.lineTo(b.x + b.w, Plot.crisp(yb));
  g.stroke();
  g.restore();
  p.text(`budget ${P.threshold.toFixed(2)} jnd`, b.x + 6, yb - 8, { color: 'rgba(92,200,255,0.75)', size: 9 });

  for (const s of results) {
    if (!s.points.length) continue;
    p.line(s.points.map((d) => [d.bytes, d.jnd]), { color: s.color, width: 1.5 });
    p.dots(s.points.map((d) => [d.bytes, d.jnd]), { color: s.color, r: 2.5 });

    const last = s.points[s.points.length - 1];
    p.text(s.label, p.X(last.bytes) + 6, p.Y(last.jnd), { color: s.color, size: 10, mono: false });

    const k = knee(s.points);
    if (k) {
      p.dots([[k.bytes, k.jnd]], { color: s.color, r: 5, ring: true });
      p.text(`q${Math.round(k.q * 100)}`, p.X(k.bytes), p.Y(k.jnd) - 12, { color: s.color, size: 9, align: 'center' });
    }
  }

  if (refBytes) p.vline(refBytes, { color: 'rgba(157,157,166,0.4)', label: `PNG ${fmtBytes(refBytes)}` });
  p.frame();
}
