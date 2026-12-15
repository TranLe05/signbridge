import threading

import pytest

from app.services import email_service
from tests.b2b_helpers import BASE, expire_plan, make_org, onboard


from app.core.config import settings


@pytest.fixture(autouse=True)
def no_rate_limit(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)


@pytest.fixture
def invites(monkeypatch):
    sent = []
    monkeypatch.setattr(email_service, "send_org_invitation_email", lambda to, org, role, token: sent.append((to, org, role, token)))
    return sent


def test_add_learner_counts_seat_and_rejects_duplicates_and_full(client, db, make_user, invites):
    org = make_org(db, make_user, seats=2)
    url = f"{BASE}/organizations/{org.id}/learners"

    r = client.post(url, json={"email": "  Mai@A.Example "}, headers=org.headers)
    assert r.status_code == 201, r.text
    assert r.json()["data"]["status"] == "active"
    assert r.json()["data"]["seatsUsed"] == 1 and r.json()["data"]["seatLimit"] == 2
    assert invites[-1][0] == "mai@a.example"  # email đã chuẩn hóa

    dup = client.post(url, json={"email": "mai@a.example"}, headers=org.headers)
    assert dup.status_code == 409 and dup.json()["error"]["code"] == "ALREADY_MEMBER"

    assert client.post(url, json={"email": "nam@a.example"}, headers=org.headers).status_code == 201
    full = client.post(url, json={"email": "lan@a.example"}, headers=org.headers)
    assert full.status_code == 409
    assert full.json()["error"]["code"] == "SEAT_LIMIT_REACHED"
    assert full.json()["error"]["details"] == {"seatLimit": 2, "used": 2}

    seats = client.get(f"{BASE}/organizations/{org.id}/seats", headers=org.headers).json()["data"]
    assert seats == {"seatLimit": 2, "seatsUsed": 2, "seatsAvailable": 0}


