/**
 * LEDGER — the flashcard layer, wired to the deck.
 *
 * The split that makes this work: **content is code, scheduling is data.**
 *
 * Each slide declares its own cards in its own module. Those are seeded on
 * first run with stable ids (`slideId#n`), and on every later run their text
 * is refreshed from the source while their scheduling state is left alone. So
 * fixing a typo in a card does not reset a three-month interval, and adding a
 * card to a slide does not duplicate the eleven already there.
 *
 * User-authored cards get `u<timestamp>` ids and are never touched by seeding.
 *
 * The whole store is one JSON blob under one key. It is a few kilobytes for a
 * deck of hundreds of cards, and a schema migration is a version bump plus a
 * function — cheaper than a table-per-entity design nothing here needs.
 */

const ledger = {
  cards: [],
  session: null,

  load() {
    store.probe();
    const parsed = unpackDeck(store.read() || '');
    this.cards = parsed || [];
  },

  save() {
    return store.write(packDeck(this.cards));
  },

  /**
   * Reconcile seeded cards against the slide definitions.
   * Adds what is new, refreshes text in place, and removes seeds whose slide
   * or index no longer exists so a deleted card does not linger forever.
   */
  seed(slides, now) {
    // CONSTRAINT: a slide's `cards` array is APPEND-ONLY.
    //
    // The id is positional — `slideId#index` — so scheduling is bound to a
    // slot, not to a text. That is the property that lets a typo fix keep a
    // three-month interval, and it is also the property that silently rehomes
    // an interval onto a different card if the array is reordered or a middle
    // entry is deleted. Both directions follow from the same choice.
    //
    // The alternative — hashing the front text — makes the id stable under
    // reordering and unstable under editing, which trades a rare mistake for a
    // routine one. So: append new cards at the end, and never reorder or splice
    // an existing one. Editing text in place is safe and expected.
    const wanted = new Map();
    for (const s of slides) {
      (s.cards || []).forEach((c, i) => wanted.set(`${s.id}#${i}`, { ...c, slide: s.id }));
    }

    const byId = new Map(this.cards.map((c) => [c.id, c]));
    let added = 0;
    let refreshed = 0;

    for (const [id, def] of wanted) {
      const existing = byId.get(id);
      if (!existing) {
        this.cards.push(newCard(id, def.front, def.back, def.slide, now));
        added++;
      } else if (existing.front !== def.front || existing.back !== def.back) {
        existing.front = def.front;
        existing.back = def.back;
        existing.slide = def.slide;
        refreshed++;
      }
    }

    const before = this.cards.length;
    this.cards = this.cards.filter((c) => c.id.startsWith('u') || wanted.has(c.id));
    const removed = before - this.cards.length;

    if (added || refreshed || removed) this.save();
    return { added, refreshed, removed };
  },

  add(front, back, slide) {
    const card = newCard(`u${Date.now().toString(36)}`, front, back, slide, Date.now());
    this.cards.push(card);
    this.save();
    return card;
  },

  remove(id) {
    this.cards = this.cards.filter((c) => c.id !== id);
    this.save();
  },

  answer(id, g) {
    const i = this.cards.findIndex((c) => c.id === id);
    if (i < 0) return null;
    this.cards[i] = grade(this.cards[i], g, Date.now());
    this.save();
    return this.cards[i];
  },

  /** Forget scheduling but keep the cards. The honest "start over". */
  resetSchedule() {
    const now = Date.now();
    this.cards = this.cards.map((c) => ({
      ...newCard(c.id, c.front, c.back, c.slide, now),
      created: c.created,
    }));
    this.save();
  },

  forSlide(id) {
    return this.cards.filter((c) => c.slide === id);
  },
};

