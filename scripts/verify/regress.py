"""端到端回归：出生、终端体征、抽屉、记忆检索、步行拾取、睡眠、关机终局。

用法：先启动生产预览（vite preview --port 4173），再执行本脚本。
退出码非 0 表示存在断言失败或页面报错，便于接入 CI。
"""

import sys

from harness import open_page

URL = "http://localhost:4173/"
RESULTS = {}


def tap(pg, selector):
    """直接派发点击，避免浮层遮挡导致 Playwright 的可操作性检查卡住。"""
    pg.eval_on_selector(selector, "el => el.click()")
    pg.wait_for_timeout(220)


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


with open_page(URL, width=1440, height=900) as pg:
    pg.evaluate("indexedDB.deleteDatabase('human-os-db')")
    pg.reload()
    pg.wait_for_selector(".topbar", timeout=60000)
    pg.wait_for_function("() => document.querySelector('.view-loading') === null", timeout=60000)
    pg.wait_for_timeout(400)

    print("step: 初始画面", flush=True)
    RESULTS["canvas"] = bool(pg.query_selector("canvas"))
    title = pg.query_selector(".story-node-title")
    RESULTS["story_title"] = title.inner_text() if title else None

    print("step: 剧情分支", flush=True)
    tap(pg, ".story-choice")

    print("step: 打开终端", flush=True)
    tap(pg, ".app-icon")
    run_terminal(pg, "status")
    output = pg.query_selector(".terminal-output")
    RESULTS["status_has_energy"] = "精力" in (output.inner_text() if output else "")

    print("step: 库存抽屉", flush=True)
    run_terminal(pg, "inventory")
    RESULTS["drawer_open"] = bool(pg.query_selector(".drawer-panel"))
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(400)
    RESULTS["drawer_closed_by_esc"] = pg.query_selector(".drawer-panel") is None

    print("step: 记忆管理器", flush=True)
    run_terminal(pg, "memories")
    RESULTS["memory_search_box"] = bool(pg.query_selector(".memory-search-input"))
    RESULTS["terminal_docked"] = pg.evaluate(
        "() => document.querySelector('.terminal')?.classList.contains('terminal--docked') === true"
    )
    RESULTS["memory_cards_before"] = len(pg.query_selector_all(".memory-card"))
    search = pg.query_selector(".memory-search-input")
    pg.wait_for_function("() => document.querySelector('.memory-count')?.textContent !== '0 条记忆'", timeout=20000)
    search.fill("绝不存在的检索词")
    pg.wait_for_function(
        "() => document.querySelectorAll('.memory-card').length === 0",
        timeout=20000,
    )
    RESULTS["memory_cards_miss"] = len(pg.query_selector_all(".memory-card"))
    search.fill("感知")
    pg.wait_for_function(
        "() => document.querySelectorAll('.memory-card').length > 0",
        timeout=20000,
    )
    RESULTS["memory_cards_hit"] = len(pg.query_selector_all(".memory-card"))
    tap(pg, ".memory-window .window-close")
    pg.wait_for_timeout(300)
    RESULTS["terminal_undocked"] = pg.evaluate(
        "() => document.querySelector('.terminal')?.classList.contains('terminal--docked') === false"
    )

    pg.mouse.click(720, 120)
    pg.wait_for_timeout(200)
    print("step: 步行拾取", flush=True)
    pg.keyboard.down("KeyW")
    try:
        pg.wait_for_function(
            "() => Array.from(document.querySelectorAll('.toast')).some((n) => (n.textContent || '').includes('获得物品'))",
            timeout=25000,
        )
    finally:
        pg.keyboard.up("KeyW")
    pg.wait_for_timeout(400)
    run_terminal(pg, "inventory")
    RESULTS["inventory_items"] = len(pg.query_selector_all(".inventory-item"))
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(300)

    print("step: 睡眠", flush=True)
    run_terminal(pg, "sleep")
    # 固定 sleep 在软件渲染下不可靠（一帧可能要数秒），一律用轮询等元素出现
    try:
        pg.wait_for_selector(".dialog-panel", timeout=20000)
        RESULTS["sleep_dialog"] = True
    except Exception:
        RESULTS["sleep_dialog"] = False
    tap(pg, ".dialog-action--primary")
    # 睡眠要推进时间、整理记忆并落库，软件渲染下 IndexedDB 往返可以拖到几十秒；
    # 等不到就记为失败继续往下跑，让汇总表同时暴露「睡眠没恢复」与它的连带影响
    try:
        pg.wait_for_function(
            "() => (document.querySelector('.topbar-status')?.textContent || '').indexOf('睡眠中') === -1",
            timeout=90000,
        )
        RESULTS["sleep_recovered"] = True
    except Exception:
        RESULTS["sleep_recovered"] = False
    pg.wait_for_timeout(1500)

    print("step: 关机", flush=True)
    # 终端 busy 时会拒绝新指令，重试几次比一次性断言更贴近真实使用
    RESULTS["shutdown_dialog"] = False
    for attempt in range(3):
        run_terminal(pg, "shutdown")
        try:
            pg.wait_for_selector(".dialog-action--danger", timeout=20000)
            RESULTS["shutdown_dialog"] = True
            break
        except Exception:
            print(f"shutdown attempt {attempt + 1} 未出现确认框", flush=True)
    if RESULTS["shutdown_dialog"]:
        tap(pg, ".dialog-action--danger")
    else:
        print("terminal tail:", pg.eval_on_selector(".terminal-output", "el => el.innerText.slice(-400)"), flush=True)
    try:
        # 失败时把终端最后几行打出来：能立刻区分「指令没被接收」和「对话框没渲染」
        print("terminal tail:", pg.eval_on_selector(".terminal-output", "el => el.innerText.slice(-400)"), flush=True)
    try:
        pg.wait_for_function(
            # 终局要先归档一生记录（IndexedDB 写事务），软件渲染下这段本地存储往返可达十几秒
            "() => document.querySelector('.death-overlay')?.getAttribute('data-visible') === 'true'",
            timeout=90000,
        )
        RESULTS["death_overlay"] = True
    except Exception:
        RESULTS["death_overlay"] = False

    RESULTS["page_errors"] = pg.page_errors
    RESULTS["console_errors"] = pg.console_errors

for key, value in RESULTS.items():
    print(f"{key}: {value}")

FAILURES = [
    key
    for key in (
        "canvas",
        "status_has_energy",
        "drawer_open",
        "drawer_closed_by_esc",
        "memory_search_box",
        "terminal_docked",
        "terminal_undocked",
        "sleep_dialog",
        "sleep_recovered",
        "shutdown_dialog",
        "death_overlay",
    )
    if not RESULTS.get(key)
]
if RESULTS.get("memory_cards_miss") != 0 or not RESULTS.get("memory_cards_hit"):
    FAILURES.append("memory_search")
if not RESULTS.get("inventory_items"):
    FAILURES.append("inventory_items")
if RESULTS.get("page_errors") or RESULTS.get("console_errors"):
    FAILURES.append("runtime_errors")

if FAILURES:
    print("FAILED:", ", ".join(FAILURES))
    sys.exit(1)
print("ALL CHECKS PASSED")
