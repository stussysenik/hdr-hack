/**
 * KERNEL GATE — `node --test test/`.
 *
 * These tests exist to make the deck's claims falsifiable. Every slide asserts
 * something about colour or scheduling; if a claim is not pinned by a test
 * here, the slide is quoting a vibe.
 *
 * What is NOT proven here, stated plainly so a green run does not imply more
 * than it tested:
 *   - nothing about how anything looks (owner's visual review)
 *   - nothing about encoder output bytes (browser-only, measured live)
 *   - butteraugliLite is not validated against real Butteraugli
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  mul3, inv3, srgbToLinear, linearToSrgb, rgbToXyzMatrix, PRIMARIES,
  linearToXyz, xyzToLinear, xyzToOklab, oklabToXyz, oklabToOklch, oklchToOklab,
  linearToOklch, oklchToLinear, inGamut, gamutMap, maxChroma,
  pqEncode, pqDecode, hlgEncode, hlgDecode, headroomStops, hex,
} from '../src/kernel/color.js';

import {
  toneClip, toneReinhard, toneAces, toneHable, toneNeutral,
  TONE_OPERATORS, toneApply, exposure, luminance,
} from '../src/kernel/tone.js';

import { gainEncode, gainDecode, gainWeight, gainCost } from '../src/kernel/gainmap.js';
import { psnr, ssim, knee, efficiency, butteraugliLite } from '../src/kernel/metric.js';
import { renderScene, sceneStats, SCENES, rng } from '../src/kernel/scene.js';
import {
  newCard, grade, dueQueue, counts, retention, forecast,
  packDeck, unpackDeck, toAnkiTsv, formatInterval, preview, MIN_EASE,
} from '../src/kernel/srs.js';

const close = (a, b, eps = 1e-6, msg = '') =>
  assert.ok(Math.abs(a - b) < eps, `${msg} expected ${b}, got ${a} (eps ${eps})`);
const closeV = (a, b, eps = 1e-6, msg = '') =>
  a.forEach((v, i) => close(v, b[i], eps, `${msg}[${i}]`));

// ---------------------------------------------------------------------------
// Linear algebra
// ---------------------------------------------------------------------------

test('inv3 inverts', () => {
  const m = [[2, 0, 1], [1, 3, 2], [1, 1, 4]];
  const i = inv3(m);
  const id = [0, 1, 2].map((r) => mul3(m, mul3(i, [r === 0 ? 1 : 0, r === 1 ? 1 : 0, r === 2 ? 1 : 0])));
  closeV(id[0], [1, 0, 0], 1e-9, 'col0');
  closeV(id[1], [0, 1, 0], 1e-9, 'col1');
  closeV(id[2], [0, 0, 1], 1e-9, 'col2');
});

test('inv3 refuses a singular matrix', () => {
  assert.throws(() => inv3([[1, 2, 3], [2, 4, 6], [1, 1, 1]]), /singular/);
});

// ---------------------------------------------------------------------------
// Transfer + matrices
// ---------------------------------------------------------------------------

test('srgb transfer round-trips across the whole range', () => {
  for (let i = 0; i <= 100; i++) {
    const v = i / 100;
    close(linearToSrgb(srgbToLinear(v)), v, 1e-9, `v=${v}`);
  }
});

test('srgb transfer hits its published anchors', () => {
  close(srgbToLinear(0), 0, 1e-12);
  close(srgbToLinear(1), 1, 1e-12);
  close(srgbToLinear(0.5), 0.21404114, 1e-7, 'mid grey');
  // The piecewise toe: below the breakpoint it is a straight 1/12.92 divide.
  close(srgbToLinear(0.04), 0.04 / 12.92, 1e-12);
});

test('derived sRGB matrix matches the published constants', () => {
  // Tolerance is 1e-3, not 1e-9, and the gap is real rather than sloppy: the
  // published IEC 61966-2-1 matrix was computed from a D65 white rounded to
  // four decimals, so deriving from the exact primaries lands ~2e-4 away on
  // the blue-Z term. Matching the rounding would mean hardcoding the matrix
  // and losing the ability to derive P3 and Rec.2020 from the same eight lines.
  const m = rgbToXyzMatrix(PRIMARIES.srgb);
  closeV(m[0], [0.4124564, 0.3575761, 0.1804375], 1e-3, 'row0');
  closeV(m[1], [0.2126729, 0.7151522, 0.072175], 1e-3, 'row1');
  closeV(m[2], [0.0193339, 0.119192, 0.9503041], 1e-3, 'row2');
});

test('every space maps white to D65 at Y=1', () => {
  for (const space of Object.keys(PRIMARIES)) {
    const xyz = linearToXyz([1, 1, 1], space);
    close(xyz[1], 1, 1e-9, `${space} luminance`);
    const x = xyz[0] / (xyz[0] + xyz[1] + xyz[2]);
    const y = xyz[1] / (xyz[0] + xyz[1] + xyz[2]);
    close(x, 0.3127, 1e-4, `${space} white x`);
    close(y, 0.329, 1e-4, `${space} white y`);
  }
});

test('XYZ round-trips through every space', () => {
  for (const space of Object.keys(PRIMARIES)) {
    const rgb = [0.2, 0.7, 0.45];
    closeV(xyzToLinear(linearToXyz(rgb, space), space), rgb, 1e-9, space);
  }
});

// ---------------------------------------------------------------------------
// OKLab
// ---------------------------------------------------------------------------

test('OKLab round-trips', () => {
  const rgb = [0.31, 0.06, 0.82];
  closeV(oklabToXyz(xyzToOklab(linearToXyz(rgb))), linearToXyz(rgb), 1e-9);
});

test('OKLab white is L=1 with no chroma', () => {
  const lab = xyzToOklab(linearToXyz([1, 1, 1]));
  close(lab[0], 1, 1e-4, 'L');
  close(lab[1], 0, 1e-4, 'a');
  close(lab[2], 0, 1e-4, 'b');
});

test('OKLCh polar conversion round-trips including hue wrap', () => {
  for (const lab of [[0.5, 0.1, -0.1], [0.5, -0.1, -0.1], [0.2, 0.0, 0.05]]) {
    closeV(oklchToOklab(oklabToOklch(lab)), lab, 1e-9, JSON.stringify(lab));
  }
  const [, , h] = oklabToOklch([0.5, -0.1, -0.1]);
  assert.ok(h > 180 && h < 270, `third quadrant hue should be 180..270, got ${h}`);
});

test('OKLab lightness is monotonic in luminance', () => {
  let prev = -1;
  for (let i = 0; i <= 40; i++) {
    const L = xyzToOklab(linearToXyz([i / 40, i / 40, i / 40]))[0];
    assert.ok(L > prev, `L must increase at step ${i}`);
    prev = L;
  }
});

// ---------------------------------------------------------------------------
// Gamut
// ---------------------------------------------------------------------------

test('P3 red is out of sRGB gamut and in P3 gamut', () => {
  const p3red = linearToOklch([1, 0, 0], 'p3');
  assert.ok(!inGamut(oklchToLinear(p3red, 'srgb')), 'P3 red must not fit sRGB');
  assert.ok(inGamut(oklchToLinear(p3red, 'p3')), 'P3 red must fit P3');
});

test('gamut mapping returns an in-gamut colour and only lowers chroma', () => {
  const src = linearToOklch([1, 0, 0], 'rec2020');
  const r = gamutMap(src, 'srgb');
  assert.ok(r.clipped, 'rec2020 red must clip into sRGB');
  assert.ok(inGamut(r.rgb, 1e-3), `result must be in gamut: ${JSON.stringify(r.rgb)}`);
  assert.ok(r.chroma <= src[1] + 1e-9, 'chroma must not increase');
});

test('gamut mapping is a no-op on an in-gamut colour', () => {
  const src = linearToOklch([0.4, 0.2, 0.1], 'srgb');
  const r = gamutMap(src, 'srgb');
  assert.equal(r.clipped, false);
  assert.equal(r.steps, 0);
  closeV(r.rgb, [0.4, 0.2, 0.1], 1e-9);
});

test('gamut mapping holds hue far better than per-channel clipping', () => {
  // The claim slide `map` makes, as a number, on all three Rec.2020 primaries.
  // The residual shift on the mapped path is the JND early-exit: the last step
  // accepts a clipped candidate once it is imperceptibly close, and that
  // acceptance costs a degree or two of hue. Naive clipping costs 5x-9x more.
  const hueOf = (rgb) => linearToOklch(rgb, 'srgb')[2];
  const dh = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  for (const [name, rgb] of [['red', [1, 0, 0]], ['green', [0, 1, 0]], ['blue', [0, 0, 1]]]) {
    const src = linearToOklch(rgb, 'rec2020');
    const mapped = gamutMap(src, 'srgb');
    const clipped = oklchToLinear(src, 'srgb').map((c) => Math.min(1, Math.max(0, c)));
    const mappedShift = dh(hueOf(mapped.rgb), src[2]);
    const clippedShift = dh(hueOf(clipped), src[2]);
    assert.ok(mappedShift < 3, `${name}: mapped hue shift ${mappedShift.toFixed(2)}deg should be <3`);
    assert.ok(
      clippedShift > mappedShift * 3,
      `${name}: clipping should shift hue far more — clip ${clippedShift.toFixed(2)} vs map ${mappedShift.toFixed(2)}`,
    );
  }
});

test('maxChroma is ordered srgb <= p3 <= rec2020', () => {
  // sRGB is contained strictly. P3 vs Rec.2020 gets a 2e-3 tolerance for a
  // real reason: containment holds for the 2D chromaticity triangles, but
  // these are slices of the 3D volume at fixed OKLab lightness, and near the
  // red primary at L=0.6 the P3 slice pokes 0.0015 outside the Rec.2020 one.
  // Asserting strict order there would be asserting something false.
  for (let h = 0; h < 360; h += 15) {
    for (const L of [0.3, 0.5, 0.6, 0.8]) {
      const s = maxChroma(L, h, 'srgb');
      const p = maxChroma(L, h, 'p3');
      const r = maxChroma(L, h, 'rec2020');
      assert.ok(s <= p + 1e-6, `L=${L} h=${h}: srgb ${s} > p3 ${p}`);
      assert.ok(p <= r + 2e-3, `L=${L} h=${h}: p3 ${p} exceeds rec2020 ${r} by too much`);
    }
  }
});

test('hex formatting clamps and pads', () => {
  assert.equal(hex([0, 0, 0]), '#000000');
  assert.equal(hex([1, 1, 1]), '#ffffff');
  assert.equal(hex([4, 4, 4]), '#ffffff', 'HDR values clamp for hex');
});

// ---------------------------------------------------------------------------
// PQ / HLG
// ---------------------------------------------------------------------------

test('PQ round-trips and hits its reference points', () => {
  for (const nits of [0.005, 1, 100, 203, 1000, 4000, 10000]) {
    close(pqDecode(pqEncode(nits)), nits, Math.max(1e-6, nits * 1e-6), `${nits} nits`);
  }
  close(pqEncode(10000), 1, 1e-9, 'peak is unity');
  // PQ(0) is 7.3e-7, not exactly 0 — that falls out of the standard's own
  // constants, since (c1/1)^m2 with c1=0.8359 and m2=78.84 is a very small
  // positive number rather than zero. Below the 12-bit code floor (2.4e-4),
  // so it quantises to code 0 and no signal ever carries it.
  assert.ok(pqEncode(0) < 1e-6, `PQ(0) should be under the code floor, got ${pqEncode(0)}`);
  // 100 nits — the SDR reference — sits just past half the code range.
  const at100 = pqEncode(100);
  assert.ok(at100 > 0.5 && at100 < 0.6, `PQ(100 nits) should be ~0.51-0.58, got ${at100}`);
});

test('PQ is monotonic', () => {
  let prev = -1;
  for (let n = 0; n <= 10000; n += 37) {
    const v = pqEncode(n);
    assert.ok(v > prev, `not monotonic at ${n}`);
    prev = v;
  }
});

test('HLG round-trips across both segments', () => {
  for (const v of [0, 0.001, 1 / 12 - 1e-6, 1 / 12, 0.2, 0.5, 1]) {
    close(hlgDecode(hlgEncode(v)), v, 1e-9, `x=${v}`);
  }
  close(hlgEncode(1 / 12), 0.5, 1e-9, 'segments meet at 0.5');
});

test('headroom in stops', () => {
  close(headroomStops(1600, 200), 3, 1e-9);
  close(headroomStops(200, 200), 0, 1e-9);
  close(headroomStops(100, 200), 0, 1e-9, 'a dimmer peak than white is zero headroom');
});

// ---------------------------------------------------------------------------
// Tone mapping
// ---------------------------------------------------------------------------

test('every operator is anchored at zero, bounded, and monotonic', () => {
  for (const [name, op] of Object.entries(TONE_OPERATORS)) {
    close(op.fn(0), 0, 1e-9, `${name}(0)`);
    let prev = -Infinity;
    for (let x = 0; x <= 100; x += 0.05) {
      const y = op.fn(x);
      assert.ok(y >= -1e-9 && y <= 1 + 1e-9, `${name}(${x}) out of range: ${y}`);
      assert.ok(y >= prev - 1e-9, `${name} not monotonic at ${x}`);
      prev = y;
    }
  }
});

test('Neutral is exactly identity below its knee — the property it exists for', () => {
  for (const x of [0, 0.1, 0.3, 0.5, 0.7, 0.75]) close(toneNeutral(x), x, 1e-12, `x=${x}`);
  assert.ok(toneNeutral(0.9) < 0.9, 'and compresses above it');
});

test('Reinhard never reaches white; ACES and Hable do', () => {
  assert.ok(toneReinhard(1e6) < 1, 'Reinhard asymptote');
  close(toneAces(1e4), 1, 1e-3, 'ACES saturates');
  close(toneHable(1e4), 1, 1e-2, 'Hable saturates');
  assert.equal(toneClip(2), 1);
});

test('luminance-mode tone mapping preserves hue; per-channel does not', () => {
  const rgb = [8, 3, 0.5];
  const hue = (v) => linearToOklch(v)[2];
  const byLuma = toneApply(rgb, toneAces, 'luminance');
  const byChan = toneApply(rgb, toneAces, 'channel');
  const dh = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  assert.ok(dh(hue(byLuma), hue(rgb)) < 1e-6, 'luminance mode holds hue exactly');
  assert.ok(dh(hue(byChan), hue(rgb)) > 2, 'per-channel visibly shifts hue');
});

test('exposure is a doubling per stop, in linear light', () => {
  closeV(exposure([0.1, 0.2, 0.4], 1), [0.2, 0.4, 0.8], 1e-9);
  closeV(exposure([0.1, 0.2, 0.4], -1), [0.05, 0.1, 0.2], 1e-9);
  close(luminance([1, 1, 1]), 1, 1e-9);
});

// ---------------------------------------------------------------------------
// Gain maps
// ---------------------------------------------------------------------------

test('gain map round-trips an HDR buffer to within quantisation error', () => {
  const w = 32, h = 32;
  const hdr = new Float32Array(w * h * 3);
  const sdr = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const t = i / (w * h);
    const bright = 0.2 + t * 6; // up to 6.2x display white
    for (let c = 0; c < 3; c++) {
      hdr[i * 3 + c] = bright;
      sdr[i * 3 + c] = Math.min(1, bright / (1 + bright)); // Reinhard base
    }
  }
  const { map, minLog, maxLog } = gainEncode(hdr, sdr, w, h);
  assert.equal(map.length, w * h, 'one byte per pixel, single channel');
  const back = gainDecode(sdr, map, w, h, minLog, maxLog, 1);
  let worst = 0;
  for (let i = 0; i < hdr.length; i++) {
    const rel = Math.abs(back[i] - hdr[i]) / Math.max(0.05, hdr[i]);
    if (rel > worst) worst = rel;
  }
  assert.ok(worst < 0.02, `worst relative error ${(worst * 100).toFixed(2)}% should be under 2%`);
});

test('gain weight 0 returns the SDR base untouched', () => {
  const w = 8, h = 8;
  const sdr = new Float32Array(w * h * 3).fill(0.4);
  const hdr = new Float32Array(w * h * 3).fill(3.0);
  const { map, minLog, maxLog } = gainEncode(hdr, sdr, w, h);
  const back = gainDecode(sdr, map, w, h, minLog, maxLog, 0);
  for (let i = 0; i < back.length; i++) close(back[i], 0.4, 1e-6, `px ${i}`);
});

test('gain weight is clamped and monotonic in display headroom', () => {
  assert.equal(gainWeight(0, 3), 0);
  assert.equal(gainWeight(9, 3), 1, 'a display with excess headroom stops at full gain');
  const a = gainWeight(1, 3);
  const b = gainWeight(2, 3);
  assert.ok(a > 0 && a < b && b < 1, `partial weights must increase: ${a} then ${b}`);
});

test('gain map costs a fraction of a second full encode', () => {
  const c = gainCost(180000, 3000, 2000);
  assert.ok(c.overheadPct > 0 && c.overheadPct < 40, `overhead ${c.overheadPct.toFixed(1)}%`);
  assert.ok(c.totalBytes < c.twoFileBytes / 2, 'must beat shipping two files by 2x or better');
});

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

test('PSNR is infinite on identity and finite on noise', () => {
  const a = new Uint8ClampedArray(64 * 4);
  const r = rng(5);
  for (let i = 0; i < a.length; i++) a[i] = Math.floor(r() * 256);
  assert.equal(psnr(a, a), Infinity);
  const b = a.slice();
  for (let i = 0; i < b.length; i += 4) b[i] = Math.min(255, b[i] + 8);
  const p = psnr(a, b);
  assert.ok(p > 20 && p < 60, `small perturbation should land 20-60 dB, got ${p}`);
});

test('PSNR refuses mismatched sizes', () => {
  assert.throws(() => psnr(new Uint8ClampedArray(8), new Uint8ClampedArray(12)), /mismatch/);
});

test('SSIM is 1 on identity and drops with structural damage', () => {
  const w = 32, h = 32;
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const v = ((x >> 2) + (y >> 2)) % 2 ? 220 : 40; // checkerboard = structure
      a[i] = a[i + 1] = a[i + 2] = v;
      a[i + 3] = 255;
    }
  }
  close(ssim(a, a, w, h), 1, 1e-6, 'identity');
  const blurred = a.slice();
  for (let i = 0; i < blurred.length; i += 4) {
    const v = 130 + (blurred[i] - 130) * 0.35;
    blurred[i] = blurred[i + 1] = blurred[i + 2] = v;
  }
  assert.ok(ssim(blurred, a, w, h) < 0.9, 'contrast loss must register');
});

/**
 * The scale constant inside `butteraugliLite` was fitted in a browser against a
 * JPEG quality ladder, and node cannot encode JPEG, so the fit itself cannot be
 * re-derived here — the ladder lives in openspec/changes/concepts/NOTES.md.
 *
 * What node *can* pin is the shape: zero on identity, and strictly increasing
 * with the amount of damage. That is what catches a sign flip, a swapped
 * operand, or a percentile that silently became a mean — the three ways this
 * function can break without any test noticing.
 */
