# Shengji frontend mirror

A static copy of the Shengji.io game frontend matching the bundles in `reference/`.
It uses the original game interface and the existing remote Convex backend. No
Node.js, npm install, application server, or build service is required to play.
Python 3.10+ is sufficient for the local server and static build.

## Run locally

```sh
python3 scripts/build.py
python3 server.py
```

Open **http://localhost:8000/new** or **http://localhost:8000/bots**.
The server binds to `127.0.0.1` by default. Use `--port 8080` to change its port.
The included frontend assets are already downloaded; the build needs no network.
Internet access is required for gameplay and the original Google Fonts stylesheet.

## GitHub Pages

The deployed files are ordinary HTML, JavaScript, CSS, and images in `public/`.
Python is used only during the build and local development.

1. Push this project to a GitHub repository with a `main` branch.
2. In **Settings → Pages → Build and deployment**, choose **GitHub Actions**.
3. Run the included **Deploy static frontend to GitHub Pages** workflow, or push
   another commit to `main`.

The workflow file must be committed at `.github/workflows/jekyll-gh-pages.yml`.
It builds the game with Python and publishes `public/`; Jekyll is not required.
When uploading through GitHub's web interface, include this hidden `.github/`
directory explicitly, and replace any default Jekyll workflow with this file.

The workflow uses Pages metadata to select the base path for either a project
site (`/Shengji/`), an account site (`/`), or a custom domain. It deploys only
`public/`, excluding the investigation archive and development scripts. The
setup follows [GitHub's custom Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

To check repository subpaths and the Pages 404 redirect locally:

```sh
python3 scripts/build.py --base-path /Shengji/
python3 server.py --base-path /Shengji/ --pages --port 8001
```

Open **http://localhost:8001/Shengji/new**. Direct room links and refresh use a
`404.html` redirect that restores the route, query string, and fragment before
the game starts. The initial response for a deep link is a 404, as on Pages.
Invitation links retain the repository prefix. Rebuild without `--base-path`
before returning to the normal local server.

To keep the normal build while testing Pages separately:

```sh
python3 scripts/build.py --base-path /Shengji/ --output .build/pages
python3 server.py --directory .build/pages --base-path /Shengji/ --pages --port 8001
```

## Project layout

| Path | Purpose |
| --- | --- |
| `reference/` | Original investigation archive, left unchanged |
| `upstream/` | Original frontend files, including the two archived bundles |
| `mirror-manifest.json` | Source URLs, byte sizes, and SHA-256 checksums |
| `scripts/sync_assets.py` | Retrieve missing public assets for the pinned release |
| `scripts/build.py` | Verify originals and build the static frontend |
| `src/terminology.js` | Bilingual gameplay labels and inline instruction terminology |
| `src/terminology.css` | Responsive spacing and compact bilingual labels |
| `src/history-model.js` | Public snapshot recording, hand reconstruction, and text export |
| `src/history-store.js` | Local history and interface preferences |
| `src/history-ui.js`, `src/history.css` | Live history and full-screen round summaries |
| `src/replay-model.js`, `src/replay-codec.js` | Replay positions and compressed URL encoding |
| `src/replay.html`, `src/replay-app.js`, `src/replay.css` | Static replayer with all hands revealed |
| `public/` | Generated site, ready for a static host |
| `server.py` | Local static server with SPA and Pages emulation |
| `scripts/smoke_test.py` | Optional browser checks |
| `.github/workflows/jekyll-gh-pages.yml` | GitHub Pages build and deployment |

The build applies small, checked patches to the pinned minified frontend: the
router basename, Vite preload paths, root-page navigation, invitation URLs, and
site-specific analytics. It disables the original site's PostHog and Vercel
analytics. The downloaded originals remain unchanged in `upstream/`.

## Bilingual gameplay terms

The English interface pairs key gameplay labels with Simplified Chinese:
**Partner · 队友**, **Opponent · 对手**, **Play Cards · 出牌**, and **Bury kitty · 扣底**.
Compact scoreboard and no-trump controls stack the two languages. General
instructions remain English, with terminology annotated in parentheses, for
example: “Follow (跟牌) with a trump (主牌) pair (对子).”

This covers roles, teams, suits, trumps, pairs, triples, tractors, declarations,
kitty actions, gameplay statuses, and round results. Readiness messages, seating,
connection notices, setup controls, and other general interface text stay in
English. Player names and backend/card IDs
are not translated. The existing Chinese-only language option remains available.
Edit `src/terminology.js` or `src/terminology.css` and rebuild to make changes.

## History, summaries, and replay

Use **History · 牌局记录** during play to toggle a public record. On phones this
is the **≡** button near the upper right. Recording continues while the panel
is closed. Choose **Card pictures**, **Readable** (`10♥`), or **Bridge** (`HT`)
notation; the preference is remembered.

After the final trick ends a round, its summary opens full screen by default.
You can disable this with **Open summary at round (局) end** and reopen it with
the Summary button. Completed rounds include reconstructed starting playable
hands, the trick record, public declarations, scores, and the revealed kitty.
**Copy entire game** copies all recorded rounds, including their hands, in the
selected text notation; card pictures use readable text when copied. A selected
text box is provided if clipboard access is unavailable.

In a completed round's **Tricks** tab, **tap or click any play** to see everyone's
hands immediately before that move. The player about to act is highlighted.
Tap the same play again, tap outside, press Escape, or use the close button to
dismiss the hands. Hovering does not open a preview. Buttons also work with
Enter or Space.

Each completed-round summary offers **Open replay** and **Copy replay link**.
The static `replay.html` app uses the original game's card faces and table
palette, revealing every recorded hand. Press **Space** or **Next** to advance
one play, use **Autoplay** with adjustable speed, or scrub the move slider.
Previous, Start, and round selection are also available. The address updates
with the round and move so bookmarking it restores that position.

Replay links contain the entire recording as versioned gzip/base64url data:
`replay.html#data=v1.…&round=0&step=0`. A `?data=v1.…` URL argument is also
accepted and converted to a fragment. Links work under a GitHub Pages repository
prefix and replay without the remote game backend or the original browser's
storage. They include player names and reconstructed hands; very long recordings
can produce long URLs subject to browser or sharing-service limits.

History is recorded from observed public snapshots and saved per room in this
browser. Keep the table open through the round for a complete record. Joining
late, disconnecting across several tricks, or restoring an older partial record
can leave gaps; these are marked, and missing cards or moves are never guessed.
Live history does not reconstruct hidden hands. Completed hands describe the
cards held **after kitty discard**, rather than the original pre-kitty deal.

### Declarer, dealer, and advancement

The **trump declarer (亮主者)** and **dealer (庄家)** are separate roles. When no
dealer has been assigned, the final declarer becomes dealer. When the previous
round already assigned a dealer, another player can declare the trump suit
without taking over that role. Advancement follows the round's winning team;
declaring alone does not award levels. See the [original game's rules](https://www.shengji.io/rules).

Summaries and replays show these roles separately, plus the recorded next dealer
and each player's starting/final level. The recorder waits for matching round
results before saving final levels, then preserves them against later level
edits or new rounds. Declaration changes refresh even if the public counter
stays the same. Older recordings may lack these fields and show unknown values.

Actual declaration acceptance, scoring, level awards, and next-dealer rotation
run on the remote backend. The local client displays those decisions. Offline
regressions exercise the original client's declaration eligibility, acting-player
submission, and team selection; they do not verify the missing server code.

## Verify

Browser checks require the optional development dependency and Chrome/Chromium:

```sh
python3 -m pip install -r requirements-dev.txt
python3 -m playwright install chromium
python3 scripts/smoke_test.py
python3 scripts/smoke_test.py --url http://localhost:8001/Shengji/
```

To additionally create one bot practice table on the existing remote backend:

```sh
python3 scripts/smoke_test.py --start-bot-game
```

These checks cover rendering, direct links, refresh, query/fragment preservation,
bot setup, and missing assets. The optional game check verifies a table starts,
delivers a full hand, and reconnects. Screenshots are written to ignored `artifacts/`.

The original follow-suit regression harness is also available if Node is installed:

```sh
node reference/analysis/run-validator-tests.cjs
node scripts/test_terminology.cjs
node scripts/test_history.cjs
node scripts/test_replay.cjs
node scripts/test_game_roles.cjs
```

For deterministic browser checks of all three notations, round-end summaries,
tap-selected hands, clipboard fallback, URL replay, Space, autoplay, and mobile
layout (without creating a game):

```sh
python3 scripts/test_history_browser.py
python3 scripts/test_history_browser.py --url http://localhost:8001/Shengji/
```

## Refreshing the pinned assets

```sh
python3 scripts/sync_assets.py
python3 scripts/build.py
```

The sync script uses the supplied entry and room bundles, downloads their missing
public dependencies, and records provenance. It refuses a newer live entry bundle
to avoid mixing incompatible releases. A future release requires updating the
pinned filenames and checking the build patches.

## Current scope

This is a frontend mirror, not a self-hosted game engine. Bots, move validation,
room state, and scoring still run on Shengji.io's Convex deployment. Hidden bot
hands and server source are not included. Browser storage is separate for each
origin, so localhost and GitHub Pages do not inherit an official-site session.

The release is pinned to the archived frontend. Continued compatibility with the
remote backend depends on that deployment retaining its current client API.
GitHub Pages is prepared here but has not been published or tested on a live
`github.io` origin.

Verified on December 26, 2026: Chrome rendered the localhost frontend and created
a remote bot table; under `/Shengji/` with Pages-style 404 routing, it preserved
direct links, query strings, fragments, and refresh, received a full hand, and
reconnected to the table. No JavaScript errors or missing local assets occurred.
The archived validator harness also passed all 16 cases, and the original
`reference/` checksums remain unchanged. A complete round was not played.

The bilingual interface was checked at desktop and phone sizes, including live
card delivery, compact no-trump controls, scoreboard labels, and the original
Chinese-only language option. The terminology tests cover all 70 combinations
of hint structure and effective suit, warning messages, and player-name handling.

History and replay checks passed with deterministic public fixtures at desktop
and phone sizes, both at the root and under the Pages prefix. They cover default
full-screen round summaries, all three notations, tap-selected pre-move hands
for every player, clipboard fallback, persistence, compressed URL loading,
bookmark restoration, Space, autoplay, and malformed links. The replayer made
no Convex requests. End-of-round behavior was verified with fixtures; a full
remote round was not played.
