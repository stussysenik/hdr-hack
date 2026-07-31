#!/usr/bin/env node
/**
 * THE LINT GATE — oxlint over the welded scope.
 *
 *   node lint.mjs          -> 0 clean, 1 diagnostics, 2 oxlint unreachable
 *
 * Zero installed dependencies, same as everything else here. oxlint is fetched
 * by `npx --yes` into npm's own cache and never appears in this repo; there is
 * no package.json and there will not be one. Offline, the fetch fails and this
 * exits 2, which verify.sh reports as SKIP rather than as a pass. A gate that
 * silently passes when it could not run is worse than no gate.
 *
 * WHY THE WELD AND NOT src/
 *
 * forge strips `export` and concatenates, so all 27 modules land in one scope.
 * Per-file, `floatToImageData` is defined in src/shell/raster.js and called
 * nowhere in that file — dead code by every file-scoped analysis, load-bearing
 * in fact. Linting src/ file-by-file produced 42 such false positives out of
 * 113 findings, which is the ratio at which a team turns the rule off.
 *
 * So the weld is the unit of analysis, because the weld is the program. The
 * cost is that oxlint reports dist/.weld.js:4310, which is a file no human
 * edits. mapDiagnostic below translates that back to src/shell/raster.js:79
 * using the offset table forge emits — the same transform, recorded once,
 * never reimplemented here.
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));

/**
 * Pinned, not floated. `@latest` means the gate's meaning changes under a
 * tree nobody touched, and a green run that goes red on a Tuesday because a
 * linter shipped a rule is a gate that gets ignored. Raising this is a commit.
 */
const OXLINT = 'oxlint@1.76.0';

/** The weld covers every src/*.js. These three are outside it. */
const TARGETS = ['dist/.weld.js', 'forge.mjs', 'serve.mjs', 'lint.mjs', 'test'];

// --------------------------------------------------------------- the weld ---

const forge = spawnSync('node', ['forge.mjs', '--quiet', '--emit-js'], {
  cwd: ROOT,
  encoding: 'utf8',
});
if (forge.status !== 0) {
  process.stderr.write(forge.stderr || 'lint: forge refused to build\n');
  process.exit(1);
}

/**
 * Weld line -> source line.
 *
 * forge writes each module as a three-line banner followed by the module's
 * trimmed text, so content for a module starts two lines after its `// path`
 * banner. `dropped` is the number of blank lines `.trim()` removed from the
 * head of that module, which forge counted at weld time.
 */
function buildIndex() {
  const weld = readFileSync(join(ROOT, 'dist/.weld.js'), 'utf8').split('\n');
  const dropped = new Map(JSON.parse(readFileSync(join(ROOT, 'dist/.weld.json'), 'utf8')));
  const spans = [];
  for (let i = 0; i < weld.length; i++) {
    const m = /^\/\/ (src\/.+\.js)$/.exec(weld[i]);
    if (m) spans.push({ file: m[1], start: i + 3, drop: dropped.get(m[1]) ?? 0 });
  }
  return spans;
}

const SPANS = buildIndex();

function mapDiagnostic(line) {
  const m = /^dist\/\.weld\.js:(\d+):(\d+)(.*)$/.exec(line);
  if (!m) return line;
  const weldLine = Number(m[1]);
  let span = SPANS[0];
  for (const s of SPANS) {
    if (s.start > weldLine) break;
    span = s;
  }
  const srcLine = weldLine - span.start + 1 + span.drop;
  return `${span.file}:${srcLine}:${m[2]}${m[3]}`;
}

// ------------------------------------------------------------------ oxlint ---

// `unix` is one diagnostic per line, `path:line:col: message`. The graphical
// `default` format wraps code frames around it, which mapDiagnostic cannot
// rewrite — the frame would still quote the weld.
const ox = spawnSync('npx', ['--yes', OXLINT, '--format', 'unix', ...TARGETS], {
  cwd: ROOT,
  encoding: 'utf8',
});

// npx exits non-zero both for lint findings and for "could not fetch". Only
// the first is a failure of this tree; the second is an unrunnable gate.
const out = `${ox.stdout || ''}${ox.stderr || ''}`;
if (ox.error || /npm (error|ERR!)|could not determine executable/i.test(out)) {
  process.stderr.write('lint: oxlint unreachable — offline, or npx refused.\n');
  process.exit(2);
}

process.stdout.write(
  out
    .split('\n')
    .map((l) => mapDiagnostic(l.trimStart()))
    .join('\n'),
);
process.exit(ox.status === 0 ? 0 : 1);