test('butteraugliLite is zero on identity and rises with damage', () => {
  const w = 32, h = 32;
  const base = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const v = ((x >> 2) + (y >> 2)) % 2 ? 200 : 60; // structure to damage
      base[i] = base[i + 1] = base[i + 2] = v;
      base[i + 3] = 255;
    }
  }

  close(butteraugliLite(base, base, w, h), 0, 1e-9, 'identical images cost nothing');

  // Deterministic damage, not Math.random: a flaky metric test is worse than
  // none. The sign alternates so the block mean is preserved and only local
  // contrast moves — the failure mode PSNR is blind to and this metric exists
  // to catch.
  const damaged = (amp) => {
    const d = base.slice();
    for (let p = 0, i = 0; i < d.length; i += 4, p++) {
      const s = p % 2 ? amp : -amp;
      d[i] = d[i + 1] = d[i + 2] = base[i] + s;
    }
    return d;
  };

  const ladder = [2, 6, 12, 24, 48].map((amp) => butteraugliLite(base, damaged(amp), w, h));
  for (let i = 1; i < ladder.length; i++) {
    assert.ok(
      ladder[i] > ladder[i - 1],
      `error must rise with damage: ${ladder.map((v) => v.toFixed(3)).join(' < ')}`,
    );
  }
  assert.ok(ladder[0] > 0, 'any visible damage must cost something');
});

