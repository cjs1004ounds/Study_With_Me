"""친구 기능을 두 사람이 쓰듯이 브라우저 두 개로 돌려 보고 화면을 남긴다.

가짜 생성기로 백엔드를 띄우고, 두 사람이 가입해서 초대 링크로 친구가 되고, 불빛을 보내고,
한 사람이 공부를 시작했을 때 다른 사람 화면에 상태가 바뀌는지 본다.

사용법:
    python scripts/qa/friends.py --tag desktop --width 1440 --height 900
    python scripts/qa/friends.py --tag phone --width 390 --height 844

결과는 qa-out/friends-<tag>/ 에 화면 그림과 findings.json으로 남는다. 문제가 있으면 종료 코드가 1이다.
"""

import argparse
import asyncio
import json
import os
import re
import shutil
import signal
import sys
import time
from pathlib import Path

from playwright.async_api import Page, async_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from walkthrough import BASE, CUT_OFF_JS, ROOT, start_servers  # noqa: E402

PASSWORD = "pencil-1234"


class Watch:
    """화면 오류와 실패한 요청을 모은다."""

    def __init__(self, out: Path):
        self.out = out
        self.findings: list[dict] = []

    def attach(self, page: Page, who: str) -> None:
        page.on("pageerror", lambda error: self.add("pageerror", who, str(error)))
        page.on(
            "console",
            lambda message: message.type == "error" and self.add("console", who, message.text),
        )
        page.on(
            "response",
            lambda response: response.status >= 500 and self.add("http", who, f"{response.status} {response.url}"),
        )

    def add(self, kind: str, who: str, detail: str) -> None:
        self.findings.append({"kind": kind, "who": who, "detail": detail})

    async def shot(self, page: Page, name: str, who: str) -> None:
        await page.wait_for_timeout(400)
        await page.screenshot(path=str(self.out / f"{name}.png"), full_page=True)
        overflow = await page.evaluate("() => document.documentElement.scrollWidth - innerWidth")
        if overflow > 1:
            self.add("overflow", who, f"{name}: {overflow}px")
        cut = await page.evaluate(CUT_OFF_JS)
        if cut:
            self.add("cut-off", who, f"{name}: {cut}")


async def signup(page: Page, email: str, name: str, log: Path) -> None:
    # 인증 코드를 받는다. 점검 서버는 메일을 보내지 않고 로그에 남기므로 거기서 꺼낸다.
    sent = await page.request.post(f"{BASE}/api/auth/signup/code", data={"email": email})
    assert sent.ok, await sent.text()
    await asyncio.sleep(0.3)
    code = re.findall(rf"to={re.escape(email)} .*?가입 인증 코드는 (\d{{6}})", log.read_text(), re.S)[-1]
    response = await page.request.post(
        f"{BASE}/api/auth/signup",
        data={"email": email, "password": PASSWORD, "display_name": name, "code": code, "agree_terms": True},
    )
    assert response.ok, await response.text()


