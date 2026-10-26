"""A1 + manifest: canonical Sign Registry với sign_id ổn định.

sign_id = "S" + sha1(tên chuẩn hoá)[:6] -> chỉ phụ thuộc TÊN sign, không phụ thuộc thứ tự thư mục/file,
nên thêm/bớt video không làm đổi ID đã phát hành.
"""
import csv
import hashlib
import re
import unicodedata

from . import config

ALIAS_OVERRIDES = {"noi1 chuyen": "Nói chuyện"}  # tên file không theo quy ước -> tên chuẩn
REGISTRY_CSV = config.REGISTRY_DIR / "sign_registry.csv"
MANIFEST_CSV = config.REGISTRY_DIR / "manifest.csv"
REGISTRY_FIELDS = ["sign_id", "canonical_name", "aliases", "source", "region", "sol_validated", "n_videos"]
MANIFEST_FIELDS = ["video_id", "filename", "rel_path", "topic", "subtopic", "sign_id", "sign_name", "status"]


def nfc(s):
    return unicodedata.normalize("NFC", s)


def canonical_name(stem):
    """'Nghe_2' -> 'Nghe'; 'bố -1' -> 'bố'; 'Ngôn_ngữ_ký_hiệu_1' -> 'Ngôn ngữ ký hiệu'."""
    s = re.sub(r"[\s_-]*\d+$", "", nfc(stem).replace("_", " ")).strip()
    return ALIAS_OVERRIDES.get(s.lower(), s)


def sign_id(name):
    return "S" + hashlib.sha1(nfc(name).lower().encode()).hexdigest()[:6].upper()


def scan_videos(data_dir=config.DATA_DIR):
    """-> list dict (sắp xếp theo đường dẫn để kết quả lặp lại được)."""
    rows = []
    for p in sorted(data_dir.rglob("*.mp4"), key=lambda p: nfc(p.relative_to(data_dir).as_posix())):
        rel = nfc(p.relative_to(data_dir).as_posix())
        parts = rel.split("/")  # [<wrapper drive export>, topic, subtopic, ..., file]
        name = canonical_name(p.stem)
        rows.append(dict(
            video_id=hashlib.sha1(rel.encode()).hexdigest()[:10], filename=nfc(p.name), rel_path=rel,
            topic=parts[1] if len(parts) > 2 else "", subtopic=parts[2] if len(parts) > 3 else "",
            sign_id=sign_id(name), sign_name=name, status="keep"))
    return rows


_index = {}


def resolve(rel_path, data_dir=config.DATA_DIR):
    """rel_path trong manifest là NFC; tên file trên đĩa có thể là NFD (Drive/macOS) -> tra theo NFC."""
    p = data_dir / rel_path
    if p.exists():
        return p
    if not _index:
        _index.update({nfc(q.relative_to(data_dir).as_posix()): q for q in data_dir.rglob("*.mp4")})
    return _index[rel_path]


def build(data_dir=config.DATA_DIR):
    """Ghi manifest.csv + sign_registry.csv. ID đã có trong registry cũ KHÔNG được đổi (assert)."""
    rows = scan_videos(data_dir)
    old = {r["canonical_name"].lower(): r["sign_id"] for r in load_registry()}
    signs = {}
    for r in rows:
        s = signs.setdefault(r["sign_id"], dict(
            sign_id=r["sign_id"], canonical_name=r["sign_name"], aliases=set(),
            source=f'{r["topic"]}/{r["subtopic"]}', region="", sol_validated="false", n_videos=0))
        assert s["canonical_name"].lower() == r["sign_name"].lower(), f'va chạm sign_id {r["sign_id"]}'
        s["aliases"].add(nfc(r["filename"]).rsplit(".", 1)[0])
        s["n_videos"] += 1
    for s in signs.values():
        assert old.get(s["canonical_name"].lower(), s["sign_id"]) == s["sign_id"], "sign_id đã phát hành bị đổi"
        s["aliases"] = "|".join(sorted(a for a in s["aliases"] if a.replace("_", " ") != s["canonical_name"]))
    config.REGISTRY_DIR.mkdir(parents=True, exist_ok=True)
    _write(REGISTRY_CSV, REGISTRY_FIELDS, sorted(signs.values(), key=lambda s: s["sign_id"]))
    _write(MANIFEST_CSV, MANIFEST_FIELDS, rows)
    return rows, signs


def _write(path, fields, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fields)
        w.writeheader()
        w.writerows(rows)


def load_registry():
    if not REGISTRY_CSV.exists():
        return []
    with open(REGISTRY_CSV, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load_manifest():
    with open(MANIFEST_CSV, encoding="utf-8") as f:
        return list(csv.DictReader(f))
