"""P0: dựng D:/signbridge_data/v1/clips.csv (tầng A + lớp âm + clip kiểm tra nhãn) từ visign (cục bộ) và KhangCN (đã tải).

Chạy lại được sau khi tải xong KhangCN. Quy tắc:
- visign: bỏ clip trùng `<id>_<n>.mp4` khi có `<id>.mp4` (theo README visign_mediapipe); session = id gốc.
- KhangCN: session = lớp + khối 15 clip liên tiếp (tên file liên tiếp; chỉ là ĐẠI DIỆN phiên quay, KHÔNG phải người ký).
- role: sign (tầng A) | negative (tay nghỉ, từ ngoài tầng A) | verify (lớp nghi nhầm thanh điệu, chỉ để kiểm tra nhãn chéo nguồn).
"""
import csv
import hashlib
import random
import re
import sys
import unicodedata
from pathlib import Path

V1 = Path(r"D:\signbridge_data\v1")
VISIGN = Path(r"D:\signbridge_data\visign\extracted\dataset\train")
KHANG = Path(r"D:\signbridge_data\khang\videos\train")
N = lambda s: unicodedata.normalize("NFC", s)

VIS_A = {"cảm ơn": "Cảm ơn", "ăn": "Ăn", "xin lỗi": "Xin lỗi", "đi": "Đi", "uống": "Uống", "tối": "Tối", "nghe": "Nghe",
         "trường học": "Trường học", "thức dậy": "Thức dậy", "nghỉ ngơi": "Nghỉ ngơi", "chân": "Chân", "cứu": "Cứu",
         "bệnh viện": "Bệnh viện"}  # bỏ "Đau" (visign không có lớp "Đau", chỉ có "Đầu") và "Ho" (chỉ 5 clip; "Họ" 30 clip là sign khác)
VIS_NOT_NEG = {"chào"}  # gần nghĩa "xin chào"
KH_A = {"cam_on": "Cảm ơn", "cam_on2": "Cảm ơn", "an": "Ăn", "an2": "Ăn", "xin_loi": "Xin lỗi", "xin_loi2": "Xin lỗi", "met_moi": "Mệt mỏi",
        "xin_chao": "Xin chào", "xin_chao2": "Xin chào", "di": "Đi", "ten": "Tên", "ten2": "Tên", "uong": "Uống", "uong2": "Uống",
        "tuc_gian": "Tức giận", "tuc_gian2": "Tức giận", "lo_so": "Lo sợ"}
KH_VERIFY = {"toi": "Tối?", "buoi_toi": "Tối?"}  # 'toi' nghi là "Tôi"; 'buoi_toi' là "buổi tối" — kiểm tra bằng chéo nguồn
PER_NEG = 6


def cid(src, path):
    return f"{src}_{hashlib.sha1(str(path).encode()).hexdigest()[:10]}"


def main():
    rows = []
    rnd = random.Random(42)
    # visign
    for d in sorted(VISIGN.iterdir()):
        cls = N(d.name)
        files = sorted(p for p in d.glob("*.mp4"))
        names = {p.name for p in files}
        keep = [p for p in files if not (re.fullmatch(r"(\d+)_\d+\.mp4", p.name) and re.sub(r"_\d+\.mp4$", ".mp4", p.name) in names)]
        word = VIS_A.get(cls.lower())
        if word:
            for p in keep:
                rows.append(dict(clip_id=cid("visign", p), source="visign", path=p, label=word, role="sign", session=re.sub(r"_\d+\.mp4$|\.mp4$", "", p.name), orig_class=cls))
        elif cls.lower() not in VIS_NOT_NEG:
            for p in rnd.sample(keep, min(PER_NEG, len(keep))):
                rows.append(dict(clip_id=cid("visign", p), source="visign", path=p, label="__oov__", role="negative", session=p.stem, orig_class=cls))
    # KhangCN
    if KHANG.exists():
        for d in sorted(KHANG.iterdir()):
            files = sorted(d.glob("*.mp4"))
            if not files:
                continue
            c = d.name
            if c in KH_A:
                label, role = KH_A[c], "sign"
            elif c in KH_VERIFY:
                label, role = KH_VERIFY[c], "verify"
            elif c == "__idle__tay_xuoi_hong":
                label, role = "__idle__", "negative"
            else:
                label, role = "__oov__", "negative"
            for i, p in enumerate(files):
                rows.append(dict(clip_id=cid("khang", p), source="khang", path=p, label=label, role=role, session=f"{c}:{i // 15}", orig_class=c))
    V1.mkdir(parents=True, exist_ok=True)
    cols = ["clip_id", "source", "path", "label", "role", "session", "orig_class"]
    with open(V1 / "clips.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, cols)
        w.writeheader()
        w.writerows(rows)
    sys.stdout.reconfigure(encoding="utf-8")
    from collections import Counter
    print("tong:", len(rows), "| theo nguon/vai tro:", dict(Counter((r["source"], r["role"]) for r in rows)))
    sign = Counter(r["label"] for r in rows if r["role"] == "sign")
    print("tang A:", len(sign), "tu |", dict(sign.most_common()))


if __name__ == "__main__":
    main()
