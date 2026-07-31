/**
 * 11 · THE BUDGET
 *
 * Bytes are not the cost. Bytes plus decode is the cost, and the second term
 * is the one nobody measures because it does not show up in a network panel.
 *
 * AVIF routinely beats WebP by 20-30% on size and then loses the race, because
 * AV1 intra decoding is several times more expensive than a VP8 keyframe, and
 * on a mid-range phone that difference is tens of milliseconds per image. At
 * four images above the fold on a fast connection, decode is the whole budget.
 *
 * The decode figures on this slide are measured on this machine, right now, by
 * timing `createImageBitmap` over repeated runs and taking the median. They
 * are not quoted from a benchmark article, which would be a number from
 * someone else's laptop presented as a fact about yours.
 *
 * Caveat, stated: `createImageBitmap` may decode off the main thread, so this
 * measures decode *latency*, not main-thread blocking. Those differ, and the
 * one that hurts interactivity is the second.
 */

const COST_LINKS = [
  { v: 0.4, label: 'Slow 3G', note: '400 kbps — the Lighthouse throttling profile.' },
  { v: 1.6, label: 'Fast 3G', note: '1.6 Mbps.' },
  { v: 9, label: '4G', note: '9 Mbps — Lighthouse mobile default.' },
  { v: 50, label: 'Cable', note: '50 Mbps.' },
];

