"""Hàm dựng dữ liệu cho test B2B. Chỉ dùng fixture có sẵn: client, db, make_user."""
import uuid
from datetime import timedelta
from types import SimpleNamespace

from app.core.security import now_utc
from app.models.catalog import MotionAsset, Sign, SignCategory
from app.models.classroom import AssignmentItem
from app.models.organization import Organization, OrganizationMember, OrgSubscription

BASE = "/api/v1"


def make_org(db, make_user, *, seats=10, days=30, name="Org"):
    owner, headers = make_user()
    org = Organization(name=name, owner_user_id=owner.id)
    db.add(org)
    db.flush()
    db.add(OrganizationMember(organization_id=org.id, user_id=owner.id, email=owner.email.lower(), role="owner", status="active"))
    start = now_utc() - timedelta(days=1)
    db.add(OrgSubscription(organization_id=org.id, plan_id="b2b_pilot", seat_limit=seats,
                           starts_at=start, ends_at=start + timedelta(days=days + 1), status="active", amount=0))
    db.commit()
    return SimpleNamespace(id=org.id, owner=owner, headers=headers)


def expire_plan(db, org_id):
    for s in db.query(OrgSubscription).filter(OrgSubscription.organization_id == org_id):
        s.ends_at = now_utc() - timedelta(hours=1)
    db.commit()


def onboard(client, db, make_user, org, invites, role):
    """Mời bằng email thật của một tài khoản rồi nhận lời mời, như luồng thật."""
    user, headers = make_user()
    url = f"{BASE}/organizations/{org.id}/" + ("teachers/invitations" if role == "teacher" else "learners")
    r = client.post(url, json={"email": user.email}, headers=org.headers)
    assert r.status_code == 201, r.text
    member_id = r.json()["data"]["memberId"]
    token = invites[-1][3]
    acc = client.post(f"{BASE}/organizations/invitations/accept", json={"token": token}, headers=headers)
    assert acc.status_code == 200, acc.text
    return SimpleNamespace(user=user, headers=headers, member_id=member_id)


def make_category(db, n=5):
    cat = SignCategory(slug=f"c-{uuid.uuid4().hex[:6]}", name="Chào hỏi")
    db.add(cat)
    db.flush()
    for i in range(n):
        sign = Sign(key=f"k-{uuid.uuid4().hex[:8]}", word=f"w{i}", gloss=f"G{i}", category_id=cat.id)
        db.add(sign)
        db.flush()
        db.add(MotionAsset(sign_id=sign.id, skeleton_version="v1", motion_version="v1", asset_uri=f"motion/{sign.key}.json",
                           clip_name="c", duration_ms=1000, sample_rate=30))
    db.commit()
    return cat


def correct_answers(db, assignment_id, *, wrong_for=()):
    """Đáp án đúng đọc thẳng từ DB. wrong_for: số thứ tự câu cố ý trả lời sai (cần 4 đáp án)."""
    items = db.query(AssignmentItem).filter(AssignmentItem.assignment_id == uuid.UUID(assignment_id)).order_by(AssignmentItem.position).all()
    return items
