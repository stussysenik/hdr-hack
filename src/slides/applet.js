/**
 * 12 · ONE FILE
 *
 * The last concept is the artifact itself.
 *
 * This deck computes a chromaticity diagram from an analytic fit to the CIE
 * colour matching functions, runs a gamut mapper, encodes and decodes images
 * through the browser's own codecs, measures decode latency, and carries a
 * spaced repetition scheduler with a persistent ledger. It is one HTML file.
 * It has no dependencies, no build step required to run it, no network access,
 * and no server. Double-click it on any machine with a browser.
 *
 * That is not a stunt. It is what the Unix argument looks like applied to the
 * web: one artifact, one job, composable by a pipe (`node forge.mjs` is the
 * pipe), inspectable by reading it, and dead simple to move — email it, put it
 * on a stick, commit it, print the source.
 *
 * The comparison at the bottom is deliberately the only one that can be made
 * honestly without quoting someone else's benchmark: the whole application
 * against a single photograph, encoded live, right now.
 */

const SLIDE_APPLET = {
  id: 'applet',
  title: 'One file',
  claim:
    'Everything in this deck — the colour kernel, twelve interactive concepts, an SM-2 scheduler ' +
    'and its ledger — is <b>one HTML file with zero dependencies</b>. No server, no network, no ' +
    'install. The whole application is smaller than one photograph of it.',

  params: [
    {
      k: 'megapixels', kind: 'range', label: 'Comparison photo', min: 0.5, max: 12, step: 0.1, value: 4,
      unit: 'MP', fmt: (v) => v.toFixed(1),
      note: 'Encoded live at q78 to keep the comparison honest.',
    },
    {
      kind: 'button', icon: 'down', label: 'Export ledger',
      act: () => saveText('hdr-hack-deck.json', packDeck(ledger.cards)),
    },
    {
      kind: 'button', ghost: true, icon: 'file', label: 'Copy console recipe',
      act: () => copyText("HDR.gamutMap(HDR.linearToOklch([1,0,0],'rec2020'), 'srgb')"),
    },
  ],

  cards: [
    {
      front: 'What does a bundler with an explicit ordered manifest give up, and what does it buy?',
      back: 'Gives up automatic dependency resolution — the order is maintained by hand, one line per module. Buys a build in fifty lines with no dependencies, and loud failures: a missing entry is a <code>ReferenceError</code> at boot, not a subtly wrong tree-shake.',
    },
    {
      front: 'How can a file report its own byte count without changing it?',
      back: 'Reserve a <b>fixed-width token</b> and patch it after measuring. Nine characters replaced by a nine-digit zero-padded number leaves the length identical, so the reported figure is exact.',
    },
    {
      front: 'Why is "self-contained" enforced by a build gate rather than a code review?',
      back: 'Because one <code>fetch</code> or one <code>&lt;link&gt;</code> silently destroys the property and nothing else would notice. A regex gate over the built output either passes or fails the build — a sentence in a README cannot.',
    },
    {
      front: 'Why does file:// localStorage need a fallback path?',
      back: 'It is inconsistent across engines — Chrome and Safari generally allow it, Firefox partitions it per file, a private window may refuse. The store probes it and reports <code>durable: false</code> rather than silently forgetting the user\'s work.',
    },
  ],

  mount(work, api) {
    const grid = factGrid([
      ['Artifact', '—'],
      ['Modules', '—'],
      ['Top-level names', '—'],
      ['Dependencies', '—'],
      ['Boot to interactive', '—'],
      ['Network requests', '—'],
      ['Ledger', '—'],
      ['Storage', '—'],
    ]);

    const capBar = caption('Size, honestly', 'one photograph, encoded live');
    const bar = h('canvas', { style: { height: '150px' } });

    const runs = h('div.frame', [
      caption('Runs where', 'no install path'),
      h('div', { style: { padding: '10px 12px', display: 'grid', gap: '5px' } }, [
        appletLine('Double-click from a USB stick', 'file:// origin, no server'),
        appletLine('Any browser on any operating system', 'no engine-specific API is load-bearing'),
        appletLine('Fully offline, forever', 'the build gate forbids a network reference'),
        appletLine('Email it, commit it, print it', 'one file, and the source is the documentation'),
        appletLine('Hackable from the console', 'window.HDR exposes the whole colour kernel'),
      ]),
    ]);

    work.append(
      grid,
      h('div.split.two.grow', [h('div.frame.grow', [capBar, bar]), runs]),
    );

    let P = deck.params;
    let photo = null;

    const plot = new Plot(bar, { pad: { l: 12, r: 12, t: 12, b: 24 }, draw: (p) => appletDrawBar(p, photo) });

    /** Encode a real photograph at the requested size. Measured, not quoted. */
    async function measurePhoto() {
      const W = Math.round(Math.sqrt(P.megapixels * 1e6 * 1.5));
      const H = Math.round(W / 1.5);
      const buf = renderScene('sunset', Math.min(W, 2400), Math.min(H, 1600));
      const iw = Math.min(W, 2400);
      const ih = Math.min(H, 1600);
      const img = floatToImageData(buf, iw, ih, { tone: toneNeutral, mode: 0.4, dither: true });
      const c = document.createElement('canvas');
      c.width = iw;
      c.height = ih;
      c.getContext('2d', { alpha: false }).putImageData(img, 0, 0);
      const jpeg = await optBlobSize(c, 'image/jpeg', 0.78);
      // Scale the measured figure if the requested megapixels exceeded the
      // render cap — stated as an extrapolation rather than passed off as
      // a direct measurement.
      const ratio = (P.megapixels * 1e6) / (iw * ih);
      photo = {
        bytes: Math.round(jpeg * ratio),
        exact: ratio <= 1.001,
        dims: `${iw}x${ih}`,
        mp: P.megapixels,
      };
      plot.render();
      report();
    }

    function report() {
      const bytes = FORGE_BYTES || document.documentElement.outerHTML.length;
      // The favicon request the browser makes on its own is not a resource
      // this document asked for; count what the document initiated.
      const resources = performance.getEntriesByType
        ? performance.getEntriesByType('resource').filter((r) => r.initiatorType !== 'other').length
        : null;

      grid.set('Artifact', fmtBytes(bytes), 'yes');
      grid.set('Modules', String(FORGE_MODULES));
      grid.set('Top-level names', String(FORGE_NAMES));
      grid.set('Dependencies', String(FORGE_DEPS), 'yes');
      grid.set('Boot to interactive', window.BOOT_MS ? `${window.BOOT_MS.toFixed(1)} ms` : '—', 'yes');
      grid.set('Network requests', resources == null ? 'unknown' : String(resources), resources === 0 ? 'yes' : 'warn');
      grid.set('Ledger', `${ledger.cards.length} cards · ${fmtBytes(store.size())}`);
      grid.set('Storage', store.durable ? 'durable' : `memory · ${store.reason}`, store.durable ? 'yes' : 'warn');

      api.status([
        ['artifact', fmtBytes(bytes), 'hot'],
        ['modules', String(FORGE_MODULES)],
        ['deps', String(FORGE_DEPS), 'hot'],
        ['boot', window.BOOT_MS ? `${window.BOOT_MS.toFixed(0)} ms` : '—'],
        ['requests', resources == null ? '—' : String(resources), resources === 0 ? 'hot' : 'warn'],
        ['photo', photo ? `${fmtBytes(photo.bytes)} · ${photo.mp.toFixed(1)} MP` : 'encoding'],
      ]);

      capBar.set(photo ? `${photo.mp.toFixed(1)} MP JPEG q78${photo.exact ? '' : ' · extrapolated'}` : 'encoding');
    }

    measurePhoto();

    return {
      render(params) {
        const changed = params.megapixels !== P.megapixels;
        P = params;
        if (changed) measurePhoto();
        else {
          plot.render();
          report();
        }
      },
      destroy() {
        plot.destroy();
      },
    };
  },
};

