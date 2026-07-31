# Proposal: forge

## Why

The product claim is "one binary runs anywhere". A README that asserts it will
be false within a week of somebody adding a font. So the claim is enforced by
the build: `forge.mjs` refuses to emit an artifact that reaches off-machine.

The second reason is that the build is itself the argument. A deck arguing for
Unix-philosophy blacksmithing, produced by a toolchain of four hundred packages,
has refuted itself in its own `package.json`. The weld is sixty lines of node
builtins, and reading it takes less time than reading a bundler's config.

## What Changes

- `forge.mjs` — reads an ordered MANIFEST, strips `import` lines and the
  `export` keyword, concatenates into one shared scope, inlines CSS and JS into
  the HTML shell, and writes `dist/hdr.html`.
- Name-collision gate: one scope means two modules may not declare the same
  top-level name. Detected on the *original* text so reported line numbers are
  useful to a human, and reported with both file:line pairs.
- Self-contained gate: `assertSelfContained` fails the build on an absolute
  URL, an external `src`, a `<link>`, an `@import`, a `fetch`, an
  `XMLHttpRequest`, or a dynamic `import()`. The SVG namespace is the single
  allowed exception and is spelled out in the pattern.
- Self-measurement: a fixed-width nine-character token patched after the size
  is known, so the file can report its own byte count **exactly** rather than
  off by the width of its own answer.
- `serve.mjs` — twenty lines, node builtins, path-escape refusal. Exists only
  for the two `file://` quirks (Firefox partitions `localStorage` per file;
  some engines refuse `createImageBitmap` on local blobs).
- `verify.sh` — the cumulative gate, ending in a `NOT PROVEN` block.

## Falsifier

"Runs anywhere with nothing installed" is falsified by any network request the
document initiates. Slide 12 reads
`performance.getEntriesByType('resource')` live and prints the count; the build
gate prevents it from ever being non-zero.

## Non-goals

- No dependency graph resolution. The MANIFEST is ordered by hand, one line per
  module. A missing entry is a loud `ReferenceError` at boot, which is a better
  failure than a subtly wrong tree-shake.
- No minification. The source is the documentation; `view-source` is a feature.
- No watch mode, no HMR, no dev server beyond the twenty lines.
- No `package.json` dependencies block. Ever.
