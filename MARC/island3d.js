// Malonians: a futuristic sky city. Floating islands, flying cars, day and night from the real sun in London.
// Drag to spin, scroll / pinch to zoom, tap an island. The page (index.html) owns the data and calls Island3D.sync(state).
// Falls back to the 2D SVG island if WebGL is missing.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const T = 10;                                            // room size
const polar = (r, deg, y) => ({ x: r * Math.cos(deg * Math.PI / 180), z: r * Math.sin(deg * Math.PI / 180), y });
// floating islands: the lounge hub in the middle, sectors in a ring, the lobby (deployment bay) and the sky pool beside it
const ISL = {
  hub: { ...polar(0, 0, 0), r: 14, kind: 'hub' },
  lobby: { ...polar(37, 10, 1), r: 12, kind: 'lobby' },
  pool: { ...polar(35, 56, -2), r: 10.5, kind: 'pool' },
  jobs: { ...polar(33, 185, 3), r: 7.8, kind: 'room' },
  savings: { ...polar(33, 231, -0.5), r: 7.8, kind: 'room' },
  invest: { ...polar(33, 277, 2.5), r: 7.8, kind: 'room' },
  gym: { ...polar(33, 322, -1.5), r: 7.8, kind: 'room' },
  amazon: { ...polar(33, 140, 1), r: 7.8, kind: 'room' },
  tiktok: { ...polar(33, 97, -1.5), r: 7.8, kind: 'room' },
};
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- helpers
const mats = new Map();
function mat(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05, ...opts }));
  return mats.get(k);
}
function box(w, h, d, color, opts) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts)); m.castShadow = m.receiveShadow = true; return m; }
function cyl(rt, rb, h, color, seg = 16, opts) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, opts)); m.castShadow = m.receiveShadow = true; return m; }
function sph(r, color, opts) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(color, opts)); m.castShadow = true; return m; }
function at(o, x, y, z) { o.position.set(x, y, z); return o; }
function label(text, sub, color = '#0b1220') {
  const c = document.createElement('canvas'), g = c.getContext('2d'), W = 512, H = sub ? 150 : 100;
  c.width = W; c.height = H;
  g.fillStyle = 'rgba(6,16,32,.82)'; g.strokeStyle = 'rgba(34,211,238,.75)'; g.lineWidth = 4;
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 30); g.fill(); g.stroke();
  g.fillStyle = '#e2f1ff'; g.font = '700 54px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, W / 2, sub ? 52 : H / 2);
  if (sub) { g.fillStyle = color; g.font = '700 34px Inter, system-ui, sans-serif'; g.fillText(sub.toUpperCase(), W / 2, 110); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  sp.scale.set(5.6, 5.6 * H / W, 1); sp.renderOrder = 10; return sp;
}
const STATE_COL = { sleeping: '#a5b4fc', planning: '#fbbf24', working: '#34d399', celebrating: '#f9a8d4', idle: '#67e8f9' };

