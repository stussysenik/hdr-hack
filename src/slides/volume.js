/**
 * 04 · THE COLOUR VOLUME
 *
 * Three gamuts, three triangles, one horseshoe. The horseshoe is the set of
 * chromaticities a human eye can see; each triangle is what a set of three
 * primaries can mix. Everything outside a triangle is a colour that display
 * cannot make, at any brightness.
 *
 * The spectral locus is computed, not tabulated. Wyman, Sloan and Shirley's
 * 2013 multi-lobe Gaussian fit reproduces the CIE 1931 colour matching
 * functions to within a few thousandths using nine constants per curve — the
 * difference between an 8 KB table and twelve lines.
 *
 * Honest limitation, in the caption rather than buried: the fill inside the
 * horseshoe is approximate. Colours outside sRGB have no sRGB pixel, so they
 * are drawn clipped and normalised. A chromaticity diagram shown on an sRGB
 * display is always a diagram *of* colours, never a display of them.
 */

/** Piecewise Gaussian: a different width either side of the peak. */
function volGauss(x, mu, s1, s2) {
  const t = (x - mu) * (x < mu ? 1 / s1 : 1 / s2);
  return Math.exp(-0.5 * t * t);
}

/** CIE 1931 colour matching functions, analytic fit. Wavelength in nm. */
function volCmf(nm) {
  return [
    1.056 * volGauss(nm, 599.8, 37.9, 31.0) + 0.362 * volGauss(nm, 442.0, 16.0, 26.7) - 0.065 * volGauss(nm, 501.1, 20.4, 26.2),
    0.821 * volGauss(nm, 568.8, 46.9, 40.5) + 0.286 * volGauss(nm, 530.9, 16.3, 31.1),
    1.217 * volGauss(nm, 437.0, 11.8, 36.0) + 0.681 * volGauss(nm, 459.0, 26.0, 13.8),
  ];
}

/** The spectral locus as xy points, 390-700nm. Closing it draws the purple line. */
const VOL_LOCUS = (() => {
  const pts = [];
  for (let nm = 390; nm <= 700; nm += 2) {
    const [X, Y, Z] = volCmf(nm);
    const s = X + Y + Z;
    if (s > 1e-6) pts.push([X / s, Y / s]);
  }
  return pts;
})();

/** Triangle area from three xy corners. Used for the coverage ratios. */
function volArea(p) {
  const [r, g, b] = [p.r, p.g, p.b];
  return Math.abs((g[0] - r[0]) * (b[1] - r[1]) - (b[0] - r[0]) * (g[1] - r[1])) / 2;
}

