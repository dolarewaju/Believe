"""Private online copy of Malonians (claude.ai), so it opens when this laptop is off.

  python scripts/cloud.py build            # make private/cloud/site/ (page files, no personal data)
  python scripts/cloud.py export           # first fill: write every document to private/cloud/out/
  python scripts/cloud.py merge SECTORS MARC  # two-way sync. The page's `sectors` and `marc` collections as saved by db_list

merge: for each sector the newest edit wins. Newer online -> private/ecosystem.json. Newer here -> private/cloud/out/.
Claude uploads what is in out/ (scheduled task marc-hevy-sync). Only goals, Hevy summaries and the Trading 212
snapshot go online: never CVs, applications or keys.
"""
import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from jobs import load_json, save_json  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
ECO = ROOT / "private" / "ecosystem.json"
T212 = ROOT / "private" / "invest" / "t212-account.json"
HEVY = ROOT / "private" / "gym" / "hevy.json"
TODOS = ROOT / "private" / "todos.json"
STUDIOS = {k: ROOT / "private" / k / "channels.json" for k in ("tiktok", "youtube")}
CLOUD = ROOT / "private" / "cloud"
OUT, SITE = CLOUD / "out", CLOUD / "site"
FIELDS = ("name", "scene", "color", "status", "mission", "goals", "plans", "notes", "wake", "updated")

CSS = """
/* ---------- private online copy ---------- */
.cloud .nav:not([data-view="eco"]):not([data-view="dash"]):not([data-view="tiktok"]):not([data-view="youtube"]),.cloud .navsep,.cloud .voice,.cloud .bottom,.cloud .top,.cloud #onlineBanner{display:none!important}
.cloud #dash .row:has(#watchRow),.cloud #dash .row:has(#skillsRow),.cloud #dash [data-goto="invest"],.cloud #dash .panel:has(#skillsMini),.cloud #dash .panel:has(.llms){display:none}
.cloud .shell{grid-template-rows:minmax(0,1fr)}
#cloudNote{margin-bottom:12px;padding:10px 14px;border:1px solid var(--amber);border-radius:8px;font-size:13.5px;background:var(--panel-solid)}
#cloudNote[hidden]{display:none}
@media (max-width:700px){.cloud .side>nav .nav{flex:1}.cloud .shell{grid-template-rows:auto}}
"""


def build():
    s = (ROOT / "MARC" / "index.html").read_text(encoding="utf-8")

    def rep(a, b):
        nonlocal s
        assert s.count(a) == 1, (s.count(a), a[:70])
        s = s.replace(a, b)

    rep('<link rel="manifest" href="manifest.webmanifest">\n', "")
    rep('<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">\n', "")
    rep("<title>M.A.R.C</title>", '<title>M.A.R.C</title>\n<meta name="claude:search" content="M.A.R.C, the Malonians sky city: a 3D map of floating islands, one per area of the year, each with an agent, goals, plans and notes to edit, plus a command centre summary.">')
    rep("if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});", "")
    i = s.index("</style>")
    s = s[:i] + CSS + s[i:]
    rep("<main>\n", '<main>\n<div id="cloudNote" role="status" hidden></div>\n')
    i = s.index("<script>")
    s = s[:i] + '<script src="cloud-adapter.js"></script>\n' + s[i:]
    SITE.mkdir(parents=True, exist_ok=True)
    (SITE / "index.html").write_text(s, encoding="utf-8")
    for f in ("island3d.js", "cloud-adapter.js", "daily.js", "verses.js", "tiktok.js"):
        shutil.copyfile(ROOT / "MARC" / f, SITE / f)
    return {"site": str(SITE), "files": sorted(p.name for p in SITE.iterdir())}


def _doc(s):
    return {**{k: s[k] for k in FIELDS if k in s}, "updated": s.get("updated", "")}


def _write(path, doc, version=None):
    f = OUT / (path.replace("/", "__") + ".json")
    save_json(f, doc)
    return {"path": path, "file_path": str(f), "op": "set", **({"ifVersion": version} if version else {})}


def _clean():
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)


