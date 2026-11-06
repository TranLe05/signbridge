import json

from sqlalchemy import select

from app.core.config import settings
from app.models.catalog import MotionAsset
from app.services import storage_keys, storage_service
from app.services.pose_validation import validate_pose
from tests.pose_fixtures import make_pose


# ---------- schema validation ----------
def test_valid_pose_passes():
    assert validate_pose(make_pose()) == ([], [])


def test_wrong_point_count_is_error():
    p = make_pose()
    p["frames"][2]["body_world"].pop()
    errors, _ = validate_pose(p)
    assert any("33" in e for e in errors)


def test_n_frames_mismatch_is_error():
    p = make_pose()
    p["n_frames"] = 99
    assert any("n_frames" in e for e in validate_pose(p)[0])


def test_nan_is_rejected():
    p = make_pose()
    p["frames"][0]["body"][0]["x"] = float("nan")
    assert validate_pose(p)[0]


def test_time_going_backwards_is_error():
    p = make_pose()
    p["frames"][3]["t"] = 0.0
    assert any("decreasing" in e for e in validate_pose(p)[0])


def test_missing_world_is_warning_not_error():
    errors, warnings = validate_pose(make_pose(world=False))
    assert errors == [] and warnings


def test_empty_hand_list_means_not_detected():
    p = make_pose()
    p["frames"][1]["right_hand"] = []
    assert validate_pose(p)[0] == []


def test_fps_and_dimensions_are_checked():
    p = make_pose()
    p["fps"] = 0
    p["video_width"] = -1
    assert len(validate_pose(p)[0]) == 2


# ---------- object keys ----------
def test_pose_and_avatar_keys_are_safe():
    k = storage_keys.pose_key("v1", "v1", "../toi", "north")
    assert ".." not in k.split("/") and k.startswith("motions/v1/") and k.endswith("/v1.json")
    assert storage_keys.pose_key("v1", "v1", "toi", "").split("/")[-2] == "default"
    assert storage_keys.avatar_key("harry", "v1", "harry.glb") == "avatars/harry/v1/harry.glb"


# ---------- asset URLs ----------
def test_asset_url_keeps_mock_and_empty_values():
    assert storage_service.asset_url("mock://x.glb") == "mock://x.glb"
    assert storage_service.asset_url(None) is None


def test_asset_url_uses_public_base(monkeypatch):
    monkeypatch.setattr(settings, "ASSET_PUBLIC_BASE_URL", "https://cdn.example.com/")
    assert storage_service.asset_url("motions/v1/toi/default/v1.json") == \
        "https://cdn.example.com/motions/v1/toi/default/v1.json"


def test_asset_url_never_raises_when_signing_fails(monkeypatch):
    monkeypatch.setattr(settings, "ASSET_PUBLIC_BASE_URL", "")

    def boom(*a, **k):
        raise RuntimeError("no credentials")

    monkeypatch.setattr(storage_service, "presign_get", boom)
    assert storage_service.asset_url("motions/x.json") is None


def test_config_returns_avatar_when_configured(client, monkeypatch):
    assert client.get("/api/v1/config").json()["data"]["avatar"] is None
    monkeypatch.setattr(settings, "AVATAR_GLB_KEY", "avatars/harry/v1/harry.glb")
    monkeypatch.setattr(settings, "AVATAR_VERSION", "v1")
    monkeypatch.setattr(settings, "ASSET_PUBLIC_BASE_URL", "https://cdn.example.com")
    avatar = client.get("/api/v1/config").json()["data"]["avatar"]
    assert avatar == {"version": "v1", "url": "https://cdn.example.com/avatars/harry/v1/harry.glb"}


# ---------- file import ----------
def _setup_dir(tmp_path, sign_key, pose):
    d = tmp_path / "poses"
    d.mkdir()
    (d / f"{sign_key}_pose.json").write_text(json.dumps(pose), encoding="utf-8")
    return str(d)


def test_import_uploads_once_and_is_idempotent(tmp_path, db, make_sign, monkeypatch):
    from ops.import_poses import run
    uploads: list[str] = []
    monkeypatch.setattr(storage_service, "put_object", lambda key, body, **kw: uploads.append(key))
    sign = make_sign()
    d = _setup_dir(tmp_path, sign.key, make_pose())

    code, s1 = run(d, "v1", "v1")
    assert code == 0 and s1["inserted"] == 1 and len(uploads) == 1
    db.expire_all()
    m = db.scalar(select(MotionAsset).where(MotionAsset.sign_id == sign.id))
    assert m.asset_uri == uploads[0] and m.asset_uri.startswith("motions/v1/")
    assert m.validation_status == "pending" and m.face_track is False
    assert m.format_meta["format"] == "pose-json" and len(m.format_meta["sha256"]) == 64
    assert m.duration_ms == 200 and m.sample_rate == 30

    code, s2 = run(d, "v1", "v1")
    assert code == 0 and s2["unchanged"] == 1 and len(uploads) == 1


def test_import_refuses_changed_content_under_same_version(tmp_path, db, make_sign, monkeypatch):
    from ops.import_poses import run
    monkeypatch.setattr(storage_service, "put_object", lambda key, body, **kw: None)
    sign = make_sign()
    assert run(_setup_dir(tmp_path, sign.key, make_pose(n=6)), "v1", "v1")[0] == 0

    other = tmp_path / "second"
    other.mkdir()
    (other / f"{sign.key}_pose.json").write_text(json.dumps(make_pose(n=8)), encoding="utf-8")
    code, stats = run(str(other), "v1", "v1")
    assert code == 1 and stats["errors"] == 1      # must increment motion_version
    assert run(str(other), "v1", "v2")[0] == 0     # incrementing version works


def test_import_rejects_invalid_pose_and_unknown_sign(tmp_path, db, make_sign, monkeypatch):
    from ops.import_poses import run
    monkeypatch.setattr(storage_service, "put_object", lambda key, body, **kw: None)
    bad = make_pose()
    bad["frames"][0]["body"].pop()
    code, stats = run(_setup_dir(tmp_path, make_sign().key, bad), "v1", "v1")
    assert code == 1 and stats["errors"] == 1

    unknown = tmp_path / "u"
    unknown.mkdir()
    (unknown / "missing-sign_pose.json").write_text(json.dumps(make_pose()), encoding="utf-8")
    assert run(str(unknown), "v1", "v1")[0] == 1


def test_dry_run_neither_uploads_nor_writes(tmp_path, db, make_sign, monkeypatch):
    from ops.import_poses import run
    uploads: list[str] = []
    monkeypatch.setattr(storage_service, "put_object", lambda key, body, **kw: uploads.append(key))
    sign = make_sign()
    code, stats = run(_setup_dir(tmp_path, sign.key, make_pose()), "v1", "v1", dry_run=True)
    assert code == 0 and stats["inserted"] == 1 and uploads == []
    db.expire_all()
    assert db.scalar(select(MotionAsset).where(MotionAsset.sign_id == sign.id)) is None