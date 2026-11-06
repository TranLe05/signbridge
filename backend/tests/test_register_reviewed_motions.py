import copy
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.core.config import settings
from app.models.catalog import MotionAsset, Sign, SignCategory
from app.scripts import register_reviewed_motions as importer
from app.services.text_to_sign import resolve_text


@pytest.fixture
def assets():
    return importer.load_assets(Path(__file__).resolve().parents[2] / "android-app/public")


CURRENT_TOI_URL = "https://app.signbridge.id.vn/motion/retargeting/toi_current_v2.json"


def seed(db, assets, with_toi=True):
    category = SignCategory(slug="reviewed-motion-test", name="Motion test")
    db.add(category)
    db.flush()
    settings.FREE_LEARNING_CATEGORIES += ",reviewed-motion-test"
    for asset in assets:
        db.add(Sign(id=UUID(asset["signId"]), key=asset["signKey"], word=asset["label"],
                    gloss=asset["label"], category_id=category.id, region="south"))
    db.flush()
    if with_toi:
        toi = next(a for a in assets if a["word"] == "toi")
        db.add(MotionAsset(sign_id=UUID(toi["signId"]), region="south", skeleton_version="v1",
                           motion_version="newer-v2", asset_uri=CURRENT_TOI_URL, clip_name="toi-new",
                           duration_ms=2999, sample_rate=30, validation_status="accepted",
                           format_meta={"preserve": "newer", "revision": 2}))
    db.commit()


def count(db):
    return db.scalar(select(func.count()).select_from(MotionAsset))


def run_apply(db, assets, backup):
    db.rollback()
    with Session(db.get_bind()) as session:
        return importer.apply_registration(session, assets, backup)


def test_default_plan_does_not_write_and_matches_ten_reviewed_south_signs(db, assets):
    seed(db, assets)
    plan = importer.build_plan(db, assets)
    assert len(plan) == 10
    assert sum(p["action"] == "insert" for p in plan) == 9
    assert sum(p["action"] == "preserve" for p in plan) == 1
    assert count(db) == 1


def test_postgresql_lock_targets_signs_not_nullable_category_join(db, assets, monkeypatch):
    from sqlalchemy.dialects import postgresql
    seed(db, assets)
    scalar = db.scalar
    checked = []
    def capture(statement, *args, **kwargs):
        sql = str(statement.compile(dialect=postgresql.dialect()))
        if "FROM signs LEFT OUTER JOIN" in sql:
            assert "FOR UPDATE OF signs" in sql
            checked.append(sql)
        return scalar(statement, *args, **kwargs)
    monkeypatch.setattr(db, "scalar", capture)
    importer.build_plan(db, assets)
    assert len(checked) == 10


def test_import_is_idempotent_and_does_not_create_signs(db, assets, tmp_path):
    seed(db, assets)
    before_signs = db.scalar(select(func.count()).select_from(Sign))
    db.rollback()
    first, backup = run_apply(db, assets, tmp_path)
    assert backup.is_file() and len(first) == 10
    assert count(db) == 10
    assert db.scalar(select(func.count()).select_from(Sign)) == before_signs
    db.rollback()
    second, backup = run_apply(db, assets, tmp_path)
    assert backup is None and all(p["action"] in ("unchanged", "preserve") for p in second)
    assert count(db) == 10


def test_existing_newer_toi_is_preserved_byte_for_byte_and_other_region_is_preserved(db, assets, tmp_path):
    seed(db, assets, with_toi=False)
    toi = next(a for a in assets if a["word"] == "toi")
    original_id, north_id = uuid4(), uuid4()
    for identity, region, uri in ((original_id, "south", CURRENT_TOI_URL), (north_id, "north", "https://example.test/other.json")):
        db.add(MotionAsset(id=identity, sign_id=UUID(toi["signId"]), region=region, skeleton_version="v1",
                           motion_version="newer-v2", asset_uri=uri, clip_name="toi-new", duration_ms=2999,
                           sample_rate=30, format_meta={"preserve": "yes", "revision": 2}))
    db.commit()
    before = importer.snapshot(db.get(MotionAsset, original_id))
    plan, _ = run_apply(db, assets, tmp_path)
    assert sum(p["action"] == "insert" for p in plan) == 9
    assert sum(p["action"] == "preserve" for p in plan) == 1
    assert count(db) == 11
    db.expire_all()
    assert importer.snapshot(db.get(MotionAsset, original_id)) == before
    assert db.get(MotionAsset, north_id).region == "north"
    assert db.get(MotionAsset, north_id).motion_version == "newer-v2"


@pytest.mark.parametrize("field,value", [("signId", str(uuid4())), ("region", "north"), ("label", "Bàn")])
def test_catalog_mismatch_aborts_the_entire_import(db, assets, tmp_path, field, value):
    seed(db, assets)
    # Mutate the final entry so a partial row-by-row importer would already have written nine.
    changed = copy.deepcopy(assets)
    if field == "region":
        sign = db.get(Sign, UUID(changed[-1]["signId"]))
        sign.region = value
        db.commit()
    else:
        changed[-1][field] = value
    with pytest.raises(ValueError):
        run_apply(db, changed, tmp_path)
    assert count(db) == 1
    assert not list(tmp_path.glob("*.json"))