def export():
    _clean()
    eco = load_json(ECO, {})
    files = [_write("marc/meta", {"year": eco["year"], "order": [s["id"] for s in eco["sectors"]]})]
    files += [_write("sectors/" + s["id"], _doc(s)) for s in eco["sectors"]]
    hv = load_json(HEVY, {})
    if hv.get("fetched"):
        files.append(_write("marc/hevy", {"fetched": hv["fetched"], "workouts": hv["workouts"]}))
    t = load_json(T212, {})
    if t.get("latest"):
        files.append(_write("marc/t212", t))
    for k, f in STUDIOS.items():
        if load_json(f, {}).get("channels"):
            files.append(_write("marc/" + k, load_json(f, {})))  # laptop is the source; the online page only shows it
    if load_json(TODOS, {}).get("items"):
        files.append(_write("marc/todos", load_json(TODOS, {})))
    return {"files": files}


def _records(text):
    """Documents from a db_list file: a JSON list, {"docs": [...]}, or one JSON object per line."""
    try:
        d = json.loads(text)
        rows = d if isinstance(d, list) else d.get("docs") or d.get("documents") or [d]
    except ValueError:
        rows = []
        for line in text.splitlines():
            if re.match(r"\s*\{", line):
                try:
                    rows.append(json.loads(line))
                except ValueError:
                    pass
    return [r for r in rows if isinstance(r, dict) and r.get("id") and isinstance(r.get("data"), dict)]


def merge(path, marc):
    rows = _records(Path(path).read_text(encoding="utf-8-sig"))
    if not rows:
        return {"error": "No sectors found in that file, so nothing was changed"}
    _clean()
    eco = load_json(ECO, {})
    mine = {s["id"]: s for s in eco["sectors"]}
    files, pulled = [], []
    for r in rows:
        s, d = mine.pop(r["id"], None), r["data"]
        if s is None:
            continue
        if d.get("updated", "") > s.get("updated", ""):
            s.update({k: d[k] for k in FIELDS if k in d})
            pulled.append(r["id"])
        elif s.get("updated", "") > d.get("updated", ""):
            files.append(_write("sectors/" + s["id"], _doc(s), r.get("version")))
    files += [_write("sectors/" + i, _doc(s)) for i, s in mine.items()]  # new here
    if pulled:
        shutil.copyfile(ECO, CLOUD / "ecosystem.before-sync.json")
        save_json(ECO, eco)
    t = load_json(T212, {})
    online = {r["id"]: r for r in _records(Path(marc).read_text(encoding="utf-8-sig"))}
    ver = lambda i: online.get(i, {}).get("version")
    if t.get("latest") and t != online.get("t212", {}).get("data"):
        files.append(_write("marc/t212", t, ver("t212")))
    hv = load_json(HEVY, {})
    if hv.get("fetched", "") > online.get("hevy", {}).get("data", {}).get("fetched", ""):
        files.append(_write("marc/hevy", {"fetched": hv["fetched"], "workouts": hv["workouts"]}, ver("hevy")))
    for k, f in STUDIOS.items():
        d = load_json(f, {})
        if d.get("channels") and d != online.get(k, {}).get("data"):
            files.append(_write("marc/" + k, d, ver(k)))
    meta = {"year": eco["year"], "order": [s["id"] for s in eco["sectors"]]}
    if meta != online.get("meta", {}).get("data"):
        files.append(_write("marc/meta", meta, ver("meta")))
    # checklist: item by item, newest edit wins
    here, there = load_json(TODOS, {"items": []})["items"], online.get("todos", {}).get("data", {}).get("items", [])
    best = {}
    for i in here + there:
        if i["id"] not in best or i["updated"] > best[i["id"]]["updated"]:
            best[i["id"]] = i
    items = sorted(best.values(), key=lambda i: i["created"])
    if items != here:
        if TODOS.exists():
            shutil.copyfile(TODOS, CLOUD / "todos.before-sync.json")
        save_json(TODOS, {"items": items})
        pulled.append("checklist")
    if items != there:
        files.append(_write("marc/todos", {"items": items}, ver("todos")))
    return {"pulled": pulled, "push": files}


if __name__ == "__main__":
    cmd = (sys.argv[1:] or [""])[0]
    if cmd == "build":
        print(json.dumps(build()))
    elif cmd == "export":
        print(json.dumps(export(), indent=1))
    elif cmd == "merge" and len(sys.argv) > 3:
        print(json.dumps(merge(sys.argv[2], sys.argv[3]), indent=1))
    else:
        print(__doc__)
