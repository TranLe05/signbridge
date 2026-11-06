import json
import re
from functools import lru_cache
from pathlib import Path

from app.models.catalog import Sign
from app.core.security import as_utc

# Trỏ đến file manifest dữ liệu video
VIDEO_MANIFEST = Path(__file__).resolve().parents[2] / "data" / "catalog_videos_south_ou2026.json"

# Cập nhật domain mới cho Cloudflare R2
VIDEO_BASE = "https://assets.signbridge.id.vn/videos/sol/south/"
MOTION_BASE_URL = "https://assets.signbridge.id.vn/motion/retargeting/"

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


def reviewed_motion_key(motion):
    created = as_utc(motion.created_at)
    return (motion.validation_status != 'verified', -(created.timestamp() if created else 0), str(motion.id))


def catalog_motion(motions, region: str):
    matching = [m for m in motions if m.region in (region, "") and m.validation_status != "revoked"]
    matching.sort(key=lambda m: (m.region != region, *reviewed_motion_key(m)))
    return matching[0] if matching else None