/**
 * SRS — the spaced repetition scheduler. SM-2 with Anki's four-button front end.
 *
 * Why a deck needs one: the failure mode of every technical talk is that the
 * audience nods along and retains nothing by Thursday. Ebbinghaus put a curve
 * on that in 1885 and SM-2 (Wozniak, 1987) is the smallest algorithm that
 * bends it: show a card just before it would be forgotten, and each successful
 * recall pushes the next showing further out.
 *
 * The whole model is four numbers per card:
 *
 *   ease      difficulty multiplier, starts at 2.5, floors at 1.3
 *   interval  days until the next showing
 *   reps      consecutive successes; a lapse resets it
 *   due       epoch ms
 *
 * `now` is always a parameter, never read from the clock inside a function.
 * That is what makes the whole scheduler testable and replayable — a scheduler
 * that reads the wall clock can only be tested by waiting.
 */

export const MIN_EASE = 1.3;
export const DEFAULT_EASE = 2.5;
const DAY = 86400000;
const MINUTE = 60000;

/** Learning steps in minutes, then graduation. Anki's defaults. */
export const LEARN_STEPS = [1, 10];
export const GRADUATE_DAYS = 1;
export const EASY_GRADUATE_DAYS = 4;

// Card lifecycle: `new` -> `learning` -> `review`, with `relearn` on a lapse.
// Held as a comment rather than an exported array because nothing iterates the
// set — every site compares one state by name.

/** Grades, in the order they appear on the answer bar. */
export const GRADES = {
  again: { key: '1', label: 'Again', delta: -0.2 },
  hard: { key: '2', label: 'Hard', delta: -0.15 },
  good: { key: '3', label: 'Good', delta: 0 },
  easy: { key: '4', label: 'Easy', delta: +0.15 },
};

export function newCard(id, front, back, slide, now = 0) {
  return {
    id,
    front,
    back,
    slide,
    state: 'new',
    ease: DEFAULT_EASE,
    interval: 0,
    step: 0,
    reps: 0,
    lapses: 0,
    due: now,
    created: now,
    seen: 0,
    history: [],
  };
}

/**
 * Advance one card by one answer. Pure: returns a new card, mutates nothing.
 *
 * The three branches that matter:
 *
 *   again on a review card   -> a lapse. Interval collapses to a relearn step
 *                               and ease drops 0.20. Ease is *not* reset,
 *                               because a card you have known for a year and
 *                               forgot once is not a new card.
 *   hard                     -> interval * 1.2, ease down 0.15. The 1.2 is
 *                               Anki's, and it exists so "hard" still grows
 *                               the interval; a multiplier below 1 turns hard
 *                               into a slow lapse and stalls the deck.
 *   easy                     -> interval * ease * 1.3, ease up 0.15.
 */
export function grade(card, g, now) {
  const c = { ...card, history: [...card.history, { at: now, g }] };
  c.seen = card.seen + 1;

  const bump = (d) => {
    c.ease = Math.max(MIN_EASE, +(c.ease + d).toFixed(4));
  };

  if (c.state === 'new' || c.state === 'learning' || c.state === 'relearn') {
    if (g === 'again') {
      c.state = c.state === 'relearn' ? 'relearn' : 'learning';
      c.step = 0;
      c.due = now + LEARN_STEPS[0] * MINUTE;
      return c;
    }
    if (g === 'easy') {
      c.state = 'review';
      c.step = 0;
      c.reps += 1;
      c.interval = EASY_GRADUATE_DAYS;
      c.due = now + c.interval * DAY;
      bump(GRADES.easy.delta);
      return c;
    }
    // hard repeats the current step; good advances one.
    const nextStep = g === 'hard' ? c.step : c.step + 1;
    if (nextStep >= LEARN_STEPS.length) {
      c.state = 'review';
      c.step = 0;
      c.reps += 1;
      c.interval = GRADUATE_DAYS;
      c.due = now + c.interval * DAY;
      return c;
    }
    c.state = c.state === 'relearn' ? 'relearn' : 'learning';
    c.step = nextStep;
    c.due = now + LEARN_STEPS[nextStep] * MINUTE;
    return c;
  }

  // Review card.
  if (g === 'again') {
    c.lapses += 1;
    c.reps = 0;
    c.state = 'relearn';
    c.step = 0;
    bump(GRADES.again.delta);
    // Keep a memory of how well it was known: relearning a mature card
    // restarts near a fraction of its old interval rather than at zero.
    c.interval = Math.max(1, Math.round(c.interval * 0.3));
    c.due = now + LEARN_STEPS[0] * MINUTE;
    return c;
  }

  c.reps += 1;
  const prev = Math.max(1, c.interval);
  // Ordering, stated because it is the one place SM-2 implementations differ:
  // the ease adjustment lands BEFORE the multiply, so `easy` compounds its own
  // bonus into this interval rather than only the next one. Anki does the same.
  let next;
  if (g === 'hard') {
    bump(GRADES.hard.delta);
    next = prev * 1.2;
  } else if (g === 'easy') {
    bump(GRADES.easy.delta);
    next = prev * c.ease * 1.3;
  } else {
    next = prev * c.ease;
  }
  // Cap at ten years. Beyond that the interval is a rounding artefact, not a
  // schedule, and it makes the forecast chart unreadable.
  c.interval = Math.min(3650, Math.round(next));
  c.due = now + c.interval * DAY;
  return c;
}

