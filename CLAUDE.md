# hdr-hack — local law

This file wins over every other file in the repo. `DOCS/FACTORY.md` is the
mechanism; where the two disagree, FACTORY.md is the bug.

The global `~/CLAUDE.md` applies in full. This file adds only what is specific
to this repo, and one rule that was learned the hard way.

---

## 1. The context budget — 150k, hard

**Never cross 150,000 tokens of context in one session.** This is not a
guideline and it is not about cost. A session that runs past it produces work
that exists only in the conversation, and this project's entire method is that
work lives on disk.

Three checkpoints, and they are mechanical:

| At | Do this |
|---|---|
| **~60k** | Stop and write. Every finding to `NOTES.md`, every completed step to `tasks.md`. Then continue. |
| **~120k** | Stop starting anything new. Close the step in flight, update the ledger, verify, and say what is next. |
| **150k** | **End the session.** Do not begin another task. Hand off. |

At any checkpoint the test is one question: *if this session died right now,
could a fresh one continue from files alone?* If the answer is no, the records
are behind and writing them is the only allowed next action.

Signs the budget is being burned wrong, in order of how often it happens here:

- Building before the ledger exists. See rule 2.
- Reading a file a pointer already names. Read the pointer.
- Fanning out agents to find something recorded in `tasks.md`.
- Re-deriving a measurement already in `NOTES.md`.
- Driving the browser to look at something instead of to read a number.

## 2. Records before code — always

The correction that produced this file: a session built the entire artifact and
wrote the records afterward. That is backwards, and it nearly cost the work.

**Before the first edit of any change:**

1. `openspec/changes/<change>/proposal.md` — why, what, falsifier, non-goals.
2. `openspec/changes/<change>/tasks.md` — the ledger, every step unchecked.

Then implement, checking boxes as steps verify. A change with code and no
`tasks.md` is not in progress; it is unaccounted for.

**One ledger per change, and no second one.** `tasks/todo.md` does not exist in
this repo. Creating it is drift. `tasks/lessons.md` is not a ledger and is
allowed.

`[x]` means verified-and-wired, never merely written. When a step produced a
number, the number goes beside the checkbox — not in a summary, not in chat.

## 3. Session shape

Name the mode in the first line when it is not obvious:

- **Teacher** — proposals and specs. Zero implementation code.
- **Student** — exactly one approved change. Ambiguity in a spec is a bug in
  the spec: file it in that change's `NOTES.md`, never improvise around it.

A teacher session that starts editing `src/` has switched modes without saying
so. Say so first, and take the veto.

**Ending a session, in order:**

```sh
node --test 'test/*.test.js'
node forge.mjs
./verify.sh
```

Then update the ledger, then write one line naming the single next action.
Never commit or stage — the owner reviews and commits.

## 4. What this repo forbids

- **A dependency.** In the artifact or in the build. `forge.mjs` and
  `serve.mjs` use node builtins only. A `dependencies` block is a defect.
- **A network reference in `dist/hdr.html`.** `forge.mjs` fails the build on
  `fetch`, `<link>`, external `src`, `@import`, `XMLHttpRequest`, or dynamic
  `import()`. This is the product claim, enforced.
- **A DOM reference in `src/kernel/`.** The kernel is proven by node.
- **A duplicate top-level name.** All modules share one scope after welding.
- **Driving a browser to judge a look.** Console errors and measured values
  only. The visual gate belongs to the owner and is never self-certified.
- **A figure the code did not compute.** Every readout in the applet is
  measured. Where a constant was fitted rather than derived — the
  `butteraugliLite` calibration is the live example — the comment says so and
  names the file holding the measurement.

## 5. Design law for this surface

Judged against Linear, Figma and Resolve. Not against other demos.

- Chrome type 11/12/14px. Rows and controls 24px. Gutters 8px. Hairlines 1px.
  Radii 2, 4 or 6 — nothing else.
- Monochrome carries the interface. `--hot` is the only chromatic value and it
  marks state, never decoration.
- Chrome strings are a **noun**, a **value**, or a **command** of two words or
  fewer. No second person, no instruction, no roadmap state.
- The slide's `claim` line is the one place a full editorial sentence belongs.
  That is content, and content is the 60.
- 60/30/10 — stage 60, inspector 30, rail plus status 10.
- Every icon carries a text label. Every control shows the value it holds.

## 6. The queue

There is no dispatcher. The queue is the unchecked boxes:

```sh
grep -n '^- \[ \]' openspec/changes/*/tasks.md
```

Items under `## Owner` in a `tasks.md` are **not** work an agent may take. They
are one-way doors, look-and-feel, and judgement calls. Taking one is the defect,
not initiative.
