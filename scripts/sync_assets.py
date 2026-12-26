#!/usr/bin/env python3
"""Restore the public frontend that matches the supplied investigation bundles."""

import hashlib
import json
from pathlib import Path
import re
import sys
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
UPSTREAM = ROOT / "upstream"
ORIGIN = "https://game.shengji.io"
ENTRY = "index-BNgIl2kF.js"
ROOM = "Room-DND2P5kG.js"
# Only frontend code, styles and images; never crawl arbitrary URLs or game APIs.
EXTENSIONS = {".js", ".css", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".ico", ".woff", ".woff2", ".ttf"}


def fetch(path):
    url = ORIGIN + path
    with urlopen(Request(url, headers={"User-Agent": "Shengji-local-mirror/1.0"}), timeout=30) as response:
        if urlsplit(response.url).netloc != urlsplit(ORIGIN).netloc:
            raise RuntimeError(f"Unexpected redirect for {path}")
        content = response.read()
        if path != "/new" and "text/html" in response.headers.get("Content-Type", ""):
            raise RuntimeError(f"Asset returned HTML: {path}")
        return content


def dependencies(text, base):
    # Vite imports/preload tables, HTML attributes, and CSS url() references.
    tokens = re.findall(r'''["']([^"'\s<>]+)["']|url\(\s*([^\s)]+)\s*\)''', text)
    for quoted, css in tokens:
        token = (quoted or css).strip("\"'")
        if token.startswith(("data:", "http:", "https:", "//", "#")):
            continue
        # The shared bundle embeds a webpack map of PNG filenames whose image
        # bytes are data URIs, rather than actual network dependencies.
        if base.endswith(".js") and Path(token).suffix not in {".js", ".css"} and not token.startswith("/assets/"):
            continue
        url = urlsplit(urljoin(ORIGIN + base, token))
        if url.netloc == urlsplit(ORIGIN).netloc and Path(url.path).suffix.lower() in EXTENSIONS:
            if base.endswith(".js") and token.startswith("assets/"):
                yield "/" + token
            elif url.path.startswith("/assets/"):
                yield url.path


def main():
    html = fetch("/new").decode("utf-8")
    if f"/assets/{ENTRY}" not in html:
        raise RuntimeError("The live release changed; refusing to mix it with the archived bundles.")
    UPSTREAM.mkdir(exist_ok=True)
    files = {}
    pending = set(dependencies(html, "/new")) | {f"/assets/{ROOM}"}
    while pending:
        path = sorted(pending)[0]
        pending.remove(path)
        if path in files:
            continue
        name = Path(path).name
        archived = ROOT / "reference" / "code" / name
        supplied = name in {ENTRY, ROOM} and archived.is_file()
        content = archived.read_bytes() if supplied else fetch(path)
        destination = UPSTREAM / path.lstrip("/")
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(content)
        files[path] = {
            "source": str(archived.relative_to(ROOT)) if supplied else ORIGIN + path,
            "bytes": len(content),
            "sha256": hashlib.sha256(content).hexdigest(),
        }
        print(f"{'Copied' if supplied else 'Fetched'} {path} ({len(content):,} bytes)")
        if destination.suffix in {".js", ".css"}:
            pending.update(set(dependencies(content.decode("utf-8"), path)) - files.keys())
    (UPSTREAM / "index.html").write_text(html, encoding="utf-8")
    files["/index.html"] = {
        "source": ORIGIN + "/new",
        "bytes": len(html.encode()),
        "sha256": hashlib.sha256(html.encode()).hexdigest(),
    }
    (ROOT / "mirror-manifest.json").write_text(
        json.dumps({"origin": ORIGIN, "files": files}, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Ready: {len(files)} files. Run python3 scripts/build.py, then python3 server.py")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Asset sync failed: {error}", file=sys.stderr)
        sys.exit(1)
