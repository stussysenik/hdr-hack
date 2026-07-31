# Tasks: harden

Gate: `./verify.sh` is green with a `lint` line that says `PASS`, not `SKIP`,
and a `size` line carrying a number and a budget.

- [ ] 1. `.gitignore` and `git init`. One initial commit of the whole tree at
      its current green state, so the first diff in history is against a
      verified baseline rather than against nothing.
- [ ] 2. `.oxlintrc.json`. Browser globals for `src/`, node globals for
      `forge.mjs`, `serve.mjs` and `test/`. Every disabled rule carries a
      reason on the line above it.
- [ ] 3. Run `npx --yes oxlint`. Record the finding count here, fix each in the
      module that owns it, and record the count again. A finding that is
      correct-as-written gets an inline disable naming the reason, never a
      blanket rule-off.
- [ ] 4. `lint` gate in `verify.sh`, three outcomes: `PASS`, `SKIP` when the
      binary cannot be fetched, `FAIL` on any diagnostic. Prove it by
      introducing an unused binding and watching the suite go red.
- [ ] 5. `size` gate. Budget stated as a number with the reason for that
      number, and `forge` task 8 closed by pointing at it.
- [ ] 6. Private GitHub repo, pushed. Remote is private; the artifact is a
      263 KB HTML file with no licence decision made yet, and public is a
      one-way door.

## Owner

- [ ] 7. `dist/hdr.html` is committed, which decides `forge` task 9 by default
      rather than by judgement — the README says "double-click
      `dist/hdr.html`" and that instruction is false in a clone that does not
      carry it. Reversing costs one `.gitignore` line and a `git rm --cached`.
- [ ] 8. Repo visibility and licence. Private with no `LICENSE` file is the
      current state; publishing needs both decided together.
