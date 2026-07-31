# Proposal: deck

## Why

Twelve concepts need one surface, and the surface must not compete with them.
The deck owns navigation, the rail, the inspector, the status bar and the key
map; a slide owns its `work` element and nothing else. That boundary is what
makes a concept cheap to add — a slide is a plain object, and the twelfth cost
the same as the second.

The surface is judged against Linear, Figma and Resolve, not against other
demos. That means density is the signal: 11/12/14px chrome, 24px controls, 1px
hairlines, monochrome with one accent reserved for state.

## What Changes

- `src/shell/shell.html` + `shell.css` — the grid (bar / rail / stage /
  inspector / status), the token set, and every control's styling.
- `src/shell/dom.js` — a hyperscript builder, the formatter set, and the modal.
  No framework: the surface is a few hundred nodes that change on a slider, and
  the fastest correct expression of that is to build once and mutate
  `textContent`. A diffing layer would be larger than what it manages.
- `src/shell/controls.js` — five control kinds, registry closed on purpose.
  Every one shows the value it holds.
- `src/shell/plot.js` — a canvas chart primitive handling the three things a
  hand-rolled chart gets wrong: device pixel ratio, half-pixel hairline
  alignment, and resize in a flex container.
- `src/shell/raster.js` — the float→canvas pipeline and a `Raster` that renders
  coarse during a drag and refines at rest.
- `src/shell/deck.js` — the slide contract, navigation, rail, status, keys.
- `src/shell/main.js` — boot, and `window.HDR`, the deliberate hack surface.

## The slide contract

```js
{ id, title, claim, params: [...], cards: [...],
  mount(work, api) -> { render(params, fast), destroy() } }
```

`mount` builds DOM once. `render` runs on every parameter change and on resize.
Nothing rebuilds the tree per frame — a slider at 120Hz cannot afford it, and a
re-created canvas loses its context.

## Falsifier

"A slide never touches anything outside its own element" is falsified by any
slide reaching into `#bar`, `#rail` or another slide's state. Currently held by
convention, not by a gate — see task 8.

## Non-goals

- No framework, no build-time templating, no CSS preprocessor.
- No router beyond `location.hash`.
- No responsive design below 860px beyond hiding the inspector. This is a tool
  surface, not a marketing page.
- No theming. One theme, dark, tuned once.
- **No persisted slide parameters.** State is rebuilt on every visit. A slide
  is an argument, and re-entering one should restate it from the start rather
  than resume someone's half-finished experiment. This is a decision, not an
  oversight: `deck` task 10.
