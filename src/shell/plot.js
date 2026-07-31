/**
 * PLOT — a 120-line chart primitive, canvas only.
 *
 * Every curve in this applet is a function sampled across a range, drawn once
 * per parameter change. That is the entire requirement, and it does not need a
 * charting library — it needs correct device-pixel handling, two scale
 * functions, and crisp hairlines.
 *
 * The three things a hand-rolled canvas chart usually gets wrong, handled here:
 *
 *   1. **Device pixel ratio.** The backing store is sized in device pixels and
 *      the context is scaled once, so all drawing code works in CSS pixels and
 *      text stays sharp on a Retina panel.
 *   2. **Hairline alignment.** A 1px line drawn at an integer coordinate
 *      straddles two device rows and renders as a 2px blur. Every axis line
 *      here is snapped to a half pixel.
 *   3. **Resize.** A canvas in a flex container has no intrinsic size, so it
 *      must be measured after layout. A ResizeObserver does that without a
 *      window listener that fires for unrelated reasons.
 */

/** Colour ramp for series. Monochrome by default; the accent marks the subject. */
const SERIES = ['#5cc8ff', '#f2f2f5', '#9d9da6', '#ffb454', '#ff6b6b', '#61616b'];

class Plot {
  constructor(canvas, opts = {}) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.pad = { l: 38, r: 10, t: 10, b: 22, ...(opts.pad || {}) };
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this._redraw = opts.draw || (() => {});
    this._hover = null;

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(canvas.parentElement || canvas);

