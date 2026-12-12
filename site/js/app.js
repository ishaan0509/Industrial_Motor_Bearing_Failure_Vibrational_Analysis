import { analyse, AlertMachine, FAULTS, FAULT_NAMES, FS, N, freqs, grade } from './dsp.js';
import { Motor, randn } from './synth.js';
import { LineChart, bars } from './charts.js';
import { proofView, methodView } from './pages.js';
const $ = id => document.getElementById(id), num = (v, d = 1) => v.toFixed(d).replace(/^-(0\.?0*)$/, '$1'), rnd = a => a[Math.floor(Math.random() * a.length)];
const SNR = [null, 10, 5, 0, -5, -10], TICK = N / FS * 1000;
const STATES = { Normal: ['--good', 'M12 2a10 10 0 100 20 10 10 0 000-20zm-1.6 14.6L5.8 12l1.6-1.6 3 3 6.2-6.2L18.200 8.800z'], Watch: ['--warn', 'M12 4.500C6 4.500 1.700 12 1.700 12S6 19.500 12 19.500 22.300 12 22.300 12 18 4.500 12 4.500zm0 12a4.500 4.500 0 110-9 4.500 4.500 0 010 9z'], Warning: ['--serious', 'M12 2L1 21h22zm-1.200 7h2.400v6h-2.400zm0 7.500h2.400V19h-2.400z'], Critical: ['--crit', 'M8 2h8l6 6v8l-6 6H8l-6-6V8zm-.600 3.900L5.900 7.400 10.500 12l-4.600 4.600 1.500 1.500L12 13.500l4.600 4.600 1.500-1.500L13.500 12l4.600-4.600-1.500-1.500L12 10.500z'] };
const icon = s => { const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('class', 'ic'); v.style.fill = `var(${STATES[s][0]})`; p.setAttribute('d', STATES[s][1]); v.append(p); return v; };

const S = { source: 'sim', fault: null, sev: 30, size: 0.007, rpm: 1797, snr: 0, start: 0, tripped: false, hidden: null, win: 0, hi: [], last: null, score: [0, 0] };
let motor = new Motor(), alarm = new AlertMachine(), scene = null, real = null, rafT = 0;
const damage = v => ({ severity: .04 + .95 * (v / 100) ** 1.5, wear: .24 * Math.max(0, (v - 70) / 30) ** 2 });

async function loadReal() {
  if (real) return real; const [m, b] = await Promise.all([fetch('data/cwru.json').then(r => r.json()), fetch('data/cwru.bin').then(r => r.arrayBuffer())]);
  return real = { m, d: new Int16Array(b) };
}
const recording = () => real.m.find(r => r.fault === ({ BPFO: 'Outer', BPFI: 'Inner', BSF: 'Ball' }[S.fault] || 'Healthy') && (!S.fault || r.sev === S.size));
function addNoise(x, snr) { if (snr == null) return x; let e = 0; for (const v of x) e += v * v; const s = Math.sqrt(e / x.length) * 10 ** (-snr / 20); return x.map(v => v + s * randn()); }

function nextWindow() {
  const h = S.hidden;
  if (!h && S.source === 'real' && real) { const r = recording(), k = S.win % (r.n / N) | 0, o = r.offset + k * N; return { x: addNoise(Float64Array.from(real.d.subarray(o, o + N), v => v * r.scale), SNR[S.snr]), rpm: r.rpm }; }
  const st = S.start > 0, RUN = 6, k0 = st ? (RUN - S.start) / RUN : 1, k1 = st ? (RUN - S.start + 1) / RUN : 1, c = h || { fault: S.fault, sev: S.sev, snr: S.snr, rpm: S.rpm };
  const on = !S.tripped, x = motor.window(N, FS, { rpm: on ? c.rpm * Math.max(.02, k0) : 0, rpmEnd: on ? c.rpm * k1 : 0, fault: on ? c.fault : null, ...(c.fault && on ? damage(c.sev) : {}), shake: st ? .55 * Math.sqrt(1 - k0) : 0, shakeEnd: st ? .55 * Math.sqrt(1 - k1) : 0 });
  return { x: addNoise(x, SNR[c.snr]), rpm: c.rpm * (k0 + k1) / 2 };
}

