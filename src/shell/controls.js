/**
 * CONTROLS — the inspector's vocabulary.
 *
 * Five kinds, and the registry is closed on purpose. Every additional control
 * type is a new thing a reader has to learn on a surface where the point is
 * the image, not the panel. When a slide wants a sixth kind, the right move is
 * usually to express it with two of the existing five.
 *
 *   range   a continuous number, with its live value in the label row
 *   seg     one of N, all N visible
 *   toggle  a boolean
 *   button  a command
 *   drop    a file the user supplies
 *
 * The rule every one of them keeps: **a control shows the value it holds.**
 * A slider labelled only "Exposure" makes the reader drag it to find out where
 * it is. Labelled "Exposure  +1.75 stops" it answers before being touched.
 */

/** Paint the filled portion of a range track. WebKit has no ::-moz-range-progress. */
function fillRange(input) {
  const min = +input.min;
  const max = +input.max;
  const pct = max > min ? ((+input.value - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--fill', `${pct.toFixed(2)}%`);
}

/**
 * Render a control list into `host`.
 *
 * @param host   container element, cleared first
 * @param specs  array of descriptors
 * @param state  mutable object of current values, keyed by `k`
 * @param onChange(key, value, state) fired after `state` is updated
 * @returns {{ set(k, v): void, refresh(): void }} for programmatic updates
 */
function buildControls(host, specs, state, onChange) {
  clear(host);
  const writers = new Map();

  for (const spec of specs) {
    if (!spec) continue;
    const node = CTL_KINDS[spec.kind]?.(spec, state, onChange, writers);
    if (node) host.append(node);
  }

  return {
    set(k, v) {
      state[k] = v;
      writers.get(k)?.(v);
    },
    refresh() {
      for (const [k, w] of writers) w(state[k]);
    },
  };
}

/** The value string shown beside a range label: number plus a dim unit. */
function rangeReadout(spec, v) {
  const text = spec.fmt ? spec.fmt(v) : fmtNum(v, 3);
  const frag = document.createDocumentFragment();
  frag.append(document.createTextNode(text));
  if (spec.unit) frag.append(h('u', spec.unit));
  return frag;
}

const CTL_KINDS = {
  range(spec, state, onChange, writers) {
    const value = h('span.ctl-value');
    const input = h('input', {
      type: 'range',
      min: spec.min,
      max: spec.max,
      step: spec.step ?? 0.01,
      value: state[spec.k],
      'aria-label': spec.label,
    });

    const paint = (v) => {
      input.value = v;
      fillRange(input);
      clear(value).append(rangeReadout(spec, +v));
    };

    input.addEventListener('input', () => {
      const v = +input.value;
      state[spec.k] = v;
      fillRange(input);
      clear(value).append(rangeReadout(spec, v));
      onChange(spec.k, v, state);
    });

    // Arrow keys move by `step`; shift-arrow by ten steps. Native range does
    // the former only, and a 0.01-step slider is unusable from the keyboard
    // without the latter.
    input.addEventListener('keydown', (e) => {
      if (!e.shiftKey || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : -1;
      const step = (+input.step || 0.01) * 10;
      const next = Math.min(+spec.max, Math.max(+spec.min, +input.value + dir * step));
      state[spec.k] = next;
      paint(next);
      onChange(spec.k, next, state);
    });

    writers.set(spec.k, paint);
    paint(state[spec.k]);

    return h('div.ctl', [
      h('div.ctl-head', [h('span.ctl-label', spec.label), value]),
      input,
      spec.note ? h('div.ctl-note', spec.note) : null,
    ]);
  },

  seg(spec, state, onChange, writers) {
    const buttons = spec.options.map((o) =>
      h('button', {
        type: 'button',
        'aria-pressed': String(state[spec.k] === o.v),
        title: o.note || o.label,
        onclick: () => {
          state[spec.k] = o.v;
          paint(o.v);
          onChange(spec.k, o.v, state);
        },
      }, o.label),
    );

    const note = spec.showNote ? h('div.ctl-note') : null;
    const paint = (v) => {
      spec.options.forEach((o, i) => buttons[i].setAttribute('aria-pressed', String(o.v === v)));
      if (note) note.textContent = spec.options.find((o) => o.v === v)?.note || '';
    };
    writers.set(spec.k, paint);
    paint(state[spec.k]);

    return h('div.ctl', [
      spec.label ? h('div.ctl-head', [h('span.ctl-label', spec.label)]) : null,
      h('div.seg', buttons),
      note,
    ]);
  },

  toggle(spec, state, onChange, writers) {
    const sw = h('button.sw', {
      type: 'button',
      'aria-pressed': String(!!state[spec.k]),
      'aria-label': spec.label,
      onclick: () => {
        const v = !state[spec.k];
        state[spec.k] = v;
        sw.setAttribute('aria-pressed', String(v));
        onChange(spec.k, v, state);
      },
    });
    writers.set(spec.k, (v) => sw.setAttribute('aria-pressed', String(!!v)));

    return h('div.ctl', [
      h('div.ctl.row', [h('span.ctl-label', spec.label), sw]),
      spec.note ? h('div.ctl-note', spec.note) : null,
    ]);
  },

  button(spec) {
    return h('button.btn.wide' + (spec.ghost ? '.ghost' : ''), {
      type: 'button',
      onclick: spec.act,
    }, [spec.icon ? icon(spec.icon) : null, h('span', spec.label)]);
  },

  drop(spec) {
    const input = h('input', {
      type: 'file',
      accept: spec.accept || 'image/*',
      onchange: (e) => {
        const f = e.target.files?.[0];
        if (f) spec.onFile(f);
        e.target.value = '';
      },
    });

    const zone = h('label.drop', { tabindex: '0' }, [
      icon('file'),
      h('span', spec.label),
      input,
    ]);

    // A file input alone accepts click. Drag needs all four handlers, and
    // `preventDefault` on dragover is the one everybody forgets — without it
    // the browser navigates away to the dropped file.
    const over = (on) => (e) => {
      e.preventDefault();
      zone.dataset.over = on ? '1' : '0';
    };
    zone.addEventListener('dragover', over(true));
    zone.addEventListener('dragenter', over(true));
    zone.addEventListener('dragleave', over(false));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.dataset.over = '0';
      const f = e.dataTransfer?.files?.[0];
      if (f) spec.onFile(f);
    });
    zone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        input.click();
      }
    });

    return zone;
  },
};

/** A caption strip for a frame: noun left, value right, optional state tag. */
function caption(name, valueText, tagText, tagState) {
  const val = h('span.val', valueText ?? '');
  const tag = tagText ? h('span.tag', { 'data-state': tagState || '' }, tagText) : null;
  const el = h('div.cap', [
    h('span', name),
    h('span', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, [val, tag]),
  ]);
  el.set = (v, t, s) => {
    val.textContent = v ?? '';
    if (tag) {
      tag.textContent = t ?? '';
      tag.setAttribute('data-state', s || '');
      tag.style.display = t ? '' : 'none';
    }
  };
  return el;
}

/** A definition grid. `rows` is [[label, value, state?], ...]. */
function factGrid(rows) {
  const grid = h('dl.facts');
  const cells = new Map();
  for (const [label, value, state] of rows) {
    const dd = h('dd', String(value ?? '—'));
    const cell = h('div.fact', { 'data-state': state || '' }, [h('dt', label), dd]);
    cells.set(label, { cell, dd });
    grid.append(cell);
  }
  grid.set = (label, value, state) => {
    const c = cells.get(label);
    if (!c) return;
    c.dd.textContent = String(value ?? '—');
    c.cell.setAttribute('data-state', state || '');
  };
  return grid;
}
