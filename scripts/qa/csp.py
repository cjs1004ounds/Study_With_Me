"""운영용 nginx가 붙이는 Content-Security-Policy를 걸고 주요 화면을 돌려 보며, 막힌 것이 있는지 찾는다.

개발 서버는 inline 스크립트를 넣어서 정책에 걸리므로, 빌드한 결과를 `vite preview`로 띄운다.
정책 문자열은 nginx 설정 파일에서 그대로 읽어 온다.

사용법:
    python scripts/qa/csp.py

막힌 것이 있으면 종료 코드가 1이다.
"""

import asyncio
import os
import re
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
API_PORT = 8000
PREVIEW_PORT = 4173
BASE = f"http://localhost:{PREVIEW_PORT}"
# 운영에서는 S3 주소가 들어간다. 여기서는 파일을 같은 주소(/files)로 받으므로 아무 값이나 넣는다.
ASSET_ORIGINS = "https://*.amazonaws.com"


def read_policy() -> str:
    template = (ROOT / "frontend" / "nginx" / "default.conf.template").read_text()
    match = re.search(r'add_header Content-Security-Policy "([^"]+)"', template)
    assert match, "nginx 설정에서 Content-Security-Policy를 찾지 못했어요."
    return match.group(1).replace("${ASSET_ORIGINS}", ASSET_ORIGINS)


def start(data: Path) -> list[subprocess.Popen]:
    env = dict(
        os.environ,
        DATABASE_URL=f"sqlite:///{data}/app.db",
        LOCAL_STORAGE_DIR=f"{data}/files",
        STORAGE_BACKEND="local",
        GENERATOR="fake",
        ANALYZER="heuristic",
        QUEUE_BACKEND="thread",
        FAKE_DELAY_SEC="0.3",
        # 이 점검은 가입 과정을 보지 않으므로 인증 코드 없이 가입한다.
        SIGNUP_EMAIL_CODE="false",
        PUBLIC_BASE_URL=BASE,
        CORS_ORIGINS=BASE,
    )
    subprocess.run(["npx", "vite", "build"], cwd=ROOT / "frontend", check=True, capture_output=True)
    api = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(API_PORT)],
        cwd=ROOT / "backend",
        env=env,
        stdout=open(data / "api.log", "w"),
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    web = subprocess.Popen(
        ["npx", "vite", "preview", "--port", str(PREVIEW_PORT), "--strictPort"],
        cwd=ROOT / "frontend",
        stdout=open(data / "web.log", "w"),
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    time.sleep(6)
    return [api, web]


async def run() -> int:
    out = ROOT / "qa-out" / "csp"
    data = out / "server"
    shutil.rmtree(out, ignore_errors=True)
    data.mkdir(parents=True)
    sample = data / "character.png"
    Image.new("RGB", (640, 640), (240, 190, 120)).save(sample)
    policy = read_policy()
    blocked: list[str] = []
    servers = start(data)
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(
                executable_path=os.environ.get("QA_CHROME") or None,
                args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
            )
            context = await browser.new_context(viewport={"width": 1280, "height": 800})

            async def with_policy(route):
                response = await route.fetch()
                headers = dict(response.headers)
                if "text/html" in headers.get("content-type", ""):
                    headers["content-security-policy"] = policy
                await route.fulfill(response=response, headers=headers)

            await context.route(f"{BASE}/**", with_policy)
            await context.add_init_script(
                "document.addEventListener('securitypolicyviolation', (e) =>"
                " console.error(`CSP ${e.violatedDirective} ${e.blockedURI}`))"
            )
            page = await context.new_page()
            page.on("console", lambda m: m.type == "error" and "CSP" in m.text and blocked.append(m.text))
            page.on("pageerror", lambda error: blocked.append(f"pageerror {error}"))

            await page.goto(BASE)
            await page.wait_for_timeout(1500)
            response = await page.request.post(
                f"{BASE}/api/auth/signup",
                data={"email": "csp@example.com", "password": "pencil-1234", "display_name": "점검", "agree_terms": True},
            )
            assert response.ok, await response.text()

            # 캐릭터를 하나 만들어서 그림과 영상이 나오는 화면까지 본다.
            created = await page.request.post(
                f"{BASE}/api/characters",
                multipart={
                    "name": "점검",
                    "rights_confirmed": "true",
                    "images": {"name": "c.png", "mimeType": "image/png", "buffer": sample.read_bytes()},
                },
            )
            assert created.ok, await created.text()
            character_id = (await created.json())["id"]
            await page.request.post(f"{BASE}/api/characters/{character_id}/generate")
            await page.wait_for_timeout(3000)
            pages = ["/", f"/characters/{character_id}", "/characters/new", "/study", "/stats", "/friends", "/rooms"]
            for path in pages + ["/account", "/privacy", "/terms", "/login"]:
                await page.goto(f"{BASE}{path}")
                await page.wait_for_timeout(2500)
                if path == "/study":
                    await page.keyboard.press("Space")
                    await page.wait_for_timeout(2000)
            await browser.close()
    finally:
        for server in servers:
            try:
                os.killpg(os.getpgid(server.pid), signal.SIGTERM)
            except ProcessLookupError:
                pass

    for item in blocked:
        print(item)
    print(f"정책에 막힌 것 {len(blocked)}개")
    return 1 if blocked else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(run()))
