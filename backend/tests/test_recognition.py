import uuid

from sqlalchemy import func, select

from app.models.recognition import RecognitionFeedback

URL = "/api/v1/recognition/feedback"


def _body(**kw):
    return {"predictionId": "p-1", "label": "HELLO", "confidence": 0.9, "isCorrect": True,
            "modelVersion": "m1", "preprocessingVersion": "pre1", **kw}


def test_requires_token(client):
    assert client.post(URL, json=_body()).status_code == 401


def test_saves_feedback(client, db, make_user):
    user, h = make_user()
    r = client.post(URL, json=_body(), headers=h)
    assert r.status_code == 201 and r.json()["data"]["created"] is True
    row = db.scalar(select(RecognitionFeedback).where(RecognitionFeedback.user_id == user.id))
    assert row.label == "HELLO" and row.model_version == "m1" and row.is_correct is True


def test_same_prediction_is_idempotent_and_updates(client, db, make_user):
    user, h = make_user()
    client.post(URL, json=_body(), headers=h)
    r = client.post(URL, json=_body(isCorrect=False, correctedLabel="THANKS"), headers=h)
    assert r.status_code == 200 and r.json()["data"]["created"] is False

    db.expire_all()
    assert db.scalar(select(func.count(RecognitionFeedback.id))) == 1
    row = db.scalar(select(RecognitionFeedback))
    assert row.is_correct is False and row.corrected_label == "THANKS"


def test_same_prediction_id_from_two_users_is_kept_separately(client, db, make_user):
    _, h1 = make_user()
    _, h2 = make_user()
    assert client.post(URL, json=_body(), headers=h1).status_code == 201
    assert client.post(URL, json=_body(), headers=h2).status_code == 201


def test_invalid_payloads_are_422(client, make_user):
    _, h = make_user()
    assert client.post(URL, json=_body(confidence=1.5), headers=h).status_code == 422
    assert client.post(URL, json=_body(label="  "), headers=h).status_code == 422
    assert client.post(URL, json=_body(isCorrect=True, correctedLabel="X"), headers=h).status_code == 422


def test_unknown_predicted_sign_is_404(client, make_user):
    _, h = make_user()
    assert client.post(URL, json=_body(predictedSignId=str(uuid.uuid4())), headers=h).status_code == 404



def test_feedback_auto_resolves_predicted_sign_id_from_label(client, db, make_user):
    """Kiểm tra khi FE gửi lên label tiếng Việt, backend tự động map sang predicted_sign_id trong DB."""
    user, h = make_user()
    
    # 1. Tạo sẵn một Sign trong DB với word="xin chào" và region="south"
    from app.models.catalog import Sign, SignCategory
    cat = SignCategory(slug="test-cat", name="Test Category")
    db.add(cat)
    db.commit()
    
    sign = Sign(key="xin_chao_test", word="xin chào", gloss="XIN CHÀO", category_id=cat.id, region="south")
    db.add(sign)
    db.commit()

    # 2. Gửi request feedback nhưng KHÔNG truyền predictedSignId, chỉ truyền label="xin chào"
    body = {
        "predictionId": "pred-auto-1",
        "label": "xin chào",
        "confidence": 0.95,
        "isCorrect": True,
        "modelVersion": "m1",
        "preprocessingVersion": "pre1"
    }
    r = client.post(URL, json=body, headers=h)
    assert r.status_code == 201
    assert r.json()["data"]["created"] is True

    # 3. Kiểm tra trong DB xem predicted_sign_id đã được tự động gán đúng với UUID của sign vừa tạo chưa
    from app.models.recognition import RecognitionFeedback
    row = db.scalar(select(RecognitionFeedback).where(RecognitionFeedback.prediction_id == "pred-auto-1"))
    assert row is not None
    assert row.predicted_sign_id == sign.id