"""python -m ops.upload_avatar harry.glb --name harry --version v1"""
import argparse
import sys
from pathlib import Path

from app.services import storage_keys, storage_service

ap = argparse.ArgumentParser()
ap.add_argument("file")
ap.add_argument("--name", required=True)
ap.add_argument("--version", required=True)
a = ap.parse_args()

path = Path(a.file)
if not path.is_file() or path.suffix.lower() != ".glb":
    sys.exit("A .glb file is required")
key = storage_keys.avatar_key(a.name, a.version, path.name)
storage_service.put_object(
    key, path.read_bytes(), content_type="model/gltf-binary",
    cache_control="public, max-age=31536000, immutable",
)
print(f"Uploaded {key}\nAdd to .env:\nAVATAR_GLB_KEY={key}\nAVATAR_VERSION={a.version}")