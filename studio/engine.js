// M.A.R.C TikTok studio: draws an episode frame by frame on a canvas, mixes its sound, and exports an MP4 in Chrome.
// An episode (private/tiktok/episodes/*.js) exports { title, lines, scenes, sound }. Nothing here costs money or uploads anything.
export const W = 1080, H = 1920, FPS = 30;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const mix = (a, b, t) => a + (b - a) * t;
export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0), ((s ^ (s >>> 13)) >>> 0) / 4294967296); }
const cache = new Map();
/** Draw something expensive once, then reuse it every frame. */
export function layer(key, w, h, fn) { if (!cache.has(key)) { const c = new OffscreenCanvas(w, h); fn(c.getContext('2d'), w, h); cache.set(key, c); } return cache.get(key); }
export function glow(g, x, y, r, color, a = 1) {
  const s = layer('glow' + color, 256, 256, (c) => { const q = c.createRadialGradient(128, 128, 0, 128, 128, 128); q.addColorStop(0, color); q.addColorStop(0.35, color.replace(/[\d.]+\)$/, (m) => parseFloat(m) * 0.35 + ')')); q.addColorStop(1, color.replace(/[\d.]+\)$/, '0)')); c.fillStyle = q; c.fillRect(0, 0, 256, 256); });
  g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; g.drawImage(s, x - r, y - r, r * 2, r * 2); g.restore();
}
export function fog(g, t, y, h, a = 0.5, tint = '150,170,185', speed = 18) {
  const s = layer('fog' + tint, 1024, 384, (c) => { const r = rng(7); for (let i = 0; i < 90; i++) { const x = r() * 1024, q = 60 + r() * 130, yy = 110 + r() * 170; for (const dx of [-1024, 0, 1024]) { const gr = c.createRadialGradient(x + dx, yy, 0, x + dx, yy, q); gr.addColorStop(0, `rgba(${tint},.10)`); gr.addColorStop(1, `rgba(${tint},0)`); c.fillStyle = gr; c.fillRect(x + dx - q, yy - q, q * 2, q * 2); } } c.globalCompositeOperation = 'destination-in'; const m = c.createLinearGradient(0, 0, 0, 384); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.5, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = m; c.fillRect(0, 0, 1024, 384); });
  g.save(); g.globalAlpha = a; const w = 2200; for (const k of [0, 1]) { const x = -((t * speed + k * 900) % w); g.drawImage(s, x, y + k * h * 0.12, w, h); g.drawImage(s, x + w, y + k * h * 0.12, w, h); } g.restore();
}
export function rain(g, t, n = 150, slant = 0.16, a = 0.3, len = 90) {
  g.save(); g.strokeStyle = '#b9cad6'; g.lineCap = 'round';
  for (let b = 0; b < 3; b++) { g.globalAlpha = a * (0.4 + b * 0.3); g.lineWidth = 1.2 + b * 0.8; g.beginPath(); const r = rng(50 + b), sp = 1900 + b * 900, L = len * (0.6 + b * 0.4);
    for (let i = 0; i < n / 3; i++) { const x0 = r() * (W + 500) - 100, y = (r() * (H + 300) + t * sp) % (H + 300) - 150, x = x0 - y * slant; g.moveTo(x, y); g.lineTo(x - L * slant, y + L); } g.stroke(); } g.restore();
}
/** Water on a window: still beads plus a few runs. */
export function glass(g, t, a = 1) {
  const beads = layer('beads', W, H, (c) => { const r = rng(21); for (let i = 0; i < 520; i++) { const x = r() * W, y = r() * H, q = 1.5 + r() * r() * 9; const gr = c.createRadialGradient(x - q * 0.3, y - q * 0.4, 0, x, y, q); gr.addColorStop(0, 'rgba(215,232,242,.50)'); gr.addColorStop(0.7, 'rgba(120,145,160,.16)'); gr.addColorStop(1, 'rgba(0,0,0,.25)'); c.fillStyle = gr; c.beginPath(); c.ellipse(x, y, q * 0.85, q, 0, 0, 7); c.fill(); } });
  g.save(); g.globalAlpha = a; g.drawImage(beads, 0, 0); const r = rng(33); g.strokeStyle = 'rgba(190,212,225,.28)'; g.lineCap = 'round';
  for (let i = 0; i < 13; i++) { const x = r() * W, sp = 130 + r() * 260, y = (r() * 2600 + t * sp) % 2600 - 300; g.lineWidth = 3 + r() * 4; g.beginPath(); g.moveTo(x + Math.sin(y * 0.01) * 8, y - 170); g.quadraticCurveTo(x + 7, y - 80, x + Math.sin(y * 0.013) * 9, y); g.stroke(); } g.restore();
}
function finish(g, f) { // grain and vignette: the "film" on top of everything
  const tiles = [0, 1, 2, 3].map((k) => layer('grain' + k, 360, 360, (c) => { const r = rng(900 + k), d = c.createImageData(360, 360); for (let i = 0; i < d.data.length; i += 4) { const v = r() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 20; } c.putImageData(d, 0, 0); }));
  const r = rng(f + 1), ox = -r() * 360, oy = -r() * 360; g.save(); g.globalCompositeOperation = 'overlay'; for (let y = oy; y < H; y += 360) for (let x = ox; x < W; x += 360) g.drawImage(tiles[f % 4], x, y); g.restore();
  g.drawImage(layer('vig', W, H, (c) => { const q = c.createRadialGradient(W / 2, H * 0.45, 420, W / 2, H * 0.48, 1230); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.82)'); c.fillStyle = q; c.fillRect(0, 0, W, H); }), 0, 0);
}
// ---- captions: short phrases, the spoken word lit, inside TikTok's safe area
function phrases(text) { const w = text.split(' '), out = []; let cur = []; for (const x of w) { cur.push(x); if (/[.,!?]['’”]?$/.test(x) && cur.length > 1 || cur.length >= 5) { out.push(cur); cur = []; } } if (cur.length) { if (cur.length === 1 && out.length && out.at(-1).length < 6) out.at(-1).push(cur[0]); else out.push(cur); } return out; }
function caption(g, line, t) {
  const n = Math.max(0, line.cue.findLastIndex((c) => c <= t + 0.03)); let i = 0, ph;
  for (ph of line.phrases) { if (n < i + ph.length) break; i += ph.length; }
  g.save(); g.font = '700 68px "Segoe UI", Arial, sans-serif'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const rows = [[]], sp = 18; let w = 0; for (const [k, x] of ph.entries()) { const m = g.measureText(x).width; if (w + m > 800) { rows.push([]); w = 0; } rows.at(-1).push([x, m, i + k]); w += m + sp; }
  const a = ease((t - line.cue[i] + 0.06) / 0.14); g.globalAlpha = a;
  rows.forEach((row, r) => { let x = W / 2 - 20 - (row.reduce((s, q) => s + q[1] + sp, -sp)) / 2; const y = 1330 + r * 88 + (1 - a) * 14; for (const [word, m, id] of row) { g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 14; g.strokeText(word, x, y); g.fillStyle = id === n ? '#ffd9a0' : '#f4f1ea'; g.fillText(word, x, y); x += m + sp; } }); g.restore();
}
/** When each word starts. With a recording, the text is cut at its punctuation and matched to the narrator's real pauses. */
function cues(text, talk, buf, cuts) { // cuts (optional, per line) = pauses measured by hand: [[words before it, pause starts, pause ends], ...]
  const words = text.split(' '), size = (x) => x.replace(/[^\w]/g, '').length + 1.6;
  const spread = (list, a, b) => { const sum = list.reduce((q, x) => q + size(x), 0); let acc = 0; return list.map((x) => { const q = a + (b - a) * acc / sum; acc += size(x); return q; }); };
  if (!buf) return spread(words, 0, talk);
  const d = buf.getChannelData(0), n = Math.round(buf.sampleRate * 0.02), e = []; for (let i = 0; i + n < d.length; i += n) { let q = 0; for (let k = i; k < i + n; k += 4) q += d[k] * d[k]; e.push(Math.sqrt(q * 4 / n)); }
  const lim = Math.max(...e) * 0.07, first = e.findIndex((x) => x > lim), last = e.findLastIndex((x) => x > lim), gaps = []; for (let i = first, a = -1; i <= last; i++) { if (e[i] <= lim) { if (a < 0) a = i; } else if (a >= 0) { if (i - a >= 7) gaps.push([a, i]); a = -1; } }
  if (cuts) return [...cuts, [words.length, last * 0.02]].flatMap(([n, end], i) => spread(words.slice(i ? cuts[i - 1][0] : 0, n), i ? cuts[i - 1][2] : first * 0.02, end));
  for (const mark of [/[.,!?]$/, /[.!?]$/]) { // try every punctuation mark, then sentence ends only
    const parts = [[]]; words.forEach((w, i) => { parts.at(-1).push(w); if (mark.test(w) && i < words.length - 1) parts.push([]); }); if (gaps.length < parts.length - 1) continue;
    const cut = [...gaps].sort((a, b) => b[1] - b[0] - a[1] + a[0]).slice(0, parts.length - 1).sort((a, b) => a[0] - b[0]);
    return parts.flatMap((w, i) => spread(w, (i ? cut[i - 1][1] : first) * 0.02, (i < cut.length ? cut[i][0] : last) * 0.02));
  }
  return spread(words, first * 0.02, last * 0.02);
}
/** Turn lines into a timeline. voice = optional { id: AudioBuffer } of recorded narration. */
export function timeline(ep, voice = {}) {
  let t = ep.lead ?? 0.4; const lines = ep.lines.map((l, i) => { const talk = voice[i]?.duration ?? l.text.split(' ').length / 2.75 + (l.text.match(/[.!?]/g) || []).length * 0.18; const o = { ...l, i, start: t, talk, end: t + talk + (l.pause ?? 0.45), phrases: phrases(l.text), cue: cues(l.text, talk, voice[i], l.cuts) }; t = o.end; return o; });
  return { lines, length: t + (ep.tail ?? 1.2), at: (i) => lines[i].start, word: (i, w) => lines[i].start + lines[i].cue[lines[i].text.toLowerCase().split(' ').findIndex((x) => x.startsWith(w))] };
}
export function frame(g, ep, tl, f) {
  const t = f / FPS; let l = tl.lines.findLast((x) => x.start <= t) || tl.lines[0];
  // a scene runs over every neighbouring line that uses it
  let a = l.i, b = l.i; while (a > 0 && tl.lines[a - 1].scene === l.scene) a--; while (b < tl.lines.length - 1 && tl.lines[b + 1].scene === l.scene) b++;
  const s0 = a ? tl.lines[a].start : 0, s1 = b === tl.lines.length - 1 ? tl.length : tl.lines[b].end, lt = t - l.start;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.save(); ep.scenes[l.scene](g, { t, s: t - s0, p: clamp((t - s0) / (s1 - s0)), line: l.i, lt, lp: clamp(lt / l.talk), first: a, tl }); g.restore(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const dip = Math.max(a ? 1 - (t - s0) / 0.22 : 0, b < tl.lines.length - 1 ? 1 - (s1 - t) / 0.16 : 1 - (tl.length - t) / 0.5); if (dip > 0) { g.fillStyle = `rgba(0,0,0,${clamp(dip)})`; g.fillRect(0, 0, W, H); }
  if (ep.part && t < 3.4) { const q = ease(t / 0.3) * (1 - ease((t - 2.9) / 0.45)); g.save(); g.globalAlpha = q; g.font = '700 46px "Segoe UI", Arial'; g.letterSpacing = '10px'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(6,8,10,.72)'; g.beginPath(); g.roundRect(W / 2 - 150, 262, 300, 84, 42); g.fill(); g.strokeStyle = 'rgba(255,217,160,.7)'; g.lineWidth = 2.5; g.stroke(); g.fillStyle = '#ffd9a0'; g.fillText('PART ' + ep.part, W / 2 + 5, 306); g.restore(); }
  finish(g, f); if (lt >= 0 && lt < l.talk + 0.25) caption(g, l, lt);
}
// ---- sound: everything is synthesised, so there is no music licence to worry about
export async function sound(ep, tl, voices = []) {
  const ac = new OfflineAudioContext(2, Math.ceil(tl.length * 44100), 44100), out = ac.createDynamicsCompressor(); out.connect(ac.destination);
  const noise = ac.createBuffer(1, 44100 * 4, 44100), d = noise.getChannelData(0), r = rng(3); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  const ir = ac.createBuffer(2, 44100 * 2.6, 44100); for (const c of [0, 1]) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (r() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); } const verb = ac.createConvolver(); verb.buffer = ir; const wet = ac.createGain(); wet.gain.value = 0.55; verb.connect(wet);
  const gain = (pts, to = out) => { const g = ac.createGain(); g.gain.setValueAtTime(pts[0][1], 0); for (const [t, v] of pts) g.gain.linearRampToValueAtTime(v, Math.max(0, t)); g.connect(to); return g; };
  // background sits on its own faders: both drop as soon as the narrator speaks and come back gently between lines
  const fader = (low) => { const g = ac.createGain(); g.gain.value = 1; tl.lines.forEach((l, i) => { if (!voices[i]) return; const a = Math.max(0, l.start - 0.3), next = tl.lines[i + 1]; g.gain.setTargetAtTime(low, a, 0.09); if (!next || next.start - l.start - l.talk > 0.55) g.gain.setTargetAtTime(1, l.start + l.talk + 0.05, 0.28); }); g.connect(out); return g; };
  const air = fader(0.13), hum = fader(0.1), fx = fader(0.17); wet.connect(fx);
  // ---- the score: its own fader and a bigger hall, dipping under the voice but never vanishing
  const mus = fader(ep.scoreUnderVoice ?? 0.42), hall = ac.createConvolver(), hir = ac.createBuffer(2, 44100 * 4.5, 44100); for (const c of [0, 1]) { const q = hir.getChannelData(c); let lp = 0; for (let i = 0; i < q.length; i++) { const k = i / q.length; lp += ((r() * 2 - 1) - lp) * mix(0.55, 0.08, k); q[i] = lp * Math.pow(1 - k, 2.6); } } hall.buffer = hir; const hg = ac.createGain(); hg.gain.value = 0.9; hall.connect(hg).connect(mus);
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12), both = (n, wetness) => { n.connect(mus); const w = ac.createGain(); w.gain.value = wetness; n.connect(w).connect(hall); };
  const keys = new Float32Array(Math.ceil(tl.length * 44100)), low = new Float32Array(keys.length), play = (track, wetness, cut) => { const b = ac.createBuffer(1, track.length, 44100); b.copyToChannel(track, 0); const s = ac.createBufferSource(), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; s.buffer = b; s.connect(f); both(f, wetness); s.start(); };
  const A = { ac, out, verb, gain, tl,
    /** Old, slightly out-of-tune piano. Written straight into one track, because a live part per note is too slow to mix. */
    piano(t, m, v = 0.2, len = 4) { if (t < 0) return; const f = hz(m) * (1 + (r() - 0.5) * 0.004), i0 = Math.round(t * 44100); [1, 0.5, 0.26, 0.15, 0.08].forEach((a, k) => { const n = k + 1, d = len / Math.pow(n, 0.75) * (n > 1 ? 0.7 : 1), w = 2 * Math.PI * n * f * Math.sqrt(1 + 0.0005 * n * n) / 44100, dec = Math.pow(0.0005, 1 / (d * 44100)), c = 2 * Math.cos(w); if (w > 2.6) return; let y1 = 0, y2 = -Math.sin(w), e = a * v; const N = Math.min(keys.length - i0, Math.round(d * 44100)); for (let q = 0; q < N; q++) { const y = c * y1 - y2; y2 = y1; y1 = y; keys[i0 + q] += y * e * Math.min(1, q / 220); e *= dec; } }); },
    /** Bowed strings; shake > 0 makes them tremble. pts = [[time, volume], ...] */
    strings(notes, pts, bright = 700, shake = 0) { const t0 = Math.max(0, pts[0][0]), t1 = pts.at(-1)[0], g = ac.createGain(), l = ac.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = bright; l.Q.value = 0.6; g.gain.setValueAtTime(pts[0][1], t0); for (const [t, v] of pts.slice(1)) g.gain.linearRampToValueAtTime(v, t);
      let end = g; if (shake) { const tr = ac.createGain(), lf = ac.createOscillator(), dp = ac.createGain(); tr.gain.value = 1 - shake / 2; lf.frequency.value = 10.5; dp.gain.value = shake / 2; lf.connect(dp).connect(tr.gain); lf.start(t0); lf.stop(t1); g.connect(tr); end = tr; } both(end, 0.6); l.connect(g);
      for (const m of notes) for (const c of [-8, 1, 7]) { const o = ac.createOscillator(), e = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = c + (r() - 0.5) * 3; e.gain.value = 0.33 / Math.sqrt(notes.length); o.connect(e).connect(l); o.start(t0); o.stop(t1); } },
    /** Rush of air that builds to t1 and stops dead. */
    riser(t0, t1, v = 0.25) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(260, t0); f.frequency.exponentialRampToValueAtTime(3800, t1); g.gain.setValueAtTime(0.0005, t0); g.gain.exponentialRampToValueAtTime(v, t1 - 0.02); g.gain.linearRampToValueAtTime(0, t1); s.connect(f).connect(g); both(g, 0.3); s.start(t0); s.stop(t1); },
    /** Deep brass-like hit for a shock. */
    boom(t, m = 26, v = 0.6, len = 3.2) { for (const [k, a] of [[0, 1], [0.12, 0.8], [12.05, 0.42], [6, 0.24]]) { const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(m + k); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * v * 0.5, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(f).connect(g); both(g, 0.5); o.start(t); o.stop(t + len); } A.hit(t, 62, 1.4, v, 'sine', 0.45); },
/** Two-beat heartbeat. */ pulse(t, v = 0.4) { for (const [d, k] of [[0, 1], [0.19, 0.65]]) { const i0 = Math.round((t + d) * 44100); let ph = 0; for (let q = 0; q < 13230 && i0 + q < low.length; q++) { const x = q / 44100; ph += 2 * Math.PI * (40 + 34 * Math.exp(-x * 14)) / 44100; low[i0 + q] += Math.sin(ph) * v * k * Math.min(1, x / 0.008) * Math.exp(-x * 17); } } },
    /** Dry clock tick. */ tick(t, hi, v = 0.06) { const i0 = Math.round(t * 44100); for (let q = 0; q < 1100 && i0 + q < keys.length; q++) keys[i0 + q] += (Math.sin(q * (hi ? 0.31 : 0.25)) + (r() - 0.5)) * v * Math.exp(-q / 160); },
    hiss(type, freq, q, pts) { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; s.connect(f).connect(gain(pts, air)); s.start(); },
    tone(type, freq, pts, lp = 20000, to = hum) { const o = ac.createOscillator(); o.type = type; o.frequency.value = freq; const f = ac.createBiquadFilter(); f.frequency.value = lp; o.connect(f).connect(gain(pts, to)); o.start(); return o; },
    hit(t, freq, len, v, type = 'sine', drop = 1) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * drop, t + len); const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g); g.connect(fx); g.connect(verb); o.start(t); o.stop(t + len); },
    bell(t, v = 0.22) { A.hit(t, 1318, 1.5, v); A.hit(t, 2637, 0.7, v * 0.35); A.hit(t + 0.02, 1976, 1.0, v * 0.3); } };
  ep.sound(A); play(keys, 0.8, 2600); play(low, 0.15, 900); voices.forEach((b, i) => { if (!b) return; const s = ac.createBufferSource(); s.buffer = b; const g = ac.createGain(); g.gain.value = ep.voiceGain ?? 1.6; s.connect(g).connect(ep.openVoice ? ac.destination : out); /* openVoice: skip the compressor, so loud and quiet moments survive */ s.start(tl.lines[i].start); });
  const buf = await ac.startRendering(); let peak = 0;
  if (ep.openVoice) for (const c of [0, 1]) { const q = buf.getChannelData(c); for (let i = 0; i < q.length; i++) { const x = Math.abs(q[i]); if (x > 0.7) q[i] = Math.sign(q[i]) * (0.7 + 0.3 * Math.tanh((x - 0.7) / 0.3)); } } // round off rare peaks instead of turning everything down
  for (const c of [0, 1]) for (const v of buf.getChannelData(c)) peak = Math.max(peak, Math.abs(v)); const k = buf.levelled = 0.89 / (peak || 1); for (const c of [0, 1]) { const q = buf.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] *= k; } return buf;
}
/** Encode to MP4 (H.264 + AAC) with Chrome's own encoders. */
export async function exportMp4(ep, tl, audio, progress) {
  const { Muxer, ArrayBufferTarget } = await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/+esm');
  const mux = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: FPS }, audio: { codec: 'aac', numberOfChannels: 2, sampleRate: 44100 }, fastStart: 'in-memory' });
  let fail; const onerr = (e) => { fail = e; }, ve = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: onerr }), ae = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: onerr });
  ve.configure({ codec: 'avc1.640028', width: W, height: H, framerate: FPS, bitrate: 7e6, latencyMode: 'quality' }); ae.configure({ codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 44100, bitrate: 160000 });
  const L = audio.getChannelData(0), R = audio.getChannelData(1); for (let i = 0; i < L.length; i += 4096) { const n = Math.min(4096, L.length - i), q = new Float32Array(n * 2); q.set(L.subarray(i, i + n)); q.set(R.subarray(i, i + n), n); const a = new AudioData({ format: 'f32-planar', sampleRate: 44100, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / 44100 * 1e6), data: q }); ae.encode(a); a.close(); }
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d', { alpha: false }), N = Math.round(tl.length * FPS);
  for (let f = 0; f < N; f++) { if (fail) throw fail; frame(g, ep, tl, f); const v = new VideoFrame(c, { timestamp: Math.round(f / FPS * 1e6), duration: Math.round(1e6 / FPS) }); ve.encode(v, { keyFrame: f % 60 === 0 }); v.close(); while (ve.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 2)); if (f % 30 === 0) progress?.(f, N); }
  await ve.flush(); await ae.flush(); if (fail) throw fail; mux.finalize(); return new Blob([mux.target.buffer], { type: 'video/mp4' });
}
