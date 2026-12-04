"""환경 변수 기반 설정.

기본값은 외부 서비스 없이 로컬에서 바로 실행되도록 잡혀 있다.
Docker Compose 환경에서는 .env 파일로 값을 바꿔 쓴다.
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = f"sqlite:///{BASE_DIR / 'data' / 'app.db'}"
    # 개발 편의를 위해 시작할 때 테이블을 자동으로 만든다. 운영에서는 끄고 Alembic 마이그레이션을 쓴다.
    auto_create_tables: bool = True
    public_base_url: str = "http://localhost:8000"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # 파일 저장소: local(개발) 또는 s3(MinIO, AWS S3)
    storage_backend: Literal["local", "s3"] = "local"
    local_storage_dir: Path = BASE_DIR / "data" / "files"
    s3_endpoint_url: str | None = None
    s3_public_url: str | None = None
    s3_access_key: str | None = None
    s3_secret_key: str | None = None
    s3_bucket: str = "study-with-me"
    s3_region: str = "us-east-1"

    # 업로드 제한
    max_upload_images: int = 3
    max_upload_mb: int = 10

    # 통계를 날짜별로 나눌 때 쓰는 기본 시간대
    default_timezone: str = "Asia/Seoul"

    # 생성 작업 큐: inline(테스트용 즉시 실행), thread(로컬 개발), celery(Redis를 쓰는 별도 워커)
    queue_backend: Literal["inline", "thread", "celery"] = "thread"
    celery_broker_url: str = "redis://localhost:6379/0"

    # 이미지 분석: heuristic(색 추출과 낱말로 말투 읽기), gemini 또는 anthropic(그림을 직접 읽는 모델)
    analyzer: Literal["heuristic", "anthropic", "gemini"] = "heuristic"
    anthropic_api_key: str | None = None
    anthropic_model: str = "claude-sonnet-5-5"
    # gemini: 키가 없거나 호출이 실패하면 heuristic으로 대신한다.
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash"
    gemini_timeout_sec: float = 60.0
    # stage 방식에서 무대 그림을 그리는 모델
    gemini_image_model: str = "gemini-3.1-flash-image"
    gemini_image_timeout_sec: float = 180.0
    # 한 번에 그릴 무대 그림 수. 한 장마다 비용이 든다.
    stage_figure_count: int = 1
    # 무대 그림에서 손이 책상 위로 충분히 올라오지 않았을 때 그려 보는 횟수 (처음 포함). 한 번에 0.08달러쯤 든다.
    stage_paint_tries: int = 2

    # 이미지, 영상 생성: fake(임시 장면), comfyui(GPU 데스크톱), fal(올린 장면 그림을 외부 API로 영상화),
    # stage(캐릭터 그림을 책상에 앉은 모습으로 그리고, 영상에서 배경을 빼서 방에 앉힘)
    generator: Literal["fake", "comfyui", "fal", "stage"] = "fake"
    figure_candidates: int = 3
    fake_delay_sec: float = 2.0
    fake_width: int = 1280
    fake_fps: int = 30
    fake_seconds: float = 6
    comfyui_url: str = "http://localhost:8188"
    comfyui_timeout_sec: int = 1800
    comfyui_figure_workflow: Path = BASE_DIR / "app" / "generators" / "workflows" / "figure.json"
    comfyui_loop_workflow: Path = BASE_DIR / "app" / "generators" / "workflows" / "loop.json"

    # fal.ai 영상 생성. 요금은 영상 길이에 따라 나온다. (H3 Max 768P 기준 초당 0.08달러)
    fal_api_key: str | None = None
    fal_video_model: str = "minimax/h3-max/image-to-video"
    fal_resolution: str = "768P"
    fal_duration: float = 5
    fal_prompt_expansion: Literal["disabled", "balanced", "quality"] = "balanced"
    fal_timeout_sec: int = 900

    # 로그인
    # 로그인 후 돌아갈 웹 주소. 운영에서는 PUBLIC_BASE_URL과 같다.
    frontend_url: str = "http://localhost:5173"
    session_days: int = 30

    # 메일. ses(AWS SES로 보냄), console(로그에만 남김, 개발용), disabled(이메일 가입을 닫음)
    mail_backend: str = "console"
    mail_from: str = "Lampling <no-reply@lampling.study>"
    ses_region: str = "ap-northeast-2"
    # 이메일로 가입할 때 메일로 받은 인증 코드를 확인할지. 점검 스크립트에서만 끈다.
    signup_email_code: bool = True
    # 인증 메일을 보내는 수. 같은 주소에는 1분에 한 번, 한 시간에 5번, 서비스 전체로는 하루에 이만큼까지.
    service_daily_mail_limit: int = 300
    # 운영(HTTPS)에서는 true로 둔다.
    cookie_secure: bool = False
    kakao_client_id: str | None = None
    kakao_client_secret: str | None = None
    naver_client_id: str | None = None
    naver_client_secret: str | None = None

    # 한 계정에 대해 이 시간(분) 안에 비밀번호를 이만큼 틀리면, 그 시간이 지날 때까지 로그인을 막는다.
    login_fail_limit: int = 10
    login_fail_window_min: int = 15

    # 비용이 드는 생성 작업 제한 (로그인한 사용자 기준)
    daily_character_limit: int = 2
    regenerate_limit: int = 3
    # 돈이 드는 생성기(fal)를 쓸 때, 모든 사용자를 합쳐 한 달에 만들 수 있는 영상 묶음(공부+휴식) 수. 0이면 제한 없음.
    monthly_video_limit: int = 10
    # 사용자마다 최근 7일 동안 만들 수 있는 영상 묶음 수 (다시 만들기 포함). 0이면 제한 없음.
    weekly_video_limit: int = 0
    # 모델로 대사를 다시 쓰는 횟수 (사용자마다 하루). 넘으면 정해 둔 대사로 바꿔 준다.
    daily_line_rewrite_limit: int = 20
    # 공부하는 동안 캐릭터에게 말을 거는 횟수 (사용자마다 하루)
    daily_talk_limit: int = 40
    # 할 일 나누기, 첫 인사, 마칠 때 한마디, 지난 일주일 돌아보기를 모델에게 맡기는 횟수 (사용자마다 하루, 합쳐서)
    daily_assist_limit: int = 30

    # 서비스 전체를 합친 하루 한도. 계정을 여러 개 만들어서 비용이 드는 작업을 몰아 쓰는 것을 막는다. 0이면 제한 없음.
    # 캐릭터 만들기 (그림 분석과 그리기에 모델을 쓴다)
    service_daily_character_limit: int = 30
    # 말 걸기, 대사 다시 쓰기, 할 일 나누기 같은 글 모델 호출을 모두 합친 수. 넘으면 정해 둔 대사로 바꿔 준다.
    service_daily_model_limit: int = 2000

    @property
    def paid_generation(self) -> bool:
        return self.generator in ("fal", "stage")

    @property
    def source_kind(self) -> Literal["character", "scene", "stage"]:
        """만드는 방식. 화면의 안내 문구와 올릴 수 있는 그림이 이 값에 따라 달라진다.

        scene: 캐릭터가 이미 책상에 앉아 있는 가로 그림 한 장을 받아서 그대로 영상으로 만든다.
        stage: 캐릭터 그림을 받아서 책상에 앉은 모습을 새로 그리고, 캐릭터만 움직이게 만든다.
        """
        if self.generator == "fal":
            return "scene"
        return "stage" if self.generator == "stage" else "character"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
