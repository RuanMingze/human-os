"""Playwright 交互后端：直连系统 Chromium，收集页面错误与截图。

用途：对生产产物（vite preview）做端到端回归与截图。
不依赖任何旧版 playwright 内部模块，只使用公开 API。
"""

from contextlib import contextmanager

from playwright.sync_api import sync_playwright

CHROMIUM = "/usr/local/bin/chromium"
LAUNCH_ARGS = [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--disable-notifications",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-features=Translate,MediaRouter",
]


class Harness:
    """把页面对象与错误收集绑定在一起，调用方式与原生 page 保持一致。"""

    def __init__(self, page):
        self._page = page
        self.page_errors = []
        self.console_errors = []

    def __getattr__(self, name):
        return getattr(self._page, name)

    @property
    def errors(self):
        return [item["text"] for item in self.page_errors + self.console_errors]

    def screenshot(self, path, **kwargs):
        self._page.screenshot(path=path, **kwargs)


@contextmanager
def open_page(url, width=1440, height=900):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROMIUM, args=LAUNCH_ARGS)
        context = browser.new_context(viewport={"width": width, "height": height})
        page = context.new_page()
        harness = Harness(page)
        page.on("pageerror", lambda exc: harness.page_errors.append({"text": str(exc)}))
        page.on(
            "console",
            lambda msg: harness.console_errors.append({"text": msg.text})
            if msg.type == "error"
            else None,
        )
        page.goto(url, wait_until="load")
        try:
            yield harness
        finally:
            context.close()
            browser.close()
