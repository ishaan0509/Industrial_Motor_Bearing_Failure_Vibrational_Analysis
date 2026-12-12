// node test.mjs : the browser pipeline must match the Python reference on real recordings
import { readFileSync } from 'fs'; import { analyse, N } from './dsp.js';
const rd = p => readFileSync(new URL(p, import.meta.url)), man = JSON.parse(rd('../data/cwru.json')), ref = JSON.parse(rd('./ref.test.json'));
const b = rd('../data/cwru.bin'), all = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let worst = 0, bad = 0, t = performance.now();
for (const r of ref) {
  const m = man[r.i], o = analyse(Array.from(all.subarray(m.offset + r.w * N, m.offset + (r.w + 1) * N), v => v * m.scale), m.rpm);
  for (const [a, c] of [...['rms', 'kurtosis', 'crest', 'velocity', 'score', 'hi'].map(k => [o[k], r[k]]), ...Object.keys(r.rf).map(k => [o.rf[k], r.rf[k]]), ...r.bands.map((v, i) => [o.bands[i], v])]) worst = Math.max(worst, Math.abs(a - c) / Math.max(1e-3, Math.abs(c)));
  bad += o.fault !== r.fault;
}
console.log(`${ref.length} windows, worst relative difference ${worst.toExponential(2)}, fault mismatches ${bad}, ${((performance.now() - t) / ref.length).toFixed(1)} ms per window`);
if (worst > 1e-6 || bad) process.exit(1);
