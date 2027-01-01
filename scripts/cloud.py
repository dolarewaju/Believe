"""Private online copy of Malonians (claude.ai), so it opens when this laptop is off.

  python scripts/cloud.py build            # make private/cloud/site/ (page files, no personal data)
  python scripts/cloud.py export           # first fill: write every document to private/cloud/out/
  python scripts/cloud.py merge FILE       # two-way goal sync. FILE = the page's `sectors` collection as saved by db_list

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
CLOUD = ROOT / "private" / "cloud"
OUT, SITE = CLOUD / "out", CLOUD / "site"
FIELDS = ("name", "scene", "color", "status", "mission", "goals", "plans", "notes", "wake", "updated")

CSS = """
/* ---------- private online copy ---------- */
.cloud .nav:not([data-view="eco"]):not([data-view="dash"]),.cloud .navsep,.cloud .voice,.cloud .bottom,.cloud .top,.cloud #onlineBanner{display:none!important}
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
    for f in ("island3d.js", "cloud-adapter.js"):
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


def merge(path):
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
    t212 = _write("marc/t212", t) if t.get("latest") else None  # needs the current version added as ifVersion
    return {"pulled": pulled, "push": files, "t212": t212}


if __name__ == "__main__":
    cmd = (sys.argv[1:] or [""])[0]
    if cmd == "build":
        print(json.dumps(build()))
    elif cmd == "export":
        print(json.dumps(export(), indent=1))
    elif cmd == "merge" and len(sys.argv) > 2:
        print(json.dumps(merge(sys.argv[2]), indent=1))
    else:
        print(__doc__)
