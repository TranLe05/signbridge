import argparse
import json
import sys
from collections import Counter
from pathlib import Path

from sqlalchemy import select

from app.db.database import SessionLocal
from app.models.catalog import Sign, SignAlias
from app.services.text_to_sign import normalize


def run(path: str, dry_run: bool) -> int:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        print("Lỗi: file phải là object {alias: sign_key}")
        return 1
    stats: Counter = Counter()
    with SessionLocal() as db:
        for raw, key in data.items():
            alias, key = normalize(raw), str(key).strip()
            if not alias or not key:
                print(f"[Lỗi] alias hoặc key rỗng: {raw!r} -> {key!r}")
                stats["errors"] += 1
                continue
            row = db.scalar(select(SignAlias).where(SignAlias.alias == alias))
            if row is None:
                db.add(SignAlias(alias=alias, sign_key=key))
                stats["inserted"] += 1
            elif row.sign_key != key:
                row.sign_key = key
                stats["updated"] += 1
            else:
                stats["unchanged"] += 1
            if db.scalar(select(Sign.id).where(Sign.key == key)) is None:
                stats["pending_sign"] += 1
                print(f"[!] '{alias}' -> '{key}': chưa có sign trong catalog (sẽ ra missing_sign)")
        db.rollback() if dry_run else db.commit()
    print(dict(stats), "(DRY-RUN)" if dry_run else "")
    return 1 if stats["errors"] else 0


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("file")
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args()
    sys.exit(run(a.file, a.dry_run))