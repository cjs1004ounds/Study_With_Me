import base64
import json
import subprocess
from io import BytesIO

import httpx
import numpy as np
import pytest
from PIL import Image, ImageDraw

from app.generators.base import GenerationError
from app.generators.fal import FalClient
from app.generators.gemini import GeminiClient, GeminiPainter
from app.generators.stage import (
    SEAM_VERSION,
    STAGE_SIZE,
    finish_seam,
    fit_stage,
    hand_columns,
    hand_reach,
    is_stage_picture,
    key_clip,
    key_frame,
    smooth_hand_columns,
    stage_template,
)
from app.generators.stage_generator import MOTIONS, StageGenerator
from tests.test_fal import MODEL, FakeFal

W, H = 640, 352
DESK_TOP = 262
GREEN, MAGENTA = (8, 226, 12), (238, 8, 152)
SKIN, NAVY, HAIR = (250, 225, 205), (60, 66, 120), (232, 196, 110)


def stage_frame(shift: int = 0, green=GREEN, magenta=MAGENTA, reach: int = 12) -> Image.Image:
    """초록 배경, 테두리가 있는 자홍 책상, 그 뒤에 앉은 캐릭터 한 장면"""
    image = Image.new("RGB", (W, H), green)
    draw = ImageDraw.Draw(image)
    # 책상 뒤로 넘어가는 머리카락과 몸
    draw.ellipse([230, 60, 410, 330], fill=HAIR, outline=(20, 20, 20), width=3)
    draw.ellipse([262, 150, 378, 330], fill=NAVY, outline=(20, 20, 20), width=3)
    draw.ellipse([268 + shift, 70, 372 + shift, 170], fill=SKIN, outline=(20, 20, 20), width=3)
    # 책상: 윗면, 그림자 띠, 검은 테두리
    draw.rectangle([90, DESK_TOP, 550, H], fill=magenta, outline=(15, 15, 15), width=3)
    draw.rectangle([92, DESK_TOP + 22, 548, DESK_TOP + 30], fill=(150, 6, 96))
    draw.line([90, DESK_TOP + 21, 550, DESK_TOP + 21], fill=(15, 15, 15), width=3)
    # 책상 위에 올린 두 손
    draw.ellipse([278, DESK_TOP - 16, 318, DESK_TOP + reach], fill=SKIN, outline=(20, 20, 20), width=2)
    draw.ellipse([326, DESK_TOP - 16, 366, DESK_TOP + reach], fill=SKIN, outline=(20, 20, 20), width=2)
    return image


def png(image: Image.Image) -> bytes:
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


@pytest.fixture(scope="module")
def stage_mp4(tmp_path_factory) -> bytes:
    """머리가 좌우로 조금 움직이는 12장면짜리 무대 영상"""
    folder = tmp_path_factory.mktemp("stage")
    for index in range(12):
        stage_frame(shift=(index % 4) - 2).save(folder / f"f{index:02d}.png")
    out = folder / "stage.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i", str(folder / "f%02d.png"),
         "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", str(out)],
        check=True,
    )  # fmt: skip
    return out.read_bytes()


def decode(mp4: bytes, tmp_path, width: int, height: int) -> np.ndarray:
    path = tmp_path / "decoded.mp4"
    path.write_bytes(mp4)
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True, check=True,
    ).stdout  # fmt: skip
    return np.frombuffer(raw, dtype=np.uint8).reshape(-1, height, width, 3)


def test_template_is_a_stage_picture():
    template = stage_template()

    assert is_stage_picture(template)
    with Image.open(BytesIO(template)) as image:
        assert image.size == STAGE_SIZE
        assert image.getpixel((10, 10)) == (0, 255, 0)
        assert image.getpixel((10, STAGE_SIZE[1] - 10)) == (255, 0, 255)


def test_ordinary_pictures_are_not_stage_pictures():
    assert is_stage_picture(png(stage_frame()))
    assert not is_stage_picture(png(Image.new("RGB", (640, 352), (60, 70, 110))))
    # 초록 배경만 있고 책상이 없는 그림
    assert not is_stage_picture(png(Image.new("RGB", (640, 352), GREEN)))
    # 세로 그림
    assert not is_stage_picture(png(stage_frame().rotate(90, expand=True)))
    assert not is_stage_picture(b"not an image")


