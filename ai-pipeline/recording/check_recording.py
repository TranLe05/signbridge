"""Kiểm tra đợt quay theo QUY_TRINH_QUAY.md: độ cân bằng người ký x sign, clip âm, duyệt nhãn, thời lượng, và chia người ký (disjoint).

Dùng: python recording/check_recording.py <thư-mục-đợt-quay> [--vocab recording/vocab_v1.csv]
Thư mục cần `labels.csv` (UTF-8) cột bắt buộc: filename,sign_name,signer,camera,background
  tuỳ chọn: kind (sign|negative), neg_type (idle|gesture|transition|oov), setting (A|B), reviewer_ok (yes|no|để trống)
Ghi `signer_split.csv` (người ký -> train/val/test, XÁC ĐỊNH theo mã hash, đóng băng trước khi xem kết quả).
Phần tính toán (summarize/assign_splits) thuần stdlib; đọc thời lượng video cần cv2 (bỏ qua nếu không có).
"""
import csv
import hashlib
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

NEED = {"filename", "sign_name", "signer", "camera", "background"}
TARGET_PER_CELL, MIN_PER_CELL, MIN_SIGNERS, MIN_TEST_SIGNERS = 10, 8, 5, 2  # mục tiêu / tối thiểu clip mỗi (người ký, sign)
MIN_NEG_PER_SIGNER, MIN_REVIEWED = 20, 0.95
MIN_SEC, MAX_SEC = 1.5, 8.0  # clip gồm nghỉ ~1s + sign + nghỉ ~1s
NEG_TYPES = {"idle", "gesture", "transition", "oov"}


def nfc(s):
    return unicodedata.normalize("NFC", (s or "").strip())


def assign_splits(signers, n_val=1, n_test=2):
    """Chia người ký theo thứ tự băm ổn định (không phụ thuộc thứ tự dòng): test trước, rồi val, còn lại train."""
    order = sorted(set(signers), key=lambda s: hashlib.sha1(s.encode()).hexdigest())
    n_test, n_val = min(n_test, len(order)), min(n_val, max(0, len(order) - n_test))
    return {s: ("test" if i < n_test else "val" if i < n_test + n_val else "train") for i, s in enumerate(order)}


def summarize(rows, vocab):
    """rows: list dict từ labels.csv; vocab: list tên sign. -> dict báo cáo + lỗi + cổng."""
    vocab_n = {nfc(v).lower(): nfc(v) for v in vocab}
    errors, cells, neg, rev = [], Counter(), defaultdict(Counter), Counter()
    signers, settings = set(), defaultdict(set)
    for r in rows:
        kind = (r.get("kind") or "").strip() or ("sign" if nfc(r["sign_name"]) else "negative")
        s = r["signer"].strip()
        signers.add(s)
        settings[s].add((r.get("setting") or "").strip())
        rev[(r.get("reviewer_ok") or "").strip().lower() or "chua_duyet"] += 1
        if kind == "sign":
            name = vocab_n.get(nfc(r["sign_name"]).lower())
            if name is None:
                errors.append(f'sign ngoài từ vựng được gắn kind=sign: {r["filename"]} ({r["sign_name"]})')
                continue
            cells[(s, name)] += 1
        elif kind == "negative":
            t = (r.get("neg_type") or "").strip()
            if t not in NEG_TYPES:
                errors.append(f'clip âm thiếu/sai neg_type {sorted(NEG_TYPES)}: {r["filename"]}')
            neg[s][t or "?"] += 1
        else:
            errors.append(f"kind không hợp lệ: {r['filename']} ({kind})")
    sg = sorted(signers)
    missing = [(s, v) for s in sg for v in vocab_n.values() if cells[(s, v)] == 0]
    low = [(s, v, cells[(s, v)]) for s in sg for v in vocab_n.values() if 0 < cells[(s, v)] < MIN_PER_CELL]
    splits = assign_splits(sg)
    reviewed = 1 - rev["chua_duyet"] / max(1, len(rows))
    bad_rev = rev["no"]
    gates = {
        f"≥{MIN_SIGNERS} người ký": len(sg) >= MIN_SIGNERS,
        f"≥{MIN_TEST_SIGNERS} người ký test": sum(v == "test" for v in splits.values()) >= MIN_TEST_SIGNERS,
        "mọi người ký đủ mọi sign": not missing,
        f"mỗi (người ký, sign) ≥{MIN_PER_CELL} clip": not missing and not low,
        f"mỗi người ký ≥{MIN_NEG_PER_SIGNER} clip âm": all(sum(neg[s].values()) >= MIN_NEG_PER_SIGNER for s in sg) if sg else False,
        f"đã duyệt nhãn ≥{int(MIN_REVIEWED * 100)}% và không có 'no'": reviewed >= MIN_REVIEWED and bad_rev == 0,
        "mỗi người ký ≥2 bối cảnh (setting)": all(len(settings[s] - {""}) >= 2 for s in sg) if sg else False,
        "không có lỗi nhãn": not errors,
    }
    return dict(n_clips=len(rows), signers=sg, splits=splits, cells=dict(cells), missing=missing, low=low, negatives={s: dict(c) for s, c in neg.items()},
                reviewed_frac=round(reviewed, 3), review_status=dict(rev), errors=errors, gates=gates, ready=all(gates.values()))


