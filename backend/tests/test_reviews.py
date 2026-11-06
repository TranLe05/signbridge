import uuid

QUEUE = "/api/v1/reviews/queue"


def test_queue_requires_qa_role(client, make_user):
    _, h = make_user()
    assert client.get(QUEUE, headers=h).status_code == 403


def test_queue_lists_only_others_uploaded_contributions(client, make_user, make_sign, make_contrib):
    qa, qa_h = make_user("qa")
    other, _ = make_user()
    sign = make_sign()
    visible = make_contrib(other, sign, "uploaded")
    make_contrib(other, sign, "draft")       # chưa upload xong
    make_contrib(other, sign, "accepted")    # đã duyệt
    make_contrib(qa, sign, "uploaded")       # video của chính QA
    ids = [q["id"] for q in client.get(QUEUE, headers=qa_h).json()["data"]]
    assert ids == [str(visible.id)]


def test_queue_exposes_pending_status_to_fe(client, make_user, make_sign, make_contrib):
    _, qa_h = make_user("qa")
    other, _ = make_user()
    make_contrib(other, make_sign(), "in_review")
    item = client.get(QUEUE, headers=qa_h).json()["data"][0]
    assert item["status"] == "pending" and item["lifecycleStatus"] == "in_review"


def test_queue_hides_contributions_already_reviewed_by_this_qa(client, make_user, make_sign, make_contrib):
    _, qa_h = make_user("qa")
    other, _ = make_user()
    c = make_contrib(other, make_sign(), "uploaded")
    client.post(f"/api/v1/contributions/{c.id}/reviews", json={"status": "rejected"}, headers=qa_h)
    assert client.get(QUEUE, headers=qa_h).json()["data"] == []


def test_legacy_review_path_still_works(client, make_user, make_sign, make_contrib):
    _, qa_h = make_user("qa")
    other, _ = make_user()
    c = make_contrib(other, make_sign(), "uploaded")
    r = client.post(f"/api/v1/reviews/{c.id}/reviews", json={"status": "rejected"}, headers=qa_h)
    assert r.status_code == 200 and r.json()["data"]["status"] == "rejected"


def test_review_unknown_contribution_is_404(client, make_user):
    _, qa_h = make_user("qa")
    r = client.post(f"/api/v1/contributions/{uuid.uuid4()}/reviews", json={"status": "accepted"}, headers=qa_h)
    assert r.status_code == 404


def test_review_draft_contribution_is_conflict(client, make_user, make_sign, make_contrib):
    _, qa_h = make_user("qa")
    other, _ = make_user()
    c = make_contrib(other, make_sign(), "draft")
    r = client.post(f"/api/v1/contributions/{c.id}/reviews", json={"status": "accepted"}, headers=qa_h)
    assert r.status_code == 409 and r.json()["error"]["code"] == "INVALID_STATE"