/** Human-readable next interval for each button, without committing to one. */
export function preview(card, now) {
  const out = {};
  for (const g of Object.keys(GRADES)) {
    const after = grade(card, g, now);
    out[g] = after.due - now;
  }
  return out;
}

export function formatInterval(ms) {
  if (ms < MINUTE) return '<1m';
  if (ms < 3600000) return `${Math.round(ms / MINUTE)}m`;
  if (ms < DAY) return `${Math.round(ms / 3600000)}h`;
  const d = ms / DAY;
  if (d < 30) return `${Math.round(d)}d`;
  if (d < 365) return `${(d / 30.44).toFixed(1)}mo`;
  return `${(d / 365).toFixed(1)}y`;
}

/**
 * The queue for a session.
 *
 * Ordering rule: learning cards that are actually due come first (they are
 * mid-acquisition and delaying them wastes the step), then reviews oldest-due
 * first, then new cards up to a daily cap. Without the cap a fresh deck floods
 * the first session and every card lapses a week later.
 */
export function dueQueue(cards, now, newLimit = 20) {
  const learning = [];
  const review = [];
  const fresh = [];
  for (const c of cards) {
    if (c.state === 'new') fresh.push(c);
    else if (c.due <= now) (c.state === 'review' ? review : learning).push(c);
  }
  learning.sort((a, b) => a.due - b.due);
  review.sort((a, b) => a.due - b.due);
  return [...learning, ...review, ...fresh.slice(0, newLimit)];
}

export function counts(cards, now) {
  let n = 0, l = 0, r = 0;
  for (const c of cards) {
    if (c.state === 'new') n++;
    else if (c.due <= now) {
      if (c.state === 'review') r++;
      else l++;
    }
  }
  return { new: n, learning: l, review: r, due: l + r, total: cards.length };
}

/**
 * Retention: the share of review answers that were not `again`.
 * The single number that says whether the intervals are too aggressive.
 * Healthy SM-2 lands 0.85-0.90; above 0.95 means you are over-reviewing.
 */
export function retention(cards) {
  let ok = 0;
  let total = 0;
  for (const c of cards) {
    for (const h of c.history) {
      total++;
      if (h.g !== 'again') ok++;
    }
  }
  return total ? ok / total : null;
}

/** Cards coming due per day for the next `days` days. Drives the forecast bar. */
export function forecast(cards, now, days = 21) {
  const out = Array.from({ length: days }, () => 0);
  for (const c of cards) {
    if (c.state === 'new') continue;
    const d = Math.floor((c.due - now) / DAY);
    if (d < 0) out[0]++;
    else if (d < days) out[d]++;
  }
  return out;
}

/** Serialise for localStorage. Version-tagged so a future format can migrate. */
export function packDeck(cards) {
  return JSON.stringify({ v: 1, cards });
}

export function unpackDeck(text) {
  try {
    const o = JSON.parse(text);
    if (!o || !Array.isArray(o.cards)) return null;
    return o.cards;
  } catch {
    return null;
  }
}

/**
 * Anki-importable export. Anki's plain-text importer takes tab-separated
 * front/back/tags with no header, so this is a real interoperability path and
 * not a private format: paste into Anki, File > Import, done.
 */
export function toAnkiTsv(cards) {
  const esc = (s) => String(s).replace(/[\t\r\n]+/g, ' ').trim();
  return cards.map((c) => `${esc(c.front)}\t${esc(c.back)}\thdr-hack ${esc(c.slide)}`).join('\n');
}
