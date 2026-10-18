import uuid

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.models.catalog import Sign, SignCategory
from app.models.contribution import ConsentRecord, Contribution, ContributionMedia
from app.models.flywheel import PointLedger
from app.models.user import User
from app.services import storage_keys
from app.services.eligibility import eligibility


def _setup(db, status="accepted"):
    user = User(email=f"{uuid.uuid4().hex[:6]}@example.com", password_hash="x")
    cat = SignCategory(slug=f"c-{uuid.uuid4().hex[:6]}", name="c")
    db.add_all([user, cat])
    db.commit()
    sign = Sign(key=f"k-{uuid.uuid4().hex[:6]}", word="w", gloss="G", category_id=cat.id)
    db.add(sign)
    db.commit()
    contribution = Contribution(user_id=user.id, sign_id=sign.id, status=status)
    db.add(contribution)
    db.commit()
    return user, contribution


def _consent(db, user, contribution, purpose, granted, version):
    db.add(ConsentRecord(user_id=user.id, contribution_id=contribution.id, purpose=purpose,
                         granted=granted, policy_version="v1", version=version))
    db.commit()


# eligibility
def test_uploaded_is_not_verified(db):
    user, c = _setup(db, status="uploaded")
    e = eligibility(db, c)
    assert e["uploaded"] is True and e["qaAccepted"] is False
    assert e["trainingEligible"] is False


def test_accepted_without_training_consent_is_not_training_eligible(db):
    user, c = _setup(db)
    assert eligibility(db, c)["trainingEligible"] is False


def test_accepted_with_training_consent_is_training_eligible(db):
    user, c = _setup(db)
    _consent(db, user, c, "training", True, 1)
    assert eligibility(db, c)["trainingEligible"] is True


def test_accepted_without_commercial_consent_is_not_commercial_ready(db, monkeypatch):
    monkeypatch.setattr(settings, "COMMERCIAL_ELIGIBILITY_ENABLED", True)
    user, c = _setup(db)
    _consent(db, user, c, "training", True, 1)
    e = eligibility(db, c)
    assert e["trainingEligible"] is True and e["commercialEligible"] is False


def test_commercial_needs_policy_switch_even_with_consent(db, monkeypatch):
    user, c = _setup(db)
    _consent(db, user, c, "training", True, 1)
    _consent(db, user, c, "commercial", True, 1)
    monkeypatch.setattr(settings, "COMMERCIAL_ELIGIBILITY_ENABLED", False)
    assert eligibility(db, c)["commercialEligible"] is False
    monkeypatch.setattr(settings, "COMMERCIAL_ELIGIBILITY_ENABLED", True)
    assert eligibility(db, c)["commercialEligible"] is True


def test_revoking_consent_takes_effect_immediately(db):
    user, c = _setup(db)
    _consent(db, user, c, "training", True, 1)
    assert eligibility(db, c)["trainingEligible"] is True
    _consent(db, user, c, "training", False, 2)  
    assert eligibility(db, c)["trainingEligible"] is False


# rang buoc DB
def test_status_check_constraint_rejects_unknown_value(db):
    user, c = _setup(db)
    c.status = "verified"  # khong nam trong danh sach hop le
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_ledger_blocks_double_award_for_same_contribution(db):
    user, c = _setup(db)
    db.add(PointLedger(user_id=user.id, delta=10, reason="qa_accepted", contribution_id=c.id))
    db.commit()
    db.add(PointLedger(user_id=user.id, delta=10, reason="qa_accepted", contribution_id=c.id))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_object_key_is_unique(db):
    user, c = _setup(db)
    kwargs = dict(contribution_id=c.id, bucket="b", object_key="raw/x/y.mp4",
                  content_type="video/mp4", size_bytes=1)
    db.add(ContributionMedia(**kwargs))
    db.commit()
    db.add(ContributionMedia(**kwargs))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


# truy vet key
def test_raw_key_traces_back_to_contribution():
    cid, mid = uuid.uuid4(), uuid.uuid4()
    key = storage_keys.raw_video_key(cid, mid, "video/mp4")
    assert key == f"raw/{cid}/{mid}.mp4"
    assert storage_keys.contribution_id_from_key(key) == cid


def test_derived_key_traces_back_and_sanitizes_names():
    cid, mid = uuid.uuid4(), uuid.uuid4()
    key = storage_keys.derived_key(cid, mid, "pre v1/../x", "../evil name.npz")
    assert ".." not in key.split("/")
    assert " " not in key
    assert key.count("/") == 4  # derived / cid / mid / version / filename -> khong bi chen them tang thu muc
    assert storage_keys.contribution_id_from_key(key) == cid


def test_non_contribution_keys_have_no_contribution():
    assert storage_keys.contribution_id_from_key("models/v1/model.onnx") is None
    assert storage_keys.contribution_id_from_key("raw/not-a-uuid/x.mp4") is None


def test_clean_never_returns_dot_segments():
    cid, mid = uuid.uuid4(), uuid.uuid4()
    for bad in ("..", ".", "...", ""):
        key = storage_keys.derived_key(cid, mid, bad, bad)
        parts = key.split("/")
        assert ".." not in parts and "." not in parts and "" not in parts