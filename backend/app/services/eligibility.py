from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.contribution import ConsentRecord, Contribution


def latest_consents(db: Session, contribution_id) -> dict[str, bool]:
    """purpose -> granted cua dong co `version` lon nhat."""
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
