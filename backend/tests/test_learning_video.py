import json
from pathlib import Path

import pytest

from uuid import UUID

from app.models.catalog import MotionAsset, Sign, SignCategory
from app.services import catalog_media
from tests.test_learning import make_catalog
from app.core.config import settings
from datetime import datetime, timedelta, timezone


def make_pro(db, user):
    user.paid_pro_until = datetime.now(timezone.utc) + timedelta(days=30)
    db.commit()

def _video(sign):
    return {"signId": str(sign.id), "signKey": sign.key, "region": "south",
            "videoUrl": catalog_media.VIDEO_BASE + sign.key + ".mp4"}


def test_video_only_dictionary_signs_are_studyable_and_counted(client, db, make_user, monkeypatch):
    signs = make_catalog(db, 4, with_motion=False)
    for sign in signs:
        sign.region = "south"
    db.commit()
    monkeypatch.setattr(catalog_media, "video_registry", lambda: {s.key: _video(s) for s in signs})
    _, headers = make_user()
    deck = client.get("/api/v1/learning/deck?limit=50", headers=headers).json()["data"]
    assert {q["signId"] for q in deck} == {str(s.id) for s in signs}
    assert all(q["motion"] is None and q["video"]["signId"] == q["signId"] for q in deck)
    assert client.get("/api/v1/learning/progress", headers=headers).json()["data"]["summary"]["totalSigns"] == 4
    q = deck[0]
    answer = client.post("/api/v1/learning/answers", headers=headers,
                         json={"signId": q["signId"], "selectedSignId": q["signId"]})
    assert answer.status_code == 200 and answer.json()["data"]["correct"]
    assert client.post("/api/v1/learning/reviews", headers=headers,
                       json={"signId": q["signId"], "remembered": True}).status_code == 200
    progress = client.get("/api/v1/learning/progress", headers=headers).json()["data"]
    assert progress["summary"]["studiedSigns"] == 1 and progress["summary"]["rememberedSigns"] == 1


def test_video_must_match_exact_catalog_identity_and_region(client, db, make_user, monkeypatch):
    signs = make_catalog(db, 4, with_motion=False)
    for s in signs:
        s.region = "south"
    db.commit()
    videos = {s.key: _video(s) for s in signs}
    videos[signs[0].key]["signId"] = str(signs[1].id)
    videos[signs[1].key]["region"] = "north"
    videos.pop(signs[2].key)
    monkeypatch.setattr(catalog_media, "video_registry", lambda: videos)
    _, headers = make_user()
    deck = client.get("/api/v1/learning/deck?limit=50", headers=headers).json()["data"]
    assert [q["signId"] for q in deck] == [str(signs[3].id)]


def test_motion_is_preferred_but_video_is_retained_for_fallback(client, db, make_user, monkeypatch):
    signs = make_catalog(db, 3)
    for s in signs:
        s.region = "south"
    db.commit()
    monkeypatch.setattr(catalog_media, "video_registry", lambda: {s.key: _video(s) for s in signs})
    _, headers = make_user()
    deck = client.get("/api/v1/learning/deck?limit=50", headers=headers).json()["data"]
    assert all(q["motion"] is not None and q["video"] is not None for q in deck)


def test_wrong_region_motion_does_not_hide_valid_dictionary_video(client, db, make_user, monkeypatch):
    signs = make_catalog(db, 3)
    for s in signs:
        s.region = "south"
    for motion in db.query(MotionAsset).all():
        motion.region = "north"
    db.commit()
    monkeypatch.setattr(catalog_media, "video_registry", lambda: {s.key: _video(s) for s in signs})
    _, headers = make_user()
    deck = client.get("/api/v1/learning/deck?limit=50", headers=headers).json()["data"]
    assert len(deck) == 3 and all(q["motion"] is None and q["video"] for q in deck)


def test_single_word_catalog_cannot_offer_a_two_option_question(client, db, make_user):
    make_catalog(db, 1)
    _, headers = make_user()
    assert client.get("/api/v1/learning/deck", headers=headers).json()["data"] == []
    assert client.get("/api/v1/learning/progress", headers=headers).json()["data"]["summary"]["totalSigns"] == 0


def test_dictionary_manifest_and_backend_registry_are_identical():
    published = Path(__file__).resolve().parents[2] / "android-app/public/videos/sol/south/catalog-videos.json"
    if not published.exists():
        pytest.skip("FE checkout not present")
    assert catalog_media.VIDEO_MANIFEST.read_bytes() == published.read_bytes()
    manifest = json.loads(published.read_text())
    assert len(manifest["items"]) == 215


def test_full_dictionary_video_registry_unblocks_215_signs(client, db, make_user):
    category = SignCategory(slug="shared-video-catalog", name="Video catalog")
    db.add(category)
    db.flush()
    settings.FREE_LEARNING_CATEGORIES += ",shared-video-catalog"
    for item in catalog_media.video_registry().values():
        db.add(Sign(id=UUID(item["signId"]), key=item["signKey"], word=item["signKey"],
                    gloss=item["signKey"], region=item["region"], category_id=category.id))
    db.commit()
    _, headers = make_user()
    summary = client.get("/api/v1/learning/progress", headers=headers).json()["data"]["summary"]
    assert summary["totalSigns"] == 215
    deck = client.get("/api/v1/learning/deck?limit=50", headers=headers).json()["data"]
    assert len(deck) == 50
    assert all(q["motion"] is None and q["video"] is not None for q in deck)


def test_registry_rejects_external_or_duplicate_media_mapping(tmp_path, monkeypatch):
    manifest = tmp_path / "videos.json"
    item = {"signId": "id", "signKey": "key", "region": "south", "videoUrl": "https://wrong.example/a.mp4"}
    manifest.write_text(json.dumps({"version": 1, "items": [item]}))
    monkeypatch.setattr(catalog_media, "VIDEO_MANIFEST", manifest)
    catalog_media.video_registry.cache_clear()
    try:
        with pytest.raises(ValueError):
            catalog_media.video_registry()
        item["videoUrl"] = catalog_media.VIDEO_BASE + "key.mp4"
        manifest.write_text(json.dumps({"version": 1, "items": [item, item]}))
        with pytest.raises(ValueError):
            catalog_media.video_registry()
    finally:
        catalog_media.video_registry.cache_clear()
