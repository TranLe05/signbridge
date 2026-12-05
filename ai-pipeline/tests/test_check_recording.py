"""Kiểm tra logic recording/check_recording.py trên dữ liệu giả. Chạy: pytest tests/test_check_recording.py"""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("check_recording", Path(__file__).resolve().parents[1] / "recording" / "check_recording.py")
cr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cr)

VOCAB = ["Cảm ơn", "Ăn"]


def row(signer, sign, i, kind="", neg="", setting="A", rev="yes"):
    return dict(filename=f"{signer}_{sign}_{i}.mp4", sign_name=sign, signer=signer, camera="c", background="b", kind=kind, neg_type=neg, setting=setting, reviewer_ok=rev)


def full(signers=("S01", "S02", "S03", "S04", "S05", "S06")):
    rows = []
    for s in signers:
        for v in VOCAB:
            rows += [row(s, v, i, setting="AB"[i % 2]) for i in range(10)]
        rows += [row(s, "", i, kind="negative", neg=["idle", "gesture", "transition", "oov"][i % 4], setting="AB"[i % 2]) for i in range(24)]
    return rows


def test_complete_set_is_ready():
    rep = cr.summarize(full(), VOCAB)
    assert rep["ready"] and not rep["errors"] and not rep["missing"]
    assert sorted(set(rep["splits"].values())) == ["test", "train", "val"]
    assert sum(v == "test" for v in rep["splits"].values()) == 2


def test_missing_sign_and_low_count_block_readiness():
    rows = [r for r in full() if not (r["signer"] == "S03" and r["sign_name"] == "Ăn")]
    rep = cr.summarize(rows, VOCAB)
    assert ("S03", "Ăn") in rep["missing"] and not rep["ready"]
    rows = [r for r in full() if not (r["signer"] == "S02" and r["sign_name"] == "Cảm ơn" and r["filename"].endswith(("_8.mp4", "_9.mp4", "_7.mp4")))]
    rep = cr.summarize(rows, VOCAB)
    assert rep["low"] == [("S02", "Cảm ơn", 7)] and not rep["ready"]


def test_label_errors_and_review():
    rows = full() + [row("S01", "Tên", 0), row("S01", "", 1, kind="negative", neg="oops")]
    rep = cr.summarize(rows, VOCAB)
    assert len(rep["errors"]) == 2 and not rep["ready"]
    rows = full()
    rows[0]["reviewer_ok"] = "no"
    assert cr.summarize(rows, VOCAB)["gates"]["đã duyệt nhãn ≥95% và không có 'no'"] is False


def test_split_is_deterministic_and_signer_disjoint():
    s = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"]
    a, b = cr.assign_splits(s), cr.assign_splits(list(reversed(s)))
    assert a == b and sum(v == "test" for v in a.values()) == 2 and sum(v == "val" for v in a.values()) == 1
    assert cr.assign_splits(["only"]) == {"only": "test"}  # quá ít người ký: test trước (cổng sẽ báo chưa đạt)
