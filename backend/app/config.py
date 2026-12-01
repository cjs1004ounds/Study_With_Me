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

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