function step() {
  const { x, rpm } = nextWindow(), t = performance.now(), q = 16 / 32768, r = analyse(x.map(v => Math.round(v / q) * q), rpm); S.ms = performance.now() - t; r.rpm = rpm; S.last = r; S.win++;
  const starting = S.start > 0 && !(S.source === 'real' && !S.hidden); if (starting) S.start--;
  if (!S.tripped) { alarm.update(r, starting); S.hi = [...S.hi, alarm.hi].slice(-180); if (alarm.state === 'Critical' && !starting && (S.source === 'sim' || S.hidden)) { S.tripped = true; S.at = r; } }
  S.starting = starting; render(r); if (S.hidden) judge();
}
function reset(run = false) { alarm = new AlertMachine(); S.tripped = false; S.start = run ? 6 : 0; S.win = 0; motor.setFault(); if (scene) { scene.setFault(S.hidden ? null : S.fault, S.source === 'real' ? S.size / .021 : S.sev / 100); scene.speed = (S.hidden ? 1797 : S.source === 'real' ? 1797 : S.rpm) / 1797; } }

const charts = {}; const col = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function initCharts() {
  const hz = { xlabel: 'Frequency (Hz)', xunit: 'Hz', yunit: 'mg', ylabel: 'mg', ymin: 0 };
  charts.raw = new LineChart($('c-raw'), { ...hz, label: 'Raw FFT up to 500 Hz' }); charts.env = new LineChart($('c-env'), { ...hz, label: 'Envelope spectrum up to 500 Hz' });
  charts.sig = new LineChart($('c-sig'), { label: 'Vibration signal', xunit: 'ms', yunit: 'g', ylabel: 'g', xlabel: 'Time (ms)' }); charts.flt = new LineChart($('c-flt'), { label: 'Filtered signal and envelope', xunit: 'ms', yunit: 'g', ylabel: 'g', xlabel: 'Time (ms)' });
  charts.hi = new LineChart($('c-hi'), { label: 'Health Index trend', xunit: 's', ymin: 0, ymax: 105, xmin: -61, xmax: 0, xlabel: 'Seconds ago', refsY: [{ y: 80, label: 'Watch' }, { y: 40, label: 'Critical' }] });
}
let packetKey = '', lastPacket = 0, sent = [];
function render(r) {
  const st = S.tripped ? 'Critical' : alarm.state, f = alarm.fault, warm = alarm.hist.length < 3;
  $('state-name').textContent = S.starting ? 'Starting' : st; $('state-icon').setAttribute('d', STATES[st][1]); $('state').style.setProperty('--sc', `var(${STATES[st][0]})`);
  $('state-text').textContent = S.tripped ? `${f ? FAULT_NAMES[f] + ' damage is severe. ' : ''}The relay stopped the motor. Restart it to try again.` : S.starting ? 'Start-up shake is masked, so no alert can fire yet.' : warm ? 'Collecting the first windows.' : f ? `${FAULT_NAMES[f]} fault found at ${num(r.hz[f])} Hz. ${st === 'Critical' ? 'Stop the motor.' : st === 'Warning' ? 'Schedule a bearing change.' : 'Check again soon.'}` : 'No repeating impacts at any bearing frequency.';
  $('hi').textContent = Math.round(alarm.hi); $('hi-mark').style.left = alarm.hi + '%';
  const k = S.tripped ? S.at : r; $('k-rf').textContent = num(k.score); $('k-iso').textContent = `Zone ${k.zone}`; $('k-vel').textContent = num(k.velocity, 2) + ' mm/s'; $('k-kur').textContent = num(k.kurtosis); $('k-cf').textContent = num(k.crest); $('k-rms').textContent = num(k.rms, 2) + ' g';
  const actual = S.fault ? `${FAULT_NAMES[S.fault]}, ${S.source === 'real' ? S.size.toFixed(3) + '″ defect' : S.sev + '% damage'}` : 'Healthy', right = (f || null) === S.fault;
  $('truth').textContent = S.hidden ? 'Actual condition is hidden.' : `Actual condition: ${actual}. ` + (S.tripped ? 'Readings are from the moment it tripped.' : S.starting || warm ? '' : right ? 'The monitor is right.' : S.fault && !f ? (S.source === 'real' && (S.fault === 'BSF' || S.size === .014) ? 'Missed: this recording is a known hard case.' : 'Not detected at this level.') : 'The monitor is wrong.');
  // node
  $('n-sens').textContent = `${num(FS / 1000, 0)} kHz, ${N} samples`; $('n-mcu').textContent = `${num(S.ms, 0)} ms per ${num(TICK, 0)} ms window here`; const led = document.createElement('span'); led.className = 'led'; led.style.background = `var(${STATES[st][0]})`; $('n-led').replaceChildren(led, { Normal: 'Green', Watch: 'Amber', Warning: 'Orange', Critical: 'Red' }[st]); $('n-rel').textContent = S.tripped ? 'Open, motor stopped' : 'Closed, motor running';
  const now = Date.now(), key = st + f; if (key !== packetKey || now - lastPacket > 10000) { packetKey = key; lastPacket = now; const p = JSON.stringify({ id: 'M01', t: Math.floor(now / 1000), hi: Math.round(alarm.hi), st: st.toUpperCase(), flt: f || 'NONE', rf: +num(k.score), v: +num(k.velocity, 2), z: k.zone, k: +num(k.kurtosis), cf: +num(k.crest) }); $('packet').textContent = p; $('n-up').textContent = `One ${p.length}-byte packet every 10 s and on change, about ${(p.length * 6 / 1000).toFixed(1)} KB/min. Raw 3-axis data would be 9,600 KB/min.`; }
  if (scene) { scene.setState(st); scene.speed = S.tripped ? 0 : (S.starting ? r.rpm : (S.source === 'real' || S.hidden) ? 1797 : S.rpm) / 1797; }
  // charts
  const m = Math.floor(500 / r.df) + 1, x = Array.from({ length: m }, (_, i) => i * r.df), mg = a => Array.from(a.subarray(0, m), v => v * 1000), show = S.hidden ? f : S.fault || f, refs = (show ? [show] : ['BPFO', 'BPFI']).map(k => ({ x: r.ff[k], label: `${k} ${num(r.ff[k])} Hz` }));
  charts.raw.set({ x, refsX: refs, series: [{ color: col('--blue'), y: mg(r.raw) }] }); charts.env.set({ x, refsX: refs, series: [{ color: col('--orange'), y: mg(r.es) }] });
  const L = 720, t = Array.from({ length: L }, (_, i) => i / FS * 1000), cut = a => Array.from(a.subarray(0, L)), off = r.env.reduce((a, v) => Math.min(a, v), 0);
  charts.sig.set({ x: t, series: [{ color: col('--blue'), width: 1.2, y: cut(r.x) }] }); charts.flt.set({ x: t, series: [{ name: 'signal', color: '#6f7c8a', width: 1, y: cut(r.y) }, { name: 'envelope', color: col('--orange'), y: cut(r.env).map(v => v - off) }] });
  const bm = Math.max(1, ...r.bands); bars($('c-band'), r.bands.map((v, i) => ({ name: `${num(r.edges[i][0] / 1000)}–${num(r.edges[i][1] / 1000)} kHz`, value: Math.max(0, v), text: num(v), color: i === r.band ? 'var(--orange)' : '#5d5048', title: i === r.band ? 'Selected band' : 'Not selected' })), { max: bm });
  const rm = Math.max(10, ...FAULTS.map(k => r.rf[k])); bars($('c-rf'), FAULTS.map(k => ({ name: FAULT_NAMES[k], value: r.rf[k], text: num(r.rf[k]), color: r.rf[k] >= 3 ? 'var(--orange)' : '#5d5048' })), { max: rm, ref: 3 });
  $('c-votes').replaceChildren(...Array.from({ length: 5 }, (_, i) => { const h = alarm.hist[i], d = document.createElement('div'); if (!h) { d.textContent = 'Waiting'; return d; } const b = document.createElement('b'); b.textContent = num(h.score); d.append(b, h.score >= 3 ? FAULT_NAMES[h.fault] : 'Below cutoff'); d.className = h.score >= 3 ? 'on' : ''; return d; }));
  charts.hi.set({ x: S.hi.map((_, i) => (i - S.hi.length + 1) * TICK / 1000), series: [{ color: col('--orange'), y: S.hi }] });
  $('why').hidden = false; if (S.tripped) { $('why').textContent = 'The motor is stopped, so only sensor noise is left in these plots.'; return; } const iso = `ISO velocity is ${num(r.velocity, 2)} mm/s, Zone ${r.zone}`; $('why').textContent = f ? `${iso}. ${r.zone < 'C' ? 'A standard vibration check would pass this motor, but' : 'Damage now shows in overall vibration, and'} the envelope spectrum shows impacts repeating at the ${FAULT_NAMES[f].toLowerCase()} frequency.` : `${iso}. The envelope spectrum shows no peak standing clear of the noise at a bearing frequency.`;
}