test('knee finds the elbow of a bytes/quality curve', () => {
  const pts = [
    { q: 30, bytes: 10000, jnd: 4.0 },
    { q: 50, bytes: 18000, jnd: 1.6 },
    { q: 70, bytes: 26000, jnd: 0.5 },
    { q: 85, bytes: 52000, jnd: 0.35 },
    { q: 95, bytes: 140000, jnd: 0.3 },
  ];
  assert.equal(knee(pts).q, 70, 'the elbow is where returns flatten');
  assert.ok(efficiency(10000, 0) < efficiency(10000, 2), 'error costs bytes-equivalent');
});

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

test('every scene is deterministic, finite and genuinely HDR', () => {
  for (const name of Object.keys(SCENES)) {
    const a = renderScene(name, 48, 32);
    const b = renderScene(name, 48, 32);
    assert.deepEqual(Array.from(a), Array.from(b), `${name} must be reproducible`);
    for (let i = 0; i < a.length; i++) {
      assert.ok(Number.isFinite(a[i]), `${name} bad sample at ${i}: ${a[i]}`);
    }
    const s = sceneStats(a);
    assert.ok(s.peak > 1.5, `${name} peak ${s.peak.toFixed(2)} must exceed display white`);
    assert.ok(s.stops > 4, `${name} only spans ${s.stops.toFixed(1)} stops`);
  }
});

