"""The canonical video registry also publishes the Dictionary's FE manifest.

Do not infer media identity from words (Bạn and Bàn must stay distinct).
The publishing script copies this exact registry to the FE public directory.
"""
import json
import re
from functools import lru_cache
from pathlib import Path

from app.models.catalog import Sign

VIDEO_MANIFEST = Path(__file__).resolve().parents[2] / "data" / "catalog_videos_south_ou2026.json"
VIDEO_BASE = "https://app.signbridge.id.vn/videos/sol/south/"


@lru_cache(maxsize=1)
def video_registry() -> dict[str, dict]:
    data = json.loads(VIDEO_MANIFEST.read_text(encoding="utf-8"))
    if data.get("version") != 1 or not isinstance(data.get("items"), list):
        raise ValueError("Invalid catalog video manifest")
    result = {}
    for item in data["items"]:
        key = item.get("signKey")
        if (
            not isinstance(key, str) or not re.fullmatch(r"[a-z0-9_-]+", key)
            or key in result or not isinstance(item.get("signId"), str)
            or not item["signId"] or item.get("region") != "south"
            or item.get("videoUrl") != VIDEO_BASE + key + ".mp4"
        ):
            raise ValueError("Invalid or duplicate catalog video mapping")
        result[key] = {field: item[field] for field in ("signId", "signKey", "region", "videoUrl")}
    return result


def catalog_video(sign: Sign) -> dict | None:
    item = video_registry().get(sign.key)
    if item and item["signId"] == str(sign.id) and item["region"] == sign.region:
        return dict(item)
    return None


def catalog_motion(motions, region: str):
    """Same region first, then an explicitly region-neutral motion."""
    matching = [m for m in motions if m.region in (region, "")]
    matching.sort(key=lambda m: (m.region != region, str(m.id)))
    return matching[0] if matching else None
