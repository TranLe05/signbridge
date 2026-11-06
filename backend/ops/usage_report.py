import argparse
import csv
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, select

from app.db.database import SessionLocal
from app.models.contribution import ContributionMedia
from app.models.usage import UsageDaily

METRICS = ("upload_bytes", "upload_objects", "api_requests", "paywall_hits")


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--days", type=int, default=30)
    p.add_argument("--csv")
    args = p.parse_args()
    since = date.today() - timedelta(days=args.days - 1)

    with SessionLocal() as db:
        rows = db.scalars(select(UsageDaily).where(UsageDaily.day >= since).order_by(UsageDaily.day)).all()
        stock_bytes, stock_objects = db.execute(
            select(func.coalesce(func.sum(ContributionMedia.size_bytes), 0), func.count(ContributionMedia.id))
            .where(ContributionMedia.upload_completed_at.is_not(None))
        ).one()

    per_day: dict = defaultdict(dict)
    totals = dict.fromkeys(METRICS, 0)
    for r in rows:
        per_day[r.day][r.metric] = r.value
        totals[r.metric] = totals.get(r.metric, 0) + r.value

    print(f"{'day':<12}{'upload_MB':>12}{'objects':>10}{'api_requests':>14}")
    for day in sorted(per_day):
        m = per_day[day]
        print(f"{day!s:<12}{m.get('upload_bytes', 0) / 1_048_576:>12.1f}"
              f"{m.get('upload_objects', 0):>10}{m.get('api_requests', 0):>14}")
    print(f"{'TOTAL':<12}{totals['upload_bytes'] / 1_048_576:>12.1f}"
          f"{totals['upload_objects']:>10}{totals['api_requests']:>14}")
    print(f"\nĐang lưu: {stock_objects} object, {stock_bytes / 1_073_741_824:.3f} GB")

    if args.csv:
        with open(args.csv, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["day", *METRICS])
            for day in sorted(per_day):
                w.writerow([day, *(per_day[day].get(k, 0) for k in METRICS)])
        print(f"Đã ghi {args.csv}")


if __name__ == "__main__":
    main()