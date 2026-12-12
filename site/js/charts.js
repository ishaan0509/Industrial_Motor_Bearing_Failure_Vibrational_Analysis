// Small canvas charts: line, with reference lines and a hover readout.
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const step = (span, n) => { const r = span / n, m = 10 ** Math.floor(Math.log10(r)); return m * [1, 2, 2.5, 5, 10].find(k => k * m >= r * .999); };
const fmt = v => Math.abs(v) < 1e-9 ? '0' : Math.abs(v) >= 100 ? v.toFixed(0) : +v.toFixed(2) + '';
export class LineChart {
  constructor(el, o) {
    this.o = { series: [], refsX: [], refsY: [], ...o }; this.el = el; el.classList.add('chart');
    this.c = document.createElement('canvas'); this.c.setAttribute('role', 'img'); this.c.setAttribute('aria-label', o.label || ''); this.tip = document.createElement('div'); this.tip.className = 'tip'; el.append(this.c, this.tip);
    new ResizeObserver(() => this.draw()).observe(el);
    el.addEventListener('pointermove', e => { this.hx = e.clientX - this.c.getBoundingClientRect().left; this.draw(); });
    el.addEventListener('pointerleave', () => { this.hx = null; this.tip.style.opacity = 0; this.draw(); });
  }
  set(o) { Object.assign(this.o, o); this.draw(); }
  draw() {
    const { series, refsX, refsY, xlabel, ylabel, xunit = '', yunit = '', markers } = this.o, W = this.el.clientWidth, H = this.el.clientHeight; if (!W || !H || !series.length) return;
    const dpr = Math.min(2, devicePixelRatio || 1), c = this.c, g = c.getContext('2d');
    if (c.width !== W * dpr || c.height !== H * dpr) { c.width = W * dpr; c.height = H * dpr; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.font = '12px system-ui, sans-serif';
    const xs = this.o.x, x0 = this.o.xmin ?? xs[0], x1 = this.o.xmax ?? xs[xs.length - 1]; let y0 = this.o.ymin, y1 = this.o.ymax;
    if (y1 == null) { y1 = 0; for (const s of series) for (const v of s.y) if (Math.abs(v) > y1) y1 = Math.abs(v); y1 = (y1 || 1) * 1.12; } if (y0 == null) y0 = -y1;
    const L = 46, R = 20, T = 18, B = xlabel ? 36 : 22, X = v => L + (v - x0) / (x1 - x0) * (W - L - R), Y = v => T + (y1 - v) / (y1 - y0) * (H - T - B);
    const grid = css('--grid'), mut = css('--muted'), ink = css('--ink');
    g.lineWidth = 1; g.textBaseline = 'middle'; g.textAlign = 'right'; g.fillStyle = mut;
    const sy = step(y1 - y0, H < 170 ? 3 : 5); for (let v = Math.ceil(y0 / sy) * sy; v <= y1 + 1e-9; v += sy) { g.strokeStyle = grid; g.beginPath(); g.moveTo(L, Math.round(Y(v)) + .5); g.lineTo(W - R, Math.round(Y(v)) + .5); g.stroke(); g.fillText(fmt(v), L - 7, Y(v)); }
    g.textAlign = 'center'; const sx = step(Math.abs(x1 - x0), Math.max(3, W / 90)), lo = Math.min(x0, x1), hi = Math.max(x0, x1); for (let v = Math.ceil(lo / sx - 1e-9) * sx; v <= hi + 1e-9; v += sx) g.fillText(fmt(v), X(v), H - B + 12);
    if (xlabel) g.fillText(xlabel, (L + W - R) / 2, H - 8); if (ylabel) { g.textAlign = 'left'; g.fillText(ylabel, 4, 7); }
    g.setLineDash([6, 4]); g.lineWidth = 1.5; g.strokeStyle = mut;
    for (const r of refsY) if (r.y > y0 && r.y < y1) { g.beginPath(); g.moveTo(L, Y(r.y)); g.lineTo(W - R, Y(r.y)); g.stroke(); }
    for (const r of refsX) if (r.x > lo && r.x < hi) { g.beginPath(); g.moveTo(X(r.x), T); g.lineTo(X(r.x), H - B); g.stroke(); }
    g.setLineDash([]); g.save(); g.beginPath(); g.rect(L - 7, T - 7, W - L - R + 14, H - T - B + 14); g.clip();
    for (const s of series) {
      g.strokeStyle = s.color; g.lineWidth = s.width || 2; g.lineJoin = 'round'; g.beginPath(); const n = s.y.length, px = W - L - R;
      if (n > px * 3) { const q = n / px; for (let p = 0; p < px; p++) { let a = Infinity, b = -Infinity; for (let i = Math.floor(p * q); i < (p + 1) * q && i < n; i++) { if (s.y[i] < a) a = s.y[i]; if (s.y[i] > b) b = s.y[i]; } g.lineTo(L + p, Y(b)); g.lineTo(L + p, Y(a)); } }
      else for (let i = 0; i < n; i++) g.lineTo(X(xs[i]), Y(s.y[i]));
      g.stroke(); if (markers) for (let i = 0; i < n; i++) { g.fillStyle = s.color; g.strokeStyle = css('--card'); g.beginPath(); g.arc(X(xs[i]), Y(s.y[i]), 5, 0, 7); g.fill(); g.stroke(); }
    }
    g.restore(); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = ink;
    const halo = (t, x, y) => { g.lineWidth = 4; g.strokeStyle = css('--card'); g.strokeText(t, x, y); g.fillText(t, x, y); };
    let used = []; for (const r of refsX) if (r.x > lo && r.x < hi && r.label) { const w = g.measureText(r.label).width, left = X(r.x) + w + 8 > W - R, x = left ? X(r.x) - w - 5 : X(r.x) + 5; let row = 0; while (used.some(u => u[2] === row && x < u[1] + 6 && x + w > u[0] - 6)) row++; used.push([x, x + w, row]); halo(r.label, x, T + 6 + row * 15); }
    g.fillStyle = mut; for (const r of refsY) if (r.y > y0 && r.y < y1) halo(r.label, r.right ? W - R - g.measureText(r.label).width - 2 : L + 5, Y(r.y) - 8);
    if (this.hx != null && this.hx >= L && this.hx <= W - R) {
      const v = x0 + (this.hx - L) / (W - L - R) * (x1 - x0); let i = 0, d = Infinity; for (let k = 0; k < xs.length; k++) { const e = Math.abs(xs[k] - v); if (e < d) { d = e; i = k; } }
      g.strokeStyle = mut; g.lineWidth = 1; g.beginPath(); g.moveTo(X(xs[i]) + .5, T); g.lineTo(X(xs[i]) + .5, H - B); g.stroke();
      this.tip.replaceChildren(Object.assign(document.createElement('div'), { className: 'tip-x', textContent: fmt(xs[i]) + ' ' + xunit }), ...series.map(s => { const r = document.createElement('div'), k = document.createElement('i'), b = document.createElement('b'); k.style.background = s.color; b.textContent = fmt(s.y[i]) + ' ' + yunit; r.append(k, b, ' ' + (s.name || '')); return r; }));
      const tw = this.tip.offsetWidth, tx = X(xs[i]) + 12; this.tip.style.transform = `translate(${tx + tw > W ? tx - tw - 24 : tx}px, ${T + 22}px)`; this.tip.style.opacity = 1;
    }
  }
}
export function legend(el, items) { el.className = 'legend'; el.replaceChildren(...items.map(([n, c]) => { const s = document.createElement('span'), i = document.createElement('i'); i.style.background = c; s.append(i, n); return s; })); }
export function bars(el, rows, { max = 100, unit = '%', color = 'var(--orange)', ref } = {}) {
  el.className = 'bars'; el.replaceChildren(...rows.map(r => {
    const d = document.createElement('div'), n = document.createElement('span'), t = document.createElement('div'), b = document.createElement('i'), v = document.createElement('b');
    n.textContent = r.name; b.style.width = Math.max(0, Math.min(100, 100 * r.value / max)) + '%'; b.style.background = r.color || color; t.append(b); if (ref) { const k = document.createElement('u'); k.style.left = 100 * ref / max + '%'; t.append(k); } v.textContent = r.text ?? Math.round(r.value) + unit; d.append(n, t, v); d.title = r.title || `${r.name}: ${v.textContent}`; return d;
  }));
}
