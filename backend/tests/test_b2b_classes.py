from datetime import timedelta
import uuid
import pytest

from app.core.security import now_utc
from app.models.classroom import Assignment, AssignmentItem
from app.services import email_service
from tests.b2b_helpers import BASE, expire_plan, make_category, make_org, onboard


from app.core.config import settings


@pytest.fixture(autouse=True)
def no_rate_limit(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)



@pytest.fixture
def invites(monkeypatch):
    sent = []
    monkeypatch.setattr(email_service, "send_org_invitation_email", lambda to, org, role, token: sent.append((to, org, role, token)))
    return sent


@pytest.fixture
def world(client, db, make_user, invites):
    """Công ty A có giáo viên, 2 học viên, một lớp; công ty B có admin và giáo viên."""
    a = make_org(db, make_user, name="A")
    b = make_org(db, make_user, name="B")
    teacher = onboard(client, db, make_user, a, invites, "teacher")
    l1 = onboard(client, db, make_user, a, invites, "learner")
    l2 = onboard(client, db, make_user, a, invites, "learner")
    b_teacher = onboard(client, db, make_user, b, invites, "teacher")
    cls = client.post(f"{BASE}/organizations/{a.id}/classes", json={"name": "Lớp A1"}, headers=teacher.headers)
    assert cls.status_code == 201, cls.text
    return type("W", (), dict(a=a, b=b, teacher=teacher, l1=l1, l2=l2, b_teacher=b_teacher, class_id=cls.json()["data"]["classId"]))


def _enroll(client, w, learner, headers=None):
    return client.post(f"{BASE}/organizations/{w.a.id}/classes/{w.class_id}/enrollments",
                       json={"memberId": learner.member_id}, headers=headers or w.teacher.headers)


def _assign(client, w, cat, **extra):
    body = {"categoryId": str(cat.id), "title": "Bài 1", **extra}
    return client.post(f"{BASE}/organizations/{w.a.id}/classes/{w.class_id}/assignments", json=body, headers=w.teacher.headers)


def _answers(db, aid, attempt_no, wrong=0):
    items = (
        db.query(AssignmentItem)
        .filter(AssignmentItem.assignment_id == uuid.UUID(str(aid)))
        .order_by(AssignmentItem.position)
        .all()
    )
    return {"attemptNo": attempt_no, "answers": [{"itemId": str(i.id), "selectedSignId": str(i.sign_id)} for i in items]}

def test_create_class_rules(client, db, make_user, world):
    w = world
    assert client.get(f"{BASE}/organizations/{w.a.id}/classes", headers=w.teacher.headers).json()["data"][0]["teacher"]["email"] == w.teacher.user.email
    # Admin tạo lớp chưa có giáo viên; sau đó gán giáo viên của A
    c = client.post(f"{BASE}/organizations/{w.a.id}/classes", json={"name": "Lớp trống"}, headers=w.a.headers)
    assert c.status_code == 201 and c.json()["data"]["teacherMemberId"] is None
    cid = c.json()["data"]["classId"]
    ok = client.patch(f"{BASE}/organizations/{w.a.id}/classes/{cid}", json={"teacherMemberId": w.teacher.member_id}, headers=w.a.headers)
    assert ok.status_code == 200
    # Gán giáo viên của B: 404
    bad = client.patch(f"{BASE}/organizations/{w.a.id}/classes/{cid}", json={"teacherMemberId": w.b_teacher.member_id}, headers=w.a.headers)
    assert bad.status_code == 404
    # Admin B đọc lớp của A: 404
    assert client.get(f"{BASE}/organizations/{w.a.id}/classes/{cid}/enrollments", headers=w.b.headers).status_code == 404


def test_enrollment_rules_and_tenant_isolation(client, db, make_user, world):
    w = world
    assert _enroll(client, w, w.l1).status_code == 201
    dup = _enroll(client, w, w.l1)
    assert dup.status_code == 409 and dup.json()["error"]["code"] == "ALREADY_ENROLLED"
    # Giáo viên công ty B ghi danh học viên của A vào lớp của A: 404
    assert _enroll(client, w, w.l2, headers=w.b_teacher.headers).status_code == 404
    # Học viên công ty khác không có trong danh sách của A: 404
    stranger = client.post(f"{BASE}/organizations/{w.a.id}/classes/{w.class_id}/enrollments",
                           json={"memberId": w.b_teacher.member_id}, headers=w.teacher.headers)
    assert stranger.status_code == 404
    # Giáo viên khác của A không phụ trách lớp này: 403
    assert client.delete(f"{BASE}/organizations/{w.a.id}/classes/{w.class_id}/enrollments/{w.l1.member_id}", headers=w.l1.headers).status_code == 403
    # Gỡ rồi ghi danh lại được
    assert client.delete(f"{BASE}/organizations/{w.a.id}/classes/{w.class_id}/enrollments/{w.l1.member_id}", headers=w.teacher.headers).status_code == 200
    assert _enroll(client, w, w.l1).status_code == 201
    listed = client.get(f"{BASE}/organizations/{w.a.id}/classes/{w.class_id}/enrollments", headers=w.teacher.headers).json()["data"]
    assert [m["email"] for m in listed] == [w.l1.user.email]


