"""B3/B4/B5 demo có kiểm chứng: ghép landmark thật của vài sign + khoảng hạ tay thành 'câu' controlled rồi nhận dạng.

Lưu ý trung thực: các đoạn lấy từ video ĐÃ nằm trong train (dataset chỉ có 1 video/sign) nên kết quả chỉ chứng minh
luồng segment -> recognize -> normalize chạy đúng, KHÔNG phải độ chính xác trên người dùng mới.
"""
import json

import joblib
import numpy as np

from . import config, normalizer, quality, segment

PHRASES = [["Bác sĩ", "Khám bệnh", "Xét nghiệm"], ["Phụ huynh", "Hẹn", "Hiệu trưởng"], ["Giáo viên", "Kiểm tra", "Điểm số"]]


def run():
    bundle = joblib.load(config.RUN_DIR / "model" / "baseline_logreg.joblib")
    by_name = {}
    for q in quality.load():
        if q["eligible"]:
            by_name.setdefault(q["sign_name"].lower(), q)
    gap = np.zeros((12, config.FEATURE_DIM), np.float32)
    out = []
    for phrase in PHRASES:
        parts = []
        for name in phrase:
            parts += [np.load(config.RUN_DIR / "landmarks" / f'{by_name[name.lower()]["video_id"]}.npy'), gap]
        tokens, details = segment.recognize(np.concatenate(parts), bundle)
        std = normalizer.to_standard([t.lower() if i else t for i, t in enumerate(tokens)])
        out.append(dict(input=phrase, tokens=tokens, standard=std, simplified=normalizer.to_simplified(std), segments=details))
    json.dump(out, open(config.RUN_DIR / "phrase_demo.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    return out
