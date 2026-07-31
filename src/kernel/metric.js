/**
 * METRICS — the difference between "looks fine to me" and a number.
 *
 * Image optimization is a search for the smallest file whose error is below
 * perceptual threshold. That sentence contains two measurements, and a build
 * that only measures bytes is optimising half the problem.
 *
 * Three metrics here, cheapest first:
 *
 *   PSNR   — signal-to-noise in dB. Fast, universally quoted, and a poor
 *            predictor of what people see. Included because every encoder
 *            benchmark reports it and you need it to read the literature.
 *   SSIM   — structural similarity. Compares local mean, variance and
 *            covariance in a sliding window, so it notices smearing and
 *            blocking that PSNR averages away.
 *   Butteraugli-lite — not Butteraugli. A two-scale, luma-weighted local
 *            contrast difference in OKLab, which tracks visible artefacts far
 *            better than PSNR at a hundredth of real Butteraugli's cost.
 *            Named honestly: it is an approximation, and slide `forge` says so.
 */

import { srgbToLinear, linearToXyz, xyzToOklab } from './color.js';

/** Peak signal-to-noise ratio in dB over 8-bit RGBA data. Alpha ignored. */
export function psnr(a, b) {
  if (a.length !== b.length) throw new Error('psnr: size mismatch');
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = a[i + c] - b[i + c];
      sum += d * d;
      n++;
    }
  }
  const mse = sum / n;
  if (mse === 0) return Infinity;
  return 10 * Math.log10((255 * 255) / mse);
}

/** Rec.601 luma from 8-bit RGB. What SSIM traditionally operates on. */
function lumaPlane(data, w, h) {
  const out = new Float32Array(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    out[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return out;
}

/**
 * Mean SSIM over 8x8 blocks, stride 4.
 *
 * The stride is a deliberate cost/accuracy trade: a full sliding window is
 * 16x the work for a third decimal place that never changes a decision. The
 * C1/C2 stabilisers are Wang et al.'s originals for an 8-bit range.
 */
export function ssim(a, b, w, h) {
  const A = lumaPlane(a, w, h);
  const B = lumaPlane(b, w, h);
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  const win = 8;
  const stride = 4;
  let total = 0;
  let count = 0;

  for (let y = 0; y + win <= h; y += stride) {
    for (let x = 0; x + win <= w; x += stride) {
      let ma = 0, mb = 0;
      for (let j = 0; j < win; j++) {
        for (let i = 0; i < win; i++) {
          const p = (y + j) * w + (x + i);
          ma += A[p];
          mb += B[p];
        }
      }
      const n = win * win;
      ma /= n;
      mb /= n;
      let va = 0, vb = 0, cov = 0;
      for (let j = 0; j < win; j++) {
        for (let i = 0; i < win; i++) {
          const p = (y + j) * w + (x + i);
          const da = A[p] - ma;
          const db = B[p] - mb;
          va += da * da;
          vb += db * db;
          cov += da * db;
        }
      }
      va /= n - 1;
      vb /= n - 1;
      cov /= n - 1;
      const s =
        ((2 * ma * mb + C1) * (2 * cov + C2)) /
        ((ma * ma + mb * mb + C1) * (va + vb + C2));
      total += s;
      count++;
    }
  }
  return count ? total / count : 1;
}

/**
 * Butteraugli-lite: max local perceptual error, in rough JND units.
 *
 * Method — for each 4x4 block, convert both images to OKLab, take the mean
 * Lab of the block, and measure both the flat colour difference and the
 * difference in local contrast (block standard deviation of L). Artefacts
 * that matter — ringing, blocking, banding — change local contrast even when
 * the mean is preserved, which is exactly the failure PSNR is blind to.
 *
 * Returns the 95th-percentile block error, not the mean: one badly mangled
 * face ruins an image that averages beautifully.
 */
export function butteraugliLite(a, b, w, h) {
  const toLab = (data) => {
    const lab = new Float32Array((w * h) * 3);
    for (let i = 0, p = 0; i < data.length; i += 4, p += 3) {
      const rgb = [
        srgbToLinear(data[i] / 255),
        srgbToLinear(data[i + 1] / 255),
        srgbToLinear(data[i + 2] / 255),
      ];
      const l = xyzToOklab(linearToXyz(rgb));
      lab[p] = l[0];
      lab[p + 1] = l[1];
      lab[p + 2] = l[2];
    }
    return lab;
  };
  const A = toLab(a);
  const B = toLab(b);
  const blk = 4;
  const errors = [];

  for (let y = 0; y + blk <= h; y += blk) {
    for (let x = 0; x + blk <= w; x += blk) {
      let aL = 0, aa = 0, ab = 0, bL = 0, ba = 0, bb = 0;
      const la = [];
      const lb = [];
      for (let j = 0; j < blk; j++) {
        for (let i = 0; i < blk; i++) {
          const p = ((y + j) * w + (x + i)) * 3;
          aL += A[p]; aa += A[p + 1]; ab += A[p + 2];
          bL += B[p]; ba += B[p + 1]; bb += B[p + 2];
          la.push(A[p]);
          lb.push(B[p]);
        }
      }
      const n = blk * blk;
      aL /= n; aa /= n; ab /= n;
      bL /= n; ba /= n; bb /= n;

      // Flat difference, with a/b weighted up: the eye is more tolerant of a
      // lightness shift than of a hue shift at equal Euclidean distance.
      const flat = Math.hypot(aL - bL, (aa - ba) * 2, (ab - bb) * 2);

      const sd = (arr, m) =>
        Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length);
      const contrast = Math.abs(sd(la, aL) - sd(lb, bL));

      // Calibration constant.
      //
      // 45 is not arbitrary and is not derived: it was fitted by encoding a
      // reference frame to JPEG across seven quality settings and choosing the
      // scale that puts q90 at 1.0, matching the Butteraugli convention where
      // 1.0 is "just noticeable". The measured ladder is recorded in
      // openspec/changes/concepts/NOTES.md.
      //
      // This makes the number comparable across images in THIS applet. It does
      // not make it comparable to real Butteraugli, which this is not.
      errors.push((flat + contrast * 1.5) * 45);
    }
  }
  if (!errors.length) return 0;
  errors.sort((x, y) => x - y);
  return errors[Math.floor(errors.length * 0.95)];
}

/**
 * Bytes per visible quality: the actual objective function of an image budget.
 * Lower is better. A file that halves in size for a 0.1 JND cost beats one
 * that shaves 5% for the same cost, and this number says so in one figure.
 */
export function efficiency(bytes, jnd) {
  return bytes * (1 + Math.max(0, jnd));
}

/**
 * Find the knee of a bytes-vs-quality curve: the last point before returns
 * stop paying. Implemented as maximum distance from the chord joining the
 * first and last samples — the standard "elbow" construction, three lines,
 * no library.
 *
 * @param points [{q, bytes, jnd}] sorted by ascending quality
 */
export function knee(points) {
  if (points.length < 3) return points[points.length - 1] ?? null;
  const x = points.map((p) => p.bytes);
  const y = points.map((p) => p.jnd);
  const x0 = x[0], y0 = y[0];
  const x1 = x[x.length - 1], y1 = y[y.length - 1];
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  let best = -1;
  let bestI = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = Math.abs(dy * x[i] - dx * y[i] + x1 * y0 - y1 * x0) / len;
    if (d > best) {
      best = d;
      bestI = i;
    }
  }
  return points[bestI];
}
