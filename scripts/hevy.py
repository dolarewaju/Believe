"""Hevy workouts for the Gym sector (read-only).

Uses the Hevy public API with a personal API key (Hevy Pro) stored in private/keys.env as HEVY_API_KEY.
The key can read AND change the account, so this module only ever sends GET requests.
Workouts are summarised into private/gym/hevy.json; nothing is sent anywhere else.

  python scripts/hevy.py sync     # fetch and print a short summary
"""
import json
import sys
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from jobs import keys, load_json, save_json  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "private" / "gym" / "hevy.json"
API = "https://api.hevyapp.com/v1"
MIN_GAP = 300  # seconds between live syncs (Hevy: 1,000 requests / 5 min per IP; be polite)
MAX_PAGES = 40  # 10 workouts per page


def _get(path):
    key = keys().get("HEVY_API_KEY")
    if not key:
        raise RuntimeError("No HEVY_API_KEY in private/keys.env")
    req = urllib.request.Request(API + path, method="GET",
                                 headers={"api-key": key, "accept": "application/json", "User-Agent": "MARC-personal/0.1"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def _summary(w):
    start = datetime.fromisoformat(w["start_time"].replace("Z", "+00:00"))
    end = datetime.fromisoformat(w["end_time"].replace("Z", "+00:00")) if w.get("end_time") else start
    sets = [s for e in w.get("exercises", []) for s in e.get("sets", []) if s.get("type") != "warmup"]
    volume = sum((s.get("weight_kg") or 0) * (s.get("reps") or 0) for s in sets)
    return {"id": w["id"], "title": w.get("title") or "Workout",
            "start": start.astimezone().isoformat(timespec="minutes"),
            "minutes": max(0, round((end - start).total_seconds() / 60)),
            "exercises": [e.get("title") for e in w.get("exercises", [])][:12],
            "sets": len(sets), "volume_kg": round(volume)}


def sync(refresh=False):
    """Fetch workouts back to the start of last year (or the cached copy if fetched recently)."""
    cache = load_json(CACHE, {})
    if not keys().get("HEVY_API_KEY"):
        # No Hevy Pro key: the cache is written by Claude's scheduled Hevy sync (claude.ai connector).
        if cache.get("fetched"):
            return {**cache, "cached": True, "source": "connector"}
        return {"error": "Not synced yet: Claude's Hevy sync fills this in (or say \"sync my Hevy\" in Claude)", "workouts": []}
    if cache.get("fetched") and not refresh:
        return {**cache, "cached": True}
    if cache.get("fetched") and (datetime.now() - datetime.fromisoformat(cache["fetched"])).total_seconds() < MIN_GAP:
        return {**cache, "cached": True, "note": "Synced less than 5 minutes ago"}
    cutoff = date(date.today().year - 1, 1, 1).isoformat()
    out = []
    try:
        page, pages = 1, 1
        while page <= pages and page <= MAX_PAGES:
            data = _get(f"/workouts?page={page}&pageSize=10")
            pages = data.get("page_count", 1)
            batch = [_summary(w) for w in data.get("workouts", [])]
            out += batch
            if not batch or batch[-1]["start"][:10] < cutoff:
                break
            page += 1
    except urllib.error.HTTPError as e:
        msg = {401: "Hevy rejected the key: check HEVY_API_KEY in private/keys.env",
               403: "Hevy refused access: the key may need Hevy Pro",
               429: "Hevy rate limit: try again in a few minutes"}.get(e.code, f"Hevy error {e.code}")
        return {**cache, "error": msg, "cached": bool(cache)}
    except Exception as e:  # no key, network down
        return {**cache, "error": str(e) if isinstance(e, RuntimeError) else f"Could not reach Hevy ({type(e).__name__})", "cached": bool(cache)}
    out = [w for w in out if w["start"][:10] >= cutoff]
    out.sort(key=lambda w: w["start"], reverse=True)
    data = {"fetched": datetime.now().isoformat(timespec="seconds"), "workouts": out}
    save_json(CACHE, data)
    return {**data, "cached": False}


def stats(data, year):
    ws = data.get("workouts", [])
    today = date.today()
    monday = today - timedelta(days=today.weekday())
    y = [w for w in ws if w["start"][:4] == str(year)]
    return {"year_sessions": len(y),
            "week_sessions": sum(1 for w in ws if w["start"][:10] >= monday.isoformat()),
            "month_sessions": sum(1 for w in ws if w["start"][:7] == today.strftime("%Y-%m")),
            "year_volume_kg": sum(w["volume_kg"] for w in y),
            "year_minutes": sum(w["minutes"] for w in y)}


def import_raw(path):
    """Import workouts fetched by Claude through the Hevy connector (no API key needed).
    Accepts a JSON file holding a list of Hevy workouts, {"workouts": [...]}, or a list of such pages.
    Each workout uses Hevy's fields: id, title, start_time, end_time, exercises[].title, exercises[].sets[].{type,weight_kg,reps}."""
    raw = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    items = []
    def collect(x):
        if isinstance(x, list):
            for y in x:
                collect(y)
        elif isinstance(x, dict):
            if "start_time" in x and "id" in x:
                items.append(x)
            elif isinstance(x.get("workouts"), list):
                collect(x["workouts"])
    collect(raw)
    cutoff = date(date.today().year - 1, 1, 1).isoformat()
    seen, out = set(), []
    for w in items:
        try:
            s = _summary(w)
        except Exception:
            continue
        if s["id"] not in seen and s["start"][:10] >= cutoff:
            seen.add(s["id"]); out.append(s)
    out.sort(key=lambda w: w["start"], reverse=True)
    data = {"fetched": datetime.now().isoformat(timespec="seconds"), "workouts": out, "source": "connector"}
    save_json(CACHE, data)
    return {"imported": len(out), **stats(data, date.today().year)}


if __name__ == "__main__":
    cmd = (sys.argv[1:] or [""])[0]
    if cmd == "sync":
        d = sync(refresh=True)
        print(d.get("error") or f"{len(d.get('workouts', []))} workouts cached", json.dumps(stats(d, date.today().year)))
    elif cmd == "import" and len(sys.argv) > 2:
        print(json.dumps(import_raw(sys.argv[2])))
