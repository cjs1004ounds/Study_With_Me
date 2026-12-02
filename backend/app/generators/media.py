"""ffmpeg를 이용한 영상 후처리"""

import subprocess
import tempfile
from io import BytesIO
from pathlib import Path

from PIL import Image

from .base import GenerationError


def _run(args: list[str]) -> None:
    try:
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True, capture_output=True)
    except FileNotFoundError as exc:
        raise GenerationError("서버에 ffmpeg가 설치되어 있지 않아요.") from exc
    except subprocess.CalledProcessError as exc:
        raise GenerationError("영상 변환에 실패했어요.") from exc


def make_seamless(src: Path, dst: Path, fade_seconds: float = 0.4) -> None:
    """루프 이음새가 덜 보이도록 끝부분을 영상 앞부분과 겹쳐서 섞는다."""
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(src)],
        capture_output=True,
        text=True,
        check=False,
    )
    try:
        duration = float(probe.stdout.strip())
    except ValueError:
        duration = 0
    if duration <= fade_seconds * 3:
        dst.write_bytes(src.read_bytes())
        return

    body = duration - fade_seconds
    _run(
        [
            "-i",
            str(src),
            "-filter_complex",
            f"[0:v]split[a][b];[a]trim=0:{body},setpts=PTS-STARTPTS[main];"
            f"[b]trim={body}:{duration},setpts=PTS-STARTPTS[tail];"
            f"[main][tail]xfade=transition=fade:duration={fade_seconds}:offset={body - fade_seconds}[out]",
            "-map",
            "[out]",
            "-an",
            str(dst),
        ]
    )


def transcode(
    src: Path, out_base: Path, width: int = 1280, fps: int = 30, interpolate: bool = True
) -> tuple[bytes, bytes]:
    """웹에서 재생하기 좋은 webm, mp4 두 가지로 만든다. 소리는 뺀다.

    영상 생성 모델은 보통 16~24fps로 만들기 때문에, 움직임을 보고 중간 프레임을 채워 30fps로 맞춘다.
    선이 또렷한 그림체는 중간 프레임을 만들면 뭉개질 수 있어서 interpolate=False로 끌 수 있다.
    """
    scale = f"scale={width}:-2:flags=lanczos"
    if interpolate:
        scale = f"minterpolate=fps={fps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1,{scale}"
    webm, mp4 = out_base.with_suffix(".webm"), out_base.with_suffix(".mp4")
    _run(
        [
            "-i",
            str(src),
            "-vf",
            scale,
            "-c:v",
            "libvpx-vp9",
            "-b:v",
            "0",
            "-crf",
            "30",
            "-pix_fmt",
            "yuv420p",
            "-an",
            str(webm),
        ]
    )
    _run(
        [
            "-i",
            str(src),
            "-vf",
            scale,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "21",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-an",
            str(mp4),
        ]
    )
    return webm.read_bytes(), mp4.read_bytes()


def first_frame(src: Path) -> Image.Image:
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "frame.png"
        _run(["-i", str(src), "-frames:v", "1", str(out)])
        return Image.open(out).convert("RGB").copy()


def icon_from(image: Image.Image, size: int = 256) -> bytes:
    """화면 가운데를 정사각형으로 잘라 타이머 아이콘을 만든다."""
    w, h = image.size
    side = int(min(w, h) * 0.62)
    left = (w - side) // 2
    top = max(0, int(h * 0.3) - side // 4)
    cropped = image.crop((left, top, left + side, top + side)).resize((size, size), Image.LANCZOS)
    buffer = BytesIO()
    cropped.save(buffer, format="PNG")
    return buffer.getvalue()


def jpeg(image: Image.Image, quality: int = 88) -> bytes:
    buffer = BytesIO()
    image.convert("RGB").save(buffer, format="JPEG", quality=quality)
    return buffer.getvalue()
