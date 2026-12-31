// Malonians in 3D: spin (drag), zoom (scroll / pinch), tap a sector. Day and night follow the real sun in London.
// The page (index.html) owns the data; it calls Island3D.sync(state) after each render. Falls back to the 2D SVG if WebGL is missing.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const S = 11, T = 10;                                    // grid step and tile size (world units)
const TX = (a) => (a - 1.5) * S, TZ = (b) => (b - 1.5) * S; // tile centre
const ROOMS = { jobs: [0, 0], savings: [1, 0], invest: [2, 0], amazon: [0, 1], tiktok: [0, 2], gym: [1, 2] };
const LOUNGE = { x: 0, z: TZ(1), w: 2 * T + (S - T), d: T };   // tiles (1,1)+(2,1)
const LOBBY = { x: TX(3), z: (TZ(0) + TZ(1)) / 2, w: T, d: 2 * T + (S - T) };
const POOL = { x: TX(2), z: TZ(2) };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- helpers
const mats = new Map();
function mat(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts }));
  return mats.get(k);
}
function box(w, h, d, color, opts) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts)); m.castShadow = m.receiveShadow = true; return m; }
function cyl(rt, rb, h, color, seg = 12, opts) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, opts)); m.castShadow = m.receiveShadow = true; return m; }
function sph(r, color, opts) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(color, opts)); m.castShadow = true; return m; }
function at(o, x, y, z) { o.position.set(x, y, z); return o; }
function label(text, sub, color = '#0b1220') {
  const c = document.createElement('canvas'), g = c.getContext('2d'), W = 512, H = sub ? 150 : 100;
  c.width = W; c.height = H;
  g.fillStyle = 'rgba(11,18,32,.86)'; g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 4;
  const r = 34; g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, r); g.fill(); g.stroke();
  g.fillStyle = '#f1f5f9'; g.font = '700 54px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, W / 2, sub ? 52 : H / 2);
  if (sub) { g.fillStyle = color; g.font = '700 34px Inter, system-ui, sans-serif'; g.fillText(sub.toUpperCase(), W / 2, 110); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  sp.scale.set(5.2, 5.2 * H / W, 1); sp.renderOrder = 10; return sp;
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
function shades(p) { const s = box(0.42, 0.08, 0.05, '#111'); s.position.set(0, 0.03, 0.29); p.head.add(s); }
function drink(parent, x = 0, y = -0.7, z = 0.1) { const g = new THREE.Group(); const c = cyl(0.09, 0.06, 0.22, '#ffd166', 10, { transparent: true, opacity: 0.85 }); g.add(c); const u = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.08, 8), mat('#ff006e')); u.position.y = 0.18; g.add(u); g.position.set(x, y, z); parent.add(g); }
function zzz() { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#c4b5fd'; x.font = 'italic 700 52px Georgia'; x.textAlign = 'center'; x.fillText(i === 2 ? 'Z' : 'z', 32, 50); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.scale.setScalar(0.5 + i * 0.15); s.userData.k = i; g.add(s); } g.userData.zzz = true; return g; }

// ---------------------------------------------------------------- the module
const I = {
  active: false, agents: new Map(), state: null, focusTarget: null,
  init() {
    const host = document.querySelector('#eco .island');
    if (!host) return;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); } catch (e) { return; }
    if (!renderer.getContext()) return;
    this.host = host; this.r = renderer;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    const wrap = document.getElementById('eco3d'); wrap.appendChild(renderer.domElement);
    this.wrap = wrap; this.bubbles = document.getElementById('eco3dBubbles');
    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x8fd3ff, 90, 190);
    const cam = this.cam = new THREE.PerspectiveCamera(38, 1, 0.5, 500);
    cam.position.set(46, 40, 52);
    const ctl = this.ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true; ctl.dampingFactor = 0.08; ctl.enablePan = false;
    ctl.minDistance = 10; ctl.maxDistance = 170; ctl.maxPolarAngle = Math.PI * 0.44; ctl.minPolarAngle = 0.25;
    ctl.target.set(0, 0, 2); ctl.rotateSpeed = 0.7; ctl.zoomSpeed = 0.9; ctl.addEventListener('start', () => { this.touched = true; });
    this.lights(); this.world(); this.sky(new Date());
    // picking
    const ray = new THREE.Raycaster(), v = new THREE.Vector2(); let down = null;
    renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    renderer.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const rc = renderer.domElement.getBoundingClientRect();
      v.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(v, cam);
      const hit = ray.intersectObjects(this.pickables, true).find((h) => this.pickOf(h.object));
      const pk = hit && this.pickOf(hit.object); if (!pk) return;
      if (pk.type === 'sector') window.ecoOpen && window.ecoOpen(pk.id);
      else if (pk.type === 'lounge') window.ecoOpenLounge && window.ecoOpenLounge();
      else if (pk.type === 'lobby') window.ecoOpenLobby && window.ecoOpenLobby();
    });
    renderer.domElement.addEventListener('pointermove', (e) => {
      if (e.buttons) return; const rc = renderer.domElement.getBoundingClientRect();
      v.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1); ray.setFromCamera(v, cam);
      const hit = ray.intersectObjects(this.pickables, true).find((h) => this.pickOf(h.object));
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    });
    new ResizeObserver(() => this.resize()).observe(wrap); this.resize();
    { const dir = cam.position.clone().sub(ctl.target).normalize(); cam.position.copy(ctl.target).add(dir.multiplyScalar(this.homeDist())); }
    host.classList.add('is3d'); this.active = true;
    setInterval(() => this.sky(new Date()), 60000);
    this.clock = new THREE.Clock(); this.loop();
    if (window.ECO3D_STATE) this.sync(window.ECO3D_STATE);
    window.ecoFit && window.ecoFit();
  },
  pickables: [],
  pickOf(o) { while (o) { if (o.userData && o.userData.pick) return o.userData.pick; o = o.parent; } return null; },
  homeDist() { const a = this.cam.aspect || 1.6; return a < 1 ? 70 / Math.max(0.5, a) : a < 1.4 ? 85 : 72; },
  resize() { const w = this.wrap.clientWidth || 1, h = this.wrap.clientHeight || 1; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    if (!this.touched && this.ctl) { const dir = this.cam.position.clone().sub(this.ctl.target).normalize(); this.cam.position.copy(this.ctl.target).add(dir.multiplyScalar(this.homeDist())); } },

  // ------------------------------------------------------------ lights + sky
  lights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0xcfeaff, 0xe9d6a8, 0.9); s.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    const c = sun.shadow.camera; c.left = c.bottom = -45; c.right = c.top = 45; c.near = 1; c.far = 220; s.add(sun); s.add(sun.target);
    this.moon = new THREE.DirectionalLight(0x9db4ff, 0); this.moon.position.set(-40, 60, -30); s.add(this.moon);
    // stars
    const g = new THREE.BufferGeometry(), n = 700, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.45, r = 230; pos.set([r * Math.cos(th) * Math.sin(ph), r * Math.cos(ph), r * Math.sin(th) * Math.sin(ph)], i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0, fog: false })); s.add(this.stars);
    this.moonDisc = new THREE.Mesh(new THREE.SphereGeometry(5, 20, 14), new THREE.MeshBasicMaterial({ color: 0xf1f5ff, fog: false, transparent: true, opacity: 0 })); this.moonDisc.position.set(-120, 110, -150); s.add(this.moonDisc);
    this.nightLights = [];
  },
  sunPos(d) { // approximate solar altitude/azimuth for London
    const lat = 51.5 * Math.PI / 180, lon = -0.13;
    const start = new Date(d.getFullYear(), 0, 0), n = Math.floor((d - start) / 864e5);
    const decl = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + n) / 365);
    const B = 2 * Math.PI * (n - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const utcMin = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
    const solar = utcMin + eot + 4 * lon, H = (solar / 4 - 180) * Math.PI / 180;
    const alt = Math.asin(Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat));
    return { alt, az };
  },
  sky(d) {
    const q = new URLSearchParams(location.search).get('time'); // ?time=21:30 to preview
    if (q && /^\d{1,2}:\d{2}$/.test(q)) { const [h, m] = q.split(':'); d = new Date(d); d.setHours(+h, +m, 0, 0); }
    const { alt, az } = this.sunPos(d), deg = alt * 180 / Math.PI;
    const day = THREE.MathUtils.smoothstep(deg, -4, 10), dusk = Math.max(0, 1 - Math.abs(deg - 1) / 9) * (deg > -8 ? 1 : 0);
    const cDay = new THREE.Color(0x8fd3ff), cDusk = new THREE.Color(0xf4a073), cNight = new THREE.Color(0x0b1a36);
    const sky = cNight.clone().lerp(cDay, day).lerp(cDusk, dusk * 0.75);
    this.scene.background = sky; this.scene.fog.color.copy(sky);
    const r = 120, el = Math.max(alt, 0.05);
    this.sun.position.set(-r * Math.cos(el) * Math.sin(az), r * Math.sin(el), r * Math.cos(el) * Math.cos(az));
    this.sun.intensity = 2.6 * day; this.sun.color.set(0xffffff).lerp(new THREE.Color(0xffb067), dusk);
    this.hemi.intensity = 0.7 + 0.3 * day; this.hemi.color.set(0x7d93d6).lerp(new THREE.Color(0xcfeaff), day); this.hemi.groundColor.set(0x3a3550).lerp(new THREE.Color(0xe9d6a8), day);
    this.moon.intensity = 1.2 * (1 - day);
    this.stars.material.opacity = Math.max(0, 1 - day * 1.6); this.moonDisc.material.opacity = Math.max(0, 1 - day * 1.4);
    this.r && (this.r.toneMappingExposure = 1.15 - 0.05 * day);
    const night = 1 - day; this.night = night;
    for (const m of this.glow || []) m.emissiveIntensity = m.userData.base * (0.15 + night * 1.1);
    for (const l of this.nightLights) l.intensity = l.userData.base * night;
    if (this.water) this.water.material.color.set(0x1d6fa5).lerp(new THREE.Color(0x0a2a4a), night * 0.8);
    const chip = document.getElementById('ecoTimeChip');
    if (chip) chip.textContent = (deg > 6 ? 'Day' : deg > -6 ? (d.getHours() < 12 ? 'Sunrise' : 'Sunset') : 'Night') + ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  },
  glowMat(color, emissive, base = 1) { const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: base, roughness: 0.6 }); m.userData.base = base; (this.glow = this.glow || []).push(m); return m; },
  lamp(x, y, z, color = 0xffb35c, base = 6, dist = 16) { const l = new THREE.PointLight(color, 0, dist, 1.6); l.position.set(x, y, z); l.userData.base = base; this.scene.add(l); this.nightLights.push(l); return l; },

  // ------------------------------------------------------------ static world
  world() {
    const s = this.scene;
    // sea
    const wg = new THREE.PlaneGeometry(420, 420, 60, 60); wg.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0x1d6fa5, roughness: 0.35, metalness: 0.1 }));
    this.water.position.y = -0.9; this.water.receiveShadow = true; s.add(this.water); this.waterBase = wg.attributes.position.array.slice();
    const shallow = new THREE.Mesh(new THREE.CircleGeometry(48, 48), new THREE.MeshStandardMaterial({ color: 0x48cae4, transparent: true, opacity: 0.55, roughness: 0.3 }));
    shallow.rotation.x = -Math.PI / 2; shallow.scale.set(1, 0.92, 1); shallow.position.y = -0.82; s.add(shallow);
    // island (rounded sand slab)
    const sh = new THREE.Shape(), R = 6, E = 2 * S + 3.5;
    sh.moveTo(-E + R, -E); sh.lineTo(E - R, -E); sh.quadraticCurveTo(E, -E, E, -E + R); sh.lineTo(E, E - R); sh.quadraticCurveTo(E, E, E - R, E); sh.lineTo(-E + R, E); sh.quadraticCurveTo(-E, E, -E, E - R); sh.lineTo(-E, -E + R); sh.quadraticCurveTo(-E, -E, -E + R, -E);
    const ig = new THREE.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: true, bevelSize: 1.2, bevelThickness: 0.8, bevelSegments: 3, curveSegments: 10 });
    ig.rotateX(Math.PI / 2); const isl = new THREE.Mesh(ig, mat('#f3d9a4')); isl.position.y = -0.8; isl.receiveShadow = true; s.add(isl);
    // rooms
    this.rooms = {};
    for (const [id, [a, b]] of Object.entries(ROOMS)) {
      const g = new THREE.Group(); g.position.set(TX(a), 0, TZ(b)); s.add(g);
      const floor = box(T, 0.3, T, '#d0f4de'); floor.position.y = 0.15; g.add(floor); floor.userData.pick = { type: 'sector', id };
      this.pickables.push(floor);
      if (a === 0) this.wall(g, -T / 2, 0, 'z');      // west outer wall
      if (b === 0) this.wall(g, 0, -T / 2, 'x');      // north outer wall
      const lab = label('Room', ''); lab.position.set(0, 4.6, -T / 2 + 0.5); g.add(lab);
      const props = new THREE.Group(); g.add(props);
      this.rooms[id] = { g, floor, lab, props, key: '' };
    }
    this.loungeArt(); this.lobbyArt(); this.poolArt(); this.beachArt();
  },
  wall(g, x, z, along) {
    const w = along === 'x' ? box(T, 2.6, 0.3, '#efe3cc') : box(0.3, 2.6, T, '#efe3cc');
    w.position.set(x, 1.6, z); g.add(w);
    for (const k of [-2.4, 2.4]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.2), this.glowMat(0xbde0fe, 0xffd27a, 0.9));
      if (along === 'x') { win.position.set(x + k, 1.8, z + 0.17); } else { win.rotation.y = Math.PI / 2; win.position.set(x + 0.17, 1.8, z + k); }
      g.add(win);
    }
  },
  loungeArt() {
    const g = new THREE.Group(); g.position.set(LOUNGE.x, 0, LOUNGE.z); this.scene.add(g); this.lounge = g;
    const fl = box(LOUNGE.w, 0.32, LOUNGE.d, '#dfe4fb'); fl.position.y = 0.16; g.add(fl); fl.userData.pick = { type: 'lounge' }; this.pickables.push(fl);
    const rug = box(7, 0.02, 6, '#cdb4db'); rug.position.set(2, 0.33, 0); g.add(rug);
    const lw = box(0.3, 1.4, LOUNGE.d, '#e9dcc3'); lw.position.set(-LOUNGE.w / 2, 1.0, 0); g.add(lw);
    // ping-pong table (along z)
    const pp = new THREE.Group(); pp.position.set(-4.5, 0.32, 0); g.add(pp);
    const top = box(1.5, 0.1, 2.7, '#2a9d8f'); top.position.y = 0.75; pp.add(top);
    const net = box(1.6, 0.18, 0.04, '#f8f9fa'); net.position.y = 0.88; pp.add(net);
    for (const [x, z] of [[-0.6, -1.2], [0.6, -1.2], [-0.6, 1.2], [0.6, 1.2]]) pp.add(at(box(0.08, 0.72, 0.08, '#495057'), x, 0.36, z));
    this.ppBall = sph(0.07, '#ffffff'); this.ppBall.position.set(-4.5, 1.3, 0); g.add(this.ppBall);
    // pool table
    const pt = new THREE.Group(); pt.position.set(2, 0.32, 0); g.add(pt);
    pt.add(at(box(3.0, 0.22, 1.7, '#6f4518'), 0, 0.82, 0)); pt.add(at(box(2.7, 0.04, 1.4, '#2d6a4f'), 0, 0.95, 0));
    for (const [x, z] of [[-1.3, -0.7], [1.3, -0.7], [-1.3, 0.7], [1.3, 0.7]]) pt.add(at(box(0.16, 0.72, 0.16, '#5a3612'), x, 0.36, z));
    [['#ffd166', -0.4, 0.1], ['#e63946', 0.2, -0.2], ['#fff', 0.6, 0.3], ['#264653', -0.1, 0.4], ['#219ebc', 0.9, -0.3]].forEach(([c, x, z]) => pt.add(at(sph(0.07, c), x, 1.04, z)));
    // basketball hoop (north-east corner, facing the room)
    const hp = new THREE.Group(); hp.position.set(9.2, 0.32, -4.0); g.add(hp);
    hp.add(at(cyl(0.08, 0.1, 3.4, '#495057'), 0, 1.7, 0)); const bb = box(1.3, 0.85, 0.06, '#ffffff'); bb.position.set(0, 3.5, 0.18); hp.add(bb);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 20), mat('#f77f00')); rim.rotation.x = Math.PI / 2; rim.position.set(0, 3.1, 0.5); hp.add(rim);
    hp.rotation.y = -0.6; this.rimWorld = new THREE.Vector3(); rim.updateWorldMatrix(true, false); rim.getWorldPosition(this.rimWorld);
    this.ball = sph(0.13, '#f77f00'); this.ball.visible = false; g.add(this.ball);
    // arcade cabinets against the west wall
    for (const z of [-3, 3]) { const c = new THREE.Group(); c.position.set(-9.8, 0.32, z); g.add(c); c.add(at(box(0.8, 1.9, 0.9, '#560bad'), 0, 0.95, 0)); const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.5), this.glowMat(0x4cc9f0, 0x4cc9f0, 0.9)); sc.rotation.y = Math.PI / 2; sc.position.set(0.41, 1.35, 0); c.add(sc); }
    this.lamp(0, 3.5, LOUNGE.z, 0xffe2b0, 5, 22);
  },
  lobbyArt() {
    const g = new THREE.Group(); g.position.set(LOBBY.x, 0, LOBBY.z); this.scene.add(g); this.lobby = g;
    const fl = box(LOBBY.w, 0.32, LOBBY.d, '#eef1f6'); fl.position.y = 0.16; g.add(fl); fl.userData.pick = { type: 'lobby' }; this.pickables.push(fl);
    const nw = box(LOBBY.w, 2.8, 0.3, '#e4d3b3'); nw.position.set(0, 1.7, -LOBBY.d / 2); g.add(nw);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, LOBBY.d), new THREE.MeshStandardMaterial({ color: 0xbde0fe, transparent: true, opacity: 0.25, roughness: 0.1 })); glass.position.set(-LOBBY.w / 2, 1.4, 0); g.add(glass);
    // deployment board
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d');
    x.fillStyle = '#1d3557'; x.fillRect(0, 0, 512, 256); x.fillStyle = '#a8dadc'; x.font = '700 40px Inter, system-ui'; x.textAlign = 'center'; x.fillText('AWAITING DEPLOYMENT', 256, 100); x.fillStyle = '#fff'; x.font = '800 64px Inter, system-ui'; x.fillText('14 RESERVES', 256, 180);
    const brd = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), emissive: 0xffffff, emissiveMap: new THREE.CanvasTexture(c), emissiveIntensity: 0.25 })); brd.position.set(0, 2.1, -LOBBY.d / 2 + 0.17); g.add(brd);
    // chairs: two rows of five
    this.seats = [];
    for (const x2 of [-2.2, 1.6]) for (let k = 0; k < 5; k++) { const z = -8 + k * 3.2; const ch = new THREE.Group(); ch.position.set(x2, 0.32, z); g.add(ch); ch.add(at(box(0.9, 0.12, 0.9, '#457b9d'), 0, 0.5, 0)); ch.add(at(box(0.12, 0.9, 0.9, '#1d3557'), -0.45, 0.95, 0)); for (const [a, b] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) ch.add(at(box(0.07, 0.5, 0.07, '#264653'), a, 0.25, b)); this.seats.push(new THREE.Vector3(LOBBY.x + x2, 0.32, LOBBY.z + z)); }
    const desk = box(1.2, 1.1, 3, '#f8f9fa'); desk.position.set(0, 0.87, 8.2); g.add(desk);
    const plant = new THREE.Group(); plant.position.set(3.6, 0.32, 9.4); plant.add(at(cyl(0.35, 0.28, 0.6, '#bc6c25'), 0, 0.3, 0)); plant.add(at(sph(0.7, '#52b788'), 0, 1.1, 0)); g.add(plant);
    const lab = label('Lobby', 'reserves'); lab.position.set(0, 4.6, -LOBBY.d / 2 + 0.6); g.add(lab);
    this.lamp(LOBBY.x, 3.5, LOBBY.z, 0xfff1c9, 5, 22);
  },
  poolArt() {
    const g = new THREE.Group(); g.position.set(POOL.x, 0, POOL.z); this.scene.add(g);
    const deck = '#efe9dc', W = 7.4;
    for (const [x, z, w, d] of [[0, -(W / 2 + 0.7), T, 1.4], [0, W / 2 + 0.7, T, 1.4], [-(W / 2 + 0.7), 0, 1.4, W], [W / 2 + 0.7, 0, 1.4, W]]) { const b = box(w, 0.3, d, deck); b.position.set(x, 0.15, z); g.add(b); }
    const basin = box(W, 0.1, W, '#0077b6'); basin.position.y = -0.4; g.add(basin);
    this.poolWater = new THREE.Mesh(new THREE.BoxGeometry(W, 0.5, W), this.glowMat(0x48cae4, 0x22d3ee, 0.25)); this.poolWater.material.transparent = true; this.poolWater.material.opacity = 0.88; this.poolWater.position.y = -0.1; g.add(this.poolWater);
    const lad = new THREE.Group(); lad.position.set(W / 2 - 0.2, 0, 1); for (const z of [-0.3, 0.3]) lad.add(at(cyl(0.04, 0.04, 1.4, '#adb5bd'), 0, 0.4, z)); g.add(lad);
    const umb = new THREE.Group(); umb.position.set(-(W / 2 + 0.7), 0, -(W / 2 + 0.7)); umb.add(at(cyl(0.05, 0.05, 2.6, '#6c757d'), 0, 1.3, 0)); const top = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.6, 10), mat('#ff006e')); top.position.y = 2.7; umb.add(top); g.add(umb);
    this.lamp(POOL.x, 0.2, POOL.z, 0x48cae4, 4, 10);
    // tiki bar on the sand by the pool
    const tb = new THREE.Group(); tb.position.set(TX(3) - 1, 0, TZ(2) + 2); this.scene.add(tb);
    tb.add(at(box(3.2, 1.1, 1.2, '#8d6748'), 0, 0.55, 0));
    for (const [x, z] of [[-1.5, -0.9], [1.5, -0.9], [-1.5, 0.9], [1.5, 0.9]]) tb.add(at(cyl(0.08, 0.1, 2.6, '#7a5638'), x, 1.3, z));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 1.4, 8), mat('#e9c46a')); roof.position.y = 3.2; roof.castShadow = true; tb.add(roof);
    [['#ffd166', -1], ['#ff8fab', -0.3], ['#06d6a0', 0.4], ['#ffd166', 1.1]].forEach(([c, x]) => tb.add(at(cyl(0.09, 0.07, 0.24, c, 10), x, 1.23, 0)));
    for (const x of [-2.2, 2.2]) { tb.add(at(cyl(0.05, 0.05, 2.2, '#6f4518'), x, 1.1, 1.2)); const fl = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 8), this.glowMat(0xff9e00, 0xff7b00, 1.4)); fl.position.set(x, 2.4, 1.2); tb.add(fl); }
    this.lamp(tb.position.x, 2.6, tb.position.z + 1.2, 0xff9e3d, 7, 14);
  },
  beachArt() {
    const s = this.scene;
    this.loungers = [[-15.5, 16.6], [-8, 17.2], [-0.5, 17.6], [7.5, 17.2], [17.5, 12]];
    this.loungers.forEach(([x, z], i) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = 0.15 * (i % 2 ? 1 : -1); s.add(g);
      g.add(at(box(1.0, 0.18, 2.4, '#ffffff'), 0, 0.42, 0)); { const back = at(box(1.0, 0.18, 0.9, '#ffffff'), 0, 0.75, -1.05); back.rotation.x = -0.6; g.add(back); }
      for (const z2 of [-0.4, 0.4]) g.add(at(box(1.02, 0.02, 0.25, '#90e0ef'), 0, 0.52, z2));
      const u = new THREE.Group(); u.position.set(1.3, 0, -0.4); u.add(at(cyl(0.05, 0.05, 2.8, '#6c757d'), 0, 1.4, 0)); const top = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.6, 10), mat(['#f77f00', '#06d6a0', '#ef476f'][i % 3])); top.position.y = 2.9; top.castShadow = true; u.add(top); g.add(u);
    });
    for (const [x, z, k] of [[-22, 6, 1], [-12, 22, 0.9], [4, 23, 1.05], [24, -2, 0.95], [-23, -18, 0.85], [22, 21, 0.9]]) this.palm(x, z, k);
    // jetty + boat
    const j = new THREE.Group(); j.position.set(27, 0, 9); s.add(j); j.add(at(box(9, 0.25, 1.8, '#b08968'), 3, 0.1, 0)); for (let k = 0; k < 4; k++) for (const z of [-0.8, 0.8]) j.add(at(cyl(0.12, 0.12, 1.6, '#6f4518'), k * 2.6, -0.5, z));
    const boat = this.boat = new THREE.Group(); boat.position.set(35, -0.6, 14); s.add(boat);
    const hull = box(4.2, 0.9, 1.6, '#ffffff'); hull.position.y = 0.3; boat.add(hull); boat.add(at(cyl(0.06, 0.06, 3.4, '#adb5bd'), 0, 2.4, 0));
    const sail = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0, 3), new THREE.Vector2(1.9, 0)])), new THREE.MeshStandardMaterial({ color: 0xffd166, side: THREE.DoubleSide })); sail.position.set(0.05, 0.9, 0); boat.add(sail);
  },
  palm(x, z, k = 1) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(k); this.scene.add(g);
    let px = 0, py = 0; for (let i = 0; i < 6; i++) { const seg = cyl(0.32 - i * 0.03, 0.36 - i * 0.03, 1.15, '#99582a', 8); seg.position.set(px, py + 0.55, 0); seg.rotation.z = -0.06 * i; g.add(seg); px += 0.07 * i; py += 1.1; }
    const crown = new THREE.Group(); crown.position.set(px, py + 0.1, 0); g.add(crown);
    for (let i = 0; i < 7; i++) { const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), mat('#40916c')); leaf.scale.set(1.9, 0.12, 0.5); leaf.position.set(1.4, -0.35, 0); leaf.rotation.z = -0.35; const arm = new THREE.Group(); arm.rotation.y = (i / 7) * Math.PI * 2; arm.add(leaf); leaf.castShadow = true; crown.add(arm); }
    for (const [a, b] of [[0.2, 0.1], [-0.15, 0.2], [0.05, -0.2]]) crown.add(at(sph(0.22, '#6f4518'), a, -0.3, b));
    g.rotation.y = Math.random() * 6;
  },

  // ------------------------------------------------------------ rooms per sector state
  roomProps(sec, r) {
    const key = sec.state + sec.scene + sec.color + sec.name + sec.done + sec.total;
    if (r.key === key) return; r.key = key;
    r.floor.material = mat(sec.color || '#d0f4de');
    r.g.remove(r.lab); r.lab = label(sec.name, `${sec.label}${sec.total ? ' · ' + sec.done + '/' + sec.total : ''}`, STATE_COL[sec.state] || '#cbd5e1'); r.lab.position.set(0, 4.6, -T / 2 + 0.5); r.g.add(r.lab);
    r.props.clear();
    const P = r.props, add = (o, x, y, z) => { P.add(at(o, x, y, z)); return o; };
    const away = sec.state === 'planning' || sec.state === 'idle', sleeping = sec.state === 'sleeping';
    const desk = () => { const d = new THREE.Group(); d.add(at(box(2.4, 0.12, 1.2, '#ddb892'), 0, 0.95, 0)); for (const [x, z] of [[-1.1, -0.5], [1.1, -0.5], [-1.1, 0.5], [1.1, 0.5]]) d.add(at(box(0.08, 0.9, 0.08, '#b08968'), x, 0.45, z)); return d; };
    const laptop = () => { const l = new THREE.Group(); l.add(at(box(0.7, 0.04, 0.5, '#adb5bd'), 0, 1.03, 0)); const sc = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.03), this.glowMat(0x264653, 0xa8dadc, 0.5)); sc.position.set(0, 1.27, -0.24); sc.rotation.x = -0.2; l.add(sc); return l; };
    if (sleeping) {
      const bed = new THREE.Group(); bed.position.set(1, 0.3, -1.2);
      bed.add(at(box(2.2, 0.5, 3.6, '#fefae0'), 0, 0.25, 0)); bed.add(at(box(2.3, 1.2, 0.2, '#b08968'), 0, 0.6, -1.85)); bed.add(at(box(1.2, 0.2, 0.6, '#ffffff'), 0, 0.6, -1.35));
      bed.add(at(box(2.25, 0.2, 2.3, '#cdb4db'), 0, 0.58, 0.55)); P.add(bed);
      const head = new THREE.Group(); head.add(sph(0.3, '#f4a261')); const hr = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), mat('#264653')); hr.rotation.x = -1.3; head.add(hr); head.position.set(1, 1.15, -2.45); P.add(head);
      const z = zzz(); z.position.set(1.2, 1.8, -2.4); P.add(z); r.zzz = z;
      if (sec.scene === 'jobs') add(box(0.9, 0.6, 0.25, '#99582a'), -2.5, 0.6, 1.5);
      if (sec.scene === 'invest') { const c = new THREE.Group(); c.add(sph(0.35, '#e63946')); c.add(at(new THREE.Mesh(new THREE.CircleGeometry(0.27, 20), mat('#ffffff')), 0, 0, 0.33)); c.position.set(-1.6, 1.2, -2.6); P.add(c); add(box(0.6, 0.6, 0.6, '#ced4da'), -1.6, 0.6, -2.6); }
      r.agentAt = null; return;
    }
    r.zzz = null;
    const sc = sec.scene;
    if (sc === 'savings' || sc === 'invest' || sc === 'jobs') { add(desk(), 0.4, 0.3, 0.2); if (sc === 'invest') { const m = new THREE.Group(); m.add(at(box(1.2, 0.75, 0.06, '#264653'), 0, 1.6, -0.3)); m.add(at(box(0.1, 0.4, 0.1, '#6c757d'), 0, 1.15, -0.3)); P.add(at(m, 0.4, 0.3, 0.2)); } else P.add(at(laptop(), 0.4, 0.3, 0.2));
      if (sc === 'savings') { const pig = new THREE.Group(); pig.add(sph(0.55, '#ffafcc')); { const sn = at(cyl(0.18, 0.18, 0.2, '#f28ab2'), 0.55, 0, 0); sn.rotation.z = Math.PI / 2; pig.add(sn); } pig.position.set(-2.8, 0.85, 2.4); P.add(pig); for (let k = 0; k < 3; k++) add(cyl(0.3, 0.3, 0.12, '#f4b400'), 2.9, 0.38 + k * 0.13, 2.6); } }
    if (sc === 'amazon') { [[2.2, 0.75, 1.5], [3.3, 0.75, 0.4], [2.2, 1.85, 1.5], [2.6, 0.75, -1]].forEach(([x, y, z]) => add(box(1.1, 1.1, 1.1, '#d4a373'), x, y, z)); }
    if (sc === 'tiktok') { const tp = new THREE.Group(); tp.position.set(2, 0.3, -1); for (let k = 0; k < 3; k++) { const l = cyl(0.03, 0.03, 1.7, '#495057', 6); l.position.y = 0.8; l.rotation.z = 0.25; const a = new THREE.Group(); a.rotation.y = k * 2.1; a.add(l); tp.add(a); } tp.add(at(box(0.4, 0.7, 0.06, '#212529'), 0, 1.9, 0)); P.add(tp); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.08, 8, 24), this.glowMat(0xfff8e1, 0xfff1c9, away ? 0.1 : 1.2)); ring.position.set(3.2, 2.2, -1.4); P.add(ring); add(cyl(0.03, 0.03, 2.2, '#adb5bd'), 3.2, 1.1, -1.4); }
    if (sc === 'gym') { add(box(3, 0.05, 2, '#577590'), 0, 0.33, 0); if (away) { const bar = new THREE.Group(); bar.add(cyl(0.04, 0.04, 2.2, '#495057')); for (const y of [-1, 1]) bar.add(at(cyl(0.32, 0.32, 0.14, '#343a40'), 0, y, 0)); bar.rotation.z = Math.PI / 2; bar.position.set(0, 0.7, 0); P.add(bar); } const kb = new THREE.Group(); kb.add(sph(0.3, '#343a40')); kb.position.set(-3, 0.6, 2.5); P.add(kb); }
    if (away) { const s2 = label('In the lounge', ''); s2.scale.multiplyScalar(0.55); s2.position.set(-2.5, 1.6, 0.5); P.add(s2); }
    if (sec.state === 'celebrating') { const tr = new THREE.Group(); tr.add(at(cyl(0.3, 0.2, 0.5, '#ffd166', 12, { metalness: 0.5, roughness: 0.3 }), 0, 1.0, 0)); tr.add(at(box(0.5, 0.2, 0.5, '#b08968'), 0, 0.5, 0)); P.add(at(tr, 2.4, 0.3, 1)); }
    r.agentAt = away ? null : (sc === 'tiktok' || sc === 'amazon' ? [-1, 1] : sc === 'gym' ? [0, 0.2] : [0.4, -1.1]);
  },

  // ------------------------------------------------------------ agents
  sync(st) {
    this.state = st; if (!this.active) return;
    const want = new Map();
    const look = (o) => o.look || { shirt: o.shirt };
    for (const sec of st.sectors) {
      const r = this.rooms[sec.id]; if (!r) continue; this.roomProps(sec, r);
      if (r.agentAt) { const pose = sec.state === 'celebrating' ? 'cheer' : sec.scene === 'gym' ? 'lift' : sec.scene === 'tiktok' ? 'wave' : sec.scene === 'amazon' ? 'clip' : 'type';
        want.set(sec.id, { look: { shirt: sec.shirt }, pose, pos: new THREE.Vector3(r.g.position.x + r.agentAt[0], 0.3, r.g.position.z + r.agentAt[1]), face: 0, kind: 'sector', id: sec.id }); }
    }
    for (const o of st.placed) { const spot = this.spot(o.act, o.i); if (!spot) continue; want.set(o.id, { look: look(o), pose: spot.pose, pos: spot.pos, face: spot.face, act: o.act, i: o.i, kind: o.reserve ? 'reserve' : 'sector', id: o.id, sectorId: o.reserve ? null : o.id }); }
    st.seated.forEach((o) => { const p = this.seats[o.i]; if (p) want.set(o.id, { look: look(o), pose: 'sit', pos: p.clone().add(new THREE.Vector3(0.05, 0, 0)), face: Math.PI / 2, kind: 'reserve', id: o.id }); });
    st.walk.forEach((o, k) => want.set(o.id, { look: look(o), pose: 'walkloop', path: this.walkways[k % this.walkways.length], speed: [0.11, 0.16, 0.07][k % 3], offset: k * 0.33, kind: 'reserve', id: o.id }));
    // remove agents that left
    for (const [id, a] of this.agents) if (!want.has(id)) { this.scene.remove(a.g); this.agents.delete(id); }
    for (const [id, w] of want) {
      let a = this.agents.get(id);
      if (!a) { a = { g: person(w.look), id }; a.g.userData.pick = w.kind === 'reserve' ? { type: 'lobby' } : { type: 'sector', id }; this.scene.add(a.g); this.pickables.push(a.g); this.agents.set(id, a); if (w.pos) a.g.position.copy(w.pos); }
      a.g.userData.pick = w.kind === 'reserve' ? { type: 'lobby' } : { type: 'sector', id: w.sectorId || id };
      const moved = w.pos && a.target && a.target.distanceTo(w.pos) > 0.3 && a.pose !== 'walkloop';
      a.pose = w.pose; a.face = w.face || 0; a.act = w.act; a.i = w.i; a.path = w.path; a.speed = w.speed; a.offset = w.offset;
      this.dress(a);
      if (w.pos) { if (moved && !REDUCED) { const hub = new THREE.Vector3(LOUNGE.x, 0.32, LOUNGE.z + 1.5); a.route = [a.g.position.clone(), hub, w.pos.clone()]; a.routeT = 0; } else { a.route = null; a.g.position.copy(w.pos); } a.target = w.pos.clone(); }
    }
    this.pickables = this.pickables.filter((o) => o.parent);
  },
  dress(a) { // per-pose accessories
    const p = a.g.userData.parts; if (a.dressed === a.pose + a.act) return; a.dressed = a.pose + a.act;
    for (const k of ['acc', 'acc2']) if (a[k]) { a[k].parent && a[k].parent.remove(a[k]); a[k] = null; }
    if (a.shades) { p.head.remove(a.shades); a.shades = null; }
    const pose = a.pose;
    if (pose === 'paddle') { const pd = new THREE.Group(); { const bat = at(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 14), mat('#e63946')), 0, -0.85, 0.12); bat.rotation.x = Math.PI / 2; pd.add(bat); } p.armR.add(pd); a.acc = pd; }
    if (pose === 'cue') { const cue = cyl(0.025, 0.035, 2.2, '#b08968', 6); cue.rotation.x = Math.PI / 2.4; cue.position.set(0, -0.6, 0.7); p.armR.add(cue); a.acc = cue; }
    if (pose === 'lift') { const bar = new THREE.Group(); bar.add(cyl(0.035, 0.035, 1.9, '#495057')); for (const y of [-0.9, 0.9]) bar.add(at(cyl(0.28, 0.28, 0.12, '#343a40'), 0, y, 0)); bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.55, 0.1); p.body.add(bar); a.acc = bar; }
    if (pose === 'clip') { const cb = box(0.4, 0.5, 0.04, '#fefae0'); cb.position.set(0, -0.6, 0.25); p.armR.add(cb); a.acc = cb; }
    if (pose === 'sitpool' || (pose === 'swim' && a.i === 1) || pose === 'float') { const s = box(0.42, 0.08, 0.05, '#111'); s.position.set(0, 0.03, 0.29); p.head.add(s); a.shades = s; const dr = new THREE.Group(); drink(dr); p.armR.add(dr); a.acc = dr; }
    if (pose === 'float') { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.2, 10, 24), mat('#ff8fab')); ring.rotation.x = Math.PI / 2; ring.position.y = 0.55; a.g.add(ring); a.acc2 = ring; }
  },
  spot(act, i) {
    const L = (x, z) => new THREE.Vector3(LOUNGE.x + x, 0.32, LOUNGE.z + z);
    const pc = (x, z, y = 0.3) => new THREE.Vector3(POOL.x + x, y, POOL.z + z);
    switch (act) {
      case 'pingpong': return { pose: 'paddle', pos: L(-4.5, i ? 2.15 : -2.15), face: i ? Math.PI : 0 };
      case 'pool': return { pose: 'cue', pos: L(i ? 4.0 : 0, i ? 0.4 : -0.4), face: i ? -Math.PI / 2 : Math.PI / 2 };
      case 'hoop': return { pose: 'shoot', pos: L(6.6, -1.2), face: Math.atan2(9.2 - 6.6, -4 + 1.2) };
      case 'arcade': return { pose: 'arcade', pos: L(-8.7, i ? 3 : -3), face: -Math.PI / 2 };
      case 'swim': return { pose: 'swim', pos: pc(i ? 1.7 : -1.6, i ? 1.0 : -0.6, -0.95), face: i ? -0.6 : 0.5 };
      case 'float': return { pose: 'float', pos: pc(0.3, 1.9, -0.75), face: 0.3 };
      case 'chill': return { pose: 'sitpool', pos: [pc(-1.8, -4.05, 0.3), pc(1.6, -4.05, 0.3), pc(-4.05, 1.6, 0.3)][i], face: i === 2 ? Math.PI / 2 : 0 };
      case 'beach': { const l = this.loungers[i]; return l ? { pose: 'lie', pos: new THREE.Vector3(l[0], 0.55, l[1]), face: 0 } : null; }
    }
    return null;
  },
  get walkways() {
    if (!this._ww) { const v = (x, z) => new THREE.Vector3(x, 0.32, z);
      this._ww = [[v(7, -3.5), v(11, -3.5), v(13.5, -7)], [v(4, 0.6), v(2, 1.6), v(1.4, 4)], [v(-1, 0.6), v(0, 5.5), v(0, 12), v(-4, 15.5)]]; }
    return this._ww;
  },
  pose(a, t) {
    const p = a.g.userData.parts, s = (f, k = 1) => Math.sin(t * f + (a.i || 0) * 1.3) * k;
    const reset = () => { for (const k of ['armL', 'armR', 'legL', 'legR']) p[k].rotation.set(0, 0, 0); p.hips.position.y = 0; p.hips.rotation.set(0, 0, 0); p.body.rotation.set(0, 0, 0); p.head.rotation.set(0, 0, 0); };
    reset();
    const walkCycle = () => { p.legL.rotation.x = s(9, 0.6); p.legR.rotation.x = -s(9, 0.6); p.armL.rotation.x = -s(9, 0.5); p.armR.rotation.x = s(9, 0.5); p.hips.position.y = Math.abs(s(9, 0.05)); };
    if (a.route) { walkCycle(); return; }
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
      case 'walkloop': walkCycle(); break;
    }
  },

  // ------------------------------------------------------------ focus + bubbles
  focus(meta) {
    this.touched = true;
    let tgt, dist;
    if (!meta) { tgt = new THREE.Vector3(0, 0, 2); dist = this.homeDist(); }
    else if (meta.type === 'lounge') { tgt = new THREE.Vector3(LOUNGE.x, 0.5, LOUNGE.z); dist = 24; }
    else if (meta.type === 'lobby') { tgt = new THREE.Vector3(LOBBY.x, 0.5, LOBBY.z); dist = 26; }
    else { const a = this.agents.get(meta.id), r = this.rooms[meta.id], out = r && !r.agentAt && a; tgt = out ? a.g.position.clone().setY(0.8) : r ? r.g.position.clone().setY(0.5) : new THREE.Vector3(); dist = 18; }
    const dir = this.cam.position.clone().sub(this.ctl.target).normalize();
    this.focusTarget = { tgt, cam: tgt.clone().add(dir.multiplyScalar(dist)), t: REDUCED ? 1 : 0 };
  },
  say(id, text) {
    const a = this.agents.get(id) || (this.rooms[id] && { g: { position: this.rooms[id].g.position.clone().add(new THREE.Vector3(1, 1.5, -2.4)) }, fake: true });
    if (!a) return;
    (this.saying || []).forEach((x) => { if (x.id === id) x.until = 0; });
    const el = document.createElement('div'); el.className = 'b3'; el.textContent = text; this.bubbles.appendChild(el);
    const item = { el, a, id, until: performance.now() + 2600 }; (this.saying = this.saying || []).push(item);
  },

  // ------------------------------------------------------------ frame loop
  loop() {
    requestAnimationFrame(() => this.loop());
    if (!document.getElementById('eco').classList.contains('on') || document.hidden) return;
    const dt = Math.min(this.clock.getDelta(), 0.05), t = this.clock.elapsedTime;
    // camera fly-to
    if (this.focusTarget) { const f = this.focusTarget; f.t = Math.min(1, f.t + dt * 1.6); const e = f.t * f.t * (3 - 2 * f.t);
      this.ctl.target.lerp(f.tgt, e); this.cam.position.lerp(f.cam, e); if (f.t >= 1) this.focusTarget = null; }
    this.ctl.update();
    if (!REDUCED) {
      // sea swell
      const pa = this.water.geometry.attributes.position, b = this.waterBase;
      for (let i = 0; i < pa.count; i++) { const x = b[i * 3], z = b[i * 3 + 2]; pa.array[i * 3 + 1] = Math.sin(x * 0.08 + t * 0.9) * 0.18 + Math.cos(z * 0.07 + t * 0.7) * 0.14; }
      pa.needsUpdate = true;
      this.boat.position.y = -0.6 + Math.sin(t * 0.9) * 0.15; this.boat.rotation.z = Math.sin(t * 0.7) * 0.05;
      this.ppBall.visible = [...this.agents.values()].filter((a) => a.act === 'pingpong').length === 2;
      if (this.ppBall.visible) { const k = (Math.sin(t * 3.4) + 1) / 2; this.ppBall.position.set(-4.5, 1.25 + Math.abs(Math.sin(t * 6.8)) * 0.35, -1.25 + k * 2.5); }
      const shooter = [...this.agents.values()].find((a) => a.pose === 'shoot' && !a.route);
      this.ball.visible = !!shooter;
      if (shooter) { const k = (t * 0.6 + (shooter.i || 0)) % 1, from = shooter.g.position.clone().add(new THREE.Vector3(0, 2.6, 0)).sub(this.lounge.position), to = this.rimWorld.clone().sub(this.lounge.position);
        if (k < 0.15) this.ball.position.copy(from); else if (k < 0.75) { const u = (k - 0.15) / 0.6; this.ball.position.lerpVectors(from, to, u); this.ball.position.y += Math.sin(u * Math.PI) * 2.2; } else { const u = (k - 0.75) / 0.25; this.ball.position.copy(to); this.ball.position.y -= u * 2.6; } }
      for (const r of Object.values(this.rooms)) if (r.zzz) r.zzz.children.forEach((z) => { const k = (t * 0.35 + z.userData.k / 3) % 1; z.position.set(k * 0.6, k * 1.6, 0); z.material.opacity = Math.sin(k * Math.PI); });
    }
    for (const a of this.agents.values()) {
      if (a.route) { a.routeT += dt / 4; const r = a.route, seg = a.routeT < 0.5 ? 0 : 1, u = Math.min(1, (a.routeT - seg * 0.5) * 2);
        const p0 = r[seg], p1 = r[seg + 1]; a.g.position.lerpVectors(p0, p1, u); a.g.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        if (a.routeT >= 1) { a.route = null; a.g.position.copy(r[2]); } }
      else if (a.pose === 'walkloop' && a.path) { const P = a.path, n = P.length - 1, total = (t * a.speed + a.offset) % 2, fw = total < 1, u = fw ? total : 2 - total, seg = Math.min(n - 1, Math.floor(u * n)), v = u * n - seg;
        const p0 = fw ? P[seg] : P[seg + 1], p1 = fw ? P[seg + 1] : P[seg]; a.g.position.lerpVectors(P[seg], P[seg + 1], v); a.g.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z); }
      else a.g.rotation.y = a.face || 0;
      if (!REDUCED) this.pose(a, t);
    }
    // speech bubbles
    if (this.saying && this.saying.length) {
      const rc = this.wrap.getBoundingClientRect(), now = performance.now();
      this.saying = this.saying.filter((s) => { if (now > s.until) { s.el.remove(); return false; }
        const v = s.a.g.position.clone().add(new THREE.Vector3(0, 2.9, 0)).project(this.cam);
        const vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; s.el.style.display = vis ? '' : 'none';
        s.el.style.transform = `translate(${((v.x + 1) / 2) * rc.width}px, ${((1 - v.y) / 2) * rc.height}px) translate(-50%, -100%)`; return true; });
    }
    this.r.render(this.scene, this.cam);
  },
};
window.Island3D = I;
I.init();
