/**
 * SCENES — synthetic HDR source material, generated rather than downloaded.
 *
 * The applet ships as one file with no network access, so it cannot fetch a
 * sample photograph. It computes one instead. Every scene here returns
 * `Float32Array` linear RGB at w*h*3, unbounded above 1.0, which is precisely
 * what a RAW file decodes to and what an HDR pipeline consumes.
 *
 * The scenes are chosen to break things in the four ways real photographs do:
 *
 *   sunset    a huge smooth gradient plus a 200x specular sun. Breaks 8-bit
 *             quantisation (banding) and any operator with a hard shoulder.
 *   neon      near-black with tiny, extremely saturated emitters. Breaks gamut
 *             mapping — most of it is outside sRGB entirely.
 *   interior  a room at 0.05 next to a window at 30. Breaks global tone
 *             mapping: no single curve serves both.
 *   chrome    small, brutally hot speculars on a mid-grey body. Breaks gain
 *             maps at low subsample rates, which is the honest counterexample.
 *
 * All noise is from a seeded PRNG, so a screenshot taken today reproduces
 * exactly. A demo that changes under you is not a measurement.
 *
 * Values may be **negative**. That is not a bug: a colour outside the sRGB
 * triangle is expressed in sRGB coordinates by a negative channel. See
 * `sceneNeon`.
 */

import { linearToXyz, xyzToLinear } from './color.js';

/** Mulberry32. 4 lines, uniform enough for dither and grain, fully seeded. */
export function rng(seed = 0x9e3779b9) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => t * t * (3 - 2 * t);

function radial(x, y, cx, cy, r) {
  const d = Math.hypot(x - cx, y - cy) / r;
  return d >= 1 ? 0 : smooth(1 - d);
}

/**
 * A sunset over water. The sun disk peaks around 200x display white, which is
 * roughly correct: an unclipped sun in a photographic exposure is 7-8 stops
 * above the metered midtone.
 */
function sceneSunset(w, h, out) {
  const r = rng(11);
  const sunX = w * 0.62;
  const sunY = h * 0.44;
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const horizon = 0.52;
      const above = v < horizon;
      const t = above ? v / horizon : (v - horizon) / (1 - horizon);

      // Sky: deep indigo at zenith through amber at the horizon line.
      let R, G, B;
      if (above) {
        R = 0.03 + 0.92 * Math.pow(t, 2.2);
        G = 0.05 + 0.42 * Math.pow(t, 2.8);
        B = 0.22 - 0.16 * Math.pow(t, 1.4);
      } else {
        // Water: the sky mirrored, darkened, with a specular glitter path.
        const m = 1 - t;
        R = (0.03 + 0.75 * Math.pow(m, 2.2)) * 0.55;
        G = (0.05 + 0.3 * Math.pow(m, 2.8)) * 0.55;
        B = (0.24 - 0.14 * Math.pow(m, 1.4)) * 0.7;
        const lane = Math.exp(-Math.pow((x - sunX) / (w * 0.06 + t * w * 0.2), 2));
        const glint = lane * Math.pow(r(), 18) * 26 * (1 - t * 0.7);
        R += glint; G += glint * 0.72; B += glint * 0.36;
      }

      // Atmospheric glow around the sun: an inverse-square falloff, which is
      // what makes the gradient impossible to hold in 8 bits.
      const d = Math.hypot(x - sunX, y - sunY) / (w * 0.5);
      const glow = 1.4 / (1 + d * d * 34);
      R += glow * 1.5; G += glow * 0.78; B += glow * 0.22;

      // The disk itself.
      const disk = radial(x, y, sunX, sunY, w * 0.031);
      if (disk > 0) {
        const k = Math.pow(disk, 0.35) * 210;
        R += k; G += k * 0.88; B += k * 0.62;
      }
      out[i] = R; out[i + 1] = G; out[i + 2] = B;
    }
  }
}

/**
 * Night street. Emitters sit far outside sRGB; the rest is near black.
 *
 * The emitter colours are authored in **Rec.2020** and converted into linear
 * sRGB coordinates once, at setup. That conversion is why several of them come
 * out with negative channels — and negative is the correct representation, not
 * an error. A colour outside the sRGB triangle has no non-negative sRGB
 * coordinate; the negative number is the exact amount by which it misses.
 *
 * Authoring them as plain non-negative sRGB triples, which is the obvious
 * thing to do, would produce a scene that is bright but not wide-gamut, and
 * every gamut-mapping demo downstream would have nothing to map.
 */
function sceneNeon(w, h, out) {
  const r = rng(29);
  const wide = (rgb) => xyzToLinear(linearToXyz(rgb, 'rec2020'), 'srgb');
  const signs = [
    { x: 0.22, y: 0.3, rad: 0.1, c: wide([1.0, 0.0, 0.14]), i: 34 },
    { x: 0.68, y: 0.24, rad: 0.075, c: wide([0.0, 1.0, 0.45]), i: 26 },
    { x: 0.44, y: 0.6, rad: 0.055, c: wide([0.12, 0.0, 1.0]), i: 40 },
    { x: 0.83, y: 0.66, rad: 0.045, c: wide([1.0, 0.55, 0.0]), i: 22 },
  ];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const fx = x / w;
      const fy = y / h;
      // Wet asphalt: a dark blue floor with grain, plus vertical smearing of
      // every emitter below the horizon — the reflection is what sells it.
      let R = 0.006 + r() * 0.004;
      let G = 0.008 + r() * 0.004;
      let B = 0.016 + r() * 0.006;
      for (const s of signs) {
        const d = Math.hypot(fx - s.x, (fy - s.y) * (w / h)) / s.rad;
        const core = d < 1 ? Math.pow(1 - d, 1.6) * s.i : 0;
        const halo = 0.55 / (1 + d * d * 9);
        const k = core + halo;
        R += s.c[0] * k; G += s.c[1] * k; B += s.c[2] * k;
        if (fy > 0.72) {
          const ref = 0.3 / (1 + Math.pow((fx - s.x) / (s.rad * 1.5), 2) * 6);
          const fade = (fy - 0.72) / 0.28;
          const rk = ref * (1 - fade) * (0.5 + r() * 0.9);
          R += s.c[0] * rk; G += s.c[1] * rk; B += s.c[2] * rk;
        }
      }
      out[i] = R; out[i + 1] = G; out[i + 2] = B;
    }
  }
}