// controls
const press = (id, v) => $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(v ?? '')));
function sync() {
  const R = S.source === 'real'; press('source', S.source); press('fault', S.fault); press('size', S.size.toFixed(3)); $('sev-wrap').hidden = R; $('size-wrap').hidden = !R || !S.fault; $('sev').disabled = !S.fault; $('sev-wrap').classList.toggle('off', !S.fault); $('rpm').disabled = R; $('rpm-wrap').classList.toggle('off', R); $('restart').hidden = R;
  $('sev').value = S.sev; $('rpm').value = S.rpm; $('snr').value = S.snr; $('sev-o').textContent = S.fault ? S.sev + '%' : 'none'; $('rpm-o').textContent = (R ? 1797 : S.rpm) + ' rpm'; $('snr-o').textContent = SNR[S.snr] == null ? 'none' : SNR[S.snr] + ' dB SNR'; $('prompt').textContent = S.hidden ? 'Fault hidden. Watch the diagnosis.' : S.fault ? `${FAULT_NAMES[S.fault]} cracked. Each flash is one impact.` : 'Click the outer race, inner race or a ball to crack it'; $('stage').classList.toggle('hid', !!S.hidden);
}
function setFault(f) { if (S.hidden) endGame(); S.fault = f || null; reset(); sync(); }
function seg(id, fn) { $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) fn(b.dataset.v); }); }
seg('source', async v => { if (S.hidden) endGame(); if (v === 'real') { try { await loadReal(); } catch { $('state-text').textContent = 'The recordings could not be loaded. Check the connection and try again.'; return; } } S.source = v; reset(); sync(); });
seg('fault', setFault); seg('size', v => { S.size = +v; reset(); sync(); });
$('sev').oninput = e => { S.sev = +e.target.value; if (scene) scene.setFault(S.fault, S.sev / 100); sync(); }; $('rpm').oninput = e => { S.rpm = +e.target.value; sync(); }; $('snr').oninput = e => { S.snr = +e.target.value; sync(); }; $('restart').onclick = () => { if (S.hidden) endGame(); if (S.fault && S.sev > 70 && S.tripped) S.sev = 50; reset(true); sync(); };

