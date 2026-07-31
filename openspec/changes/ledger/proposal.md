# Proposal: ledger

## Why

The failure mode of every technical talk is that the audience nods along and
retains nothing by Thursday. Ebbinghaus put a curve on that in 1885; SM-2
(Wozniak, 1987) is the smallest algorithm that bends it. A deck that teaches
twelve non-obvious things and then lets them evaporate has done half a job.

The split that makes it work: **content is code, scheduling is data.** Cards are
declared in the slide module that teaches them; scheduling lives in
`localStorage`. Fixing a typo in a card must not reset a three-month interval,
and adding a card to a slide must not duplicate the eleven already there.

## What Changes

- `src/kernel/srs.js` — SM-2 with Anki's four-button front end. Pure; `now` is
  always a parameter, so the whole scheduler is testable and replayable.
- `src/shell/store.js` — persistence with an **honest failure mode**.
  `file://` `localStorage` is a coin flip across engines, so the store probes
  it and records `durable: false` with a reason rather than silently forgetting
  the reader's work.
- `src/shell/anki.js` — seeding and reconciliation, the review session, the
  ledger view (counts, 21-day forecast, retention, per-card state), and
  authoring.
- Export paths: Anki-importable TSV (three columns, tab-separated, no header —
  a real interoperability path, not a private format) and full JSON including
  scheduling.

## Falsifier

"Editing a card's text never resets its schedule" is falsified by a reconcile
pass that replaces rather than updates. Currently proven only by reading
`ledger.seed`; see task 7.

## Non-goals

- No FSRS. SM-2 is smaller, older, and its arithmetic fits on this page; FSRS
  needs a trained model and a corpus this deck does not have.
- No sync, no account, no server. The ledger is the reader's, on their machine.
- No `.apkg` writer. That is a zip of a SQLite database; TSV is the documented
  import path and costs two lines.
- **No reordering a slide's `cards` array.** It is append-only. The seeded id
  is positional (`slideId#n`), which is exactly what lets a typo fix keep a
  three-month interval — and equally what would rehome that interval onto a
  neighbour if the array were spliced. Editing text in place is safe and
  expected; moving entries is not. See `tasks.md` task 8.
- No card editing UI beyond add and delete. Editing a seeded card would fight
  the reconcile pass.