/** Interior at 0.05, window at 30. Nine stops across one frame. */
function sceneInterior(w, h, out) {
  const r = rng(7);
  const wx0 = 0.52, wx1 = 0.93, wy0 = 0.13, wy1 = 0.74;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const fx = x / w;
      const fy = y / h;
      const inWindow = fx > wx0 && fx < wx1 && fy > wy0 && fy < wy1;
      let R, G, B;
      if (inWindow) {
        // Outside: a bright overcast sky over a treeline, ~30x display white.
        const t = (fy - wy0) / (wy1 - wy0);
        const sky = 30 * (1 - t * 0.55);
        const tree = t > 0.62 ? 1 : 0;
        R = tree ? 1.1 + r() * 0.5 : sky * 0.94;
        G = tree ? 1.6 + r() * 0.7 : sky * 0.97;
        B = tree ? 0.7 + r() * 0.3 : sky * 1.0;
        // Mullion bars, dark against the sky — high-contrast edges are where
        // ringing artefacts show up first.
        const bar = Math.abs(fx - (wx0 + wx1) / 2) < 0.006 || Math.abs(fy - 0.42) < 0.005;
        if (bar) { R *= 0.02; G *= 0.02; B *= 0.02; }
      } else {
        // Inside: warm tungsten falloff from a lamp at upper left.
        const lamp = 0.9 / (1 + Math.hypot(fx - 0.13, fy - 0.16) * 9);
        const base = 0.02 + lamp * 0.5;
        R = base * 1.25; G = base * 1.0; B = base * 0.66;
        // Light spilling from the window across the floor.
        if (fy > 0.6) {
          const spill = Math.max(0, 1 - Math.abs(fx - 0.72) * 1.6) * (fy - 0.6) * 1.1;
          R += spill * 0.6; G += spill * 0.65; B += spill * 0.7;
        }
        R += r() * 0.004; G += r() * 0.004; B += r() * 0.004;
      }
      out[i] = R; out[i + 1] = G; out[i + 2] = B;
    }
  }
}

/** Chrome sphere: tiny speculars several hundred times display white. */
function sceneChrome(w, h, out) {
  const cx = w * 0.5, cy = h * 0.52, rad = Math.min(w, h) * 0.34;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const dx = (x - cx) / rad;
      const dy = (y - cy) / rad;
      const d2 = dx * dx + dy * dy;
      let R, G, B;
      if (d2 > 1) {
        const g = 0.06 + 0.1 * (y / h);
        R = g; G = g; B = g * 1.06;
      } else {
        const nz = Math.sqrt(1 - d2);
        const diffuse = 0.18 + 0.42 * Math.max(0, -dx * 0.5 + -dy * 0.6 + nz * 0.6);
        // Two speculars, sharp exponent — small area, enormous value. This is
        // the pattern that a quarter-resolution gain map cannot represent.
        const s1 = Math.pow(Math.max(0, -dx * 0.42 - dy * 0.66 + nz * 0.62), 220) * 620;
        const s2 = Math.pow(Math.max(0, dx * 0.7 - dy * 0.3 + nz * 0.64), 90) * 55;
        R = diffuse * 1.0 + s1 + s2 * 0.9;
        G = diffuse * 1.02 + s1 + s2 * 0.95;
        B = diffuse * 1.1 + s1 + s2;
      }
      out[i] = R; out[i + 1] = G; out[i + 2] = B;
    }
  }
}

export const SCENES = {
  sunset: { label: 'Sunset', build: sceneSunset, note: '200x white sun, 8-stop sky gradient' },
  neon: { label: 'Neon', build: sceneNeon, note: 'emitters far outside sRGB' },
  interior: { label: 'Window', build: sceneInterior, note: '9 stops in one frame' },
  chrome: { label: 'Chrome', build: sceneChrome, note: 'sub-pixel speculars at 600x' },
};

/** Render a scene to linear float RGB. Deterministic for a given w,h,name. */
export function renderScene(name, w, h) {
  const scene = SCENES[name] || SCENES.sunset;
  const out = new Float32Array(w * h * 3);
  scene.build(w, h, out);
  return out;
}

/** Peak, mean and dynamic range of a linear buffer, in stops. */
export function sceneStats(buf) {
  let peak = 0;
  let sum = 0;
  let min = Infinity;
  const n = buf.length / 3;
  for (let i = 0; i < buf.length; i += 3) {
    const Y = 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
    if (Y > peak) peak = Y;
    if (Y < min && Y > 0) min = Y;
    sum += Y;
  }
  return {
    peak,
    mean: sum / n,
    min: isFinite(min) ? min : 0,
    stops: isFinite(min) && min > 0 ? Math.log2(peak / min) : 0,
  };
}
