"""P0: tải phần cần dùng của KhangCN/Video_VSL (Apache-2.0) về D:/signbridge_data/khang (ngoài repo).

Lấy: các lớp tầng A (kèm biến thể số 2), lớp để kiểm tra nhãn (toi, buoi_toi), lớp tay nghỉ (__idle__), và 6 clip/lớp cho ~40 lớp từ ngoài tầng A (lớp âm).
Chạy: python experiments/dl_khang.py   (chạy lại được: file đã có thì bỏ qua)
"""
import json
import random
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = "KhangCN/Video_VSL"
OUT = Path(r"D:\signbridge_data\khang")
TIER_A = ["cam_on", "cam_on2", "an", "an2", "xin_loi", "xin_loi2", "met_moi", "xin_chao", "xin_chao2", "di", "ten", "ten2",
          "uong", "uong2", "tuc_gian", "tuc_gian2", "lo_so"]
VERIFY = ["toi", "buoi_toi"]
NOT_NEG = set(TIER_A + VERIFY + ["uong_nuoc", "met", "ban", "ban2", "33,34,35,36,37,38,39,40,41,42,43", "__idle__tay_xuoi_hong"])
LETTERS = {"a", "aa", "aw", "b", "g", "h", "k", "n", "o", "t", "u"}
N_NEG_CLASSES, PER_NEG = 40, 6


def api():
    u = f"https://huggingface.co/api/datasets/{REPO}?blobs=true"
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "curl/8"}), timeout=120))["siblings"]


def fetch(item):
    rel, size = item
    dst = OUT / rel
    if dst.exists() and (not size or dst.stat().st_size == size):
        return 0
    dst.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://huggingface.co/datasets/{REPO}/resolve/main/{urllib.parse.quote(rel)}"
    for _ in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"}), timeout=120) as r, open(dst, "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            return 1
        except Exception as e:  # noqa: BLE001
            err = e
    print("LOI", rel, err)
    return -1


def main():
    files = [s for s in api() if s["rfilename"].startswith("videos/train/") and s["rfilename"].endswith(".mp4")]
    by = {}
    for s in files:
        by.setdefault(s["rfilename"].split("/")[2], []).append(s)
    pick = []
    for c in TIER_A + VERIFY + ["__idle__tay_xuoi_hong"]:
        pick += by.get(c, [])
    rnd = random.Random(42)
    others = sorted(c for c in by if c not in NOT_NEG and c not in LETTERS)
    neg_classes = rnd.sample(others, min(N_NEG_CLASSES, len(others)))
    for c in neg_classes:
        pick += sorted(by[c], key=lambda s: s["rfilename"])[:PER_NEG]
    tot = sum(s.get("size") or 0 for s in pick)
    print(f"{len(pick)} clip, {tot / 1e9:.2f} GB, lop am: {len(neg_classes)}", flush=True)
    json.dump(dict(neg_classes=neg_classes, tier_a=TIER_A, verify=VERIFY), open(OUT.parent / "khang_selection.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2) if OUT.parent.exists() else None
    done = 0
    with ThreadPoolExecutor(8) as ex:
        for i, r in enumerate(ex.map(fetch, [(s["rfilename"], s.get("size")) for s in pick]), 1):
            done += r > 0
            if i % 100 == 0:
                print(i, "/", len(pick), flush=True)
    print("xong, tai moi:", done, flush=True)


if __name__ == "__main__":
    sys.exit(main())
