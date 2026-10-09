from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.core.envelope import success
from app.models.user import User
from app.services import auth_service

router = APIRouter(tags=["profile"])


def build_me_payload(user: User) -> dict:
    return {"user": auth_service.to_summary(user)}


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return success(build_me_payload(current_user))
