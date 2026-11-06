# AI Pipeline — Sign → Text (Recognition)

Pipeline nhận dạng ký hiệu: video → landmark MediaPipe Holistic → đặc trưng → model baseline → `RecognitionAdapter`
(realtime, có Unknown/Reject) → câu tiếng Việt chuẩn / dễ hiểu.

## Chạy lại từ đầu

```bash
cd ai-pipeline
python -m venv .venv && source .venv/Scripts/activate      # Windows Git Bash; Linux/Mac: .venv/bin/activate
pip install -r requirements.txt
export SIGN_DATA_DIR=/duong/dan/toi/thu-muc-video          # mặc định: ../Test (không commit vào git)
python -m signtext all                                     # registry → landmarks → quality → train → export-web → release → bench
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
| `signtext/eval_independent.py` | C03: đánh giá trên clip độc lập (`python -m signtext eval-independent <thư-mục>`, cần `labels.csv`) |
| `signtext/segment.py` `phrase_demo.py` | B3: POC tách sign liên tiếp (controlled-domain) |
| `signtext/normalizer.py` `simplify_map.csv` | B4/B5: tokens → câu chuẩn, chuẩn ↔ dễ hiểu (baseline, cần SME review) |
| `contract/recognition_result.schema.json` | C0: contract FE/BE (DRAFT, chờ review) |
| `registry/` | Nguồn sự thật registry + manifest (commit) |
| `runs/` | Output: metrics, quality, confusion matrix, latency (landmark `.npy` và model `.joblib` không commit) |
| `evidence/` | Log chạy thật dùng làm minh chứng từng task |

## Giới hạn đã biết (đọc trước khi dùng số liệu)

- Mỗi sign chỉ có 1–3 video, 1 signer/camera → số liệu test rất nhiễu, **không** dùng làm cam kết độ chính xác.
- Metrics holdout hiện có: LogReg 0/13, KNN 1/13 top-1; chưa chứng minh chất lượng sử dụng thực tế. Nhãn Tôi/Bạn/Đi/Tới/Xin chào chưa có trong model 131 lớp. Không bổ sung nhãn vào metadata khi chưa huấn luyện trọng số tương ứng.
- Chưa có test set độc lập (task A4 cần quay thêm) → ngưỡng `CONF_*`, `IDLE_MOTION` trong `config.py` chưa khóa.
- Đã chạy trên trình duyệt (android-app, nguồn video thử) nhưng chưa kiểm thử webcam thật và thiết bị Android; chưa có C3.
- `simplify_map.csv` chưa được SME review.

## Release, rollback, regression (C04)

- Model đang pin: `bl-logreg-1.0.0+ds-bbd24a7a`, preprocessing `pp1`, T=32 (xem `runs/release.json`).
- `release.json` có SHA-256 của joblib, manifest, registry, metrics, config **và của `weights.bin` + `meta.json` mà app tải**. `meta.json` còn có `weightsSha256`; FE (`engine/model.ts`) từ chối model nếu hash lệch, lúc đó màn Camera báo "Chưa tải được mô hình" thay vì chạy sai.
- Rollback: `runs/releases/<modelVersion>/` giữ `weights.bin`, `meta.json`, `release.json` của từng bản. Quay lại = copy 2 file về `android-app/public/models/signtext/`, build lại. Không xóa thư mục của bản cũ khi ra bản mới.
- Quyền riêng tư: nhận diện chạy hoàn toàn trên thiết bị; luồng nhận diện không ghi/tải video thô lên. Luồng đóng góp riêng chỉ tải video khi người dùng bấm gửi và đồng ý chính sách.

Regression checklist sau mỗi lần đổi model/preprocess/config:

1. `python -m pytest tests -v` (ai-pipeline) — gồm `test_release_pins_web_artifacts`.
2. `python -m signtext export-web && python -m signtext release`; kiểm `git diff` chỉ đổi artifact dự kiến.
3. `cd ../android-app && npm test && npm run lint && npm run build` — gồm test hash `weights.bin` và khớp Python↔TypeScript.
4. Mở Camera bằng video thử: ra đúng sign mẫu (xem `evidence/C1_browser_run.txt`); bỏ `weights.bin` hoặc sửa 1 byte thì phải báo lỗi tải model.
5. Bump `modelVersion`/`preprocessingVersion` nếu đổi dữ liệu/feature; ghi vào changelog dưới đây.

### Changelog

- 2026-11-06: `release.json` băm thêm `weights.bin`/`meta.json`; `meta.json` thêm `weightsSha256`; FE kiểm hash khi tải; thêm bản rollback `runs/releases/`; `export-web` nằm trong `all` trước `release`. Model/preprocess không đổi.
- 2026-10-25: `bl-logreg-1.0.0+ds-bbd24a7a` — baseline LogReg trên 148 video/131 sign, chưa có test độc lập.

## Đánh giá độc lập (C03)

Chưa chạy được vì chưa có clip độc lập (cần người ký + camera): task vẫn BLOCKED. Khi có clip: tạo thư mục có `labels.csv`
(`filename,sign_name,signer,camera,background`), chạy `python -m signtext eval-independent <thư-mục>`, rồi dùng `runs/independent_eval.json`
(top-1, top-3, tỉ lệ unknown/low-confidence, theo sign và signer, FPS/latency) để chọn ngưỡng `CONF_*`. Lệnh từ chối clip trùng tên với tập train.
