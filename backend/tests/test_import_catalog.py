import json

from app.scripts.import_catalog import run_import

ROWS = [{
    "key": "hello", "word": "xin chao", "gloss": "HELLO", "category_slug": "chao-hoi",
    "motions": [{"skeleton_version": "v1", "motion_version": "v1", "asset_uri": "m/hello.glb",
                 "clip_name": "hello", "duration_ms": 1000, "sample_rate": 30}],
}]


def _write(tmp_path, rows):
    f = tmp_path / "c.json"
    f.write_text(json.dumps(rows), encoding="utf-8")
    return str(f)


def test_import_is_idempotent(tmp_path, db):
    f = _write(tmp_path, ROWS)
    code, s1 = run_import(f, create_categories=True)
    assert code == 0 and s1["inserted"] == 1 and s1["motions_inserted"] == 1

    code, s2 = run_import(f, create_categories=True)
    assert code == 0 and s2["inserted"] == 0 and s2["updated"] == 0
    assert s2["unchanged"] == 1 and s2["motions_unchanged"] == 1


def test_missing_category_is_reported_not_created(tmp_path, db):
    code, stats = run_import(_write(tmp_path, ROWS))  # không có --create-categories
    assert code == 1 and stats["errors"] == 1 and stats["inserted"] == 0


def test_dry_run_changes_nothing(tmp_path, db):
    code, stats = run_import(_write(tmp_path, ROWS), dry_run=True, create_categories=True)
    assert code == 0 and stats["inserted"] == 1
    from sqlalchemy import func, select
    from app.models.catalog import Sign
    assert db.scalar(select(func.count(Sign.id))) == 0