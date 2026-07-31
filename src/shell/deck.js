/**
 * DECK — one concept per page, and the machinery that makes that cheap.
 *
 * A slide is a plain object. It declares what it is, what it claims, what
 * knobs it exposes, and what it wants remembered:
 *
 *     {
 *       id, title, claim,              // identity and the one editorial line
 *       params: [ ...descriptors ],    // rendered into the inspector
 *       cards:  [ {front, back} ],     // seeded into the ledger
 *       mount(work, api) -> { render(p), destroy() }
 *     }
 *
 * `mount` builds DOM once. `render` runs on every parameter change and on
 * resize. Nothing rebuilds the tree per frame, because a slider drag at 120Hz
 * cannot afford it, and because a canvas that is re-created loses its context.
 *
 * The deck owns navigation, the rail, the status bar and the key map. A slide
 * never touches anything outside its `work` element and the `api` it is given.
 */

const SLIDES = [
  SLIDE_BOOT,
  SLIDE_RATIO,
  SLIDE_HEADROOM,
  SLIDE_VOLUME,
  SLIDE_MAP,
  SLIDE_CURVE,
  SLIDE_TONE,
  SLIDE_GAIN,
  SLIDE_BAND,
  SLIDE_OPTIMIZE,
  SLIDE_COST,
  SLIDE_APPLET,
];

const deck = {
  i: -1,
  current: null,
  live: null,
  params: null,
  controls: null,

  // ------------------------------------------------------------ navigation

  go(target, direction = 'fwd') {
    const i = typeof target === 'string' ? SLIDES.findIndex((s) => s.id === target) : target;
    if (i < 0 || i >= SLIDES.length || i === this.i) return;

    if (this.live?.destroy) {
      try {
        this.live.destroy();
      } catch (e) {
        // A slide failing to tear down must not strand the deck on that slide.
        console.warn('teardown failed', e);
      }
    }

    this.i = i;
    this.current = SLIDES[i];
    this.live = null;
    location.hash = this.current.id;
    this.render(direction);
  },

  next() { this.go(Math.min(SLIDES.length - 1, this.i + 1), 'fwd'); },
  prev() { this.go(Math.max(0, this.i - 1), 'back'); },

  // ---------------------------------------------------------------- render

  render(direction = 'fwd') {
    const s = this.current;
    const stage = qs('#stage');
    const work = qs('#work');

    qs('#pos').innerHTML = `${String(this.i + 1).padStart(2, '0')}<i>/</i>${String(SLIDES.length).padStart(2, '0')}`;
    qs('#here').textContent = s.title;
    qs('#title').textContent = s.title;
    qs('#claim').innerHTML = s.claim;
    qs('#progress').firstElementChild.style.width = `${((this.i + 1) / SLIDES.length) * 100}%`;

    clear(work);
    clear(qs('#readouts'));

    // Parameter state is rebuilt per visit, not persisted. A slide is an
    // argument; re-entering it should restate the argument from the start.
    this.params = {};
    for (const p of s.params || []) if (p.k != null) this.params[p.k] = p.value;

    const api = {
      status: (rows) => this.setStatus(rows),
      set: (k, v) => {
        this.params[k] = v;
        this.controls?.set(k, v);
        this.live?.render?.(this.params);
      },
      params: this.params,
      slide: s,
    };

    try {
      this.live = s.mount(work, api) || {};
    } catch (e) {
      work.append(h('p.note', `This concept failed to mount: ${e.message}`));
      this.live = {};
      this.fault('mount', e);
    }

    const host = qs('#params');
    if (s.params && s.params.length) {
      this.controls = buildControls(host, s.params, this.params, () => {
        try {
          this.live.render?.(this.params, true);
        } catch (e) {
          this.fault('render', e);
        }
      });
    } else {
      clear(host).append(h('div.empty', 'None.'));
      this.controls = null;
    }
    qs('#paramCount').textContent = String((s.params || []).filter((p) => p.k != null).length);

    try {
      this.live.render?.(this.params, false);
    } catch (e) {
      this.fault('first render', e);
    }

    this.renderSlideCards();
    this.paintRail();

    // Retrigger the enter animation by removing and re-setting the attribute.
    stage.removeAttribute('data-move');
    void stage.offsetWidth;
    stage.setAttribute('data-move', direction);
  },

  /**
   * A slide that throws used to fail silently in the status bar: the console
   * had the stack, the work area had a note, and the readouts kept showing the
   * last values the dead slide managed to publish. A deck that looks healthy
   * beside a dead concept is the worse of the two failures.
   *
   * Takes over the status bar rather than appending to it — a stale reading
   * next to a fault is a reading nothing produced.
   */
  fault(stage, e) {
    console.error(`slide ${this.current?.id} ${stage} failed`, e);
    this.setStatus([
      ['fault', stage, 'bad'],
      ['reason', e?.message || String(e), 'bad'],
    ]);
  },

  setStatus(rows) {
    const host = clear(qs('#readouts'));
    for (const row of rows) {
      if (!row) continue;
      const [k, v, state] = row;
      host.append(h('span.ro', { 'data-state': state || '' }, [h('k', k), h('v', String(v))]));
    }
  },

  // ------------------------------------------------------------------ rail

  paintRail() {
    const rail = clear(qs('#rail'));
    const now = Date.now();
    SLIDES.forEach((s, i) => {
      const due = slideDue(s.id, now);
      rail.append(h('button.r-item', {
        role: 'tab',
        'aria-selected': String(i === this.i),
        title: s.title,
        onclick: () => this.go(i, i > this.i ? 'fwd' : 'back'),
      }, [
        h('span.r-num', String(i + 1).padStart(2, '0')),
        h('span.r-name', s.title),
        h('span.r-dot', { hidden: due === 0 ? '' : null }),
      ]));
    });
  },

  refreshCounts() {
    const now = Date.now();
    const n = counts(ledger.cards, now);
    const badge = qs('#dueBadge');
    const total = n.due + Math.min(20, n.new);
    badge.textContent = String(total);
    badge.setAttribute('data-due', total > 0 ? '1' : '0');
    this.paintRail();
  },

  renderSlideCards() {
    const host = clear(qs('#slideCards'));
    const s = this.current;
    if (!s) return;
    const cards = ledger.forSlide(s.id);
    qs('#cardCount').textContent = String(cards.length);
    const now = Date.now();

    if (!cards.length) {
      host.append(h('div.empty', 'Zero cards.'));
    } else {
      for (const c of cards) {
        const state = c.state === 'new' ? 'new' : c.due <= now ? 'due' : '';
        host.append(h('div.card-row', [
          h('q', c.front),
          h('span.st', { 'data-s': state }, state || formatInterval(c.due - now)),
        ]));
      }
    }
    host.append(h('button.btn.ghost.wide', { onclick: () => openAddCard(s) }, [
      icon('plus'), h('span', 'Card'), h('kbd', 'A'),
    ]));
  },
};

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

