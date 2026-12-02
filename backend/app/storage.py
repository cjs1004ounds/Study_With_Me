"""생성된 이미지와 영상을 저장하는 곳.

개발할 때는 로컬 폴더를, 배포할 때는 S3 호환 저장소(MinIO, AWS S3)를 쓴다.
"""

from functools import lru_cache
from pathlib import Path
from typing import Protocol

from .config import get_settings

# 저장소 안의 두 구역. public/ 은 누구나 주소로 받을 수 있고, private/ 은 API가 주인을 확인한 뒤에만 내려준다.
PUBLIC_PREFIX = "public/"
PRIVATE_PREFIX = "private/"


def public_key(path: str) -> str:
    return PUBLIC_PREFIX + path


def private_key(path: str) -> str:
    return PRIVATE_PREFIX + path


def is_private(key: str) -> bool:
    return key.startswith(PRIVATE_PREFIX)


class Storage(Protocol):
    def save(self, key: str, data: bytes, content_type: str) -> None: ...

    def read(self, key: str) -> bytes: ...

    def delete(self, key: str) -> None: ...

    def url(self, key: str) -> str: ...


class LocalStorage:
    def __init__(self, root: Path, public_base_url: str) -> None:
        self.root = root.resolve()
        self.public_base_url = public_base_url.rstrip("/")
        self.root.mkdir(parents=True, exist_ok=True)

    def path_for(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if not path.is_relative_to(self.root):
            raise ValueError("invalid storage key")
        return path

    def save(self, key: str, data: bytes, content_type: str) -> None:
        path = self.path_for(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def read(self, key: str) -> bytes:
        return self.path_for(key).read_bytes()

    def delete(self, key: str) -> None:
        self.path_for(key).unlink(missing_ok=True)

    def url(self, key: str) -> str:
        return f"{self.public_base_url}/files/{key}"


class S3Storage:
    def __init__(
        self,
        bucket: str,
        endpoint_url: str | None,
        public_url: str | None,
        access_key: str | None,
        secret_key: str | None,
        region: str,
    ) -> None:
        import boto3

        self.bucket = bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=endpoint_url,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name=region,
        )
        if public_url:
            self.public_url = public_url.rstrip("/")
        elif endpoint_url:
            self.public_url = f"{endpoint_url.rstrip('/')}/{bucket}"
        else:
            self.public_url = f"https://{bucket}.s3.{region}.amazonaws.com"

    def save(self, key: str, data: bytes, content_type: str) -> None:
        self.client.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
            CacheControl="public, max-age=31536000, immutable",
        )

    def read(self, key: str) -> bytes:
        return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def url(self, key: str) -> str:
        return f"{self.public_url}/{key}"


@lru_cache
def get_storage() -> Storage:
    settings = get_settings()
    if settings.storage_backend == "s3":
        # 환경 변수를 빈 값으로 둔 경우(AWS S3, IAM 역할 사용)는 지정하지 않은 것으로 본다.
        return S3Storage(
            bucket=settings.s3_bucket,
            endpoint_url=settings.s3_endpoint_url or None,
            public_url=settings.s3_public_url or None,
            access_key=settings.s3_access_key or None,
            secret_key=settings.s3_secret_key or None,
            region=settings.s3_region,
        )
    return LocalStorage(settings.local_storage_dir, settings.public_base_url)
