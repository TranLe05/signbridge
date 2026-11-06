import csv
import hashlib
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(r"D:\signbridge-data\catalog-source.csv")

def normalize(value):
    return unicodedata.normalize("NFC", value.strip())

def slug(value):
    value = normalize(value).casefold().replace("đ", "d")
    value = unicodedata.normalize("NFD", value)
    value = "".join(c for c in value if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", value).strip("-")

word_fixes = {
    "Rối loại kinh nguyệt": "Rối loạn kinh nguyệt",
    "Mệt mõi": "Mệt mỏi",
    "Nổi mẩn đỏ_lây nhiễm": "Nổi mẩn đỏ",
}

with SOURCE.open(encoding="utf-8-sig", newline="") as handle:
    rows = list(csv.DictReader(handle))

if len(rows) != 215:
    raise SystemExit("EXPECTED_215_ROWS")

catalog, manifest = [], []
keys, words, categories = set(), set(), {}

for row in rows:
    if row["region"] != "south" or int(row["sizeBytes"]) <= 0:
        raise SystemExit("INVALID_SOURCE_ROW")

    original = normalize(row["word"])
    word = original.rstrip("_").strip()
    word = word_fixes.get(word, word)
    category = normalize(row["category"])
    if category == "Ngu hiểm":
        category = "Nguy hiểm"
    category_slug = slug(category)

    if categories.setdefault(category_slug, category) != category:
        raise SystemExit("CATEGORY_SLUG_COLLISION")

    digest = hashlib.sha256(original.casefold().encode("utf-8")).hexdigest()[:16]
    key = f"ou2026_south_{slug(word)[:70]}_{digest}"

    if key in keys or word.casefold() in words:
        raise SystemExit(f"DUPLICATE: {word}")
    keys.add(key)
    words.add(word.casefold())

    aliases = (
        ["Nổi mẩn đỏ", "Lây nhiễm"]
        if original == "Nổi mẩn đỏ_lây nhiễm" else []
    )

    catalog.append({
        "key": key, "word": word, "gloss": word.upper(),
        "category_slug": category_slug, "category_name": category,
        "region": "south", "has_regional_variant": False,
        "source": "ou2026", "validation_status": "pending",
        "motions": [], "aliases": aliases,
    })
    manifest.append({
        "sign_key": key, "source_word": original,
        "word": word, "aliases": aliases,
        "group": row["group"], "category": category,
        "region": "south",
        "relative_path": row["relativePath"].replace("\\", "/"),
        "size_bytes": int(row["sizeBytes"]),
    })

if sum(bool(item["aliases"]) for item in catalog) != 1:
    raise SystemExit("EXPECTED_ONE_ALIAS_ROW")

destination = ROOT / "data"
destination.mkdir(exist_ok=True)

for name, data in (
    ("catalog_south_ou2026.json", catalog),
    ("video_sources_south_ou2026.json", manifest),
):
    (destination / name).write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

print("SIGNS:", len(catalog))
print("CATEGORIES:", len(categories))
print("ALIAS_ROWS:", sum(bool(item["aliases"]) for item in catalog))
print("PREPARE_CATALOG_OK")
