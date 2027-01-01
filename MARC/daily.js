// Greeting checklist and the prayer popup. Works on the laptop (scripts/server.py) and the online copy (cloud-adapter.js).
// Your own items come from /api/todos; "missing info" is worked out from your sectors, so it clears itself once filled in.
(() => {
  const $ = (id) => document.getElementById(id);
  let mine = [], reviews = 0, loaded = false;
  const iso = () => new Date().toISOString();

  // ---- priorities: 1 red, 2 amber, 3 green. Tap a light to change it; your choice is saved and wins over these rules
  const LIGHTS = { 1: 'High priority', 2: 'Medium', 3: 'Get to it when you can' };
  const key = (x) => { let h = 5381; for (const c of x) h = (h * 33 + c.codePointAt(0)) >>> 0; return 'rank-' + h.toString(36); };
  const daysTo = (d) => (d ? (new Date(d + 'T00:00') - Date.now()) / 864e5 : Infinity);
  function rate(s, g) { // [light, order within it]
    const t = g.text.toLowerCase();
    if (/emergency/.test(t)) return [1, 1];                                   // the safety net comes before everything else
    if (s.scene === 'invest') return [daysTo(s.wake) <= 14 ? 1 : 2, 1];       // turns red two weeks before the sector wakes
    if (s.scene === 'savings') return [2, 2];
    if (/income|followers/.test(t)) return [3, 1];                            // results: they follow from doing the work first
    return [2, s.scene === 'gym' ? 5 : 4];                                    // things you do each week
  }
  // ---- what M.A.R.C is missing
  function missing() {
    if (!ECO || ECO.demo) return [];
    const out = [], add = (id, text, where, [pri, order], go) => { const own = mine.find((t) => t.id === key(id)); out.push({ id: key(id), text, where, pri: (own && own.pri) || pri, order, go }); };
    for (const s of ECO.sectors) for (const g of s.goals) if (g.kind !== 'check' && !g.target && !g.open) add(s.id + '/' + g.text, 'Set a target: ' + g.text, s.name, rate(s, g), () => openSector(s.id));
    const inv = ECO.sectors.find((s) => s.scene === 'invest');
    if (reviews) add('reviews', `Say yes or no to ${reviews} research card${reviews > 1 ? 's' : ''}`, 'Investments', [daysTo(inv && inv.wake) <= 14 ? 1 : 2, 3], () => document.querySelector('.nav[data-view="invest"]').click());
    const n = new Date(), last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    if (n.getDate() >= last - 2) add('month-end', 'Month-end check-in: update what you have saved', 'Savings & Budget', [1, 0], () => openSector('savings'));
    return out;
  }
  function openSector(id) { document.querySelector('.nav[data-view="eco"]').click(); setTimeout(() => ecoOpen(id), 50); }

  // ---- drawing
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  function light(pri, name, set) {
    const b = el('button', 'light l' + pri); b.type = 'button'; b.title = `${LIGHTS[pri]}. Tap to change`; b.setAttribute('aria-label', `${name}: ${LIGHTS[pri]}. Change priority`);
    b.onclick = () => set(pri % 3 + 1); return b;
  }
  function row(t) {
    const li = el('li', t.done ? 'done' : '');
    if (t.go) {
      const b = el('button', 'todoGo'); b.append(el('span', '', t.text), el('small', '', t.where + ' ›')); b.onclick = t.go;
      li.append(light(t.pri, t.text, (pri) => change([{ id: t.id, text: t.text, rank: true, pri, done: false, created: iso() }])), b); return li;
    }
    const lab = el('label'), box = el('input'), x = el('button', 'todoX', '×'); box.type = 'checkbox'; box.checked = !!t.done; box.id = 'todo-' + t.id;
    box.onchange = () => change([{ ...t, done: box.checked }]); lab.append(box, el('span', '', t.text));
    x.setAttribute('aria-label', 'Remove: ' + t.text); x.onclick = () => change([{ ...t, deleted: true }]);
    li.append(t.done ? el('span', 'light') : light(t.pri, t.text, (pri) => change([{ ...t, pri }])), lab, x); return li;
  }
  function draw() {
    const live = mine.filter((t) => !t.deleted && !t.rank).map((t) => ({ ...t, pri: t.pri || 2 })), done = live.filter((t) => t.done);
    const todo = [...live.filter((t) => !t.done), ...missing().sort((a, b) => a.order - b.order)];
    const c = $('greetCount'); c.textContent = ''; c.classList.toggle('clear', !todo.length);
    if (!loaded) c.textContent = 'Loading…'; else if (!todo.length) c.textContent = 'All done';
    else for (const p of [1, 2, 3]) { const n = todo.filter((t) => t.pri === p).length, s = el('span', 'tally l' + p, n); s.title = `${n} ${LIGHTS[p].toLowerCase()}`; c.append(s); }
    c.setAttribute('aria-label', `${todo.length} to do, ${todo.filter((t) => t.pri === 1).length} high priority`);
    const wrap = $('todoGroups'); wrap.textContent = '';
    for (const [name, p, items] of [...[1, 2, 3].map((p) => [LIGHTS[p], p, todo.filter((t) => t.pri === p)]), ['Done', 0, done]]) {
      if (!items.length) continue; const ul = el('ul'); ul.append(...items.map(row)); wrap.append(el('h3', 'h' + p, name), ul);
    }
    $('todoEmpty').hidden = todo.length + done.length > 0; $('todoEmpty').textContent = loaded ? 'Nothing to do. Add something below.' : 'Your checklist could not load. Reopen M.A.R.C to try again.';
    if (window.ecoFit) setTimeout(ecoFit, 0);
  }
  async function change(items) {
    const before = mine; items = items.map((t) => ({ ...t, updated: iso() }));
    const ids = new Set(items.map((t) => t.id)); mine = [...mine.filter((t) => !ids.has(t.id)), ...items].sort((a, b) => a.created.localeCompare(b.created)); draw();
    try { mine = (await api('/api/todos', { items })).items; draw(); return true; } catch (e) { mine = before; draw(); toast('Could not save: ' + e.message); return false; }
  }
  async function load() {
    const got = api('/api/todos').then((r) => ({ r }), (e) => ({ e })); // ask first, before the heavier data
    await READY; if (!LOCAL) return;
    const h = new Date().getHours(); $('morningHi').textContent = h < 12 ? 'GOOD MORNING' : h < 18 ? 'GOOD AFTERNOON' : 'GOOD EVENING'; $('morningBar').style.display = 'block';
    const { r, e } = await got; if (r) { mine = r.items; loaded = true; } else if (!loaded) toast('Your checklist could not load: ' + e.message);
    draw();
    try { reviews = (await api('/api/invest')).cards.filter((c) => c.status === 'new').length; } catch (e) { reviews = 0; }
    draw();
  }
  $('greetToggle').onclick = () => { const open = $('todoPanel').hidden; $('todoPanel').hidden = !open; $('greetToggle').setAttribute('aria-expanded', open); if (window.ecoFit) setTimeout(ecoFit, 0); };
  $('todoForm').onsubmit = async (e) => { e.preventDefault(); const f = $('todoNew'), text = f.value.trim(); if (!text) return; f.value = '';
    const now = iso(), id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); if (!await change([{ id, text: text.slice(0, 300), done: false, pri: +$('todoPri').value || 2, created: now }]) && !f.value) f.value = text; };
  const render = ecoRender; window.ecoRender = function () { render.apply(this, arguments); if (loaded) draw(); }; // targets filled in elsewhere drop off the list

  // ---- prayer popup: every time M.A.R.C is opened, or reopened after ten minutes away
  const box = $('prayBox'); let away = 0, later;
  function pray() {
    if (box.open || !window.VERSES || !VERSES.length) return;
    const d = new Date(), v = VERSES[Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) % VERSES.length];
    $('prayText').textContent = v[1]; $('prayRef').textContent = v[0]; clearTimeout(later);
    if (box.showModal) box.showModal(); else box.setAttribute('open', '');
  }
  const shut = () => (box.close ? box.close() : box.removeAttribute('open'));
  $('prayDone').onclick = shut;
  $('prayLater').onclick = () => { shut(); later = setTimeout(pray, 36e5); toast("I'll remind you again in an hour if M.A.R.C is still open"); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { away = Date.now(); return; } if (away && Date.now() - away > 6e5) { pray(); load(); } });
  pray(); load();
})();
