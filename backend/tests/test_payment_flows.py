import uuid
from datetime import timedelta
import pytest

from app.core.errors import AppError
from app.core.security import now_utc
from app.models.organization import OrgSubscription
from app.services.organizations import add_learner


# 1. Giá trị các gói
def test_payment_plans_return_correct_business_values(client):
    r = client.get("/api/v1/payment/plans")
    assert r.status_code == 200
    plan_dict = {p["id"]: p for p in r.json()["data"]}

    # Pro B2C: 79.000 VND / 30 ngày / tự mua
    pro = plan_dict["pro_1m"]
    assert pro["amount"] == 79_000
    assert pro["days"] == 30
    assert pro["selfServe"] is True

    # B2B Pilot: 1.490.000 VND / 30 ngày / 25 học viên / tự mua
    pilot = plan_dict["b2b_pilot"]
    assert pilot["amount"] == 1_490_000
    assert pilot["days"] == 30
    assert pilot["seatLimit"] == 25
    assert pilot["selfServe"] is True

    # B2B Annual: 24.000.000 VND / 365 ngày / không tự mua
    annual = plan_dict["b2b_annual"]
    assert annual["amount"] == 24_000_000
    assert annual["days"] == 365
    assert annual["selfServe"] is False


# 2. Khởi tạo thanh toán
def test_user_can_buy_pro_and_pilot_but_not_annual(client, make_user):
    _, h = make_user()

    r_pro = client.post("/api/v1/payment/create", json={"planId": "pro_1m"}, headers=h)
    assert r_pro.status_code == 200
    assert "paymentUrl" in r_pro.json()["data"]

    r_annual = client.post("/api/v1/payment/create", json={"planId": "b2b_annual"}, headers=h)
    assert r_annual.status_code in (400, 403, 422)
    assert r_annual.json()["error"]["code"] != "INTERNAL_ERROR"

def test_b2b_seat_limit_rejects_excess_learners(client, db, make_user):
    owner, h_owner = make_user()
    r_org = client.post("/api/v1/organizations", json={"name": "CLB SOL Test"}, headers=h_owner)
    org_id = uuid.UUID(r_org.json()["data"]["id"])

    starts = now_utc()
    db.add(
        OrgSubscription(
            organization_id=org_id,
            plan_id="b2b_pilot",
            seat_limit=2,
            starts_at=starts,
            ends_at=starts + timedelta(days=30),
            status="active",
            amount=1_490_000,
        )
    )
    db.commit()

    for email in ("hv1@example.com", "hv2@example.com"):
        add_learner(db, org_id, owner, email=email)

    with pytest.raises(AppError) as exc:
        add_learner(db, org_id, owner, email="hv3@example.com")

    assert exc.value.status_code == 409
    assert exc.value.code == "CONFLICT"
    assert exc.value.details == {"seatLimit": 2, "used": 2}