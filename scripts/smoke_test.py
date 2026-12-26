#!/usr/bin/env python3
"""Check the real frontend in Chrome; optionally start one bot practice game."""

import argparse
from pathlib import Path
import re
import shutil
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000/", help="Include the repository subpath when testing Pages.")
    parser.add_argument("--browser", help="Chrome/Chromium executable; otherwise use installed Chrome or Playwright Chromium.")
    parser.add_argument("--start-bot-game", action="store_true", help="Creates one isolated table on the remote game backend.")
    args = parser.parse_args()
    base = args.url.rstrip("/") + "/"
    origin = urlsplit(base).netloc
    errors, failed_assets, sockets, responses = [], [], [], []
    artifacts = ROOT / "artifacts"
    artifacts.mkdir(exist_ok=True)
    with sync_playwright() as playwright:
        executable = args.browser or shutil.which("google-chrome") or shutil.which("chromium")
        launch = {"headless": True}
        if executable:
            launch["executable_path"] = executable
        browser = playwright.chromium.launch(**launch)
        try:
            context = browser.new_context(viewport={"width": 1440, "height": 1000})
            page = context.new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("websocket", lambda socket: sockets.append(socket.url))
            page.on("response", lambda response: responses.append((response.url, response.status)))

            def failed(request):
                if urlsplit(request.url).netloc == origin and "/assets/" in request.url:
                    failed_assets.append(request.url)

            page.on("requestfailed", failed)
            page.goto(base + "new?mirror_smoke=1#routing-check", wait_until="networkidle")
            expect(page.get_by_role("heading", name="Set up your table")).to_be_visible()
            expect(page.get_by_role("button", name=re.compile(r"Game mode.*Shengji · 升级"))).to_be_visible()
            assert page.url == base + "new?mirror_smoke=1#routing-check", page.url
            page.reload(wait_until="networkidle")
            expect(page.get_by_placeholder("Enter your name")).to_be_visible()
            assert page.url == base + "new?mirror_smoke=1#routing-check", page.url
            page.screenshot(path=str(artifacts / "setup.png"), full_page=True)
            print("PASS: setup renders; direct links, query strings, fragments, and refresh survive")
            page.goto(base + "bots", wait_until="networkidle")
            page.get_by_placeholder("Enter your name").fill("Local mirror test")
            page.get_by_role("button", name="Next", exact=True).click()
            expect(page.get_by_role("heading", name="Meet your table")).to_be_visible()
            expect(page.get_by_test_id("bot-setup-submit")).to_be_visible()
            expect(page.get_by_text("Partner · 队友", exact=True)).to_be_visible()
            expect(page.get_by_text("Opponent · 对手", exact=True)).to_have_count(2)
            page.set_viewport_size({"width": 390, "height": 844})
            page.screenshot(path=str(artifacts / "bilingual-bots-mobile.png"), full_page=True)
            overflowing = page.locator("._team_1k8w4_98, ._rank_1k8w4_65, ._name_1k8w4_93").evaluate_all(
                "els => els.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)"
            )
            assert not overflowing, overflowing
            page.set_viewport_size({"width": 1440, "height": 1000})
            page.screenshot(path=str(artifacts / "bilingual-bots-desktop.png"), full_page=True)
            print("PASS: bot setup renders")
            if args.start_bot_game:
                page.get_by_test_id("bot-setup-submit").click()
                page.wait_for_url(lambda url: urlsplit(str(url)).path not in {urlsplit(base).path + "bots", urlsplit(base).path + "new"}, timeout=30000)
                expect(page.get_by_text("Local mirror test", exact=True).first).to_be_visible(timeout=30000)
                assert any(".convex.cloud/" in socket for socket in sockets), "No Convex WebSocket"
                page.wait_for_function(
                    "document.querySelectorAll('[data-testid=\"player-hand\"] [data-card=\"true\"]').length >= 25",
                    timeout=30000,
                )
                page.get_by_test_id("history-toggle").click()
                expect(page.get_by_test_id("history-panel")).to_be_visible()
                expect(page.get_by_test_id("history-hands-tab")).to_have_count(0)
                recorded = page.evaluate("""async () => {
                  const {getHistorySnapshot} = await import(window.__SHENGJI_BASE_PATH__ + 'assets/history-store.js');
                  const room = location.pathname.split('/').filter(Boolean).at(-1);
                  return getHistorySnapshot(room).history;
                }""")
                assert recorded["rounds"][-1]["expectedHandSize"] == 25
                assert recorded["rounds"][-1]["score"] is not None
                assert "myHand" not in str(recorded) and "sessionToken" not in str(recorded)
                page.get_by_test_id("history-notation-graphics").click()
                if page.locator(".history-events").count():
                    page.locator(".history-events > summary").click()
                    expect(page.locator('.history-panel [data-card-kind="history"]').first).to_be_visible()
                page.screenshot(path=str(artifacts / "history-native-game.png"), full_page=True)
                page.get_by_role("button", name="Close history", exact=True).click()
                page.screenshot(path=str(artifacts / "game.png"), full_page=True)
                page.set_viewport_size({"width": 390, "height": 844})
                page.screenshot(path=str(artifacts / "bilingual-game-mobile.png"), full_page=True)
                expect(page.get_by_test_id("player-hand")).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Mobile page overflows"
                clipped = page.locator("._noTrump_17dun_107 .gameplay-label, ._scoreLabel_fws5k_61").evaluate_all(
                    "els => els.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)"
                )
                assert not clipped, clipped
                page.reload(wait_until="networkidle")
                expect(page.get_by_text("Local mirror test", exact=True).first).to_be_visible(timeout=30000)
                expect(page.get_by_test_id("player-hand")).to_be_visible(timeout=30000)
                print("PASS: remote bot table starts, delivers a hand, and reconnects after refresh")
                print("PASS: real public feed records history without private hands; native card-picture view renders")
            bad_responses = [url for url, status in responses if urlsplit(url).netloc == origin and "/assets/" in url and status >= 400]
            assert not errors, errors
            assert not failed_assets, failed_assets
            assert not bad_responses, bad_responses
            chinese = browser.new_context().new_page()
            chinese.goto(base + "new?lang=zh", wait_until="networkidle")
            expect(chinese.locator("html")).to_have_attribute("lang", "zh-CN")
            expect(chinese.locator("html")).to_have_attribute("data-gameplay-terminology", "chinese")
            expect(chinese.get_by_placeholder("输入你的名字")).to_be_visible()
            print("PASS: original Chinese-only interface remains available")
            print("PASS: no JavaScript errors or missing local assets")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