/** Due count for one slide, used by the rail dots. */
function slideDue(id, now) {
  return ledger.forSlide(id).filter((c) => c.state === 'new' || c.due <= now).length;
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

/**
 * The review session.
 *
 * Keyboard-first, because a study loop is a rhythm and reaching for a mouse
 * breaks it. Space reveals, 1-4 grade, Esc leaves. The buttons exist for
 * discoverability and show their own key.
 *
 * Each button carries the interval it would produce. That number is the whole
 * feedback loop of SM-2 made visible: "Good" saying `3.2mo` is what tells you
 * the algorithm believes you.
 */
function openReview() {
  const now = Date.now();
  const queue = dueQueue(ledger.cards, now, 20);

  if (!queue.length) {
    const next = ledger.cards
      .filter((c) => c.state !== 'new')
      .reduce((m, c) => Math.min(m, c.due), Infinity);
    openModal({
      title: 'Review',
      body: h('div', [
        h('p.note', ledger.cards.length
          ? 'Nothing due.'
          : 'No cards.'),
        h('dl.facts', [
          h('div.fact', [h('dt', 'Cards'), h('dd', String(ledger.cards.length))]),
          h('div.fact', [h('dt', 'Next due'), h('dd', isFinite(next) ? formatInterval(next - now) : '—')]),
        ]),
      ]),
      foot: [h('span.ctl-note', 'L for the ledger'), h('button.btn', { onclick: closeModal }, 'Done')],
    });
    return;
  }

  const sess = { done: 0, total: queue.length, again: 0, started: now };
  ledger.session = sess;
  let index = 0;
  let revealed = false;

  const face = h('div.face');
  const foot = h('div', { style: { display: 'contents' } });
  const progress = h('span.ctl-note');

  const modal = openModal({
    title: 'Review',
    body: face,
    foot: [progress, foot],
    onClose: () => {
      ledger.session = null;
      deck.refreshCounts();
    },
  });

  function draw() {
    const card = queue[index];
    if (!card) return finish();

    clear(face);
    face.append(
      h('div.src', `${card.slide} · ${card.state}${card.reps ? ` · rep ${card.reps}` : ''}`),
      h('div.q', card.front),
    );

    clear(foot);
    progress.textContent = `${sess.done} of ${sess.total}`;

    if (!revealed) {
      const reveal = h('button.btn', {
        'data-autofocus': '',
        onclick: () => {
          revealed = true;
          draw();
        },
      }, [icon('eye'), h('span', 'Reveal'), h('kbd', 'Space')]);
      foot.append(h('div', { style: { flex: '1' } }), reveal);
      return;
    }

    face.append(h('div.a', { html: card.back }));

    const times = preview(card, Date.now());
    const grades = h('div.grades', Object.entries(GRADES).map(([g, meta]) =>
      h('button.grade', {
        'data-g': g,
        'data-autofocus': g === 'good' ? '' : null,
        onclick: () => answer(g),
      }, [
        h('span', meta.label),
        h('s', formatInterval(times[g])),
      ]),
    ));
    foot.append(grades);
  }

  function answer(g) {
    const card = queue[index];
    ledger.answer(card.id, g);
    sess.done++;
    if (g === 'again') {
      sess.again++;
      // Re-queue at the back rather than immediately: an instant repeat is
      // recognition, not recall, and it inflates the retention number.
      queue.push(ledger.cards.find((c) => c.id === card.id));
    }
    index++;
    revealed = false;
    deck.refreshCounts();
    draw();
  }

  function finish() {
    const mins = Math.max(1, Math.round((Date.now() - sess.started) / 60000));
    clear(face);
    face.append(
      h('div.q', 'Session complete'),
      h('dl.facts', [
        h('div.fact', [h('dt', 'Answered'), h('dd', String(sess.done))]),
        h('div.fact', [h('dt', 'Lapses'), h('dd', String(sess.again))]),
        h('div.fact', [h('dt', 'Minutes'), h('dd', String(mins))]),
        h('div.fact', [h('dt', 'Retention'), h('dd', fmtPct(retention(ledger.cards) ?? 0, 0))]),
      ]),
    );
    clear(foot);
    foot.append(
      h('div', { style: { flex: '1' } }),
      h('button.btn', { 'data-autofocus': '', onclick: closeModal }, 'Done'),
    );
    progress.textContent = '';
  }

  // Key handling is local to the modal and removed on close, so the deck's
  // global bindings never fire while a card is on screen.
  const keys = (e) => {
    if (modal.hidden) {
      window.removeEventListener('keydown', keys, true);
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      if (!revealed && queue[index]) {
        e.preventDefault();
        e.stopPropagation();
        revealed = true;
        draw();
      }
      return;
    }
    const g = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' }[e.key];
    if (g && revealed && queue[index]) {
      e.preventDefault();
      e.stopPropagation();
      answer(g);
    }
  };
  window.addEventListener('keydown', keys, true);

  draw();
}

// ---------------------------------------------------------------------------
// Ledger view
// ---------------------------------------------------------------------------

function openLedger() {
  const now = Date.now();
  const n = counts(ledger.cards, now);
  const ret = retention(ledger.cards);
  const fc = forecast(ledger.cards, now, 21);
  const peak = Math.max(1, ...fc);

  const facts = h('dl.facts', [
    h('div.fact', { 'data-state': n.due ? 'yes' : '' }, [h('dt', 'Due now'), h('dd', String(n.due))]),
    h('div.fact', [h('dt', 'New'), h('dd', String(n.new))]),
    h('div.fact', [h('dt', 'Total'), h('dd', String(n.total))]),
    h('div.fact', { 'data-state': ret != null && ret < 0.8 ? 'warn' : '' }, [
      h('dt', 'Retention'), h('dd', ret == null ? '—' : fmtPct(ret, 0)),
    ]),
    h('div.fact', { 'data-state': store.durable ? '' : 'warn' }, [
      h('dt', 'Storage'), h('dd', store.durable ? fmtBytes(store.size()) : 'memory'),
    ]),
  ]);

  const bars = h('div.bars', fc.map((v, i) =>
    h('i', { 'data-today': i === 0 ? '1' : null, style: { height: `${Math.max(2, (v / peak) * 100)}%` }, title: `day ${i}: ${v}` }),
  ));

  const rows = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } });
  const drawRows = () => {
    clear(rows);
    const sorted = ledger.cards.toSorted((a, b) => a.slide.localeCompare(b.slide) || a.due - b.due);
    if (!sorted.length) {
      rows.append(h('div.empty', 'Zero cards.'));
      return;
    }
    for (const c of sorted) {
      const due = c.state === 'new' ? 'new' : c.due <= now ? 'due' : '';
      rows.append(h('div.card-row', [
        h('q', c.front),
        h('span', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, [
          h('span.st', { 'data-s': due }, c.state === 'new' ? 'new' : due ? 'due' : formatInterval(c.due - now)),
          h('span.st', c.slide),
          h('button.cmd', {
            title: 'Delete',
            onclick: () => {
              ledger.remove(c.id);
              deck.refreshCounts();
              drawRows();
            },
          }, [icon('cross')]),
        ]),
      ]));
    }
  };
  drawRows();

  openModal({
    title: 'Ledger',
    wide: true,
    body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
      facts,
      h('div', [
        h('div.pane-title', { style: { position: 'static', border: 'none', padding: '0 0 6px' } }, [
          h('span', 'Forecast'), h('em', '21 days'),
        ]),
        bars,
      ]),
      h('div', [
        h('div.pane-title', { style: { position: 'static', border: 'none', padding: '0 0 6px' } }, [
          h('span', 'Cards'), h('em', String(ledger.cards.length)),
        ]),
        rows,
      ]),
    ]),
    foot: [
      h('div', { style: { display: 'flex', gap: '6px' } }, [
        h('button.btn.ghost', {
          onclick: () => saveText('hdr-hack.tsv', toAnkiTsv(ledger.cards), 'text/tab-separated-values'),
          title: 'Anki: File > Import',
        }, [icon('down'), h('span', 'Anki TSV')]),
        h('button.btn.ghost', {
          onclick: () => saveText('hdr-hack-deck.json', packDeck(ledger.cards)),
          title: 'Full state including scheduling',
        }, [icon('down'), h('span', 'JSON')]),
        // An export with no import is a dead end dressed as a feature. The
        // imported set replaces the ledger and is then reconciled against the
        // slides, so cards from an older build of the deck are dropped and
        // cards added since arrive unscheduled — the same pass that runs at
        // boot, rather than a second merge rule that could disagree with it.
        h('button.btn.ghost', {
          onclick: () => loadText('.json,application/json', (text) => {
            const cards = unpackDeck(text);
            if (!cards) {
              deck.setStatus([['import', 'refused', 'bad'], ['reason', 'not a deck export', 'bad']]);
              return;
            }
            ledger.cards = cards;
            ledger.seed(SLIDES, Date.now());
            ledger.save();
            deck.refreshCounts();
            closeModal();
            openLedger();
          }),
          title: 'Replace the ledger from an exported JSON file',
        }, [icon('up'), h('span', 'Import')]),
      ]),
      h('div', { style: { display: 'flex', gap: '6px' } }, [
        h('button.btn.ghost', {
          onclick: () => {
            ledger.resetSchedule();
            deck.refreshCounts();
            closeModal();
            openLedger();
          },
          title: 'Keep the cards, forget the intervals',
        }, [icon('reset'), h('span', 'Reset schedule')]),
        h('button.btn', { onclick: () => { closeModal(); openReview(); } }, [
          icon('play'), h('span', 'Review'), h('em', String(n.due + Math.min(20, n.new))),
        ]),
      ]),
    ],
  });
}

