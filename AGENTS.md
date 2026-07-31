# hdr-hack Agent Entry

An interactive technical essay on HDR and image optimization, shipped as one
self-contained HTML file. Read these before acting:

1. `DOCS/FACTORY.md` — roles, records, gates, how the queue works.
2. `CLAUDE.md` — local law. If it conflicts with another repo file, it wins.
3. `openspec/config.yaml` — the constraints that are load-bearing.
4. The unchecked boxes in `openspec/changes/*/tasks.md` — that is the queue.
5. `tasks/lessons.md` — corrections already paid for. Read it before starting.

## Start here, cold

```sh
node --test 'test/*.test.js'   # 49 tests, the kernel
node forge.mjs                 # src/ -> dist/hdr.html, prints the size table
./verify.sh                    # the cumulative gate, ends with NOT PROVEN
node serve.mjs                 # http://localhost:8137
```

`open dist/hdr.html` also works. That is the point of the project.

## Rules that are not negotiable

- **Zero dependencies.** In the artifact and in the build. A `package.json`
  with a `dependencies` block is a defect, not a convenience.
- **Zero network references in `dist/hdr.html`.** `forge.mjs` fails the build
  on `fetch`, `<link>`, external `src`, `@import`, or dynamic `import()`.
- **One scope after welding.** Two modules may not declare the same top-level
  name. `forge.mjs` reports the collision with both file:line pairs.
- **The kernel is pure.** No DOM in `src/kernel/`. It is proven by node.
- **Never drive a browser to judge a look.** Console errors and measured values
  only. The visual gate is the owner's.
- **Never commit or stage.** The owner reviews and commits.

## Where things live

```
src/kernel/   pure maths — colour, tone, gain maps, metrics, scenes, SM-2
src/shell/    the applet — DOM, controls, plot, raster, store, ledger, deck
src/slides/   twelve concepts, one file each, one concept per file
forge.mjs     the weld: ~60 lines, node builtins, self-gating
serve.mjs     a file server, for the two file:// quirks that need one
test/         node --test over the kernel
dist/hdr.html the artifact — generated, and the only thing a reader needs
```

## Adding a concept

1. Write `src/slides/<id>.js` declaring `const SLIDE_<ID> = { id, title, claim,
   params, cards, mount(work, api) }`.
2. Add the file to `MANIFEST` in `forge.mjs` and the constant to `SLIDES` in
   `src/shell/deck.js`. Both, or it will not appear — this is deliberate; a
   missing entry is a loud `ReferenceError`, not a silent omission.
3. Every readout must be a **measured** number. A slide that states a figure it
   did not compute is the defect this project exists to avoid.
4. Cards are content and live in the slide file. Scheduling is data and lives in
   `localStorage`. Editing a card's text never resets its interval.
