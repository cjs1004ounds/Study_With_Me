from ..config import get_settings
from .analyzers import AnthropicAnalyzer, HeuristicAnalyzer
from .base import Analyzer, GenerationError, Generator


def get_analyzer() -> Analyzer:
    settings = get_settings()
    if settings.analyzer == "anthropic":
        if not settings.anthropic_api_key:
            raise GenerationError("이미지 분석 API 키가 설정되지 않았습니다.")
        return AnthropicAnalyzer(settings.anthropic_api_key, settings.anthropic_model)
    return HeuristicAnalyzer()


def get_generator() -> Generator:
    settings = get_settings()
    if settings.generator == "comfyui":
        from .comfyui import ComfyUIClient, ComfyUIGenerator

        client = ComfyUIClient(settings.comfyui_url, settings.comfyui_timeout_sec)
        return ComfyUIGenerator(client, settings.comfyui_figure_workflow, settings.comfyui_loop_workflow)

    from .fake import FakeGenerator

    return FakeGenerator(
        delay_sec=settings.fake_delay_sec,
        width=settings.fake_width,
        fps=settings.fake_fps,
        seconds=settings.fake_seconds,
    )