// hidden-fault game
function judge() { const g = S.hidden; if (S.win < 8 || g.done) return; g.done = true; const a = alarm.fault || null, ok = a === g.fault; S.score[ok ? 0 : 1]++; $('game-text').textContent = `The monitor says ${a ? FAULT_NAMES[a].toLowerCase() : 'healthy'}. The truth was ${g.fault ? `${FAULT_NAMES[g.fault].toLowerCase()} at ${g.sev}% damage` : 'healthy'}${SNR[g.snr] == null ? '' : ` with ${SNR[g.snr]} dB noise`}. ${ok ? 'Correct.' : 'It got this one wrong.'} Score: ${S.score[0]} of ${S.score[0] + S.score[1]}.`; $('game').textContent = 'Hide another fault'; $('game-end').hidden = false; }
$('game').onclick = () => { S.hidden = { fault: rnd([null, 'BPFO', 'BPFI', 'BSF']), sev: 20 + Math.floor(Math.random() * 50), snr: rnd([0, 0, 1, 2, 3]), rpm: 1797 }; $('game-box').hidden = false; $('game-end').hidden = true; $('game-text').textContent = 'A random condition, damage level and noise level are set. The monitor gets about 3 seconds of signal.'; reset(); sync(); };
function endGame() { S.hidden = null; $('game-box').hidden = true; $('game').textContent = 'Hide a fault from the monitor'; reset(); sync(); } $('game-end').onclick = endGame;

// sound: the current signal, looped
let audio, playing; function hear(kind, btn) {
  const was = playing; if (playing) { playing.src.stop(); playing.btn.setAttribute('aria-pressed', false); playing = null; } if (was?.btn === btn || !S.last) return;
  audio ??= new AudioContext(); audio.resume(); const a = kind === 'raw' ? S.last.x : S.last.y, pk = a.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9), b = audio.createBuffer(1, N, FS), d = b.getChannelData(0); for (let i = 0; i < N; i++) d[i] = a[i] / pk * .6 * Math.min(1, i / 60, (N - i) / 60);
  const src = audio.createBufferSource(), g = audio.createGain(); g.gain.value = .5; src.buffer = b; src.loop = true; src.connect(g).connect(audio.destination); src.start(); btn.setAttribute('aria-pressed', true); playing = { src, btn };
}
$('hear-raw').onclick = e => hear('raw', e.currentTarget); $('hear-env').onclick = e => hear('env', e.currentTarget);

