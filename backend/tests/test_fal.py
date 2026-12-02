import json
import subprocess
from io import BytesIO

import httpx
import pytest
from PIL import Image

from app.generators.base import GenerationError
from app.generators.fal import MOTIONS, QUEUE_URL, FalClient, FalGenerator

MODEL = "minimax/h3-max/image-to-video"
STATUS_URL = f"{QUEUE_URL}/minimax/h3-max/requests/req-1/status"
RESPONSE_URL = f"{QUEUE_URL}/minimax/h3-max/requests/req-1"
VIDEO_URL = "https://files.example.com/out.mp4"


def scene_png(size=(1280, 704)) -> bytes:
    buffer = BytesIO()
    Image.new("RGB", size, (60, 70, 110)).save(buffer, format="PNG")
    return buffer.getvalue()


@pytest.fixture(scope="module")
def tiny_mp4(tmp_path_factory) -> bytes:
    """소리가 들어 있는 1초짜리 작은 영상. 외부 API가 돌려주는 결과를 흉내 낸다."""
    path = tmp_path_factory.mktemp("fal") / "clip.mp4"
    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error",
            "-f", "lavfi", "-i", "testsrc=size=320x176:rate=24:duration=1",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
            "-pix_fmt", "yuv420p", "-shortest", str(path),
        ],
        check=True,
    )  # fmt: skip
    return path.read_bytes()


class FakeFal:
    """fal 대기열 API를 흉내 내는 가짜 서버"""

    def __init__(self, video: bytes = b"", statuses=("IN_QUEUE", "IN_PROGRESS", "COMPLETED"), fail=None):
        self.video = video
        self.statuses = list(statuses)
        self.fail = fail or {}
        self.submitted: list[dict] = []
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        url = str(request.url)
        if url == VIDEO_URL:
            return httpx.Response(200, content=self.video)
        if request.method == "POST":
            if "submit" in self.fail:
                return httpx.Response(self.fail["submit"], json={"detail": "nope"})
            self.submitted.append(json.loads(request.content))
            return httpx.Response(
                200, json={"request_id": "req-1", "status_url": STATUS_URL, "response_url": RESPONSE_URL}
            )
        if url == STATUS_URL:
            status = self.statuses.pop(0) if len(self.statuses) > 1 else self.statuses[0]
            return httpx.Response(200 if status == "COMPLETED" else 202, json={"status": status})
        if url == RESPONSE_URL:
            if "result" in self.fail:
                return httpx.Response(self.fail["result"], json={"detail": "bad input"})
            return httpx.Response(200, json={"video": {"url": VIDEO_URL}})
        return httpx.Response(404)


def make_generator(server: FakeFal) -> FalGenerator:
    client = FalClient("test-key", timeout_sec=5, transport=httpx.MockTransport(server))
    return FalGenerator(client, MODEL, poll_sec=0)


def test_run_waits_until_completed_and_returns_result():
    server = FakeFal()
    client = FalClient("test-key", timeout_sec=5, transport=httpx.MockTransport(server))

    result = client.run(MODEL, {"prompt": "hi"}, poll_sec=0)

    assert result["video"]["url"] == VIDEO_URL
    assert str(server.requests[0].url) == f"{QUEUE_URL}/{MODEL}"
    assert [str(r.url) for r in server.requests].count(STATUS_URL) == 3
    assert all(r.headers["Authorization"] == "Key test-key" for r in server.requests)


def test_download_does_not_send_api_key():
    server = FakeFal(video=b"video-bytes")
    client = FalClient("test-key", transport=httpx.MockTransport(server))

    assert client.download(VIDEO_URL) == b"video-bytes"
    assert "Authorization" not in server.requests[-1].headers


@pytest.mark.parametrize(
    ("fail", "expected"),
    [
        ({"submit": 401}, "API 키"),
        ({"submit": 403}, "API 키"),
        ({"submit": 402}, "크레딧"),
        ({"submit": 500}, "오류"),
        ({"result": 422}, "거절"),
        # 작업이 등록된 뒤의 403은 키 문제가 아니다.
        ({"result": 403}, "거절"),
        ({"result": 500}, "오류"),
    ],
)
def test_errors_become_readable_messages(fail, expected):
    server = FakeFal(statuses=("COMPLETED",), fail=fail)
    client = FalClient("test-key", timeout_sec=5, transport=httpx.MockTransport(server))

    with pytest.raises(GenerationError, match=expected):
        client.run(MODEL, {"prompt": "hi"}, poll_sec=0)


