import uuid
from datetime import datetime, timedelta, timezone
from app.models.catalog import MotionAsset, Sign, SignCategory
from app.core.config import settings

DECK = "/api/v1/learning/deck"
ANSWERS = "/api/v1/learning/answers"
REVIEWS = "/api/v1/learning/reviews"
PROGRESS = "/api/v1/learning/progress"





def make_pro(db, user):
    user.paid_pro_until = datetime.now(timezone.utc) + timedelta(days=30)
    db.commit()


def make_catalog(db, n=4, with_motion=True) -> list[Sign]:
    slug_name = f"c-{uuid.uuid4().hex[:6]}" # <-- Define it here
    cat = SignCategory(slug=slug_name, name="c")
    db.add(cat)
    db.commit()
    settings.FREE_LEARNING_CATEGORIES += f",{slug_name}"
    signs = []
    for i in range(n):
        s = Sign(key=f"k-{uuid.uuid4().hex[:6]}", word=f"word{i}", gloss=f"G{i}", category_id=cat.id)
        db.add(s)
        db.commit()
        if with_motion:
            db.add(MotionAsset(sign_id=s.id, region="", skeleton_version="v1", motion_version="v1",
                               asset_uri="mock://x.glb", clip_name="c", duration_ms=1000, sample_rate=30))
            db.commit()
        signs.append(s)
    return signs


def _answer(client, h, sign_id, selected_id):
    return client.post(ANSWERS, json={"signId": str(sign_id), "selectedSignId": str(selected_id)}, headers=h)


# auth 
def test_learning_endpoints_require_token(client):
    assert client.get(DECK).status_code == 401
    assert client.post(ANSWERS, json={}).status_code == 401
    assert client.post(REVIEWS, json={}).status_code == 401
    assert client.get(PROGRESS).status_code == 401


def test_config_reports_learning_feature_enabled(client):
    features = client.get("/api/v1/config").json()["data"]["features"]
    assert features["learning"] is True, features

# deck 
def test_deck_is_empty_when_catalog_is_empty(client, make_user):
    _, h = make_user()
    assert client.get(DECK, headers=h).json()["data"] == []


def test_deck_questions_have_two_distinct_options_including_the_answer(client, db, make_user):
    make_catalog(db, 4)
    _, h = make_user()
    deck = client.get(f"{DECK}?limit=4", headers=h).json()["data"]
    assert len(deck) == 4
    for q in deck:
        ids = [o["signId"] for o in q["options"]]
        assert len(ids) == 2 and len(set(ids)) == 2
        assert q["signId"] in ids
        assert q["motion"] is not None
        assert "correct" not in str(q).lower()  # không có cờ đáp án nào trong payload


def test_deck_respects_limit(client, db, make_user):
    make_catalog(db, 5)
    _, h = make_user()
    assert len(client.get(f"{DECK}?limit=2", headers=h).json()["data"]) == 2


def test_deck_only_asks_signs_that_have_motion(client, db, make_user):
    with_motion = make_catalog(db, 3)
    without = make_catalog(db, 1, with_motion=False)
    _, h = make_user()
    asked = {q["signId"] for q in client.get(f"{DECK}?limit=50", headers=h).json()["data"]}
    assert asked == {str(s.id) for s in with_motion}
    assert str(without[0].id) not in asked


def test_deck_puts_unremembered_signs_first(client, db, make_user):
    signs = make_catalog(db, 4)
    _, h = make_user()
    for s in signs[:3]:
        assert client.post(REVIEWS, json={"signId": str(s.id), "remembered": True}, headers=h).status_code == 200
    deck = client.get(f"{DECK}?limit=1", headers=h).json()["data"]
    assert deck[0]["signId"] == str(signs[3].id)


# answers 
def test_correct_answer_is_graded_by_server_and_counted(client, db, make_user):
    a, b, *_ = make_catalog(db, 3)
    _, h = make_user()
    r = _answer(client, h, a.id, a.id)
    assert r.status_code == 200
    d = r.json()["data"]
    assert d["correct"] is True and d["correctCount"] == 1 and d["incorrectCount"] == 0


def test_wrong_answer_reveals_correct_sign_and_counts(client, db, make_user):
    a, b, *_ = make_catalog(db, 3)
    _, h = make_user()
    d = _answer(client, h, a.id, b.id).json()["data"]
    assert d["correct"] is False and d["correctSignId"] == str(a.id)
    assert d["incorrectCount"] == 1 and d["correctCount"] == 0


def test_answers_accumulate_on_same_row(client, db, make_user):
    a, b, *_ = make_catalog(db, 3)
    _, h = make_user()
    _answer(client, h, a.id, a.id)
    _answer(client, h, a.id, a.id)
    d = _answer(client, h, a.id, b.id).json()["data"]
    assert d["correctCount"] == 2 and d["incorrectCount"] == 1


def test_answer_with_unknown_sign_is_404(client, db, make_user):
    a, *_ = make_catalog(db, 2)
    _, h = make_user()
    assert _answer(client, h, a.id, uuid.uuid4()).status_code == 404
    assert _answer(client, h, uuid.uuid4(), a.id).status_code == 404


def test_answer_with_bad_body_is_422(client, make_user):
    _, h = make_user()
    assert client.post(ANSWERS, json={"signId": "x"}, headers=h).status_code == 422


# ---------- reviews ----------
def test_review_sets_remembered_flag_and_can_be_changed(client, db, make_user):
    a, *_ = make_catalog(db, 2)
    _, h = make_user()
    r = client.post(REVIEWS, json={"signId": str(a.id), "remembered": True}, headers=h)
    assert r.status_code == 200 and r.json()["data"]["remembered"] is True
    r = client.post(REVIEWS, json={"signId": str(a.id), "remembered": False}, headers=h)
    assert r.json()["data"]["remembered"] is False


def test_review_with_unknown_sign_is_404(client, make_user):
    _, h = make_user()
    assert client.post(REVIEWS, json={"signId": str(uuid.uuid4()), "remembered": True}, headers=h).status_code == 404


# progress
def test_progress_summary_and_items(client, db, make_user):
    a, b, *_ = make_catalog(db, 3)
    _, h = make_user()
    _answer(client, h, a.id, a.id)
    _answer(client, h, a.id, b.id)
    client.post(REVIEWS, json={"signId": str(a.id), "remembered": True}, headers=h)

    d = client.get(PROGRESS, headers=h).json()["data"]
    assert d["summary"] == {
        "totalSigns": 3, "studiedSigns": 1, "rememberedSigns": 1,
        "correctAnswers": 1, "incorrectAnswers": 1,
    }
    assert len(d["items"]) == 1
    item = d["items"][0]
    assert item["signId"] == str(a.id) and item["word"] == "word0"
    assert item["correctCount"] == 1 and item["incorrectCount"] == 1 and item["remembered"] is True


def test_progress_is_isolated_per_user(client, db, make_user):
    a, *_ = make_catalog(db, 2)
    _, h1 = make_user()
    _, h2 = make_user()
    _answer(client, h1, a.id, a.id)

    d = client.get(PROGRESS, headers=h2).json()["data"]
    assert d["items"] == [] and d["summary"]["studiedSigns"] == 0