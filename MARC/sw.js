// M.A.R.C service worker: makes the page installable as an app.
// It never caches personal data: every request goes to the network (your laptop).
// If the laptop can't be reached, page loads get a friendly offline screen instead.
const OFFLINE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>M.A.R.C offline</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#030b17;color:#e2f1ff;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px}
i{display:block;width:64px;height:64px;margin:0 auto 18px;border-radius:50%;border:5px solid #22d3ee;box-shadow:0 0 24px #22d3ee}b{display:block;font-size:20px;letter-spacing:.2em;margin-bottom:6px}
p{color:#7f9bb8;max-width:320px;margin:6px auto}button{margin-top:16px;background:#0e7490;color:#fff;border:0;border-radius:10px;padding:10px 18px;font:inherit}</style>
<div><i></i><b>M.A.R.C</b><p>Can't reach your laptop right now.</p><p>Check the laptop is on, M.A.R.C is running, and Tailscale is connected on both devices.</p><button onclick="location.reload()">Try again</button></div>`;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;          // API calls etc. go straight through
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, {headers: {'Content-Type': 'text/html; charset=utf-8'}})));
});
