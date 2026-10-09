from fastapi import APIRouter
from fastapi.params import Depends

from app.api.v1 import auth, catalog, health, me
from app.core.envelope import success
from app.models.user import User
from app.services import auth_service
from app.api.deps import get_current_user
from app.api.v1 import contributions, reviews

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(catalog.router)
api_router.include_router(me.router)

api_router.include_router(contributions.router, prefix="/contributions", tags=["contributions"])
api_router.include_router(reviews.router, prefix="/reviews", tags=["reviews"])