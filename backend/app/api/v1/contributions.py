import uuid
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.envelope import success, paginated
from app.core.errors import NotFoundError
from app.db.database import get_db
from app.models.user import User
from app.models.contribution import Contribution, ConsentRecord 
from app.schemas.contribution import ContributionCreateReq, ConsentUpdateReq

router = APIRouter()

@router.post("", status_code=201)
def create_contribution(
    req: ContributionCreateReq,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    new_contrib = Contribution(
        sign_id=uuid.UUID(req.sign_id),
        user_id=current_user.id,
        status="pending",
        has_media=False
    )
    db.add(new_contrib)
    db.commit()
    db.refresh(new_contrib)
    return success({
        "id": str(new_contrib.id), "signId": str(new_contrib.sign_id),
        "status": new_contrib.status, "hasMedia": new_contrib.has_media,
        "createdAt": new_contrib.created_at
    })

# LẤY LỊCH SỬ (Phân trang)
@router.get("")
def list_history(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    stmt = select(Contribution).where(Contribution.user_id == current_user.id)
    total_items = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    
    rows = db.scalars(stmt.order_by(Contribution.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    
    items = [{
        "id": str(r.id), "signId": str(r.sign_id), "status": r.status,
        "hasMedia": r.has_media, "createdAt": r.created_at
    } for r in rows]
    return paginated(items, page=page, page_size=page_size, total_items=total_items)

@router.post("/{contrib_id}/media/presign")
def get_media_presign(contrib_id: uuid.UUID, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    contrib = db.scalar(select(Contribution).where(Contribution.id == contrib_id, Contribution.user_id == current_user.id))
    if not contrib: raise NotFoundError("Contribution not found")
    return success({"uploadUrl": f"https://s3.local/uploads/{contrib_id}?sig=fake"})

@router.post("/{contrib_id}/media/complete")
def complete_media(contrib_id: uuid.UUID, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    contrib = db.scalar(select(Contribution).where(Contribution.id == contrib_id, Contribution.user_id == current_user.id))
    if not contrib: raise NotFoundError("Contribution not found")
    contrib.has_media = True
    db.commit()
    return success({"message": "Upload complete"})


@router.post("/{contrib_id}/consents")
def update_consents(
    contrib_id: uuid.UUID,
    req: ConsentUpdateReq,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    contrib = db.scalar(select(Contribution).where(Contribution.id == contrib_id, Contribution.user_id == current_user.id))
    if not contrib: raise NotFoundError("Contribution not found")

    for item in req.consents:
        # Lấy consent version mới nhất của mục đích này
        latest = db.scalar(select(ConsentRecord).where(
            ConsentRecord.contribution_id == contrib_id, ConsentRecord.purpose == item.purpose
        ).order_by(ConsentRecord.version.desc()))
        
        if latest and latest.granted == item.granted:
            continue # Không đổi gì thì bỏ qua
            
        next_version = (latest.version + 1) if latest else 1
        db.add(ConsentRecord(
            user_id=current_user.id,
            contribution_id=contrib_id, 
            purpose=item.purpose, 
            granted=item.granted,
            policy_version="v1", # Hard-code tạm
            version=next_version
        ))
    db.commit()
    return success({"message": "Consents updated"})