test('only the neon scene carries out-of-gamut colour, and it carries a lot', () => {
  // The load-bearing property of the neon scene: its emitters are authored in
  // Rec.2020, so a large share of its lit pixels have no sRGB representation.
  // Without this, every gamut demo downstream would be mapping colours that
  // already fit, and would show nothing.
  const share = (name, threshold) => {
    const buf = renderScene(name, 64, 48);
    let out = 0;
    let lit = 0;
    for (let i = 0; i < buf.length; i += 3) {
      const px = [buf[i], buf[i + 1], buf[i + 2]];
      if (luminance(px) < threshold) continue;
      lit++;
      // Negative channels only. Magnitude above 1 is headroom, not gamut, and
      // conflating the two is the most common mistake in HDR code.
      if (px.some((c) => c < -1e-4)) out++;
    }
    return out / lit;
  };
  // Banded by brightness, because the two numbers say different things.
  // Every neon pixel above display white is out of gamut — those are emitters.
  // Down in the dim halos the share falls to a third, because four differently
  // coloured halos summing together average back toward neutral. That is
  // physically right and worth stating rather than hiding behind one average.
  assert.ok(share('neon', 1.0) > 0.99, 'every above-white neon pixel must be out of gamut');
  assert.ok(share('neon', 0.2) > 0.9, 'and nearly every bright one');
  assert.ok(share('neon', 0.02) > 0.3, 'thinning out in the overlapping halos');
  for (const name of ['sunset', 'interior', 'chrome']) {
    assert.equal(share(name, 0.02), 0, `${name} is meant to be in-gamut HDR`);
  }
});

