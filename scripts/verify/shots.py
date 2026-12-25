"""生成关键界面截图：桌面视野、终端、记忆管理器、库存、关机确认、终局。

用法：先启动生产预览（vite preview --port 4173），再执行本脚本。
截图写入工程根目录，文件名 01–06 与 README 的界面截图章节一致。
"""

import pathlib

from harness import open_page

URL = "http://localhost:4173/?quality=high"
OUTPUT = pathlib.Path(__file__).resolve().parents[2]


def tap(pg, selector):
    """直接派发点击，避免浮层遮挡导致 Playwright 的可操作性检查卡住。"""
    pg.eval_on_selector(selector, "el => el.click()")
    pg.wait_for_timeout(260)


def run_terminal(pg, command):
    """直接写入输入框并派发回车，避免抽屉/浮层遮挡导致的点击超时。"""
    pg.evaluate(
        """(value) => {
            const field = document.querySelector('.terminal-input');
            if (!field) throw new Error('终端输入框不存在');
            field.focus();
            field.value = value;
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        }""",
        command,
    )
    pg.wait_for_timeout(600)


INVENTORY_COUNT = """() => new Promise((resolve) => {
    const request = indexedDB.open('human-os-db');
    request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('inventory')) {
            resolve(0);
            return;
        }
        const count = db.transaction('inventory', 'readonly').objectStore('inventory').count();
        count.onsuccess = () => resolve(count.result);
        count.onerror = () => resolve(0);
    };
    request.onerror = () => resolve(0);
})"""


def walk_until_loot(pg, target, max_seconds=180):
    """按真实时间分段前进，直到库存写入足够条目。

    软件渲染下帧率不足 1 fps，主循环对单帧步长有上限，玩家的位移按帧推进，
    因此只能按「库存已落库」这种持久状态判断，不能等几秒就消失的 Toast。
    """
    pg.mouse.click(720, 120)
    pg.wait_for_timeout(300)
    elapsed = 0
    while elapsed < max_seconds:
        pg.keyboard.down("KeyW")
        pg.wait_for_timeout(10000)
        pg.keyboard.up("KeyW")
        elapsed += 10
        pg.wait_for_timeout(600)
        count = pg.evaluate(INVENTORY_COUNT)
        if count >= target:
            break
    return elapsed


def shoot(pg, name):
    path = OUTPUT / name
    pg.screenshot(path=str(path), timeout=240000)
    print(f"saved {name}", flush=True)


with open_page(URL, width=1440, height=900) as pg:
    # 软件渲染下满画质每帧要几秒，截取静态画面需要放宽超时
    pg.set_default_timeout(240000)
    pg.evaluate("indexedDB.deleteDatabase('human-os-db')")
    pg.reload()
    pg.wait_for_selector(".topbar", timeout=60000)
    # 等视野遮罩消失，确保拿到的是真实模型而非加载中的占位
    pg.wait_for_function("() => document.querySelector('.view-loading') === null", timeout=60000)
    pg.wait_for_timeout(700)

    shoot(pg, "01-desktop.png")

    # 推进一段剧情，让记忆管理器有真实条目
    choice = pg.query_selector(".story-choice")
    if choice:
        tap(pg, ".story-choice")

    # 走一段路并拾取，让视野与库存都有内容
    elapsed = walk_until_loot(pg, target=2)
    print(f"walked {elapsed}s", flush=True)

    tap(pg, ".app-icon")
    run_terminal(pg, "status")
    shoot(pg, "02-terminal.png")

    run_terminal(pg, "memories")
    pg.wait_for_function(
        "() => document.querySelectorAll('.memory-card').length > 0",
        timeout=20000,
    )
    shoot(pg, "03-memory-manager.png")
    tap(pg, ".memory-window .window-close")
    pg.wait_for_timeout(320)

    run_terminal(pg, "inventory")
    pg.wait_for_function(
        "() => document.querySelectorAll('.inventory-item').length > 0",
        timeout=180000,
    )
    shoot(pg, "04-inventory.png")
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(320)

    run_terminal(pg, "shutdown")
    pg.wait_for_selector(".dialog-action--danger", timeout=20000)
    pg.wait_for_timeout(260)
    shoot(pg, "05-shutdown-confirm.png")

    tap(pg, ".dialog-action--danger")
    pg.wait_for_function(
        "() => document.querySelector('.death-overlay')?.getAttribute('data-visible') === 'true'",
        timeout=30000,
    )
    pg.wait_for_timeout(900)
    shoot(pg, "06-death.png")

    print("page errors:", pg.page_errors)
    print("console errors:", pg.console_errors)