def test_teacher_with_class_cannot_be_deactivated(client, db, make_user, world):
    w = world
    r = client.delete(f"{BASE}/organizations/{w.a.id}/members/{w.teacher.member_id}", headers=w.a.headers)
    assert r.status_code == 409 and r.json()["error"]["code"] == "TEACHER_HAS_CLASSES"
    assert w.class_id in r.json()["error"]["details"]["classIds"]


def test_learner_sees_class_before_any_assignment(client, db, make_user, world):
    w = world
    _enroll(client, w, w.l1)
    classes = client.get(f"{BASE}/me/classes", headers=w.l1.headers).json()["data"]
    assert [(c["name"], c["assignmentCount"]) for c in classes] == [("Lớp A1", 0)]
    assert client.get(f"{BASE}/me/assignments?classId={w.class_id}", headers=w.l1.headers).json()["data"] == []
    # học viên chưa được xếp lớp thì không thấy lớp, và không đọc được lớp khác
    assert client.get(f"{BASE}/me/classes", headers=w.l2.headers).json()["data"] == []
    assert client.get(f"{BASE}/me/assignments?classId={w.class_id}", headers=w.l2.headers).status_code == 404


def test_assignment_creation_rules(client, db, make_user, world):
    w = world
    few = make_category(db, n=2)
    r = _assign(client, w, few)
    assert r.status_code == 422 and r.json()["error"]["code"] == "CATEGORY_NOT_ASSIGNABLE"
    cat = make_category(db, n=5)
    assert _assign(client, w, cat, maxAttempts=4).status_code == 422
    # admin không giao bài; công ty B không giao bài vào lớp của A
    assert client.post(f"{BASE}/organizations/{w.a.id}/classes/{w.class_id}/assignments",
                       json={"categoryId": str(cat.id), "title": "x"}, headers=w.a.headers).status_code == 403
    assert client.post(f"{BASE}/organizations/{w.a.id}/classes/{w.class_id}/assignments",
                       json={"categoryId": str(cat.id), "title": "x"}, headers=w.b_teacher.headers).status_code == 404
    ok = _assign(client, w, cat, maxAttempts=2)
    assert ok.status_code == 201 and ok.json()["data"] == {"assignmentId": ok.json()["data"]["assignmentId"], "totalItems": 5, "maxAttempts": 2}


def test_attempts_flow_and_no_answer_leak(client, db, make_user, world):
    w = world
    _enroll(client, w, w.l1)
    aid = _assign(client, w, make_category(db), maxAttempts=2).json()["data"]["assignmentId"]

    opened = client.get(f"{BASE}/me/assignments/{aid}", headers=w.l1.headers).json()["data"]
    assert opened["attemptsUsed"] == 0 and opened["canRetry"] is True
    assert len(opened["questions"]) == 5 and len(opened["questions"][0]["options"]) == 4
    assert "correct" not in str(opened).lower() and "answer" not in str(opened).lower()
    # học viên chưa ghi danh không mở được bài: 404
    assert client.get(f"{BASE}/me/assignments/{aid}", headers=w.l2.headers).status_code == 404

    url = f"{BASE}/me/assignments/{aid}/submission"
    first = client.post(url, json=_answers(db, aid, 1), headers=w.l1.headers)
    assert first.status_code == 201, first.text
    assert first.json()["data"]["score"] == 5 and first.json()["data"]["attemptsLeft"] == 1

    again = client.post(url, json=_answers(db, aid, 1), headers=w.l1.headers)  # bấm nộp hai lần
    assert again.status_code == 409 and again.json()["error"]["code"] == "CONFLICT"

    # làm lại với đáp án sai: điểm chính thức vẫn là điểm cao nhất
    wrong = _answers(db, aid, 2)
    for ans, q in zip(wrong["answers"], opened["questions"]):
        ans["selectedSignId"] = next(o["signId"] for o in q["options"] if o["signId"] != ans["selectedSignId"])
    second = client.post(url, json=wrong, headers=w.l1.headers)
    assert second.status_code == 201 and second.json()["data"]["score"] == 0 and second.json()["data"]["bestScore"] == 5

    third = client.post(url, json=_answers(db, aid, 3), headers=w.l1.headers)
    assert third.status_code == 409 and third.json()["error"]["code"] == "ATTEMPT_LIMIT_REACHED"
    assert third.json()["error"]["details"] == {"maxAttempts": 2, "used": 2}

    res = client.get(f"{BASE}/me/results", headers=w.l1.headers).json()["data"]
    assert (res[0]["bestScore"], res[0]["total"], res[0]["attemptsUsed"]) == (5, 5, 2)

    teacher_view = client.get(f"{BASE}/organizations/{w.a.id}/classes/{w.class_id}/results", headers=w.teacher.headers).json()["data"]
    row = teacher_view["assignments"][0]["learners"][0]
    assert (row["bestScore"], row["attemptsUsed"], row["status"]) == (5, 2, "completed")


