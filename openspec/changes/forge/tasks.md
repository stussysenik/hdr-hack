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

- [x] 7. `slides` gate in `verify.sh` — every `SLIDE_*` declared in
      `src/slides/` must appear in the `SLIDES` array in `deck.js`. Passing
      over all twelve.
- [x] 8. Budget set and gated: **281 KB**, derived from slide 12's own
      comparison against a 4 MP JPEG at 563 KB — half of that keeps the closing
      claim true by a factor of two rather than by a hair. Artifact is
      **259 KB**. See `changes/harden` task 5.

## Owner

- [ ] 9. Decide whether `dist/hdr.html` is committed. Committing it makes the
      repo double as the distribution and lets someone use the deck without
      node; not committing keeps the diff clean. This is a one-way door for
      history, so it is the owner's call.
