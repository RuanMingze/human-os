"""移动端验收：iPhone 视口下验证触控摇杆、全屏终端与底部剧情面板。

用法：先启动生产预览（vite preview --port 4173），再执行本脚本。
断言失败时退出码为 1。
"""

import sys

from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:4173/?quality=low"
fails, errors, console_errors = [], [], []

def inventory_count(page):
    return page.evaluate("""async () => {
      const db = await new Promise((res, rej) => {
        const req = indexedDB.open('human-os-db');
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
      return await new Promise((res, rej) => {
        const tx = db.transaction('inventory', 'readonly');
        const c = tx.objectStore('inventory').count();
        c.onsuccess = () => res(c.result);
        c.onerror = () => rej(c.error);
      });
    }""")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/local/bin/chromium",
        args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
              "--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3,
                              is_mobile=True, has_touch=True)
    page = ctx.new_page()
    page.on("response", lambda r: fails.append((r.status, r.url)) if r.status >= 400 else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.set_default_timeout(300000)

    page.goto(URL, wait_until="domcontentloaded", timeout=300000)
    page.wait_for_selector(".topbar", timeout=300000)
    page.wait_for_timeout(50000)

    touch_class = page.evaluate("document.getElementById('app').classList.contains('desktop--touch')")
    loading_active = page.locator(".view-loading.is-active").count()
    story_top = page.evaluate("() => { const n = document.querySelector('.story-panel'); return n ? Math.round(n.getBoundingClientRect().top) : -1; }")
    viewport_w = page.evaluate("window.innerWidth")

    # 触摸摇杆：合成指针事件，保持按下 22 秒观察是否推进并拾取
    before = inventory_count(page)
    page.evaluate("""() => {
      const canvas = document.querySelector('.desktop-wallpaper canvas');
      const opts = (x, y) => ({ pointerId: 7, pointerType: 'touch', isPrimary: true,
        bubbles: true, cancelable: true, clientX: x, clientY: y });
      canvas.dispatchEvent(new PointerEvent('pointerdown', opts(140, 640)));
      window.dispatchEvent(new PointerEvent('pointermove', opts(140, 566)));
    }""")
    page.wait_for_timeout(600)
    stick_active = page.locator(".touch-stick--active").count()
    knob_transform = page.evaluate("() => { const k = document.querySelector('.touch-stick-knob'); return k ? k.style.transform : ''; }")
    page.wait_for_timeout(22000)
    after = inventory_count(page)
    page.evaluate("""() => {
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, pointerType: 'touch', bubbles: true }));
    }""")
    page.wait_for_timeout(500)
    stick_after_release = page.locator(".touch-stick--active").count()

    page.screenshot(path="/tmp/mobile-verify.png", timeout=300000)

    # 终端：打开应为全屏，关闭按钮能收起
    page.click(".app-icon")
    page.wait_for_timeout(1200)
    terminal_box = page.evaluate("() => { const n = document.querySelector('.terminal'); if (!n) return null; const r = n.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left)}; }")
    page.screenshot(path="/tmp/mobile-verify-terminal.png", timeout=300000)
    page.click(".terminal-close")
    page.wait_for_timeout(600)
    terminal_hidden = page.evaluate("() => { const n = document.querySelector('.terminal'); return n ? n.style.display === 'none' || getComputedStyle(n).display === 'none' : true; }")

    browser.close()

print("desktop--touch:", touch_class, "| viewport:", viewport_w, "| loading-active:", loading_active)
print("story-panel top:", story_top)
print("stick active:", stick_active, "| knob:", knob_transform, "| after release:", stick_after_release)
print("inventory before/after:", before, after)
print("terminal box:", terminal_box, "| hidden after close:", terminal_hidden)
print("HTTP>=400:", len(fails), fails[:6])
print("pageerror:", len(errors), errors[:3])
print("console.error:", len(console_errors), console_errors[:3])

assertions = {
    "触控类名": touch_class,
    "摇杆激活": stick_active == 1,
    "摇杆复位": stick_after_release == 0,
    "触控可移动并拾取": after > before,
    "终端全屏": bool(terminal_box) and terminal_box["w"] == viewport_w,
    "终端可收起": terminal_hidden,
    "无 4xx/5xx": len(fails) == 0,
    "无页面异常": len(errors) == 0 and len(console_errors) == 0,
}
failed = [name for name, ok in assertions.items() if not ok]
for name, ok in assertions.items():
    print(("PASS " if ok else "FAIL ") + name)
if failed:
    print("FAILED:", ", ".join(failed))
    sys.exit(1)
print("移动端验收通过")
