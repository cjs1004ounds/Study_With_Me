"""ComfyUI 연동 생성기.

ComfyUI 화면에서 만든 워크플로를 "API 형식"으로 내보낸 JSON을 템플릿으로 쓴다.
템플릿 안의 아래 문자열은 실행할 때 실제 값으로 바뀐다.

    {{SOURCE_IMAGE}}  업로드한 캐릭터 원본 이미지 파일 이름
    {{FIGURE_IMAGE}}  사용자가 고른 피규어 이미지 파일 이름
    {{PROMPT}}        프로필의 이미지 생성 프롬프트
    {{MOTION}}        루프 동작 설명 (공부, 휴식)
    {{SEED}}          무작위 시드

자세한 사용법은 workflows/README.md를 참고한다.
"""

from __future__ import annotations

import json
import random
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any

import httpx

from ..images import remove_plain_background
from .base import GenerationError, LoopSet
from .media import first_frame, icon_from, jpeg, make_seamless, transcode

MOTIONS = {
    "study": "the character writes in a notebook with a pencil, small natural movements, gentle breathing, "
    "static camera, seamless loop",
    "break": "the character stretches both arms up and relaxes, happy closed eyes, steam rising from a mug, "
    "static camera, seamless loop",
}


class ComfyUIClient:
    def __init__(self, base_url: str, timeout_sec: int = 1800) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout_sec = timeout_sec
        self.client_id = str(uuid.uuid4())
        self.http = httpx.Client(base_url=self.base_url, timeout=60)

    def upload_image(self, data: bytes, filename: str) -> str:
        try:
            response = self.http.post(
                "/upload/image",
                files={"image": (filename, data, "image/png")},
                data={"overwrite": "true"},
            )
            response.raise_for_status()
        except httpx.HTTPError as exc:
            raise GenerationError("생성 서버(ComfyUI)에 연결하지 못했어요.") from exc
        return response.json()["name"]

    def queue(self, workflow: dict) -> str:
        try:
            response = self.http.post("/prompt", json={"prompt": workflow, "client_id": self.client_id})
            response.raise_for_status()
        except httpx.HTTPError as exc:
            raise GenerationError("생성 작업을 등록하지 못했어요.") from exc
        return response.json()["prompt_id"]

    def wait(self, prompt_id: str, poll_sec: float = 2.0) -> dict:
        deadline = time.monotonic() + self.timeout_sec
        while time.monotonic() < deadline:
            try:
                response = self.http.get(f"/history/{prompt_id}")
                response.raise_for_status()
            except httpx.HTTPError as exc:
                raise GenerationError("생성 서버와 연결이 끊겼어요.") from exc
            history = response.json().get(prompt_id)
            if history:
                status = history.get("status", {})
                if status.get("status_str") == "error":
                    raise GenerationError("생성 중 오류가 생겼어요. 다시 시도해 주세요.")
                if status.get("completed", True) and history.get("outputs"):
                    return history["outputs"]
            time.sleep(poll_sec)
        raise GenerationError("생성 시간이 너무 오래 걸려 중단했어요.")

    def download(self, file_info: dict) -> bytes:
        params = {
            "filename": file_info["filename"],
            "subfolder": file_info.get("subfolder", ""),
            "type": file_info.get("type", "output"),
        }
        response = self.http.get("/view", params=params)
        response.raise_for_status()
        return response.content


def fill_template(node: Any, values: dict[str, Any]) -> Any:
    """워크플로 JSON 안의 {{KEY}} 자리를 실제 값으로 바꾼다."""
    if isinstance(node, dict):
        return {key: fill_template(value, values) for key, value in node.items()}
    if isinstance(node, list):
        return [fill_template(value, values) for value in node]
    if isinstance(node, str):
        stripped = node.strip()
        if stripped.startswith("{{") and stripped.endswith("}}") and stripped[2:-2] in values:
            # 값 전체가 자리 표시자면 숫자 같은 원래 타입을 유지한다.
            return values[stripped[2:-2]]
        for key, value in values.items():
            node = node.replace("{{" + key + "}}", str(value))
    return node


def collect_outputs(outputs: dict, kinds: tuple[str, ...]) -> list[dict]:
    files = []
    for node_output in outputs.values():
        for kind in kinds:
            files.extend(node_output.get(kind, []))
    return files


class ComfyUIGenerator:
    def __init__(self, client: ComfyUIClient, figure_workflow: Path, loop_workflow: Path) -> None:
        self.client = client
        self.figure_workflow = figure_workflow
        self.loop_workflow = loop_workflow

    def _load(self, path: Path) -> dict:
        if not path.is_file():
            raise GenerationError(f"워크플로 파일이 없어요: {path.name}")
        return json.loads(path.read_text(encoding="utf-8"))

    def make_figures(self, profile: dict, sources: list[bytes], theme: str, count: int) -> list[bytes]:
        template = self._load(self.figure_workflow)
        source_name = self.client.upload_image(sources[0], f"swm-source-{uuid.uuid4().hex[:8]}.png")
        # 공부 화면의 방 안에 캐릭터만 앉힐 수 있도록 배경은 단색으로 만든다.
        prompt = f"{profile.get('image_prompt', '')}, full body, plain light beige background, soft studio lighting"

        figures = []
        for _ in range(count):
            workflow = fill_template(
                template,
                {"SOURCE_IMAGE": source_name, "PROMPT": prompt, "SEED": random.randint(1, 2**31 - 1)},
            )
            outputs = self.client.wait(self.client.queue(workflow))
            images = collect_outputs(outputs, ("images",))
            if not images:
                raise GenerationError("피규어 이미지가 만들어지지 않았어요.")
            figures.append(self.client.download(images[0]))
        return figures

    def make_loops(self, figure_png: bytes, profile: dict, theme: str) -> LoopSet:
        template = self._load(self.loop_workflow)
        figure_name = self.client.upload_image(figure_png, f"swm-figure-{uuid.uuid4().hex[:8]}.png")

        results: dict[str, tuple[bytes, bytes]] = {}
        poster = None
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            for mode in ("study", "break"):
                workflow = fill_template(
                    template,
                    {
                        "FIGURE_IMAGE": figure_name,
                        "PROMPT": profile.get("image_prompt", ""),
                        "MOTION": MOTIONS[mode],
                        "SEED": random.randint(1, 2**31 - 1),
                    },
                )
                outputs = self.client.wait(self.client.queue(workflow))
                videos = collect_outputs(outputs, ("gifs", "videos", "images"))
                if not videos:
                    raise GenerationError("루프 영상이 만들어지지 않았어요.")

                raw = tmp_dir / f"{mode}-raw.mp4"
                raw.write_bytes(self.client.download(videos[0]))
                smooth = tmp_dir / f"{mode}-smooth.mp4"
                make_seamless(raw, smooth)
                results[mode] = transcode(smooth, tmp_dir / mode)
                if mode == "study":
                    poster = first_frame(smooth)

        assert poster is not None
        return LoopSet(
            study_webm=results["study"][0],
            study_mp4=results["study"][1],
            break_webm=results["break"][0],
            break_mp4=results["break"][1],
            poster_jpg=jpeg(poster),
            icon_png=icon_from(poster),
            cutout_png=remove_plain_background(figure_png),
        )