    if (opts.hover) {
      canvas.style.cursor = 'crosshair';
      canvas.addEventListener('pointermove', (e) => {
        const r = canvas.getBoundingClientRect();
        this._hover = { px: e.clientX - r.left, py: e.clientY - r.top };
        this.render();
      });
      canvas.addEventListener('pointerleave', () => {
        this._hover = null;
        this.render();
      });
    }
    this.resize();
  }

  destroy() {
    this._ro.disconnect();
  }

  resize() {
    const rect = this.c.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.c.width = Math.round(w * dpr);
    this.c.height = Math.round(h * dpr);
    this.render();
  }

  render() {
    if (!this.w || !this.h) return;
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    this._redraw(this);
  }

  /** Inner plot rectangle, in CSS pixels. */
  get box() {
    return {
      x: this.pad.l,
      y: this.pad.t,
      w: Math.max(1, this.w - this.pad.l - this.pad.r),
      h: Math.max(1, this.h - this.pad.t - this.pad.b),
    };
  }

  /** Establish the data-space -> pixel mapping for subsequent calls. */
  scales(s) {
    this.s = {
      xmin: 0, xmax: 1, ymin: 0, ymax: 1, xlog: false, ylog: false, ...s,
    };
    return this;
  }

  X(v) {
    const s = this.s;
    const b = this.box;
    const t = s.xlog
      ? (Math.log10(Math.max(v, 1e-12)) - Math.log10(s.xmin)) / (Math.log10(s.xmax) - Math.log10(s.xmin))
      : (v - s.xmin) / (s.xmax - s.xmin);
    return b.x + t * b.w;
  }

  Y(v) {
    const s = this.s;
    const b = this.box;
    const t = s.ylog
      ? (Math.log10(Math.max(v, 1e-12)) - Math.log10(s.ymin)) / (Math.log10(s.ymax) - Math.log10(s.ymin))
      : (v - s.ymin) / (s.ymax - s.ymin);
    return b.y + b.h - t * b.h;
  }

  /** Inverse of X, for hover readouts. */
  invX(px) {
    const s = this.s;
    const b = this.box;
    const t = (px - b.x) / b.w;
    return s.xlog
      ? Math.pow(10, Math.log10(s.xmin) + t * (Math.log10(s.xmax) - Math.log10(s.xmin)))
      : s.xmin + t * (s.xmax - s.xmin);
  }

  get hover() {
    if (!this._hover) return null;
    const b = this.box;
    const { px, py } = this._hover;
    if (px < b.x - 4 || px > b.x + b.w + 4 || py < b.y - 4 || py > b.y + b.h + 4) return null;
    return { px, py, x: this.invX(px) };
  }

  /** Snap to a half pixel so a 1px stroke lands on one device row. */
  static crisp(v) {
    return Math.round(v) + 0.5;
  }

  grid({ xticks = [], yticks = [], xfmt = String, yfmt = String, xlabel, ylabel } = {}) {
    const g = this.g;
    const b = this.box;
    g.save();
    g.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    g.textBaseline = 'middle';

    g.strokeStyle = 'rgba(255,255,255,0.055)';
    g.lineWidth = 1;
    g.beginPath();
    for (const t of xticks) {
      const x = Plot.crisp(this.X(t));
      g.moveTo(x, b.y);
      g.lineTo(x, b.y + b.h);
    }
    for (const t of yticks) {
      const y = Plot.crisp(this.Y(t));
      g.moveTo(b.x, y);
      g.lineTo(b.x + b.w, y);
    }
    g.stroke();

    g.fillStyle = '#61616b';
    g.textAlign = 'center';
    for (const t of xticks) g.fillText(xfmt(t), this.X(t), b.y + b.h + 11);
    g.textAlign = 'right';
    for (const t of yticks) g.fillText(yfmt(t), b.x - 6, this.Y(t));

    if (xlabel) {
      g.fillStyle = '#3d3d45';
      g.textAlign = 'right';
      g.fillText(xlabel, b.x + b.w, b.y + b.h + 11);
    }
    if (ylabel) {
      g.fillStyle = '#3d3d45';
      g.textAlign = 'left';
      g.fillText(ylabel, b.x - 32, b.y + 4);
    }
    g.restore();
    return this;
  }

  /** Plot a function of x across the visible range. */
  fn(f, { color = SERIES[0], width = 1.5, samples = 0, dash = null, clip = true } = {}) {
    const b = this.box;
    const n = samples || Math.max(64, Math.round(b.w));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = this.s.xlog
        ? Math.pow(10, Math.log10(this.s.xmin) + t * (Math.log10(this.s.xmax) - Math.log10(this.s.xmin)))
        : this.s.xmin + t * (this.s.xmax - this.s.xmin);
      pts.push([x, f(x)]);
    }
    return this.line(pts, { color, width, dash, clip });
  }

  line(points, { color = SERIES[0], width = 1.5, dash = null, clip = true, close = false, fill = null } = {}) {
    const g = this.g;
    const b = this.box;
    g.save();
    if (clip) {
      g.beginPath();
      g.rect(b.x - 1, b.y - 1, b.w + 2, b.h + 2);
      g.clip();
    }
    g.beginPath();
    let started = false;
    for (const [px, py] of points) {
      if (!isFinite(px) || !isFinite(py)) {
        started = false;
        continue;
      }
      const X = this.X(px);
      const Y = this.Y(py);
      if (!started) {
        g.moveTo(X, Y);
        started = true;
      } else g.lineTo(X, Y);
    }
    if (close) g.closePath();
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (width > 0) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      if (dash) g.setLineDash(dash);
      g.stroke();
    }
    g.restore();
    return this;
  }

  dots(points, { color = SERIES[0], r = 2.5, ring = false } = {}) {
    const g = this.g;
    g.save();
    for (const [px, py] of points) {
      g.beginPath();
      g.arc(this.X(px), this.Y(py), r, 0, Math.PI * 2);
      if (ring) {
        g.strokeStyle = color;
        g.lineWidth = 1.5;
        g.stroke();
      } else {
        g.fillStyle = color;
        g.fill();
      }
    }
    g.restore();
    return this;
  }

  vline(x, { color = 'rgba(255,255,255,0.22)', dash = [2, 3], label = null } = {}) {
    const g = this.g;
    const b = this.box;
    const X = Plot.crisp(this.X(x));
    g.save();
    g.strokeStyle = color;
    g.lineWidth = 1;
    if (dash) g.setLineDash(dash);
    g.beginPath();
    g.moveTo(X, b.y);
    g.lineTo(X, b.y + b.h);
    g.stroke();
    if (label) {
      g.setLineDash([]);
      g.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
      g.fillStyle = color;
      g.textAlign = X > b.x + b.w - 44 ? 'right' : 'left';
      g.fillText(label, X + (X > b.x + b.w - 44 ? -4 : 4), b.y + 8);
    }
    g.restore();
    return this;
  }

  text(str, px, py, { color = '#9d9da6', align = 'left', size = 10, mono = true, baseline = 'middle' } = {}) {
    const g = this.g;
    g.save();
    g.font = `${size}px ${mono ? 'ui-monospace, SFMono-Regular, Menlo, monospace' : '-apple-system, system-ui, sans-serif'}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = baseline;
    g.fillText(str, px, py);
    g.restore();
    return this;
  }

  /** The plot border. Drawn last so series never overlap it. */
  frame(color = 'rgba(255,255,255,0.09)') {
    const g = this.g;
    const b = this.box;
    g.save();
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.strokeRect(Plot.crisp(b.x), Plot.crisp(b.y), Math.round(b.w), Math.round(b.h));
    g.restore();
    return this;
  }
}

/** Nice round tick values covering [min,max] with about `count` steps. */
function ticks(min, max, count = 5) {
  const span = max - min;
  if (span <= 0) return [min];
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm >= 7.5 ? 10 : norm >= 3.5 ? 5 : norm >= 1.5 ? 2 : 1) * mag;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) {
    out.push(+v.toPrecision(12));
  }
  return out;
}

/** Decade ticks for a log axis. */
function logTicks(min, max) {
  const out = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    const v = Math.pow(10, e);
    if (v >= min * 0.999 && v <= max * 1.001) out.push(v);
  }
  return out;
}