function volInside(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const VOL_GAMUTS = [
  { k: 'srgb', label: 'sRGB', color: '#f2f2f5' },
  { k: 'p3', label: 'Display P3', color: '#5cc8ff' },
  { k: 'rec2020', label: 'Rec.2020', color: '#ffb454' },
];

const SLIDE_VOLUME = {
  id: 'volume',
  title: 'The colour volume',
  claim:
    'A gamut is a <b>triangle</b>, and its corners are three real primaries. Rec.2020 covers ' +
    'about twice the xy area of sRGB — but area is not usefulness, because the CIE 1931 diagram ' +
    'over-weights green and almost nothing in a photograph lives near a corner.',

  params: [
    { k: 'fill', kind: 'toggle', label: 'Fill locus', value: true, note: 'Approximate — out-of-gamut colours have no true pixel.' },
    { k: 'srgb', kind: 'toggle', label: 'sRGB', value: true },
    { k: 'p3', kind: 'toggle', label: 'Display P3', value: true },
    { k: 'rec2020', kind: 'toggle', label: 'Rec.2020', value: true },
    { k: 'daylight', kind: 'toggle', label: 'Daylight locus', value: false, note: 'Where white points live.' },
  ],

  cards: [
    {
      front: 'What is a colour gamut, geometrically?',
      back: 'The <b>triangle</b> in a chromaticity diagram whose corners are the three primaries. Anything outside it cannot be mixed from those primaries at any intensity.',
    },
    {
      front: 'Roughly how much larger is Rec.2020 than sRGB in xy area?',
      back: 'About <b>2x</b>. But xy area overstates the perceptual gain badly — the CIE 1931 diagram devotes enormous area to green, which is why the extra region looks dramatic and matters little for skin tones.',
    },
    {
      front: 'Why can a chromaticity diagram never be shown accurately on any display?',
      back: 'It contains every visible chromaticity; a display can only produce the ones inside its own triangle. Everything outside is drawn clipped, so the diagram illustrates <b>positions</b>, not colours.',
    },
    {
      front: 'Which Display P3 primary is identical to sRGB\'s?',
      back: '<b>Blue</b>, at (0.15, 0.06). P3 is the DCI projector gamut re-anchored to D65; it bought wider red and green and no blue at all.',
    },
  ],

  mount(work, api) {
    const cap = caption('CIE 1931 xy', 'click to sample');
    const canvas = h('canvas', { style: { cursor: 'crosshair' } });
    const grid = factGrid([
      ['sRGB area', '—'],
      ['P3 area', '—'],
      ['Rec.2020 area', '—'],
      ['P3 over sRGB', '—'],
      ['2020 over sRGB', '—'],
      ['Sample', '—'],
    ]);

    work.append(h('div.frame.grow', [cap, canvas]), grid);

    let P = deck.params;
    let pick = null;
    let cache = null;

    const plot = new Plot(canvas, {
      pad: { l: 38, r: 12, t: 12, b: 24 },
      draw: (p) => {
        cache = volDraw(p, P, cache, pick);
      },
    });

    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      const b = plot.box;
      const s = plot.s;
      pick = [
        plot.invX(e.clientX - r.left),
        s.ymin + ((b.y + b.h - (e.clientY - r.top)) / b.h) * (s.ymax - s.ymin),
      ];
      plot.render();
      report();
    });

    const areas = Object.fromEntries(VOL_GAMUTS.map((g) => [g.k, volArea(PRIMARIES[g.k])]));

    function report() {
      grid.set('sRGB area', areas.srgb.toFixed(4));
      grid.set('P3 area', areas.p3.toFixed(4));
      grid.set('Rec.2020 area', areas.rec2020.toFixed(4));
      grid.set('P3 over sRGB', `${(areas.p3 / areas.srgb).toFixed(2)}x`, 'yes');
      grid.set('2020 over sRGB', `${(areas.rec2020 / areas.srgb).toFixed(2)}x`, 'yes');

      if (!pick) {
        grid.set('Sample', 'none');
        api.status([
          ['locus', `${VOL_LOCUS.length} samples`],
          ['p3 / srgb', `${(areas.p3 / areas.srgb).toFixed(2)}x`],
          ['2020 / srgb', `${(areas.rec2020 / areas.srgb).toFixed(2)}x`],
          ['sample', 'none'],
        ]);
        return;
      }

      const [x, y] = pick;
      const inside = VOL_GAMUTS.map((g) => volInside(pick, [PRIMARIES[g.k].r, PRIMARIES[g.k].g, PRIMARIES[g.k].b]));
      const visible = volInside(pick, VOL_LOCUS);
      grid.set('Sample', `${x.toFixed(4)}, ${y.toFixed(4)}`, visible ? '' : 'bad');

      api.status([
        ['x', x.toFixed(4)],
        ['y', y.toFixed(4)],
        ['visible', visible ? 'yes' : 'no', visible ? 'hot' : 'bad'],
        ['srgb', inside[0] ? 'in' : 'out', inside[0] ? 'hot' : ''],
        ['p3', inside[1] ? 'in' : 'out', inside[1] ? 'hot' : ''],
        ['rec2020', inside[2] ? 'in' : 'out', inside[2] ? 'hot' : ''],
      ]);
    }

    return {
      render(params) {
        P = params;
        plot.render();
        report();
      },
      destroy() {
        plot.destroy();
      },
    };
  },
};