const KEYMAP = [
  ['→ / L / Space', 'Next'],
  ['← / H', 'Back'],
  ['1 … 9, 0', 'Jump'],
  ['G', 'First'],
  ['Shift G', 'Last'],
  ['R', 'Review'],
  ['A', 'Add card'],
  ['D', 'Ledger'],
  ['?', 'Keys'],
  ['Esc', 'Close'],
];

function openKeys() {
  openModal({
    title: 'Keys',
    body: h('div.keys', KEYMAP.map(([k, v]) => h('div', [h('span', v), h('kbd', k)]))),
    foot: [
      h('span.ctl-note', `${FORGE_MODULES} modules · ${FORGE_DEPS} dependencies`),
      h('button.btn', { onclick: closeModal, 'data-autofocus': '' }, 'Close'),
    ],
  });
}

function bindKeys() {
  window.addEventListener('keydown', (e) => {
    // Never steal a key from a field. The review modal installs its own
    // capturing handler, so it wins before this one runs.
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;

    if (e.key === 'Escape') {
      if (modalOpen()) closeModal();
      return;
    }
    if (modalOpen()) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    switch (e.key) {
      case 'ArrowRight': case 'l': case ' ': case 'PageDown':
        e.preventDefault(); deck.next(); break;
      case 'ArrowLeft': case 'h': case 'PageUp':
        e.preventDefault(); deck.prev(); break;
      case 'g':
        deck.go(0, 'back'); break;
      case 'G':
        deck.go(SLIDES.length - 1, 'fwd'); break;
      case 'r':
        openReview(); break;
      case 'a':
        openAddCard(deck.current); break;
      case 'd':
        openLedger(); break;
      case '?':
        openKeys(); break;
      default: {
        if (!/^[0-9]$/.test(e.key)) return;
        // 1-9 select slides 1-9; 0 selects the tenth. Beyond that, the rail.
        const idx = e.key === '0' ? 9 : +e.key - 1;
        if (idx < SLIDES.length) deck.go(idx, idx > deck.i ? 'fwd' : 'back');
      }
    }
  });

  for (const btn of document.querySelectorAll('#bar .cmd')) {
    const act = btn.dataset.act;
    btn.addEventListener('click', () => {
      if (act === 'review') openReview();
      else if (act === 'deck') openLedger();
      else if (act === 'add') openAddCard(deck.current);
      else if (act === 'keys') openKeys();
    });
  }

  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    const i = SLIDES.findIndex((s) => s.id === id);
    if (i >= 0 && i !== deck.i) deck.go(i, i > deck.i ? 'fwd' : 'back');
  });
}
