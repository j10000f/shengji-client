#!/usr/bin/env python3
"""Exercise history UI with deterministic public fixtures, without creating games."""

import argparse
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]

MOUNT = """async () => {
  const base = window.__SHENGJI_BASE_PATH__;
  const {R: React, G: DOM, j: jsx} = await import(base + 'assets/index-BNgIl2kF.js');
  const {createHistoryPanel} = await import(base + 'assets/history-ui.js');
  const {MirrorCardFace} = await import(base + 'assets/Room-DND2P5kG.js');
  const {observePublicHistory} = await import(base + 'assets/history-store.js');
  await new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = base + 'assets/Room-CzQc4wp8.css';
    css.onload = resolve; css.onerror = reject; document.head.append(css);
  });
  window.historyFixtureObserve = observePublicHistory;
  const host = document.createElement('div');
  host.className = '_room_1ihxw_4';
  document.body.append(host);
  DOM.createRoot(host).render(React.createElement(createHistoryPanel(React, jsx, MirrorCardFace, DOM.createPortal), {room: 'history-fixture'}));
  Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {
    writeText: async text => { window.historyFixtureClipboard = text; }
  }});
} """


def fixture(completed, current=0, finished=False):
    ids = ["north", "east", "south", "west"]
    players = {key: {"username": "<img src=x onerror=alert(1)>" if index == 0 else key.title(),
                     "position": index, "team": index % 2, "level": "2"}
               for index, key in enumerate(ids)}

    def plays(number):
        return [{"playerId": key, "cards": [{"uniqueId": f"{key}-{number}-{copy}",
                 "suit": ["spades", "hearts", "diamonds", "clubs"][index], "value": "A" if number == 1 else "K"}
                 for copy in range(2)]} for index, key in enumerate(ids)]

    return {"room": "history-fixture", "game": {"status": "round-complete" if finished else "playing", "players": players,
            "publicGameId": "fixture-game", "numRoundsPlayed": 1 if finished else 0,
            "nextZhuangJia": "south" if finished else "north",
            "levels": {key: "3" if finished and index % 2 == 0 else "2" for index, key in enumerate(ids)}},
            "expectedHandSize": 4, "round": {"id": "fixture-round", "gameId": "fixture-game", "players": players,
            "playerOrder": ids, "status": "complete" if finished else "playing", "trumpSuit": "hearts", "trumpValue": "2",
            "zhuangJia": "north", "trickLeaderId": "east", "tricksCompleted": completed, "score": 40,
            "trumpDeclarerId": "east", "numTrumpDeclarations": 1, "numCardsDeclared": 1,
            "levelChanges": {key: 1 if index % 2 == 0 else 0 for index, key in enumerate(ids)} if finished else None,
            "currentTrickPlays": plays(completed + 1)[:current], "lastCompletedTrickPlays": plays(completed) if completed else [],
            "revealedDipai": [{"uniqueId": "kitty", "suit": "clubs", "value": "5"}] if finished else [],
            "attackingTeamWon": False if finished else None, "diPaiMultiplier": 2 if finished else None,
            "myHand": [{"uniqueId": "PRIVATE", "suit": "spades", "value": "Q"}], "sessionToken": "PRIVATE-TOKEN"}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    args = parser.parse_args()
    base = args.url.rstrip("/") + "/"
    artifacts = ROOT / "artifacts"
    artifacts.mkdir(exist_ok=True)
    errors = []
    with sync_playwright() as playwright:
        executable = shutil.which("google-chrome") or shutil.which("chromium")
        browser = playwright.chromium.launch(headless=True, **({"executable_path": executable} if executable else {}))
        try:
            context = browser.new_context(viewport={"width": 1440, "height": 1000}, has_touch=True)
            page = context.new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(base + "new", wait_until="networkidle")
            page.evaluate(MOUNT)
            page.evaluate("data => window.historyFixtureObserve(data)", fixture(0, 2))
            page.get_by_test_id("history-toggle").click()
            panel = page.get_by_test_id("history-panel")
            expect(panel).to_be_visible()
            assert panel.evaluate("element => !element.closest('._room_1ihxw_4')"), "History should be outside native room style/stacking constraints"
            expect(page.get_by_test_id("history-tricks").locator("tbody tr")).to_have_count(1)
            expect(page.get_by_test_id("history-hands-tab")).to_have_count(0)
            expect(page.get_by_test_id("history-declarer").locator("dd")).to_have_text("E")
            expect(panel.locator("img")).to_have_count(0)
            page.screenshot(path=str(artifacts / "history-live-desktop.png"), full_page=True)
            page.get_by_test_id("history-copy").click()
            page.wait_for_function("window.historyFixtureClipboard?.includes('ROUND 1')")
            live = page.evaluate("window.historyFixtureClipboard")
            assert "PRIVATE" not in live and "Starting playable hands" not in live
            assert "SA SA" in live
            page.get_by_test_id("history-notation-readable").click()
            expect(page.get_by_test_id("history-tricks")).to_contain_text("A♠")
            page.get_by_test_id("history-notation-graphics").click()
            expect(panel.locator('[data-card-kind="history"]')).to_have_count(4)
            page.get_by_test_id("history-copy").click()
            page.wait_for_function("window.historyFixtureClipboard?.includes('A♠ A♠')")
            page.get_by_test_id("history-notation-bridge").click()
            page.get_by_role("button", name="Close history", exact=True).click()
            page.evaluate("data => window.historyFixtureObserve(data)", fixture(1, 1))
            page.get_by_test_id("history-toggle").click()
            expect(page.get_by_test_id("history-tricks").locator("tbody tr")).to_have_count(2)
            page.set_viewport_size({"width": 390, "height": 844})
            page.screenshot(path=str(artifacts / "history-live-mobile.png"), full_page=True)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            print("PASS: live history toggles, records while closed, hides hands, escapes names, and fits mobile")

            expect(panel.locator('input[type="checkbox"]')).to_be_checked()
            page.get_by_role("button", name="Close history", exact=True).click()
            page.evaluate("data => window.historyFixtureObserve(data)", fixture(2, finished=True))
            expect(page.get_by_test_id("history-hands")).to_be_visible()
            expect(panel.locator(".history-hand")).to_have_count(4)
            expect(panel.locator(".history-hand").first).to_contain_text("AAKK")
            expect(page.get_by_test_id("history-next-dealer").locator("dd")).to_have_text("S")
            expect(page.get_by_test_id("history-advancement")).to_contain_text("2 → 3 (+1)")
            box = panel.bounding_box()
            assert box["x"] == 0 and box["y"] == 0 and box["width"] == 390 and box["height"] == 844, box
            replay_link = page.get_by_test_id("history-replay-link")
            expect(replay_link).to_have_attribute("href", __import__("re").compile(r".*replay\.html#data=v1\..*"))
            replay_url = replay_link.get_attribute("href")
            assert replay_url.startswith(base + "replay.html"), replay_url
            page.get_by_test_id("history-copy").click()
            page.wait_for_function("window.historyFixtureClipboard?.includes('complete reconstruction')")
            copied = page.evaluate("window.historyFixtureClipboard")
            assert "N: S AAKK" in copied and "Final kitty (底牌): C5" in copied
            assert "PRIVATE" not in copied
            page.screenshot(path=str(artifacts / "history-complete-mobile.png"), full_page=True)
            page.get_by_test_id("history-notation-graphics").click()
            expect(panel.locator('.history-hand [data-card-kind="history"]')).to_have_count(16)
            page.screenshot(path=str(artifacts / "history-graphic-mobile.png"), full_page=True)
            page.get_by_test_id("history-notation-readable").click()
            expect(panel.locator(".history-hand").first).to_contain_text("A♠")
            page.screenshot(path=str(artifacts / "history-readable-mobile.png"), full_page=True)
            page.get_by_test_id("history-notation-bridge").click()
            print("PASS: final trick opens full-screen summary by default, reconstructs hands, and provides compressed replay link")

            panel.get_by_role("button", name="Tricks", exact=False).click()
            plays = page.get_by_test_id("history-play-preview")
            plays.first.tap()
            preview = page.get_by_test_id("history-hand-preview")
            expect(preview).to_contain_text("Before N plays · Trick (轮) 1")
            hands = page.get_by_test_id("history-position-hand")
            expect(hands).to_have_count(4)
            expect(hands.first).to_contain_text("4 cards")
            expect(hands.first).to_contain_text("SA SA SK SK")
            expect(hands.nth(1)).to_contain_text("HA HA HK HK")
            expect(hands.first).to_have_attribute("data-active", "true")
            page.screenshot(path=str(artifacts / "history-all-hands-mobile.png"), full_page=True)
            plays.first.tap()
            expect(preview).to_have_count(0)
            plays.nth(4).tap()
            expect(preview).to_contain_text("Before N plays · Trick (轮) 2")
            expect(hands.first).to_contain_text("2 cards")
            expect(hands.first).to_contain_text("SK SK")
            panel.locator("h2").tap()
            expect(preview).to_have_count(0)
            page.set_viewport_size({"width": 1440, "height": 1000})
            plays.first.hover()
            expect(preview).to_have_count(0)
            plays.first.focus()
            expect(preview).to_have_count(0)
            page.keyboard.press("Enter")
            expect(preview).to_be_visible()
            page.screenshot(path=str(artifacts / "history-all-hands-desktop.png"), full_page=True)
            page.keyboard.press("Escape")
            expect(preview).to_have_count(0)
            expect(panel).to_be_visible()
            page.get_by_test_id("history-hands-tab").click()
            print("PASS: tap/click/Enter reveal everyone's pre-move hands together; hover stays quiet; tap again/outside and Escape dismiss")

            replay = page.context.new_page()
            replay.on("pageerror", lambda error: errors.append(str(error)))
            requests = []
            replay.on("request", lambda request: requests.append(request.url))
            replay.goto(replay_url, wait_until="networkidle")
            expect(replay.get_by_test_id("replay-hand")).to_have_count(4)
            expect(replay.get_by_test_id("replay-round-result")).to_contain_text("Dealer (庄家): N · Declarer (亮主者): E · Next dealer (下局庄家): S")
            expect(replay.get_by_test_id("replay-hand").nth(1)).to_contain_text("Trump declarer")
            expect(replay.locator('.replay-hand [data-card-kind="replay"]')).to_have_count(16)
            expect(replay.get_by_label("Replay position")).to_have_value("0")
            replay.keyboard.press("Space")
            expect(replay.get_by_label("Replay position")).to_have_value("1")
            expect(replay.locator('.replay-hand [data-card-kind="replay"]')).to_have_count(14)
            expect(replay.get_by_test_id("replay-current-trick").locator('[data-card-kind="replay"]')).to_have_count(2)
            replay.get_by_test_id("replay-next").click()
            expect(replay.get_by_label("Replay position")).to_have_value("2")
            replay.reload(wait_until="networkidle")
            expect(replay.get_by_label("Replay position")).to_have_value("2")
            replay.get_by_label("Autoplay speed").select_option("600")
            replay.get_by_test_id("replay-autoplay").click()
            expect(replay.get_by_label("Replay position")).to_have_value("8", timeout=10000)
            expect(replay.get_by_test_id("replay-autoplay")).to_have_attribute("aria-pressed", "false")
            expect(replay.locator('.replay-hand [data-card-kind="replay"]')).to_have_count(0)
            replay.get_by_role("button", name="Start", exact=True).click()
            replay.screenshot(path=str(artifacts / "replay-desktop.png"), full_page=True)
            replay.set_viewport_size({"width": 390, "height": 844})
            assert replay.evaluate("document.documentElement.scrollWidth <= innerWidth")
            replay.screenshot(path=str(artifacts / "replay-mobile.png"), full_page=True)
            replay.get_by_test_id("replay-next").tap()
            expect(replay.get_by_label("Replay position")).to_have_value("1")
            assert not any("convex" in url for url in requests), requests
            replay.goto(replay_url.replace("#data=", "?data="), wait_until="networkidle")
            expect(replay.get_by_test_id("replay-hand")).to_have_count(4)
            replay.goto(base + "replay.html#data=v1.invalid", wait_until="networkidle")
            expect(replay.get_by_role("alert")).to_contain_text("damaged")
            replay.close()
            print("PASS: replay reveals all hands, advances with Space/tap, autoplays, bookmarks position, accepts query URLs and rejects damaged data without backend requests")

            page.evaluate("() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; }")
            page.get_by_test_id("history-copy").click()
            textarea = panel.get_by_role("textbox", name="Entire game summary including completed hands", exact=True)
            expect(textarea).to_be_visible()
            assert textarea.input_value() == copied
            assert textarea.evaluate("el => el.selectionEnd - el.selectionStart") == len(copied)
            print("PASS: clipboard denial falls back to selected, complete summary text")

            page.get_by_test_id("history-notation-readable").click()

            page.wait_for_function("JSON.parse(localStorage.getItem('shengji_public_history_v1:history-fixture'))?.rounds[0]?.finished")
            page.reload(wait_until="networkidle")
            page.evaluate(MOUNT)
            expect(page.get_by_test_id("history-hands")).to_be_visible()
            expect(page.get_by_test_id("history-notation-readable")).to_have_attribute("aria-pressed", "true")
            expect(page.locator(".history-hand").first).to_contain_text("A♠")
            page.get_by_test_id("history-notation-bridge").click()
            page.set_viewport_size({"width": 1440, "height": 1000})
            page.screenshot(path=str(artifacts / "history-complete-desktop.png"), full_page=True)
            page.keyboard.press("Escape")
            expect(page.get_by_test_id("history-panel")).to_have_count(0)
            expect(page.get_by_test_id("history-toggle")).to_be_focused()
            assert not errors, errors
            print("PASS: all three notations work; history and preferences survive reload; Escape restores focus; no JavaScript errors")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
