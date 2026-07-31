#!/usr/bin/env node
/**
 * THE FORGE — welds src/ into one file.
 *
 *   node forge.mjs            -> dist/hdr.html
 *   node forge.mjs --quiet    -> same, no size table
 *   node forge.mjs --emit-js  -> also dist/.weld.js, the welded scope alone
 *
 * `--emit-js` exists for the linter. Per-file linting of src/ is structurally
 * wrong here: modules share one scope after welding, so a function defined in
 * raster.js and called from slides/gain.js reads as dead code in both. The
 * weld is the program, so the weld is the unit of analysis. See lint.mjs.
 *
 * Zero dependencies. `node:fs` and `node:path`, nothing else, ever. The whole
 * point of the artifact is that it needs nothing; a build step that needs 400
 * packages to produce it would be arguing against its own output.
 *
 * What it does, in order:
 *
 *   1. Reads the modules named in MANIFEST, in that order.
 *   2. Strips `import` lines and the `export ` keyword, so every module lands
 *      in one shared function scope. This is a real transform with a real
 *      constraint: two modules may not declare the same top-level name.
 *   3. Refuses to build if they do (step 2's constraint, enforced not hoped).
 *   4. Inlines the CSS and the welded JS into the HTML shell.
 *   5. Refuses to build if the result references anything off-machine.
 *
 * Why not a bundler: a real bundler resolves an import graph, and resolving an
 * import graph correctly is a few thousand lines. An explicit ordered list is
 * fewer moving parts than a dependency resolver, and it fails loudly — a
 * missing entry is a ReferenceError at boot, not a subtly wrong tree-shake.
 * The cost is that MANIFEST must be topologically ordered by hand. That cost
 * is one line per module, paid once.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/** Topological order. Kernel first — nothing in it depends on the DOM. */
const MANIFEST = [
  'src/kernel/color.js',
  'src/kernel/tone.js',
  'src/kernel/gainmap.js',
  'src/kernel/metric.js',
  'src/kernel/scene.js',
  'src/kernel/srs.js',
  'src/shell/ink.js',
  'src/shell/display.js',
  'src/shell/dom.js',
  'src/shell/controls.js',
  'src/shell/plot.js',
  'src/shell/raster.js',
  'src/shell/store.js',
  'src/shell/anki.js',
  'src/slides/boot.js',
  'src/slides/ratio.js',
  'src/slides/headroom.js',
  'src/slides/volume.js',
  'src/slides/map.js',
  'src/slides/curve.js',
  'src/slides/tone.js',
  'src/slides/gain.js',
  'src/slides/band.js',
  'src/slides/optimize.js',
  'src/slides/cost.js',
  'src/slides/applet.js',
  'src/shell/deck.js',
  'src/shell/main.js',
];

