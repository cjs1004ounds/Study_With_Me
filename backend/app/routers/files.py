from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from ..deps import StorageDep
from ..storage import LocalStorage

router = APIRouter(tags=["files"])


@router.get("/files/{key:path}", include_in_schema=False)
def get_file(key: str, storage: StorageDep):
    """로컬 저장소를 쓸 때만 파일을 직접 내려준다. S3를 쓰면 저장소 주소로 바로 받는다."""
    if not isinstance(storage, LocalStorage):
        raise HTTPException(status_code=404)
    try:
        path = storage.path_for(key)
    except ValueError as exc:
        raise HTTPException(status_code=404) from exc
    if not path.is_file():
        raise HTTPException(status_code=404)
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})
