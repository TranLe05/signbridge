from fastapi import APIRouter

from app.api.v1 import (
    auth,
    catalog,
    classes,
    contributions,
    health,
    learning,
    me,
    me_classroom,
    motion_jobs,
    org_roster,
    organizations,
    payment,
    policies,
    recognition,
    reviews,
    rewards,
    text_to_sign,
    translation_review,
    translations,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(catalog.router)
api_router.include_router(me.router)
api_router.include_router(contributions.router, prefix="/contributions", tags=["contributions"])
api_router.include_router(reviews.contrib_router, prefix="/contributions", tags=["reviews"])
api_router.include_router(reviews.router, prefix="/reviews", tags=["reviews"])
api_router.include_router(rewards.router)
api_router.include_router(learning.router)
api_router.include_router(text_to_sign.router)
api_router.include_router(recognition.router)
api_router.include_router(translations.router)
api_router.include_router(payment.router)
api_router.include_router(policies.router)
api_router.include_router(motion_jobs.router)
api_router.include_router(translation_review.router)
api_router.include_router(organizations.router)
api_router.include_router(org_roster.router)
api_router.include_router(classes.router)
api_router.include_router(me_classroom.router)