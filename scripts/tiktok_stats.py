"""Once a day: read the public follower count of Malone's own TikTok accounts (no sign-in, one page per account).
  python scripts/tiktok_stats.py        check now
The server runs this by itself while the laptop is on. If TikTok refuses, the old number stays and the page says so."""
import datetime as dt
import re
import sys
import threading
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import jobs

FILE = jobs.ROOT / "private" / "tiktok" / "channels.json"
HANDLE = re.compile(r"[A-Za-z0-9_.]{2,24}")


def parse(page):
    """Counts from a public profile page, or None when it is not a live profile."""
    got = {k: re.search(rf'"{k}":(\d+)', page) for k in ("followerCount", "heartCount", "videoCount")}
    if not got["followerCount"] or not re.search(r'"uniqueId":"', page):
        return None
    return {k: int(m[1]) for k, m in got.items() if m}


def fetch(handle):
    req = urllib.request.Request(f"https://www.tiktok.com/@{handle}", headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return parse(r.read(5_000_000).decode("utf-8", "replace"))


def check(force=False, get=fetch, file=None, valid=HANDLE, site="TikTok"):
    """Check each account at most once a day. Returns what happened per account. Also used by youtube_stats.py."""
    file = file or FILE
    today, out = dt.date.today().isoformat(), {}
    for c in jobs.load_json(file, {"channels": []})["channels"]:
        h = c.get("handle") or ""
        if not h or (c.get("tried") == today and not force):
            continue
        try:
            s = get(h) if valid.fullmatch(h) else None
            new = {"tried": today, "checkError": ""} if s else {"tried": today, "checkError": "No account found with that username"}
        except Exception as e:
            s, new = None, {"tried": today, "checkError": f"{site} did not answer ({type(e).__name__})"}
        if s:
            new.update(followers=s["followerCount"], likes=s.get("heartCount", 0), posts=s.get("videoCount", 0), checked=today)
        d = jobs.load_json(file, {"channels": []})  # read again: the page may have saved something meanwhile
        row = next((x for x in d["channels"] if x["id"] == c["id"]), None)
        if row and row.get("handle") == h:
            row.update(new)
            if s:
                row["history"] = ([x for x in row.get("history", []) if x[0] != today] + [[today, s["followerCount"]]])[-400:]
            jobs.save_json(file, d)
        out[c["id"]] = new
        time.sleep(3 if get is fetch else 0)
    return out


def start():
    def loop():
        time.sleep(20)
        while True:
            try:
                check()
            except Exception as e:
                print("tiktok check:", e, flush=True)
            time.sleep(3600)
    threading.Thread(target=loop, daemon=True).start()


if __name__ == "__main__":
    print(check(force=True))
