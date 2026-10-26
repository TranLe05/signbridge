# AI Pipeline — Sign → Text (Recognition)

Pipeline nhận dạng ký hiệu: video → landmark MediaPipe Holistic → đặc trưng → model baseline → `RecognitionAdapter`
(realtime, có Unknown/Reject) → câu tiếng Việt chuẩn / dễ hiểu.

## Chạy lại từ đầu

```bash
cd ai-pipeline
python -m venv .venv && source .venv/Scripts/activate      # Windows Git Bash; Linux/Mac: .venv/bin/activate
pip install -r requirements.txt
export SIGN_DATA_DIR=/duong/dan/toi/thu-muc-video          # mặc định: ../Test (không commit vào git)
python -m signtext all                                     # registry → landmarks → quality → train → release → bench
python -m signtext phrase                                  # demo ghép câu controlled (B3/B4/B5)
python -m pytest tests -v                                  # kiểm tra từng task
```

Từng bước riêng: `python -m signtext registry | landmarks | quality | train | release | bench | phrase | export-web | camera`.
Sau khi train lại, chạy `python -m signtext export-web` rồi `cd ../android-app && npm test` để chắc FE vẫn khớp Python.
Lần đầu `landmarks` tự tải `holistic_landmarker.task` (MediaPipe, ~tens MB) vào `cache/`. Landmark đã trích được bỏ qua khi chạy lại.

## Cấu trúc

| Đường dẫn | Việc |
|---|---|
| `signtext/config.py` | Toàn bộ tham số/ngưỡng/version (đổi ở đây, không hard-code nơi khác) |
| `signtext/registry.py` | A1: `sign_registry.csv` (stable `sign_id` = hash tên) + `manifest.csv` |
| `signtext/landmarks.py` | Trích landmark, chuẩn hoá (gốc = giữa 2 vai, scale = rộng vai) |
| `signtext/quality.py` | A2: Quality Gate, funnel Raw→Processible→QA usable→Eligible→Train/Val/Test |
| `signtext/train.py` | A3/C4: train kNN + LogReg, metrics có context, confusion matrix đầy đủ, `release.json` + checksum |
| `signtext/inference.py` | B0/B1: `RecognitionAdapter` (cửa sổ trượt, state, smoothing, dedup, reject rate) |
| `signtext/bench.py` | B0: đo FPS + latency preprocess/inference/end-to-end |
| `signtext/export_web.py` | C1: xuất trọng số sang `android-app/public/models/signtext` + fixture kiểm tra khớp Python↔TypeScript |
| `signtext/segment.py` `phrase_demo.py` | B3: POC tách sign liên tiếp (controlled-domain) |
| `signtext/normalizer.py` `simplify_map.csv` | B4/B5: tokens → câu chuẩn, chuẩn ↔ dễ hiểu (baseline, cần SME review) |
| `contract/recognition_result.schema.json` | C0: contract FE/BE (DRAFT, chờ review) |
| `registry/` | Nguồn sự thật registry + manifest (commit) |
| `runs/` | Output: metrics, quality, confusion matrix, latency (landmark `.npy` và model `.joblib` không commit) |
| `evidence/` | Log chạy thật dùng làm minh chứng từng task |

## Giới hạn đã biết (đọc trước khi dùng số liệu)

- Mỗi sign chỉ có 1–3 video, 1 signer/camera → số liệu test rất nhiễu, **không** dùng làm cam kết độ chính xác.
- Chưa có test set độc lập (task A4 cần quay thêm) → ngưỡng `CONF_*`, `IDLE_MOTION` trong `config.py` chưa khóa.
- Đã chạy trên trình duyệt (android-app, nguồn video thử) nhưng chưa kiểm thử webcam thật và thiết bị Android; chưa có C3.
- `simplify_map.csv` chưa được SME review.
