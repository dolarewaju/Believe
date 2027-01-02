"""Once a day: read the public subscriber count of Malone's own YouTube channels from Google's official YouTube Data API.
  python scripts/youtube_stats.py       check now
Needs a free key, YOUTUBE_API_KEY in private/keys.env. Without it nothing is asked and the page says what is missing.
Google rounds counts above 1,000 down to three figures (12,345 shows as 12,300)."""
import json
import re
import sys
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import jobs
import tiktok_stats

FILE = jobs.ROOT / "private" / "youtube" / "channels.json"
HANDLE = re.compile(r"[\w.\u00b7-]{3,30}")


def key():
    return jobs.keys().get("YOUTUBE_API_KEY", "")


def parse(d):
    """Counts in the shape tiktok_stats.check saves (heartCount holds all-time views), or None when there is no such channel."""
    if not d.get("items"):
        return None
    s = d["items"][0]["statistics"]
    if s.get("hiddenSubscriberCount"):
        raise ValueError("subscriber count is hidden")
    return {"followerCount": int(s["subscriberCount"]), "heartCount": int(s.get("viewCount", 0)), "videoCount": int(s.get("videoCount", 0))}


def fetch(handle):
    q = urllib.parse.urlencode({"part": "statistics", "forHandle": handle})
    req = urllib.request.Request("https://www.googleapis.com/youtube/v3/channels?" + q, headers={"X-Goog-Api-Key": key()})
    with urllib.request.urlopen(req, timeout=30) as r:
        return parse(json.load(r))


def check(force=False, get=fetch):
    if get is fetch and not key():
        return {"waiting": "no YOUTUBE_API_KEY in private/keys.env yet"}
    return tiktok_stats.check(force, get, FILE, HANDLE, "YouTube")


def start():
    def loop():
        time.sleep(40)
        while True:
            try:
                check()
            except Exception as e:
                print("youtube check:", type(e).__name__, flush=True)
            time.sleep(3600)
    threading.Thread(target=loop, daemon=True).start()


if __name__ == "__main__":
    print(check(force=True))
