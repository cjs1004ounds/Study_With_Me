from ..config import get_settings
from .analyzers import AnthropicAnalyzer, HeuristicAnalyzer
from .base import Analyzer, GenerationError, Generator


def get_analyzer() -> Analyzer:
    settings = get_settings()
    if settings.analyzer == "anthropic":
        if not settings.anthropic_api_key:
            raise GenerationError("이미지 분석 API 키가 설정되지 않았어요.")
        return AnthropicAnalyzer(settings.anthropic_api_key, settings.anthropic_model)
    return HeuristicAnalyzer()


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

    from .fake import FakeGenerator

    return FakeGenerator(
        delay_sec=settings.fake_delay_sec,
        width=settings.fake_width,
        fps=settings.fake_fps,
        seconds=settings.fake_seconds,
    )
