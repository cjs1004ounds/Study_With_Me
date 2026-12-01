"""Celery 워커 진입점.

celery -A app.pipeline.celery_app worker --loglevel=info --concurrency=1
"""

from celery import Celery

from ..config import get_settings
from ..db import init_db
from .runner import run_job

settings = get_settings()

celery = Celery("study_with_me", broker=settings.celery_broker_url)
celery.conf.update(
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
)


@celery.on_after_configure.connect
def _setup(**_: object) -> None:
    if settings.auto_create_tables:
        init_db()


@celery.task(name="generation.run_job")
def run_generation_job(job_id: str) -> None:
    run_job(job_id)
