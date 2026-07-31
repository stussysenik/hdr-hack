# Proposal: harden

## Why

Two things the other four changes assumed and neither provided.

**History.** There was no `.git` directory. Every gate in `verify.sh` answers
"is the tree correct now"; none answers "what changed since it was correct".
A project whose entire method is that work lives on disk was one `rm` from
having no method. Version control is the record the five records rest on.

**Static analysis.** `node --test` proves the kernel's arithmetic and
`forge.mjs` proves the artifact reaches nothing. Between them sits every
unused binding, shadowed name, `==`, unreachable branch and stray `await` in
2,600 lines of shell and slide code that no gate reads. The weld shares one
scope, so a defect in `src/shell/` that a linter would name in a second
becomes a runtime `undefined` on slide 09.

The tool is **oxlint** (oxc), invoked through `npx --yes`. It is not installed
and does not appear in a `dependencies` block, because that block is forbidden
here and the ban is not negotiable for a convenience. The gate degrades to
`SKIP` when the machine is offline, which is honest: an unrunnable gate must
say so rather than pass.

## What Changes

- `.gitignore`, `git init`, one initial commit, and a **private** GitHub
  remote. `dist/hdr.html` is committed — see the note on `forge` task 9.
- `.oxlintrc.json` — the rule set, with every deviation from oxlint's default
  carrying a reason. `src/` is browser-scoped, `forge.mjs`/`serve.mjs` and
  `test/` are node-scoped.
- `verify.sh` gains a `lint` gate between `bounds` and `deps`, and a `size`
  gate against the budget that `forge` task 8 asked someone to set.
- The findings oxlint reports are fixed in the module that owns them, not
  suppressed. A rule that must be disabled to pass is recorded here with why.

## Falsifier

"The lint gate is real" is falsified by a `verify.sh` run that reports `PASS`
while oxlint was never reached. The gate distinguishes three outcomes —
`PASS`, `SKIP` (binary unavailable), `FAIL` — and only the first is a pass.
Introduce an unused variable into any `src/` file and the suite must go red.

## Non-goals

- No formatter. `oxfmt` and `prettier` would rewrite hand-set alignment in
  `shell.css` and the ASCII tables in the doc comments, both of which are
  content. Formatting is reviewed, not enforced.
- No `dependencies` or `devDependencies` block. `npx --yes` fetches into its
  own cache and leaves the repo with zero installed packages, which is the
  property being defended.
- No CI. A workflow file that runs `verify.sh` on a private repo with one
  contributor buys a badge and a queue. `./verify.sh` before handing off is
  the same gate without the latency.
- No type checking. The source is JavaScript with doc comments; adding
  `tsc --checkJs` is a second language's opinion about a codebase that does
  not speak it.
