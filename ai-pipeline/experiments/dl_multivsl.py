"""Tải keypoint DWPose của Multi-VSL (Tri1/Multi-VSL-front-skeleton) về D:/signbridge_data/multivsl/<view>/<signer>/*.npz.

Chạy: python experiments/dl_multivsl.py [--glosses 100] [--views center]   (chạy lại được; file đã có thì bỏ qua)
Gloss = số cuối tên file (ord1_<gloss>); nhãn số 0–999, chưa có tên tiếng Việt.
"""
import json
import re
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = "Tri1/Multi-VSL-front-skeleton"
OUT = Path(r"D:\signbridge_data\multivsl")
UA = {"User-Agent": "curl/8"}
PAT = re.compile(r"signer(\d+)_(center|left|right)_ord\d+_(\d+)\.npz$")


def arg(name, default):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def fetch(rel):
    m = PAT.search(rel)
    dst = OUT / m.group(2) / f"signer{int(m.group(1)):02d}" / rel.split("/")[-1]
    if dst.exists():
        return 0
    dst.parent.mkdir(parents=True, exist_ok=True)
    for _ in range(4):
        try:
            data = urllib.request.urlopen(urllib.request.Request(f"https://huggingface.co/datasets/{REPO}/resolve/main/{urllib.parse.quote(rel)}", headers=UA), timeout=60).read()
            dst.write_bytes(data)
            return 1
        except Exception:  # noqa: BLE001
            pass
    return -1


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    n_gloss, views = int(arg("--glosses", "100")), arg("--views", "center").split(",")
    sib = json.loads(urllib.request.urlopen(urllib.request.Request(f"https://huggingface.co/api/datasets/{REPO}", headers=UA), timeout=120).read())["siblings"]
    todo = []
    for s in sib:
        m = PAT.search(s["rfilename"])
        if m and m.group(2) in views and int(m.group(3)) < n_gloss:
            todo.append(s["rfilename"])
    print(f"{len(todo)} file (gloss < {n_gloss}, góc {views})", flush=True)
    ok = bad = 0
    with ThreadPoolExecutor(16) as ex:
        for i, r in enumerate(ex.map(fetch, todo), 1):
            ok += r == 1
            bad += r == -1
            if i % 500 == 0:
                print(i, "/", len(todo), flush=True)
    print(f"xong: tải mới {ok}, lỗi {bad}", flush=True)


if __name__ == "__main__":
    main()
