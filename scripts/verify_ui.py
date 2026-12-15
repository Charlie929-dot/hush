"""End-to-end browser verification for Hush.

Requires a running server (npm start or npm run deploy) and a local Chrome / Chromium
(or a Playwright-managed browser).
Usage: python scripts/verify_ui.py
Env: HUSH_URL (default http://127.0.0.1:4317), CHROME (optional path), HUSH_DATA_DIR.
"""
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = os.environ.get("HUSH_URL", "http://127.0.0.1:4317").rstrip("/")
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "screenshots"
OUT.mkdir(exist_ok=True)
DATA_DIR = Path(os.environ.get("HUSH_DATA_DIR", str(ROOT / ".data")))


def find_chrome():
    candidates = [
        os.environ.get("CHROME"),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return candidate
    return None


CHROME = find_chrome()

issues = []
console_log = []
shots = []


def api_get(path):
    with urllib.request.urlopen(BASE + path, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def api_post(path, data=None):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(data or {}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def reset_demo():
    api_post("/api/reset", {"demo": True})
    # The granted → denied story needs one pass already used today. Demo seeding
    # normally provides it; guarantee it even when run shortly after midnight.
    state = api_get("/api/state")
    guard = 0
    while state["today"]["passesUsed"] < 1 and guard < 3:
        guard += 1
        ev = api_post("/api/urges/evaluate", {"trigger": "想刷一下", "source": "home"})
        if not ev["evaluation"]["allowed"]:
            break
        decision = api_post(f"/api/urges/{ev['urge']['id']}/decision", {"accept": True})
        if decision.get("pass"):
            api_post(f"/api/passes/{decision['pass']['id']}/end", {})
        state = api_get("/api/state")
    return state


def watch(page, label):
    page.on(
        "console",
        lambda m: console_log.append(f"[{label}] console.{m.type}: {m.text}")
        if m.type in ("error", "warning")
        else None,
    )
    page.on("pageerror", lambda e: console_log.append(f"[{label}] pageerror: {e}"))
    page.on(
        "requestfailed",
        lambda r: console_log.append(f"[{label}] requestfailed: {r.method} {r.url} {r.failure}"),
    )


def check_overflow(page, label):
    dims = page.evaluate(
        "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth, sh: document.documentElement.scrollHeight, ih: window.innerHeight})"
    )
    if dims["sw"] > dims["iw"] + 1:
        issues.append(f"[{label}] horizontal overflow: scrollWidth={dims['sw']} > innerWidth={dims['iw']}")
    return dims


def shot(page, name, full=False, label=None, check=True):
    path = OUT / name
    if full:
        page.evaluate("window.scrollTo(0, 0)")
    page.wait_for_timeout(260)
    page.screenshot(path=str(path), full_page=full)
    if check:
        dims = check_overflow(page, label or name)
    else:
        dims = {"sw": "-", "sh": "-"}
    shots.append(name)
    print(f"  shot {name}  ({dims['sw']}x{dims['sh']})")
    return str(path)


def goto(page, path, wait=700):
    page.goto(BASE + path, wait_until="networkidle")
    page.wait_for_timeout(wait)


def in_viewport(page, selector):
    box = page.locator(selector).first.bounding_box()
    vp = page.viewport_size
    if not box:
        return False, None
    ok = box["y"] >= 0 and box["y"] + box["height"] <= vp["height"] + 1
    return ok, box


def main():
    for old in OUT.glob("*.png"):
        old.unlink()
    reset_demo()

    with sync_playwright() as p:
        launch_kwargs = {
            "headless": True,
            "args": ["--force-color-profile=srgb", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"],
        }
        if CHROME:
            launch_kwargs["executable_path"] = CHROME
        browser = p.chromium.launch(**launch_kwargs)

        # ================= Desktop =================
        ctx = browser.new_context(viewport={"width": 1440, "height": 936}, device_scale_factor=1)
        page = ctx.new_page()
        watch(page, "desktop")

        goto(page, "/", 1000)
        shot(page, "01-today-light.png", full=True)
        shot(page, "01b-today-viewport.png", full=False)
        box = page.locator(".focus-actions .btn.primary").bounding_box()
        print("  focus primary button box:", box)
        if box and box["width"] < 170:
            issues.append(f"[today] focus primary button too narrow: {box}")

        # contract / insights / keeper overview
        page.locator(".side-nav .nav-item", has_text="契约").click()
        page.wait_for_timeout(900)
        shot(page, "02-contract-light.png", full=True)

        page.locator(".side-nav .nav-item", has_text="轨迹").click()
        page.wait_for_timeout(900)
        shot(page, "03-insights-light.png", full=True)

        page.locator(".side-nav .nav-item", has_text="守约人").click()
        page.wait_for_timeout(900)
        shot(page, "04-keeper-light.png", full=True)
        ok, box = in_viewport(page, ".chat-input")
        print("  desktop chat input box:", box)
        if not ok or not box:
            issues.append(f"[desktop] chat input not fully visible in viewport: {box}")

        # keeper: supportive conversation (no budget used)
        page.locator(".chat-input").fill("我有点想放弃")
        page.locator(".chat-send").click()
        page.wait_for_timeout(1800)
        if page.locator(".msg-action").count() < 1:
            issues.append("[keeper] supportive reply should offer a calm-gate action")
        shot(page, "05-keeper-support.png", full=False)

        # dark theme overview
        page.locator(".side-nav .nav-item", has_text="今日").click()
        page.wait_for_timeout(600)
        page.locator(".theme-opt", has_text="夜").click()
        page.wait_for_timeout(700)
        shot(page, "06-today-dark.png", full=True)
        page.locator(".side-nav .nav-item", has_text="契约").click()
        page.wait_for_timeout(700)
        shot(page, "07-contract-dark.png", full=False)
        page.locator(".side-nav .nav-item", has_text="轨迹").click()
        page.wait_for_timeout(700)
        shot(page, "08-insights-dark.png", full=False)
        page.locator(".theme-opt", has_text="晨").click()
        page.locator(".side-nav .nav-item", has_text="今日").click()
        page.wait_for_timeout(700)

        # ---- Calm Gate: granted path ----
        page.locator("button", has_text="静室 · 想歇一会儿").click()
        page.wait_for_selector(".calm", timeout=5000)
        page.wait_for_timeout(1700)
        shot(page, "10-calm-breathe.png")
        print("  waiting for calm-gate breathing (24s)…")
        page.wait_for_selector(".calm-name", timeout=40000)
        page.wait_for_timeout(650)
        shot(page, "11-calm-name.png")
        page.locator(".calm-chip", has_text="想刷一下").click()
        page.locator(".calm-note").fill("其实只是有点累，不是真的想看。")
        shot(page, "12-calm-name-filled.png")
        page.locator(".calm-btn.primary", has_text="交给守约人").click()
        page.wait_for_selector(".verdict-card", timeout=12000)
        page.wait_for_timeout(700)
        verdict_text = page.locator(".verdict-card").inner_text()
        if "准予放行" not in verdict_text:
            issues.append(f"[calm] expected granted verdict, got: {verdict_text[:80]}")
        shot(page, "13-calm-verdict-granted.png")
        page.locator(".verdict-card .calm-btn.primary").click()
        page.wait_for_timeout(1500)
        page.screenshot(path=str(OUT / "14-today-pass.png"))
        shots.append("14-today-pass.png")
        if page.locator(".pass-chip").count() < 1:
            issues.append("[calm] accepting a pass did not surface the active pass chip")
        print("  active pass chip present:", page.locator(".pass-chip").count())
        # end the pass from the topbar chip
        page.locator(".pass-chip-end").click()
        page.wait_for_timeout(900)
        if page.locator(".pass-chip").count() > 0:
            issues.append("[pass] ending pass from chip did not clear the active pass")

        # ---- Keeper chat grants a signed pass ----
        page.locator(".side-nav .nav-item", has_text="守约人").click()
        page.wait_for_timeout(700)
        page.locator(".quick-chip", has_text="我想看 10 分钟 B 站").click()
        page.wait_for_timeout(2900)
        if page.locator(".pass-card").count() < 1:
            issues.append("[keeper] quick prompt did not produce a signed pass card")
        if "哔哩哔哩" not in page.locator(".pass-card").first.inner_text():
            issues.append("[keeper] pass card does not show the matched site name")
        shot(page, "15-keeper-pass.png", full=True)
        page.locator(".chat-input").fill("今天还剩多少额度？")
        page.locator(".chat-send").click()
        page.wait_for_timeout(1800)
        shot(page, "16-keeper-status.png", full=False)
        page.locator(".pass-chip-end").click()
        page.wait_for_timeout(800)

        # ---- Calm Gate: denied path (grace + budget exhausted) ----
        page.locator(".side-nav .nav-item", has_text="今日").click()
        page.wait_for_timeout(700)
        page.locator("button", has_text="静室 · 想歇一会儿").click()
        page.wait_for_selector(".calm", timeout=5000)
        print("  waiting for calm-gate breathing (24s, denied path)…")
        page.wait_for_selector(".calm-name", timeout=40000)
        page.wait_for_timeout(500)
        page.locator(".calm-chip", has_text="累了想歇").click()
        page.locator(".calm-btn.primary", has_text="交给守约人").click()
        page.wait_for_selector(".verdict-card", timeout=12000)
        page.wait_for_timeout(700)
        denied_text = page.locator(".verdict-card").inner_text()
        if "暂不放行" not in denied_text:
            issues.append(f"[calm] expected denied verdict, got: {denied_text[:80]}")
        shot(page, "17-calm-verdict-denied.png")
        page.locator(".verdict-card .calm-btn.primary").click()
        page.wait_for_timeout(700)

        # ---- Insights after decisions ----
        page.locator(".side-nav .nav-item", has_text="轨迹").click()
        page.wait_for_timeout(900)
        shot(page, "18-insights-after.png", full=True)

        # ---- Focus mode ----
        page.locator(".side-nav .nav-item", has_text="今日").click()
        page.wait_for_timeout(700)
        page.locator(".focus-actions .btn.primary").click()
        page.wait_for_selector(".focus-screen.running", timeout=6000)
        page.wait_for_timeout(1200)
        shot(page, "20-focus-running.png")
        page.locator(".focus-btn", has_text="暂停").click()
        page.wait_for_timeout(900)
        shot(page, "21-focus-paused.png")
        page.locator(".focus-btn", has_text="继续专注").click()
        page.wait_for_timeout(600)

        page.evaluate(
            "Object.defineProperty(document, 'hidden', {configurable:true, get: () => true}); document.dispatchEvent(new Event('visibilitychange'))"
        )
        time.sleep(3.1)
        page.evaluate(
            "Object.defineProperty(document, 'hidden', {configurable:true, get: () => false}); document.dispatchEvent(new Event('visibilitychange'))"
        )
        page.wait_for_selector(".drift-overlay", timeout=6000)
        page.wait_for_timeout(500)
        shot(page, "22-focus-drift.png")
        page.locator(".drift-card .focus-btn").click()
        page.wait_for_timeout(500)

        page.locator(".focus-leave").click()
        page.wait_for_selector(".calm", timeout=5000)
        page.wait_for_timeout(700)
        shot(page, "23-calm-from-focus.png")
        page.locator(".calm-close").click()
        page.wait_for_timeout(600)

        api_post("/api/sessions/action", {"action": "complete"})
        page.wait_for_selector(".focus-done", timeout=8000)
        page.wait_for_timeout(800)
        shot(page, "24-focus-done.png")
        page.locator(".focus-done-actions .focus-btn.ghost").click()
        page.wait_for_timeout(800)

        # ---- Contract edit -> draft bar -> sign -> verify -> tamper ----
        page.locator(".side-nav .nav-item", has_text="契约").click()
        page.wait_for_timeout(800)
        page.locator("button[aria-label='增加每日放行额度']").click()
        page.wait_for_timeout(600)
        if page.locator(".draft-bar").count() < 1:
            issues.append("[contract] editing quota did not show the draft bar")
        ok, box = in_viewport(page, ".draft-bar")
        print("  draft bar box:", box)
        if not ok:
            issues.append(f"[contract] draft bar is not visible inside viewport: {box}")
        shot(page, "25-contract-draft.png", full=False)
        page.locator(".draft-actions .btn.primary").click()
        page.wait_for_selector(".sign-modal", timeout=4000)
        page.wait_for_timeout(500)
        shot(page, "26-sign-confirm.png")
        page.locator(".sign-modal .btn.primary", has_text="盖章签署").click()
        page.wait_for_selector(".stamp-stage.done", timeout=6000)
        page.wait_for_timeout(450)
        shot(page, "27-sign-done.png")
        page.wait_for_timeout(2500)

        page.locator(".cert-body .btn", has_text="重新验签").click()
        page.wait_for_selector(".verify-banner", timeout=6000)
        page.wait_for_timeout(700)
        valid_text = page.locator(".verify-banner").inner_text()
        if "签名有效" not in valid_text:
            issues.append(f"[verify] expected valid banner, got: {valid_text[:60]}")
        shot(page, "28-verify-valid.png")
        page.locator(".verify-modal .icon-btn").click()
        page.wait_for_timeout(500)

        contract_path = DATA_DIR / "contract.json"
        original = contract_path.read_text(encoding="utf-8")
        try:
            env = json.loads(original)
            env["payload"]["budgetMinutes"] = 999
            contract_path.write_text(json.dumps(env, ensure_ascii=False, indent=2), encoding="utf-8")
            page.locator(".cert-body .btn", has_text="重新验签").click()
            page.wait_for_selector(".verify-banner.bad", timeout=6000)
            page.wait_for_timeout(600)
            bad_text = page.locator(".verify-banner").inner_text()
            if "签名无效" not in bad_text:
                issues.append("[verify] tampered contract was not detected")
            shot(page, "29-verify-tampered.png")
            page.locator(".verify-modal .icon-btn").click()
            page.wait_for_timeout(700)
            if page.locator(".certificate.invalid").count() < 1:
                issues.append("[contract] certificate did not show invalid state after tamper")
            shot(page, "30-contract-invalid.png", full=False)
        finally:
            contract_path.write_text(original, encoding="utf-8")
            api_post("/api/contract/verify")
            page.wait_for_timeout(500)

        ctx.close()

        # ================= Mobile (390 x 844) =================
        mctx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True
        )
        mp = mctx.new_page()
        watch(mp, "mobile")
        reset_demo()
        goto(mp, "/", 1000)
        shot(mp, "40-mobile-home-viewport.png", full=False)
        shot(mp, "40b-mobile-home-full.png", full=True)
        mbox = mp.locator(".focus-actions .btn.primary").bounding_box()
        if mbox and mbox["width"] < 150:
            issues.append(f"[mobile] focus primary button too narrow: {mbox}")

        mp.locator(".mobile-nav-item", has_text="契约").click()
        mp.wait_for_timeout(800)
        shot(mp, "41-mobile-contract.png", full=True)

        mp.locator(".mobile-nav-item", has_text="轨迹").click()
        mp.wait_for_timeout(800)
        shot(mp, "42-mobile-insights.png", full=True)

        mp.locator(".mobile-nav-item", has_text="守约人").click()
        mp.wait_for_timeout(800)
        shot(mp, "43-mobile-keeper.png", full=False)
        ok, box = in_viewport(mp, ".chat-input")
        print("  mobile chat input box:", box)
        if not ok or not box:
            issues.append(f"[mobile] chat input not fully visible in viewport: {box}")
        ok2, box2 = in_viewport(mp, ".chat-send")
        if not ok2:
            issues.append(f"[mobile] chat send button not visible: {box2}")

        # mobile calm gate
        mp.locator(".mobile-nav-item", has_text="今日").click()
        mp.wait_for_timeout(700)
        mp.locator("button", has_text="静室 · 想歇一会儿").click()
        mp.wait_for_selector(".calm", timeout=5000)
        mp.wait_for_timeout(1600)
        shot(mp, "44-mobile-calm.png")
        mp.locator(".calm-close").click()
        mp.wait_for_timeout(500)

        # mobile focus via API
        api_post("/api/sessions/start", {"minutes": 25, "goal": "完成 Hush 的体验走查与细节打磨", "sound": "none"})
        goto(mp, "/focus", 1000)
        shot(mp, "45-mobile-focus.png")
        api_post("/api/sessions/action", {"action": "abandon"})

        # mobile dark home
        goto(mp, "/", 700)
        mp.locator(".mobile-top .icon-btn").click()
        mp.wait_for_timeout(700)
        shot(mp, "46-mobile-dark.png", full=True)
        mctx.close()

        # ================= Narrow desktop =================
        nctx = browser.new_context(viewport={"width": 1180, "height": 820})
        np = nctx.new_page()
        watch(np, "narrow")
        goto(np, "/", 900)
        shot(np, "47-narrow-home.png", full=True)
        nctx.close()

        browser.close()

    api_post("/api/reset", {})

    report = {"screenshots": shots, "issues": issues, "console": console_log}
    (OUT / "verify-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print("\n================ SUMMARY ================")
    print("screenshots:", len(shots))
    print("issues:", len(issues))
    for i in issues:
        print("  !", i)
    print("console/log entries:", len(console_log))
    for c in console_log[:30]:
        print("  ", c)
    bad_console = any(
        "error" in c.lower() or "pageerror" in c or "requestfailed" in c for c in console_log
    )
    ok = not issues and not bad_console
    print("RESULT:", "OK" if ok else "NEEDS ATTENTION")
    if not ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