def test_conflicting_existing_motion_is_not_overwritten(db, assets, tmp_path):
    seed(db, assets)
    db.add(MotionAsset(sign_id=UUID(assets[-1]["signId"]), region="south", skeleton_version="v1",
                       motion_version="other", asset_uri="https://example.test/other.json", clip_name="other",
                       duration_ms=1000, sample_rate=30))
    db.commit()
    with pytest.raises(ValueError, match="Another South-region"):
        run_apply(db, assets, tmp_path)
    assert count(db) == 2


def test_duplicate_existing_source_is_rejected(db, assets, tmp_path):
    seed(db, assets)
    for version in ("a", "b"):
        db.add(MotionAsset(sign_id=UUID(assets[0]["signId"]), region="south", skeleton_version="v1",
                           motion_version=version, asset_uri=assets[0]["url"], clip_name="same",
                           duration_ms=1000, sample_rate=30))
    db.commit()
    with pytest.raises(ValueError, match="Duplicate existing"):
        run_apply(db, assets, tmp_path)
    assert count(db) == 3


def test_same_source_owned_by_another_sign_is_not_silently_reassigned(db, assets, tmp_path):
    seed(db, assets)
    db.add(MotionAsset(sign_id=UUID(assets[1]["signId"]), region="south", skeleton_version="v1",
                       motion_version="legacy", asset_uri=assets[0]["url"], clip_name="legacy",
                       duration_ms=1000, sample_rate=30))
    db.commit()
    with pytest.raises(ValueError, match="another catalog sign"):
        run_apply(db, assets, tmp_path)
    assert count(db) == 2


def test_dictionary_text_to_sign_and_learning_can_see_the_imported_motions(client, db, make_user, assets, tmp_path):
    seed(db, assets)
    run_apply(db, assets, tmp_path)
    _, headers = make_user()
    for asset in assets:
        result = client.get("/api/v1/motions", params={"signId": asset["signId"]}).json()["data"]
        expected_url = CURRENT_TOI_URL if asset.get("policy") else asset["url"]
        assert len(result) == 1 and result[0]["assetUri"] == expected_url
        detail = client.get("/api/v1/signs/" + asset["signId"]).json()["data"]
        assert detail["motions"][0]["validationStatus"] == "accepted"
        assert resolve_text(db, asset["label"], "south")[0].status == "resolved"
    deck = client.get("/api/v1/learning/deck?limit=50", headers=headers).json()["data"]
    assert len(deck) == 10 and all(q["motion"] is not None for q in deck)


def test_no_changes_if_backup_cannot_be_created(db, assets, tmp_path):
    seed(db, assets)
    blocked = tmp_path / "not-a-folder"
    blocked.write_text("fixture")
    with pytest.raises(OSError):
        run_apply(db, assets, blocked)
    assert count(db) == 1


def test_failure_after_flush_rolls_back_all_ten_rows(db, assets, tmp_path, monkeypatch):
    seed(db, assets)
    original = importer.build_plan
    calls = 0
    def fail_postcheck(session, source):
        nonlocal calls
        calls += 1
        if calls == 2:
            raise ValueError("simulated post-import failure")
        return original(session, source)
    monkeypatch.setattr(importer, "build_plan", fail_postcheck)
    with pytest.raises(ValueError, match="simulated"):
        run_apply(db, assets, tmp_path)
    assert count(db) == 1


def test_local_source_checksum_must_match(assets, tmp_path):
    root = tmp_path / "motion/retargeting"
    root.mkdir(parents=True)
    (root / assets[0]["file"]).write_text("corrupted")
    with pytest.raises(ValueError, match="checksum"):
        importer.load_assets(tmp_path)


def test_no_toi_file_is_required_or_read_for_the_import(tmp_path):
    import shutil
    original = Path(__file__).resolve().parents[2] / "android-app/public"
    root = tmp_path / "motion/retargeting"
    root.mkdir(parents=True)
    for file in (original / "motion/retargeting").glob("*.json"):
        if file.name != "toi_pose.json":
            shutil.copy2(file, root / file.name)
    loaded = importer.load_assets(tmp_path)
    assert len(loaded) == 10
    assert next(a for a in loaded if a["word"] == "toi")["policy"] == "preserve_existing_newer_version"
    assert not (root / "toi_pose.json").exists()


def test_missing_existing_toi_stops_without_installing_an_older_version(db, assets, tmp_path):
    seed(db, assets, with_toi=False)
    with pytest.raises(ValueError, match="No existing South-compatible Tôi"):
        run_apply(db, assets, tmp_path)
    assert count(db) == 0


def test_web_source_checksum_must_match(assets, monkeypatch):
    class Response:
        status = 200
        url = assets[0]["url"]
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def read(self, limit):
            return b"<html>SPA fallback is not a pose file</html>"
    monkeypatch.setattr(importer.urllib.request, "urlopen", lambda *args, **kwargs: Response())
    with pytest.raises(ValueError, match="differs"):
        importer.verify_http_assets(assets)



from datetime import datetime, timedelta, timezone

def make_pro(db, user):
    user.paid_pro_until = datetime.now(timezone.utc) + timedelta(days=30)
    db.commit()