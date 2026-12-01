"""Kiểm tra logic chỉ số/cổng/hồi quy của signtext.evals trên dữ liệu giả (không cần MediaPipe). Chạy: pytest tests/test_evals.py hoặc python tests/test_evals.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from signtext import evals  # noqa: E402


def clip(truth, state, name=None, conf=0.0, kind="sign", signer="s1", top=None):
    preds = [] if state is None else [dict(state=state, signName=name, confidence=conf, topK=[dict(signName=t) for t in (top or [name] if name else [])])]
    return dict(filename=f"{truth}_{state}_{name}_{signer}_{id(preds)}", truth=truth, kind=kind, signer=signer, camera="c1", background="b1", preds=preds)


def make():
    A = [clip("A", "recognized", "A", .9) for _ in range(4)] + [clip("A", "low_confidence", "A", .3)]
    B = [clip("B", "recognized", "B", .8) for _ in range(3)] + [clip("B", "recognized", "A", .7, top=["A", "B"]), clip("B", "unknown", None, .1)]
    N = [clip(None, "recognized", "A", .6, kind="negative")] + [clip(None, "idle", None, 0, kind="negative") for _ in range(3)]
    return A + B + N


def test_wilson_basic():
    lo, hi = evals.wilson(8, 10)
    assert 0.4 < lo < 0.8 < hi < 0.99
    assert evals.wilson(0, 0) == [None, None]


def test_compute_counts_and_rates():
    m = evals.compute(make())
    assert (m["n_sign"], m["n_negative"]) == (10, 4)
    assert m["top1"] == 0.7  # 4 A + 3 B đúng / 10, bị từ chối tính là chưa đúng
    assert m["coverage"] == 0.8  # 8 clip được phát recognized
    assert m["precision_when_recognized"] == round(7 / 8, 4)
    assert m["false_accept"] == 0.25
    assert m["per_sign"]["A"]["top1"] == 0.8 and m["per_sign"]["B"]["top1"] == 0.6
    assert m["top3"] >= m["top1"]
    assert {"truth": "B", "predicted": "A", "n": 1} in m["top_confusions"]


def test_curve_is_monotone_and_ece_in_range():
    m = evals.compute(make())
    cov = [p["coverage"] for p in m["precision_coverage_curve"]]
    assert all(a >= b for a, b in zip(cov, cov[1:]))
    assert 0 <= m["ece"] <= 1


def test_gates_na_when_too_few_samples_and_not_passing():
    m = evals.compute(make())
    assert m["gates"]["false_accept"]["status"] == "na"  # chỉ 4 clip âm < 20
    assert m["gates"]["precision"]["status"] == "na"
    assert m["gates_pass"] is False  # 'na' không được tính là đạt


def test_gates_pass_with_enough_good_samples():
    clips = [clip("A", "recognized", "A", .95, signer=f"s{i % 5}") for i in range(300)] + [clip(None, "idle", None, 0, kind="negative") for _ in range(30)]
    m = evals.compute(clips)
    assert m["gates"]["top1_ci_low"]["status"] == "pass" and m["gates"]["precision"]["status"] == "pass"
    assert m["gates"]["false_accept"]["status"] == "pass" and m["gates"]["min_sign_recall"]["status"] == "pass"
    assert m["gates_pass"] is True


def test_regression_requires_same_test_set():
    cur = evals.compute(make())
    assert evals.compare(None, cur)["comparable"] is False
    assert evals.compare(dict(cur, test_set_hash="other"), cur)["reason"] == "khác tập test"
    worse = dict(cur, top1=0.9)
    assert evals.compare(worse, cur)["regression"] is True
    assert evals.compare(cur, cur)["regression"] is False


def test_write_outputs_and_leaderboard(tmp_path):
    cur = evals.compute(make())
    cur.update(fps=30.0, end_to_end_ms_p95=12.0)
    d1 = evals.write_outputs(dict(cur), "m-1", tmp_path / "evals", tmp_path / "board.csv")
    assert d1["metrics"]["regression_vs_previous"]["comparable"] is False
    evals.write_outputs(dict(cur), "m-2", tmp_path / "evals", tmp_path / "board.csv")
    lines = (tmp_path / "board.csv").read_text(encoding="utf-8-sig").splitlines()
    assert len(lines) == 3 and lines[0].startswith("date,modelVersion")
    assert (tmp_path / "evals" / "m-2.json").exists()


if __name__ == "__main__":
    import tempfile
    for n, f in list(globals().items()):
        if n.startswith("test_"):
            f(Path(tempfile.mkdtemp())) if "tmp_path" in f.__code__.co_varnames[:f.__code__.co_argcount] else f()
            print("ok", n)