def test_fit_stage_pads_other_shapes_with_the_background():
    square = stage_frame().crop((144, 0, 496, 352))

    fitted = Image.open(BytesIO(fit_stage(png(square))))

    assert fitted.size == STAGE_SIZE
    # 양옆의 남는 곳은 배경색, 책상은 바닥에 붙어 있다.
    r, g, b = fitted.getpixel((20, 100))
    assert g > 200 and r < 40 and b < 40
    assert is_stage_picture(png(fitted))


def test_key_clip_keeps_only_the_character(stage_mp4, tmp_path):
    src = tmp_path / "src.mp4"
    src.write_bytes(stage_mp4)

    clip = key_clip(src, tmp_path / "out")

    assert clip.frames == 12 and clip.fps == 24
    # 책상선은 원본의 책상 윗줄, 가운데는 몸의 가운데
    assert 0 < clip.edge < clip.height
    assert abs(clip.center_x + clip.offset_x - 320) <= 4

    frames = decode(clip.stacked_mp4, tmp_path, clip.width, clip.height * 2)
    assert len(frames) == 12
    color, matte = frames[0][: clip.height], frames[0][clip.height :, :, 0]

    def at(x, y):
        return x - clip.offset_x, y - (DESK_TOP - clip.edge)

    # 얼굴과 손은 남는다.
    fx, fy = at(320, 120)
    assert matte[fy, fx] > 230
    assert abs(int(color[fy, fx][0]) - SKIN[0]) < 20
    hx, hy = at(298, DESK_TOP)
    assert matte[hy, hx] > 200
    # 초록 배경은 빠진다.
    assert matte[5, 5] < 25
    # 책상 뒤로 넘어간 몸과 머리카락은 책상선 아래에서 보이지 않는다.
    bx, by = at(250, DESK_TOP + 14)
    assert by >= clip.height or matte[by, bx] < 25
    # 책상 테두리의 검은 선도 남지 않는다. (손에서 떨어진 곳)
    lx, ly = at(250, DESK_TOP + 1)
    assert matte[ly, lx] < 25


@pytest.mark.parametrize(
    ("green", "magenta"),
    [
        ((8, 226, 12), (238, 8, 152)),
        # 그림 모델이 실제로 칠한 색. 더 어둡고 덜 선명하다.
        ((40, 205, 53), (209, 31, 166)),
        ((70, 190, 80), (190, 50, 160)),
        ((0, 255, 0), (255, 0, 255)),
    ],
)
def test_background_is_fully_removed_whatever_its_exact_color(green, magenta):
    frame = np.asarray(stage_frame(green=green, magenta=magenta))

    color, alpha, edge = key_frame(frame)

    # 책상 윗줄에는 검은 테두리가 있어서 자홍색은 몇 줄 아래에서 시작한다.
    assert abs(edge - DESK_TOP) <= 4
    # 배경과 책상 한가운데는 완전히 투명해야 한다. 조금이라도 남으면 화면에 색이 옅게 비친다.
    assert alpha[20, 20] == 0 and alpha[150, 600] == 0
    assert alpha[DESK_TOP + 60, 320] == 0
    # 얼굴과 몸은 그대로 남는다.
    assert alpha[120, 320] == 1 and alpha[220, 320] == 1


def test_first_frame_is_a_transparent_picture(stage_mp4, tmp_path):
    src = tmp_path / "src.mp4"
    src.write_bytes(stage_mp4)

    clip = key_clip(src, tmp_path / "out")

    first = Image.open(BytesIO(clip.first_png))
    assert first.mode == "RGBA" and first.size == (clip.width, clip.height)
    assert first.getpixel((3, 3))[3] < 20
    assert first.getpixel((int(clip.center_x), clip.edge - 150))[3] > 230


def test_key_clip_rejects_a_video_without_a_desk(tmp_path):
    src = tmp_path / "plain.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error",
         "-f", "lavfi", "-i", "color=c=0x08e20c:size=320x176:rate=24:duration=0.5",
         "-pix_fmt", "yuv420p", str(src)],
        check=True,
    )  # fmt: skip

    with pytest.raises(GenerationError, match="책상"):
        key_clip(src, tmp_path / "out")


