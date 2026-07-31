/**
 * RASTER — float pixels onto a canvas, and back.
 *
 * The pipeline every image slide runs, left to right:
 *
 *   Float32 linear scene  ->  exposure  ->  tone curve  ->  gamut decision
 *                         ->  quantise (+ dither)  ->  8-bit sRGB  ->  canvas
 *
 * Order is not negotiable, and each swap is a real bug:
 *
 *   · tone before exposure makes the exposure control dead above the knee,
 *     because everything up there is already compressed to nearly one value.
 *   · **gamut before tone** is the subtle one. Gamut mapping is a
 *     display-referred operation: it asks "can this display make this colour",
 *     and that question only has an answer once the value is inside 0..1.
 *     Fed a scene value at 3.2x white, `gamutMap` sees OKLab L > 1, correctly
 *     concludes there is no such colour, and returns white. Every highlight
 *     turns into a white blob and the mapper looks worse than clipping.
 *   · quantise before dither means dithering nothing.
 *
 * One consequence worth stating: gamut work is only meaningful under a
 * **hue-preserving** tone mode. Per-channel tone mapping clamps negative
 * channels to zero on its way through, which destroys the very information
 * the gamut stage exists to act on. Callers doing gamut work pass
 * `mode: 'luminance'`.
 *
 * Two performance facts shape this file:
 *
 *   · A 900x560 canvas at DPR 2 is a million pixels. A per-pixel gamut search
 *     costs ~30 flops x 32 iterations, which is a third of a second. So the
 *     expensive path renders coarse during a drag and refines when the pointer
 *     stops — `Raster` handles that, no slide has to think about it.
 *   · `ImageData` writes go through a Uint8ClampedArray, which clamps for free.
 *     Never clamp by hand on the way in; it is a wasted branch per channel.
 */

/**
 * Bayer 8x8 ordered dither.
 *
 * Ordered rather than blue noise because it is 64 bytes and deterministic. Its
 * cross-hatch signature is visible on a flat ramp at high zoom, which is a
 * fair trade for a demo whose entire job is to make quantisation visible.
 */
const BAYER8 = (() => {
  const m = new Float32Array(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let v = 0;
      let mask = 4;
      let bit = 0;
      // Interleave the bits of x^y and y — the standard recursive construction
      // expressed without building the matrix recursively.
      for (let i = 0; i < 3; i++, mask >>= 1) {
        const bx = (x & mask) ? 1 : 0;
        const by = (y & mask) ? 1 : 0;
        v |= (bx ^ by) << (5 - bit++);
        v |= by << (5 - bit++);
      }
      m[y * 8 + x] = v / 64 - 0.5;
    }
  }
  return m;
})();

/**
 * Convert a linear float buffer to 8-bit sRGB ImageData.
 *
 * @param buf   Float32Array, w*h*3, linear, may exceed 1 and may be negative
 * @param opts  {
 *   exposure: stops (default 0)
 *   tone: (x)=>y operator (default clip)
 *   mode: 'channel' | 'luminance' | number mix (default 0.5)
 *   gamut: 'clip' | 'map' | 'flag'  — flag paints out-of-gamut pixels
 *   dither: boolean
 *   headroom: stops of display headroom; scales the SDR result down so an
 *             above-white value has somewhere to go on an SDR canvas
 * }
 */
function floatToImageData(buf, w, h, opts = {}) {
  const {
    exposure: ev = 0,
    tone = toneClip,
    mode = 0.5,
    gamut = 'clip',
    dither = false,
    flagColor = [0.36, 0.78, 1],
  } = opts;

  const out = new ImageData(w, h);
  const px = out.data;
  const k = Math.pow(2, ev);
  const doMap = gamut === 'map';
  const doFlag = gamut === 'flag';

  for (let i = 0, p = 0, q = 0; i < w * h; i++, p += 3, q += 4) {
    // 1. Exposure, in linear light.
    const src = [buf[p] * k, buf[p + 1] * k, buf[p + 2] * k];

    // 2. Tone curve — this is what brings the value into display-referred
    //    range and makes the gamut question answerable at all.
    const t = toneApply(src, tone, mode);
    let r = t[0];
    let g = t[1];
    let b = t[2];

    // 3. Gamut decision, on the display-referred value.
    if (r < -1e-4 || g < -1e-4 || b < -1e-4) {
      if (doFlag) {
        // Mark it and move on: the pixel is now chrome, not content.
        px[q] = flagColor[0] * 255;
        px[q + 1] = flagColor[1] * 255;
        px[q + 2] = flagColor[2] * 255;
        px[q + 3] = 255;
        continue;
      }
      if (doMap) {
        const m = gamutMap(linearToOklch([r, g, b], 'srgb'), 'srgb');
        r = m.rgb[0];
        g = m.rgb[1];
        b = m.rgb[2];
      }
    }

    let R = linearToSrgb(r < 0 ? 0 : r);
    let G = linearToSrgb(g < 0 ? 0 : g);
    let B = linearToSrgb(b < 0 ? 0 : b);

    if (dither) {
      // One LSB of triangular offset, applied in the encoded domain because
      // that is where the quantisation happens.
      const d = BAYER8[(i % w) % 8 * 8 + ((i / w) | 0) % 8] / 255;
      R += d;
      G += d;
      B += d;
    }

    px[q] = R * 255;
    px[q + 1] = G * 255;
    px[q + 2] = B * 255;
    px[q + 3] = 255;
  }
  return out;
}

