#!/usr/bin/env python3
"""Serve the mirrored Shengji frontend on localhost, without build dependencies."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"


class MirrorHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".css": "text/css"}

    def do_GET(self):
        self.serve_request()

    def do_HEAD(self):
        self.serve_request(head_only=True)

    def serve_request(self, head_only=False):
        path = urlsplit(self.path).path
        base = self.server.base_path
        if base != "/" and path == base.rstrip("/"):
            self.send_response(302)
            self.send_header("Location", base)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if not path.startswith(base):
            self.send_error(404)
            return
        self.path = "/" + self.path[len(base):]
        path = urlsplit(self.path).path
        if path == "/" and not urlsplit(self.path).query:
            self.send_response(302)
            self.send_header("Location", base + "new")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if path == "/__mirror__/health":
            body = json.dumps({"status": "ok", "mode": "frontend-mirror", "backend": "remote"}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if not head_only:
                self.wfile.write(body)
            return
        # React Router owns /new, /bots, and room-code routes. Missing assets
        # must be actual 404s rather than HTML masquerading as JavaScript.
        target = Path(self.translate_path(self.path))
        if not target.exists() and len(path.strip("/").split("/")) == 1 and "." not in path:
            if self.server.pages_mode:
                body = (self.server.public_root / "404.html").read_bytes()
                self.send_response(404)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if not head_only:
                    self.wfile.write(body)
                return
            self.path = "/index.html"
        if head_only:
            super().do_HEAD()
        else:
            super().do_GET()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--base-path", default="/", help="Match the path passed to scripts/build.py.")
    parser.add_argument("--pages", action="store_true", help="Emulate GitHub Pages 404 routing.")
    parser.add_argument("--directory", default=str(PUBLIC), help="Static build directory to serve.")
    args = parser.parse_args()
    public_root = Path(args.directory).resolve()
    if not (public_root / "index.html").is_file():
        parser.error("Missing index.html. Run python3 scripts/build.py first.")
    handler = partial(MirrorHandler, directory=str(public_root))
    with ThreadingHTTPServer((args.host, args.port), handler) as server:
        server.public_root = public_root
        server.base_path = "/" + args.base_path.strip("/") + "/" if args.base_path.strip("/") else "/"
        server.pages_mode = args.pages
        print(f"Shengji mirror: http://{args.host}:{args.port}{server.base_path}new", flush=True)
        print("Frontend served locally; gameplay uses Shengji.io's remote backend.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.", flush=True)


if __name__ == "__main__":
    main()
