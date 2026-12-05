"""Thống kê số clip theo sign trên các nguồn công khai, CÓ XÉT THANH ĐIỆU (thay cho bản gộp-bỏ-dấu bị sai).

Nguồn có dấu (khớp chính xác theo tên NFC, không phân biệt hoa/thường): visign (bảng trong README visign_mediapipe), signconnect (label.csv),
dự án 131 sign (registry/manifest.csv), catalog backend (word + aliases). Nguồn KHÔNG dấu: KhangCN (tên lớp), quangcaa (tên thư mục).
Một lớp không dấu chỉ được cộng cho sign có dấu W khi slug không dấu của W KHÔNG trùng với sign có dấu khác (cột `trung_slug`=1);
nếu trùng (ban <- Bàn/Bạn/Bản, toi <- Tôi/Tối, ho <- Ho/Họ/Hồ...) thì chỉ ghi vào cột `ascii_mo_ho`, KHÔNG cộng vào `tong_tin_cay`.
Chạy: python experiments/sign_coverage.py  -> experiments/sign_coverage_ge20.csv, sign_coverage_project131.csv
"""
import collections
import csv
import io
import json
import re
import sys
import unicodedata
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LETTERS = {"a", "b", "aa", "aw", "t", "u", "h", "o", "g", "n", "k", "c", "d", "e", "i", "l", "m", "p", "q", "r", "s", "v", "x", "y", ""}  # chữ cái/ký tự rời (duyệt tay)
BACKEND = ROOT.parent / "backend" / "data" / "catalog_south_ou2026.json"
UA = {"User-Agent": "curl/8"}


def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120).read().decode("utf-8")


def exact(t):
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", str(t)).strip().lower())


