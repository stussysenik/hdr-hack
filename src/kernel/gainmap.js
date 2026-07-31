/**
 * GAIN MAPS — how an HDR photo ships today without breaking every old viewer.
 *
 * The problem: you have one image and two audiences. An SDR viewer must see a
 * correct, pleasing picture. An HDR display should see the highlights the
 * sensor actually captured. Shipping two files doubles bytes and desynchronises
 * the moment anyone edits one.
 *
 * The answer, standardised as ISO 21496-1 and shipped by Apple, Adobe, Google
 * and Chrome: store a normal SDR image plus a small, heavily-compressible
 * greyscale *ratio* image. The HDR render is a per-pixel multiply.
 *
 *     HDR = SDR * 2^(gain * (maxLog - minLog) + minLog)
 *
 * Two properties make this cheap:
 *
 *   1. The gain map is a smooth, low-frequency signal. Real photographic
 *      highlights fall off gradually, so the map survives aggressive
 *      subsampling — quarter resolution is common and near-lossless in effect.
 *   2. Old decoders ignore the second image entirely and render the SDR base.
 *      Backwards compatibility is structural, not negotiated.
 *
 * The `weight` parameter is the other half of the trick: a display with only
 * 1.5 stops of headroom applies a fraction of the gain rather than all of it,
 * so the same file degrades continuously across every display instead of
 * falling off a cliff. That is `gainWeight` below.
 */

const EPS = 1 / 64; // offset that keeps log2 finite at true black

/**
 * Derive a gain map from an HDR render and its SDR base.
 *
 * @param hdr  Float array, linear, length w*h*3, may exceed 1
 * @param sdr  Float array, linear, length w*h*3, 0..1
 * @returns {{map:Uint8ClampedArray, minLog:number, maxLog:number}}
 *          `map` is single-channel, w*h, 8-bit — that is the whole payload.
 */
export function gainEncode(hdr, sdr, w, h) {
  const n = w * h;
  const ratios = new Float32Array(n);
  let minLog = Infinity;
  let maxLog = -Infinity;

  for (let i = 0; i < n; i++) {
    // One scalar per pixel, taken from luminance rather than per-channel:
    // a colour ratio map would triple the payload for a difference the eye
    // cannot find at highlight levels.
    const j = i * 3;
    const hY = 0.2126 * hdr[j] + 0.7152 * hdr[j + 1] + 0.0722 * hdr[j + 2];
    const sY = 0.2126 * sdr[j] + 0.7152 * sdr[j + 1] + 0.0722 * sdr[j + 2];
    const r = Math.log2((hY + EPS) / (sY + EPS));
    ratios[i] = r;
    if (r < minLog) minLog = r;
    if (r > maxLog) maxLog = r;
  }

  if (!isFinite(minLog) || maxLog - minLog < 1e-6) {
    minLog = 0;
    maxLog = 1;
  }

  const map = new Uint8ClampedArray(n);
  const span = maxLog - minLog;
  for (let i = 0; i < n; i++) {
    map[i] = Math.round(((ratios[i] - minLog) / span) * 255);
  }
  return { map, minLog, maxLog };
}

/**
 * How much of the gain map to apply on a given display.
 *
 * Linear in log space between "no headroom" (SDR, weight 0) and "enough
 * headroom for the whole map" (weight 1). Clamped, so a 4-stop display and a
 * 10-stop display show the same picture once the map is exhausted.
 */
export function gainWeight(displayHeadroomStops, maxLog, minLog = 0) {
  const need = Math.max(maxLog, 1e-6);
  if (displayHeadroomStops <= Math.max(minLog, 0)) return 0;
  return Math.min(1, displayHeadroomStops / need);
}

/**
 * Reconstruct linear HDR from base + map. Inverse of `gainEncode` up to the
 * 8-bit quantisation of the map, which is the entire error budget.
 */
export function gainDecode(sdr, map, w, h, minLog, maxLog, weight = 1) {
  const n = w * h;
  const out = new Float32Array(n * 3);
  const span = maxLog - minLog;
  for (let i = 0; i < n; i++) {
    const logGain = ((map[i] / 255) * span + minLog) * weight;
    const k = Math.pow(2, logGain);
    const j = i * 3;
    // The +EPS/-EPS pair mirrors the encoder so black stays black rather than
    // drifting up by the offset on every round trip.
    out[j] = (sdr[j] + EPS) * k - EPS;
    out[j + 1] = (sdr[j + 1] + EPS) * k - EPS;
    out[j + 2] = (sdr[j + 2] + EPS) * k - EPS;
  }
  return out;
}

/**
 * Cost model: what the second image actually adds to the file.
 *
 * The map is greyscale, low-frequency and usually stored at a fraction of the
 * base resolution. Real-world measurements from Chrome's gain map corpus land
 * between 8% and 20% of the base size; this returns the geometry-derived
 * estimate so slide `gain` can show it against the alternative of shipping a
 * second full HDR file.
 */
export function gainCost(baseBytes, w, h, subsample = 4, bitsPerPixel = 0.6) {
  const mapPixels = Math.ceil(w / subsample) * Math.ceil(h / subsample);
  const mapBytes = Math.round((mapPixels * bitsPerPixel) / 8) + 512; // + metadata
  return {
    baseBytes,
    mapBytes,
    totalBytes: baseBytes + mapBytes,
    overheadPct: (mapBytes / baseBytes) * 100,
    // The honest comparison: two independent files, the SDR one plus a full
    // 10-bit HDR encode, which runs about 1.7x an 8-bit encode of the same shot.
    twoFileBytes: baseBytes + Math.round(baseBytes * 1.7),
  };
}