function appletLine(what, why) {
  return h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline' } }, [
    h('span', { style: { color: '#5cc8ff', font: '11px ui-monospace, monospace' } }, '·'),
    h('span', { style: { font: '11px -apple-system, system-ui, sans-serif', color: '#f2f2f5', flex: 'none' } }, what),
    h('span', { style: { font: '10px ui-monospace, monospace', color: '#61616b' } }, why),
  ]);
}

function appletDrawBar(p, photo) {
  const bytes = FORGE_BYTES || 0;
  if (!photo || !bytes) {
    p.text('encoding', p.box.x + p.box.w / 2, p.box.y + p.box.h / 2, { color: '#3d3d45', align: 'center', size: 11 });
    return;
  }

  const rows = [
    { label: 'This entire application', bytes, color: '#5cc8ff' },
    { label: `One ${photo.mp.toFixed(1)} MP photo, JPEG q78`, bytes: photo.bytes, color: '#9d9da6' },
  ];
  const max = Math.max(...rows.map((r) => r.bytes)) * 1.02;

  const b = p.box;
  const g = p.g;
  const hgt = 30;
  const gap = 22;

  rows.forEach((r, i) => {
    const y = b.y + 12 + i * (hgt + gap);
    const w = Math.max(2, (r.bytes / max) * b.w);
    g.save();
    g.fillStyle = r.color;
    g.globalAlpha = i === 0 ? 0.9 : 0.35;
    g.beginPath();
    g.roundRect(b.x, y, w, hgt, 3);
    g.fill();
    g.restore();

    p.text(r.label, b.x, y - 7, { color: '#9d9da6', size: 10, mono: false });
    p.text(fmtBytes(r.bytes), b.x + w + 8, y + hgt / 2, { color: r.color, size: 12 });
  });

  const ratio = photo.bytes / bytes;
  p.text(
    ratio >= 1
      ? `the photograph is ${ratio.toFixed(1)}x the size of the program that renders it`
      : `the program is ${(1 / ratio).toFixed(1)}x the size of one photograph — try a larger comparison`,
    b.x,
    b.y + b.h - 2,
    { color: '#61616b', size: 10, mono: false },
  );
}
