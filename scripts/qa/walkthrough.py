"""주요 화면을 브라우저로 한 바퀴 돌면서 문제를 모은다.

실제 백엔드를 가짜 생성기로 띄우고(외부 API와 돈이 드는 생성은 쓰지 않는다), 프런트엔드 개발 서버를 띄운 뒤
가입, 캐릭터 만들기, 공부, 기록, 삭제, 로그아웃까지 사람이 하듯이 눌러 본다.

모으는 것:
- 화면에서 난 오류 (스크립트 오류, 콘솔 오류, 실패한 API 응답)
- 중간에 막힌 단계
- 화면보다 넓어져서 옆으로 밀리는 페이지, 화면 밖으로 나간 단추
- 접근성 문제 (frontend에 axe-core가 설치돼 있을 때, WCAG 2 A와 AA)

사용법:
    python scripts/qa/walkthrough.py --tag desktop --width 1440 --height 900
    python scripts/qa/walkthrough.py --tag phone --width 390 --height 844

결과는 qa-out/<tag>/ 에 화면 그림과 findings.json으로 남는다. 문제가 있으면 종료 코드가 1이다.
준비: pip install playwright && playwright install chromium (다른 크롬을 쓰려면 QA_CHROME에 경로를 준다)
"""

import argparse
import asyncio
import json
import re
import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
AXE = ROOT / "frontend" / "node_modules" / "axe-core" / "axe.min.js"
API_PORT = 8000
WEB_PORT = 5173
BASE = f"http://localhost:{WEB_PORT}"

# 이 종류가 하나라도 있으면 실패로 본다. 페이지를 옮기면서 끊긴 요청(requestfailed)은 참고로만 남긴다.
FAILING = {"pageerror", "console", "http", "step-failed", "overflow", "cut-off", "a11y", "api-log"}

CUT_OFF_JS = """() => [...document.querySelectorAll('button, a, input, h1, h2')].filter((el) => {
  // 방 그림은 화면에 맞춰 잘리므로 그 안의 단추는 보지 않는다.
  if (el.closest('.room, [aria-hidden=true]')) return false
  const r = el.getBoundingClientRect()
  const shown = r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
  return shown && r.top < innerHeight && r.bottom > 0 && (r.right > innerWidth + 1 || r.left < -1)
}).map((el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30))"""

AXE_JS = """axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'], resultTypes: ['violations'] }).then((r) =>
  r.violations.map((v) => ({ id: v.id, impact: v.impact, count: v.nodes.length, target: v.nodes[0].target.join(' ') })))"""

CREATE_BUTTONS = (
    "이대로 피규어 만들기",
    "이대로 다음 단계로",
    "이 모습으로 영상 만들기",
    "이 그림으로 영상 만들기",
    "이대로 완성하기",
)


class Walk:
    def __init__(self, page, out: Path) -> None:
        self.page = page
        self.out = out
        self.at = "start"
        self.findings: list[dict] = []
        page.on("pageerror", lambda e: self.note("pageerror", str(e)[:200]))
        page.on("console", lambda m: m.type == "error" and self.note("console", m.text[:200]))
        page.on("response", lambda r: r.status >= 400 and "/api/" in r.url and self.note("http", f"{r.status} {r.url}"))
        page.on("requestfailed", lambda r: "localhost" in r.url and self.note("requestfailed", r.url[-90:]))

    def note(self, kind: str, text: str) -> None:
        self.findings.append({"kind": kind, "at": self.at, "text": text})
        print(f"[{kind}] {self.at}: {text}")

    async def goto(self, path: str) -> None:
        await self.page.goto(BASE + path)
        await self.page.wait_for_load_state("networkidle")

    async def shot(self, name: str, full: bool = False) -> None:
        """화면을 찍고, 그 화면에서 볼 수 있는 문제를 확인한다."""
        self.at = name
        page = self.page
        await page.wait_for_timeout(500)
        await page.screenshot(path=str(self.out / f"{name}.png"), full_page=full)
        wider = await page.evaluate("document.documentElement.scrollWidth - innerWidth")
        if wider > 1:
            self.note("overflow", f"페이지가 화면보다 {wider}px 넓어요")
        cut = await page.evaluate(CUT_OFF_JS)
        if cut:
            self.note("cut-off", "화면 밖으로 나간 것: " + ", ".join(cut[:6]))
        if AXE.exists():
            await page.add_script_tag(path=str(AXE))
            for v in await page.evaluate(AXE_JS):
                self.note("a11y", f"{v['impact']} {v['id']} {v['count']}곳, 예: {v['target'][:80]}")

    async def step(self, name: str, action) -> None:
        """한 단계를 해 본다. 막혀도 다음 단계로 넘어간다."""
        self.at = name
        try:
            await action()
        except Exception as exc:  # noqa: BLE001 어떤 이유로 막혔든 기록하고 계속한다.
            self.note("step-failed", str(exc).split("\n")[0][:220])


