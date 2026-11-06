"""python -m ops.latency_report logs\\app.log"""
import json
import re
import sys
from collections import defaultdict

UUID = re.compile(r"[0-9a-fA-F-]{36}")


def pct(v, p):
    v = sorted(v)
    return v[min(len(v) - 1, int(len(v) * p))]


def main(path: str) -> None:
    raw = open(path, "rb").read()
    text = raw.decode("utf-16") if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else raw.decode("utf-8", "ignore")
    by, bad = defaultdict(list), defaultdict(int)
    for line in text.splitlines():
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if r.get("logger") != "app.request" or "durationMs" not in r:
            continue
        key = f'{r["method"]} {UUID.sub("{id}", r["path"])}'
        by[key].append(r["durationMs"])
        if r["status"] >= 500:
            bad[key] += 1
    print(f'{"endpoint":<46}{"n":>7}{"p50":>8}{"p95":>8}{"p99":>8}{"5xx":>6}')
    for k, v in sorted(by.items(), key=lambda kv: -len(kv[1])):
        print(f"{k:<46}{len(v):>7}{pct(v, .5):>8.0f}{pct(v, .95):>8.0f}{pct(v, .99):>8.0f}{bad[k]:>6}")


if __name__ == "__main__":
    main(sys.argv[1])