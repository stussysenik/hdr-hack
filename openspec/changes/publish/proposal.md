# Proposal: publish

## Why

`dist/hdr.html` is one self-contained file that reaches nothing off-machine —
`forge.mjs` fails the build if it ever does. That property has been enforced
since `forge` and never used: the artifact has only ever been opened from
disk by the owner.

A file with no dependencies, no server requirement and no network reference is
the easiest thing there is to host, and the claim gets stronger when a stranger
can load it from a URL and read the source in the same tab. The repo is
private with an empty description; nothing points at the thing it builds.

## What Changes

- `vercel.json` — static deploy of `dist/`, rewrite `/` → `/hdr.html`. No
  build command: the artifact is committed, so Vercel uploads rather than
  builds, and the deploy inherits the zero-dependency property instead of
  re-earning it in someone else's container.
- One production deploy under the owner's Vercel account.
- The GitHub repo gains that URL as its **homepage** and a one-line
  **description**.

## Falsifier

"The deployed page is the artifact" is falsified by a byte difference:

```sh
curl -s <url> | shasum -a 256   # must equal shasum -a 256 dist/hdr.html
```

Second falsifier: the deployed page must make zero network requests after
load. If it can be broken by turning off the network, it was never the file
`forge.mjs` gated.

## Non-goals

- **No CI, no git integration.** A push-to-deploy hook makes every commit
  public the moment it lands, and the visual gate is the owner's. `vercel
  --prod` when the owner asks is the same outcome without the trigger.
- **No custom domain, no analytics, no `package.json`.** Each is a
  dependency the repo forbids or a decision that is the owner's to make.
- **No repo visibility change.** `harden` recorded the remote as private on
  purpose. Publishing the artifact is not publishing the source; if the owner
  wants the source public that is a one-way door and theirs to open.