async def walk(w: Walk, sample_image: Path, email: str) -> None:
    page = w.page

    # 1. 로그인하지 않은 상태
    for path, name in (("/", "01-home-guest"), ("/stats", "02-stats-guest"), ("/characters/new", "03-create-guest")):
        await w.goto(path)
        await w.shot(name, full=True)
    await w.goto("/account")
    await w.shot("04-account-guest", full=True)
    await w.goto("/no-such-page")
    await w.shot("05-notfound")
    await w.goto("/privacy")
    await w.shot("06-privacy", full=True)
    await w.goto("/terms")
    await w.shot("07-terms", full=True)

    # 2. 기본 캐릭터와 공부
    await w.goto("/study")
    await w.shot("10-study-idle")

    async def study_with_default():
        await page.keyboard.press("Space")
        await page.wait_for_timeout(2500)
        await w.shot("11-study-running")
        for key, name in (("t", "12-tasks"), ("s", "13-sound"), ("d", "14-decor"), ("l", "15-talk")):
            await page.keyboard.press(key)
            await w.shot(name)
            await page.keyboard.press("Escape")
            await page.wait_for_timeout(250)
        await page.click("[aria-label='설정']")
        await w.shot("16-settings")
        await page.keyboard.press("Escape")
        await page.keyboard.press("?")
        await w.shot("17-shortcuts")
        await page.keyboard.press("Escape")
        await page.keyboard.press("t")
        await page.fill(".task-form .task-input", "영어 단어 30개")
        await page.keyboard.press("Enter")
        await page.click(".task-check >> nth=0")
        await page.keyboard.press("Escape")
        await w.shot("18-task-done")
        await page.click("[aria-label='다음 구간으로']", timeout=3000)
        await w.shot("19-study-break")
        await page.click("[title='오늘은 여기까지']")
        await w.shot("20-finish")
        await page.click(".dialog >> text=마치기")
        await page.wait_for_load_state("networkidle")

    await w.step("study-default", study_with_default)
    await w.shot("21-home-after-study", full=True)

    # 3. 가입
    await w.goto("/login")
    await w.shot("30-login", full=True)

    async def signup():
        if await page.locator("text=부를 이름").count() == 0:
            await page.click("text=/가입/ >> nth=-1")
        await w.shot("31-signup", full=True)
        await page.fill("input[type=email]", email)
        await page.fill("input[type=password]", "pencil-1234")
        await page.fill("input[placeholder*='이름으로']", "검사")
        # 인증 코드를 받는다. 점검 서버는 메일을 보내지 않고 로그에 남기므로 거기서 꺼낸다.
        await page.get_by_role("button", name="코드 받기").click()
        await page.get_by_text("코드를 보냈어요").wait_for()
        code = re.findall(r"가입 인증 코드는 (\d{6})", (w.out / "server" / "api.log").read_text())[-1]
        await page.fill("input[autocomplete=one-time-code]", code)
        await page.get_by_label("만 14세 이상").check()
        await w.shot("31b-signup-code", full=True)
        await page.click("button[type=submit]")
        await page.wait_for_load_state("networkidle")
        await page.wait_for_timeout(800)

    await w.step("signup", signup)
    await w.shot("32-home-member", full=True)
    await w.goto("/account")
    await w.shot("33-account", full=True)

    # 4. 캐릭터 만들기: 그림 올리기부터 완성까지
    await w.goto("/characters/new")
    await w.shot("40-create", full=True)

    async def create():
        await page.set_input_files("input[type=file]", str(sample_image))
        await page.fill("input[placeholder='예: 귤이']", "나비")
        await page.fill("textarea", "장난기 많고 말끝에 냥을 붙이는 반말")
        await page.check(".toggle-field input")
        await w.shot("41-create-filled", full=True)
        await page.click("button[type=submit]")
        await page.wait_for_url("**/characters/*", timeout=15000)
        seen: list[str] = []
        for _ in range(80):
            await page.wait_for_timeout(700)
            if await page.locator("text=같이 공부하기").count():
                return
            # 그림 후보는 하나를 골라야 다음으로 넘어갈 수 있다.
            if await page.locator(".figure-option").count() and not await page.locator(".figure-option.is-active").count():
                await page.locator(".figure-option").first.click()
            for label in CREATE_BUTTONS:
                button = page.locator(f"button:has-text('{label}'):not([disabled])")
                if await button.count():
                    if label not in seen:
                        seen.append(label)
                        await w.shot(f"42-create-step-{len(seen)}", full=True)
                    await button.first.click()
                    break
        raise RuntimeError("캐릭터가 완성되지 않았어요. 지나간 단계: " + ", ".join(seen))

    await w.step("create", create)
    await w.shot("43-character-ready", full=True)
    character_id = page.url.rstrip("/").split("/")[-1]

    async def edit_lines():
        await page.click("text=말투와 대사 고치기")
        await w.shot("44-edit-lines", full=True)

    await w.step("edit-lines", edit_lines)
    await w.goto("/")
    await w.shot("45-home-with-character", full=True)

    # 5. 만든 캐릭터와 공부
    await w.goto(f"/study/{character_id}")
    await page.wait_for_timeout(1500)
    await w.shot("50-study-character")

    async def study_with_character():
        await page.keyboard.press("l")
        await w.shot("51-talk-character")
        await page.keyboard.press("Escape")
        await page.click("[title='오늘은 여기까지']")
        await w.shot("52-finish-character")
        await page.click(".dialog >> text=마치기")
        await page.wait_for_load_state("networkidle")

    await w.step("study-character", study_with_character)
    await w.goto("/stats")
    await w.shot("53-stats-member", full=True)

    # 6. 캐릭터 지우기, 로그아웃
    async def cleanup():
        await w.goto(f"/characters/{character_id}")
        page.once("dialog", lambda dialog: asyncio.ensure_future(dialog.accept()))
        await page.click("text=/삭제/ >> nth=0")
        await page.wait_for_timeout(1200)
        await w.shot("60-after-delete", full=True)
        await w.goto("/account")
        await page.click("text=로그아웃")
        await page.wait_for_timeout(1000)
        await w.shot("61-after-logout", full=True)

    await w.step("cleanup", cleanup)


