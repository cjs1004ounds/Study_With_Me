"""임시 캐릭터 루프 영상을 만드는 스크립트.

실제 생성 영상이 준비되기 전에 공부 화면을 개발하고 테스트하기 위한 용도입니다.
장면 렌더러는 백엔드의 가짜 생성기와 같은 코드를 사용합니다.

    python scripts/make_placeholder_loops.py --out frontend/public/placeholder
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.generators.scene import SceneRenderer, ffmpeg_available, render_loop  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=ROOT / "frontend" / "public" / "placeholder")
    parser.add_argument("--width", type=int, default=1280)
    parser.add_argument("--fps", type=int, default=24)
    parser.add_argument("--seconds", type=float, default=4)
    parser.add_argument("--theme", default="my-room")
    args = parser.parse_args()

    if not ffmpeg_available():
        raise SystemExit("ffmpeg가 필요합니다.")

    args.out.mkdir(parents=True, exist_ok=True)
    renderer = SceneRenderer(width=args.width, theme=args.theme)

    for mode in ("study", "break"):
        render_loop(renderer, mode, args.fps, args.seconds, args.out / mode)
        print(f"{mode} loop done")

    renderer.icon().save(args.out / "icon.png")
    renderer.poster().convert("RGB").save(args.out / "poster.jpg", quality=88)
    print(f"saved to {args.out}")


if __name__ == "__main__":
    main()
