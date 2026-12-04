from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401  테이블 등록
from .config import get_settings
from .db import init_db
from .routers import auth, buddy, characters, files, friends, rooms, sessions


@asynccontextmanager
async def lifespan(_: FastAPI):
    if get_settings().auto_create_tables:
        init_db()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Lampling API", version="0.1.0", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health", tags=["system"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(auth.router)
    app.include_router(characters.router)
    app.include_router(buddy.router)
    app.include_router(sessions.router)
    app.include_router(friends.router)
    app.include_router(rooms.router)
    app.include_router(files.router)
    return app


app = create_app()
