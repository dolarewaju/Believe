"""Local helper for the TikTok studio (this laptop only): serves the studio page and saves finished videos.
  python studio/serve.py            then open http://127.0.0.1:8777/?ep=NAME   (add &export to make the MP4)"""
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WORK = ROOT.parent / "private" / "tiktok"
ORIGIN = "http://127.0.0.1:8777"


class H(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript"}

    def translate_path(self, path):
        p = path.split("?")[0].lstrip("/")
        if re.fullmatch(r"(episodes|voice|out)/[\w/-]+\.(js|wav|mp4)", p):
            return str(WORK / p)
        return str(ROOT / (p if re.fullmatch(r"[\w-]+\.(js|html)", p) else "index.html" if not p else "missing"))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        if self.headers.get("Origin") != ORIGIN:
            return self.send_error(403)
        data = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        m = re.fullmatch(r"/save/([\w-]+\.mp4)", self.path)
        if m:
            (WORK / "out" / m[1]).write_bytes(data)
        elif self.path == "/log":
            print(data.decode("utf-8", "replace"), flush=True)
        else:
            return self.send_error(404)
        self.send_response(204)
        self.end_headers()

    def log_message(self, *a):
        pass


ThreadingHTTPServer(("127.0.0.1", 8777), H).serve_forever()
