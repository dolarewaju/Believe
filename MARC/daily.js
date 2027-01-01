// Greeting checklist and the prayer popup. Works on the laptop (scripts/server.py) and the online copy (cloud-adapter.js).
// Your own items come from /api/todos; "missing info" is worked out from your sectors, so it clears itself once filled in.
(() => {
  const $ = (id) => document.getElementById(id);
  let mine = [], reviews = 0, loaded = false;
  const iso = () => new Date().toISOString();

  // ---- what M.A.R.C is missing
  function missing() {
    if (!ECO || ECO.demo) return [];
    const out = [];
    for (const s of ECO.sectors) for (const g of s.goals) if (g.kind !== 'check' && !g.target) out.push({ text: 'Set a target: ' + g.text, where: s.name, go: () => openSector(s.id) });
    if (reviews) out.push({ text: `Say yes or no to ${reviews} research card${reviews > 1 ? 's' : ''}`, where: 'Investments', go: () => document.querySelector('.nav[data-view="invest"]').click() });
    const n = new Date(), last = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    if (n.getDate() >= last - 2) out.push({ text: 'Month-end check-in: update what you have saved', where: 'Savings & Budget', go: () => openSector('savings') });
    return out;
  }
  function openSector(id) { document.querySelector('.nav[data-view="eco"]').click(); setTimeout(() => ecoOpen(id), 50); }

  // ---- drawing
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  function draw() {
    const live = mine.filter((t) => !t.deleted), todo = live.filter((t) => !t.done), done = live.filter((t) => t.done), miss = missing(), n = todo.length + miss.length;
    $('greetCount').textContent = n ? `${n} to do` : 'All done';
    $('greetCount').classList.toggle('clear', !n);
    const list = $('todoMine'); list.textContent = '';
    for (const t of [...todo, ...done]) {
      const li = el('li', t.done ? 'done' : ''), lab = el('label'), box = el('input'); box.type = 'checkbox'; box.checked = !!t.done; box.id = 'todo-' + t.id;
      box.onchange = () => change([{ ...t, done: box.checked }]);
      lab.append(box, el('span', '', t.text));
      const x = el('button', 'todoX', '×'); x.setAttribute('aria-label', 'Remove: ' + t.text); x.onclick = () => change([{ ...t, deleted: true }]);
      li.append(lab, x); list.append(li);
    }
    $('todoEmpty').hidden = live.length > 0; $('todoEmpty').textContent = loaded ? 'Nothing on your list. Add something below.' : 'Your checklist could not load. Reopen M.A.R.C to try again.';
    const m = $('todoMissing'); m.textContent = ''; $('todoMissingWrap').hidden = !miss.length;
    for (const i of miss) { const li = el('li'), b = el('button', 'todoGo'); b.append(el('span', '', i.text), el('small', '', i.where + ' ›')); b.onclick = i.go; li.append(b); m.append(li); }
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
    const now = iso(), id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); if (!await change([{ id, text: text.slice(0, 300), done: false, created: now }]) && !f.value) f.value = text; };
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
