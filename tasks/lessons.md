# Lessons

Corrections, already paid for. Read before starting. Each entry is a rule, not
a story.

---

## L1 — Records before code, not after

**2026-07-31, owner correction.**

A session built the whole artifact — kernel, shell, twelve concepts, ledger —
and only then started writing `FACTORY.md` and the OpenSpec changes. The
project's own method is that work lives on disk and nothing important lives in
a conversation, and that session violated it for its entire length.

**Rule:** `proposal.md` and `tasks.md` exist **before** the first edit to
`src/`. A change with code and no ledger is not in progress, it is
unaccounted for. Now law in `CLAUDE.md` §2.

**Why it matters here specifically:** this repo has no dispatcher and no status
script. The unchecked boxes *are* the queue. Skipping them does not defer
bookkeeping — it deletes the queue.

---

## L2 — 150k context, hard ceiling

**2026-07-31, owner correction, same session.**

The session crossed 305k tokens. Everything after roughly the halfway mark was
at risk, because the records that would have let a fresh session continue were
not written yet. Two failures compounding: no ledger (L1), and no budget.

**Rule:** checkpoint to disk at ~60k, stop starting new work at ~120k, end the
session at 150k. The test at every checkpoint is *if this session died right
now, could a fresh one continue from files alone?* Now law in `CLAUDE.md` §1.

**The specific waste in that session, ranked:** building before the ledger
existed; re-reading source already summarised; driving the browser to sweep all
twelve slides three separate times when the second sweep's numbers should have
been written to `NOTES.md` after the first.

---

## L3 — Copy the named pattern, do not invent a parallel one

**2026-07-31, owner correction.**

Asked to follow the `FACTORY.md` pattern from `~/Desktop/valoric`, the session
read `AGENTS.md` and `FACTORY.md`, then proceeded to work ad hoc without
adopting either the OpenSpec change structure or the ledger discipline they
describe.

**Rule:** when a request names an existing pattern by path, read it and adopt
its **structure**, not just its ideas. `openspec/config.yaml`,
`changes/<c>/proposal.md`, `changes/<c>/tasks.md`, `changes/<c>/NOTES.md` — the
folder shape is the contract.

---

## L4 — Order the pipeline before trusting the picture

**2026-07-31, found by measurement, not by the owner.**

Three defects shipped into the first working build, all of the same species: a
stage ran in the wrong place and the output still looked plausible.

1. Gamut mapping ran **before** tone mapping. Above display white, OKLab L > 1,
   so `gamutMap` correctly answered "no such colour" and returned white. Every
   highlight became a white blob, and the mapper measured *worse* than the
   clipping it was supposed to beat (0.4x).
2. The gain map's SDR base used per-channel tone mapping while the map stores a
   single scalar luminance ratio. A scalar cannot invert a per-channel
   transform. 80% reconstruction error at subsample 1, where the budget is 2%.
3. `butteraugliLite`'s scale constant put q95 at 1.12, so nothing ever fell
   inside a 1.0 error budget and the optimizer slide opened on "none".

**Rule:** every pixel pipeline states its stage order in a comment at the top
of the file, and names what breaks under each swap. `src/shell/raster.js` does
this now.

**Rule:** a demo whose readout can contradict its own caption is worth more
than one that cannot. All three were caught because the slide printed the
number it was claiming. Keep that property — it is the reason to prefer a
measured readout over a written assertion even when the assertion is true.