const SLIDE_COST = {
  id: 'cost',
  title: 'The budget',
  claim:
    'A format that saves 30% of the bytes and costs 40 ms more to decode has made the page ' +
    '<b>slower</b> on a fast connection and faster on a slow one. Transfer and decode trade against ' +
    'each other, and the crossover is a number you have to compute, not a format you can prefer.',

  params: [
    {
      k: 'link', kind: 'seg', label: 'Connection', value: 9, showNote: true,
      options: COST_LINKS.map((l) => ({ v: l.v, label: l.label, note: l.note })),
    },
    {
      k: 'count', kind: 'range', label: 'Images above fold', min: 1, max: 12, step: 1, value: 4,
      fmt: (v) => v.toFixed(0),
    },
    {
      k: 'target', kind: 'range', label: 'LCP target', min: 500, max: 4000, step: 50, value: 2500,
      unit: 'ms', fmt: (v) => v.toFixed(0),
      note: '2500 ms is the Core Web Vitals "good" threshold.',
    },
    {
      k: 'parallel', kind: 'toggle', label: 'Parallel decode', value: true,
      note: 'Assume decodes overlap. Off models a single-threaded worst case.',
    },
  ],

  cards: [
    {
      front: 'Name the two terms in an image\'s real page cost.',
      back: '<b>Transfer</b> (bytes / bandwidth) and <b>decode</b> (CPU time to turn the bytes into pixels). Optimising only the first is why some AVIF migrations made pages slower.',
    },
    {
      front: 'Why is AVIF often slower to decode than WebP?',
      back: 'AVIF is an AV1 intra frame. AV1 uses far more elaborate prediction and transform tooling than VP8, so it buys compression with decoder work — several times the cost per pixel.',
    },
    {
      front: 'When does a heavier-to-decode but smaller format win?',
      back: 'When transfer dominates: slow connections, large images, few of them. On a fast link with many small images, decode dominates and the cheaper codec wins.',
    },
    {
      front: 'What does createImageBitmap timing fail to capture?',
      back: 'Whether the decode blocked the <b>main thread</b>. It may run off-thread, so the measurement is latency, not blocking time — and blocking time is what damages interactivity.',
    },
    {
      front: 'What is the Core Web Vitals "good" threshold for LCP?',
      back: '<b>2500 ms</b> at the 75th percentile of real user page loads.',
    },
  ],

  mount(work, api) {
    const capPlot = caption('Transfer against decode', 'measured on this machine');
    const canvas = h('canvas');
    const grid = factGrid([
      ['JPEG decode', '—'],
      ['WebP decode', '—'],
      ['AVIF decode', '—'],
      ['Fastest total', '—'],
      ['Smallest bytes', '—'],
      ['Budget verdict', '—'],
    ]);
    const status = h('div.ctl-note', 'measuring decode');

    work.append(
      h('div.frame.grow', [capPlot, canvas, h('div.legend', [status])]),
      grid,
    );

    let P = deck.params;
    let measured = [];

    const plot = new Plot(canvas, { pad: { l: 52, r: 14, t: 12, b: 24 }, draw: (p) => costDraw(p, measured, P) });

    /**
     * Encode one realistic frame per format, then time decoding it.
     * Median of seven runs after two warm-ups: the first decode of a format
     * pays for codec initialisation and is not representative of the fifth
     * image on a page.
     */
    async function measure() {
      const W = 1280;
      const H = 800;
      const buf = renderScene('sunset', W, H);
      const img = floatToImageData(buf, W, H, { tone: toneNeutral, mode: 0.4, dither: true });
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      c.getContext('2d', { alpha: false }).putImageData(img, 0, 0);

      const out = [];
      for (const f of OPT_FORMATS) {
        if (!DISPLAY.encoders[f.mime]) continue;
        status.textContent = `encoding ${f.label}`;
        const blob = await optToBlob(c, f.mime, 0.78);
        if (!blob) continue;

        const times = [];
        for (let i = 0; i < 9; i++) {
          const t0 = performance.now();
          try {
            const bmp = await createImageBitmap(blob);
            bmp.close?.();
          } catch {
            break;
          }
          if (i >= 2) times.push(performance.now() - t0);
          status.textContent = `decoding ${f.label} · ${i + 1} of 9`;
        }
        if (!times.length) continue;
        times.sort((a, b) => a - b);
        out.push({ ...f, bytes: blob.size, ms: times[Math.floor(times.length / 2)], W, H });
        measured = out;
        plot.render();
        report();
      }
      status.textContent = `${W}x${H} · median of 7 decodes after 2 warm-ups · off-thread latency, not main-thread block`;
      measured = out;
      plot.render();
      report();
    }

    function report() {
      const mbps = P.link;
      // The rule guards against O(n·k) copying over large arrays. `measured`
      // holds one row per encodable format, at most three.
      // oxlint-disable-next-line oxc/no-map-spread
      const rows = measured.map((m) => {
        const transfer = (m.bytes * 8) / (mbps * 1e6) * 1000 * P.count;
        const decode = P.parallel ? m.ms * Math.max(1, P.count / 4) : m.ms * P.count;
        return { ...m, transfer, decode, total: transfer + decode };
      });

      for (const f of OPT_FORMATS) {
        const r = rows.find((x) => x.mime === f.mime);
        grid.set(`${f.label} decode`, r ? `${r.ms.toFixed(1)} ms` : 'unsupported', r ? '' : 'no');
      }

      if (!rows.length) {
        api.status([['decode', 'measuring']]);
        return;
      }

      const fastest = rows.reduce((a, b) => (b.total < a.total ? b : a));
      const smallest = rows.reduce((a, b) => (b.bytes < a.bytes ? b : a));
      const fits = fastest.total <= P.target;

      grid.set('Fastest total', `${fastest.label} · ${fastest.total.toFixed(0)} ms`, 'yes');
      grid.set('Smallest bytes', `${smallest.label} · ${fmtBytes(smallest.bytes)}`, smallest.mime === fastest.mime ? 'yes' : 'warn');
      grid.set('Budget verdict', fits ? `${(P.target - fastest.total).toFixed(0)} ms spare` : `${(fastest.total - P.target).toFixed(0)} ms over`, fits ? 'yes' : 'bad');

      capPlot.set(`${P.count} images · ${COST_LINKS.find((l) => l.v === P.link)?.label ?? P.link + ' Mbps'}`);

      api.status([
        ['link', `${P.link} Mbps`],
        ['images', String(P.count)],
        ['fastest', `${fastest.label} ${fastest.total.toFixed(0)}ms`, 'hot'],
        ['smallest', smallest.label, smallest.mime === fastest.mime ? 'hot' : 'warn'],
        ['agree', smallest.mime === fastest.mime ? 'yes' : 'no', smallest.mime === fastest.mime ? 'hot' : 'warn'],
        ['budget', fits ? 'inside' : 'over', fits ? 'hot' : 'bad'],
      ]);
    }

    measure();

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

/**
 * A stacked bar per format: transfer below, decode above, the budget as a line.
 * Stacked rather than grouped because the question is the total, and a grouped
 * chart makes the reader do the addition.
 */
function costDraw(p, measured, P) {
  if (!measured.length) {
    p.text('measuring decode', p.box.x + p.box.w / 2, p.box.y + p.box.h / 2, {
      color: '#3d3d45', align: 'center', size: 11,
    });
    p.frame();
    return;
  }

  const rows = measured.map((m) => {
    const transfer = (m.bytes * 8) / (P.link * 1e6) * 1000 * P.count;
    const decode = P.parallel ? m.ms * Math.max(1, P.count / 4) : m.ms * P.count;
    return { ...m, transfer, decode, total: transfer + decode };
  });

  const maxT = Math.max(P.target * 1.15, ...rows.map((r) => r.total)) * 1.05;
  p.scales({ xmin: 0, xmax: rows.length, ymin: 0, ymax: maxT });
  p.grid({
    xticks: [],
    yticks: ticks(0, maxT, 5),
    yfmt: (v) => `${v.toFixed(0)}`,
    ylabel: 'ms',
  });

  const b = p.box;
  const g = p.g;
  const slot = b.w / rows.length;
  const bw = Math.min(84, slot * 0.44);

  rows.forEach((r, i) => {
    const cx = b.x + slot * (i + 0.5);
    const yT = p.Y(r.transfer);
    const yTot = p.Y(r.total);

    g.save();
    g.fillStyle = 'rgba(157,157,166,0.4)';
    g.fillRect(cx - bw / 2, yT, bw, b.y + b.h - yT);
    g.fillStyle = r.color;
    g.globalAlpha = 0.85;
    g.fillRect(cx - bw / 2, yTot, bw, yT - yTot);
    g.restore();

    p.text(r.label, cx, b.y + b.h + 11, { color: '#9d9da6', align: 'center', size: 10, mono: false });
    p.text(`${r.total.toFixed(0)}ms`, cx, yTot - 9, { color: r.color, align: 'center', size: 10 });
    p.text(fmtBytes(r.bytes), cx, b.y + b.h - 8, { color: 'rgba(8,8,10,0.75)', align: 'center', size: 9 });
    if (yT - yTot > 16) {
      p.text(`${r.decode.toFixed(0)} decode`, cx, yTot + 11, { color: 'rgba(8,8,10,0.8)', align: 'center', size: 9 });
    }
  });

  g.save();
  g.strokeStyle = '#5cc8ff';
  g.setLineDash([4, 3]);
  g.beginPath();
  g.moveTo(b.x, Plot.crisp(p.Y(P.target)));
  g.lineTo(b.x + b.w, Plot.crisp(p.Y(P.target)));
  g.stroke();
  g.restore();
  p.text(`LCP target ${P.target} ms`, b.x + b.w - 6, p.Y(P.target) - 8, { color: '#5cc8ff', align: 'right', size: 9 });

  p.text('transfer', b.x + 6, b.y + b.h - 8, { color: 'rgba(157,157,166,0.8)', size: 9 });
  p.frame();
}
