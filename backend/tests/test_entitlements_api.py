from datetime import timedelta

from app.core.security import now_utc
from app.models.flywheel import PointLedger
from app.models.organization import Organization, OrganizationMember, OrgSubscription

ENT = "/api/v1/me/entitlements"
ME = "/api/v1/me"


# BE-P0-01: /me/entitlements
def test_entitlements_requires_token(client):
    assert client.get(ENT).status_code == 401


def test_entitlements_for_new_free_user(client, make_user):
    _, h = make_user()
    r = client.get(ENT, headers=h)
    assert r.status_code == 200            # trước đây là 500
    d = r.json()["data"]
    assert d["contributionPoints"] == 0
    assert d["accessLevel"] == "free" and d["planLabel"] == "Free"
    assert r.headers["Cache-Control"] == "no-store"


def test_entitlements_points_come_from_ledger(client, db, make_user):
    user, h = make_user()
    db.add_all([
        PointLedger(user_id=user.id, delta=30, reason="manual_bonus"),
        PointLedger(user_id=user.id, delta=-20, reason="manual_adjust"),
    ])
    db.commit()
    d = client.get(ENT, headers=h).json()["data"]
    assert d["contributionPoints"] == 10
    assert d["accessLevel"] == "free"      # có điểm nhưng chưa đổi thưởng thì vẫn Free


def test_entitlements_reflect_paid_reward_and_expired(client, db, make_user):
    paid, h_paid = make_user()
    paid.paid_pro_until = now_utc() + timedelta(days=3)
    reward, h_reward = make_user()
    reward.reward_pro_until = now_utc() + timedelta(days=3)
    expired, h_expired = make_user()
    expired.paid_pro_until = now_utc() - timedelta(days=1)
    db.commit()

    assert client.get(ENT, headers=h_paid).json()["data"]["planLabel"] == "Pro"
    assert client.get(ENT, headers=h_reward).json()["data"]["planLabel"] == "Reward Pro"
    e = client.get(ENT, headers=h_expired).json()["data"]
    assert e["accessLevel"] == "free" and e["paidPro"]["status"] == "expired"


# BE-P1-02: /me phải phản ánh Pro
def test_me_free_user_is_not_pro(client, make_user):
    _, h = make_user()
    u = client.get(ME, headers=h).json()["data"]["user"]
    assert u["isPro"] is False and u["proSource"] is None


def test_me_reflects_paid_pro(client, db, make_user):
    user, h = make_user()
    user.paid_pro_until = now_utc() + timedelta(days=3)
    db.commit()
    u = client.get(ME, headers=h).json()["data"]["user"]
    assert u["isPro"] is True and u["proSource"] == "paid"


def test_me_reflects_reward_pro(client, db, make_user):
    user, h = make_user()
    user.reward_pro_until = now_utc() + timedelta(days=3)
    db.commit()
    u = client.get(ME, headers=h).json()["data"]["user"]
    assert u["isPro"] is True and u["proSource"] == "reward"


def test_me_reflects_org_pro(client, db, make_user):
    owner, _ = make_user()
    member, h = make_user()
    org = Organization(name="Org Test", join_code="ABCD1234", owner_user_id=owner.id)
    db.add(org)
    db.flush()
    now = now_utc()
    db.add_all([
        OrganizationMember(organization_id=org.id, user_id=member.id, role="learner"),
        OrgSubscription(organization_id=org.id, plan_id="b2b_pilot", seat_limit=5,
                        starts_at=now - timedelta(minutes=1), ends_at=now + timedelta(days=10),
                        status="active", amount=0),
    ])
    db.commit()

    u = client.get(ME, headers=h).json()["data"]["user"]
    assert u["isPro"] is True and u["proSource"] == "organization"
    assert client.get(ENT, headers=h).json()["data"]["planLabel"] == "Organization Pro"


def test_paid_has_priority_over_reward(client, db, make_user):
    user, h = make_user()
    user.paid_pro_until = now_utc() + timedelta(days=3)
    user.reward_pro_until = now_utc() + timedelta(days=30)
    db.commit()
    assert client.get(ME, headers=h).json()["data"]["user"]["proSource"] == "paid"


# Các call site khác của to_summary
def test_login_refresh_and_legacy_me_report_pro(client, db, make_user):
    user, _ = make_user()
    user.paid_pro_until = now_utc() + timedelta(days=3)
    db.commit()
    # make_user đăng ký với mật khẩu Signbridge123
    login = client.post("/api/v1/auth/login",
                        json={"email": user.email, "password": "Signbridge123"}).json()["data"]
    assert login["user"]["isPro"] is True and login["user"]["proSource"] == "paid"

    refreshed = client.post("/api/v1/auth/refresh",
                            json={"refreshToken": login["refreshToken"]}).json()["data"]
    assert refreshed["user"]["isPro"] is True

    h = {"Authorization": f"Bearer {refreshed['accessToken']}"}
    legacy = client.get("/api/v1/auth/me", headers=h)
    assert legacy.status_code == 200
    assert legacy.json()["data"]["user"]["isPro"] is True


def test_rewards_balance_still_works(client, db, make_user):
    user, h = make_user()
    db.add(PointLedger(user_id=user.id, delta=10, reason="manual_bonus"))
    db.commit()
    assert client.get("/api/v1/rewards/balance", headers=h).json()["data"]["points"] == 10