# Tasks: ledger

Gate: the SM-2 arithmetic is covered by `node --test`; the surfaces need a live
session walk.

- [x] 1. `srs.js` scheduler. Covered by kernel tasks 12 — learning steps, easy
      skip, review growth, lapse behaviour, ease floor, purity, queue order,
      new-card cap, retention, forecast, pack/unpack, TSV.
- [x] 2. Ordering decision recorded: the ease adjustment lands **before** the
      interval multiply, so `easy` compounds its own bonus into the current
      interval (10 days at ease 2.5 → 34, not 33). Anki does the same. This is
      the one place SM-2 implementations differ and it is now pinned by a test
      with the arithmetic spelled out in the assertion message.
- [x] 3. `store.js` — probe, read, write, quota downgrade, size. Reports
      `durable: false` with a reason instead of pretending.
- [x] 4. `anki.js` — seed and reconcile against slide definitions with stable
      `slideId#n` ids; user cards get `u<base36>` ids and are never touched by
      seeding. Verified live at boot: `{added: 10, refreshed: 0, removed: 0}`
      on a clean profile, growing to 47 as concepts landed.
- [x] 5. Review session — queue, reveal, four grades each showing the interval
      it would produce, `again` re-queued at the back rather than immediately
      (an instant repeat is recognition, not recall, and it inflates
      retention). Local capturing key handler removed on close so the deck's
      global bindings never fire over a card.
- [x] 6. Ledger view — counts, 21-day forecast bars, retention, per-card rows,
      Anki TSV and JSON export, schedule reset. Authoring modal prefilled with
      the slide's own seeded cards as examples.

## Open

- [x] 7. **Walked in the browser, reading values only — no look was judged.**
      Boot to walk end: **zero console errors**. `add` returns a `u`-prefixed
      card; grading it `again`/`hard`/`good` holds it in `learning` at interval
      0, and `easy` graduates it to `review` at **4 days, ease 2.65, reps 1** —
      the learning steps and easy-skip that the scheduler tests assert,
      confirmed through the live surface.

      **The change's falsifier, run:** seeded card `ratio#0` driven to `review`
      (interval 4, ease 2.65), then both its front and back replaced in the
      slide definition and `seed` re-run. Reconcile reported
      `{added: 0, refreshed: 2, removed: 0}`; state, interval, due and ease were
      **identical** after. Editing a card's text does not reset its schedule.

      Export measured at 23,010 B of JSON for 51 cards. The profile was reset to
      unscheduled at the end of the walk.
- [x] 8. **Stated at the site that depends on it.** `ledger.seed` now opens with
      the constraint in full: a slide's `cards` array is APPEND-ONLY, because
      the id is positional and that is the same property that lets a typo fix
      keep a three-month interval. Hashing the front text was the alternative
      and was rejected — it makes the id stable under reordering and unstable
      under editing, trading a rare mistake for a routine one.
- [x] 9. **Import added.** `loadText` in `dom.js` — `FileReader`, not
      `File.text()`, which is a promise in one engine and undefined in another
      on a `file://` origin — and an `Import` button in the ledger foot beside
      the two exports. The imported set replaces the ledger and is then run
      through the same `seed` reconcile that runs at boot, so there is no second
      merge rule that could disagree with the first. A file that is not a deck
      export is refused into the status bar rather than partially applied.

## Open

- [ ] 11. The Import button's own click path is unproven — a native file picker
      cannot be driven headlessly. Verified instead that every symbol its
      handler names resolves in the welded scope, and that the button renders
      into the ledger foot: `Close · Anki TSV · JSON · Import · Reset schedule ·
      Review`. The residual risk is the picker itself.

## Owner

- [ ] 10. Decide the daily new-card cap. Currently 20, Anki's default, chosen
      because a fresh deck that floods the first session lapses a week later.
      47 cards at 20/day is three sessions; that may be wrong for a deck read
      in one sitting.