class FakePainter:
    """정해 둔 그림을 차례로 돌려준다. 다 쓰면 마지막 그림을 계속 돌려준다."""

    def __init__(self, *pictures: bytes) -> None:
        self.pictures = list(pictures)
        self.calls: list[tuple[bytes, list[bytes]]] = []

    def paint(self, template: bytes, sources: list[bytes]) -> bytes:
        self.calls.append((template, sources))
        return self.pictures[min(len(self.calls), len(self.pictures)) - 1]


def make_generator(server: FakeFal, painter=None, paint_tries: int = 2) -> StageGenerator:
    client = FalClient("test-key", timeout_sec=5, transport=httpx.MockTransport(server))
    return StageGenerator(client, MODEL, painter=painter, poll_sec=0, paint_tries=paint_tries)


def character_png() -> bytes:
    return png(Image.new("RGB", (400, 600), (240, 240, 240)))


def test_figures_are_painted_from_the_character_picture():
    painter = FakePainter(png(stage_frame()))
    generator = make_generator(FakeFal(), painter)

    figures = generator.make_figures({}, [character_png()], "my-room", 1)

    assert len(figures) == 1
    assert Image.open(BytesIO(figures[0])).size == STAGE_SIZE
    template, sources = painter.calls[0]
    assert is_stage_picture(template) and len(sources) == 1


def test_an_uploaded_stage_picture_is_used_as_it_is():
    painter = FakePainter(b"")
    generator = make_generator(FakeFal(), painter)

    figures = generator.make_figures({}, [png(stage_frame())], "my-room", 1)

    assert painter.calls == []
    assert is_stage_picture(figures[0])


def test_painting_needs_a_painter_or_a_ready_picture():
    with pytest.raises(GenerationError, match="직접 만든 그림"):
        make_generator(FakeFal()).make_figures({}, [character_png()], "my-room", 1)


def test_a_painting_without_the_stage_is_rejected():
    painter = FakePainter(character_png())

    with pytest.raises(GenerationError, match="다시 그려"):
        make_generator(FakeFal(), painter).make_figures({}, [character_png()], "my-room", 1)


def test_loops_are_keyed_and_described_for_the_room(stage_mp4):
    server = FakeFal(video=stage_mp4, statuses=("COMPLETED",))
    loops = make_generator(server).make_loops(png(stage_frame()), {}, "my-room")

    # 영상 두 개를 같은 그림으로 시작하고 끝나게 요청한다.
    assert [body["prompt"] for body in server.submitted] == [MOTIONS["study"], MOTIONS["break"]]
    assert all(body["image_url"] == body["end_image_url"] for body in server.submitted)
    assert all(body["prompt_expansion_mode"] == "disabled" for body in server.submitted)

    assert loops.study_webm is None and loops.break_webm is None
    assert loops.study_mp4[4:8] == b"ftyp" and loops.break_mp4[4:8] == b"ftyp"
    meta = loops.cutout_meta
    assert meta["style"] == "stage"
    for mode in ("study", "break"):
        assert set(meta[mode]) == {"width", "height", "edge", "center_x", "fps", "frames", "seam"}
        assert meta[mode]["seam"] == SEAM_VERSION
    # 배경을 빼기 전의 원본 영상도 넘겨서 남겨 둔다.
    assert set(loops.raw_clips) == {"study", "break"}
    assert loops.raw_clips["study"] == stage_mp4
    assert Image.open(BytesIO(loops.cutout_png)).mode == "RGBA"
    assert Image.open(BytesIO(loops.icon_png)).size == (256, 256)
    assert Image.open(BytesIO(loops.poster_jpg)).format == "JPEG"


def test_a_picture_that_cannot_be_keyed_stops_before_paying(stage_mp4):
    server = FakeFal(video=stage_mp4, statuses=("COMPLETED",))
    generator = make_generator(server)

    # 책상이 없는 그림
    with pytest.raises(GenerationError, match="책상"):
        generator.make_loops(png(Image.new("RGB", (640, 352), GREEN)), {}, "my-room")
    # 캐릭터가 없는 빈 무대
    with pytest.raises(GenerationError, match="깔끔하게"):
        generator.make_loops(stage_template(), {}, "my-room")

    assert server.submitted == []