def start_servers(data: Path) -> list[subprocess.Popen]:
    env = dict(
        os.environ,
        DATABASE_URL=f"sqlite:///{data}/app.db",
        LOCAL_STORAGE_DIR=f"{data}/files",
        STORAGE_BACKEND="local",
        GENERATOR="fake",
        ANALYZER="heuristic",
        QUEUE_BACKEND="thread",
        FAKE_DELAY_SEC="0.4",
        FIGURE_CANDIDATES="2",
        DAILY_CHARACTER_LIMIT="5",
        PUBLIC_BASE_URL=BASE,
        CORS_ORIGINS=BASE,
    )
    api = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(API_PORT)],
        cwd=ROOT / "backend",
        env=env,
        stdout=open(data / "api.log", "w"),
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    web = subprocess.Popen(
        ["npx", "vite", "--port", str(WEB_PORT), "--strictPort"],
        cwd=ROOT / "frontend",
        stdout=open(data / "web.log", "w"),
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    time.sleep(7)
    return [api, web]


async def run(tag: str, width: int, height: int) -> int:
    out = ROOT / "qa-out" / tag
    data = out / "server"
    shutil.rmtree(out, ignore_errors=True)
    data.mkdir(parents=True)
    sample = data / "character.png"
    Image.new("RGB", (640, 640), (240, 190, 120)).save(sample)

    servers = start_servers(data)
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(
                executable_path=os.environ.get("QA_CHROME") or None,
                # 그래픽 카드가 없는 곳에서도 방의 캐릭터 영상(WebGL)이 그려지게 한다.
                args=["--autoplay-policy=no-user-gesture-required", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
            )
            phone = width < 600
            context = await browser.new_context(viewport={"width": width, "height": height}, has_touch=phone, is_mobile=phone)
            w = Walk(await context.new_page(), out)
            await walk(w, sample, f"qa-{tag}-{int(time.time())}@example.com")
            await browser.close()
    finally:
        for server in servers:
            try:
                os.killpg(os.getpgid(server.pid), signal.SIGTERM)
            except ProcessLookupError:
                pass

    errors = [line.strip() for line in open(data / "api.log", encoding="utf-8") if "Traceback" in line or "ERROR" in line]
    if errors:
        w.at = "server"
        w.note("api-log", f"백엔드 로그에 오류 {len(errors)}줄, 첫 줄: {errors[0][:160]}")

    (out / "findings.json").write_text(json.dumps(w.findings, ensure_ascii=False, indent=1), encoding="utf-8")
    failing = [finding for finding in w.findings if finding["kind"] in FAILING]
    print(f"\n{tag}: 문제 {len(failing)}개, 참고 {len(w.findings) - len(failing)}개. 화면 그림은 {out}")
    if not AXE.exists():
        print("접근성 검사는 건너뛰었어요. (frontend에서 npm ci를 하면 같이 돌아요)")
    return 1 if failing else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="주요 화면을 한 바퀴 돌면서 문제를 모은다.")
    parser.add_argument("--tag", default="desktop", help="결과 폴더 이름")
    parser.add_argument("--width", type=int, default=1440)
    parser.add_argument("--height", type=int, default=900)
    args = parser.parse_args()
    sys.exit(asyncio.run(run(args.tag, args.width, args.height)))
