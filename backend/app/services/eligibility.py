from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.contribution import ConsentRecord, Contribution


def latest_consents(db: Session, contribution_id) -> dict[str, bool]:
    rows = db.scalars(
        select(ConsentRecord)
        .where(ConsentRecord.contribution_id == contribution_id)
        .order_by(ConsentRecord.purpose, ConsentRecord.version)
    ).all()
    result: dict[str, bool] = {}
    for row in rows:  # da sap tang dan theo version -> dong sau ghi de dong truoc
        result[row.purpose] = row.granted
    return result


def eligibility(db: Session, contribution: Contribution) -> dict[str, bool]:
    consents = latest_consents(db, contribution.id)
    qa_accepted = contribution.status == "accepted"
    training = qa_accepted and consents.get("training", False)
    commercial = (
        training
        and consents.get("commercial", False)
        and settings.COMMERCIAL_ELIGIBILITY_ENABLED
    )
    return {
        "uploaded": contribution.status != "draft",
        "qaAccepted": qa_accepted,
        "trainingEligible": training,
        "commercialEligible": commercial,
    }


def data_summary(db: Session, user_id) -> dict[str, int]:
    rows = db.execute(
        select(Contribution.id, Contribution.status).where(Contribution.user_id == user_id)
    ).all()
    uploaded = sum(1 for _, status in rows if status != "draft")
    accepted_ids = [cid for cid, status in rows if status == "accepted"]

    latest: dict = {}
    if accepted_ids:
        consents = db.scalars(
            select(ConsentRecord)
            .where(ConsentRecord.contribution_id.in_(accepted_ids))
            .order_by(ConsentRecord.contribution_id, ConsentRecord.purpose, ConsentRecord.version)
        ).all()
        for row in consents:  # version tăng dần -> dòng sau ghi đè dòng trước
            latest.setdefault(row.contribution_id, {})[row.purpose] = row.granted

    training = commercial = 0
    for cid in accepted_ids:
        granted = latest.get(cid, {})
        if granted.get("training", False):
            training += 1
            if granted.get("commercial", False) and settings.COMMERCIAL_ELIGIBILITY_ENABLED:
                commercial += 1

    return {
        "uploaded": uploaded,
        "qaAccepted": len(accepted_ids),
        "trainingEligible": training,
        "commercialUseEligible": commercial,
    }


REQUIRED_PURPOSES = ("storage", "qa_review")

def missing_required_consents(db, contribution_id) -> list[str]:
    granted = latest_consents(db, contribution_id)
    return [p for p in REQUIRED_PURPOSES if not granted.get(p)]