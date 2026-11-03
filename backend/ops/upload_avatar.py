"""python -m ops.upload_avatar harry.glb --name harry --version v1 [--force]"""
import argparse
import sys
from pathlib import Path

from app.services import storage_keys, storage_service
from app.services import inspect_glb

MAX_BYTES = 100 * 1024 * 1024

ap = argparse.ArgumentParser()
ap.add_argument("file")
ap.add_argument("--name", required=True)
ap.add_argument("--version", required=True)
ap.add_argument("--force", action="store_true", help="upload even if missing bones")
a = ap.parse_args()

path = Path(a.file)
if not path.is_file() or path.suffix.lower() != ".glb":
    sys.exit("A .glb file is required")
data = path.read_bytes()
if len(data) > MAX_BYTES:
    sys.exit(f"File is too large ({len(data) / 1_048_576:.0f} MB, max {MAX_BYTES // 1_048_576} MB)")

try:
    info = inspect_glb(data)
except ValueError as exc:
    sys.exit(f"Error: {exc}")
if not info["has_skin"]:
    print("[!] GLB has no skin: avatar will not be able to animate")
if info["missing"]:
    print(f"[X] Missing {len(info['missing'])} bones required by engine: {', '.join(info['missing'])}")
    if not a.force:
        sys.exit("Aborting. Fix the avatar or the engine's BONE_MAP, or use --force.")

key = storage_keys.avatar_key(a.name, a.version, path.name)
storage_service.put_object(
    key, data, content_type="model/gltf-binary",
    cache_control="public, max-age=31536000, immutable",
)
print(f"Uploaded {key}\nAdd to .env:\nAVATAR_GLB_KEY={key}\nAVATAR_VERSION={a.version}")