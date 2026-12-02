from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import FileResponse

from ..deps import DbSession, RequiredUser, StorageDep
from ..models import Asset, Character
from ..storage import LocalStorage, is_private

router = APIRouter(tags=["files"])


@router.get("/files/{key:path}", include_in_schema=False)
def get_file(key: str, storage: StorageDep):
    """로컬 저장소를 쓸 때만 파일을 직접 내려준다. S3를 쓰면 저장소 주소로 바로 받는다."""
    if not isinstance(storage, LocalStorage) or is_private(key):
        raise HTTPException(status_code=404)
    try:
        path = storage.path_for(key)
    except ValueError as exc:
        raise HTTPException(status_code=404) from exc
    if not path.is_file():
        raise HTTPException(status_code=404)
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})


@router.get("/api/assets/{asset_id}/file", include_in_schema=False)
def get_private_file(asset_id: str, db: DbSession, user: RequiredUser, storage: StorageDep):
    """비공개 파일(사용자가 올린 원본 이미지)은 주인에게만 내려준다."""
    asset = db.get(Asset, asset_id)
    character = db.get(Character, asset.character_id) if asset else None
    if asset is None or character is None or character.owner_id != user.owner_key:
        raise HTTPException(status_code=404)
    try:
        data = storage.read(asset.storage_key)
    except Exception as exc:
        raise HTTPException(status_code=404) from exc
    # 브라우저에만 잠깐 저장하고, 중간 캐시 서버에는 남기지 않는다.
    return Response(content=data, media_type=asset.content_type, headers={"Cache-Control": "private, max-age=3600"})