def test_submission_validation_and_due_date(client, db, make_user, world):
    w = world
    _enroll(client, w, w.l1)
    aid = _assign(client, w, make_category(db)).json()["data"]["assignmentId"]
    url = f"{BASE}/me/assignments/{aid}/submission"
    body = _answers(db, aid, 1)
    assert client.post(url, json={**body, "answers": body["answers"][:-1]}, headers=w.l1.headers).status_code == 422  # thiếu câu
    assert client.post(url, json={**body, "answers": body["answers"] + body["answers"][:1]}, headers=w.l1.headers).status_code == 422  # trùng câu

    a = db.get(Assignment, __import__("uuid").UUID(aid))
    a.due_at = now_utc() - timedelta(hours=1)
    db.commit()
    late = client.post(url, json=body, headers=w.l1.headers)
    assert late.status_code == 409 and late.json()["error"]["code"] == "ASSIGNMENT_CLOSED"
    assert client.get(f"{BASE}/me/assignments?classId={w.class_id}", headers=w.l1.headers).json()["data"][0]["status"] == "closed"


def test_expired_plan_keeps_results_but_blocks_new_work(client, db, make_user, world):
    w = world
    _enroll(client, w, w.l1)
    _enroll(client, w, w.l2)
    aid = _assign(client, w, make_category(db)).json()["data"]["assignmentId"]
    assert client.post(f"{BASE}/me/assignments/{aid}/submission", json=_answers(db, aid, 1), headers=w.l1.headers).status_code == 201

    expire_plan(db, w.a.id)
    assert client.get(f"{BASE}/me/results", headers=w.l1.headers).status_code == 200           # còn xem kết quả
    assert client.get(f"{BASE}/me/assignments/{aid}", headers=w.l1.headers).json()["data"]["canRetry"] is False
    blocked = client.post(f"{BASE}/me/assignments/{aid}/submission", json=_answers(db, aid, 2), headers=w.l1.headers)
    assert blocked.status_code == 403 and blocked.json()["error"]["code"] == "SUBSCRIPTION_INACTIVE"
    never = client.get(f"{BASE}/me/assignments/{aid}", headers=w.l2.headers)                    # chưa nộp lần nào
    assert never.status_code == 403 and never.json()["error"]["code"] == "SUBSCRIPTION_INACTIVE"


def test_progress_7_vs_30_days(client, db, make_user, world):
    w = world
    _enroll(client, w, w.l1)
    _enroll(client, w, w.l2)
    cat = make_category(db)
    new_id = _assign(client, w, cat, ).json()["data"]["assignmentId"]
    old_id = _assign(client, w, cat).json()["data"]["assignmentId"]
    import uuid as _u
    db.get(Assignment, _u.UUID(new_id)).created_at = now_utc() - timedelta(days=3)
    db.get(Assignment, _u.UUID(old_id)).created_at = now_utc() - timedelta(days=20)
    db.commit()

    for learner, ids in ((w.l1, (new_id, old_id)), (w.l2, (old_id,))):
        for aid in ids:
            assert client.post(f"{BASE}/me/assignments/{aid}/submission", json=_answers(db, aid, 1), headers=learner.headers).status_code == 201
    # làm lại không được tính thêm
    assert client.post(f"{BASE}/me/assignments/{old_id}/submission", json=_answers(db, old_id, 2), headers=w.l2.headers).status_code == 201

    p7 = client.get(f"{BASE}/organizations/{w.a.id}/progress?days=7", headers=w.a.headers).json()["data"]
    assert (p7["assignedCount"], p7["completedCount"], p7["completionRate"]) == (2, 1, 0.5)
    p30 = client.get(f"{BASE}/organizations/{w.a.id}/progress?days=30", headers=w.a.headers).json()["data"]
    assert (p30["assignedCount"], p30["completedCount"], p30["completionRate"]) == (4, 3, 0.75)
    row = p30["classes"][0]
    assert row["name"] == "Lớp A1" and row["teacher"]["email"] == w.teacher.user.email and row["learnerCount"] == 2

    assert client.get(f"{BASE}/organizations/{w.a.id}/progress?days=15", headers=w.a.headers).status_code == 422
    assert client.get(f"{BASE}/organizations/{w.a.id}/progress", headers=w.b.headers).status_code == 404
    assert client.get(f"{BASE}/organizations/{w.a.id}/progress", headers=w.teacher.headers).status_code == 403
    # danh sách lớp: tính từ trước đến nay
    listed = client.get(f"{BASE}/organizations/{w.a.id}/classes", headers=w.a.headers).json()["data"][0]
    assert (listed["assignedCount"], listed["completedCount"]) == (4, 3)
