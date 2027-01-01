// Runs M.A.R.C's Malonians without the laptop. Loaded only by the private claude.ai copy (see scripts/cloud.py).
// It answers the page's /api/... calls from the page's private database and the viewer's own Hevy connector.
// No personal data belongs in this file: it is public on GitHub.
(() => {
  document.documentElement.classList.add('cloud');
  const HEVY = 'Hevy', KEEP = 'marcCloudCopy';
  const within = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(what + ' took too long')), ms))]);
  const use = (name) => within(Promise.resolve(window.claude ? window.claude.use(name) : null), 20000, name);
  let dbP;
  const db = async () => { const d = await (dbP = dbP || use('db').catch((e) => { dbP = null; throw e; })); if (!d) { dbP = null; throw new Error('Your saved data is not available here. Check you are signed in to Claude.'); } return d; };
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const local = (d = new Date()) => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const one = async (path) => { const s = await within((await db()).doc(path).get(), 15000, 'Loading'); return s.exists ? copy(s.data()) : null; };

  // ---- Hevy, read only, through the viewer's own connector
  const summary = (w) => {
    const a = new Date(w.start_time), b = w.end_time ? new Date(w.end_time) : a;
    const sets = (w.exercises || []).flatMap((e) => e.sets || []).filter((s) => s.type !== 'warmup');
    return { id: w.id, title: w.title || 'Workout', start: local(a), minutes: Math.max(0, Math.round((b - a) / 6e4)),
      exercises: (w.exercises || []).map((e) => e.title).slice(0, 12), sets: sets.length,
      volume_kg: Math.round(sets.reduce((t, s) => t + (s.weight_kg || 0) * (s.reps || 0), 0)) };
  };
  const stats = (h, year) => {
    const ws = (h && h.workouts) || [], now = new Date(), mon = new Date(now); mon.setDate(now.getDate() - (now.getDay() + 6) % 7);
    return { year_sessions: ws.filter((w) => w.start.slice(0, 4) === String(year)).length, week_sessions: ws.filter((w) => w.start.slice(0, 10) >= ymd(mon)).length,
      month_sessions: ws.filter((w) => w.start.slice(0, 7) === ymd().slice(0, 7)).length };
  };
  let syncing;
  async function hevySync(old, year) {
    const mcp = await use('mcp'); if (!mcp) throw new Error('Hevy is not available here');
    const got = []; let page = 1, pages = 1;
    while (page <= pages && page <= 40) {
      const r = await within(mcp.callTool(HEVY, 'get_user_workouts', { page, pageSize: 10 }), 30000, 'Hevy');
      let p = r.payload; if (typeof p === 'string') p = JSON.parse(p);
      if (!p || !Array.isArray(p.workouts)) throw new Error('Hevy sent something unexpected');
      pages = p.page_count || 1; const batch = p.workouts.map(summary); got.push(...batch);
      if (!batch.length || batch[batch.length - 1].start < `${year}-01-01`) break;
      page++;
    }
    // what was fetched replaces everything from that date on, so deleted workouts disappear too
    const oldest = got.length ? got[got.length - 1].start : '9999', whole = page > pages;
    const keep = whole ? [] : ((old && old.workouts) || []).filter((w) => w.start < oldest);
    const ids = new Set(), workouts = [...got, ...keep].filter((w) => w.start >= `${year - 1}-01-01` && !ids.has(w.id) && ids.add(w.id));
    const doc = { fetched: local(), workouts };
    await (await db()).doc('marc/hevy').set(doc);
    return doc;
  }

  // ---- same rules as eco_view() in scripts/server.py
  function view(meta, sectors, t212, hevy) {
    const year = meta.year, today = ymd(), months = (t212 && t212.months) || {}, latest = t212 && t212.latest, keys = Object.keys(months).sort();
    const before = keys.filter((m) => m < String(year)), base = before.length ? months[before[before.length - 1]] : months[keys.find((m) => m.startsWith(String(year)))];
    const order = meta.order || [];
    sectors.sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
    for (const s of sectors) {
      s.goals = s.goals || []; s.plans = s.plans || [];
      for (const g of s.goals) {
        if (g.auto === 'hevy' && hevy) { g.current = stats(hevy, year).year_sessions; g.auto_note = `Workouts logged in Hevy this year (${hevy.fetched.slice(0, 16).replace('T', ' ')})`; }
        if (g.auto === 't212' && latest && base) { g.current = Math.round(Math.max(0, (latest.invested || 0) - (base.invested || 0)) * 100) / 100; g.auto_note = `Amount invested since 1 Jan, from Trading 212 (${latest.fetched.slice(0, 16).replace('T', ' ')})`; }
      }
      let st = s.status || 'planning';
      if (s.wake && today < s.wake) st = 'sleeping'; else if (s.wake && st === 'sleeping') st = 'planning';
      const aims = s.goals.filter((g) => !(g.open && !g.target));
      const done = aims.filter((g) => (g.kind === 'check' ? g.done : g.target && (g.current || 0) >= g.target)).length;
      if (aims.length && done === aims.length) st = 'celebrating';
      s.state = st; s.done = done;
    }
    return { year, sectors };
  }
  const say = (text) => { const b = document.getElementById('cloudNote'); if (b) { b.textContent = text; b.hidden = !text; } };

  async function api(url, body) {
    const path = url.pathname, refresh = url.searchParams.get('refresh') === '1';
    if (path === '/api/status') { await db(); return { stats: { found: 0, discarded: 0, queued: 0, approved: 0, applied_today: 0, applied_week: 0, response_rate: 0, follow_ups_due: 0 } }; }
    if (path === '/api/jobs') return [];
    if (path === '/api/ecosystem') {
      try {
        const d = await db();
        const [meta, secs, t212, hevy] = await Promise.all([one('marc/meta'), within(d.collection('sectors').get(), 15000, 'Loading'), one('marc/t212'), one('marc/hevy')]);
        if (!meta || !secs.docs.length) throw new Error('No goals have been copied here yet');
        const v = view(meta, secs.docs.map((x) => ({ ...copy(x.data()), id: x.id })), t212, hevy);
        try { localStorage.setItem(KEEP, JSON.stringify({ at: local(), v })); } catch (e) { /* private window */ }
        say(''); return v;
      } catch (e) {
        let k = null; try { k = JSON.parse(localStorage.getItem(KEEP)); } catch (x) { /* none */ }
        if (k) { say(`Showing your copy from ${k.at.slice(0, 16).replace('T', ' ')}. ${e.message}.`); return k.v; }
        say(`Your goals could not be loaded, so this is a sample with made-up numbers. ${e.message}.`); throw e;
      }
    }
    if (path === '/api/ecosystem/update') {
      const up = { updated: new Date().toISOString() };
      if ('status' in body && !['sleeping', 'idle', 'planning', 'working', 'celebrating'].includes(body.status)) throw new Error('Unknown state');
      for (const f of ['status', 'goals', 'plans', 'notes', 'mission', 'wake']) if (f in body) up[f] = body[f];
      await within((await db()).doc('sectors/' + body.id).update(up), 15000, 'Saving'); return { ok: true };
    }
    if (path === '/api/tiktok' || path === '/api/youtube') { const t = await one('marc/' + path.slice(5)); if (!t) throw new Error('Nothing copied here yet'); return { ...t, readOnly: true }; }
    if (path === '/api/todos') {
      const items = ((await one('marc/todos')) || {}).items || []; if (!body) return { items };
      const have = new Map(items.map((t) => [t.id, t])); for (const t of body.items) if (!have.has(t.id) || t.updated >= have.get(t.id).updated) have.set(t.id, t);
      const out = { items: [...have.values()].sort((a, b) => a.created.localeCompare(b.created)) };
      await within((await db()).doc('marc/todos').set(out), 15000, 'Saving'); return out;
    }
    if (path === '/api/t212') {
      const t = await one('marc/t212'); if (!t || !t.latest) return { error: 'No Trading 212 figures copied yet' };
      return { ...t.latest, months: t.months || {}, cached: true, note: 'updates when your laptop is on' };
    }
    if (path === '/api/hevy') {
      const meta = (await one('marc/meta')) || { year: new Date().getFullYear() }; let h = await one('marc/hevy'), error;
      if (refresh && !(h && Date.now() - new Date(h.fetched) < 6e4)) {
        try { h = await (syncing = syncing || hevySync(h, meta.year).finally(() => { syncing = null; })); } catch (e) { error = e.message || 'Could not reach Hevy'; }
      }
      return h ? { fetched: h.fetched, workouts: h.workouts.slice(0, 8), stats: stats(h, meta.year), ...(error ? { error } : {}) } : { error: error || 'Not synced yet' };
    }
    throw new Error('Only on your laptop');
  }
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const s = typeof input === 'string' ? input : input.url;
    if (!s.startsWith('/api/')) return real(input, init);
    let out; try { out = await api(new URL(s, 'https://marc.local'), init && init.body ? JSON.parse(init.body) : null); } catch (e) { out = { error: e.message || String(e) }; }
    return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
  };
  // pick up changes made elsewhere when the page is reopened (not while a sector is open for editing)
  let seen = Date.now();
  document.addEventListener('visibilitychange', () => { if (document.hidden || Date.now() - seen < 6e4 || document.querySelector('#ecoWrap.focus')) return; seen = Date.now(); if (window.loadEco) window.loadEco(true); });
})();