// ---------------------------------------------------------------------------
// Authoring
// ---------------------------------------------------------------------------

/**
 * Add a card from the current slide.
 *
 * Prefilled with the slide's title and claim, because the cost of writing a
 * card from scratch is what stops people writing them. Editing a draft is a
 * different act from facing a blank field.
 */
function openAddCard(slide) {
  const front = h('textarea', { rows: 2, placeholder: 'Question', 'data-autofocus': '' });
  const back = h('textarea', { rows: 4, placeholder: 'Answer' });
  front.value = '';
  back.value = '';

  const suggestions = (slide.cards || []).slice(0, 3);

  const commit = () => {
    const f = front.value.trim();
    const b = back.value.trim();
    if (!f || !b) {
      front.focus();
      return;
    }
    ledger.add(f, b, slide.id);
    deck.refreshCounts();
    deck.renderSlideCards();
    closeModal();
  };

  openModal({
    title: `Card · ${slide.title}`,
    body: h('div', [
      h('div.field', [h('label', 'Front'), front]),
      h('div.field', [h('label', 'Back'), back]),
      suggestions.length
        ? h('div.field', [
            h('label', 'Seeded on this slide'),
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
              suggestions.map((c) => h('div.card-row', [h('q', c.front), h('span.st', 'seed')]))),
          ])
        : null,
    ]),
    foot: [
      h('span.ctl-note', 'Cmd+Enter saves'),
      h('button.btn', { onclick: commit }, [icon('plus'), h('span', 'Add')]),
    ],
  });

  for (const ta of [front, back]) {
    ta.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        commit();
      }
      e.stopPropagation();
    });
  }
}