/** Decode an 8-bit sRGB ImageData into a linear float buffer. */
function imageDataToFloat(img) {
  const n = img.width * img.height;
  const out = new Float32Array(n * 3);
  const d = img.data;
  for (let i = 0, p = 0, q = 0; i < n; i++, p += 3, q += 4) {
    out[p] = srgbToLinear(d[q] / 255);
    out[p + 1] = srgbToLinear(d[q + 1] / 255);
    out[p + 2] = srgbToLinear(d[q + 2] / 255);
  }
  return out;
}

/** Nearest-neighbour downsample of a float buffer. Used by the gain map slide. */
function downsampleFloat(buf, w, h, factor) {
  const nw = Math.max(1, Math.ceil(w / factor));
  const nh = Math.max(1, Math.ceil(h / factor));
  const out = new Float32Array(nw * nh * 3);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      // Box average, not point sample: a point sample of a specular highlight
      // either keeps all of it or none, and the resulting map flickers.
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = 0; j < factor; j++) {
        const sy = y * factor + j;
        if (sy >= h) break;
        for (let i = 0; i < factor; i++) {
          const sx = x * factor + i;
          if (sx >= w) break;
          const p = (sy * w + sx) * 3;
          r += buf[p];
          g += buf[p + 1];
          b += buf[p + 2];
          n++;
        }
      }
      const q = (y * nw + x) * 3;
      out[q] = r / n;
      out[q + 1] = g / n;
      out[q + 2] = b / n;
    }
  }
  return { buf: out, w: nw, h: nh };
}

/** Bilinear upsample of a single-channel 8-bit map back to full resolution. */
function upsampleGain(map, mw, mh, w, h) {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = ((y + 0.5) * mh) / h - 0.5;
    const y0 = Math.max(0, Math.min(mh - 1, Math.floor(fy)));
    const y1 = Math.min(mh - 1, y0 + 1);
    const ty = Math.max(0, Math.min(1, fy - y0));
    for (let x = 0; x < w; x++) {
      const fx = ((x + 0.5) * mw) / w - 0.5;
      const x0 = Math.max(0, Math.min(mw - 1, Math.floor(fx)));
      const x1 = Math.min(mw - 1, x0 + 1);
      const tx = Math.max(0, Math.min(1, fx - x0));
      const a = map[y0 * mw + x0] * (1 - tx) + map[y0 * mw + x1] * tx;
      const b = map[y1 * mw + x0] * (1 - tx) + map[y1 * mw + x1] * tx;
      out[y * w + x] = a * (1 - ty) + b * ty;
    }
  }
  return out;
}

/**
 * A canvas that owns its own sizing, DPR and refinement schedule.
 *
 * `produce(w, h, fast)` returns an ImageData at exactly w x h. `fast` is true
 * on the coarse pass so an expensive pipeline can cut corners; if the pipeline
 * is cheap, ignore it and the coarse pass simply looks identical.
 */
class Raster {
  constructor(canvas, produce, opts = {}) {
    this.c = canvas;
    this.g = canvas.getContext('2d', { alpha: false });
    this.produce = produce;
    this.maxPixels = opts.maxPixels || 900000;
    this.coarse = opts.coarse || 0.45;
    this.w = 0;
    this.h = 0;
    this._timer = 0;
    this._scratch = document.createElement('canvas');
    this._sg = this._scratch.getContext('2d', { alpha: false });

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas.parentElement || canvas);
    this.resize();
  }

  destroy() {
    this._ro.disconnect();
    clearTimeout(this._timer);
  }

  resize() {
    const rect = this.c.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.c.width = Math.round(w * dpr);
    this.c.height = Math.round(h * dpr);
    this.update(false);
  }

  /** Redraw. `fast` renders coarse now and schedules a full pass at rest. */
  update(fast = false) {
    if (!this.w || !this.h) return;
    clearTimeout(this._timer);
    this._paint(fast ? this.coarse : 1);
    if (fast) this._timer = setTimeout(() => this._paint(1), 130);
  }

  _paint(scale) {
    // Cap total work independently of the display: a 4K window should not
    // quadruple the cost of every slider drag.
    const budget = Math.sqrt(this.maxPixels / (this.w * this.h));
    const s = Math.min(scale, budget, 1);
    const rw = Math.max(2, Math.round(this.w * s));
    const rh = Math.max(2, Math.round(this.h * s));

    const img = this.produce(rw, rh, s < 1);
    if (!img) return;

    this._scratch.width = rw;
    this._scratch.height = rh;
    this._sg.putImageData(img, 0, 0);

    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    // Smoothing on the upscale only. At scale 1 it is a straight blit and the
    // flag is irrelevant; on the coarse pass it hides the resolution drop.
    g.imageSmoothingEnabled = s < 1;
    g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, this.c.width, this.c.height);
    g.drawImage(this._scratch, 0, 0, this.c.width, this.c.height);
    this.renderedAt = s;
  }
}

/** Draw an ImageData scaled into a plain canvas element. Used by static panes. */
function blit(canvas, img, smooth = false) {
  const g = canvas.getContext('2d', { alpha: false });
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  const tmp = document.createElement('canvas');
  tmp.width = img.width;
  tmp.height = img.height;
  tmp.getContext('2d').putImageData(img, 0, 0);
  g.imageSmoothingEnabled = smooth;
  g.imageSmoothingQuality = 'high';
  g.drawImage(tmp, 0, 0, canvas.width, canvas.height);
}
