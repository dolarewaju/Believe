# Believe: Agent Command Centre

Personal dashboard for running and monitoring AI-assisted workflows. Opens in a web browser.

## Modules
1. Job application system: CV intake, role targeting, master CV, application pipeline, tracker.
2. Investment researcher (Trading 212): research brief cards with YES/NO; watchlist.

## Rules
- Never invent experience or qualifications in CVs; only reframe what is true.
- Never submit job applications, enter passwords or solve CAPTCHAs. The owner does the final click.
- Investment module presents research and facts with dated sources. No personal financial advice, never place trades.
- Every new skill is reviewed (what it does, access needed, risks) before install, then recorded in `data/skills.json`.
- Personal data (CVs, applications, holdings) lives in `private/` and is git-ignored. Never commit it.

## Day to day
- Start/serve: desktop icon or `scripts/launch.pyw` → `scripts/server.py` (127.0.0.1:8765 only).
- Gym: `scripts/hevy.py` (Hevy API, personal key HEVY_API_KEY in private/keys.env; GET requests only, never write to Hevy). Cache in private/gym/hevy.json; fills the Gym sessions goal.
- Malonians 3D: `MARC/island3d.js` (Three.js 0.160.0 from jsDelivr via import map). index.html computes state and calls `Island3D.sync()`; the 2D SVG island stays as the fallback.
- Phone: installable web app (`MARC/manifest.webmanifest`, `MARC/sw.js`). Reached via `tailscale serve --bg 8765` (tailnet-only HTTPS proxy to 127.0.0.1). Never use Tailscale Funnel or bind the server to other interfaces.
- Online copy (works with the laptop off): private claude.ai artifact, built by `scripts/cloud.py build` from `MARC/index.html` + `MARC/cloud-adapter.js`; republish after changing either or `island3d.js`. `cloud.py merge` syncs goals and the checklist both ways (newest edit per sector or item wins); the scheduled task `marc-hevy-sync` runs it 4x daily (owner approved 2 Jan 2027). Owner approved (1 Jan 2027) storing goals, checklist, Hevy summaries and the Trading 212 snapshot there; never CVs, applications or keys.
- Greeting checklist + prayer popup: `MARC/daily.js`, `MARC/verses.js` (WEBBE, public domain: never write verse text from memory). Own items in `private/todos.json` via `/api/todos`; online in `marc/todos`.
- TikTok studio: `studio/` (preview config "studio", 127.0.0.1:8777; `?ep=NAME` previews, `&export` makes the MP4 in Chrome, `&voice` uses `private/tiktok/voice/NAME/0.wav…`). Episodes, plan and videos in `private/tiktok/`. Original stories and art only; the owner posts. Accounts and video statuses: `private/tiktok/channels.json`, shown by `MARC/tiktok.js` (`/api/tiktok`). YouTube works the same from `private/youtube/` (`/api/youtube`; one `studioView()` draws both). `scripts/youtube_stats.py` reads subscriber counts once a day through the official API (owner approved 2 Jan 2027; own channels only, YOUTUBE_API_KEY in private/keys.env). `scripts/tiktok_stats.py` reads the owner's public follower counts once a day (owner approved 1 Jan 2027; own accounts only, no sign-in).
- Jobs: `scripts/jobs.py` (import/score/tailor), skill `import-job-alerts`, scheduled weekdays 8am.
- Investments: `scripts/invest.py` (cards, Trading 212 read-only check, `invest.py account` = read-only account snapshot, shown on the Island), skill `research-investments`, scheduled Mondays 9am.
- User guide: `MARC/guide.html`. Keep it in sync when behaviour changes.

## Layout
- `MARC/`: the dashboard page (published via GitHub Pages; public, so never put personal data in it)
- `.claude/skills/`: installed skills
- `.claude/commands/`: slash commands (`/generate-prp`, `/execute-prp`)
- `PRPs/`: build plans; `docs/`: reference material and licences
- `data/skills.json`: installed-skills registry shown in the dashboard
