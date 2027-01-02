// Malonians: a sky city of floating islands. Realistic lighting (PBR + environment reflections), physical sky,
// soft layered clouds, flying cars. Drag to spin, scroll / pinch to zoom, tap an island.
// The page (index.html) owns the data and calls Island3D.sync(state). Falls back to the 2D SVG if WebGL is missing.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const T = 10;
const polar = (r, deg, y) => ({ x: r * Math.cos(deg * Math.PI / 180), z: r * Math.sin(deg * Math.PI / 180), y });
const ISL = {
  hub: { ...polar(0, 0, 0), r: 14, kind: 'hub' },
  lobby: { ...polar(37, 10, 1), r: 12, kind: 'lobby' },
  pool: { ...polar(35, 56, -2), r: 10.5, kind: 'pool' },
  jobs: { ...polar(33, 210, 3), r: 7.8, kind: 'room' },
  savings: { ...polar(33, 248, -0.5), r: 7.8, kind: 'room' },
  invest: { ...polar(33, 286, 2.5), r: 7.8, kind: 'room' },
  gym: { ...polar(33, 324, -1.5), r: 7.8, kind: 'room' },
  amazon: { ...polar(33, 172, 1), r: 7.8, kind: 'room' },
  tiktok: { ...polar(33, 96, -1.5), r: 7.8, kind: 'room' },
  youtube: { ...polar(33, 134, 0.5), r: 7.8, kind: 'room' },
};
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PHONE = matchMedia('(max-width: 700px)').matches;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (hex) => new THREE.Color(hex);

// ---------------------------------------------------------------- materials (a restrained, architectural palette)
const M = {};
function std(key, o) { if (!M[key]) M[key] = new THREE.MeshStandardMaterial(o); return M[key]; }
const MAT = {
  concrete: () => std('concrete', { color: 0xd9d8d4, roughness: 0.85, metalness: 0 }),
  stone: () => std('stone', { color: 0xe7e4de, roughness: 0.6, metalness: 0 }),
  oak: () => std('oak', { color: 0xb8916a, roughness: 0.55 }),
  teak: () => std('teak', { color: 0x8a5e3c, roughness: 0.5 }),
  metal: () => std('metal', { color: 0xb9c0c7, roughness: 0.28, metalness: 0.9 }),
  dark: () => std('dark', { color: 0x2b2f35, roughness: 0.4, metalness: 0.7 }),
  black: () => std('black', { color: 0x15171a, roughness: 0.35, metalness: 0.4 }),
  white: () => std('white', { color: 0xf3f2ef, roughness: 0.45 }),
  marble: () => std('marble', { color: 0xf1efea, roughness: 0.18, metalness: 0.05 }),
  leather: () => std('leather', { color: 0x3b2f2a, roughness: 0.55 }),
  fabric: () => std('fabric', { color: 0xe9e2d5, roughness: 0.95 }),
  felt: () => std('felt', { color: 0x1f4d43, roughness: 0.95 }),
  glass: () => std('glass', { color: 0xa9c6d6, roughness: 0.04, metalness: 0.25, transparent: true, opacity: 0.2, depthWrite: false }),
  tint: () => std('tint', { color: 0x1c2a36, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.75 }),
  water: () => std('water', { color: 0x1f8fc4, roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.88 }),
  leaf: () => std('leaf', { color: 0x3d6236, roughness: 0.8, side: THREE.DoubleSide }),
  leaf2: () => std('leaf2', { color: 0x4f7a43, roughness: 0.8, side: THREE.DoubleSide }),
  trunk: () => std('trunk', { color: 0x76624f, roughness: 0.9 }),
  ink: () => std('ink', { color: 0x262a30, roughness: 0.7 }),
};
const mat = (hex, o = {}) => std('c' + hex + JSON.stringify(o), { color: hex, roughness: 0.6, metalness: 0, ...o });
function mesh(geo, m, shadow = true) { const x = new THREE.Mesh(geo, m); x.castShadow = shadow; x.receiveShadow = true; return x; }
const box = (w, h, d, m) => mesh(new THREE.BoxGeometry(w, h, d), m);
const cyl = (rt, rb, h, m, seg = 24) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
const sph = (r, m) => mesh(new THREE.SphereGeometry(r, 20, 14), m);
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
// muted clothing: pull bright colours towards grey so figures read like architectural entourage
function mute(hex, k = 0.45) { const c = C(hex || '#5b6470'), hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s * (1 - k), Math.min(0.62, Math.max(0.22, hsl.l))); return c; }

