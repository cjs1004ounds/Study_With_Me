from .models import Asset, AssetType, Character
from .schemas import AssetOut, CharacterOut, CharacterSummary, JobOut
from .storage import Storage


def asset_out(asset: Asset, storage: Storage) -> AssetOut:
    return AssetOut(
        id=asset.id,
        type=asset.type,
        url=storage.url(asset.storage_key),
        content_type=asset.content_type,
        selected=asset.selected,
        meta=asset.meta,
    )


def _selected_url(character: Character, asset_type: AssetType, storage: Storage) -> str | None:
    for asset in reversed(character.assets):
        if asset.type == asset_type and asset.selected:
            return storage.url(asset.storage_key)
    return None


def _selected_asset(character: Character, asset_type: AssetType) -> Asset | None:
    for asset in reversed(character.assets):
        if asset.type == asset_type and asset.selected:
            return asset
    return None


def character_summary(character: Character, storage: Storage) -> CharacterSummary:
    cutout = _selected_asset(character, AssetType.CUTOUT)
    return CharacterSummary(
        id=character.id,
        name=character.name,
        theme=character.theme,
        status=character.status,
        icon_url=_selected_url(character, AssetType.ICON, storage),
        poster_url=_selected_url(character, AssetType.POSTER, storage)
        or _selected_url(character, AssetType.SOURCE, storage),
        cutout=asset_out(cutout, storage) if cutout else None,
        created_at=character.created_at,
    )


def character_out(character: Character, storage: Storage) -> CharacterOut:
    summary = character_summary(character, storage)
    return CharacterOut(
        **summary.model_dump(),
        personality=character.personality,
        profile=character.profile,
        error=character.error,
        assets=[asset_out(asset, storage) for asset in character.assets],
        jobs=[JobOut.model_validate(job) for job in character.jobs],
    )