// fleet
let fleet; const NAMES = ['Pump', 'Fan', 'Compressor', 'Conveyor', 'Blower', 'Mixer'];
function buildFleet() {
  if (fleet) return; const bad = { 3: ['BPFO', 24], 8: ['BPFI', 58], 13: ['BPFO', 92], 17: ['BPFI', 33], 21: ['BSF', 52] };
  fleet = Array.from({ length: 24 }, (_, i) => { const [fault, sev] = bad[i] || [null, 30], rpm = 1440 + (i * 37) % 340, m = new Motor(), a = new AlertMachine(3.5); for (let k = 0; k < 5; k++) a.update(analyse(m.window(N, FS, { rpm, fault, ...(fault ? damage(sev) : {}) }), rpm)); return { i, rpm, fault, sev, a, name: `${NAMES[i % 6]} ${1 + Math.floor(i / 6)}` }; }).sort((p, q) => (p.a.state === 'Normal') - (q.a.state === 'Normal') || p.a.hi - q.a.hi);
  $('tiles').replaceChildren(...fleet.map(f => { const b = document.createElement('button'), n = document.createElement('small'), h = document.createElement('b'), s = document.createElement('span'), d = document.createElement('small'); b.className = 'tile'; n.textContent = `${f.name}, ${f.rpm} rpm`; h.textContent = Math.round(f.a.hi); s.append(icon(f.a.state), f.a.state); d.textContent = f.a.fault ? FAULT_NAMES[f.a.fault] + ' fault' : 'No fault found'; b.append(n, h, s, d); b.onclick = () => { Object.assign(S, { source: 'sim', rpm: f.rpm, sev: f.sev, snr: 0 }); setFault(f.fault); location.hash = 'live'; }; return b; }));
  $('fleet-sum').replaceChildren(...Object.keys(STATES).reverse().map(k => { const s = document.createElement('span'); s.style.cssText = 'display:flex;align-items:center;gap:7px'; s.append(icon(k), `${fleet.filter(f => f.a.state === k).length} ${k}`); return s; }));
  $('m').oninput = cost; cost();
}
const inr = v => '₹' + v.toLocaleString('en-IN');
function cost() { const m = +$('m').value; $('m-o').textContent = `${m}, ${Math.ceil(m / 25)} gateway${m > 25 ? 's' : ''}`; const d = document.createElement('div'); bars(d, [{ name: 'Our nodes', value: m * 6500, text: inr(m * 6500) }, { name: 'Commercial, low estimate', value: m * 50000, text: inr(m * 50000), color: '#5d5048' }, { name: 'Commercial, high estimate', value: m * 100000, text: inr(m * 100000), color: '#5d5048' }], { max: m * 100000 }); $('cost').replaceChildren(d); }

// pages
const seen = {}; async function route() {
  const id = ['live', 'proof', 'fleet', 'method'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'live'; document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== id); document.querySelectorAll('nav a').forEach(a => a.hash === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); if (scene) scene.active = id === 'live'; scrollTo(0, 0);
  if (id === 'fleet') buildFleet(); if ((id === 'proof' || id === 'method') && !seen[id]) { seen[id] = 1; try { await (id === 'proof' ? proofView : methodView)($(id)); } catch (e) { seen[id] = 0; $(id).textContent = 'The results file could not be loaded. Reload the page to try again.'; console.error(e); } }
}
initCharts(); addEventListener('hashchange', route);
S.fault = 'BPFO'; S.sev = 30; sync(); for (let i = 0; i < 5; i++) step(); route(); loadReal().catch(() => {});
setInterval(() => { if (!$('live').hidden && !document.hidden) step(); }, TICK);
import('./motor3d.js').then(({ Motor3D }) => { scene = new Motor3D($('stage'), p => { if (!S.hidden) setFault(p); }); scene.setFault(S.hidden ? null : S.fault, S.sev / 100); scene.active = !$('live').hidden; }).catch(e => { console.error(e); const p = document.createElement('p'); p.className = 'nogl'; p.textContent = '3D is not available in this browser. Use the condition buttons below; the monitor still works.'; $('stage').append(p); $('stage').querySelectorAll('.tag, .slow').forEach(t => t.remove()); });
