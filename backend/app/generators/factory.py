import logging

from ..config import get_settings
from .analyzers import AnthropicAnalyzer, HeuristicAnalyzer
from .base import Analyzer, GenerationError, Generator
from .buddy import GeminiBuddy
from .gemini import GeminiAnalyzer, GeminiClient, GeminiLineWriter, GeminiPainter

logger = logging.getLogger(__name__)


def _gemini_client() -> GeminiClient | None:
    settings = get_settings()
    if settings.analyzer != "gemini":
        return None
    if not settings.gemini_api_key:
        # 키가 빠졌다고 만들기를 막지는 않는다. 기본 방식으로 돌아간다.
        logger.warning("ANALYZER=gemini but GEMINI_API_KEY is empty, using the basic analyzer")
        return None
    return GeminiClient(settings.gemini_api_key, settings.gemini_model, settings.gemini_timeout_sec)


def get_analyzer() -> Analyzer:
    settings = get_settings()
    if settings.analyzer == "anthropic":
        if not settings.anthropic_api_key:
            raise GenerationError("이미지 분석 API 키가 설정되지 않았어요.")
        return AnthropicAnalyzer(settings.anthropic_api_key, settings.anthropic_model)
    client = _gemini_client()
    return GeminiAnalyzer(client) if client else HeuristicAnalyzer()


def get_line_writer() -> GeminiLineWriter | None:
    """자유롭게 적은 말투로 대사를 써 주는 모델. 쓸 수 없으면 None."""
    client = _gemini_client()
    return GeminiLineWriter(client) if client else None


def get_buddy() -> GeminiBuddy | None:
    """공부하는 동안 말을 받아 주고 할 일을 나눠 주는 모델. 쓸 수 없으면 None."""
    client = _gemini_client()
    return GeminiBuddy(client) if client else None


def has_buddy() -> bool:
    settings = get_settings()
    return settings.analyzer == "gemini" and bool(settings.gemini_api_key)


def get_generator() -> Generator:
    settings = get_settings()
    if settings.generator == "comfyui":
        from .comfyui import ComfyUIClient, ComfyUIGenerator

        client = ComfyUIClient(settings.comfyui_url, settings.comfyui_timeout_sec)
        return ComfyUIGenerator(client, settings.comfyui_figure_workflow, settings.comfyui_loop_workflow)

    if settings.generator == "fal":
        if not settings.fal_api_key:
            raise GenerationError("영상 생성 API 키가 설정되지 않았어요.")
        from .fal import FalClient, FalGenerator

        return FalGenerator(
            FalClient(settings.fal_api_key, settings.fal_timeout_sec),
            model=settings.fal_video_model,
            resolution=settings.fal_resolution,
            duration=settings.fal_duration,
            prompt_expansion=settings.fal_prompt_expansion,
        )

    if settings.generator == "stage":
        if not settings.fal_api_key:
            raise GenerationError("영상 생성 API 키가 설정되지 않았어요.")
        from .fal import FalClient
        from .stage_generator import StageGenerator

        painter = None
        if settings.gemini_api_key:
            painter = GeminiPainter(
                GeminiClient(settings.gemini_api_key, settings.gemini_image_model, settings.gemini_image_timeout_sec)
            )
        return StageGenerator(
            FalClient(settings.fal_api_key, settings.fal_timeout_sec),
            model=settings.fal_video_model,
            painter=painter,
            resolution=settings.fal_resolution,
            duration=settings.fal_duration,
            paint_tries=settings.stage_paint_tries,
        )

    from .fake import FakeGenerator

    return FakeGenerator(
        delay_sec=settings.fake_delay_sec,
        width=settings.fake_width,
        fps=settings.fake_fps,
        seconds=settings.fake_seconds,
    )