def test_painter_sends_the_template_first_and_reads_the_picture():
    seen: list[httpx.Request] = []
    picture = png(stage_frame())

    def server(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        part = {"inlineData": {"mimeType": "image/png", "data": base64.b64encode(picture).decode()}}
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "여기요"}, part]}}]})

    client = GeminiClient("secret-key", "image-model", transport=httpx.MockTransport(server))

    drawn = GeminiPainter(client).paint(stage_template(), [character_png(), character_png()])

    assert drawn == picture
    assert str(seen[0].url).endswith("/models/image-model:generateContent")
    parts = json.loads(seen[0].content)["contents"][0]["parts"]
    # 빈 무대, 캐릭터 그림 두 장, 그리고 요청 문구
    assert [("inline_data" in part) for part in parts] == [True, True, True, False]
    assert "magenta desk" in parts[-1]["text"]


def test_painter_explains_when_no_picture_comes_back():
    def server(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "그릴 수 없어요"}]}}]})

    client = GeminiClient("secret-key", "image-model", transport=httpx.MockTransport(server))

    with pytest.raises(GenerationError, match="그림을 받아 오지"):
        GeminiPainter(client).paint(stage_template(), [character_png()])


DARK_NAVY = (34, 36, 62)


def sleeve_frame() -> np.ndarray:
    """어두운 소매가 책상에 닿아 있고, 한 손은 책상 위로 깊이, 소매 끝은 얕게 걸친 장면"""
    image = Image.new("RGB", (W, H), GREEN)
    draw = ImageDraw.Draw(image)
    # 책상선까지 내려온 어두운 소매 (테두리 선과 비슷하게 어둡다)
    draw.rectangle([200, 200, 440, DESK_TOP + 2], fill=DARK_NAVY)
    # 책상과 검은 테두리
    draw.rectangle([90, DESK_TOP, 550, H], fill=MAGENTA)
    draw.line([90, DESK_TOP, 550, DESK_TOP], fill=(15, 15, 15), width=3)
    # 다시 그린 소매 아랫부분 (테두리를 덮는다), 얕게 걸친 소매 끝, 깊이 내려온 손
    draw.rectangle([200, DESK_TOP - 4, 440, DESK_TOP + 1], fill=DARK_NAVY)
    draw.rectangle([400, DESK_TOP, 430, DESK_TOP + 3], fill=DARK_NAVY)
    draw.ellipse([260, DESK_TOP - 20, 320, DESK_TOP + 14], fill=SKIN, outline=(20, 20, 20), width=2)
    return np.asarray(image)


def test_dark_sleeves_on_the_desk_are_kept_and_the_desk_border_is_removed():
    _, alpha, edge = key_frame(sleeve_frame())

    assert abs(edge - DESK_TOP) <= 2
    # 책상선 바로 위의 어두운 소매는 그대로 남는다. (예전에는 네모나게 파였다)
    assert alpha[edge - 3, 210:430].min() > 0.9
    # 소매가 없는 자리의 책상 테두리 선은 지워진다.
    assert alpha[edge - 1 : edge + 2, 100:180].max() < 0.1
    assert alpha[edge - 1 : edge + 2, 460:540].max() < 0.1


def test_only_deep_shapes_below_the_desk_count_as_hands():
    _, alpha, edge = key_frame(sleeve_frame())

    hands = hand_columns(alpha, edge)

    # 깊이 내려온 손은 손이고, 얕게 걸친 소매 끝은 아니다.
    assert hands[270:310].all()
    assert not hands[400:431].any()
    assert not hands[:250].any()


def test_hand_columns_are_steadied_over_neighbouring_frames():
    masks = np.zeros((6, 60), dtype=bool)
    masks[2, 20:30] = True  # 한 장면에만 잡힌 손

    steady = smooth_hand_columns(masks)

    # 앞뒤 두 장면까지 이어지고, 영상의 처음과 끝도 이어서 본다.
    assert steady[0:5, 25].min() == 1.0
    assert steady[5, 25] == 0.0
    loop = np.zeros((6, 60), dtype=bool)
    loop[0, 20:30] = True
    assert smooth_hand_columns(loop)[5, 25] == 1.0
    # 가로 경계는 부드럽게 넘어간다.
    assert 0.0 < steady[2, 17] < 1.0