def test_locked_account_is_reported_as_missing_credit():
    """잔액이 바닥나면 fal은 402가 아니라 403과 함께 계정이 잠겼다고 알려 준다."""

    def server(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            return httpx.Response(200, json={"status_url": STATUS_URL, "response_url": RESPONSE_URL})
        if str(request.url) == STATUS_URL:
            return httpx.Response(200, json={"status": "COMPLETED"})
        detail = "User is locked. Reason: Exhausted balance. Top up your balance at fal.ai/dashboard/billing."
        return httpx.Response(403, json={"detail": detail})

    client = FalClient("test-key", timeout_sec=5, transport=httpx.MockTransport(server))

    with pytest.raises(GenerationError, match="크레딧"):
        client.run(MODEL, {"prompt": "hi"}, poll_sec=0)


def test_safety_rejection_is_explained(caplog):
    def server(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            return httpx.Response(200, json={"status_url": STATUS_URL, "response_url": RESPONSE_URL})
        if str(request.url) == STATUS_URL:
            return httpx.Response(200, json={"status": "COMPLETED"})
        return httpx.Response(403, json={"detail": [{"type": "content_policy_violation", "msg": "flagged"}]})

    client = FalClient("secret-key", timeout_sec=5, transport=httpx.MockTransport(server))

    with caplog.at_level("WARNING"), pytest.raises(GenerationError, match="안전 검사"):
        client.run(MODEL, {"prompt": "hi"}, poll_sec=0)

    # 원인을 확인할 수 있게 받은 내용을 남기되, 키는 남기지 않는다.
    assert "content_policy_violation" in caplog.text
    assert "secret-key" not in caplog.text


def test_run_gives_up_after_timeout():
    server = FakeFal(statuses=("IN_PROGRESS",))
    client = FalClient("test-key", timeout_sec=0, transport=httpx.MockTransport(server))

    with pytest.raises(GenerationError, match="오래"):
        client.run(MODEL, {"prompt": "hi"}, poll_sec=0)


def test_make_figures_uses_uploaded_scene_as_is():
    generator = make_generator(FakeFal())

    figures = generator.make_figures({}, [scene_png()], "my-room", count=3)

    assert len(figures) == 1
    assert Image.open(BytesIO(figures[0])).size == (1280, 704)


def test_make_figures_rejects_portrait_image():
    generator = make_generator(FakeFal())

    with pytest.raises(GenerationError, match="가로로 긴"):
        generator.make_figures({}, [scene_png(size=(640, 1496))], "my-room", count=3)


def test_make_loops_requests_two_looping_clips(tiny_mp4):
    server = FakeFal(video=tiny_mp4, statuses=("COMPLETED",))
    generator = make_generator(server)

    loops = generator.make_loops(scene_png(), {}, "my-room")

    assert [payload["prompt"] for payload in server.submitted] == [MOTIONS["study"], MOTIONS["break"]]
    for payload in server.submitted:
        # 같은 그림을 첫 장면과 끝 장면으로 넘겨야 반복 재생이 매끄럽다.
        assert payload["image_url"].startswith("data:image/png;base64,")
        assert payload["end_image_url"] == payload["image_url"]
        assert payload["resolution"] == "768P"
        assert payload["duration"] == 5

    assert loops.study_mp4 and loops.study_webm and loops.break_mp4 and loops.break_webm
    assert Image.open(BytesIO(loops.poster_jpg)).format == "JPEG"
    assert Image.open(BytesIO(loops.icon_png)).size == (256, 256)
    # 영상만 보여 주는 캐릭터라 방 안에 앉힐 컷아웃은 만들지 않는다.
    assert loops.cutout_png is None


def test_loops_have_no_audio(tiny_mp4, tmp_path):
    generator = make_generator(FakeFal(video=tiny_mp4, statuses=("COMPLETED",)))
    loops = generator.make_loops(scene_png(), {}, "my-room")

    out = tmp_path / "study.mp4"
    out.write_bytes(loops.study_mp4)
    streams = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(out)],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    assert streams == ["video"]


def test_failed_break_clip_keeps_the_paid_study_clip(tiny_mp4):
    """두 번째 영상이 실패해도 이미 만든 공부 영상은 버리지 않는다."""
    calls = {"submit": 0}

    def server(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url == VIDEO_URL:
            return httpx.Response(200, content=tiny_mp4)
        if request.method == "POST":
            calls["submit"] += 1
            return httpx.Response(200, json={"status_url": STATUS_URL, "response_url": RESPONSE_URL})
        if url == STATUS_URL:
            return httpx.Response(200, json={"status": "COMPLETED"})
        if calls["submit"] == 1:
            return httpx.Response(200, json={"video": {"url": VIDEO_URL}})
        return httpx.Response(403, json={"detail": "forbidden"})

    client = FalClient("test-key", timeout_sec=5, transport=httpx.MockTransport(server))
    loops = FalGenerator(client, MODEL, poll_sec=0).make_loops(scene_png(), {}, "my-room")

    assert calls["submit"] == 2
    assert loops.study_mp4 and loops.poster_jpg
    assert loops.break_mp4 == loops.study_mp4 and loops.break_webm == loops.study_webm


def test_failed_study_clip_fails_the_job():
    generator = make_generator(FakeFal(statuses=("COMPLETED",), fail={"result": 403}))

    with pytest.raises(GenerationError, match="거절"):
        generator.make_loops(scene_png(), {}, "my-room")


def test_missing_video_in_result_is_reported():
    generator = make_generator(FakeFal(statuses=("COMPLETED",)))
    generator.client.run = lambda *args, **kwargs: {"video": None}

    with pytest.raises(GenerationError, match="만들어지지 않았어요"):
        generator.make_loops(scene_png(), {}, "my-room")
