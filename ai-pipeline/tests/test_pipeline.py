"""Kiểm tra nhanh cho từng task (chạy: pytest ai-pipeline/tests -v). Không cần camera/MediaPipe."""
import json
from pathlib import Path

import numpy as np
from jsonschema import validate

from signtext import config, normalizer, quality, registry, segment
from signtext.inference import RecognitionAdapter

SCHEMA = json.load(open(Path(__file__).parents[1] / "contract" / "recognition_result.schema.json", encoding="utf-8"))

IDS = [f"S{i:06X}" for i in range(10)]


class FakeModel:
    """10 class; class đầu có xác suất p, các class còn lại chia đều phần còn lại."""
    classes_ = np.array(IDS)

    def __init__(self, p):
        self.p = p

    def predict_proba(self, X):
        return np.array([[self.p] + [(1 - self.p) / 9] * 9])


def adapter(p, **kw):
    b = dict(model=FakeModel(p), name_of={i: f"Sign{n}" for n, i in enumerate(IDS)} | {IDS[0]: "Học"}, modelVersion="t-1", preprocessingVersion="pp1")
    return RecognitionAdapter(bundle=b, **kw)


def moving_frame(i):  # tay chuyển động đủ lớn -> không idle
    f = np.zeros(225, np.float32)
    f[99:] = 1 + (i % 2)
    return f


def run(a, frames):
    return [p for i, f in enumerate(frames) if (p := a.push(f, ts=float(i)))]


# --- A1: sign_id ổn định ---
def test_sign_id_stable_and_independent_of_order():
    assert registry.canonical_name("Nghe_2") == registry.canonical_name("Nghe_1") == "Nghe"
    assert registry.canonical_name("noi1_chuyen65") == "Nói chuyện"
    assert registry.canonical_name("bố -1") == "bố"
    assert registry.sign_id("Học") == registry.sign_id("học") == registry.sign_id("Học")  # NFC + không phân biệt hoa/thường
    ids = [r["sign_id"] for r in registry.load_registry()]
    assert len(ids) == len(set(ids)) == 131


# --- A2: split ---
def test_split_name_per_sign():
    assert [quality.split_name(i, 1) for i in range(1)] == ["train"]
    assert [quality.split_name(i, 2) for i in range(2)] == ["train", "test"]
    assert [quality.split_name(i, 3) for i in range(3)] == ["train", "val", "test"]


# --- B1: state machine ---
def test_unknown_low_conf_recognized_and_dedup():
    frames = [moving_frame(i) for i in range(60)]
    assert run(adapter(0.1), frames)[-1].state == "unknown"
    assert run(adapter(0.3), frames)[-1].state == "low_confidence"
    out = run(adapter(0.9), frames)
    rec = [p for p in out if p.state == "recognized"]
    assert len(rec) == 1 and rec[0].signName == "Học"  # dedup: 60 frame, chỉ 1 lần phát
    assert rec[0].textStandard == "Học."


def test_no_hand_resets_then_can_emit_same_sign_again():
    a = adapter(0.9)
    out = run(a, [moving_frame(i) for i in range(40)] + [np.zeros(225, np.float32)] * 10 + [moving_frame(i) for i in range(40)])
    assert [p.state for p in out if p.state in ("recognized", "no_hand")] == ["recognized", "no_hand", "recognized"]


def test_idle_when_hands_static():
    static = np.zeros(225, np.float32)
    static[99:] = 1
    assert run(adapter(0.9), [static] * 40)[-1].state == "idle"


def test_reject_rate_logged():
    a = adapter(0.3)
    run(a, [moving_frame(i) for i in range(60)])
    assert a.reject_rate() == 1.0


# --- C0: contract ---
def test_prediction_matches_schema():
    for p in (0.05, 0.9):
        for pred in run(adapter(p), [moving_frame(i) for i in range(40)]):
            validate(pred.to_dict(), SCHEMA)


