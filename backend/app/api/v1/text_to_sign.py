from collections import Counter

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.v1.catalog import _to_motion_out
from app.core.config import settings
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode
from app.core.rate_limit import RateLimiter
from app.db.database import get_db
from app.schemas.text_to_sign import SequenceSummary, TextToSignOut, TextToSignReq, TokenOut
from app.services.text_to_sign import resolve_text

router = APIRouter(prefix="/text-to-sign", tags=["text-to-sign"])
limit_sequence = RateLimiter("tts:sequence", limit=60, window_seconds=60)


@router.post("/sequence", dependencies=[Depends(limit_sequence)])
def build_sequence(body: TextToSignReq, db: Session = Depends(get_db)):
    """Luôn trả 200; mỗi token tự mang trạng thái của nó."""
    region = (body.region or "").strip() or None
    if region and region not in settings.supported_regions:
        raise AppError(
            422, ErrorCode.VALIDATION_ERROR, "Request validation failed",
            [{"field": "region", "message": f"Must be one of: {', '.join(settings.supported_regions)}"}],
        )

    tokens = [
        TokenOut(
            text=r.text,
            status=r.status,
            match_type=r.match_type,
            sign_id=str(r.sign.id) if r.sign else None,
            word=r.sign.word if r.sign else None,
            gloss=r.sign.gloss if r.sign else None,
            motion=_to_motion_out(r.motion) if r.motion else None,
        )
        for r in resolve_text(db, body.text, region)
    ]
    counts = Counter(t.status for t in tokens)
    summary = SequenceSummary(
        total=len(tokens),
        resolved=counts["resolved"],
        unknown_token=counts["unknown_token"],
        missing_sign=counts["missing_sign"],
        missing_motion=counts["missing_motion"],
        complete=bool(tokens) and counts["resolved"] == len(tokens),
    )
    return success(TextToSignOut(
        text=body.text,
        tokens=tokens,
        sequence=[t.motion for t in tokens if t.status == "resolved"],
        summary=summary,
    ))