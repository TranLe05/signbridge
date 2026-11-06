import re
import uuid

_SAFE = re.compile(r"[^A-Za-z0-9._-]")
_EXT_BY_TYPE = {"video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov"}
ALLOWED_CONTENT_TYPES = frozenset(_EXT_BY_TYPE)


def _clean(value: str) -> str:
    cleaned = _SAFE.sub("_", value).lstrip(".")
    return cleaned or "_"

def extension_for(content_type: str) -> str:
    return _EXT_BY_TYPE.get(content_type, "bin")


def raw_video_key(contribution_id: uuid.UUID, media_id: uuid.UUID, content_type: str) -> str:
    return f"raw/{contribution_id}/{media_id}.{extension_for(content_type)}"


def derived_key(contribution_id: uuid.UUID, media_id: uuid.UUID, preprocessing_version: str, filename: str) -> str:
    return f"derived/{contribution_id}/{media_id}/{_clean(preprocessing_version)}/{_clean(filename)}"


def model_key(model_version: str, filename: str) -> str:
    return f"models/{_clean(model_version)}/{_clean(filename)}"


def motion_key(skeleton_version: str, motion_id: uuid.UUID) -> str:
    return f"motions/{_clean(skeleton_version)}/{motion_id}.glb"


def contribution_id_from_key(object_key: str) -> uuid.UUID | None:
    parts = object_key.split("/")
    if len(parts) >= 3 and parts[0] in ("raw", "derived"):
        try:
            return uuid.UUID(parts[1])
        except ValueError:
            return None
    return None


def pose_key(skeleton_version: str, motion_version: str, sign_key: str, region: str = "") -> str:
    return (
        f"motions/{_clean(skeleton_version)}/{_clean(sign_key)}/"
        f"{_clean(region or 'default')}/{_clean(motion_version)}.json"
    )


def avatar_key(name: str, version: str, filename: str) -> str:
    return f"avatars/{_clean(name)}/{_clean(version)}/{_clean(filename)}"