def ascii_slug(t):
    t = unicodedata.normalize("NFD", str(t).lower().replace("đ", "d"))
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "_", t).strip("_")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    dia = {}  # nguồn có dấu -> {exact: (clip, tên hiển thị)}
    md = get("https://huggingface.co/datasets/Haloroute/ViSignLanguage-MediaPipe/raw/main/README.md")
    vs = {}
    for m in re.finditer(r"^\|\s*\d+\s*\|\s*(.+?)\s*\|\s*(\d+)\s*\|", md, re.M):
        vs[exact(m.group(1))] = (int(m.group(2)), unicodedata.normalize("NFC", m.group(1)))
    dia["visign"] = vs
    lab = list(csv.DictReader(io.StringIO(get("https://huggingface.co/datasets/Lakeserl/SignConnect/resolve/main/Text/label.csv"))))
    sc = collections.Counter(exact(r["LABEL"]) for r in lab)
    nm = {exact(r["LABEL"]): r["LABEL"] for r in lab}
    dia["signconnect"] = {k: (v, nm[k]) for k, v in sc.items()}
    proj = collections.Counter()
    pn = {}
    for r in csv.DictReader(open(ROOT / "registry" / "manifest.csv", encoding="utf-8-sig")):
        proj[exact(r["sign_name"])] += 1
        pn[exact(r["sign_name"])] = r["sign_name"]
    dia["du_an"] = {k: (v, pn[k]) for k, v in proj.items()}
    asc = {}  # nguồn không dấu -> {slug: clip}
    kh = json.loads(get("https://huggingface.co/api/datasets/KhangCN/Video_VSL?blobs=true"))["siblings"]
    kc = collections.Counter(s["rfilename"].split("/")[2] for s in kh if s["rfilename"].startswith("videos/train/") and s["rfilename"].endswith(".mp4") and s["rfilename"].count("/") >= 3)
    asc["khang"] = {k: v for k, v in kc.items() if "," not in k and not k.startswith("__")}
    qd = json.loads(get("https://huggingface.co/api/datasets/quangcaa/VSL-4D-237w?blobs=true"))["siblings"]
    qc = collections.Counter(s["rfilename"].split("/")[0] for s in qd if s["rfilename"].endswith(".mp4"))
    asc["quangcaa"] = dict(qc)  # 3 góc quay = 3 file của 1 lần quay
    catalog = set()
    for c in json.load(open(BACKEND, encoding="utf-8")):
        for w in [c["word"]] + list(c.get("aliases") or []):
            catalog.add(exact(w))
    names = {}
    for d in dia.values():
        for k, (_, n) in d.items():
            names.setdefault(k, n)
    slug_to_exact = collections.defaultdict(set)
    for k in names:
        slug_to_exact[ascii_slug(k)].add(k)

    def row(k):
        s = ascii_slug(k)
        r = dict(ten=names[k], slug=s, visign=dia["visign"].get(k, (0,))[0], signconnect=dia["signconnect"].get(k, (0,))[0],
                 khang_khong_dau=asc["khang"].get(s, 0) + asc["khang"].get(s + "2", 0), quangcaa_khong_dau=asc["quangcaa"].get(s, 0),
                 trung_slug=1 if len(slug_to_exact[s]) > 1 else 0, clip_du_an=dia["du_an"].get(k, (0,))[0], trong_catalog="x" if k in catalog else "")
        r["chac_co_dau"] = r["visign"] + r["signconnect"]
        r["ascii_mo_ho"] = r["khang_khong_dau"] + r["quangcaa_khong_dau"]
        r["tong_tin_cay"] = r["chac_co_dau"] + (0 if r["trung_slug"] else r["ascii_mo_ho"])
        return r

    rows = [row(k) for k in names]
    ascii_only = []  # lớp không dấu không có sign có dấu tương ứng trong nguồn có dấu (ví dụ 'cam_on' vs 'Cảm ơn' đã khớp; 'xin_chao' thì không)
    known = {ascii_slug(k) for k in names}
    for src in ("khang",):
        for s, n in asc[src].items():
            base = re.sub(r"2$", "", s)
            if base not in known and s == base and base not in LETTERS:
                ascii_only.append(dict(ten=s, slug=base, visign=0, signconnect=0, khang_khong_dau=n + asc[src].get(base + "2", 0), quangcaa_khong_dau=asc["quangcaa"].get(base, 0),
                                       trung_slug=0, clip_du_an=0, trong_catalog="", chac_co_dau=0, ascii_mo_ho=0, tong_tin_cay=0))
    for r in ascii_only:
        r["ascii_mo_ho"] = r["khang_khong_dau"] + r["quangcaa_khong_dau"]
        r["tong_tin_cay"] = r["ascii_mo_ho"]  # slug không trùng sign có dấu nào -> tin tạm (CHƯA xác minh thanh điệu)
    cols = ["ten", "slug", "visign", "signconnect", "khang_khong_dau", "quangcaa_khong_dau", "chac_co_dau", "ascii_mo_ho", "trung_slug", "tong_tin_cay", "clip_du_an", "trong_catalog"]
    allrows = rows + ascii_only
    big = sorted([r for r in allrows if r["tong_tin_cay"] >= 20 and r["slug"] not in LETTERS and r["clip_du_an"] == 0] + [r for r in allrows if r["tong_tin_cay"] >= 20 and r["clip_du_an"] > 0],
                 key=lambda r: -r["tong_tin_cay"])
    mine = sorted([r for r in rows if r["clip_du_an"] > 0], key=lambda r: -r["tong_tin_cay"])
    out = Path(__file__).parent
    for fn, data in (("sign_coverage_ge20.csv", big), ("sign_coverage_project131.csv", mine)):
        with open(out / fn, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.DictWriter(f, cols, extrasaction="ignore")
            w.writeheader()
            w.writerows(data)
    cat_big = [r for r in big if r["trong_catalog"]]
    print("sign >=20 clip tin cay:", len(big), "| trong catalog:", len(cat_big))
    print("  trong catalog:", [(r["ten"], r["tong_tin_cay"]) for r in cat_big])
    print("du an 131:", len(mine), "dong | co >=1 clip ngoai tin cay:", sum(r["tong_tin_cay"] >= 1 for r in mine), "| >=10:", sum(r["tong_tin_cay"] >= 10 for r in mine),
          "| >=20:", sum(r["tong_tin_cay"] >= 20 for r in mine), "| trong catalog:", sum(1 for r in mine if r["trong_catalog"]))
    print("  du an >=20:", [(r["ten"], r["tong_tin_cay"], "TRUNG_SLUG" if r["trung_slug"] else "") for r in mine if r["tong_tin_cay"] >= 10])
    print("  du an co ascii_mo_ho nhung bi loai vi trung slug:", [(r["ten"], r["ascii_mo_ho"]) for r in mine if r["trung_slug"] and r["ascii_mo_ho"] >= 10])


if __name__ == "__main__":
    main()
