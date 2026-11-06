import uuid
from datetime import timedelta
from sqlalchemy import select, func
from app.core.config import settings
from app.core.security import now_utc
from app.models.catalog import SignCategory, Sign
from app.models.learning import LearningProgress
from app.models.usage import UsageDaily

# -- Helpers tạo dữ liệu nhanh --
def setup_categories_and_signs(db):
    # Tạo category Free
    free_cat = SignCategory(slug="giao-tiep-co-ban", name="Giao tiếp", sort_order=1)
    # Tạo category Pro
    pro_cat = SignCategory(slug="benh-thuong-gap", name="Bệnh", sort_order=2)
    db.add_all([free_cat, pro_cat])
    db.commit()

    free_sign = Sign(key="hello", word="xin chao", gloss="HELLO", category_id=free_cat.id)
    pro_sign = Sign(key="fever", word="sot", gloss="FEVER", category_id=pro_cat.id)
    db.add_all([free_sign, pro_sign])
    db.commit()
    return free_cat, pro_cat, free_sign, pro_sign


# Yêu cầu 1, 6: User Free học bài Free OK, bài Pro bị 403 & Đếm Paywall
def test_free_user_access_and_paywall_tracking(client, db, make_user):
    free_cat, pro_cat, _, _ = setup_categories_and_signs(db)
    _, h = make_user() # User Free mặc định

    # Học Free -> 200
    r_free = client.get(f"/api/v1/learning/deck?category={free_cat.slug}", headers=h)
    assert r_free.status_code == 200

    # Học Pro -> 403
    r_pro = client.get(f"/api/v1/learning/deck?category={pro_cat.slug}", headers=h)
    assert r_pro.status_code == 403
    assert r_pro.json()["error"]["code"] == "PRO_REQUIRED"

    # Yêu cầu 6: Kiểm tra Paywall Hits trong db
    db.expire_all() # Reset session cache
    paywall_hits = db.scalar(
        select(UsageDaily.value).where(UsageDaily.metric == "paywall_hits")
    )
    assert paywall_hits is not None and paywall_hits >= 1


# Yêu cầu 2: Bộ thẻ random không lẫn nội dung Pro
def test_mixed_deck_only_contains_free_signs_for_free_users(client, db, make_user):
    setup_categories_and_signs(db)
    _, h = make_user()

    r = client.get("/api/v1/learning/deck", headers=h)
    assert r.status_code == 200
    deck = r.json()["data"]
    
    # Lấy danh sách slug các chủ đề miễn phí từ settings
    free_slugs = settings.free_learning_categories
    for q in deck:
        # Nếu có thông tin category trong response, kiểm tra trực tiếp
        # Nếu không, bạn cần lookup sign_id trong DB để assert nó thuộc free_slugs
        sign = db.get(Sign, uuid.UUID(q["signId"]))
        assert sign.category.slug in free_slugs

# Yêu cầu 3: Chặn lách luật (POST answers / reviews)
def test_prevent_bypassing_answers_and_reviews(client, db, make_user):
    _, _, _, pro_sign = setup_categories_and_signs(db)
    user, h = make_user()

    # Thử gửi answer cho sign Pro
    r_ans = client.post("/api/v1/learning/answers", headers=h, json={
        "signId": str(pro_sign.id), "selectedSignId": str(pro_sign.id)
    })
    assert r_ans.status_code == 403
    assert r_ans.json()["error"]["code"] == "PRO_REQUIRED"

    # Thử gửi review cho sign Pro
    r_rev = client.post("/api/v1/learning/reviews", headers=h, json={
        "signId": str(pro_sign.id), "remembered": True
    })
    assert r_rev.status_code == 403

    # Đảm bảo không có bản ghi LearningProgress nào bị tạo lén
    progress_count = db.scalar(select(func.count(LearningProgress.id)).where(LearningProgress.user_id == user.id))
    assert progress_count == 0


# Yêu cầu 4: Pro mở khóa và Hết hạn thì khóa lại
def test_pro_unlocks_and_expiry_locks_again(client, db, make_user):
    _, pro_cat, _, _ = setup_categories_and_signs(db)
    
    # 1. User mua gói Pro (paid_pro)
    user_paid, h_paid = make_user()
    user_paid.paid_pro_until = now_utc() + timedelta(days=5)
    db.commit()
    assert client.get(f"/api/v1/learning/deck?category={pro_cat.slug}", headers=h_paid).status_code == 200

    # 2. User xài Reward Pro
    user_reward, h_reward = make_user()
    user_reward.reward_pro_until = now_utc() + timedelta(days=5)
    db.commit()
    assert client.get(f"/api/v1/learning/deck?category={pro_cat.slug}", headers=h_reward).status_code == 200

    # 3. Pro hết hạn bị khóa lại
    user_expired, h_expired = make_user()
    user_expired.paid_pro_until = now_utc() - timedelta(days=1) # Đã hết hạn hôm qua
    db.commit()
    r = client.get(f"/api/v1/learning/deck?category={pro_cat.slug}", headers=h_expired)
    assert r.status_code == 403


# Yêu cầu 7: Kiểm tra cờ learningFree trong API /categories
def test_categories_endpoint_exposes_learning_free_flag(client, db):
    setup_categories_and_signs(db) # Tạo 1 free, 1 pro
    r = client.get("/api/v1/categories")
    assert r.status_code == 200
    cats = r.json()["data"]
    
    free_slugs = settings.free_learning_categories
    for c in cats:
        if c["slug"] in free_slugs:
            assert c["learningFree"] is True
        else:
            assert c["learningFree"] is False