import uuid
import pytest
from datetime import timedelta
from sqlalchemy import select
from app.core.security import now_utc
from app.models.organization import Organization, OrgSubscription, OrganizationMember
from app.services.plans import get_plans

# ---------------------------------------------------------
# 1. KIỂM THỬ GIÁ TRỊ CÁC GÓI 
# ---------------------------------------------------------
def test_payment_plans_return_correct_business_values(client):
    r = client.get("/api/v1/payment/plans")
    assert r.status_code == 200
    plans = r.json()["data"]
    
    # Chuyển list thành dict để dễ tra cứu theo ID
    plan_dict = {p["id"]: p for p in plans}
    
    # 1.1 Gói Pro B2C (79.000 VNĐ / 30 ngày / Tự mua)
    pro = plan_dict["pro_1m"]
    assert pro["amount"] == 79_000
    assert pro["days"] == 30
    assert pro["selfServe"] is True

    # 1.2 Gói B2B Pilot (1.490.000 VNĐ / 30 ngày / 25 học viên / Tự mua)
    pilot = plan_dict["b2b_pilot"]
    assert pilot["amount"] == 1_490_000
    assert pilot["days"] == 30
    assert pilot["seatLimit"] == 25
    assert pilot["selfServe"] is True

    # 1.3 Gói B2B Annual (24.000.000 VNĐ / 365 ngày / KHÔNG được tự mua)
    annual = plan_dict["b2b_annual"]
    assert annual["amount"] == 24_000_000
    assert annual["days"] == 365
    assert annual["selfServe"] is False

# ---------------------------------------------------------
# 2. KIỂM THỬ KHỞI TẠO THANH TOÁN (Self-serve vs Manual)
# ---------------------------------------------------------
def test_user_can_buy_pro_and_pilot_but_not_annual(client, make_user):
    _, h = make_user()
    
    # Mua Pro_1m -> Thành công sinh URL VNPay
    r_pro = client.post("/api/v1/payment/create", json={"planId": "pro_1m"}, headers=h)
    assert r_pro.status_code == 200
    assert "paymentUrl" in r_pro.json()["data"]

    # Mua B2B Annual -> Thất bại vì selfServe = False (Chỉ Admin cấp)
    r_annual = client.post("/api/v1/payment/create", json={"planId": "b2b_annual"}, headers=h)
    # Tùy logic bạn viết, có thể trả về 403 hoặc 400
    assert r_annual.status_code in (400, 403, 422) 
    assert r_annual.json()["error"]["code"] != "INTERNAL_ERROR"

# ---------------------------------------------------------
# 3. KIỂM THỬ GIỚI HẠN HỌC VIÊN B2B (Seat Limit)
# ---------------------------------------------------------
def test_b2b_seat_limit_rejects_excess_learners(client, db, make_user):
    # 3.1 Tạo tổ chức và giả lập đã mua gói có giới hạn 2 học viên (để test nhanh)
    owner, h_owner = make_user()
    
    # Giao diện FE sẽ gọi API tạo Org
    r_org = client.post("/api/v1/organizations", json={"name": "CLB SOL Test"}, headers=h_owner)
    org_id = r_org.json()["data"]["id"]
    
    # Truy vấn trực tiếp vào Database để lấy join_code
    org = db.get(Organization, uuid.UUID(org_id))
    join_code = org.join_code

    # Giả lập Admin cấp gói Pilot với giới hạn đúng 2 người (Bao gồm cả owner nếu tính)
    # Chú ý: Ở đây ta bơm trực tiếp vào DB để test logic Join
    starts = now_utc()
    sub = OrgSubscription(
        organization_id=uuid.UUID(org_id),
        plan_id="b2b_pilot",
        seat_limit=2,  # Set cứng 2 người cho dễ test
        starts_at=starts,
        ends_at=starts + timedelta(days=30),
        status="active",
        amount=1_490_000
    )
    db.add(sub)
    db.commit()

    # 3.2 Học viên 1 join -> Thành công (Chiếm slot 1)
    user1, h1 = make_user()
    r1 = client.post("/api/v1/organizations/join", json={"joinCode": join_code}, headers=h1)
    assert r1.status_code == 200

    # 3.3 Học viên 2 join -> Thành công (Chiếm slot 2 - Kín chỗ)
    user2, h2 = make_user()
    r2 = client.post("/api/v1/organizations/join", json={"joinCode": join_code}, headers=h2)
    assert r2.status_code == 200

    # 3.4 Học viên 3 join -> Thất bại (Báo lỗi 409 Hết chỗ)
    user3, h3 = make_user()
    r3 = client.post("/api/v1/organizations/join", json={"joinCode": join_code}, headers=h3)
    assert r3.status_code == 409
    assert r3.json()["error"]["code"] == "CONFLICT"
    assert "seatLimit" in r3.json()["error"]["details"]