def durations(folder, rows):  # pragma: no cover - cần cv2 + video thật
    try:
        import cv2
    except ImportError:
        return None
    bad = []
    for r in rows:
        p = Path(folder) / r["filename"]
        if not p.exists():
            bad.append((r["filename"], "không thấy file"))
            continue
        cap = cv2.VideoCapture(str(p))
        n, fps = cap.get(cv2.CAP_PROP_FRAME_COUNT), cap.get(cv2.CAP_PROP_FPS) or 30
        cap.release()
        sec = n / fps if fps else 0
        if not MIN_SEC <= sec <= MAX_SEC:
            bad.append((r["filename"], f"{sec:.1f}s ngoài [{MIN_SEC}, {MAX_SEC}]"))
    return bad


def main(argv):  # pragma: no cover
    sys.stdout.reconfigure(encoding="utf-8")
    folder = Path(argv[1])
    vocab_path = Path(argv[argv.index("--vocab") + 1]) if "--vocab" in argv else Path(__file__).parent / "vocab_v1.csv"
    rows = list(csv.DictReader(open(folder / "labels.csv", encoding="utf-8-sig")))
    if not rows or not NEED <= set(rows[0]):
        raise SystemExit(f"labels.csv phải có đủ cột {sorted(NEED)} và ít nhất 1 dòng")
    vocab = [r["sign_name"] for r in csv.DictReader(open(vocab_path, encoding="utf-8-sig")) if (r.get("include") or "yes").strip().lower() != "no"]
    rep = summarize(rows, vocab)
    print(f'{rep["n_clips"]} clip | {len(rep["signers"])} người ký | từ vựng {len(vocab)} sign | đã duyệt {rep["reviewed_frac"]:.0%}')
    for g, ok in rep["gates"].items():
        print(("  ĐẠT   " if ok else "  CHƯA  ") + g)
    for e in rep["errors"][:15]:
        print("  LỖI:", e)
    if rep["missing"]:
        print("  thiếu (người ký, sign):", rep["missing"][:12], "..." if len(rep["missing"]) > 12 else "")
    if rep["low"]:
        print("  ít clip (người ký, sign, n):", rep["low"][:12], "..." if len(rep["low"]) > 12 else "")
    d = durations(folder, rows)
    if d:
        print("  thời lượng/file lỗi:", d[:10])
    with open(folder / "signer_split.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["signer", "split"])
        w.writerows(sorted(rep["splits"].items()))
    print("→ ghi signer_split.csv (người ký test KHÔNG được dùng để chọn mô hình/ngưỡng). Sẵn sàng huấn luyện + đánh giá:", "CÓ" if rep["ready"] else "CHƯA")


if __name__ == "__main__":
    main(sys.argv)
