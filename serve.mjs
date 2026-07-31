#!/usr/bin/env node
/**
 * A file server, for the one case `file://` cannot cover.
 *
 *   node serve.mjs [port]
 *
 * The artifact is designed to run by double-click. This exists because two
 * things behave differently on a `file://` origin and both matter here:
 * Firefox partitions localStorage per file, and some engines refuse
 * `createImageBitmap` on local blobs. Neither is the applet's bug, and neither
 * is worth compromising the artifact to work around.
 *
 * Twenty lines, node builtins, no dependency — same rule as forge.mjs.
 */

import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2]) || 8137;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const rel = url.pathname === '/' ? 'dist/hdr.html' : normalize(url.pathname).replace(/^(\.\.[/\\])+/, '').slice(1);
  const path = join(ROOT, rel);

  // Refuse anything outside the repo. One line, and it is the only security
  // property a local dev server owes anyone.
  if (!path.startsWith(ROOT)) {
    res.writeHead(403).end('outside root');
    return;
  }
  try {
    statSync(path);
    res.writeHead(200, {
      'content-type': TYPES[extname(path)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(readFileSync(path));
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(PORT, () => {
  console.log(`\n  hdr-hack  http://localhost:${PORT}\n`);
});