async def run(tag: str, width: int, height: int) -> int:
    out = ROOT / "qa-out" / f"friends-{tag}"
    data = out / "server"
    shutil.rmtree(out, ignore_errors=True)
    data.mkdir(parents=True)
    watch = Watch(out)
    servers = start_servers(data)
    stamp = int(time.time())
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(
                executable_path=os.environ.get("QA_CHROME") or None,
                args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
            )
            phone = width < 600
            options = {"viewport": {"width": width, "height": height}, "has_touch": phone, "is_mobile": phone}
            a_context = await browser.new_context(**options)
            if phone:
                # 리눅스 크롬에는 공유 창이 없어서, 휴대폰처럼 공유 창이 있는 척하고 넘긴 내용을 남긴다.
                await a_context.add_init_script(
                    "navigator.share = (data) => { window.__shared = data; return Promise.resolve() }"
                )
            a = await a_context.new_page()
            b = await (await browser.new_context(**options)).new_page()
            await a.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
            watch.attach(a, "A")
            watch.attach(b, "B")

            await a.goto(BASE)
            await b.goto(BASE)
            await signup(a, f"a-{stamp}@example.com", "공부왕", data / "api.log")
            await signup(b, f"b-{stamp}@example.com", "새벽반", data / "api.log")

            # A가 친구 화면을 열고 초대 링크를 복사한다.
            await a.goto(f"{BASE}/friends")
            await a.get_by_role("button", name="초대 링크 복사").click()
            link = await a.evaluate("() => navigator.clipboard.readText()")
            await watch.shot(a, "01-a-empty", "A")

            if phone:
                await a.get_by_role("button", name="초대 링크 보내기").click()
                shared = await a.evaluate("() => window.__shared")
                if not shared or shared.get("url") != link:
                    watch.add("share", "A", f"공유 창에 넘긴 내용이 이상함: {shared}")

            # B가 링크를 열고 친구 신청을 보낸다.
            await b.goto(link)
            await b.get_by_role("button", name="친구 신청 보내기").wait_for()
            await watch.shot(b, "02-b-invite", "B")
            await b.get_by_role("button", name="친구 신청 보내기").click()
            await b.get_by_text("친구 신청을 보냈어요.").wait_for()
            await watch.shot(b, "02b-b-outgoing", "B")

            # A가 신청을 받는다. 위쪽 메뉴에 새 소식이 보여야 한다.
            await a.goto(BASE)
            await a.locator(".nav-badge").wait_for()
            await a.goto(f"{BASE}/friends")
            await a.get_by_role("button", name="수락").wait_for()
            await watch.shot(a, "03-a-request", "A")
            await a.get_by_role("button", name="수락").click()
            await a.get_by_text("이제 친구예요!").wait_for()

            # B가 공부를 시작한다.
            await b.goto(f"{BASE}/study")
            await b.wait_for_timeout(1500)
            await b.keyboard.press("Space")
            await b.wait_for_timeout(1500)

            # A가 불빛을 보낸다.
            await a.reload()
            await a.get_by_text("집중 중").first.wait_for()
            await a.get_by_role("button", name="불빛 보내기").click()
            await watch.shot(a, "04-a-cheer-picker", "A")
            await a.get_by_role("button", name="같이 힘내자!").click()
            await a.get_by_text("불빛을 보냈어요.").wait_for()
            await watch.shot(a, "05-a-friends", "A")

            # B가 받은 불빛을 본다.
            await b.goto(f"{BASE}/friends")
            await b.get_by_text("같이 힘내자!").wait_for()
            await watch.shot(b, "06-b-friends", "B")

            # B가 상태를 숨기면 A에게 비공개로 보인다.
            await b.get_by_label("지금 공부 중인지, 쉬는 중인지").uncheck()
            await b.get_by_label("오늘 공부한 시간과 목표").uncheck()
            await b.wait_for_timeout(500)
            await a.reload()
            await a.get_by_text("상태 비공개").wait_for()
            await watch.shot(a, "07-a-hidden", "A")

            # A가 공부방을 만들고 초대 링크를 복사한다.
            await a.goto(f"{BASE}/rooms")
            await a.get_by_label("새 공부방").fill("기말고사 같이 달리기")
            await a.get_by_role("button", name="만들기").click()
            await a.get_by_role("button", name="링크 복사").click()
            room_link = await a.evaluate("() => navigator.clipboard.readText()")
            room_url = a.url
            await watch.shot(a, "08-a-room-alone", "A")
            if phone:
                await a.get_by_role("button", name="초대 링크 보내기").click()
                shared = await a.evaluate("() => window.__shared")
                if not shared or shared.get("url") != room_link:
                    watch.add("share", "A", f"공유 창에 넘긴 내용이 이상함: {shared}")

            # B가 링크로 신청하고 기다린다.
            await b.goto(room_link)
            await b.get_by_role("button", name="들어가기 신청").click()
            await b.get_by_text("신청했어요.").wait_for()
            await watch.shot(b, "09-b-join-waiting", "B")

            # A가 수락하고, B는 기다리던 화면에서 방 안으로 들어온다.
            await a.reload()
            await a.get_by_role("button", name="수락").click()
            await a.get_by_text("새벽반").first.wait_for()
            await b.goto(room_url)
            await b.get_by_role("button", name="여기서 공부하기").click()
            # 앞에서 시작한 타이머가 이어서 돌고 있다.
            await b.wait_for_timeout(2500)
            await b.locator(".room-strip").wait_for()
            await watch.shot(b, "10-b-study-strip", "B")

            await a.reload()
            await a.locator(".room-tile.is-focus").wait_for()
            await watch.shot(a, "11-a-room-grid", "A")
            await a.goto(f"{BASE}/rooms")
            await watch.shot(a, "12-a-room-list", "A")
            await browser.close()
    except Exception as error:  # noqa: BLE001
        watch.add("step-failed", "-", repr(error))
    finally:
        for server in servers:
            try:
                os.killpg(os.getpgid(server.pid), signal.SIGTERM)
            except ProcessLookupError:
                pass

    (out / "findings.json").write_text(json.dumps(watch.findings, ensure_ascii=False, indent=2))
    for finding in watch.findings:
        print(f"[{finding['kind']}] {finding['who']}: {finding['detail']}")
    print(f"{len(watch.findings)}개 발견, 화면은 {out}")
    return 1 if watch.findings else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tag", default="desktop")
    parser.add_argument("--width", type=int, default=1440)
    parser.add_argument("--height", type=int, default=900)
    args = parser.parse_args()
    sys.exit(asyncio.run(run(args.tag, args.width, args.height)))
