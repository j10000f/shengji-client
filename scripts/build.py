#!/usr/bin/env python3
"""Build a static mirror for localhost or a GitHub Pages repository subpath."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]
ENTRY = "index-BNgIl2kF.js"


def replace_once(source, before, after):
    if source.count(before) != 1:
        raise RuntimeError(f"Expected exactly one patch location: {before}")
    return source.replace(before, after, 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-path", default="/", help="Use /repository-name/ for project Pages sites.")
    parser.add_argument("--output", default="public", help="Generated output: public or a directory under .build/.")
    args = parser.parse_args()
    base = "/" + args.base_path.strip("/") + "/" if args.base_path.strip("/") else "/"
    if not re.fullmatch(r"/(?:[A-Za-z0-9_.-]+/)*", base) or any(p in {".", ".."} for p in base.split("/")):
        parser.error("base path must contain only ordinary URL path segments")
    upstream, public = ROOT / "upstream", (ROOT / args.output).resolve()
    if public != ROOT / "public" and ROOT / ".build" not in public.parents:
        parser.error("output must be public or a directory under .build/")
    manifest = json.loads((ROOT / "mirror-manifest.json").read_text())
    for name, metadata in manifest["files"].items():
        content = (upstream / name.lstrip("/")).read_bytes()
        if hashlib.sha256(content).hexdigest() != metadata["sha256"]:
            raise RuntimeError(f"Upstream asset changed: {name}")
    if public.exists():
        shutil.rmtree(public)
    shutil.copytree(upstream, public)
    entry = public / "assets" / ENTRY
    source = entry.read_text()
    source = replace_once(source, 'j0=function(r){return"/"+r}',
                          'j0=function(r){return window.__SHENGJI_BASE_PATH__+r}')
    source = replace_once(source, 'ye.jsx(cS,{children:',
                          'ye.jsx(cS,{basename:window.__SHENGJI_BASE_PATH__,children:')
    source = replace_once(source, 'window.location.href="https://www.shengji.io"',
                          'window.location.replace(window.__SHENGJI_BASE_PATH__+"new")')
    # A mirror should not report visits into the original site's analytics.
    source = replace_once(source, 'const ls=()=>typeof window<"u"&&window.navigator?.webdriver===!0',
                          'const ls=()=>!0')
    source = replace_once(source, 'ye.jsx(NE,{beforeSend:e=>ls()?null:e}),', '')
    source = replace_once(source,
                          'Rx();Ux();const Bx=F0.createRoot(document.getElementById("shengji-canvas"));Bx.render(z.createElement(Fx));',
                          'if(document.getElementById("shengji-canvas")){Rx();Ux();const Bx=F0.createRoot(document.getElementById("shengji-canvas"));Bx.render(z.createElement(Fx))}')
    source = 'import{applyGameplayTerminology}from"./terminology.js";\n' + source
    source = replace_once(source, 'xx={en:Ex,zh:bx}',
                          'xx={en:applyGameplayTerminology(Ex),zh:bx}')
    source = replace_once(source, 'document.documentElement.lang=r==="zh"?"zh-CN":"en"',
                          '(document.documentElement.lang=r==="zh"?"zh-CN":"en",document.documentElement.dataset.gameplayTerminology=r==="en"?"bilingual":"chinese")')
    entry.write_text(source)
    room = public / "assets" / "Room-DND2P5kG.js"
    room_source = replace_once(
        room.read_text(),
        'new URL(`/${encodeURIComponent(e)}`,window.location.origin)',
        'new URL(window.__SHENGJI_BASE_PATH__+encodeURIComponent(e),window.location.origin)',
    )
    # Also annotate validator warnings at their display boundary, preserving
    # the rule engine and its return values. The formatter is idempotent.
    room_source = 'import{annotateGameplayTerms,renderGameplayLabel}from"./terminology.js";\n' + room_source
    room_source = ('import{observePublicHistory}from"./history-store.js";\n'
                   'import{createHistoryPanel}from"./history-ui.js";\n'
                   f'import{{G as MirrorDOM}}from"./{ENTRY}";\n'
                   'const MirrorHistoryPanel=createHistoryPanel(d,a,props=>a.jsx(su,props),MirrorDOM.createPortal);\n') + room_source
    room_source = replace_once(
        room_source,
        ';return{roomSnapshot:r,gameSnapshot:o,playerSnapshot:c,roundPublicSnapshot:l,roundPrivateSnapshot:u,isServerDisconnected:n}',
        ';d.useEffect(()=>{observePublicHistory({room:e,game:o,round:l,expectedHandSize:l?.playerOrder?.length?Xo(l.playerOrder.length):null,disconnected:n})},[e,o,l,n]);return{roomSnapshot:r,gameSnapshot:o,playerSnapshot:c,roundPublicSnapshot:l,roundPrivateSnapshot:u,isServerDisconnected:n}',
    )
    room_source = replace_once(room_source, 'a.jsx(Sc,{})', 'a.jsx(MirrorHistoryPanel,{room:r}),a.jsx(Sc,{})')
    for label in ("level", "trump", "points", "friends"):
        room_source = replace_once(room_source, f'children:h.{label}}}',
                                   f'children:renderGameplayLabel(h.{label},a)}}')
    room_source = replace_once(room_source, 'children:u.noTrump})',
                               'children:renderGameplayLabel(u.noTrump,a)})')
    room_source = replace_once(room_source, 'Od=({instruction:e,isWarning:',
                               'Od=({instruction:rawInstruction,isWarning:')
    room_source = replace_once(room_source, 'const o=L(),[i]=d.useState(()=>Math.random()<$d)',
                               'const o=L(),e=document.documentElement.lang==="en"?annotateGameplayTerms(rawInstruction):rawInstruction,[i]=d.useState(()=>Math.random()<$d)')
    room.write_text(room_source + '\nexport{su as MirrorCardFace};\n')
    for name in ("terminology.js", "terminology.css", "history-model.js", "history-store.js", "history-ui.js", "history.css",
                 "replay-model.js", "replay-codec.js", "replay-app.js", "replay.css"):
        shutil.copyfile(ROOT / "src" / name, public / "assets" / name)
    (public / "replay.html").write_text((ROOT / "src" / "replay.html").read_text().replace("__BASE_JSON__", json.dumps(base)))
    # Run before the entry module: restore room URLs redirected through 404.html.
    bootstrap = """<base href=__BASE_JSON__>
    <script>
      window.__SHENGJI_BASE_PATH__ = __BASE_JSON__;
      const mirrorParams = new URLSearchParams(location.search);
      const mirrorRoute = mirrorParams.get('__route');
      if (mirrorRoute !== null) {
        const target = new URL(window.__SHENGJI_BASE_PATH__ + mirrorRoute, location.origin);
        if (target.origin === location.origin && target.pathname.startsWith(window.__SHENGJI_BASE_PATH__)) {
          history.replaceState(null, '', target.pathname + target.search + target.hash);
        }
      }
    </script>""".replace("__BASE_JSON__", json.dumps(base))
    html = (upstream / "index.html").read_text()
    html = html.replace("<head>", "<head>\n    " + bootstrap, 1)
    html = html.replace('="/assets/', '="assets/')
    html = html.replace('</head>', '    <link rel="stylesheet" href="assets/terminology.css">\n  </head>')
    html = html.replace('</head>', '    <link rel="stylesheet" href="assets/history.css">\n  </head>')
    html = html.replace('<title>Join a Shengji (升级) game | Shengji.io</title>',
                        '<title>Shengji · local mirror</title>')
    (public / "index.html").write_text(html)
    fallback = """<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Opening Shengji…</title>
<script>
  const base = BASE;
  if (location.pathname.startsWith(base)) {
    const route = location.pathname.slice(base.length) + location.search + location.hash;
    location.replace(base + '?__route=' + encodeURIComponent(route));
  }
</script>
<p>Opening the table… <a href=BASE>Return to Shengji</a></p></html>
""".replace("BASE", json.dumps(base))
    (public / "404.html").write_text(fallback)
    (public / ".nojekyll").touch()
    print(f"Built {public} for base path {base}")


if __name__ == "__main__":
    main()