function volDraw(p, P, cache, pick) {
  p.scales({ xmin: 0, xmax: 0.75, ymin: 0, ymax: 0.85 });
  p.grid({
    xticks: ticks(0, 0.75, 5),
    yticks: ticks(0, 0.85, 5),
    xfmt: (v) => v.toFixed(1),
    yfmt: (v) => v.toFixed(1),
    xlabel: 'x',
    ylabel: 'y',
  });

  const b = p.box;
  const g = p.g;

  if (P.fill) {
    // Rasterise once per size and blit. Recomputing 60k colour conversions on
    // every toggle would make the toggles feel broken.
    const key = `${Math.round(b.w)}x${Math.round(b.h)}`;
    if (!cache || cache.key !== key) cache = { key, img: volRaster(p, b) };
    g.save();
    g.drawImage(cache.img, b.x, b.y);
    g.restore();
  } else {
    cache = null;
  }

  p.line([...VOL_LOCUS, VOL_LOCUS[0]], { color: 'rgba(255,255,255,0.34)', width: 1, close: true });

  if (P.daylight) {
    // The CIE daylight locus: a cubic in x generating the D-series illuminants.
    const pts = [];
    for (let cct = 4000; cct <= 25000; cct += 250) {
      const x = cct <= 7000
        ? 0.244063 + 0.09911e3 / cct + 2.9678e6 / (cct * cct) - 4.607e9 / cct ** 3
        : 0.237040 + 0.24748e3 / cct + 1.9018e6 / (cct * cct) - 2.0064e9 / cct ** 3;
      pts.push([x, -3.0 * x * x + 2.87 * x - 0.275]);
    }
    p.line(pts, { color: 'rgba(255,255,255,0.45)', width: 1, dash: [3, 3] });
    p.text('daylight 4000K-25000K', p.X(pts[0][0]) + 8, p.Y(pts[0][1]) + 2, { color: 'rgba(255,255,255,0.45)', size: 9 });
  }

  for (const gm of VOL_GAMUTS) {
    if (!P[gm.k]) continue;
    const pr = PRIMARIES[gm.k];
    p.line([pr.r, pr.g, pr.b, pr.r], { color: gm.color, width: 1.35, close: true });
    p.dots([pr.r, pr.g, pr.b], { color: gm.color, r: 2.5 });
    p.text(gm.label, p.X(pr.g[0]) + 7, p.Y(pr.g[1]) - 1, { color: gm.color, size: 10, mono: false });
  }

  // D65. Every space here shares it — the only reason the triangles are
  // directly comparable at all.
  p.dots([[0.3127, 0.329]], { color: '#f2f2f5', r: 3.5, ring: true });
  p.text('D65', p.X(0.3127) + 8, p.Y(0.329) + 1, { color: '#9d9da6', size: 9 });

  if (pick) {
    p.dots([pick], { color: '#ff6b6b', r: 4.5, ring: true });
    p.dots([pick], { color: '#ff6b6b', r: 1.5 });
  }

  p.frame();
  return cache;
}

/**
 * Fill the horseshoe. Each pixel's chromaticity is taken at unit luminance,
 * converted to linear sRGB, clipped at zero, then normalised so the brightest
 * channel is 1 — the standard convention for these diagrams, and exactly why
 * the fill is a map rather than a measurement.
 */
function volRaster(p, b) {
  const w = Math.max(1, Math.round(b.w));
  const hh = Math.max(1, Math.round(b.h));
  const img = new ImageData(w, hh);
  const px = img.data;
  const s = p.s;

  for (let j = 0; j < hh; j++) {
    const y = s.ymin + ((hh - j) / hh) * (s.ymax - s.ymin);
    for (let i = 0; i < w; i++) {
      const x = s.xmin + (i / w) * (s.xmax - s.xmin);
      const q = (j * w + i) * 4;
      if (y < 1e-4 || !volInside([x, y], VOL_LOCUS)) {
        px[q + 3] = 0;
        continue;
      }
      const rgb = xyzToLinear([x / y, 1, (1 - x - y) / y], 'srgb').map((c) => Math.max(0, c));
      const m = Math.max(rgb[0], rgb[1], rgb[2]) || 1;
      px[q] = linearToSrgb(rgb[0] / m) * 255;
      px[q + 1] = linearToSrgb(rgb[1] / m) * 255;
      px[q + 2] = linearToSrgb(rgb[2] / m) * 255;
      px[q + 3] = 168;
    }
  }

  const c = document.createElement('canvas');
  c.width = w;
  c.height = hh;
  c.getContext('2d').putImageData(img, 0, 0);
  return c;
}
