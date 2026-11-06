from fastapi import APIRouter


from app.api.v1 import (
    auth,
    catalog,
    contributions,
    health,
    learning,
    me,
    payment,
    policies,
    recognition,
    reviews,
    rewards,
    text_to_sign,
    translations,
    organizations,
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
api_router.include_router(organizations.router)

from app.api.v1 import motion_jobs
api_router.include_router(motion_jobs.router)

from app.api.v1 import translation_review
api_router.include_router(translation_review.router)