def test_finish_seam_cuts_straight_and_keeps_hands():
    color, alpha, edge = key_frame(sleeve_frame())
    hands = smooth_hand_columns(hand_columns(alpha, edge)[None, :])[0]

    _, finished = finish_seam(color, alpha, edge, hands)

    # 손 아래쪽은 남고, 얕게 걸친 소매 끝은 책상선에서 끊긴다.
    assert finished[edge + 8, 285:295].min() > 0.9
    assert finished[edge:, 405:425].max() == 0.0
    # 책상선 위는 건드리지 않는다.
    assert np.array_equal(finished[:edge], alpha[:edge])


def test_finish_seam_can_fill_notches_left_by_older_keying():
    alpha = np.zeros((100, 40), dtype=np.float32)
    alpha[:80] = 1.0
    alpha[76:80, 10:20] = 0.0  # 책상선 바로 위가 네모나게 파인 자리
    color = np.zeros((100, 40, 3), dtype=np.uint8)

    _, plain = finish_seam(color, alpha, 80, np.zeros(40))
    _, filled = finish_seam(color, alpha, 80, np.zeros(40), fill_notches=True)

    assert plain[76:80, 10:20].max() == 0.0
    assert filled[76:80, 10:20].min() == 1.0
    assert filled[80:].max() == 0.0


def test_finish_seam_drops_small_shallow_pieces_beside_the_hands():
    alpha = np.zeros((300, 200), dtype=np.float32)
    alpha[:200] = 1.0
    alpha[200:214, 20:60] = 1.0  # 책상 위로 내려온 두 손
    alpha[200:214, 100:140] = 1.0
    alpha[200:208, 75:85] = 1.0  # 두 손 사이의 연필 끝
    alpha[200:208, 150:160] = 1.0  # 손 바깥쪽에 걸친 소매 단추
    color = np.full((300, 200, 3), 220, dtype=np.uint8)

    _, finished = finish_seam(color, alpha, 200, np.ones(200))

    assert finished[200:214, 20:60].min() == 1.0
    assert finished[200:208, 75:85].min() == 1.0
    assert finished[200:, 150:160].max() == 0.0


def test_hand_reach_measures_how_far_hands_come_onto_the_desk():
    deep, shallow = hand_reach(png(stage_frame(reach=20))), hand_reach(png(stage_frame(reach=4)))

    assert deep > shallow > 0
    assert abs(deep - 20 / H) < 0.01
    assert hand_reach(png(Image.new("RGB", (W, H), GREEN))) == 0.0


def test_pictures_with_shallow_hands_are_painted_again_and_the_better_one_is_kept():
    shallow, deep = png(stage_frame(reach=2)), png(stage_frame(reach=20))
    painter = FakePainter(shallow, deep)

    figures = make_generator(FakeFal(), painter).make_figures({}, [character_png()], "my-room", 1)

    assert len(painter.calls) == 2
    assert hand_reach(figures[0]) > 0.04


def test_repainting_stops_at_the_limit_and_keeps_the_best_try():
    painter = FakePainter(png(stage_frame(reach=6)), png(stage_frame(reach=2)))

    figures = make_generator(FakeFal(), painter, paint_tries=2).make_figures({}, [character_png()], "my-room", 1)

    assert len(painter.calls) == 2
    assert hand_reach(figures[0]) > hand_reach(png(stage_frame(reach=2)))


def test_a_good_picture_is_not_painted_again():
    painter = FakePainter(png(stage_frame(reach=20)))

    make_generator(FakeFal(), painter, paint_tries=3).make_figures({}, [character_png()], "my-room", 1)

    assert len(painter.calls) == 1


def test_a_broken_retry_does_not_throw_away_a_usable_picture():
    painter = FakePainter(png(stage_frame(reach=4)), character_png())

    figures = make_generator(FakeFal(), painter).make_figures({}, [character_png()], "my-room", 1)

    assert is_stage_picture(figures[0])
