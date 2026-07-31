# Tasks: publish

Gate: the deployed URL's SHA-256 equals `dist/hdr.html`'s.

- [x] 1. `vercel.json` — static `dist/`, rewrite `/` → `/hdr.html`, every build
      hook explicitly `null`. **No CSP header**, though one was written and
      removed: `connect-src 'none'` would be a second enforcement of the claim
      `forge.mjs` already gates at build, and the two would disagree the first
      time the export path used a `blob:` URL.
- [x] 2. Production deploy: **<https://hdr-hack-kappa.vercel.app>**
      (aliases `hdr-hack-senik`, `hdr-hack-mxzou-senik`).
- [x] 3. Byte-identical, both `59a2cf17251174744f0b3e459ccdd00677243b02c1c0a800b7d8d6c7d3265da7`,
      **270546 B**, HTTP 200. Loaded in a real browser: **2 network requests,
      of which the page made 1.** The other is the browser's own
      `/favicon.ico` probe, which 404s and logs one console error. It is not
      fixable from here — `<link rel="icon">` is one of the six strings
      `forge.mjs` fails the build on, and creating the tag from script would
      be dodging the gate rather than passing it. The claim survives exactly:
      the page requests nothing.
- [x] 4. GitHub description and homepage set. The link is also in `README.md`,
      which is the file that owns how the project introduces itself.

## Owner

- [ ] Load the URL on an HDR panel and confirm the deployed build behaves as
      the local file does. The visual gate is never self-certified.
- [ ] Decide whether the repo stays private now that the artifact is public.
      It is still private; `harden` made that call deliberately and this
      change did not reopen it.
