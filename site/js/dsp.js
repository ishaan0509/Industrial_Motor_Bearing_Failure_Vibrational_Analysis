// 8-stage bearing pipeline. Same steps as python/bearing_dsp.py; checked by test.mjs.
export const FAULTS = ['BPFO', 'BPFI', 'BSF', 'FTF'];
export const FAULT_NAMES = { BPFO: 'Outer race', BPFI: 'Inner race', BSF: 'Ball', FTF: 'Cage' };
export const ISO = [1.4, 2.8, 4.5], G = 9806.65, FS = 12000, N = 4096;
export const BEARING = { n: 9, d: 7.94, D: 39.04, angle: 0 };

export function freqs(rpm, b = BEARING) {
  const fr = rpm / 60, g = b.d / b.D * Math.cos(b.angle * Math.PI / 180);
  return { fr, BPFO: b.n / 2 * fr * (1 - g), BPFI: b.n / 2 * fr * (1 + g), BSF: b.D / (2 * b.d) * fr * (1 - g * g), FTF: fr / 2 * (1 - g) };
}

const tw = {};
export function fft(re, im, inv = false) { // in place, power of two
  const n = re.length, t = tw[n] ??= Array.from({ length: n / 2 }, (_, i) => [Math.cos(2 * Math.PI * i / n), Math.sin(2 * Math.PI * i / n)]);
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let s = 2; s <= n; s <<= 1) for (let i = 0, h = s >> 1, q = n / s; i < n; i += s) for (let k = 0; k < h; k++) {
    const [c, sn] = t[k * q], w = inv ? sn : -sn, a = i + k, b = a + h;
    const xr = re[b] * c - im[b] * w, xi = re[b] * w + im[b] * c;
    re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

const mean = x => { let s = 0; for (const v of x) s += v; return s / x.length; };
const centre = x => { const m = mean(x); return Float64Array.from(x, v => v - m); };
const hann = (i, n) => .5 - .5 * Math.cos(2 * Math.PI * i / (n - 1));
export function kurtosis(x) {
  const m = mean(x); let a = 0, b = 0;
  for (const v of x) { const q = (v - m) ** 2; a += q; b += q * q; }
  a /= x.length; return b / x.length / (a * a + 1e-30) - 3;
}
export function spectrum(x) { // single-sided amplitude, Hann window
  const n = x.length, m = mean(x), re = new Float64Array(n), im = new Float64Array(n); let ws = 0;
  for (let i = 0; i < n; i++) { const w = hann(i, n); ws += w; re[i] = (x[i] - m) * w; }
  fft(re, im); return Float64Array.from({ length: n / 2 + 1 }, (_, i) => 2 / ws * Math.hypot(re[i], im[i]));
}
function velocity(mag, fs, n) { // undo the Hann amplitude scaling, integrate 10-1000 Hz
  let ws = 0, w2 = 0, p = 0; for (let i = 0; i < n; i++) { const w = hann(i, n); ws += w; w2 += w * w; }
  for (let i = 1; i < mag.length; i++) { const f = i * fs / n; if (f >= 10 && f <= 1000) p += (mag[i] * ws / 2 * G / (2 * Math.PI * f)) ** 2; }
  return Math.sqrt(2 * p / (n * w2));
}
export const zone = v => 'ABCD'[ISO.filter(z => v > z).length];
export function subBands(fs) {
  const lo = Math.min(500, fs / 24), hi = .95 * fs / 2, s = (hi - lo) / 4;
  return [0, 1, 2, 3].map(i => [lo + i * s, lo + (i + 1) * s]);
}

// 2nd-order Butterworth band-pass as two biquads (bilinear transform)
const C = { mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], div: (a, b) => { const d = b[0] ** 2 + b[1] ** 2; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
  sqrt: a => { const r = Math.hypot(...a), x = Math.sqrt((r + a[0]) / 2), y = Math.sqrt((r - a[0]) / 2); return [x, a[1] < 0 ? -y : y]; } };
const sosCache = {};
export function butter(lo, hi, fs) {
  return sosCache[[lo, hi, fs]] ??= (() => {
    const w = f => 2 * fs * Math.tan(Math.PI * f / fs), a = w(lo), b = w(hi), bw = b - a, w0 = a * b, K = 2 * fs;
    const p = [-Math.SQRT1_2 * bw / 2, Math.SQRT1_2 * bw / 2], r = C.sqrt([p[0] ** 2 - p[1] ** 2 - w0, 2 * p[0] * p[1]]);
    const secs = [[p[0] + r[0], p[1] + r[1]], [p[0] - r[0], p[1] - r[1]]].map(q => {
      const z = C.div([K + q[0], q[1]], [K - q[0], -q[1]]); return [1, 0, -1, -2 * z[0], z[0] ** 2 + z[1] ** 2];
    });
    const c = 2 * Math.PI * Math.sqrt(a * b) / (2 * Math.PI), th = 2 * Math.atan(c / K), e = k => [Math.cos(k * th), -Math.sin(k * th)]; let g = 1;
    for (const s of secs) {
      const num = [s[0] + s[1] * e(1)[0] + s[2] * e(2)[0], s[1] * e(1)[1] + s[2] * e(2)[1]], den = [1 + s[3] * e(1)[0] + s[4] * e(2)[0], s[3] * e(1)[1] + s[4] * e(2)[1]];
      g *= Math.hypot(...num) / Math.hypot(...den);
    }
    for (let i = 0; i < 3; i++) secs[0][i] /= g;
    return secs;
  })();
}
function sosfilt(secs, x) { // starts each section in steady state for x[0], as scipy.sosfilt_zi does
  let y = Float64Array.from(x), lvl = x[0];
  for (const [b0, b1, b2, a1, a2] of secs) {
    const dc = (b0 + b1 + b2) / (1 + a1 + a2), o = lvl * dc; let z2 = b2 * lvl - a2 * o, z1 = b1 * lvl - a1 * o + z2; lvl = o;
    for (let i = 0; i < y.length; i++) { const v = y[i], u = b0 * v + z1; z1 = b1 * v - a1 * u + z2; z2 = b2 * v - a2 * u; y[i] = u; }
  }
  return y;
}
export function bandpass(x, fs, [lo, hi]) { // zero phase: forward and backward with odd padding
  const s = butter(lo, hi, fs), n = x.length, p = 15, e = new Float64Array(n + 2 * p);
  for (let i = 0; i < p; i++) { e[i] = 2 * x[0] - x[p - i]; e[n + p + i] = 2 * x[n - 1] - x[n - 2 - i]; }
  e.set(x, p); return sosfilt(s, sosfilt(s, e).reverse()).reverse().slice(p, n + p);
}
export function envelope(y) { // |analytic signal| by FFT Hilbert transform, mean removed
  const n = y.length, re = Float64Array.from(y), im = new Float64Array(n); fft(re, im);
  for (let i = 1; i < n / 2; i++) { re[i] *= 2; im[i] *= 2; } for (let i = n / 2 + 1; i < n; i++) re[i] = im[i] = 0;
  fft(re, im, true); return centre(re.map((v, i) => Math.hypot(v, im[i])));
}
export function faultRatio(m, df, target) { // Rf = Mf / (PN + eps)
  const tol = Math.max(1.5 * df, .02 * target), ring = []; let best = -1, at = target;
  for (let i = 0; i < m.length; i++) {
    const f = i * df, d = Math.abs(f - target); if (d > tol + 12 * df) { if (f > target) break; continue; }
    if (d <= tol) { if (m[i] > best) { best = m[i]; at = f; } } else if (f > 1.5 * df) ring.push(m[i]);
  }
  if (best < 0 || ring.length < 4) return { rf: 0, hz: target };
  ring.sort((a, b) => a - b); const h = ring.length >> 1, med = ring.length % 2 ? ring[h] : (ring[h - 1] + ring[h]) / 2;
  return { rf: best / (med + 1e-12), hz: at };
}
const clip = (v, a, b) => Math.min(b, Math.max(a, v));
export function healthIndex(rf, k, v) {
  let hi = 100 - (rf <= 3 ? 20 * (rf / 3) ** 2 : 20 + 25 * Math.min(Math.log10(rf / 3), 1)) - (rf >= 3 ? 12 * clip(k / 6, 0, 1) : 0) - 45 * clip((v - 1.4) / 3.1, 0, 1);
  if (v > ISO[2]) hi = Math.min(hi, 39); return clip(hi, 0, 100);
}
export const grade = hi => hi >= 80 ? 'Normal' : hi >= 60 ? 'Watch' : hi >= 40 ? 'Warning' : 'Critical';

export function analyse(sig, rpm, fs = FS, b = BEARING) {
  const x = centre(sig), n = x.length, df = fs / n; let e = 0, pk = 0;       // 1
  for (const v of x) { e += v * v; pk = Math.max(pk, Math.abs(v)); } const rms = Math.sqrt(e / n);
  const raw = spectrum(x), vel = velocity(raw, fs, n);                         // 2
  const edges = subBands(fs), ys = edges.map(q => bandpass(x, fs, q)), bands = ys.map(kurtosis); // 3, 4
  const bi = bands.indexOf(Math.max(...bands)), env = envelope(ys[bi]);        // 5
  const es = spectrum(env), ff = freqs(rpm, b), rf = {}, hz = {};              // 6
  for (const k of FAULTS) { const r = faultRatio(es, df, ff[k]); rf[k] = r.rf; hz[k] = r.hz; }
  const fault = FAULTS.reduce((a, k) => rf[k] > rf[a] ? k : a), score = rf[fault], k = kurtosis(x); // 7
  return { x, raw, y: ys[bi], env, es, df, ff, rf, hz, fault, score, rms, kurtosis: k, crest: pk / (rms + 1e-12), velocity: vel, zone: zone(vel), edges, bands, band: bi, hi: healthIndex(score, k, vel) };
}

export class AlertMachine { // stage 8: same fault in 3 of the last 5 windows
  constructor(cutoff = 3) { this.cutoff = cutoff; this.reset(); }
  reset() { this.hist = []; this.state = 'Normal'; this.fault = null; this.hi = 100; }
  update(r, starting = false) {
    if (starting) return this.state;
    this.hist = [...this.hist, r].slice(-5);
    const med = a => { a = [...a].sort((p, q) => p - q); const h = a.length >> 1; return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2; };
    const hits = this.hist.filter(h => h.score >= this.cutoff), cnt = k => hits.filter(h => h.fault === k).length;
    const top = FAULTS.reduce((a, k) => cnt(k) > cnt(a) ? k : a), same = hits.filter(h => h.fault === top), conf = same.length >= 3;
    this.hi = med(this.hist.map(h => h.hi));
    if (this.hist.filter(h => h.zone === 'D').length >= 3) { this.state = 'Critical'; this.fault = conf ? top : null; }
    else if (conf) { this.hi = Math.min(79.9, med(same.map(h => h.hi))); this.state = grade(this.hi); this.fault = top; }
    else { this.state = 'Normal'; this.fault = null; }
    return this.state;
  }
}
