"""생성 작업을 어디서 실행할지 정한다.

- inline: 요청을 처리하는 자리에서 바로 실행 (테스트용)
- thread: API 서버 안의 백그라운드 스레드에서 하나씩 실행 (로컬 개발용)
- celery: Redis 큐에 넣고 별도 워커가 실행 (Docker Compose, 배포용)
"""

from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

from ..config import get_settings
from .runner import run_job


@lru_cache
def _executor() -> ThreadPoolExecutor:
    # GPU 작업은 동시에 여러 개 돌리면 메모리가 부족해서 한 번에 하나씩만 처리한다.
    return ThreadPoolExecutor(max_workers=1, thread_name_prefix="generation")


def enqueue(job_id: str) -> None:
    backend = get_settings().queue_backend
    if backend == "inline":
        run_job(job_id)
    elif backend == "thread":
        _executor().submit(run_job, job_id)
    else:
        from .celery_app import run_generation_job

        run_generation_job.delay(job_id)
