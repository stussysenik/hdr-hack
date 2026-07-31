# Tasks: forge

Gate: `node forge.mjs` exits non-zero on any violation. `./verify.sh` runs the
cumulative suite.

- [x] 1. `forge.mjs` — MANIFEST weld, `import` stripping, `export` stripping,
      per-module banner comments so a stack trace still names a file.
      Verified: 27 modules, 195 top-level names, **0 dependencies**.
- [x] 2. Name-collision gate. Detects duplicates across the whole weld and
      prints both `file:line` pairs with the reason. Line numbers computed on
      the pre-transform text.
- [x] 3. `assertSelfContained`. Seven patterns. Verified live: the built
      artifact initiates **0 resource requests** (slide 12 reads it from
      `performance`, and the only entry the browser makes is its own favicon
      probe, which the document did not ask for and which is filtered out).
- [x] 4. Self-measurement. Fixed-width nine-character token patched post-hoc;
      forge asserts the patch did not change the file size. Verified exact:
      the artifact reports the same byte count `wc -c` reports.
- [x] 5. `serve.mjs` — 200 on the artifact, 404 otherwise, path-escape refusal.
      Verified: `http 200 · 169640 bytes` at the time of writing.
- [x] 6. `verify.sh` — kernel tests, build, byte-count identity, self-contained
      re-check on the artifact on disk, MANIFEST-coverage drift gate, and a
      closing `NOT PROVEN` block.

## Open

- [ ] 7. The MANIFEST-coverage gate catches a `src/` file missing from the
      build, but nothing catches a slide added to MANIFEST and forgotten in
      `SLIDES` in `deck.js`. Add that cross-check to `verify.sh`: every
      `SLIDE_*` constant declared in `src/slides/` must appear in the `SLIDES`
      array. One grep and a diff.
- [ ] 8. Artifact is **253 KB**. No budget has been agreed, so there is nothing
      to fail against. Either set one in this proposal or delete the concern —
      an unstated budget is not a gate.

## Owner

- [ ] 9. Decide whether `dist/hdr.html` is committed. Committing it makes the
      repo double as the distribution and lets someone use the deck without
      node; not committing keeps the diff clean. This is a one-way door for
      history, so it is the owner's call.