// ---------------------------------------------------------------- people
function person(look) {
  const g = new THREE.Group(), p = {};
  const shirt = look.shirt || '#2a9d8f', skin = look.skin || '#f4a261', hair = look.hair || '#264653', ink = '#264653';
  p.hips = new THREE.Group(); g.add(p.hips);
  for (const s of [-1, 1]) { const leg = new THREE.Group(); leg.position.set(0.17 * s, 0.82, 0); const m = box(0.24, 0.82, 0.26, ink); m.position.y = -0.41; leg.add(m); p.hips.add(leg); p[s < 0 ? 'legL' : 'legR'] = leg; }
  p.body = new THREE.Group(); p.body.position.y = 0.82; p.hips.add(p.body);
  const torso = box(0.62, 0.78, 0.36, shirt); torso.position.y = 0.39; p.body.add(torso);
  for (const s of [-1, 1]) { const arm = new THREE.Group(); arm.position.set(0.41 * s, 0.72, 0); const m = box(0.18, 0.66, 0.2, shirt); m.position.y = -0.31; arm.add(m); const hand = sph(0.1, skin); hand.position.y = -0.66; arm.add(hand); p.body.add(arm); p[s < 0 ? 'armL' : 'armR'] = arm; }
  p.head = new THREE.Group(); p.head.position.y = 1.08; p.body.add(p.head);
  p.head.add(sph(0.3, skin));
  const hr = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(hair)); hr.position.y = 0.04; hr.rotation.x = -0.25; p.head.add(hr);
  for (const s of [-1, 1]) { const e = sph(0.04, ink); e.position.set(0.1 * s, 0.02, 0.27); p.head.add(e); }
  g.userData.parts = p; g.scale.setScalar(0.95);
  return g;
}
function drink(parent) { const g = new THREE.Group(); g.add(cyl(0.09, 0.06, 0.22, '#ffd166', 10, { transparent: true, opacity: 0.85 })); const u = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.08, 8), mat('#ff006e')); u.position.y = 0.18; g.add(u); g.position.set(0, -0.7, 0.1); parent.add(g); }
function zzz() { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#c4b5fd'; x.font = 'italic 700 52px Georgia'; x.textAlign = 'center'; x.fillText(i === 2 ? 'Z' : 'z', 32, 50); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.scale.setScalar(0.5 + i * 0.15); s.userData.k = i; g.add(s); } return g; }

// ---------------------------------------------------------------- the module
const I = {
  active: false, agents: new Map(), state: null, focusTarget: null, rides: [], commuters: [], traffic: [], pickables: [], nightLights: [], glow: [],
  init() {
    const host = document.querySelector('#eco .island'); if (!host) return;
    let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch (e) { return; }
    if (!renderer.getContext()) return;
    this.host = host; this.r = renderer;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const wrap = this.wrap = document.getElementById('eco3d'); wrap.appendChild(renderer.domElement);
    this.bubbles = document.getElementById('eco3dBubbles');
    const scene = this.scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x9fd8ff, 140, 380);
    const cam = this.cam = new THREE.PerspectiveCamera(38, 1, 0.5, 1200); cam.position.set(78, 62, 88);
    const ctl = this.ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true; ctl.dampingFactor = 0.08; ctl.enablePan = false; ctl.minDistance = 12; ctl.maxDistance = 260;
    ctl.maxPolarAngle = Math.PI * 0.62; ctl.minPolarAngle = 0.2; ctl.target.set(0, 0, 0); ctl.rotateSpeed = 0.7; ctl.zoomSpeed = 0.9;
    ctl.addEventListener('start', () => { this.touched = true; });
    this.lights(); this.skyDome(); this.world(); this.sky(new Date());
    const ray = new THREE.Raycaster(), v = new THREE.Vector2(); let down = null;
    const hitAt = (e) => { const rc = renderer.domElement.getBoundingClientRect(); v.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1); ray.setFromCamera(v, cam); const h = ray.intersectObjects(this.pickables, true).find((x) => this.pickOf(x.object)); return h && this.pickOf(h.object); };
    renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    renderer.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const pk = hitAt(e); if (!pk) return;
      if (pk.type === 'sector') window.ecoOpen && window.ecoOpen(pk.id);
      else if (pk.type === 'lounge') window.ecoOpenLounge && window.ecoOpenLounge();
      else if (pk.type === 'lobby') window.ecoOpenLobby && window.ecoOpenLobby();
    });
    renderer.domElement.addEventListener('pointermove', (e) => { if (!e.buttons) renderer.domElement.style.cursor = hitAt(e) ? 'pointer' : 'grab'; });
    new ResizeObserver(() => this.resize()).observe(wrap); this.resize();
    host.classList.add('is3d'); this.active = true;
    setInterval(() => this.sky(new Date()), 60000);
    this.clock = new THREE.Clock(); this.loop();
    if (window.ECO3D_STATE) this.sync(window.ECO3D_STATE);
    window.ecoFit && window.ecoFit();
  },
  pickOf(o) { while (o) { if (o.userData && o.userData.pick) return o.userData.pick; o = o.parent; } return null; },
  homeDist() { const a = this.cam.aspect || 1.6; return a < 1 ? 100 / Math.max(0.55, a) : a < 1.4 ? 140 : 120; },
  resize() {
    const w = this.wrap.clientWidth || 1, h = this.wrap.clientHeight || 1; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    if (!this.touched && this.ctl) { const dir = this.cam.position.clone().sub(this.ctl.target).normalize(); this.cam.position.copy(this.ctl.target).add(dir.multiplyScalar(this.homeDist())); }
  },

  // ------------------------------------------------------------ light, sky, day/night
  lights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0xcfeaff, 0x9fb4d8, 1.0); s.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04; const c = sun.shadow.camera; c.left = c.bottom = -62; c.right = c.top = 62; c.near = 1; c.far = 300;
    s.add(sun); s.add(sun.target);
    this.moon = new THREE.DirectionalLight(0x9db4ff, 0); this.moon.position.set(-60, 90, -40); s.add(this.moon);
    const g = new THREE.BufferGeometry(), n = 900, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.48, r = 420; pos.set([r * Math.cos(th) * Math.sin(ph), r * Math.cos(ph), r * Math.sin(th) * Math.sin(ph)], i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0, fog: false })); s.add(this.stars);
    this.moonDisc = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf1f5ff, fog: false, transparent: true, opacity: 0 })); this.moonDisc.position.set(-220, 200, -260); s.add(this.moonDisc);
  },
  skyDome() {
    const g = new THREE.SphereGeometry(520, 32, 20); const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.dome = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    this.scene.add(this.dome);
  },
  paintSky(top, horizon, below) {
    const g = this.dome.geometry, p = g.attributes.position, c = g.attributes.color, col = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 520; if (y >= 0) col.copy(horizon).lerp(top, Math.pow(y, 0.55)); else col.copy(horizon).lerp(below, Math.min(1, -y * 3)); c.setXYZ(i, col.r, col.g, col.b); }
    c.needsUpdate = true;
  },
  sunPos(d) {
    const lat = 51.5 * Math.PI / 180, lon = -0.13, start = new Date(d.getFullYear(), 0, 0), n = Math.floor((d - start) / 864e5);
    const decl = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + n) / 365), B = 2 * Math.PI * (n - 81) / 364;
    const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const H = (((d.getUTCHours() * 60 + d.getUTCMinutes() + eot + 4 * lon) / 4) - 180) * Math.PI / 180;
    return { alt: Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H)), az: Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat)) };
  },
  sky(d) {
    const q = new URLSearchParams(location.search).get('time');
    if (q && /^\d{1,2}:\d{2}$/.test(q)) { const [h, m] = q.split(':'); d = new Date(d); d.setHours(+h, +m, 0, 0); }
    const { alt, az } = this.sunPos(d), deg = alt * 180 / Math.PI;
    const day = THREE.MathUtils.smoothstep(deg, -5, 10), dusk = Math.max(0, 1 - Math.abs(deg - 1) / 10) * (deg > -9 ? 1 : 0), night = 1 - day;
    const top = new THREE.Color(0x0a1230).lerp(new THREE.Color(0x2f7fd8), day).lerp(new THREE.Color(0x4a4f9a), dusk * 0.5);
    const hor = new THREE.Color(0x1d2557).lerp(new THREE.Color(0xbfe6ff), day).lerp(new THREE.Color(0xff9a62), dusk * 0.85);
    const below = new THREE.Color(0x0b1430).lerp(new THREE.Color(0x8ec9f0), day);
    this.paintSky(top, hor, below); this.scene.fog.color.copy(hor);
    const r = 200, el = Math.max(alt, 0.06);
    this.sun.position.set(-r * Math.cos(el) * Math.sin(az), r * Math.sin(el), r * Math.cos(el) * Math.cos(az));
    this.sun.intensity = 2.6 * day; this.sun.color.set(0xffffff).lerp(new THREE.Color(0xffb067), dusk);
    this.hemi.intensity = 0.75 + 0.35 * day; this.hemi.color.set(0x7f93e0).lerp(new THREE.Color(0xd8efff), day); this.hemi.groundColor.set(0x2a2448).lerp(new THREE.Color(0xa9bcd9), day);
    this.moon.intensity = 1.1 * night; this.r.toneMappingExposure = 1.15 - 0.05 * day;
    this.stars.material.opacity = Math.max(0, 1 - day * 1.6); this.moonDisc.material.opacity = Math.max(0, 1 - day * 1.4);
    for (const m of this.glow) m.emissiveIntensity = m.userData.base * (0.35 + night * 1.2);
    for (const l of this.nightLights) l.intensity = l.userData.base * night;
    if (this.clouds) this.clouds.children.forEach((c) => c.children.forEach((p) => p.material.color.set(0xffffff).lerp(new THREE.Color(0x48507a), night * 0.75).lerp(new THREE.Color(0xffc9a8), dusk * 0.5)));
    if (this.ocean) this.ocean.material.color.set(0x2b7bc0).lerp(new THREE.Color(0x07122a), night * 0.85);
    const chip = document.getElementById('ecoTimeChip');
    if (chip) chip.textContent = (deg > 6 ? 'Day' : deg > -6 ? (d.getHours() < 12 ? 'Sunrise' : 'Sunset') : 'Night') + ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  },
  glowMat(color, emissive, base = 1, extra = {}) { const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: base, roughness: 0.4, metalness: 0.2, ...extra }); m.userData.base = base; this.glow.push(m); return m; },
  lamp(x, y, z, color, base = 6, dist = 22) { const l = new THREE.PointLight(color, 0, dist, 1.6); l.position.set(x, y, z); l.userData.base = base; this.scene.add(l); this.nightLights.push(l); return l; },

  // ------------------------------------------------------------ the city
  world() {
    const s = this.scene;
    // ocean far below and drifting clouds
    this.ocean = new THREE.Mesh(new THREE.CircleGeometry(900, 48), new THREE.MeshStandardMaterial({ color: 0x2b7bc0, roughness: 0.4 })); this.ocean.rotation.x = -Math.PI / 2; this.ocean.position.y = -120; s.add(this.ocean);
    this.clouds = new THREE.Group(); s.add(this.clouds);
    for (let i = 0; i < 40; i++) {
      const c = new THREE.Group(), r = 30 + Math.random() * 210, a = Math.random() * Math.PI * 2; c.position.set(r * Math.cos(a), -44 - Math.random() * 26, r * Math.sin(a));
      const k = 4 + Math.floor(Math.random() * 4);
      for (let j = 0; j < k; j++) { const p = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.92 })); const sc = 4 + Math.random() * 5; p.scale.set(sc * 1.4, sc * 0.7, sc); p.position.set((j - k / 2) * 5 + Math.random() * 3, Math.random() * 2, Math.random() * 6 - 3); c.add(p); }
      this.clouds.add(c);
    }
    // islands
    this.islands = {};
    for (const [id, d] of Object.entries(ISL)) this.islands[id] = this.floatIsland(id, d);
    this.rooms = {};
    for (const id of ['jobs', 'savings', 'invest', 'gym', 'amazon', 'tiktok']) {
      const isl = this.islands[id], g = new THREE.Group(); isl.add(g); g.rotation.y = Math.atan2(-ISL[id].x, -ISL[id].z); // face the hub
      const floor = box(T, 0.3, T, '#d0f4de'); floor.position.y = 0.15; g.add(floor); floor.userData.pick = { type: 'sector', id }; this.pickables.push(floor);
      for (const [x, z, w, d] of [[0, -T / 2, T, 0.12], [-T / 2, 0, 0.12, T]]) { const gl = new THREE.Mesh(new THREE.BoxGeometry(w, 2.8, d), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.3 })); gl.position.set(x, 1.7, z); g.add(gl); const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.12, d + 0.1), this.glowMat(0xffffff, 0x22d3ee, 0.8)); fr.position.set(x, 3.15, z); g.add(fr); }
      const lab = label('Room', ''); lab.position.set(0, 5.2, -T / 2 + 0.5); g.add(lab);
      const props = new THREE.Group(); g.add(props);
      this.rooms[id] = { g, floor, lab, props, key: '' };
    }
    this.hubArt(); this.lobbyArt(); this.poolArt(); this.trafficArt();
  },
  floatIsland(id, d) {
    const g = new THREE.Group(); g.position.set(d.x, d.y, d.z); this.scene.add(g);
    const top = cyl(d.r, d.r * 0.97, 0.9, '#eef2f8', 40, { metalness: 0.15, roughness: 0.5 }); top.position.y = -0.45; g.add(top);
    top.userData.pick = d.kind === 'hub' ? { type: 'lounge' } : d.kind === 'lobby' ? { type: 'lobby' } : d.kind === 'pool' ? { type: 'lounge' } : { type: 'sector', id }; this.pickables.push(top);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.16, 8, 64), this.glowMat(0x22d3ee, 0x22d3ee, 1.0)); rim.rotation.x = Math.PI / 2; rim.position.y = -0.1; g.add(rim); g.userData.rim = rim;
    const h = d.r * 1.15, under = new THREE.Mesh(new THREE.ConeGeometry(d.r * 0.93, h, 40, 1, true), mat('#2b3445', { metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide })); under.rotation.x = Math.PI; under.position.y = -0.9 - h / 2; g.add(under);
    const band = new THREE.Mesh(new THREE.TorusGeometry(d.r * 0.62, 0.1, 8, 48), this.glowMat(0x7dd3fc, 0x38bdf8, 0.9)); band.rotation.x = Math.PI / 2; band.position.y = -0.9 - h * 0.35; g.add(band);
    const core = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.6, d.r * 0.09), 16, 12), this.glowMat(0x67e8f9, 0x22d3ee, 2.2)); core.position.y = -0.9 - h; g.add(core);
    // landing pad on the edge facing the hub (the hub's own pads are computed per trip)
    if (d.kind !== 'hub') {
      const dir = V(-d.x, 0, -d.z).normalize(), pp = dir.clone().multiplyScalar(d.r - 2);
      const pad = cyl(1.5, 1.5, 0.08, '#1f2937', 32); pad.position.set(pp.x, 0.05, pp.z); g.add(pad);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.06, 6, 40), this.glowMat(0xfbbf24, 0xf59e0b, 1.2)); ring.rotation.x = Math.PI / 2; ring.position.set(pp.x, 0.12, pp.z); g.add(ring);
      g.userData.pad = V(d.x + pp.x, d.y + 0.15, d.z + pp.z);
    }
    if (d.kind === 'room') { const out = Math.atan2(d.z, d.x); for (const [da, k] of [[0.36, 0.75], [-0.36, 0.62]]) this.palm(g, Math.cos(out + da) * 6.9, Math.sin(out + da) * 6.9, k); } // behind the room, away from the hub
    return g;
  },
  hubPad(towards) { const d = V(towards.x, 0, towards.z).normalize().multiplyScalar(ISL.hub.r - 2); return V(d.x, 0.15, d.z); },
  palm(parent, x, z, k = 1) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(k); parent.add(g);
    let px = 0, py = 0; for (let i = 0; i < 6; i++) { const seg = cyl(0.32 - i * 0.03, 0.36 - i * 0.03, 1.15, '#99582a', 8); seg.position.set(px, py + 0.55, 0); seg.rotation.z = -0.06 * i; g.add(seg); px += 0.07 * i; py += 1.1; }
    const crown = new THREE.Group(); crown.position.set(px, py + 0.1, 0); g.add(crown);
    for (let i = 0; i < 7; i++) { const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), mat('#2fbf71')); leaf.scale.set(1.9, 0.12, 0.5); leaf.position.set(1.4, -0.35, 0); leaf.rotation.z = -0.35; leaf.castShadow = true; const arm = new THREE.Group(); arm.rotation.y = (i / 7) * Math.PI * 2; arm.add(leaf); crown.add(arm); }
    g.rotation.y = Math.random() * 6;
  },
  hubArt() {
    const g = this.lounge = this.islands.hub;
    const fl = box(21, 0.3, 10, '#dfe7ff'); fl.position.y = 0.15; g.add(fl); fl.userData.pick = { type: 'lounge' }; this.pickables.push(fl);
    g.add(at(box(7, 0.02, 6, '#c4b5fd'), 2, 0.31, 0));
    // ping-pong
    const pp = new THREE.Group(); pp.position.set(-4.5, 0.3, 0); g.add(pp);
    pp.add(at(box(1.5, 0.1, 2.7, '#2a9d8f'), 0, 0.75, 0)); pp.add(at(box(1.6, 0.18, 0.04, '#f8f9fa'), 0, 0.88, 0));
    for (const [x, z] of [[-0.6, -1.2], [0.6, -1.2], [-0.6, 1.2], [0.6, 1.2]]) pp.add(at(box(0.08, 0.72, 0.08, '#495057'), x, 0.36, z));
    this.ppBall = sph(0.07, '#ffffff'); g.add(this.ppBall);
    // pool table
    const pt = new THREE.Group(); pt.position.set(2, 0.3, 0); g.add(pt);
    pt.add(at(box(3.0, 0.22, 1.7, '#3b2a20'), 0, 0.82, 0)); pt.add(at(box(2.7, 0.04, 1.4, '#0f766e'), 0, 0.95, 0));
    for (const [x, z] of [[-1.3, -0.7], [1.3, -0.7], [-1.3, 0.7], [1.3, 0.7]]) pt.add(at(box(0.16, 0.72, 0.16, '#1f2937'), x, 0.36, z));
    [['#ffd166', -0.4, 0.1], ['#e63946', 0.2, -0.2], ['#fff', 0.6, 0.3], ['#264653', -0.1, 0.4], ['#219ebc', 0.9, -0.3]].forEach(([c, x, z]) => pt.add(at(sph(0.07, c), x, 1.04, z)));
    // hoop
    const hp = new THREE.Group(); hp.position.set(9.2, 0.3, -4.0); g.add(hp); hp.rotation.y = -0.6;
    hp.add(at(cyl(0.08, 0.1, 3.4, '#94a3b8'), 0, 1.7, 0)); hp.add(at(box(1.3, 0.85, 0.06, '#e0f2fe', { transparent: true, opacity: 0.85 }), 0, 3.5, 0.18));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 20), this.glowMat(0xf77f00, 0xf77f00, 0.8)); rim.rotation.x = Math.PI / 2; rim.position.set(0, 3.1, 0.5); hp.add(rim);
    this.rimWorld = new THREE.Vector3(); rim.updateWorldMatrix(true, false); rim.getWorldPosition(this.rimWorld);
    this.ball = sph(0.13, '#f77f00'); this.ball.visible = false; g.add(this.ball);
    // arcade cabinets
    for (const z of [-3, 3]) { const c = new THREE.Group(); c.position.set(-9.8, 0.3, z); g.add(c); c.add(at(box(0.8, 1.9, 0.9, '#3b0764'), 0, 0.95, 0)); const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.5), this.glowMat(0x4cc9f0, 0x4cc9f0, 1.2)); sc.rotation.y = Math.PI / 2; sc.position.set(0.41, 1.35, 0); c.add(sc); }
    // hologram beacon
    this.beacon = new THREE.Group(); this.beacon.position.y = 9; g.add(this.beacon);
    for (const [r, t] of [[3.2, 0.12], [2.2, 0.08]]) { const tr = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 60), this.glowMat(0x22d3ee, 0x22d3ee, 1.6)); tr.rotation.x = Math.PI / 2; this.beacon.add(tr); }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.6, 8.6, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.22, depthWrite: false })); beam.position.y = 4.5; g.add(beam);
    const nm = label('MALONIANS', ''); nm.scale.multiplyScalar(1.1); nm.position.y = 11.2; g.add(nm);
    this.lamp(0, 5, 0, 0xbfe6ff, 6, 26);
  },
  lobbyArt() {
    const g = this.islands.lobby, d = ISL.lobby;
    const fl = box(10, 0.3, 19, '#eef1f6'); fl.position.y = 0.15; g.add(fl); fl.userData.pick = { type: 'lobby' }; this.pickables.push(fl);
    g.add(at(box(10, 3, 0.3, '#cbd5e1', { metalness: 0.3 }), 0, 1.8, -9.5));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 17), new THREE.MeshStandardMaterial({ color: 0xbde0fe, transparent: true, opacity: 0.25, roughness: 0.05 })); glass.position.set(-5, 1.5, 0); g.add(glass);
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d');
    x.fillStyle = '#0b1a36'; x.fillRect(0, 0, 512, 256); x.strokeStyle = '#22d3ee'; x.lineWidth = 6; x.strokeRect(6, 6, 500, 244);
    x.fillStyle = '#67e8f9'; x.font = '700 40px Inter, system-ui'; x.textAlign = 'center'; x.fillText('DEPLOYMENT BAY', 256, 100); x.fillStyle = '#fff'; x.font = '800 60px Inter, system-ui'; x.fillText('14 RESERVES', 256, 180);
    const tex = new THREE.CanvasTexture(c); const brd = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.2), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.6 })); brd.position.set(0, 2.2, -9.32); g.add(brd);
    this.seats = [];
    for (const x2 of [-2.2, 1.6]) for (let k = 0; k < 5; k++) { const z = -7 + k * 3.1; const ch = new THREE.Group(); ch.position.set(x2, 0.3, z); g.add(ch); ch.add(at(box(0.9, 0.12, 0.9, '#0ea5e9'), 0, 0.5, 0)); ch.add(at(box(0.12, 0.9, 0.9, '#0c4a6e'), -0.45, 0.95, 0)); ch.add(at(cyl(0.06, 0.06, 0.45, '#94a3b8'), 0, 0.23, 0)); this.seats.push(V(d.x + x2, d.y + 0.3, d.z + z)); }
    g.add(at(box(1.2, 1.1, 3, '#f8fafc'), 0, 0.85, 7.6)); g.add(at(box(1.25, 0.08, 3.05, '#22d3ee', { emissive: 0x22d3ee, emissiveIntensity: 0.8 }), 0, 1.42, 7.6));
    const lab = label('Lobby', 'deployment bay'); lab.position.set(0, 5.4, -9); g.add(lab);
    this.lamp(d.x, d.y + 5, d.z, 0xe0f2fe, 6, 26);
  },
  poolArt() {
    const g = this.islands.pool, d = ISL.pool, W = 7.4;
    for (const [x, z, w, dd] of [[0, -(W / 2 + 0.7), 9, 1.4], [0, W / 2 + 0.7, 9, 1.4], [-(W / 2 + 0.7), 0, 1.4, W], [W / 2 + 0.7, 0, 1.4, W]]) g.add(at(box(w, 0.3, dd, '#f1f5f9'), x, 0.15, z));
    this.poolWater = new THREE.Mesh(new THREE.BoxGeometry(W, 0.4, W), this.glowMat(0x38bdf8, 0x22d3ee, 0.5, { transparent: true, opacity: 0.9 })); this.poolWater.position.y = -0.05; g.add(this.poolWater);
    // neon sky bar
    const bar = new THREE.Group(); bar.position.set(-5.2, 0, -6.2); bar.rotation.y = 0.7; g.add(bar);
    bar.add(at(box(3.2, 1.1, 1.1, '#f8fafc'), 0, 0.55, 0)); bar.add(at(box(3.25, 0.1, 1.15, '#ff006e', { emissive: 0xff006e, emissiveIntensity: 1 }), 0, 1.12, 0));
    [['#ffd166', -1], ['#ff8fab', -0.3], ['#06d6a0', 0.4], ['#a78bfa', 1.1]].forEach(([c, x]) => bar.add(at(cyl(0.09, 0.07, 0.24, c, 10), x, 1.3, 0)));
    const sign = label('SKY BAR', ''); sign.scale.multiplyScalar(0.6); sign.position.set(0, 2.6, 0); bar.add(sign);
    this.lamp(d.x - 4, d.y + 2.5, d.z - 5, 0xff5fa2, 5, 14); this.lamp(d.x, d.y + 0.5, d.z, 0x38bdf8, 4, 12);
    // sun loungers around the deck, facing out
    this.loungers = [[-8, 2.5], [-5.8, 6.4], [-1.2, 8.4], [3.6, 7.8], [7.6, 3.6]].map(([x, z], i) => {
      const lg = new THREE.Group(), ry = Math.atan2(x, z); lg.position.set(x, 0, z); lg.rotation.y = ry; g.add(lg);
      lg.add(at(box(1.0, 0.18, 2.4, '#ffffff'), 0, 0.42, 0)); { const b = at(box(1.0, 0.18, 0.9, '#ffffff'), 0, 0.75, -1.05); b.rotation.x = -0.6; lg.add(b); }
      lg.add(at(box(1.02, 0.02, 2.0, ['#22d3ee', '#a78bfa', '#ff8fab'][i % 3]), 0, 0.52, 0.2));
      return { pos: V(d.x + x, d.y + 0.55, d.z + z), ry };
    });
    for (const [x, z, k] of [[7, -6, 0.9], [0.5, -9.3, 0.8], [-9.3, -2.5, 0.85]]) this.palm(g, x, z, k);
  },
  // cars
  car(color) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat(color, { metalness: 0.6, roughness: 0.25 })); body.scale.set(0.9, 0.42, 1.6); body.castShadow = true; g.add(body);
    const can = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.4 })); can.position.set(0, 0.25, -0.1); can.scale.set(1, 0.9, 1.4); g.add(can);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), this.glowMat(0x22d3ee, 0x22d3ee, 2.0, { side: THREE.DoubleSide })); glow.rotation.x = Math.PI / 2; glow.position.y = -0.36; glow.scale.set(1, 1.8, 1); g.add(glow);
    for (const x of [-0.45, 0.45]) { const tl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), this.glowMat(0xff3355, 0xff2244, 2)); tl.position.set(x, 0.05, -1.55); g.add(tl); const hl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), this.glowMat(0xffffff, 0xfff4d6, 2)); hl.position.set(x, 0.05, 1.55); g.add(hl); }
    g.scale.setScalar(1.45); this.scene.add(g); return g;
  },
  passenger(car, look) { if (car.userData.pax) car.remove(car.userData.pax); if (!look) { car.userData.pax = null; return; } const h = new THREE.Group(); h.add(sph(0.26, look.skin || '#f4a261')); const hr = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(look.hair || '#264653')); h.add(hr); h.add(at(box(0.5, 0.35, 0.3, look.shirt || '#2a9d8f'), 0, -0.35, 0)); h.position.set(0, 0.42, -0.1); car.add(h); car.userData.pax = h; },
  trafficArt() {
    const cols = ['#f8fafc', '#fbbf24', '#ef4444', '#a78bfa', '#22d3ee', '#10b981', '#f472b6'];
    for (let i = 0; i < 7; i++) this.traffic.push({ g: this.car(cols[i]), r: 24 + i * 6.5, y: 7 + (i % 3) * 4.5, sp: (i % 2 ? 1 : -1) * (0.12 + (i % 4) * 0.03), ph: i * 0.9 });
    this.carPool = [];
  },
  takeCar(color) { const c = this.carPool.pop() || this.car(color || '#f8fafc'); c.visible = true; return c; },
  dropCar(c) { c.visible = false; this.passenger(c, null); this.carPool.push(c); },
  arc(a, b, t, lift = 10) { const m = a.clone().lerp(b, 0.5); m.y = Math.max(a.y, b.y) + lift; const u = 1 - t; return a.clone().multiplyScalar(u * u).add(m.multiplyScalar(2 * u * t)).add(b.clone().multiplyScalar(t * t)); },

  // ------------------------------------------------------------ sector rooms
  roomProps(sec, r) {
    const key = sec.state + sec.scene + sec.color + sec.name + sec.done + sec.total;
    if (r.key === key) return; r.key = key;
    r.floor.material = mat(sec.color || '#d0f4de');
    const isl = this.islands[sec.id]; if (isl && isl.userData.rim) isl.userData.rim.material = this.glowMat(new THREE.Color(sec.color).getHex(), new THREE.Color(sec.color).getHex(), 1.1);
    r.g.remove(r.lab); r.lab = label(sec.name, `${sec.label}${sec.total ? ' · ' + sec.done + '/' + sec.total : ''}`, STATE_COL[sec.state] || '#cbd5e1'); r.lab.position.set(0, 5.2, -T / 2 + 0.5); r.g.add(r.lab);
    r.props.clear();
    const P = r.props, add = (o, x, y, z) => { P.add(at(o, x, y, z)); return o; };
    const away = sec.state === 'planning' || sec.state === 'idle', sleeping = sec.state === 'sleeping';
    const desk = () => { const d = new THREE.Group(); d.add(at(box(2.4, 0.1, 1.2, '#f8fafc', { metalness: 0.3 }), 0, 0.95, 0)); d.add(at(box(2.2, 0.85, 0.08, '#94a3b8'), 0, 0.5, -0.5)); return d; };
    const laptop = () => { const l = new THREE.Group(); l.add(at(box(0.7, 0.04, 0.5, '#cbd5e1'), 0, 1.03, 0)); const sc = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.03), this.glowMat(0x0b1a36, 0x67e8f9, 0.7)); sc.position.set(0, 1.27, -0.24); sc.rotation.x = -0.2; l.add(sc); return l; };
    if (sleeping) {
      const bed = new THREE.Group(); bed.position.set(1, 0.3, -1.2);
      bed.add(at(box(2.2, 0.5, 3.6, '#f8fafc'), 0, 0.25, 0)); bed.add(at(box(2.3, 1.2, 0.2, '#64748b'), 0, 0.6, -1.85)); bed.add(at(box(1.2, 0.2, 0.6, '#ffffff'), 0, 0.6, -1.35));
      bed.add(at(box(2.25, 0.2, 2.3, '#a78bfa'), 0, 0.58, 0.55)); P.add(bed);
      const head = new THREE.Group(); head.add(sph(0.3, '#f4a261')); const hr = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), mat('#264653')); hr.rotation.x = -1.3; head.add(hr); head.position.set(1, 1.15, -2.45); P.add(head);
      const z = zzz(); z.position.set(1.2, 1.8, -2.4); P.add(z); r.zzz = z;
      if (sec.scene === 'jobs') add(box(0.9, 0.6, 0.25, '#99582a'), -2.5, 0.6, 1.5);
      if (sec.scene === 'invest') { const c = new THREE.Group(); c.add(sph(0.35, '#e63946')); c.add(at(new THREE.Mesh(new THREE.CircleGeometry(0.27, 20), mat('#ffffff')), 0, 0, 0.33)); c.position.set(-1.6, 1.2, -2.6); P.add(c); add(box(0.6, 0.6, 0.6, '#cbd5e1'), -1.6, 0.6, -2.6); }
      r.agentAt = null; return;
    }
    r.zzz = null;
    const sc = sec.scene;
    if (sc === 'savings' || sc === 'invest' || sc === 'jobs') { add(desk(), 0.4, 0.3, 0.2); if (sc === 'invest') { const m = new THREE.Group(); m.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 0.05), this.glowMat(0x0b1a36, 0x34d399, 0.6)), 0, 1.65, -0.3)); P.add(at(m, 0.4, 0.3, 0.2)); } else P.add(at(laptop(), 0.4, 0.3, 0.2));
      if (sc === 'savings') { const pig = new THREE.Group(); pig.add(sph(0.55, '#ffafcc')); { const sn = at(cyl(0.18, 0.18, 0.2, '#f28ab2'), 0.55, 0, 0); sn.rotation.z = Math.PI / 2; pig.add(sn); } pig.position.set(-2.8, 0.85, 2.4); P.add(pig); for (let k = 0; k < 3; k++) add(cyl(0.3, 0.3, 0.12, '#f4b400'), 2.9, 0.38 + k * 0.13, 2.6); } }
    if (sc === 'amazon') { [[2.2, 0.75, 1.5], [3.3, 0.75, 0.4], [2.2, 1.85, 1.5], [2.6, 0.75, -1]].forEach(([x, y, z]) => add(box(1.1, 1.1, 1.1, '#d4a373'), x, y, z)); const drone = new THREE.Group(); drone.add(box(0.6, 0.15, 0.6, '#334155')); for (const [a, b] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) drone.add(at(cyl(0.18, 0.18, 0.02, '#94a3b8', 12), a, 0.1, b)); drone.position.set(-2.4, 3.2, -2); P.add(drone); r.drone = drone; }
    else r.drone = null;
    if (sc === 'tiktok') { const tp = new THREE.Group(); tp.position.set(2, 0.3, -1); for (let k = 0; k < 3; k++) { const l = cyl(0.03, 0.03, 1.7, '#495057', 6); l.position.y = 0.8; l.rotation.z = 0.25; const a = new THREE.Group(); a.rotation.y = k * 2.1; a.add(l); tp.add(a); } tp.add(at(box(0.4, 0.7, 0.06, '#111827'), 0, 1.9, 0)); P.add(tp); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.08, 8, 24), this.glowMat(0xfff8e1, 0xfff1c9, away ? 0.1 : 1.4)); ring.position.set(3.2, 2.2, -1.4); P.add(ring); add(cyl(0.03, 0.03, 2.2, '#94a3b8'), 3.2, 1.1, -1.4); }
    if (sc === 'gym') { add(box(3, 0.05, 2, '#334155'), 0, 0.33, 0); if (away) { const bar = new THREE.Group(); bar.add(cyl(0.04, 0.04, 2.2, '#94a3b8')); for (const y of [-1, 1]) bar.add(at(cyl(0.32, 0.32, 0.14, '#1f2937'), 0, y, 0)); bar.rotation.z = Math.PI / 2; bar.position.set(0, 0.7, 0); P.add(bar); } add(sph(0.3, '#1f2937'), -3, 0.6, 2.5); }
    if (away) { const s2 = label('In the lounge', ''); s2.scale.multiplyScalar(0.55); s2.position.set(-2.5, 1.8, 0.5); P.add(s2); }
    if (sec.state === 'celebrating') { const tr = new THREE.Group(); tr.add(at(cyl(0.3, 0.2, 0.5, '#ffd166', 12, { metalness: 0.6, roughness: 0.3 }), 0, 1.0, 0)); tr.add(at(box(0.5, 0.2, 0.5, '#64748b'), 0, 0.5, 0)); P.add(at(tr, 2.4, 0.3, 1)); }
    r.agentAt = away ? null : (sc === 'tiktok' || sc === 'amazon' ? [-1, 1] : sc === 'gym' ? [0, 0.2] : [0.4, -1.1]);
  },

  // ------------------------------------------------------------ agents
  islandOf(p) { let best = null, bd = 1e9; for (const [id, d] of Object.entries(ISL)) { const dd = Math.hypot(p.x - d.x, p.z - d.z); if (dd < bd) { bd = dd; best = id; } } return best; },
  padOf(islId, other) { if (islId === 'hub') { const o = ISL[other]; return this.hubPad(o); } return this.islands[islId].userData.pad.clone(); },
  sync(st) {
    this.state = st; if (!this.active) return;
    const want = new Map(), look = (o) => o.look || { shirt: o.shirt };
    for (const sec of st.sectors) {
      const r = this.rooms[sec.id]; if (!r) continue; this.roomProps(sec, r);
      if (r.agentAt) { const pose = sec.state === 'celebrating' ? 'cheer' : sec.scene === 'gym' ? 'lift' : sec.scene === 'tiktok' ? 'wave' : sec.scene === 'amazon' ? 'clip' : 'type';
        r.g.updateWorldMatrix(true, false); const pos = r.g.localToWorld(V(r.agentAt[0], 0.3, r.agentAt[1]));
        want.set(sec.id, { look: { shirt: sec.shirt }, pose, pos, face: r.g.rotation.y, kind: 'sector', id: sec.id }); }
    }
    for (const o of st.placed) { const spot = this.spot(o.act, o.i); if (spot) want.set(o.id, { look: look(o), pose: spot.pose, pos: spot.pos, face: spot.face, act: o.act, i: o.i, kind: o.reserve ? 'reserve' : 'sector', id: o.id, sectorId: o.reserve ? null : o.id }); }
    st.seated.forEach((o) => { const p = this.seats[o.i]; if (p) want.set(o.id, { look: look(o), pose: 'sit', pos: p.clone().add(V(0.05, 0, 0)), face: Math.PI / 2, kind: 'reserve', id: o.id }); });
    for (const [id, a] of this.agents) if (!want.has(id)) { this.scene.remove(a.g); this.agents.delete(id); }
    for (const [id, w] of want) {
      let a = this.agents.get(id);
      if (!a) { a = { g: person(w.look), id }; this.scene.add(a.g); this.agents.set(id, a); a.g.position.copy(w.pos); }
      a.g.userData.pick = w.kind === 'reserve' ? { type: 'lobby' } : { type: 'sector', id: w.sectorId || id }; if (!this.pickables.includes(a.g)) this.pickables.push(a.g);
      const moved = a.target && a.target.distanceTo(w.pos) > 0.3;
      a.pose = w.pose; a.face = w.face || 0; a.act = w.act; a.i = w.i; a.look = w.look; this.dress(a);
      if (moved && !REDUCED) {
        const from = this.islandOf(a.g.position), to = this.islandOf(w.pos);
        if (from !== to) { // fly there
          if (a.ride) this.dropCar(a.ride.car);
          const p0 = this.padOf(from, to), p1 = this.padOf(to, from), car = this.takeCar(w.look && w.look.shirt);
          this.passenger(car, w.look); car.position.copy(p0); a.g.visible = false;
          a.ride = { car, p0, p1, t: 0, dest: w.pos.clone() }; a.route = null;
        } else { a.route = [a.g.position.clone(), w.pos.clone()]; a.routeT = 0; }
      } else if (!moved) { if (!a.ride && !a.route) a.g.position.copy(w.pos); }
      else { a.g.position.copy(w.pos); }
      a.target = w.pos.clone();
    }
    // reserves commuting by car (lobby ↔ hub, pool ↔ hub, lobby ↔ pool)
    for (const c of this.commuters) this.dropCar(c.car);
    const legs = [['lobby', 'hub'], ['pool', 'hub'], ['lobby', 'pool']];
    this.commuters = st.walk.map((o, k) => { const [a, b] = legs[k % legs.length], car = this.takeCar(); this.passenger(car, o.look); return { car, id: o.id, p0: this.padOf(a, b), p1: this.padOf(b, a), sp: [0.09, 0.12, 0.07][k % 3], ph: k * 0.37 }; });
    this.pickables = this.pickables.filter((o) => o.parent);
  },
  dress(a) {
    const p = a.g.userData.parts; if (a.dressed === a.pose + a.act) return; a.dressed = a.pose + a.act;
    for (const k of ['acc', 'acc2', 'shades']) if (a[k]) { a[k].parent && a[k].parent.remove(a[k]); a[k] = null; }
    const pose = a.pose;
    if (pose === 'paddle') { const pd = new THREE.Group(); const bat = at(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 14), mat('#e63946')), 0, -0.85, 0.12); bat.rotation.x = Math.PI / 2; pd.add(bat); p.armR.add(pd); a.acc = pd; }
    if (pose === 'cue') { const cue = cyl(0.025, 0.035, 2.2, '#b08968', 6); cue.rotation.x = Math.PI / 2.4; cue.position.set(0, -0.6, 0.7); p.armR.add(cue); a.acc = cue; }
    if (pose === 'lift') { const bar = new THREE.Group(); bar.add(cyl(0.035, 0.035, 1.9, '#94a3b8')); for (const y of [-0.9, 0.9]) bar.add(at(cyl(0.28, 0.28, 0.12, '#1f2937'), 0, y, 0)); bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.55, 0.1); p.body.add(bar); a.acc = bar; }
    if (pose === 'clip') { const cb = box(0.4, 0.5, 0.04, '#e0f2fe'); cb.position.set(0, -0.6, 0.25); p.armR.add(cb); a.acc = cb; }
    if (pose === 'sitpool' || (pose === 'swim' && a.i === 1) || pose === 'float') { const s = box(0.42, 0.08, 0.05, '#111'); s.position.set(0, 0.03, 0.29); p.head.add(s); a.shades = s; const dr = new THREE.Group(); drink(dr); p.armR.add(dr); a.acc = dr; }
    if (pose === 'float') { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.2, 10, 24), mat('#ff8fab')); ring.rotation.x = Math.PI / 2; ring.position.y = 0.55; a.g.add(ring); a.acc2 = ring; }
  },
  spot(act, i) {
    const H = ISL.hub, L = (x, z) => V(H.x + x, H.y + 0.3, H.z + z), P = ISL.pool, pc = (x, z, y = 0.3) => V(P.x + x, P.y + y, P.z + z);
    switch (act) {
      case 'pingpong': return { pose: 'paddle', pos: L(-4.5, i ? 2.15 : -2.15), face: i ? Math.PI : 0 };
      case 'pool': return { pose: 'cue', pos: L(i ? 4.0 : 0, i ? 0.4 : -0.4), face: i ? -Math.PI / 2 : Math.PI / 2 };
      case 'hoop': return { pose: 'shoot', pos: L(6.6, -1.2), face: Math.atan2(2.6, -2.8) };
      case 'arcade': return { pose: 'arcade', pos: L(-8.7, i ? 3 : -3), face: -Math.PI / 2 };
      case 'swim': return { pose: 'swim', pos: pc(i ? 1.7 : -1.6, i ? 1.0 : -0.6, -1.0), face: i ? -0.6 : 0.5 };
      case 'float': return { pose: 'float', pos: pc(0.3, 1.9, -0.8), face: 0.3 };
      case 'chill': return { pose: 'sitpool', pos: [pc(-1.8, -4.05), pc(1.6, -4.05), pc(-4.05, 1.6)][i], face: i === 2 ? Math.PI / 2 : 0 };
      case 'beach': { const l = this.loungers[i]; return l ? { pose: 'lie', pos: l.pos.clone(), face: l.ry } : null; }
    }
    return null;
  },
  pose(a, t) {
    const p = a.g.userData.parts, s = (f, k = 1) => Math.sin(t * f + (a.i || 0) * 1.3) * k;
    for (const k of ['armL', 'armR', 'legL', 'legR']) p[k].rotation.set(0, 0, 0); p.hips.position.y = 0; p.hips.rotation.set(0, 0, 0); p.body.rotation.set(0, 0, 0); p.head.rotation.set(0, 0, 0);
    if (a.route) { p.legL.rotation.x = s(9, 0.6); p.legR.rotation.x = -s(9, 0.6); p.armL.rotation.x = -s(9, 0.5); p.armR.rotation.x = s(9, 0.5); p.hips.position.y = Math.abs(s(9, 0.05)); return; }
    switch (a.pose) {
      case 'type': p.armL.rotation.x = p.armR.rotation.x = -1.2 + s(14, 0.08); p.head.rotation.x = 0.15; break;
      case 'wave': p.armR.rotation.z = 2.6 + s(6, 0.35); break;
      case 'clip': p.armR.rotation.x = -1.1; p.head.rotation.x = 0.3; p.head.rotation.y = s(1.2, 0.2); break;
      case 'lift': { const k = (Math.sin(t * 2.4) + 1) / 2; p.armL.rotation.z = -(2.3 + k * 0.7); p.armR.rotation.z = 2.3 + k * 0.7; if (a.acc) a.acc.position.y = 1.15 + k * 0.55; break; }
      case 'cheer': p.armL.rotation.z = -2.6; p.armR.rotation.z = 2.6; p.hips.position.y = Math.max(0, s(5, 0.35)); break;
      case 'paddle': p.armR.rotation.x = -1 + s(6.6, 0.6); p.hips.position.y = Math.abs(s(3.3, 0.04)); break;
      case 'cue': p.body.rotation.x = 0.45; p.armR.rotation.x = -1.3 + Math.max(0, s(2.6, 0.4)); p.armL.rotation.x = -1.4; break;
      case 'shoot': { const k = (t * 0.6 + (a.i || 0)) % 1; p.armL.rotation.x = p.armR.rotation.x = k < 0.15 ? -2.9 : -2.2; p.hips.position.y = k < 0.15 ? 0.25 : 0; break; }
      case 'arcade': p.armL.rotation.x = p.armR.rotation.x = -1.1 + s(18, 0.1); break;
      case 'swim': p.hips.position.y = s(2, 0.06); p.armL.rotation.x = -1.6 + s(3, 0.4); p.armR.rotation.x = a.i === 1 ? -1.4 : -1.6 - s(3, 0.4); break;
      case 'float': p.hips.position.y = s(1.6, 0.05) - 0.35; p.legL.rotation.x = p.legR.rotation.x = -1.5; p.armR.rotation.x = -1.2; break;
      case 'sitpool': p.legL.rotation.x = p.legR.rotation.x = -1.3 + s(2, 0.15); p.hips.position.y = -0.55; p.armR.rotation.x = -1.4; p.armL.rotation.z = -0.4; break;
      case 'sit': p.legL.rotation.x = p.legR.rotation.x = -1.5; p.hips.position.y = -0.28; p.head.rotation.x = 0.25 + s(0.7, 0.08); p.armL.rotation.x = p.armR.rotation.x = -0.7; break;
      case 'lie': p.hips.rotation.x = -1.45; p.hips.position.y = 0.1; p.armL.rotation.z = -0.25; p.armR.rotation.z = 0.25; break;
    }
  },

  // ------------------------------------------------------------ camera focus + bubbles
  focus(meta) {
    this.touched = true; let tgt, dist;
    if (!meta) { tgt = V(0, 0, 0); dist = this.homeDist(); }
    else if (meta.type === 'lounge') { tgt = V(0, 1, 0); dist = 34; }
    else if (meta.type === 'lobby') { tgt = V(ISL.lobby.x, ISL.lobby.y + 1, ISL.lobby.z); dist = 34; }
    else { const a = this.agents.get(meta.id), r = this.rooms[meta.id], out = r && !r.agentAt && a; if (out) tgt = a.g.position.clone().setY(a.g.position.y + 1); else if (r) { tgt = new THREE.Vector3(); r.g.getWorldPosition(tgt); tgt.y += 1; } else tgt = V(0, 0, 0); dist = 24; }
    const dir = this.cam.position.clone().sub(this.ctl.target).normalize();
    this.focusTarget = { tgt, cam: tgt.clone().add(dir.multiplyScalar(dist)), t: REDUCED ? 1 : 0 };
  },
  say(id, text) {
    let a = this.agents.get(id);
    if (a && !a.g.visible && a.ride) a = { g: a.ride.car };
    if (!a && this.rooms[id]) { const p = new THREE.Vector3(); this.rooms[id].g.getWorldPosition(p); a = { g: { position: p.add(V(0, 1.5, 0)) } }; }
    if (!a) return;
    (this.saying || []).forEach((x) => { if (x.id === id) x.until = 0; });
    const el = document.createElement('div'); el.className = 'b3'; el.textContent = text; this.bubbles.appendChild(el);
    (this.saying = this.saying || []).push({ el, a, id, until: performance.now() + 2600 });
  },

  // ------------------------------------------------------------ frame loop
  loop() {
    requestAnimationFrame(() => this.loop());
    if (!document.getElementById('eco').classList.contains('on') || document.hidden) return;
    const dt = Math.min(this.clock.getDelta(), 0.05), t = this.clock.elapsedTime;
    if (this.focusTarget) { const f = this.focusTarget; f.t = Math.min(1, f.t + dt * 1.5); const e = f.t * f.t * (3 - 2 * f.t); this.ctl.target.lerp(f.tgt, e); this.cam.position.lerp(f.cam, e); if (f.t >= 1) this.focusTarget = null; }
    this.ctl.update();
    if (!REDUCED) {
      this.clouds.rotation.y = t * 0.004; this.beacon.rotation.y = t * 0.5; this.beacon.position.y = 9 + Math.sin(t * 1.2) * 0.3;
      for (const c of this.traffic) { const a = t * c.sp + c.ph, x = Math.cos(a) * c.r, z = Math.sin(a) * c.r; c.g.position.set(x, c.y + Math.sin(t * 1.3 + c.ph) * 0.4, z); this.faceAlong(c.g, a, c.sp); }
      for (const c of this.commuters) { const k = (t * c.sp + c.ph) % 2, fw = k < 1, u = fw ? k : 2 - k, e = Math.min(1, Math.max(0, (u - 0.1) / 0.8)), ee = e * e * (3 - 2 * e);
        const pos = this.arc(c.p0, c.p1, ee, 9), nxt = this.arc(c.p0, c.p1, Math.min(1, ee + 0.01), 9); c.car.position.copy(pos).add(V(0, 0.45, 0)); if (e > 0 && e < 1) c.car.lookAt(fw ? nxt.add(V(0, 0.45, 0)) : this.arc(c.p0, c.p1, Math.max(0, ee - 0.01), 9).add(V(0, 0.45, 0))); }
      const pps = [...this.agents.values()].filter((a) => a.act === 'pingpong' && !a.ride && !a.route).length === 2; this.ppBall.visible = pps;
      if (pps) { const k = (Math.sin(t * 3.4) + 1) / 2; this.ppBall.position.set(-4.5, 1.25 + Math.abs(Math.sin(t * 6.8)) * 0.35, -1.25 + k * 2.5); }
      const sh = [...this.agents.values()].find((a) => a.pose === 'shoot' && !a.route && !a.ride); this.ball.visible = !!sh;
      if (sh) { const k = (t * 0.6 + (sh.i || 0)) % 1, from = sh.g.position.clone().add(V(0, 2.6, 0)).sub(this.lounge.position), to = this.rimWorld.clone().sub(this.lounge.position);
        if (k < 0.15) this.ball.position.copy(from); else if (k < 0.75) { const u = (k - 0.15) / 0.6; this.ball.position.lerpVectors(from, to, u); this.ball.position.y += Math.sin(u * Math.PI) * 2.2; } else { const u = (k - 0.75) / 0.25; this.ball.position.copy(to); this.ball.position.y -= u * 2.6; } }
      for (const r of Object.values(this.rooms)) { if (r.zzz) r.zzz.children.forEach((z) => { const k = (t * 0.35 + z.userData.k / 3) % 1; z.position.set(k * 0.6, k * 1.6, 0); z.material.opacity = Math.sin(k * Math.PI); }); if (r.drone) { r.drone.position.y = 3.2 + Math.sin(t * 2) * 0.25; r.drone.rotation.y = t * 0.8; } }
    }
    for (const a of this.agents.values()) {
      if (a.ride) { const R = a.ride; R.t += dt / 5; const e = Math.min(1, R.t), ee = e * e * (3 - 2 * e);
        const pos = this.arc(R.p0, R.p1, ee, 11); R.car.position.copy(pos).add(V(0, 0.45, 0)); R.car.lookAt(this.arc(R.p0, R.p1, Math.min(1, ee + 0.01), 11).add(V(0, 0.45, 0)));
        if (e >= 1) { this.dropCar(R.car); a.ride = null; a.g.visible = true; a.route = [R.p1.clone(), R.dest]; a.routeT = 0; } continue; }
      if (a.route) { a.routeT += dt / 1.8; const [p0, p1] = a.route, u = Math.min(1, a.routeT); a.g.position.lerpVectors(p0, p1, u); a.g.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z); if (u >= 1) { a.route = null; a.g.position.copy(p1); } }
      else a.g.rotation.y = a.face || 0;
      if (!REDUCED) this.pose(a, t);
    }
    if (this.saying && this.saying.length) {
      const rc = this.wrap.getBoundingClientRect(), now = performance.now();
      this.saying = this.saying.filter((s) => { if (now > s.until) { s.el.remove(); return false; }
        const v = s.a.g.position.clone().add(V(0, 2.9, 0)).project(this.cam), vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
        s.el.style.display = vis ? '' : 'none'; s.el.style.transform = `translate(${((v.x + 1) / 2) * rc.width}px, ${((1 - v.y) / 2) * rc.height}px) translate(-50%, -100%)`; return true; });
    }
    this.r.render(this.scene, this.cam);
  },
  faceAlong(g, a, sp) { const dx = -Math.sin(a) * Math.sign(sp), dz = Math.cos(a) * Math.sign(sp); g.rotation.set(0, Math.atan2(dx, dz), Math.sign(sp) * -0.12); },
};
window.Island3D = I;
I.init();
