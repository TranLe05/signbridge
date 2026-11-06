from sqlalchemy import select
from app.models.translation import ReviewedTranslation
from app.services.translation_rules import normalize_key, resolve_rule, RuleDecision, standard_from_gloss


def resolve_translation(db, source: str):
    reviewed = db.get(ReviewedTranslation, normalize_key(source))
    if reviewed:
        return RuleDecision(source_text=source, gloss=reviewed.gloss, match_kind='human-reviewed', rule_version='human-reference-v1')
    return resolve_rule(source)


def standard_from_reviewed_gloss(db, text: str):
    sources = db.scalars(select(ReviewedTranslation.source_text).where(ReviewedTranslation.gloss_key == normalize_key(text))).all()
    if sources:
        unique = {normalize_key(source): source for source in sources}
        return next(iter(unique.values())) if len(unique) == 1 else None
    return standard_from_gloss(text)
