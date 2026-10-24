"""B4/B5: sign tokens -> câu tiếng Việt chuẩn, và chuyển Chuẩn <-> Dễ hiểu (baseline rule/dictionary).

Chưa phải model: từ điển ở simplify_map.csv là baseline CẦN SME review. Câu nào không khớp luật -> fallback
nguyên văn (không đoán). Tên riêng (@Tên), số, giờ/ngày luôn được giữ nguyên.
"""
import csv
import re
from pathlib import Path

UNKNOWN = "<unk>"
_PROTECT = re.compile(r"\d{1,2}[:h]\d{2}|\d+(?:[/.-]\d+)*|@\S+")  # giờ, số/ngày, tên riêng đánh dấu @


def _load_map():
    with open(Path(__file__).with_name("simplify_map.csv"), encoding="utf-8") as f:
        return [(r["standard"], r["simple"]) for r in csv.DictReader(f)]


MAP = _load_map()


def to_standard(tokens):
    """Danh sách token -> 1 câu chuẩn. Bỏ <unk> và lặp liên tiếp; không còn token hợp lệ -> trả token thô."""
    good = [t.strip() for t in tokens if t and t.strip() and t != UNKNOWN]
    dedup = [t for i, t in enumerate(good) if i == 0 or t.lower() != good[i - 1].lower()]
    if not dedup:
        return " ".join(t for t in tokens if t)  # fallback raw tokens
    words = [t[1:] if t.startswith("@") else t for t in dedup]
    s = " ".join(words)
    s = s[0].upper() + s[1:] if s[0].isalpha() and not dedup[0].startswith("@") else s
    return s if s[-1] in ".?!" else s + "."


def _swap(text, pairs):
    """Thay cụm dài trước; bảo vệ số/giờ/tên riêng bằng placeholder để không bị sửa."""
    held = []
    text = _PROTECT.sub(lambda m: held.append(m.group()) or f"\u0000{len(held) - 1}\u0000", text)
    for a, b in sorted(pairs, key=lambda p: -len(p[0])):
        text = re.sub(rf"(?<!\w){re.escape(a)}(?!\w)", lambda m, b=b: b[0].upper() + b[1:] if m.group()[0].isupper() else b,
                      text, flags=re.IGNORECASE)
    return re.sub("\u0000(\\d+)\u0000", lambda m: held[int(m.group(1))], text)


def to_simplified(standard):
    return _swap(standard, MAP)


def to_standard_from_simplified(simple):
    return _swap(simple, [(b, a) for a, b in MAP])