// ---------------------------------------------------------------------------
// SRS
// ---------------------------------------------------------------------------

const T0 = 1700000000000;
const DAY = 86400000;

test('a new card graduates through both learning steps', () => {
  let c = newCard('a', 'front', 'back', 'boot', T0);
  assert.equal(c.state, 'new');
  c = grade(c, 'good', T0);
  assert.equal(c.state, 'learning');
  assert.equal(c.due - T0, 10 * 60000, 'step 2 is 10 minutes');
  c = grade(c, 'good', T0 + 10 * 60000);
  assert.equal(c.state, 'review');
  assert.equal(c.interval, 1);
  assert.equal(c.reps, 1);
});

test('again during learning returns to the first step', () => {
  let c = newCard('a', 'f', 'b', 's', T0);
  c = grade(c, 'good', T0);
  c = grade(c, 'again', T0 + 60000);
  assert.equal(c.step, 0);
  assert.equal(c.due - (T0 + 60000), 60000);
});

test('easy skips learning straight to a 4-day interval', () => {
  const c = grade(newCard('a', 'f', 'b', 's', T0), 'easy', T0);
  assert.equal(c.state, 'review');
  assert.equal(c.interval, 4);
  assert.ok(c.ease > 2.5, 'and raises ease');
});

test('review intervals grow by ease and ease responds to grades', () => {
  const c = { ...newCard('a', 'f', 'b', 's', T0), state: 'review', interval: 10, ease: 2.5, reps: 3 };
  const good = grade(c, 'good', T0);
  assert.equal(good.interval, 25, '10 * 2.5');
  assert.equal(good.ease, 2.5, 'good does not move ease');
  const hard = grade(c, 'hard', T0);
  assert.equal(hard.interval, 12, '10 * 1.2');
  assert.ok(hard.ease < 2.5, 'hard lowers ease');
  assert.ok(hard.interval > c.interval, 'hard must still grow, or the deck stalls');
  const easy = grade(c, 'easy', T0);
  assert.equal(easy.interval, 34, '10 * (2.5 + 0.15) * 1.3 — the bump lands before the multiply');
});