# --- B3: segmentation ---
def test_segments_split_on_hand_gap():
    on, off = np.ones((20, 225), np.float32), np.zeros((12, 225), np.float32)
    assert segment.segments(np.concatenate([on, off, on, off, on])) == [(0, 20), (32, 52), (64, 84)]
    assert segment.segments(np.concatenate([on, np.zeros((3, 225), np.float32), on])) == [(0, 43)]  # gap ngắn được nối


# --- B4/B5: normalizer ---
def test_standard_sentence_rules():
    assert normalizer.to_standard(["tôi", "đau", "đau", "đầu"]) == "Tôi đau đầu."
    assert normalizer.to_standard(["@Lan", "khám bệnh", "<unk>", "14:30"]) == "Lan khám bệnh 14:30."
    assert normalizer.to_standard(["<unk>", "<unk>"]) == "<unk> <unk>"  # fallback raw tokens


def test_simplified_roundtrip_keeps_names_numbers_time():
    s = "@Lan đến bệnh viện lúc 14:30 ngày 25/10 để xét nghiệm."
    simple = normalizer.to_simplified(s)
    assert "nơi chữa bệnh" in simple and "@Lan" in simple and "14:30" in simple and "25/10" in simple
    assert normalizer.to_standard_from_simplified(simple) == s
    assert normalizer.to_simplified("Tôi đi học.") == "Tôi đi học."  # không khớp -> giữ nguyên
    assert normalizer.to_simplified("Phụ huynh đến.") == "Bố mẹ học sinh đến."  # giữ chữ hoa đầu câu


# --- C03: đánh giá clip độc lập (phần tính số liệu, không cần MediaPipe) ---
def test_independent_eval_summary_and_missing_labels(tmp_path):
    from signtext import eval_independent as ev
    P = lambda state, name, top=(): dict(state=state, signName=name, topK=[dict(signName=t) for t in top])
    s = ev.summarize([
        dict(truth="Học", signer="A", preds=[P("recognized", "Học", ["Học", "Đi"])]),
        dict(truth="Học", signer="B", preds=[P("low_confidence", "Đi", ["Đi", "Học"])]),  # không recognized nhưng nằm trong top3
        dict(truth="Đi", signer="B", preds=[P("recognized", "Học", ["Học"])]),             # sai
    ])
    assert (s["clips"], round(s["top1"], 3), round(s["top3"], 3), round(s["unknown_or_low_rate"], 3)) == (3, 0.333, 0.667, 0.333)
    assert s["per_sign"]["Học"] == dict(n=2, top1=1, top3=2, no_recognized=1) and s["per_signer"]["B"] == dict(n=2, top1=0)
    try:
        ev.load_labels(tmp_path)  # chưa có clip/labels.csv -> dừng, không sinh số
        assert False
    except SystemExit as e:
        assert "labels.csv" in str(e)


# --- C04: release băm đúng artifact FE đang chạy (cần runs/model + export-web, bỏ qua nếu chưa train) ---
def test_release_pins_web_artifacts():
    import hashlib
    import pytest
    from signtext.export_web import OUT
    rel_path = config.RUN_DIR / "release.json"
    if not rel_path.exists():
        pytest.skip("chưa chạy `python -m signtext release`")
    rel = json.load(open(rel_path, encoding="utf-8"))
    meta = json.load(open(OUT / "meta.json", encoding="utf-8"))
    sha = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
    assert rel["modelVersion"] == meta["modelVersion"] and meta["weightsSha256"] == sha(OUT / "weights.bin")  # weightsSha256 = hash của blob float32
    assert rel["sha256"]["weights.bin"] == sha(OUT / "weights.bin") and rel["sha256"]["meta.json"] == sha(OUT / "meta.json")
    keep = config.RUN_DIR / "releases" / rel["modelVersion"]
    assert sha(keep / "weights.bin") == rel["sha256"]["weights.bin"]  # có bản rollback giống hệt
