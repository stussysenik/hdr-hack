/**
 * DOM — the smallest useful element builder, plus the formatters every
 * readout in the applet shares.
 *
 * No framework. The reason is not purity: it is that this whole surface is a
 * few hundred nodes that change on a slider, and the fastest correct way to
 * express that is to build the nodes once and mutate `textContent`. A diffing
 * layer would be more code than the thing it manages.
 *
 * `h` follows the hyperscript convention that predates every framework:
 *
 *     h('div.frame', { title: 'x' }, [ h('span', 'text') ])
 *
 * Tag string carries `.class` and `#id` shorthands because a class list is
 * the single most common attribute and deserves the shortest spelling.
 */

/** Build an element. `spec` is `tag`, `tag.cls`, `tag.a.b`, or `tag#id.cls`. */
function h(spec, props, kids) {
  const idm = spec.match(/#([\w-]+)/);
  const classes = spec.match(/\.([\w-]+)/g) || [];
  const tag = spec.replace(/[.#][\w-]+/g, '') || 'div';
  const el = document.createElement(tag);
  if (idm) el.id = idm[1];
  if (classes.length) el.className = classes.map((c) => c.slice(1)).join(' ');

  // Second argument may be props or children — the ergonomic shortcut.
  if (props != null && (typeof props === 'string' || Array.isArray(props) || props instanceof Node)) {
    kids = props;
    props = null;
  }

  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k in el && k !== 'list' && typeof v !== 'boolean') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }

  if (kids != null) {
    for (const kid of Array.isArray(kids) ? kids : [kids]) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
  }
  return el;
}

const qs = (sel, root = document) => root.querySelector(sel);

function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/**
 * Inline icon. Every call site pairs it with a text label — an icon alone is a
 * puzzle the reader has to learn, and the 24px row has space for both.
 * Paths are 16x16, 1.25 stroke, round caps, to match the ones in the shell.
 */
const ICONS = {
  play: 'M5.5 3.5l7 4.5-7 4.5z',
  reset: 'M13 8a5 5 0 1 1-1.6-3.7M13.5 2.5v3h-3',
  plus: 'M8 3.5v9M3.5 8h9',
  minus: 'M3.5 8h9',
  down: 'M8 3v9M4.5 8.5L8 12l3.5-3.5',
  up: 'M8 13V4M4.5 7.5L8 4l3.5 3.5',
  check: 'M3.5 8.5l3 3 6-6.5',
  cross: 'M4 4l8 8M12 4l-8 8',
  eye: 'M1.5 8S4 4 8 4s6.5 4 6.5 4-2.5 4-6.5 4-6.5-4-6.5-4z M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  file: 'M4 2.5h5l3 3v8H4z M9 2.5v3h3',
  chip: 'M5 5h6v6H5z M6.5 2.5v2M9.5 2.5v2M6.5 11.5v2M9.5 11.5v2M2.5 6.5h2M2.5 9.5h2M11.5 6.5h2M11.5 9.5h2',
};

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('class', 'ico');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONS[name] || ICONS.chip);
  svg.append(p);
  return svg;
}

// ---------------------------------------------------------------------------
// Formatters. Centralised because a number formatted two ways in two places
// reads as two different measurements.
// ---------------------------------------------------------------------------

/** Significant-figure formatting: 0.0042, 1.37, 148, 12.4k. */
function fmtNum(v, sig = 3) {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 100000) return (v / 1000).toFixed(0) + 'k';
  if (a >= 1000) return (v / 1000).toFixed(1) + 'k';
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(Math.max(0, sig - 2));
  if (a >= 1) return v.toFixed(Math.max(0, sig - 1));
  if (a >= 0.001) return v.toFixed(sig);
  return v.toExponential(1);
}

/** Bytes in the unit a developer reads a budget in. Binary, labelled binary. */
function fmtBytes(n) {
  if (n == null || !isFinite(n)) return '—';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}

const fmtPct = (v, d = 0) => (v == null || !isFinite(v) ? '—' : `${(v * 100).toFixed(d)}%`);

/** Stops, always signed, because the sign is the whole information. */
const fmtStops = (v) => (v == null || !isFinite(v) ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}`);

/** Nits, rounded to a precision the eye could conceivably distinguish. */
const fmtNits = (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}k` : v >= 10 ? v.toFixed(0) : v.toFixed(2));

/** Copy text without the Clipboard API's permission prompt on file:// origins. */
function copyText(text) {
  const ta = h('textarea', { value: text, style: { position: 'fixed', top: '-1000px', opacity: '0' } });
  document.body.append(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

// ---------------------------------------------------------------------------
// Modal. One at a time, keyboard-first, focus returned on close.
//
// Not <dialog>: its default UA styling and backdrop are fine, but `showModal`
// traps focus in a way that fights the deck's global key handler, and the
// element cannot be positioned above a `backdrop-filter` scrim without
// fighting the UA stylesheet. A scrim plus a role is 20 lines and behaves.
// ---------------------------------------------------------------------------

let MODAL_RETURN = null;
let MODAL_ONCLOSE = null;

function openModal({ title, body, foot, wide = false, onClose = null }) {
  const veil = qs('#veil');
  const modal = qs('#modal');
  MODAL_RETURN = document.activeElement;
  MODAL_ONCLOSE = onClose;

  clear(modal);
  modal.style.width = wide ? 'min(1020px, calc(100vw - 32px))' : '';
  modal.append(
    h('div.m-head', [
      h('h2', title),
      h('div.grp', [
        h('button.cmd', { type: 'button', onclick: closeModal, title: 'Close — Esc' }, [
          icon('cross'), h('span', 'Close'),
        ]),
      ]),
    ]),
    h('div.m-body', body),
    foot ? h('div.m-foot', foot) : null,
  );

  veil.hidden = false;
  modal.hidden = false;
  // The veil is a single persistent node reused by every modal. Assignment
  // replaces the handler; addEventListener would stack one per open, and the
  // Nth close would fire N times.
  // oxlint-disable-next-line unicorn/prefer-add-event-listener
  veil.onclick = closeModal;

  // Focus the first thing a keyboard user would want, not the close button.
  const first = modal.querySelector('[data-autofocus], textarea, input, .grade, .btn');
  (first || modal).focus?.();
  return modal;
}

function closeModal() {
  const veil = qs('#veil');
  const modal = qs('#modal');
  if (modal.hidden) return;
  veil.hidden = true;
  modal.hidden = true;
  clear(modal);
  const cb = MODAL_ONCLOSE;
  MODAL_ONCLOSE = null;
  MODAL_RETURN?.focus?.();
  MODAL_RETURN = null;
  cb?.();
}

const modalOpen = () => !qs('#modal').hidden;

/** Trigger a download of an in-memory string. No server, no network. */
/**
 * The other direction. `FileReader` rather than `File.text()` because the
 * latter is a promise on a `file://` origin in one engine and undefined in
 * another; the reader is older and works in both.
 *
 * The input is never attached to the document — it does not need to be for
 * `click()` to open the picker, and an unattached node cannot be styled into
 * the layout by accident.
 */
function loadText(accept, onText) {
  const input = h('input', { type: 'file', accept });
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.addEventListener('load', () => onText(String(reader.result)));
    reader.readAsText(file);
  });
  input.click();
}

function saveText(filename, text, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