test('a lapse keeps ease memory instead of resetting the card', () => {
  const mature = { ...newCard('a', 'f', 'b', 's', T0), state: 'review', interval: 200, ease: 2.5, reps: 9 };
  const lapsed = grade(mature, 'again', T0);
  assert.equal(lapsed.state, 'relearn');
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.reps, 0);
  assert.equal(lapsed.interval, 60, 'restarts at 30% of the old interval, not zero');
  assert.ok(lapsed.ease < 2.5 && lapsed.ease > MIN_EASE, 'ease drops but survives');
});

test('ease floors at 1.3 no matter how many failures', () => {
  let c = { ...newCard('a', 'f', 'b', 's', T0), state: 'review', interval: 5, ease: 2.5 };
  for (let i = 0; i < 40; i++) {
    c = grade(c, 'again', T0 + i * DAY);
    c = { ...c, state: 'review' };
  }
  assert.equal(c.ease, MIN_EASE);
});

test('grading never mutates the input card', () => {
  const c = newCard('a', 'f', 'b', 's', T0);
  const snapshot = JSON.stringify(c);
  grade(c, 'easy', T0);
  assert.equal(JSON.stringify(c), snapshot);
});

test('queue orders learning, then oldest review, then capped new', () => {
  const cards = [
    { ...newCard('new1', 'f', 'b', 's', T0) },
    { ...newCard('new2', 'f', 'b', 's', T0) },
    { ...newCard('rev-old', 'f', 'b', 's', T0), state: 'review', due: T0 - 5 * DAY },
    { ...newCard('rev-new', 'f', 'b', 's', T0), state: 'review', due: T0 - 1 * DAY },
    { ...newCard('learn', 'f', 'b', 's', T0), state: 'learning', due: T0 - 60000 },
    { ...newCard('future', 'f', 'b', 's', T0), state: 'review', due: T0 + 9 * DAY },
  ];
  const q = dueQueue(cards, T0, 1).map((c) => c.id);
  assert.deepEqual(q, ['learn', 'rev-old', 'rev-new', 'new1'], 'order and new-cap');
  assert.ok(!q.includes('future'), 'not-yet-due cards stay out');
  const n = counts(cards, T0);
  assert.deepEqual(n, { new: 2, learning: 1, review: 2, due: 3, total: 6 });
});

