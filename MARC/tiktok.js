// TikTok and YouTube studio views: one card per account or channel, with its videos from idea to posted. Data: /api/tiktok, /api/youtube.
function studioView(K) {
  const $ = (id) => document.getElementById(id), root = $(K.id); if (!root) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const num = (n) => Number(n || 0).toLocaleString('en-GB'), LABEL = { idea: 'Idea', making: 'Being made', ready: 'Ready to post', posted: 'Posted' }, STATE = { active: 'Active', next: 'Up next', later: 'Later' };
  const API = '/api/' + K.id;
  let data = null, open = null;
  async function save(body, done) { try { data = await api(API + '/update', body); toast(done); draw(); } catch (e) { toast('Could not save: ' + e.message); } }

  function goal(c, [key, name, target]) {
    const d = el('div', 'tkGoal'), top = el('div'), v = Number(c[key] || 0), bar = el('div', 'pbar'), fill = el('i'); top.append(el('span', '', name), el('b', '', `${num(v)} of ${num(target)}`)); fill.style.width = Math.min(100, v / target * 100) + '%'; fill.style.background = c.color; bar.append(fill); d.append(top, bar); return d;
  }
  // Phones: fetch the video, then a second tap opens the share sheet with "Save Video" (the browser only allows that straight after a tap).
  const SHARES = matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [new File(['x'], 'x.mp4', { type: 'video/mp4' })] });
  function saver(v) {
    const b = el('button', 'btn sm', 'Save to phone'); let file = null;
    b.onclick = async () => {
      if (file) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Could not open the save menu. Try again.'); } return; }
      b.disabled = true;
      try {
        const r = await fetch(`${API}/video/${v.id}.mp4`); if (!r.ok) throw new Error('video not found'); const total = +r.headers.get('Content-Length'), rd = r.body.getReader(), parts = []; let got = 0;
        for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; b.textContent = total ? `Getting it… ${Math.round(got / total * 100)}%` : 'Getting it…'; }
        if (total && got !== total) throw new Error('the connection dropped'); file = new File(parts, v.id + '.mp4', { type: 'video/mp4' }); b.textContent = 'Tap, then Save Video'; b.classList.add('ok');
      } catch (e) { b.textContent = 'Save to phone'; toast('Could not get the video: ' + e.message); }
      b.disabled = false;
    };
    return b;
  }
  function video(v) {
    const li = el('li'), info = el('div', 'tkInfo'), acts = el('div', 'tkActs'); info.append(el('b', '', v.title + (v.part ? ` · Part ${v.part}` : '')), el('small', 'mu', [v.length, v.note, v.url ? `${num(v.views)} views` : ''].filter(Boolean).join(' · '))); li.append(el('span', 'tkPill s-' + v.status, LABEL[v.status]), info, acts);
    const btn = (t, fn, cls = '') => { const b = el('button', 'btn sm ' + cls, t); b.onclick = fn; acts.append(b); };
    if (v.file) { btn('Watch', () => play(v), 'ok'); if (SHARES) acts.append(saver(v)); else { const a = el('a', 'btn sm', 'Download'); a.href = `${API}/video/${v.id}.mp4?download`; a.download = v.id + '.mp4'; acts.append(a); } } else if (v.status === 'ready' || v.status === 'posted') acts.append(el('small', 'mu', 'Video is on your laptop'));
    if (v.caption) btn('Copy caption', async () => { try { await navigator.clipboard.writeText(v.caption); toast('Caption copied'); } catch (e) { toast(v.caption); } });
    if (!data.readOnly) { if (v.status === 'ready') btn('I posted it', () => save({ video: { id: v.id, status: 'posted' } }, 'Marked as posted')); if (v.status === 'posted') btn('Not posted', () => save({ video: { id: v.id, status: 'ready' } }, 'Moved back to ready')); }
    return li;
  }
  function card(c) {
    const vids = data.videos.filter((v) => v.channel === c.id), n = (s) => vids.filter((v) => v.status === s).length, d = el('article', 'panel tkCard' + (open === c.id ? ' open' : '')); d.style.setProperty('--c', c.color);
    const h = el('button', 'tkHead'); h.setAttribute('aria-expanded', open === c.id); const t = el('span'); t.append(el('b', '', c.niche), el('small', '', c.handle ? '@' + c.handle : K.noName)); h.append(t, el('em', 'st-' + c.state, STATE[c.state])); h.onclick = () => { open = open === c.id ? null : c.id; draw(); };
    d.append(h, el('p', 'mu', c.about)); for (const g of K.goals) d.append(goal(c, g)); if (c.handle && (c.checkError || c.checked)) d.append(el('p', 'mu', c.checkError ? `Last check failed: ${c.checkError}.` : `${K.fans[0].toUpperCase() + K.fans.slice(1)} checked ${new Date(c.checked + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${num(c.posts)} ${K.posts} · ${num(c.likes)} ${K.likes}`));
    const counts = el('div', 'tkCounts'); for (const s of ['making', 'ready', 'posted']) { const q = el('span'); q.append(el('b', '', n(s)), ' ' + LABEL[s].toLowerCase()); counts.append(q); } d.append(counts);
    if (open === c.id) {
      const ul = el('ul', 'tkVideos'), order = { ready: 0, making: 1, idea: 2, posted: 3 }; vids.sort((a, b) => order[a.status] - order[b.status]).forEach((v) => ul.append(video(v))); d.append(el('h3', '', 'Videos'), vids.length ? ul : el('p', 'mu', 'No videos yet.'), el('p', 'mu', 'Narrator: ' + c.voice));
      if (data.readOnly) d.append(el('p', 'mu', `Edit ${K.one} names and numbers in M.A.R.C on your laptop.`)); else {
        const f = el('form', 'tkForm'), field = (k, label, type) => { const l = el('label', '', label), i = el('input'); i.name = k; i.type = type; i.value = c[k] || (type === 'number' ? 0 : ''); if (type === 'number') { i.min = 0; i.inputMode = 'numeric'; } else { i.autocapitalize = 'off'; i.placeholder = 'without the @'; i.pattern = K.pattern; i.title = K.hint; } l.append(i); f.append(l); };
        field('handle', K.handle, 'text'); for (const [k, label] of K.goals) field(k, label, 'number'); f.append(el('button', 'btn ok', 'Save')); f.onsubmit = (e) => { e.preventDefault(); const q = new FormData(f); save({ channel: { id: c.id, handle: q.get('handle').trim().replace(/^@/, ''), ...Object.fromEntries(K.goals.map(([k]) => [k, +q.get(k)])) } }, c.niche + ' saved'); }; d.append(el('h3', '', K.one[0].toUpperCase() + K.one.slice(1)), f);
      }
    }
    return d;
  }
  function play(v) { const b = $('tkPlayer'); b.querySelector('video').src = `${API}/video/${v.id}.mp4`; b.querySelector('h2').textContent = v.title + (v.part ? ` · Part ${v.part}` : ''); b.showModal(); b.querySelector('video').play().catch(() => {}); }
  function draw() {
    root.textContent = ''; const head = el('div', 'panel tkTop'), ready = data.videos.filter((v) => v.status === 'ready').length, total = data.channels.reduce((s, c) => s + Number(c.followers || 0), 0), t = el('div'); t.append(el('h1', '', K.title), el('p', 'mu', `${data.channels.length} ${K.one}s · ${num(total)} ${K.fans} · ${ready} video${ready === 1 ? '' : 's'} ready to post`)); head.append(t);
    const grid = el('div', 'tkGrid'); data.channels.forEach((c) => grid.append(card(c))); root.append(head, grid, el('p', 'mu', K.foot)); if (data.needsKey) root.append(el('p', 'mu', 'The daily subscriber check is set up and waiting for your free YouTube key. Until then, type the numbers in.'));
    const nav = $(K.nav); if (nav) nav.textContent = ready;
  }
  async function load() { try { data = await api(API); draw(); } catch (e) { root.textContent = ''; root.append(el('div', 'panel', `Your ${K.name} ${K.one}s show here when M.A.R.C is open on your laptop.`)); } }
  if (!$('tkPlayer')) { const box = el('dialog'); box.id = 'tkPlayer'; const vid = el('video'), x = el('button', 'btn', 'Close'); vid.controls = true; vid.playsInline = true; box.append(el('h2'), vid, x); document.body.append(box); x.onclick = () => box.close(); box.addEventListener('close', () => { vid.pause(); vid.removeAttribute('src'); vid.load(); }); }
  document.querySelector(`.nav[data-view="${K.id}"]`).addEventListener('click', load); load();
}
studioView({ id: 'tiktok', name: 'TikTok', title: 'TikTok studio', one: 'account', fans: 'followers', nav: 'tkReady', posts: 'posts', likes: 'likes', handle: 'Username', noName: 'Account name not chosen yet',
  pattern: '[A-Za-z0-9_.@]{2,25}', hint: 'Your username, not your display name: letters, numbers, dots and underscores only',
  goals: [['followers', 'Followers', 10000], ['views30', 'Views, last 30 days', 100000]],
  foot: 'TikTok Creator Rewards asks for 10,000 followers and 100,000 views in 30 days. Whether one person can be paid on several accounts is not confirmed.' });
studioView({ id: 'youtube', name: 'YouTube', title: 'YouTube studio', one: 'channel', fans: 'subscribers', nav: 'ytReady', posts: 'videos', likes: 'views in total', handle: 'Channel handle', noName: 'Channel name not chosen yet',
  pattern: '[A-Za-z0-9_.@·\\-]{3,31}', hint: 'Your channel handle, the part after the @',
  goals: [['followers', 'Subscribers', 1000], ['hours', 'Watch hours, last 12 months', 8000], ['views30', 'Shorts views, last 90 days', 20000000]],
  foot: 'To earn from ads, YouTube asks for 1,000 subscribers plus either the watch hours or the Shorts views, not both. These are the targets from 1 February 2027.' });
