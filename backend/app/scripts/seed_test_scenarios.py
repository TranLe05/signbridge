import argparse
import os
import uuid
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import select, text
from sqlalchemy.engine import make_url


def fixture_id(user_id, name):
    return uuid.uuid5(
        uuid.NAMESPACE_URL,
        f"signbridge/staging-fixtures/v1/{user_id}/{name}",
    )


def main():
    parser = argparse.ArgumentParser(
        description="Seed TEST display scenarios in staging."
    )
    parser.add_argument("--expected-database", required=True)
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Commit changes. Without this flag, rollback.",
    )
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[2]
    config = dotenv_values(root / ".env")

    if config.get("ENV") != "staging":
        raise SystemExit("STOP: ENV must be staging.")

    if (
        make_url(config.get("DATABASE_URL") or "").database
        != args.expected_database
    ):
        raise SystemExit("STOP: unexpected DATABASE_URL.")

    os.environ.update({
        key: value
        for key, value in config.items()
        if value is not None
    })

    from app.db.database import SessionLocal, engine
    from app.models.catalog import Sign, SignCategory
    from app.models.contribution import Contribution
    from app.models.flywheel import PointLedger
    from app.models.learning import LearningProgress
    from app.models.user import User

    stats = Counter()
    now = datetime.now(timezone.utc)

    def ensure(db, model, record_id, **values):
        existing = db.get(model, record_id)
        if existing is not None:
            stats[f"{model.__tablename__}:unchanged"] += 1
            return existing

        record = model(id=record_id, **values)
        db.add(record)
        db.flush()
        stats[f"{model.__tablename__}:created"] += 1
        return record

    try:
        with engine.connect() as connection:
            actual = connection.scalar(text("SELECT current_database()"))

        if actual != args.expected_database:
            raise SystemExit("STOP: unexpected connected database.")

        print("FIXTURE_TARGET:", actual)
        print("MODE:", "APPLY" if args.apply else "DRY_RUN")

        with SessionLocal() as db:
            try:
                user = db.scalar(
                    select(User).where(
                        User.email == "staging.user@signbridge.id.vn"
                    )
                )
                if (
                    user is None
                    or user.role != "user"
                    or not (user.display_name or "").startswith("TEST")
                ):
                    raise SystemExit("STOP: expected TEST user not found.")

                category = db.scalar(
                    select(SignCategory).where(
                        SignCategory.slug == "test-scenarios"
                    )
                )
                if category is None:
                    category = SignCategory(
                        slug="test-scenarios",
                        name="TEST - Du lieu gia lap",
                        description="Staging UI fixtures only; not real data.",
                        sort_order=999,
                    )
                    db.add(category)
                    db.flush()
                    stats["sign_categories:created"] += 1
                else:
                    if category.description != (
                        "Staging UI fixtures only; not real data."
                    ):
                        raise SystemExit("STOP: TEST category conflict.")
                    stats["sign_categories:unchanged"] += 1

                statuses = (
                    "accepted", "accepted", "accepted",
                    "accepted", "accepted",
                    "draft", "in_review", "rejected",
                )

                for index, status in enumerate(statuses, start=1):
                    created = now - timedelta(days=9 - index)

                    sign = ensure(
                        db,
                        Sign,
                        fixture_id(user.id, f"sign/{index}"),
                        key=f"fixture_south_{user.id.hex}_{index}",
                        word=f"TEST - {status} - {index}",
                        gloss=f"TEST-{index}",
                        description="Synthetic staging UI fixture.",
                        category_id=category.id,
                        region="south",
                        has_regional_variant=False,
                        source="fixture",
                        validation_status="pending",
                    )

                    contribution = ensure(
                        db,
                        Contribution,
                        fixture_id(user.id, f"contribution/{index}"),
                        user_id=user.id,
                        sign_id=sign.id,
                        client_request_id=fixture_id(
                            user.id, f"request/{index}"
                        ),
                        status=status,
                        submitted_at=(
                            None if status == "draft" else created
                        ),
                        reviewed_at=(
                            created + timedelta(hours=1)
                            if status in ("accepted", "rejected")
                            else None
                        ),
                        created_at=created,
                    )

                    if index <= 5:
                        ensure(
                            db,
                            PointLedger,
                            fixture_id(user.id, f"ledger/{index}"),
                            user_id=user.id,
                            contribution_id=contribution.id,
                            delta=10,
                            reason="fixture_test_only",
                            created_at=created + timedelta(hours=1),
                        )

                    if index <= 3:
                        ensure(
                            db,
                            LearningProgress,
                            fixture_id(user.id, f"progress/{index}"),
                            user_id=user.id,
                            sign_id=sign.id,
                            correct_count=3 if index == 1 else 1,
                            incorrect_count=0 if index == 1 else 2,
                            remembered=index == 1,
                            last_reviewed_at=created,
                        )

                if args.apply:
                    db.commit()
                else:
                    db.rollback()

            except BaseException:
                db.rollback()
                raise

        for name, count in sorted(stats.items()):
            print(f"{name}: {count}")

        print(
            "TEST_SCENARIOS_APPLIED"
            if args.apply
            else "TEST_SCENARIOS_DRY_RUN_OK"
        )
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()