const IMPORT_LINE = /^import\s+[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*$/gm;
const EXPORT_KEYWORD = /^export\s+(?=(?:default\s+)?(?:function|const|let|var|class|async))/gm;
const TOP_LEVEL_DECL = /^(?:export\s+)?(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm;

function weld() {
  const seen = new Map();
  const parts = [];
  const sizes = [];
  const map = [];

  for (const file of MANIFEST) {
    let src;
    try {
      src = read(file);
    } catch {
      fail(`manifest names a file that does not exist: ${file}`);
    }

    // Constraint check before the transform, on the original text, so the
    // reported line numbers mean something to a human reading the source.
    for (const m of src.matchAll(TOP_LEVEL_DECL)) {
      const name = m[1];
      const line = src.slice(0, m.index).split('\n').length;
      if (seen.has(name)) {
        const [otherFile, otherLine] = seen.get(name);
        fail(
          `name collision: '${name}' is declared in both\n` +
            `    ${otherFile}:${otherLine}\n` +
            `    ${file}:${line}\n` +
            `  All modules share one scope after welding. Rename one.`,
        );
      }
      seen.set(name, [file, line]);
    }

    // Import-stripping preserves line count — `$` in a /m regex does not eat
    // the newline — but `.trim()` drops leading blank lines, so the shift is
    // recorded rather than recomputed. lint.mjs maps weld lines back through
    // this map; a second implementation of the transform would be a second
    // source of truth for it.
    const welded = src.replace(IMPORT_LINE, '').replace(EXPORT_KEYWORD, '');
    const trimmed = welded.trimStart();
    const dropped = welded.slice(0, welded.length - trimmed.length).split('\n').length - 1;
    sizes.push([file, Buffer.byteLength(src), seen.size]);
    parts.push(`\n// ${'='.repeat(72)}\n// ${file}\n// ${'='.repeat(72)}\n${welded.trim()}\n`);
    map.push([file, dropped]);
  }

  return { js: parts.join('\n'), sizes, names: seen.size, map };
}

function fail(msg) {
  console.error(`\nforge: ${msg}\n`);
  process.exit(1);
}

/**
 * The gate that makes "runs anywhere" true rather than aspirational.
 * If the artifact reaches for a network, it is not one file.
 */
function assertSelfContained(html) {
  const offenders = [
    [/https?:\/\/(?!www\.w3\.org\/2000\/svg)/g, 'absolute URL'],
    [/\bsrc\s*=\s*["'](?!data:)/g, 'external src attribute'],
    [/<link\b/gi, 'link element'],
    [/@import\b/g, 'CSS @import'],
    [/\bfetch\s*\(/g, 'fetch call'],
    [/XMLHttpRequest/g, 'XMLHttpRequest'],
    [/\bimport\s*\(/g, 'dynamic import'],
  ];
  const found = [];
  for (const [re, label] of offenders) {
    const hits = html.match(re);
    if (hits) found.push(`${label} x${hits.length}: ${hits.slice(0, 3).join(', ')}`);
  }
  if (found.length) {
    fail(`artifact is not self-contained —\n    ${found.join('\n    ')}`);
  }
}

const { js, sizes, names, map } = weld();
const css = read('src/shell/shell.css');
const shell = read('src/shell/shell.html');

let html = shell
  .replace('/*STYLE*/', () => css)
  .replace('/*SCRIPT*/', () => js)
  .replace('MODCOUNT', String(MANIFEST.length))
  .replace('NAMECOUNT', String(names));

assertSelfContained(html);

/**
 * The self-measurement problem: the file's own byte count is part of the file,
 * so writing it changes it. Solved by reserving a fixed-width token — nine
 * characters, replaced by a nine-digit zero-padded number. The length is
 * identical before and after, so the figure the applet reports about itself is
 * exact rather than off by the width of its own answer.
 */
const bytes = Buffer.byteLength(html);
const stamp = String(bytes).padStart(9, '0');
if (stamp.length !== 9) fail(`artifact is ${bytes} B — past the 9-digit self-measurement token`);
html = html.replace('BYTES0000', stamp);
if (Buffer.byteLength(html) !== bytes) fail('self-measurement patch changed the file size');

mkdirSync(join(ROOT, 'dist'), { recursive: true });
writeFileSync(join(ROOT, 'dist/hdr.html'), html);
if (process.argv.includes('--emit-js')) {
  writeFileSync(join(ROOT, 'dist/.weld.js'), js);
  writeFileSync(join(ROOT, 'dist/.weld.json'), JSON.stringify(map));
}
if (!process.argv.includes('--quiet')) {
  const w = Math.max(...sizes.map(([f]) => f.length));
  console.log('');
  for (const [file, n] of sizes) {
    console.log(`  ${file.padEnd(w)}  ${String(n).padStart(7)} B`);
  }
  console.log(`  ${'src/shell/shell.css'.padEnd(w)}  ${String(Buffer.byteLength(css)).padStart(7)} B`);
  console.log(`  ${''.padEnd(w, '-')}  ${'-'.repeat(9)}`);
  console.log(`  ${'dist/hdr.html'.padEnd(w)}  ${String(bytes).padStart(7)} B`);
  console.log(
    `\n  ${MANIFEST.length} modules · ${names} top-level names · 0 dependencies · ` +
      `${(bytes / 1024).toFixed(1)} KB\n`,
  );
}
