// Streaming motor vibration in g. Same model as python/synth.py.
import { freqs } from './dsp.js';
export function randn() { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); }
export class Motor {
  constructor() { this.turn = 0; this.pass = 0; this.t = 0; this.y1 = this.y2 = 0; this.next = 1; }
  // severity: impact peak in g, wear: extra shake from late damage, shake: start-up torque ripple
  window(n, fs, { rpm = 1797, fault = null, severity = 0, wear = 0, noise = .05, rpmEnd = rpm, shake = 0, shakeEnd = shake }) {
    const x = new Float64Array(n), r = Math.exp(-900 / fs), w = 2 * Math.PI * 3200 / fs, c1 = 2 * r * Math.cos(w), c2 = r * r, g = r * Math.sin(w), u = freqs(1), f = fault ? u[fault] : 0;
    let p = 0;
    for (let i = 0; i < n; i++) {
      const k = i / n, sp = rpm + (rpmEnd - rpm) * k, sh = shake + (shakeEnd - shake) * k, a = 2 * Math.PI * this.turn;
      this.turn += sp / 60 / fs; this.pass += sp * f / fs; this.t += 1 / fs;
      const y = c1 * this.y1 - c2 * this.y2 + g * p; this.y2 = this.y1; this.y1 = y; p = 0;
      if (f && this.pass >= this.next) {
        const mod = fault === 'BPFI' ? .55 + .45 * Math.cos(2 * Math.PI * this.turn) : fault === 'BSF' ? .6 + .4 * Math.cos(2 * Math.PI * this.turn * u.FTF / u.fr) : 1;
        p = mod * (1 + .1 * randn()); this.next = Math.floor(this.pass) + 1 + .01 * randn();
      }
      const m = 2 * Math.PI * 100 * this.t;
      x[i] = (.012 + wear) * (sp / 1797) ** 2 * Math.sin(a) + (.008 + .6 * wear) * (sp / 1797) ** 2 * Math.sin(2 * a + .7) + (sp > 5 ? .015 + sh : 0) * Math.sin(m) + severity * y + noise * (sp > 5 ? 1 : .1) * randn();
    }
    return x;
  }
  setFault() { this.pass = 0; this.next = 1; }
}
