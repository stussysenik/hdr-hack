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

- [ ] 7. **No end-to-end test of the surfaces.** Everything above the scheduler
      is verified only by "it mounted without throwing". Walk it: add a card,
      review it through all four grades, export TSV, reload, confirm the
      interval survived and the text edit did not reset it. Then record the
      walk here with what it proved.
- [ ] 8. `ledger.seed` removes seeded cards whose slide or index no longer
      exists. Reordering a slide's `cards` array therefore silently rehomes
      scheduling onto the wrong card, because the id is positional. Either
      derive the id from a hash of the front text, or state in the proposal
      that card order is append-only. The second is cheaper and probably right.
- [ ] 9. Import is missing — export exists both ways, import neither. A reader
      who exports JSON cannot get it back in. Either add the file input or
      remove the JSON export, because an export with no import is a dead end
      dressed as a feature.

## Owner

- [ ] 10. Decide the daily new-card cap. Currently 20, Anki's default, chosen
      because a fresh deck that floods the first session lapses a week later.
      47 cards at 20/day is three sessions; that may be wrong for a deck read
      in one sitting.
