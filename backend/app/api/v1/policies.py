from fastapi import APIRouter
from app.core.config import settings
from app.core.envelope import success

router = APIRouter(prefix="/policies", tags=["policies"])

@router.get("/contribution")
def contribution_notice():
    purposes = [
        {"purpose": "storage", "required": True, "title": "Video storage",
         "description": "SignBridge stores your uploaded videos in a private repository."},
        {"purpose": "qa_review", "required": True, "title": "Quality assurance review",
         "description": "Reviewers can view your videos for evaluation. Reward points are only awarded for accepted videos."},
        {"purpose": "training", "required": False, "title": "Model training",
         "description": "Allow the use of accepted videos to train and improve sign recognition models."},
    ]
    purposes.append({'purpose': 'motion_publication', 'required': False,
        'title': 'Chuyển video thành chuyển động ký hiệu',
        'description': 'Cho phép xử lý video đã được duyệt thành chuyển động và hiển thị avatar trong từ điển SignBridge. Video gốc vẫn riêng tư. Bạn có thể rút lại lựa chọn này.'})
    if settings.COMMERCIAL_ELIGIBILITY_ENABLED:
        purposes.append({"purpose": "commercial", "required": False, "title": "Commercial use",
                         "description": "Allow the use of data for commercial products."})
    return success({
        "policyVersion": settings.POLICY_VERSION,
        "summary": [
            f"You earn {settings.POINTS_PER_ACCEPTED} points for each accepted video, up to a maximum of {settings.MAX_ACCEPTED_PER_PILOT} videos during the pilot phase.",
            f"{settings.REDEEM_COST} points can be redeemed for {settings.REWARD_PRO_DAYS} days of Reward Pro.",
            "You can withdraw your consent at any time. Data already included in a frozen training dataset may not be removable.",
        ],
        "purposes": purposes,
        "retentionDays": settings.RAW_RETENTION_DAYS or None,
        "contact": settings.EMAIL_FROM,
    })