test('retention and forecast summarise a history', () => {
  assert.equal(retention([]), null, 'no history means no number, not 0');
  const c = { ...newCard('a', 'f', 'b', 's', T0), history: [{ g: 'good' }, { g: 'again' }, { g: 'easy' }, { g: 'good' }] };
  close(retention([c]), 0.75, 1e-9);
  const f = forecast(
    [
      { ...newCard('a', 'f', 'b', 's', T0), state: 'review', due: T0 - DAY },
      { ...newCard('b', 'f', 'b', 's', T0), state: 'review', due: T0 + 2.5 * DAY },
      { ...newCard('c', 'f', 'b', 's', T0), state: 'new', due: T0 },
    ],
    T0,
    7,
  );
  assert.equal(f[0], 1, 'overdue lands on day 0');
  assert.equal(f[2], 1, 'day 2');
  assert.equal(f.reduce((a, b) => a + b, 0), 2, 'new cards are not scheduled');
});

test('deck packing round-trips and rejects garbage', () => {
  const cards = [newCard('a', 'Q', 'A', 'boot', T0)];
  assert.deepEqual(unpackDeck(packDeck(cards)), cards);
  assert.equal(unpackDeck('not json'), null);
  assert.equal(unpackDeck('{"v":1}'), null);
});

test('Anki TSV export is importable: three columns, no stray tabs', () => {
  const tsv = toAnkiTsv([newCard('a', 'What\tis\nHDR?', 'More  headroom', 'boot', T0)]);
  const cols = tsv.split('\t');
  assert.equal(cols.length, 3);
  assert.ok(!tsv.includes('\n'), 'a newline inside a field would split the row');
  assert.equal(cols[2], 'hdr-hack boot');
});

test('interval formatting picks a readable unit', () => {
  assert.equal(formatInterval(30000), '<1m');
  assert.equal(formatInterval(10 * 60000), '10m');
  assert.equal(formatInterval(3 * 3600000), '3h');
  assert.equal(formatInterval(5 * DAY), '5d');
  assert.equal(formatInterval(90 * DAY), '3.0mo');
  assert.equal(formatInterval(800 * DAY), '2.2y');
});

test('preview shows all four outcomes without committing to one', () => {
  const c = { ...newCard('a', 'f', 'b', 's', T0), state: 'review', interval: 10, ease: 2.5 };
  const p = preview(c, T0);
  assert.ok(p.again < p.hard && p.hard < p.good && p.good < p.easy, 'buttons must be ordered');
  assert.equal(c.interval, 10, 'preview left the card alone');
});
