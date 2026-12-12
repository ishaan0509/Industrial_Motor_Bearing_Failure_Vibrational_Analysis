// 3D cutaway motor. Click a race or a ball to damage it. Bearing proportions follow the SKF 6205.
import * as T from './vendor/three.js';
import { BEARING } from './dsp.js';
const PITCH = 1.5, BALL = PITCH * BEARING.d / BEARING.D, G = BEARING.d / BEARING.D, Z = BEARING.n, TAU = Math.PI * 2;
const HOT = new T.Color('#ff5a1f'), LEDS = { Normal: '#0aac23', Watch: '#fbb315', Warning: '#f18a59', Critical: '#dc3c3d', Off: '#333333' };

export class Motor3D {
  constructor(host, onPick) {
    this.host = host; this.onPick = onPick; this.angle = 0; this.speed = 1; this.level = .5; this.fault = null; this.pulses = []; this.active = true;
    const r = this.r = new T.WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; host.prepend(r.domElement);
    const s = this.s = new T.Scene(), env = new T.PMREMGenerator(r); s.environment = env.fromScene(new T.RoomEnvironment(), .04).texture; s.environmentIntensity = .55;
    this.cam = new T.PerspectiveCamera(36, 1, .1, 60); this.cam.position.set(5.6, 3.3, 8.6);
    const o = this.o = new T.OrbitControls(this.cam, r.domElement); o.target.set(.2, .6, -1.2); o.enableDamping = true; o.enablePan = false; o.enableZoom = false; o.minPolarAngle = .5; o.maxPolarAngle = 1.75; o.minAzimuthAngle = -1.2; o.maxAzimuthAngle = 1.45;
    const key = new T.DirectionalLight('#ffd9b0', 2.2); key.position.set(4, 7, 8); const rim = new T.PointLight('#ff6a1a', 60, 20); rim.position.set(-5, 1, 3); s.add(key, rim);
    this.build();
    const ray = new T.Raycaster(), m = new T.Vector2(); let down = null;
    const hit = e => { const b = r.domElement.getBoundingClientRect(); m.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(m, this.cam); return ray.intersectObjects(this.solid, true)[0]?.object.userData.part; };
    r.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
    r.domElement.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) { const p = hit(e); if (p) onPick(p); } down = null; });
    r.domElement.addEventListener('pointermove', e => { this.hover = hit(e); r.domElement.style.cursor = this.hover ? 'pointer' : 'grab'; });
    r.domElement.addEventListener('pointerleave', () => this.hover = null);
    new ResizeObserver(() => this.size()).observe(host); this.size(); this.last = performance.now();
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches; r.setAnimationLoop(t => this.tick(t));
  }
  size() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w / h < 1 ? 50 : w / h < 1.4 ? 43 : 37; this.cam.updateProjectionMatrix(); }
  build() {
    const s = this.s, M = (c, m = .9, r = .3, o = {}) => new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r, ...o }), add = (g, m, p = s) => { const q = new T.Mesh(g, m); p.add(q); return q; };
    const lathe = (pts, mat, p = s, a0 = 0, a = TAU) => { const q = add(new T.LatheGeometry(pts.map(v => new T.Vector2(...v)), 96, a0, a), mat, p); q.rotation.x = Math.PI / 2; return q; };
    const groove = (edge, side) => Array.from({ length: 13 }, (_, i) => { const y = -.24 + .48 * i / 12; return [edge - side * Math.sqrt(Math.max(0, BALL * BALL * 1.1 - y * y)) + side * 0, y]; });
    // bearing (lathe axis y becomes z)
    const steel = M('#cfd3d8', 1, .22); this.mOuter = steel.clone(); this.mInner = steel.clone(); this.mInner.color.set('#b9c2cc');
    const hw = .36, outR = PITCH + BALL + .28, inR = PITCH - BALL - .28, go = groove(PITCH, -1), gi = groove(PITCH, 1);
    this.outer = lathe([[outR, -hw], [PITCH + .235, -hw], ...go, [PITCH + .235, hw], [outR, hw], [outR, -hw]], this.mOuter); this.outer.userData.part = 'BPFO';
    this.rotor = new T.Group(); s.add(this.rotor);
    this.inner = lathe([[inR, -hw], [inR, hw], [PITCH - .235, hw], ...gi.reverse(), [PITCH - .235, -hw], [inR, -hw]], this.mInner, this.rotor); this.inner.userData.part = 'BPFI';
    for (const q of [this.mOuter, this.mInner]) q.side = T.DoubleSide;
    this.cage = new T.Group(); s.add(this.cage); this.mBall = M('#f2f4f6', 1, .08); this.mBad = this.mBall.clone(); this.balls = [];
    for (let i = 0; i < Z; i++) { const b = add(new T.SphereGeometry(BALL, 40, 28), i ? this.mBall : this.mBad, this.cage), a = i / Z * TAU; b.position.set(PITCH * Math.cos(a), PITCH * Math.sin(a), 0); b.userData.part = 'BSF'; this.balls.push(b); }
    const brass = M('#b9772c', .9, .38); for (const z of [-.2, .2]) { const c = add(new T.TorusGeometry(PITCH, .028, 10, 96), brass, this.cage); c.position.z = z; }
    // shaft, rotor, windings
    const shaft = add(new T.CylinderGeometry(inR, inR, 7.1, 64), M('#8d949c', 1, .3), this.rotor); shaft.rotation.x = Math.PI / 2; shaft.position.z = -2.75;
    const tip = add(new T.CylinderGeometry(inR * .72, inR * .72, .8, 48), M('#a6adb5', 1, .25), this.rotor); tip.rotation.x = Math.PI / 2; tip.position.z = 1.15;
    const keyway = add(new T.BoxGeometry(.16, .14, .6), M('#2b2e33', .8, .5), this.rotor); keyway.position.set(0, inR * .72, 1.2);
    const rot = add(new T.CylinderGeometry(1.62, 1.62, 3, 72), M('#5b6067', .8, .45), this.rotor); rot.rotation.x = Math.PI / 2; rot.position.z = -3.1;
    for (let i = 0; i < 28; i++) { const b = add(new T.BoxGeometry(.07, .05, 3.04), M('#b5652a', .9, .35), this.rotor), a = i / 28 * TAU; b.position.set(1.62 * Math.cos(a), 1.62 * Math.sin(a), -3.1); b.rotation.z = a; }
    const cut = Math.PI * 1.36, a0 = Math.PI * 1.04;  // housing opening faces up and right
    const shell = M('#2b2420', .55, .5, { side: T.DoubleSide }), lam = M('#70757c', .75, .5, { side: T.DoubleSide });
    lathe([[1.72, -4.7], [2.28, -4.7], [2.28, -1.5], [1.72, -1.5], [1.72, -4.7]], lam, s, a0, cut);
    const cop = M('#d07a35', .95, .3); for (const z of [-1.28, -4.92]) for (let i = 0; i < 24; i++) { const a = a0 + cut * (i + .5) / 24, t = add(new T.TorusGeometry(.2, .075, 8, 18), cop); t.position.set(2 * Math.sin(a), -2 * Math.cos(a), z); t.rotation.set(0, Math.PI / 2, 0); t.rotateX(a); }
    lathe([[2.3, -5.6], [2.55, -5.6], [2.55, -.62], [2.3, -.62], [2.3, -5.6]], shell, s, a0, cut);
    for (let i = 0; i <= 26; i++) { const a = a0 + cut * i / 26, f = add(new T.BoxGeometry(.06, .3, 4.3), shell); f.position.set(2.66 * Math.sin(a), -2.66 * Math.cos(a), -3.1); f.rotation.z = a; }
    // drive-end housing
    lathe([[outR, -.5], [2.62, -.62], [2.62, .05], [2.3, .3], [outR, .3], [outR, -.5]], M('#3a2c24', .6, .42));
    for (let i = 0; i < 6; i++) { const a = (i + .5) / 6 * TAU, b = add(new T.CylinderGeometry(.1, .1, .12, 6), M('#c9ced4', 1, .3)); b.rotation.x = Math.PI / 2; b.position.set(2.32 * Math.cos(a), 2.32 * Math.sin(a), .3); }
    for (const x of [-1.5, 1.5]) { const f = add(new T.BoxGeometry(.9, .32, 4.6), shell); f.position.set(x, -2.72, -3); }
    const floor = add(new T.CircleGeometry(9, 64), new T.MeshStandardMaterial({ color: '#0d0907', roughness: .85, metalness: .2, transparent: true, opacity: .75 })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, -2.9, -2);
    // sensor on the drive end, node and cable
    const sens = this.sens = new T.Group(); sens.position.set(0, 2.62, -.18); s.add(sens);
    const st = add(new T.CylinderGeometry(.12, .12, .16, 6), M('#c9ced4', 1, .3), sens); st.position.y = .06;
    this.mSens = M('#ff8c00', .35, .35, { emissive: '#ff6a00', emissiveIntensity: .25 }); const body = add(new T.BoxGeometry(.62, .3, .5), this.mSens, sens); body.position.y = .28;
    const node = new T.Group(); node.position.set(-2.4, 3.15, -2.3); node.rotation.y = .35; s.add(node); add(new T.BoxGeometry(1.7, .24, 1.15), M('#15120f', .4, .55), node);
    const pcb = add(new T.BoxGeometry(1.5, .05, .95), M('#17432f', .3, .6), node); pcb.position.y = .15; const mcu = add(new T.BoxGeometry(.46, .07, .46), M('#0c0c0d', .4, .35), node); mcu.position.set(-.1, .2, 0);
    const rel = add(new T.BoxGeometry(.36, .22, .4), M('#1e5bb8', .1, .5), node); rel.position.set(-.52, .28, .15); this.mLed = new T.MeshStandardMaterial({ color: '#0aac23', emissive: '#0aac23', emissiveIntensity: 2 }); const led = add(new T.SphereGeometry(.085, 20, 14), this.mLed, node); led.position.set(.52, .24, .28);
    const post = add(new T.CylinderGeometry(.05, .05, .6), shell); post.position.set(-1.85, 2.75, -2.5);
    const cable = new T.CatmullRomCurve3([[0, 2.95, -.4], [-.3, 3.6, -.9], [-1.1, 3.7, -1.8], [-1.6, 3.25, -2.1]].map(p => new T.Vector3(...p))); add(new T.TubeGeometry(cable, 40, .04, 8), M('#111111', .2, .6));
    this.path = new T.CatmullRomCurve3([[0, -1.8, .34], [1.4, -1.3, .34], [2.05, .3, .34], [1.4, 1.75, .34], [.2, 2.7, 0]].map(p => new T.Vector3(...p)));
    // cracks
    const crack = () => { const g = new T.Group(), m = new T.MeshStandardMaterial({ color: '#180600', emissive: HOT, emissiveIntensity: 1.6, roughness: .9 }); let y = -.14; for (let i = 0; i < 5; i++) { const b = add(new T.BoxGeometry(.06 + .03 * (i % 2), .1, .07), m, g); b.position.set((i % 2 ? .03 : -.03), y, 0); b.rotation.z = i % 2 ? .6 : -.6; y += .07; } g.m = m; return g; };
    this.kO = crack(); this.kO.position.set(0, -(PITCH + .3), hw + .01); s.add(this.kO);
    this.kI = crack(); this.kI.position.set(0, PITCH - .3, hw + .01); this.rotor.add(this.kI);
    this.kB = crack(); this.kB.scale.setScalar(.9); this.kB.position.set(BALL * .72, 0, BALL * .7); this.kB.rotation.y = .8; this.balls[0].add(this.kB);
    this.flash = new T.PointLight('#ff7a2a', 0, 5); s.add(this.flash); this.solid = [this.outer, this.inner, ...this.balls];
    this.anchors = { BPFO: new T.Vector3(1.95, -.6, .4), BPFI: new T.Vector3(-.55, 1.0, .4), BSF: new T.Vector3(-1.55, -.35, .4), SENSOR: new T.Vector3(.75, 3.2, -.2), NODE: new T.Vector3(-3.5, 3.2, -2.3) }; this.setFault(null);
  }
  setFault(f, level = .5) { this.fault = f; this.level = level; this.kO.visible = f === 'BPFO'; this.kI.visible = f === 'BPFI'; this.kB.visible = f === 'BSF'; for (const k of [this.kO, this.kI]) k.scale.setScalar(.8 + .9 * level); }
  setState(st) { this.mLed.color.set(LEDS[st]); this.mLed.emissive.set(LEDS[st]); }
  impact(p) { this.flash.position.copy(p); this.flash.position.z += .4; this.hot = 1; const m = new T.Mesh(this.dot ??= new T.SphereGeometry(.07, 12, 8), new T.MeshBasicMaterial({ color: '#ffb35c', transparent: true })); this.s.add(m); this.pulses.push({ m, t: 0 }); }
  tick(now) {
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now; if (!this.active || !this.host.clientWidth) return;
    const d = this.still ? 0 : dt * 1.7 * this.speed, a = this.angle, b = this.angle += d; this.rotor.rotation.z = -b; const cg = (1 - G) / 2, cA = cg * a, cB = cg * b; this.cage.rotation.z = -cB; const spin = (1 - G * G) / (2 * G); for (const q of this.balls) q.rotation.set(0, 0, 0); this.balls[0].rotation.z = b * spin % TAU + cB; 
    const crossed = (p, q) => Math.floor(p) !== Math.floor(q);
    if (this.fault && d) { // a pass happens when a ball lines up with the crack
      if (this.fault === 'BPFO' && crossed((cA + TAU * .25 * -1) / TAU * Z, (cB + TAU * .25 * -1) / TAU * Z)) this.impact(this.kO.position);
      if (this.fault === 'BPFI' && crossed((a - cA + TAU / 4) / TAU * Z, (b - cB + TAU / 4) / TAU * Z)) this.impact(this.kI.getWorldPosition(new T.Vector3()));
      if (this.fault === 'BSF' && crossed(a * spin / TAU, b * spin / TAU)) this.impact(this.balls[0].getWorldPosition(new T.Vector3()));
    }
    this.hot = (this.hot || 0) * Math.exp(-dt * 7); this.flash.intensity = this.hot * (6 + 26 * this.level); for (const k of [this.kO, this.kI, this.kB]) k.m.emissiveIntensity = 1.2 + 5 * this.hot;
    let s = 0; this.pulses = this.pulses.filter(p => { p.t += dt * 1.9; if (p.t >= 1) { this.s.remove(p.m); p.m.material.dispose(); this.rx = 1; return false; } const q = this.path.getPoint(this.fault === 'BPFO' ? p.t : .25 + .75 * p.t); p.m.position.copy(q); p.m.material.opacity = 1 - p.t * .5; return true; });
    this.rx = (this.rx || 0) * Math.exp(-dt * 6); this.mSens.emissiveIntensity = .25 + 2.2 * this.rx;
    const glow = (m, k) => { m.emissive.set(this.hover === k ? '#ff7a1a' : '#000000'); m.emissiveIntensity = .35; }; glow(this.mOuter, 'BPFO'); glow(this.mInner, 'BPFI'); glow(this.mBall, 'BSF'); glow(this.mBad, 'BSF');
    this.o.update(); this.r.render(this.s, this.cam); const w = this.host.clientWidth, h = this.host.clientHeight, v = new T.Vector3();
    for (const el of this.host.querySelectorAll('[data-anchor]')) { v.copy(this.anchors[el.dataset.anchor]).project(this.cam); el.style.transform = `translate(${(v.x + 1) / 2 * w}px, ${(1 - v.y) / 2 * h}px) translate(-50%, -50%)`; }
  }
}