// minimal floating type
function label(text, sub, accent = '#9fd8ff') {
  const c = document.createElement('canvas'), g = c.getContext('2d'), W = 1024, H = sub ? 220 : 150; c.width = W; c.height = H;
  g.font = '600 76px Inter, system-ui, sans-serif'; g.letterSpacing = '6px'; const tw = Math.min(W - 40, Math.max(g.measureText(text.toUpperCase()).width + 110, sub ? 560 : 0));
  g.fillStyle = 'rgba(12,18,28,.62)'; g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3; g.beginPath(); g.roundRect((W - tw) / 2, 8, tw, H - 16, 26); g.fill(); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 8;
  g.fillStyle = '#ffffff'; g.font = '600 76px Inter, system-ui, sans-serif'; g.letterSpacing = '6px'; g.fillText(text.toUpperCase(), W / 2, sub ? 70 : H / 2);
  if (sub) { g.fillStyle = accent; g.font = '500 46px Inter, system-ui, sans-serif'; g.letterSpacing = '8px'; g.fillText(sub.toUpperCase(), W / 2, 160); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(W / 2 - 40, 116, 80, 3); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  sp.scale.set(6, 6 * H / W, 1); sp.renderOrder = 10; return sp;
}
const STATE_COL = { sleeping: '#b4bcf5', planning: '#f2c46d', working: '#7fe0b0', celebrating: '#f5b8d6', idle: '#9fe3f0' };

// soft cloud texture (layered noisy radial blobs)
function cloudTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  for (let i = 0; i < 46; i++) { const x = 128 + (Math.random() - 0.5) * 120, y = 140 + (Math.random() - 0.5) * 70, r = 30 + Math.random() * 60;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- people (mannequin style)
function person(look) {
  const g = new THREE.Group(), p = {};
  const cloth = new THREE.MeshStandardMaterial({ color: mute(look.shirt), roughness: 0.85 });
  const trousers = new THREE.MeshStandardMaterial({ color: C('#2e3238').lerp(mute(look.shirt, 0.8), 0.15), roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: C(look.skin || '#c99a74'), roughness: 0.6 });
  const hair = new THREE.MeshStandardMaterial({ color: C(look.hair || '#2b2420'), roughness: 0.75 });
  const cap = (r, l, m) => mesh(new THREE.CapsuleGeometry(r, l, 6, 12), m);
  p.hips = new THREE.Group(); g.add(p.hips);
  for (const s of [-1, 1]) { const leg = new THREE.Group(); leg.position.set(0.11 * s, 0.92, 0); const m = cap(0.085, 0.72, trousers); m.position.y = -0.45; leg.add(m); const shoe = box(0.13, 0.07, 0.26, MAT.ink()); shoe.position.set(0, -0.9, 0.05); leg.add(shoe); p.hips.add(leg); p[s < 0 ? 'legL' : 'legR'] = leg; }
  p.body = new THREE.Group(); p.body.position.y = 0.92; p.hips.add(p.body);
  const torso = cap(0.17, 0.42, cloth); torso.scale.set(1.15, 1, 0.75); torso.position.y = 0.36; p.body.add(torso);
  for (const s of [-1, 1]) { const arm = new THREE.Group(); arm.position.set(0.26 * s, 0.62, 0); const m = cap(0.055, 0.5, cloth); m.position.y = -0.3; arm.add(m); const hand = sph(0.055, skin); hand.position.y = -0.62; arm.add(hand); p.body.add(arm); p[s < 0 ? 'armL' : 'armR'] = arm; }
  p.head = new THREE.Group(); p.head.position.y = 0.86; p.body.add(p.head);
  p.head.add(at(cyl(0.05, 0.055, 0.1, skin, 12), 0, -0.1, 0));
  const head = sph(0.115, skin); head.scale.set(0.9, 1.05, 1); p.head.add(head);
  const hr = mesh(new THREE.SphereGeometry(0.122, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair); hr.position.set(0, 0.015, -0.01); hr.rotation.x = -0.35; p.head.add(hr);
  g.userData.parts = p; return g;
}
function drink(parent) { const g = new THREE.Group(); g.add(cyl(0.035, 0.028, 0.12, mat(0xf5c46b, { transparent: true, opacity: 0.8, roughness: 0.1 }), 12)); g.position.set(0, -0.66, 0.06); parent.add(g); }
function zzz() { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = 'rgba(255,255,255,.85)'; x.font = 'italic 300 46px Georgia'; x.textAlign = 'center'; x.fillText('z', 32, 46); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.scale.setScalar(0.3 + i * 0.08); s.userData.k = i; g.add(s); } return g; }

// ---------------------------------------------------------------- the module
const I = {
  active: false, agents: new Map(), state: null, focusTarget: null, rides: [], commuters: [], traffic: [], pickables: [], nightLights: [], glow: [],
  init() {
    const host = document.querySelector('#eco .island'); if (!host) return;
    let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch (e) { return; }
    if (!renderer.getContext()) return;
    this.host = host; this.r = renderer;
    const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'), gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    this.soft = /swiftshader|llvmpipe|software|basic render/i.test(gpu);
    this.quality = this.soft ? 0 : 2; // 2 = full (bloom, reflections, 2x), 1 = no bloom at 1x, 0 = minimal (no shadows)
    renderer.setPixelRatio(this.quality === 2 ? Math.min(devicePixelRatio, PHONE ? 1.5 : 2) : 1);
    renderer.shadowMap.enabled = this.quality > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.62;
    const wrap = this.wrap = document.getElementById('eco3d'); wrap.appendChild(renderer.domElement);
    this.bubbles = document.getElementById('eco3dBubbles');
    const scene = this.scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xb9d2e8, 260, 1100);
    if (this.quality > 0) { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture; }
    const cam = this.cam = new THREE.PerspectiveCamera(34, 1, 0.5, 12000); cam.position.set(78, 58, 88);
    const ctl = this.ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true; ctl.dampingFactor = 0.07; ctl.enablePan = false; ctl.minDistance = 10; ctl.maxDistance = 260;
    ctl.maxPolarAngle = Math.PI * 0.6; ctl.minPolarAngle = 0.18; ctl.rotateSpeed = 0.6; ctl.zoomSpeed = 0.85;
    ctl.addEventListener('start', () => { this.touched = true; });
    this.composer = new EffectComposer(renderer); this.composer.addPass(new RenderPass(scene, cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.55, 0.9); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.lights(); this.skyBox(); this.world(); this.sky(new Date());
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
  homeDist() { const a = this.cam.aspect || 1.6; return a < 1 ? 108 / Math.max(0.55, a) : a < 1.4 ? 150 : 128; },
  resize() {
    const w = this.wrap.clientWidth || 1, h = this.wrap.clientHeight || 1; this.r.setSize(w, h, false); this.composer.setSize(w, h);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    if (!this.touched && this.ctl) { const dir = this.cam.position.clone().sub(this.ctl.target).normalize(); this.cam.position.copy(this.ctl.target).add(dir.multiplyScalar(this.homeDist())); }
  },

  // ------------------------------------------------------------ light, sky, day/night
  lights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0xdfeeff, 0x8f8a80, 0.6); s.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xfff4e6, 3.2); sun.castShadow = this.quality > 0; sun.shadow.mapSize.set(PHONE || this.quality < 2 ? 1024 : 2048, PHONE || this.quality < 2 ? 1024 : 2048);
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 4; const c = sun.shadow.camera; c.left = c.bottom = -62; c.right = c.top = 62; c.near = 1; c.far = 360;
    s.add(sun); s.add(sun.target);
    this.moon = new THREE.DirectionalLight(0x9fb4e8, 0); this.moon.position.set(-60, 90, -40); s.add(this.moon);
    const g = new THREE.BufferGeometry(), n = 1400, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.47, r = 3000; pos.set([r * Math.cos(th) * Math.sin(ph), r * Math.cos(ph), r * Math.sin(th) * Math.sin(ph)], i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); s.add(this.stars);
  },
  skyBox() {
    const sky = this.skyObj = new Sky(); sky.scale.setScalar(9000); this.scene.add(sky);
    const u = sky.material.uniforms; u.turbidity.value = 4.5; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    const g = new THREE.SphereGeometry(5000, 32, 16), n = g.attributes.position.count, col = new Float32Array(n * 3), top = C(0x050a1a), hor = C(0x18213d);
    for (let i = 0; i < n; i++) { const y = Math.max(0, g.attributes.position.getY(i) / 5000), c2 = hor.clone().lerp(top, Math.pow(y, 0.5)); col.set([c2.r, c2.g, c2.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.veil = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, transparent: true, opacity: 0 })); this.veil.renderOrder = -1; this.scene.add(this.veil);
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
    const day = THREE.MathUtils.smoothstep(deg, -6, 12), dusk = Math.max(0, 1 - Math.abs(deg - 1.5) / 9) * (deg > -9 ? 1 : 0), night = 1 - day;
    const dir = V(-Math.cos(alt) * Math.sin(az), Math.sin(alt), Math.cos(alt) * Math.cos(az));
    this.skyObj.material.uniforms.sunPosition.value.copy(dir);
    this.veil.material.opacity = THREE.MathUtils.smoothstep(night, 0.35, 0.95);
    const el = Math.max(alt, 0.07), sd = V(-Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    this.sun.position.copy(sd.multiplyScalar(220));
    this.sun.intensity = 3.4 * day; this.sun.color.set(0xfff4e6).lerp(C(0xffa060), dusk * 0.85);
    this.hemi.intensity = 0.25 + 0.45 * day + 0.25 * night; this.hemi.color.set(0x6f82c0).lerp(C(0xdfeeff), day); this.hemi.groundColor.set(0x1d1f2c).lerp(C(0x8f8a80), day);
    this.moon.intensity = 0.9 * night;
    this.r.toneMappingExposure = 0.7 + 0.2 * night;
    this.stars.material.opacity = THREE.MathUtils.smoothstep(night, 0.5, 1);
    const fog = C(0x0d1428).lerp(C(0x9fc3e3), day).lerp(C(0xe9a27c), dusk * 0.6); this.scene.fog.color.copy(fog);
    this.scene.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshStandardMaterial && !o.material.emissiveMap) o.material.envMapIntensity = 0.25 + 0.75 * day; });
    for (const m of this.glow) m.emissiveIntensity = m.userData.base * (0.15 + night * 1.3);
    for (const l of this.nightLights) l.intensity = l.userData.base * night;
    this.bloom.strength = 0.18 + 0.75 * night; this.bloom.threshold = 0.92 - 0.25 * night;
    const cl = C(0xffffff).lerp(C(0xffc7a0), dusk * 0.7).lerp(C(0x323b58), night * 0.85);
    for (const s of this.cloudSprites || []) s.material.color.copy(cl);
    if (this.ocean) this.ocean.material.color.set(0x2c6f9a).lerp(C(0x050b18), night * 0.9);
    const chip = document.getElementById('ecoTimeChip');
    if (chip) chip.textContent = (deg > 6 ? 'Day' : deg > -6 ? (d.getHours() < 12 ? 'Sunrise' : 'Sunset') : 'Night') + ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  },
  glowMat(color, emissive, base = 1, extra = {}) { const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: base, roughness: 0.4, metalness: 0.1, ...extra }); m.userData.base = base; this.glow.push(m); return m; },
  lamp(x, y, z, color, base = 6, dist = 22) { const l = new THREE.PointLight(color, 0, dist, 1.8); l.position.set(x, y, z); l.userData.base = base; this.scene.add(l); this.nightLights.push(l); return l; },

  // ------------------------------------------------------------ the city
  world() {
    const s = this.scene;
    this.ocean = new THREE.Mesh(new THREE.CircleGeometry(4000, 64), new THREE.MeshStandardMaterial({ color: 0x2c6f9a, roughness: 0.25, metalness: 0.1 })); this.ocean.rotation.x = -Math.PI / 2; this.ocean.position.y = -260; s.add(this.ocean);
    const tex = cloudTexture(); this.cloudSprites = []; this.clouds = new THREE.Group(); s.add(this.clouds);
    const puff = (x, y, z, sc, op) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: op, fog: true })); sp.position.set(x, y, z); sp.scale.set(sc, sc * 0.55, 1); this.clouds.add(sp); this.cloudSprites.push(sp); };
    for (let k = 0; k < (this.quality === 0 ? 14 : PHONE ? 26 : 40); k++) { const r = 40 + Math.random() * 300, a = Math.random() * Math.PI * 2, cx = r * Math.cos(a), cz = r * Math.sin(a), cy = -55 - Math.random() * 45; for (let j = 0; j < 9; j++) puff(cx + (Math.random() - 0.5) * 60, cy + (Math.random() - 0.5) * 8, cz + (Math.random() - 0.5) * 60, 50 + Math.random() * 70, 0.85); }
    for (let k = 0; k < 10; k++) { const r = 120 + Math.random() * 320, a = Math.random() * Math.PI * 2; for (let j = 0; j < 4; j++) puff(r * Math.cos(a) + j * 30, 70 + Math.random() * 40, r * Math.sin(a) + (Math.random() - 0.5) * 30, 90 + Math.random() * 60, 0.35); }
    this.islands = {}; for (const [id, d] of Object.entries(ISL)) this.islands[id] = this.floatIsland(id, d);
    this.rooms = {};
    for (const id of ['jobs', 'savings', 'invest', 'gym', 'amazon', 'tiktok', 'youtube']) {
      const isl = this.islands[id], g = new THREE.Group(); isl.add(g); g.rotation.y = Math.atan2(-ISL[id].x, -ISL[id].z); if (id === 'tiktok') g.rotation.y -= Math.PI / 2; // a quarter turn, so the roof doesn't hide the team from the usual view
      const floor = box(T, 0.24, T, MAT.oak()); floor.position.y = 0.12; g.add(floor); floor.userData.pick = { type: 'sector', id }; this.pickables.push(floor);
      const accent = box(T, 0.03, 0.12, this.glowMat(0xffffff, 0x9fd8ff, 0.6)); accent.position.set(0, 0.26, T / 2 - 0.06); g.add(accent);
      for (const [x, z, w, d] of [[0, -T / 2, T, 0.06], [-T / 2, 0, 0.06, T]]) { const gl = mesh(new THREE.BoxGeometry(w, 3, d), MAT.glass(), false); gl.position.set(x, 1.74, z); g.add(gl); }
      for (const [x, z] of [[-T / 2, -T / 2], [T / 2, -T / 2], [-T / 2, T / 2]]) g.add(at(box(0.12, 3.1, 0.12, MAT.dark()), x, 1.75, z));
      g.add(at(box(T + 0.4, 0.16, 4.6, MAT.white()), 0, 3.3, -T / 2 + 2.1)); g.add(at(box(T + 0.42, 0.04, 0.06, MAT.dark()), 0, 3.2, -T / 2 + 4.4));
      const lab = label('Room', ''); lab.position.set(0, 5.0, -T / 2 + 1); g.add(lab);
      const props = new THREE.Group(); g.add(props);
      this.rooms[id] = { g, floor, lab, props, key: '', accent };
    }
    this.hubArt(); this.lobbyArt(); this.poolArt(); this.trafficArt();
  },
  rock(r, depth) {
    const geo = new THREE.IcosahedronGeometry(1, 4), p = geo.attributes.position, colors = new Float32Array(p.count * 3);
    const h = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
    const moss = C(0x4c6a3c), rock = C(0x6b645b), deep = C(0x3a3631);
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = h(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3));
      if (y > 0) y = 0; const taper = 1 + y * 0.78; const j = 0.88 + n * 0.24;
      x *= r * taper * j; z *= r * taper * j; y = y * depth * (0.9 + n * 0.2);
      p.setXYZ(i, x, y, z);
      const t = Math.min(1, -y / depth), c = (t < 0.08 ? moss.clone().lerp(rock, t / 0.08) : rock.clone().lerp(deep, (t - 0.08) / 0.92)); colors.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geo.computeVertexNormals();
    return mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  },
  floatIsland(id, d) {
    const g = new THREE.Group(); g.position.set(d.x, d.y, d.z); this.scene.add(g);
    const slab = cyl(d.r, d.r - 0.15, 0.7, MAT.concrete(), 64); slab.position.y = -0.35; g.add(slab);
    slab.userData.pick = d.kind === 'hub' ? { type: 'lounge' } : d.kind === 'lobby' ? { type: 'lobby' } : d.kind === 'pool' ? { type: 'lounge' } : { type: 'sector', id }; this.pickables.push(slab);
    const edge = mesh(new THREE.TorusGeometry(d.r - 0.02, 0.05, 6, 96), MAT.metal()); edge.rotation.x = Math.PI / 2; g.add(edge);
    const line = mesh(new THREE.TorusGeometry(d.r - 0.08, 0.025, 6, 96), this.glowMat(0xffffff, 0x9fd8ff, 0.9), false); line.rotation.x = Math.PI / 2; line.position.y = -0.62; g.add(line); g.userData.line = line;
    const rk = this.rock(d.r * 0.98, d.r * 1.25); rk.position.y = -0.7; g.add(rk);
    const thr = mesh(new THREE.TorusGeometry(d.r * 0.35, 0.06, 6, 48), this.glowMat(0xffffff, 0xbfe6ff, 0.7), false); thr.rotation.x = Math.PI / 2; thr.position.y = -0.7 - d.r * 0.9; g.add(thr);
    if (d.kind !== 'hub') {
      const dir = V(-d.x, 0, -d.z).normalize(), pp = dir.clone().multiplyScalar(d.r - 2.1);
      g.add(at(cyl(1.6, 1.6, 0.04, MAT.black(), 48), pp.x, 0.02, pp.z));
      const ring = mesh(new THREE.TorusGeometry(1.45, 0.025, 6, 64), this.glowMat(0xffffff, 0xffd59a, 1.0), false); ring.rotation.x = Math.PI / 2; ring.position.set(pp.x, 0.06, pp.z); g.add(ring);
      g.userData.pad = V(d.x + pp.x, d.y + 0.1, d.z + pp.z);
    }
    if (d.kind === 'room') { const out = Math.atan2(d.z, d.x); for (const [da, k] of [[0.36, 0.8], [-0.36, 0.66]]) this.palm(g, Math.cos(out + da) * 6.9, Math.sin(out + da) * 6.9, k); }
    return g;
  },
  hubPad(towards) { const d = V(towards.x, 0, towards.z).normalize().multiplyScalar(ISL.hub.r - 2); return V(d.x, 0.1, d.z); },
  palm(parent, x, z, k = 1) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(k); parent.add(g);
    const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.15, 2.2, 0), V(0.55, 4.4, 0), V(1.1, 6.3, 0)]);
    g.add(mesh(new THREE.TubeGeometry(curve, 20, 0.16, 8), MAT.trunk()));
    const crown = new THREE.Group(); crown.position.set(1.1, 6.3, 0); g.add(crown);
    for (let i = 0; i < 11; i++) {
      const fr = new THREE.PlaneGeometry(3.6, 0.6, 12, 1), pp = fr.attributes.position;
      for (let j = 0; j < pp.count; j++) { const x2 = pp.getX(j) + 1.8, y2 = pp.getY(j); pp.setXYZ(j, x2, -0.09 * x2 * x2 * (0.8 + (i % 3) * 0.15), y2 * (1 - x2 / 3.9)); }
      fr.computeVertexNormals(); const leaf = mesh(fr, i % 2 ? MAT.leaf() : MAT.leaf2()); leaf.rotation.y = (i / 11) * Math.PI * 2 + Math.random() * 0.2; leaf.rotation.x = (Math.random() - 0.5) * 0.4; crown.add(leaf);
    }
    g.rotation.y = Math.random() * 6;
  },
  hubArt() {
    const g = this.lounge = this.islands.hub;
    const fl = box(21, 0.2, 10, MAT.stone()); fl.position.y = 0.1; g.add(fl); fl.userData.pick = { type: 'lounge' }; this.pickables.push(fl);
    g.add(at(box(7, 0.015, 5.6, MAT.fabric()), 2, 0.21, 0));
    for (const x of [-10, -3.5, 3.5, 10]) g.add(at(cyl(0.09, 0.09, 4.2, MAT.metal(), 12), x, 2.2, -4.7));
    g.add(at(box(21.6, 0.18, 4.2, MAT.white()), 0, 4.35, -3.2));
    const pp = new THREE.Group(); pp.position.set(-4.5, 0.2, 0); g.add(pp);
    pp.add(at(box(1.5, 0.05, 2.7, mat(0x1d4b5a, { roughness: 0.5 })), 0, 0.76, 0)); pp.add(at(box(1.6, 0.15, 0.015, MAT.white()), 0, 0.86, 0));
    for (const z of [-0.9, 0.9]) pp.add(at(box(0.1, 0.72, 0.1, MAT.dark()), 0, 0.37, z));
    this.ppBall = sph(0.035, MAT.white()); g.add(this.ppBall);
    const pt = new THREE.Group(); pt.position.set(2, 0.2, 0); g.add(pt);
    pt.add(at(box(3.0, 0.18, 1.7, MAT.black()), 0, 0.82, 0)); pt.add(at(box(2.7, 0.03, 1.4, MAT.felt()), 0, 0.92, 0));
    for (const [x, z] of [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6]]) pt.add(at(box(0.12, 0.74, 0.12, MAT.black()), x, 0.37, z));
    [[0xe9e4d8, -0.4, 0.1], [0xb8322e, 0.2, -0.2], [0x1d3557, 0.6, 0.3], [0xe0a526, -0.1, 0.4]].forEach(([c, x, z]) => pt.add(at(sph(0.035, mat(c, { roughness: 0.15 })), x, 0.96, z)));
    pt.add(at(box(2.4, 0.03, 0.25, this.glowMat(0xffffff, 0xfff1d6, 0.8)), 0, 3.6, 0));
    const hp = new THREE.Group(); hp.position.set(9.2, 0.2, -4.0); g.add(hp); hp.rotation.y = -0.6;
    hp.add(at(cyl(0.06, 0.07, 3.4, MAT.dark(), 12), 0, 1.7, 0)); hp.add(at(box(1.2, 0.75, 0.03, MAT.glass()), 0, 3.5, 0.18));
    const rim = mesh(new THREE.TorusGeometry(0.22, 0.015, 8, 24), mat(0xd9480f, { roughness: 0.4, metalness: 0.3 })); rim.rotation.x = Math.PI / 2; rim.position.set(0, 3.1, 0.48); hp.add(rim);
    this.rimWorld = new THREE.Vector3(); rim.updateWorldMatrix(true, false); rim.getWorldPosition(this.rimWorld);
    this.ball = sph(0.12, mat(0xc4581f, { roughness: 0.8 })); this.ball.visible = false; g.add(this.ball);
    for (const z of [-3, 3]) { const c = new THREE.Group(); c.position.set(-9.8, 0.2, z); g.add(c); c.add(at(box(0.75, 1.85, 0.85, MAT.black()), 0, 0.93, 0)); const sc = mesh(new THREE.PlaneGeometry(0.55, 0.42), this.glowMat(0x0b1020, 0x6fb7ff, 1.0), false); sc.rotation.y = Math.PI / 2; sc.position.set(0.39, 1.35, 0); c.add(sc); }
    this.beacon = new THREE.Group(); this.beacon.position.y = 8.5; g.add(this.beacon);
    for (const [r, t] of [[2.6, 0.03], [1.9, 0.02]]) { const tr = mesh(new THREE.TorusGeometry(r, t, 6, 96), this.glowMat(0xffffff, 0xcfe9ff, 1.4), false); tr.rotation.x = Math.PI / 2; this.beacon.add(tr); }
    const nm = label('Malonians', 'hub'); nm.position.y = 10.4; g.add(nm);
    this.lamp(0, 4, 0, 0xffe7c4, 7, 26);
  },
  lobbyArt() {
    const g = this.islands.lobby, d = ISL.lobby;
    const fl = box(10, 0.2, 19, MAT.stone()); fl.position.y = 0.1; g.add(fl); fl.userData.pick = { type: 'lobby' }; this.pickables.push(fl);
    g.add(at(box(10, 3.2, 0.25, MAT.white()), 0, 1.8, -9.5));
    const gl = mesh(new THREE.BoxGeometry(0.06, 3, 17), MAT.glass(), false); gl.position.set(-5, 1.7, 0); g.add(gl);
    g.add(at(box(10.4, 0.16, 8, MAT.white()), 0, 3.5, -5.7));
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d');
    x.fillStyle = '#0d1117'; x.fillRect(0, 0, 1024, 512); x.fillStyle = 'rgba(159,216,255,.9)'; x.font = '500 54px Inter, system-ui'; x.textAlign = 'center'; x.letterSpacing = '10px'; x.fillText('DEPLOYMENT BAY', 512, 200);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    this.bayCount = (n) => { if (this.bayN === n) return; this.bayN = n; x.fillStyle = '#0d1117'; x.fillRect(0, 225, 1024, 200); x.fillStyle = '#fff'; x.font = '300 120px Inter, system-ui'; x.letterSpacing = '4px'; x.fillText(`${n} reserves`, 512, 340); tex.needsUpdate = true; }; this.bayCount(14);
    const brd = mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.5, roughness: 0.3 }), false); brd.position.set(0, 2.1, -9.36); g.add(brd);
    this.seats = [];
    for (const x2 of [-2.2, 1.6]) for (let k = 0; k < 5; k++) { const z = -7 + k * 3.1; const ch = new THREE.Group(); ch.position.set(x2, 0.2, z); g.add(ch);
      ch.add(at(box(0.8, 0.14, 0.8, MAT.leather()), 0, 0.46, 0)); const back = at(box(0.14, 0.7, 0.8, MAT.leather()), -0.38, 0.8, 0); back.rotation.z = 0.12; ch.add(back);
      for (const s of [-1, 1]) ch.add(at(box(0.7, 0.03, 0.03, MAT.metal()), 0, 0.2, s * 0.36)); ch.add(at(box(0.03, 0.4, 0.7, MAT.metal()), 0.3, 0.2, 0));
      this.seats.push(V(d.x + x2, d.y + 0.2, d.z + z)); }
    g.add(at(box(1.1, 1.05, 3.2, MAT.marble()), 0, 0.72, 7.6)); g.add(at(box(1.12, 0.02, 3.22, this.glowMat(0xffffff, 0xffe3b8, 0.6)), 0, 0.22, 7.6));
    const pl = new THREE.Group(); pl.position.set(3.7, 0.2, 9); pl.add(at(cyl(0.38, 0.3, 0.7, MAT.dark()), 0, 0.35, 0)); g.add(pl); this.palm(pl, 0, 0.7, 0.32);
    const lab = label('Deployment Bay', 'reserves waiting'); lab.position.set(0, 5.6, -8.5); g.add(lab);
    this.lamp(d.x, d.y + 3.2, d.z - 3, 0xffe7c4, 7, 26);
  },
  poolArt() {
    const g = this.islands.pool, d = ISL.pool, W = 7.4;
    for (const [x, z, w, dd] of [[0, -(W / 2 + 0.8), 9.0, 1.6], [0, W / 2 + 0.8, 9.0, 1.6], [-(W / 2 + 0.8), 0, 1.6, W], [W / 2 + 0.8, 0, 1.6, W]]) g.add(at(box(w, 0.2, dd, MAT.teak()), x, 0.1, z));
    g.add(at(box(W, 0.1, W, mat(0x0c3b56)), 0, -0.55, 0));
    this.poolWater = mesh(new THREE.BoxGeometry(W, 0.5, W), MAT.water(), false); this.poolWater.position.y = -0.1; g.add(this.poolWater);
    const pg = mesh(new THREE.PlaneGeometry(W - 0.2, W - 0.2), this.glowMat(0x000000, 0x2fb7e8, 0.35, { transparent: true, opacity: 0.5 }), false); pg.rotation.x = -Math.PI / 2; pg.position.y = -0.48; g.add(pg);
    const bar = new THREE.Group(); bar.position.set(-5.2, 0, -6.2); bar.rotation.y = 0.7; g.add(bar);
    bar.add(at(box(3.2, 1.05, 0.9, MAT.marble()), 0, 0.52, 0)); bar.add(at(box(3.22, 0.02, 0.92, this.glowMat(0xffffff, 0xffc98a, 1.0)), 0, 0.16, 0));
    bar.add(at(box(3.6, 0.1, 2.0, MAT.white()), 0, 2.9, -0.2)); for (const x of [-1.6, 1.6]) bar.add(at(cyl(0.05, 0.05, 2.8, MAT.metal(), 10), x, 1.45, -1));
    [[0xf2c46d, -1], [0xe8a0a8, -0.3], [0x9fd8c5, 0.4], [0xf2c46d, 1.1]].forEach(([c, x]) => bar.add(at(cyl(0.04, 0.03, 0.13, mat(c, { transparent: true, opacity: 0.85, roughness: 0.1 }), 10), x, 1.12, 0)));
    const sign = label('Sky Bar', ''); sign.scale.multiplyScalar(0.55); sign.position.set(0, 3.5, 0); bar.add(sign);
    this.lamp(d.x - 4, d.y + 2.5, d.z - 5, 0xffc98a, 5, 14); this.lamp(d.x, d.y + 0.3, d.z, 0x5fd0ff, 3, 10);
    this.loungers = [[-8, 2.5], [-5.8, 6.4], [-1.2, 8.4], [3.6, 7.8], [7.6, 3.6]].map(([x, z], i) => {
      const lg = new THREE.Group(), ry = Math.atan2(x, z); lg.position.set(x, 0, z); lg.rotation.y = ry; g.add(lg);
      lg.add(at(box(0.8, 0.12, 2.1, MAT.teak()), 0, 0.3, 0.1)); lg.add(at(box(0.74, 0.08, 1.4, MAT.fabric()), 0, 0.4, 0.4));
      { const b = at(box(0.74, 0.08, 0.8, MAT.fabric()), 0, 0.62, -0.75); b.rotation.x = -0.6; lg.add(b); }
      if (i % 2 === 0) { const pa = new THREE.Group(); pa.position.set(1.1, 0, -0.4); pa.add(at(cyl(0.03, 0.03, 2.6, MAT.metal(), 8), 0, 1.3, 0)); const top = mesh(new THREE.ConeGeometry(1.4, 0.35, 24, 1, true), mat(0xe8dcc8, { side: THREE.DoubleSide, roughness: 0.9 })); top.position.y = 2.65; pa.add(top); lg.add(pa); }
      return { pos: V(d.x + x, d.y + 0.42, d.z + z), ry };
    });
    for (const [x, z, k] of [[7, -6, 0.95], [0.5, -9.3, 0.85], [-9.3, -2.5, 0.9]]) this.palm(g, x, z, k);
  },
  car(color) {
    const g = new THREE.Group(), sh = new THREE.Shape();
    sh.moveTo(-1.6, 0); sh.bezierCurveTo(-1.65, 0.35, -1.2, 0.6, -0.4, 0.62); sh.bezierCurveTo(0.6, 0.64, 1.4, 0.4, 1.75, 0.12); sh.bezierCurveTo(1.85, 0.02, 1.75, -0.12, 1.5, -0.14); sh.lineTo(-1.45, -0.14); sh.bezierCurveTo(-1.62, -0.12, -1.62, -0.06, -1.6, 0);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 1.0, bevelEnabled: true, bevelSize: 0.18, bevelThickness: 0.2, bevelSegments: 4, curveSegments: 16 }); geo.translate(0, 0, -0.5); geo.rotateY(-Math.PI / 2);
    const paint = this.quality === 2 ? new THREE.MeshPhysicalMaterial({ color, metalness: 0.7, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }) : mat(color, { metalness: 0.6, roughness: 0.3 });
    g.add(mesh(geo, paint));
    const can = mesh(new THREE.SphereGeometry(0.62, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), MAT.tint(), false); can.scale.set(0.95, 0.62, 1.55); can.position.set(0, 0.5, 0.05); g.add(can);
    g.add(at(box(1.1, 0.03, 0.04, this.glowMat(0xffffff, 0xffffff, 2.0)), 0, 0.18, 1.86)); g.add(at(box(1.1, 0.03, 0.04, this.glowMat(0x330000, 0xff2a3a, 2.0)), 0, 0.2, -1.78));
    const under = mesh(new THREE.CircleGeometry(0.6, 24), this.glowMat(0x000000, 0x7fd6ff, 1.2, { side: THREE.DoubleSide, transparent: true, opacity: 0.8 }), false); under.rotation.x = Math.PI / 2; under.position.y = -0.36; under.scale.set(1, 2, 1); g.add(under);
    g.scale.setScalar(1.1); this.scene.add(g); return g;
  },
  passenger(car, look) { if (car.userData.pax) car.remove(car.userData.pax); if (!look) { car.userData.pax = null; return; } const h = new THREE.Group(); h.add(sph(0.12, mat(C(look.skin || '#c99a74').getHex()))); h.add(at(box(0.36, 0.26, 0.2, mat(mute(look.shirt).getHex(), { roughness: 0.85 })), 0, -0.22, 0)); h.position.set(0, 0.62, 0.15); car.add(h); car.userData.pax = h; },
  trafficArt() {
    const cols = [0xf1f1ee, 0x2b2f36, 0x9aa3ad, 0x1f3550, 0xc9b38f, 0x6b1f24, 0xe8e6e1];
    for (let i = 0; i < 7; i++) this.traffic.push({ g: this.car(cols[i]), r: 24 + i * 6.5, y: 8 + (i % 3) * 4.5, sp: (i % 2 ? 1 : -1) * (0.1 + (i % 4) * 0.025), ph: i * 0.9 });
    this.carPool = [];
  },
  takeCar() { const c = this.carPool.pop() || this.car([0xf1f1ee, 0x2b2f36, 0x9aa3ad][Math.floor(Math.random() * 3)]); c.visible = true; return c; },
  dropCar(c) { c.visible = false; this.passenger(c, null); this.carPool.push(c); },
  arc(a, b, t, lift = 10) { const m = a.clone().lerp(b, 0.5); m.y = Math.max(a.y, b.y) + lift; const u = 1 - t; return a.clone().multiplyScalar(u * u).add(m.multiplyScalar(2 * u * t)).add(b.clone().multiplyScalar(t * t)); },

  // ------------------------------------------------------------ sector rooms
  roomProps(sec, r) {
    const key = sec.state + sec.scene + sec.color + sec.name + sec.done + sec.total;
    if (r.key === key) return; r.key = key;
    const acc = C(sec.color || '#9fd8ff'); r.accent.material = this.glowMat(0xffffff, acc.getHex(), 0.9);
    const isl = this.islands[sec.id]; if (isl && isl.userData.line) isl.userData.line.material = this.glowMat(0xffffff, acc.getHex(), 1.0);
    r.g.remove(r.lab); r.lab = label(sec.name, `${sec.label}${sec.total ? '  ·  ' + sec.done + '/' + sec.total : ''}`, STATE_COL[sec.state] || '#cfd8e3'); r.lab.position.set(0, 5.0, -T / 2 + 1); r.g.add(r.lab);
    r.props.clear();
    const P = r.props, add = (o, x, y, z) => { P.add(at(o, x, y, z)); return o; };
    const away = sec.state === 'planning' || sec.state === 'idle', sleeping = sec.state === 'sleeping';
    const desk = () => { const d = new THREE.Group(); d.add(at(box(2.2, 0.05, 1.0, MAT.oak()), 0, 0.92, 0)); for (const x of [-1.0, 1.0]) d.add(at(box(0.05, 0.9, 0.9, MAT.dark()), x, 0.46, 0)); d.add(at(box(0.7, 0.42, 0.03, this.glowMat(0x0b0f16, 0x9fc7ff, 0.5)), 0, 1.2, -0.3)); return d; };
    const chair = () => { const c = new THREE.Group(); c.add(at(box(0.5, 0.06, 0.5, MAT.black()), 0, 0.5, 0)); c.add(at(box(0.5, 0.6, 0.06, MAT.black()), 0, 0.82, -0.24)); c.add(at(cyl(0.03, 0.03, 0.45, MAT.metal(), 8), 0, 0.25, 0)); return c; };
    if (sleeping) {
      const bed = new THREE.Group(); bed.position.set(1, 0.24, -1.4);
      bed.add(at(box(2.1, 0.32, 3.3, MAT.oak()), 0, 0.16, 0)); bed.add(at(box(2.0, 0.22, 3.1, MAT.white()), 0, 0.43, 0.05)); bed.add(at(box(2.3, 1.0, 0.08, MAT.leather()), 0, 0.6, -1.68));
      bed.add(at(box(0.8, 0.12, 0.4, MAT.white()), -0.45, 0.6, -1.3)); bed.add(at(box(0.8, 0.12, 0.4, MAT.white()), 0.45, 0.6, -1.3)); bed.add(at(box(2.06, 0.1, 2.0, mat(0x4a5366, { roughness: 0.95 })), 0, 0.58, 0.45)); P.add(bed);
      add(sph(0.12, mat(0xc99a74)), 1.45, 0.92, -2.62);
      const z = zzz(); z.position.set(1.7, 1.5, -2.6); P.add(z); r.zzz = z;
      add(box(0.5, 0.5, 0.5, MAT.oak()), -0.4, 0.49, -2.9); add(cyl(0.12, 0.16, 0.3, this.glowMat(0xffffff, 0xffd59a, 0.8), 16), -0.4, 0.9, -2.9);
      if (sec.scene === 'jobs') add(box(0.6, 0.42, 0.16, MAT.leather()), -2.6, 0.45, 1.6);
      r.agentAt = null; r.crewAt = []; return;
    }
    r.zzz = null; const sc = sec.scene;
    if (sc === 'savings' || sc === 'invest' || sc === 'jobs') { add(desk(), 0.4, 0.24, 0.2); add(chair(), 0.4, 0.24, -0.9); if (sc === 'invest') add(box(1.3, 0.75, 0.03, this.glowMat(0x0b0f16, 0x7fe0b0, 0.6)), 0.4, 1.95, -0.1); }
    if (sc === 'savings') { add(cyl(0.25, 0.25, 0.02, mat(0xd4b25a, { metalness: 1, roughness: 0.25 }), 24), 2.0, 1.17, 0.3); add(box(0.6, 1.2, 0.6, MAT.dark()), -3.4, 0.84, -3.4); }
    if (sc === 'amazon') { [[2.2, 0.6, 1.5], [3.1, 0.6, 0.5], [2.2, 1.5, 1.5], [2.7, 0.6, -0.9]].forEach(([x, y, z]) => add(box(0.85, 0.85, 0.85, mat(0xc19a6b, { roughness: 0.9 })), x, y, z)); const dr = new THREE.Group(); dr.add(box(0.5, 0.1, 0.5, MAT.dark())); for (const [a, b] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) dr.add(at(cyl(0.16, 0.16, 0.01, MAT.metal(), 16), a, 0.08, b)); dr.position.set(-2.4, 3.0, -1.6); P.add(dr); r.drone = dr; } else r.drone = null;
    if (sc === 'tiktok') { const tp = new THREE.Group(); tp.position.set(away ? 2 : 1.7, 0.24, away ? -1 : 1.5); tp.rotation.y = away ? 0 : -Math.PI / 2; for (let k = 0; k < 3; k++) { const l = cyl(0.015, 0.015, 1.6, MAT.dark(), 6); l.position.y = 0.76; l.rotation.z = 0.22; const a = new THREE.Group(); a.rotation.y = k * 2.1; a.add(l); tp.add(a); } tp.add(at(box(0.09, 0.17, 0.01, MAT.black()), 0, 1.6, 0)); P.add(tp); const rl = add(mesh(new THREE.TorusGeometry(0.45, 0.04, 8, 40), this.glowMat(0xffffff, 0xfff4e0, away ? 0.05 : 1.2)), away ? 3.2 : 1.9, 1.9, away ? -1.4 : 0.3); if (!away) rl.rotation.y = -1.2; add(cyl(0.015, 0.015, 1.9, MAT.dark(), 6), away ? 3.2 : 1.9, 1.0, away ? -1.4 : 0.3); }
    if (sc === 'youtube') { // filming set turned towards the map's usual view: big screen with a play mark, two soft lights, camera on a tripod
      const set = new THREE.Group(); set.position.set(2.9, 0.24, 1.2); set.rotation.y = -1.05; P.add(set);
      set.add(at(box(3.6, 2.1, 0.08, MAT.black()), 0, 1.45, 0)); set.add(at(box(3.42, 1.92, 0.02, this.glowMat(0x16090b, 0xff3b30, away ? 0.12 : 0.3)), 0, 1.45, 0.06));
      const tri = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 3), this.glowMat(0xffffff, 0xffffff, away ? 0.35 : 1)); tri.rotation.set(Math.PI / 2, Math.PI / 2, 0); set.add(at(tri, 0, 1.45, 0.09));
      for (const x of [-2.3, 2.3]) { set.add(at(cyl(0.02, 0.02, 2.3, MAT.dark(), 6), x, 1.15, 0.2)); const s = box(0.8, 0.6, 0.12, this.glowMat(0xffffff, 0xfff1dc, away ? 0.08 : 0.9)); s.rotation.y = x < 0 ? 0.4 : -0.4; set.add(at(s, x, 2.4, 0.2)); }
      const cam = new THREE.Group(); cam.position.set(-3.4, 0.24, 2.9); cam.rotation.y = -1.15; for (let k = 0; k < 3; k++) { const a = new THREE.Group(), l = cyl(0.02, 0.02, 1.5, MAT.dark(), 6); l.position.y = 0.72; l.rotation.z = 0.24; a.rotation.y = k * 2.1; a.add(l); cam.add(a); }
      cam.add(at(box(0.34, 0.34, 0.62, MAT.black()), 0, 1.62, 0)); const lens = cyl(0.13, 0.15, 0.34, MAT.dark(), 20); lens.rotation.x = Math.PI / 2; cam.add(at(lens, 0, 1.62, -0.44)); P.add(cam);
    }
    if (sc === 'gym') { add(box(2.6, 0.02, 1.6, MAT.black()), 0, 0.25, 0); add(box(0.6, 1.6, 2.2, MAT.dark()), -3.6, 1.04, -3); if (away) { const bar = new THREE.Group(); bar.add(cyl(0.02, 0.02, 2.0, MAT.metal(), 8)); for (const y of [-0.85, 0.85]) bar.add(at(cyl(0.22, 0.22, 0.07, MAT.black(), 24), 0, y, 0)); bar.rotation.z = Math.PI / 2; bar.position.set(0, 0.48, 0); P.add(bar); } }
    if (away) { const s2 = label('In the lounge', ''); s2.scale.multiplyScalar(0.5); s2.position.set(-1.5, 1.8, 0.8); P.add(s2); }
    if (sec.state === 'celebrating') add(cyl(0.16, 0.1, 0.36, mat(0xd4b25a, { metalness: 1, roughness: 0.2 }), 20), 2.4, 1.2, 0.3);
    r.agentAt = away ? null : (sc === 'tiktok' ? [-1, 1.5] : sc === 'youtube' ? [1.5, 2] : sc === 'amazon' ? [-1, 1] : sc === 'gym' ? [0, 0.2] : [0.4, -0.9]);
    r.faceBy = sc === 'tiktok' ? Math.PI / 2 : sc === 'youtube' ? -1.05 : 0;
    // studio team, in the order editor (at a desk), camera, script writer (walks up and down). All in room coords.
    const yt = sc === 'youtube', e = yt ? { x: -2.6, z: 0.9, ry: 0 } : { x: -3.3, z: 3.5, ry: Math.PI / 2 };
    r.crewAt = away || !(yt || sc === 'tiktok') ? [] : [
      { pose: 'type', x: e.x - Math.sin(e.ry) * 1.1, z: e.z - Math.cos(e.ry) * 1.1, face: e.ry },
      yt ? { pose: 'film', x: -4.15, z: 3.22, face: 1.99 } : { pose: 'film', x: 2.5, z: 1.5, face: -Math.PI / 2 },
      yt ? { pose: 'clip', x: -0.6, z: 4.2, to: [3.8, 4.2] } : { pose: 'clip', x: -0.6, z: 4.1, to: [3.8, 4.1] }];
    if (r.crewAt.length) { const st = new THREE.Group(); st.position.set(e.x, 0.24, e.z); st.rotation.y = e.ry; st.add(desk()); st.add(at(chair(), 0, 0, -1.1)); P.add(st); }
  },

  // ------------------------------------------------------------ agents
  islandOf(p) { let best = null, bd = 1e9; for (const [id, d] of Object.entries(ISL)) { const dd = Math.hypot(p.x - d.x, p.z - d.z); if (dd < bd) { bd = dd; best = id; } } return best; },
  padOf(islId, other) { if (islId === 'hub') return this.hubPad(ISL[other]); return this.islands[islId].userData.pad.clone(); },
  sync(st) {
    this.state = st; if (!this.active) return;
    const want = new Map(), look = (o) => o.look || { shirt: o.shirt };
    for (const sec of st.sectors) {
      const r = this.rooms[sec.id]; if (!r) continue; this.roomProps(sec, r);
      if (r.agentAt) { const pose = sec.state === 'celebrating' ? 'cheer' : sec.scene === 'gym' ? 'lift' : sec.scene === 'tiktok' || sec.scene === 'youtube' ? 'present' : sec.scene === 'amazon' ? 'clip' : 'type';
        r.g.updateWorldMatrix(true, false); const pos = r.g.localToWorld(V(r.agentAt[0], 0.24, r.agentAt[1]));
        want.set(sec.id, { look: { shirt: sec.shirt }, pose, pos, face: r.g.rotation.y + (r.faceBy || 0), kind: 'sector', id: sec.id }); }
    }
    for (const o of st.placed) { const spot = this.spot(o.act, o.i); if (spot) want.set(o.id, { look: look(o), pose: spot.pose, pos: spot.pos, face: spot.face, act: o.act, i: o.i, kind: o.reserve ? 'reserve' : 'sector', id: o.id, sectorId: o.reserve ? null : o.id }); }
    for (const o of st.crew || []) { const r = this.rooms[o.sector], s = r && r.crewAt && r.crewAt[o.i]; if (!s) continue;
      r.g.updateWorldMatrix(true, false); const w = (x, z) => r.g.localToWorld(V(x, 0.24, z));
      want.set(o.id, { look: look(o), pose: s.pose, pos: w(s.x, s.z), to: s.to && w(s.to[0], s.to[1]), face: r.g.rotation.y + (s.face || 0), i: o.i, kind: 'crew', id: o.id, sectorId: o.sector }); }
    if (st.bench != null) this.bayCount(st.bench);
    st.seated.forEach((o) => { const p = this.seats[o.i]; if (p) want.set(o.id, { look: look(o), pose: 'sit', pos: p.clone().add(V(0.05, 0, 0)), face: Math.PI / 2, kind: 'reserve', id: o.id }); });
    for (const [id, a] of this.agents) if (!want.has(id)) { this.scene.remove(a.g); this.agents.delete(id); }
    for (const [id, w] of want) {
      let a = this.agents.get(id);
      if (!a) { a = { g: person(w.look), id }; this.scene.add(a.g); this.agents.set(id, a); a.g.position.copy(w.pos); }
      a.g.userData.pick = w.kind === 'reserve' ? { type: 'lobby' } : { type: 'sector', id: w.sectorId || id }; if (!this.pickables.includes(a.g)) this.pickables.push(a.g);
      const moved = a.target && a.target.distanceTo(w.pos) > 0.3;
      a.pose = w.pose; a.face = w.face || 0; a.act = w.act; a.i = w.i; a.look = w.look; a.to = w.to || null; this.dress(a);
      if (moved && !REDUCED) {
        const from = this.islandOf(a.g.position), to = this.islandOf(w.pos);
        if (from !== to) { if (a.ride) this.dropCar(a.ride.car); const p0 = this.padOf(from, to), p1 = this.padOf(to, from), car = this.takeCar(); this.passenger(car, w.look); car.position.copy(p0); a.g.visible = false; a.ride = { car, p0, p1, t: 0, dest: w.pos.clone() }; a.route = null; }
        else { if (a.ride) { this.dropCar(a.ride.car); a.ride = null; a.g.visible = true; } /* called back before take-off */ a.route = [a.g.position.clone(), w.pos.clone()]; a.routeT = 0; }
      } else if (!moved) { if (!a.ride && !a.route) a.g.position.copy(w.pos); }
      else a.g.position.copy(w.pos);
      a.target = w.pos.clone();
    }
    for (const c of this.commuters) this.dropCar(c.car);
    const legs = [['lobby', 'hub'], ['pool', 'hub'], ['lobby', 'pool']];
    this.commuters = st.walk.map((o, k) => { const [a, b] = legs[k % legs.length], car = this.takeCar(); this.passenger(car, o.look); return { car, p0: this.padOf(a, b), p1: this.padOf(b, a), sp: [0.09, 0.12, 0.07][k % 3], ph: k * 0.37 }; });
    this.pickables = this.pickables.filter((o) => o.parent);
    this.sky(new Date());
  },
  dress(a) {
    const p = a.g.userData.parts; if (a.dressed === a.pose + a.act) return; a.dressed = a.pose + a.act;
    for (const k of ['acc', 'acc2', 'shades']) if (a[k]) { a[k].parent && a[k].parent.remove(a[k]); a[k] = null; }
    const pose = a.pose;
    if (pose === 'paddle') { const pd = new THREE.Group(); const bat = at(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.015, 16), mat(0x8c1c1c)), 0, -0.7, 0.06); bat.rotation.x = Math.PI / 2; pd.add(bat); p.armR.add(pd); a.acc = pd; }
    if (pose === 'cue') { const cue = cyl(0.01, 0.016, 1.45, MAT.oak(), 6); cue.rotation.x = Math.PI / 2.4; cue.position.set(0, -0.55, 0.5); p.armR.add(cue); a.acc = cue; }
    if (pose === 'lift') { const bar = new THREE.Group(); bar.add(cyl(0.015, 0.015, 1.5, MAT.metal(), 8)); for (const y of [-0.68, 0.68]) bar.add(at(cyl(0.17, 0.17, 0.06, MAT.black(), 20), 0, y, 0)); bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.1, 0.05); p.body.add(bar); a.acc = bar; }
    if (pose === 'clip') { const cb = box(0.16, 0.22, 0.01, MAT.black()); cb.position.set(0, -0.6, 0.12); p.armR.add(cb); a.acc = cb; }
    if (pose === 'sitpool' || (pose === 'swim' && a.i === 1) || pose === 'float') { const s = box(0.2, 0.035, 0.02, MAT.black()); s.position.set(0, 0.02, 0.105); p.head.add(s); a.shades = s; const dr = new THREE.Group(); drink(dr); p.armR.add(dr); a.acc = dr; }
    if (pose === 'float') { const ring = mesh(new THREE.TorusGeometry(0.42, 0.13, 12, 32), mat(0xefe6d8, { roughness: 0.6 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.6; a.g.add(ring); a.acc2 = ring; }
  },
  spot(act, i) {
    const H = ISL.hub, L = (x, z) => V(H.x + x, H.y + 0.2, H.z + z), P = ISL.pool, pc = (x, z, y = 0.2) => V(P.x + x, P.y + y, P.z + z);
    switch (act) {
      case 'pingpong': return { pose: 'paddle', pos: L(-4.5, i ? 1.9 : -1.9), face: i ? Math.PI : 0 };
      case 'pool': return { pose: 'cue', pos: L(i ? 3.9 : 0.1, i ? 0.4 : -0.4), face: i ? -Math.PI / 2 : Math.PI / 2 };
      case 'hoop': return { pose: 'shoot', pos: L(6.6, -1.2), face: Math.atan2(2.6, -2.8) };
      case 'arcade': return { pose: 'arcade', pos: L(-8.8, i ? 3 : -3), face: -Math.PI / 2 };
      case 'swim': return { pose: 'swim', pos: pc(i ? 1.7 : -1.6, i ? 1.0 : -0.6, -1.15), face: i ? -0.6 : 0.5 };
      case 'float': return { pose: 'float', pos: pc(0.3, 1.9, -0.85), face: 0.3 };
      case 'chill': return { pose: 'sitpool', pos: [pc(-1.8, -4.0), pc(1.6, -4.0), pc(-4.0, 1.6)][i], face: i === 2 ? Math.PI / 2 : 0 };
      case 'beach': { const l = this.loungers[i]; return l ? { pose: 'lie', pos: l.pos.clone(), face: l.ry } : null; }
    }
    return null;
  },
  pose(a, t) {
    const p = a.g.userData.parts, s = (f, k = 1) => Math.sin(t * f + (a.i || 0) * 1.3) * k;
    for (const k of ['armL', 'armR', 'legL', 'legR']) p[k].rotation.set(0, 0, 0); p.hips.position.y = 0; p.hips.rotation.set(0, 0, 0); p.body.rotation.set(0, 0, 0); p.head.rotation.set(0, 0, 0);
    const rest = () => { p.armL.rotation.z = -0.08; p.armR.rotation.z = 0.08; };
    if (a.route) { p.legL.rotation.x = s(8, 0.45); p.legR.rotation.x = -s(8, 0.45); p.armL.rotation.x = -s(8, 0.35); p.armR.rotation.x = s(8, 0.35); p.hips.position.y = Math.abs(s(8, 0.03)); return; }
    switch (a.pose) {
      case 'type': p.armL.rotation.x = p.armR.rotation.x = -1.25 + s(12, 0.05); p.head.rotation.x = 0.12; p.legL.rotation.x = p.legR.rotation.x = -1.5; p.hips.position.y = -0.4; break;
      case 'wave': rest(); p.armR.rotation.z = 2.5 + s(5, 0.25); break;
      case 'present': p.armL.rotation.set(-0.9 + s(2.1, 0.35), 0, -0.35); p.armR.rotation.set(-1.1 + s(2.7, 0.45), 0, 0.35 + s(1.3, 0.2)); p.head.rotation.y = s(0.9, 0.18); p.body.rotation.y = s(0.7, 0.12); break;
      case 'film': p.armL.rotation.x = p.armR.rotation.x = -1.45 + s(0.8, 0.04); p.armL.rotation.z = 0.2; p.armR.rotation.z = -0.2; p.head.rotation.x = 0.08; p.body.rotation.y = s(0.5, 0.06); break;
      case 'clip': if (a.walking) { p.legL.rotation.x = s(6, 0.38); p.legR.rotation.x = -s(6, 0.38); } rest(); p.armR.rotation.x = -1.1; p.head.rotation.x = 0.3; p.head.rotation.y = s(1.0, 0.15); break;
      case 'lift': { const k = (Math.sin(t * 2.2) + 1) / 2; p.armL.rotation.z = -(2.4 + k * 0.6); p.armR.rotation.z = 2.4 + k * 0.6; if (a.acc) a.acc.position.y = 0.85 + k * 0.4; break; }
      case 'cheer': p.armL.rotation.z = -2.6; p.armR.rotation.z = 2.6; p.hips.position.y = Math.max(0, s(4, 0.22)); break;
      case 'paddle': rest(); p.armR.rotation.x = -0.9 + s(6.6, 0.5); p.body.rotation.x = 0.15; break;
      case 'cue': p.body.rotation.x = 0.5; p.armR.rotation.x = -1.3 + Math.max(0, s(2.4, 0.3)); p.armL.rotation.x = -1.4; break;
      case 'shoot': { const k = (t * 0.6 + (a.i || 0)) % 1; p.armL.rotation.x = p.armR.rotation.x = k < 0.15 ? -2.9 : -2.1; p.hips.position.y = k < 0.15 ? 0.18 : 0; break; }
      case 'arcade': p.armL.rotation.x = p.armR.rotation.x = -1.1 + s(16, 0.06); break;
      case 'swim': p.hips.position.y = s(1.8, 0.04); p.armL.rotation.x = -1.6 + s(2.6, 0.3); p.armR.rotation.x = a.i === 1 ? -1.4 : -1.6 - s(2.6, 0.3); break;
      case 'float': p.hips.position.y = s(1.4, 0.04) - 0.4; p.legL.rotation.x = p.legR.rotation.x = -1.5; p.armR.rotation.x = -1.2; break;
      case 'sitpool': p.legL.rotation.x = p.legR.rotation.x = -1.35 + s(1.8, 0.1); p.hips.position.y = -0.62; p.armR.rotation.x = -1.3; p.armL.rotation.z = -0.35; break;
      case 'sit': p.legL.rotation.x = p.legR.rotation.x = -1.45; p.hips.position.y = -0.42; p.body.rotation.x = -0.12; p.head.rotation.x = 0.2 + s(0.6, 0.06); p.armL.rotation.x = p.armR.rotation.x = -0.6; break;
      case 'lie': p.hips.rotation.x = -1.42; p.hips.position.y = 0.12; p.armL.rotation.z = -0.15; p.armR.rotation.z = 0.15; break;
      default: rest();
    }
  },

  // ------------------------------------------------------------ camera focus + bubbles
  focus(meta) {
    this.touched = true; let tgt, dist;
    if (!meta) { tgt = V(0, 0, 0); dist = this.homeDist(); }
    else if (meta.type === 'lounge') { tgt = V(0, 1, 0); dist = 32; }
    else if (meta.type === 'lobby') { tgt = V(ISL.lobby.x, ISL.lobby.y + 1, ISL.lobby.z); dist = 32; }
    else { const a = this.agents.get(meta.id), r = this.rooms[meta.id], out = r && !r.agentAt && a; if (out) tgt = a.g.position.clone().setY(a.g.position.y + 1); else if (r) { tgt = new THREE.Vector3(); r.g.getWorldPosition(tgt); tgt.y += 1; } else tgt = V(0, 0, 0); dist = 22; }
    const dir = this.cam.position.clone().sub(this.ctl.target).normalize();
    this.focusTarget = { tgt, cam: tgt.clone().add(dir.multiplyScalar(dist)), t: REDUCED ? 1 : 0 };
  },
  say(id, text) {
    let a = this.agents.get(id);
    if (a && !a.g.visible && a.ride) a = { g: a.ride.car };
    if (!a && this.rooms[id]) { const p = new THREE.Vector3(); this.rooms[id].g.getWorldPosition(p); a = { g: { position: p.add(V(0, 1.2, 0)) } }; }
    if (!a) return;
    (this.saying || []).forEach((x) => { if (x.id === id) x.until = 0; });
    const el = document.createElement('div'); el.className = 'b3'; el.textContent = text; this.bubbles.appendChild(el);
    (this.saying = this.saying || []).push({ el, a, id, until: performance.now() + 2600 });
  },

  // ------------------------------------------------------------ frame loop
  loop() {
    requestAnimationFrame(() => this.loop());
    if (!document.getElementById('eco').classList.contains('on') || document.hidden) return;
    const raw = this.clock.getDelta(), dt = Math.min(raw, 0.05), t = this.clock.elapsedTime;
    if (this.quality > 0 && t > 2) { this.ft = (this.ft || 0.016) * 0.95 + raw * 0.05; if (this.ft > 0.045 && t - (this.qAt || 0) > 3) { this.qAt = t; this.quality--; this.ft = 0.016;
      if (this.quality === 1) { this.r.setPixelRatio(1); this.resize(); } else { this.r.shadowMap.enabled = false; this.sun.castShadow = false; this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); } } }
    if (this.focusTarget) { const f = this.focusTarget; f.t = Math.min(1, f.t + dt * 1.4); const e = f.t * f.t * (3 - 2 * f.t); this.ctl.target.lerp(f.tgt, e); this.cam.position.lerp(f.cam, e); if (f.t >= 1) this.focusTarget = null; }
    this.ctl.update();
    if (!REDUCED) {
      this.clouds.rotation.y = t * 0.0025; this.beacon.rotation.y = t * 0.35; this.beacon.position.y = 8.5 + Math.sin(t * 1.0) * 0.15;
      for (const c of this.traffic) { const a = t * c.sp + c.ph; c.g.position.set(Math.cos(a) * c.r, c.y + Math.sin(t * 1.1 + c.ph) * 0.3, Math.sin(a) * c.r); const dx = -Math.sin(a) * Math.sign(c.sp), dz = Math.cos(a) * Math.sign(c.sp); c.g.rotation.set(0, Math.atan2(dx, dz), Math.sign(c.sp) * -0.1); }
      for (const c of this.commuters) { const k = (t * c.sp + c.ph) % 2, fw = k < 1, u = fw ? k : 2 - k, e = Math.min(1, Math.max(0, (u - 0.1) / 0.8)), ee = e * e * (3 - 2 * e);
        c.car.position.copy(this.arc(c.p0, c.p1, ee, 9)).add(V(0, 0.45, 0)); if (e > 0 && e < 1) c.car.lookAt(this.arc(c.p0, c.p1, fw ? Math.min(1, ee + 0.01) : Math.max(0, ee - 0.01), 9).add(V(0, 0.45, 0))); }
      const pps = [...this.agents.values()].filter((a) => a.act === 'pingpong' && !a.ride && !a.route).length === 2; this.ppBall.visible = pps;
      if (pps) { const k = (Math.sin(t * 3.2) + 1) / 2; this.ppBall.position.set(-4.5, 1.05 + Math.abs(Math.sin(t * 6.4)) * 0.3, -1.2 + k * 2.4); }
      const sh = [...this.agents.values()].find((a) => a.pose === 'shoot' && !a.route && !a.ride); this.ball.visible = !!sh;
      if (sh) { const k = (t * 0.6 + (sh.i || 0)) % 1, from = sh.g.position.clone().add(V(0, 2.3, 0)).sub(this.lounge.position), to = this.rimWorld.clone().sub(this.lounge.position);
        if (k < 0.15) this.ball.position.copy(from); else if (k < 0.75) { const u = (k - 0.15) / 0.6; this.ball.position.lerpVectors(from, to, u); this.ball.position.y += Math.sin(u * Math.PI) * 2.0; } else { const u = (k - 0.75) / 0.25; this.ball.position.copy(to); this.ball.position.y -= u * 2.6; } }
      for (const r of Object.values(this.rooms)) { if (r.zzz) r.zzz.children.forEach((z) => { const k = (t * 0.3 + z.userData.k / 3) % 1; z.position.set(k * 0.4, k * 1.1, 0); z.material.opacity = Math.sin(k * Math.PI) * 0.7; }); if (r.drone) { r.drone.position.y = 3.0 + Math.sin(t * 1.8) * 0.15; r.drone.rotation.y = t * 0.6; } }
    }
    for (const a of this.agents.values()) {
      if (a.ride) { const R = a.ride; R.t += dt / 5; const e = Math.min(1, R.t), ee = e * e * (3 - 2 * e);
        R.car.position.copy(this.arc(R.p0, R.p1, ee, 11)).add(V(0, 0.45, 0)); R.car.lookAt(this.arc(R.p0, R.p1, Math.min(1, ee + 0.01), 11).add(V(0, 0.45, 0)));
        if (e >= 1) { this.dropCar(R.car); a.ride = null; a.g.visible = true; a.route = [R.p1.clone(), R.dest]; a.routeT = 0; } continue; }
      if (a.route) { a.routeT += dt / 2.2; const [p0, p1] = a.route, u = Math.min(1, a.routeT); a.g.position.lerpVectors(p0, p1, u); a.g.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z); if (u >= 1) { a.route = null; a.g.position.copy(p1); } }
      else if (a.to && !REDUCED) { // walk up and down, stopping at each end to check the script
        a.paceT = (a.paceT || 0) + dt; const k = (a.paceT % 20) / 10, back = k >= 1, u = Math.min(1, (k % 1) / 0.6); a.walking = u < 1;
        a.g.position.lerpVectors(back ? a.to : a.target, back ? a.target : a.to, u); const d = a.to.clone().sub(a.target).multiplyScalar(back ? -1 : 1); a.g.rotation.y = Math.atan2(d.x, d.z) + (u < 1 ? 0 : (k % 1 - 0.6) * 4); }
      else { a.walking = false; a.g.rotation.y = a.face || 0; }
      if (!REDUCED) this.pose(a, t);
    }
    if (this.saying && this.saying.length) {
      const rc = this.wrap.getBoundingClientRect(), now = performance.now();
      this.saying = this.saying.filter((s) => { if (now > s.until) { s.el.remove(); return false; }
        const v = s.a.g.position.clone().add(V(0, 2.4, 0)).project(this.cam), vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
        s.el.style.display = vis ? '' : 'none'; s.el.style.transform = `translate(${((v.x + 1) / 2) * rc.width}px, ${((1 - v.y) / 2) * rc.height}px) translate(-50%, -100%)`; return true; });
    }
    if (this.quality === 2) this.composer.render(); else this.r.render(this.scene, this.cam);
  },
};
window.Island3D = I;
I.init();