def test_expired_plan_blocks_adding_learner(client, db, make_user, invites):
    org = make_org(db, make_user)
    expire_plan(db, org.id)
    r = client.post(f"{BASE}/organizations/{org.id}/learners", json={"email": "a@a.example"}, headers=org.headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "SUBSCRIPTION_INACTIVE"


def test_teacher_invitation_needs_matching_account_email(client, db, make_user, invites):
    org = make_org(db, make_user)
    teacher, t_headers = make_user()
    other, o_headers = make_user()

    r = client.post(f"{BASE}/organizations/{org.id}/teachers/invitations", json={"email": teacher.email}, headers=org.headers)
    assert r.status_code == 201 and r.json()["data"]["status"] == "invited"
    token = invites[-1][3]

    # mời lại cùng email: cùng một member, token mới
    again = client.post(f"{BASE}/organizations/{org.id}/teachers/invitations", json={"email": teacher.email}, headers=org.headers)
    assert again.json()["data"]["memberId"] == r.json()["data"]["memberId"]
    new_token = invites[-1][3]
    assert new_token != token
    bad = client.post(f"{BASE}/organizations/invitations/accept", json={"token": token}, headers=t_headers)
    assert bad.status_code == 400 and bad.json()["error"]["code"] == "INVALID_TOKEN"

    wrong = client.post(f"{BASE}/organizations/invitations/accept", json={"token": new_token}, headers=o_headers)
    assert wrong.status_code == 403 and wrong.json()["error"]["code"] == "INVITE_EMAIL_MISMATCH"

    ok = client.post(f"{BASE}/organizations/invitations/accept", json={"token": new_token}, headers=t_headers)
    assert ok.status_code == 200 and ok.json()["data"]["role"] == "teacher"
    reuse = client.post(f"{BASE}/organizations/invitations/accept", json={"token": new_token}, headers=t_headers)
    assert reuse.status_code == 400

    members = client.get(f"{BASE}/organizations/{org.id}/members?role=teacher", headers=org.headers).json()["data"]
    assert [m["status"] for m in members] == ["active"]


def test_tenant_isolation_and_roles(client, db, make_user, invites):
    a = make_org(db, make_user, name="A")
    b = make_org(db, make_user, name="B")
    teacher = onboard(client, db, make_user, a, invites, "teacher")
    learner = onboard(client, db, make_user, a, invites, "learner")

    # Admin B đụng vào công ty A: 404 (không lộ công ty tồn tại)
    assert client.get(f"{BASE}/organizations/{a.id}/members", headers=b.headers).status_code == 404
    assert client.post(f"{BASE}/organizations/{a.id}/learners", json={"email": "x@x.example"}, headers=b.headers).status_code == 404
    assert client.delete(f"{BASE}/organizations/{a.id}/members/{learner.member_id}", headers=b.headers).status_code == 404
    # Admin B xóa member của A bằng URL của B: 404
    assert client.delete(f"{BASE}/organizations/{b.id}/members/{learner.member_id}", headers=b.headers).status_code == 404

    # Cùng công ty nhưng sai vai trò: 403
    assert client.post(f"{BASE}/organizations/{a.id}/learners", json={"email": "x@x.example"}, headers=teacher.headers).status_code == 403
    assert client.get(f"{BASE}/organizations/{a.id}/members", headers=learner.headers).status_code == 403
    # Giáo viên chỉ thấy học viên
    roles = {m["role"] for m in client.get(f"{BASE}/organizations/{a.id}/members", headers=teacher.headers).json()["data"]}
    assert roles == {"learner"}


def test_member_active_elsewhere_cannot_be_added(client, db, make_user, invites):
    a = make_org(db, make_user, name="A")
    b = make_org(db, make_user, name="B")
    mai = onboard(client, db, make_user, a, invites, "learner")
    r = client.post(f"{BASE}/organizations/{b.id}/learners", json={"email": mai.user.email}, headers=b.headers)
    assert r.status_code == 409 and r.json()["error"]["code"] == "BELONGS_TO_OTHER_ORG"


def test_deactivate_frees_seat_and_reactivate_checks_seats(client, db, make_user, invites):
    org = make_org(db, make_user, seats=1)
    add = client.post(f"{BASE}/organizations/{org.id}/learners", json={"email": "mai@a.example"}, headers=org.headers)
    mid = add.json()["data"]["memberId"]

    off = client.delete(f"{BASE}/organizations/{org.id}/members/{mid}", headers=org.headers)
    assert off.status_code == 200 and off.json()["data"]["status"] == "inactive" and off.json()["data"]["seatsUsed"] == 0

    # đã ngừng: thêm lại bằng email phải báo MEMBER_INACTIVE
    again = client.post(f"{BASE}/organizations/{org.id}/learners", json={"email": "mai@a.example"}, headers=org.headers)
    assert again.status_code == 409 and again.json()["error"]["code"] == "MEMBER_INACTIVE"

    client.post(f"{BASE}/organizations/{org.id}/learners", json={"email": "nam@a.example"}, headers=org.headers)  # chiếm suất duy nhất
    full = client.post(f"{BASE}/organizations/{org.id}/members/{mid}/reactivate", headers=org.headers)
    assert full.status_code == 409 and full.json()["error"]["code"] == "SEAT_LIMIT_REACHED"


def test_admin_cannot_deactivate_self(client, db, make_user, invites):
    org = make_org(db, make_user)
    me = client.get(f"{BASE}/organizations/{org.id}/members?role=owner", headers=org.headers).json()["data"][0]["memberId"]
    assert client.delete(f"{BASE}/organizations/{org.id}/members/{me}", headers=org.headers).status_code == 409


@pytest.mark.skipif("postgres" not in __import__("os").environ.get("TEST_DATABASE_URL", ""), reason="row lock cần PostgreSQL")
def test_two_requests_race_for_last_seat(client, db, make_user, invites):
    from sqlalchemy.orm import sessionmaker

    from app.services import roster

    org = make_org(db, make_user, seats=1)
    Session = sessionmaker(bind=db.get_bind())
    results = []

    def worker(email):
        s = Session()
        try:
            roster.add_learner(s, org.id, email)
            results.append("ok")
        except Exception as exc:  # noqa: BLE001
            results.append(getattr(exc, "code", repr(exc)))
        finally:
            s.close()

    threads = [threading.Thread(target=worker, args=(f"u{i}@a.example",)) for i in range(2)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(results) == ["SEAT_LIMIT_REACHED", "ok"]
