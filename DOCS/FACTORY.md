# The Factory

How hdr-hack is built. Read this to operate the system, audit it, or pick it up
cold.

`CLAUDE.md` is the law — what must be true. This file is the mechanism — how the
law is executed and how to verify it was. Where the two disagree, `CLAUDE.md`
wins and this file is the bug.

## The one-paragraph version

hdr-hack is built by roles working **from disk, not from chat**. A teacher turns
direction into one spec under `openspec/changes/`. A student implements exactly
one approved spec. The owner holds every creative and one-way-door decision and
is the only one who runs the visual gate. Each pass writes its result to disk
before it ends, so the next pass — human or agent, hours or weeks later —
resumes from files alone. Nothing important lives in a conversation.

## The records

Five records carry the whole story. Each answers a different question.

| Record | Answers | Written by |
|---|---|---|
| `openspec/config.yaml` | What is this and what constrains it | teacher |
| `openspec/changes/<c>/proposal.md` | Why this change exists, and its non-goals | teacher |
| `openspec/changes/<c>/tasks.md` | **The ledger.** Where the build stands | every pass |
| `openspec/changes/<c>/NOTES.md` | What was measured, and what surprised us | every pass |
| `tasks/lessons.md` | Corrections, so a mistake happens once | every pass |

There is **one ledger per change and no second one**. `tasks/todo.md` does not
exist in this repo; creating it is drift. Status, counts and progress are
derived by reading the checkboxes, never hand-written into a "Status (date)"
heading.

### The trace

Any line of code answers "why do you exist?" by walking backwards:

```
line of code
  → the task in openspec/changes/<c>/tasks.md that required it
  → the requirement in that change's spec/
  → the proposal that framed it
  → the measurement in NOTES.md the proposal rests on
```

A claim with no reachable source is a defect, not a style problem. Where a
figure was fitted rather than derived — the `butteraugliLite` calibration
constant is the live example — the code comment says so and names the file
holding the measurement.

## The changes

Five subsystems, one change each. They are not phases; they are seams.

| Change | What it owns | Gate |
|---|---|---|
| `kernel` | pure colour, tone, gain map, metric, scene, SRS maths | `node --test test/` |
| `forge` | the weld: bundler, self-measurement, self-contained gate | `node forge.mjs` exits non-zero on violation |
| `deck` | the shell: layout, controls, plot, raster, nav, keys | boot with zero console errors |
| `ledger` | SM-2 scheduler, review and authoring surfaces, persistence | kernel tests + a live session walk |
| `concepts` | the twelve slides | every slide mounts, every readout is a measured number |

## Gates

A gate is a script that exits non-zero, not a sentence that says "done".
`./verify.sh` runs the cumulative suite.

Three rules that keep the gates honest:

- **A gate that only passes because a sentence exists is a defective gate.**
  Fix the gate before the surface.
- **Gates print what they did *not* prove.** `verify.sh` ends with a
  `NOT PROVEN` block. A green run with an unproven claim named beside it is
  worth more than a green run that implies more than it tested.
- **No visual gate is self-certified.** Build, serve, hand it to the owner.
  A browser is driven only to collect console errors and read measured values —
  never to judge a look.

### What the gates cover, and what they cannot

`verify.sh` proves: the colour maths against published constants and round
trips; the scheduler against SM-2's own arithmetic; that the artifact has zero
off-machine references; that its self-reported byte count is exact; that the
build MANIFEST covers every file in `src/`.

It cannot prove: that anything looks right; that `butteraugliLite` agrees with
real Butteraugli; that browser encoders behave the same on another engine. Those
are named in the `NOT PROVEN` block, every run.

## The loop

```sh
node --test 'test/*.test.js'   # the kernel, first — it is the cheapest signal
node forge.mjs                 # weld, and fail the build on a violation
./verify.sh                    # the cumulative gate
node serve.mjs                 # then hand the URL to the owner
```

`file://` works for everything except two engine quirks (Firefox partitions
`localStorage` per file; some engines refuse `createImageBitmap` on local
blobs). `serve.mjs` exists only for those, and is twenty lines of node builtins.

## Reading the board

There is no dispatcher script. The queue is the unchecked boxes in each
change's `tasks.md`, read in this order:

```sh
grep -c '^- \[x\]' openspec/changes/*/tasks.md   # done per change
grep -n '^- \[ \]' openspec/changes/*/tasks.md   # what is next
sed -n '/^## Open/,$p' openspec/changes/*/NOTES.md   # what is known-broken
```

An item that only the owner can close — a look, a one-way door — belongs under
`## Owner` in that change's `tasks.md`, never in the work queue. Mixing them is
how a queue turns into a stream of questions.
