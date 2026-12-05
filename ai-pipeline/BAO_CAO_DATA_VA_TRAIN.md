# Báo cáo: gom dữ liệu VSL và thử nghiệm huấn luyện / tinh chỉnh

Ngày: 2026-12-01 · Nhánh: `feature/ai-c04-model-handoff` · Phạm vi: `ai-pipeline/signtext` (MediaPipe Holistic → 225 chiều/frame → mô hình phân loại sign)
Các mục ghi "chưa kiểm" là chưa được xác minh. Chi tiết và số liệu gốc nằm ở `TRAIN_PLAN.md` (không commit) và `unified/*.json` trên Drive.

## 1. Tóm tắt (đọc phần này nếu chỉ có 1 phút)
1. **Con số 7% ban đầu** là độ chính xác kNN (0,077 holdout / 0,074 leave-one-video-out) trên 131 sign, mỗi sign gần như chỉ 1 video, 1 người ký, test chỉ 13 clip. Nguyên nhân gốc là **thiếu dữ liệu**, không phải mô hình.
2. Đã gom thêm dữ liệu từ nhiều nguồn. Với bộ **visign (100 lớp, ~28 clip/lớp)**, chính cùng bộ đặc trưng 225 chiều đạt: kNN 0,60, logreg 0,66, **GRU 0,87** (chia ngẫu nhiên theo clip). Kiểm tra rò rỉ cho thấy **~48% clip test có "anh em" trong train**; chia theo nhóm clip gần giống thì GRU còn **~0,75–0,80**, kNN tụt còn 0,26.
3. Tăng cường dữ liệu và tăng độ rộng mô hình **không cải thiện đo được** (chênh <1,2 điểm so với độ lệch chuẩn ~4 điểm).
4. **Tinh chỉnh sang 131 sign của dự án không hiệu quả**: mọi phương pháp chỉ đạt 0–7% (0–2/27 video đúng), tiền huấn luyện từ visign không hơn học từ đầu. Chẩn đoán cho thấy **lệch miền dữ liệu rõ rệt** giữa video dự án và visign.
5. Kết luận: pipeline hoạt động khi có đủ dữ liệu cùng miền, nhưng **chưa có cách nào đã chứng minh để đưa 131 sign lên mức dùng được**. Cần thêm dữ liệu cùng miền (nhiều video/sign, nhiều người ký).

## 2. Dữ liệu đã gom (Google Drive `MyDrive/signbridge_data/`)
| Thư mục | Nội dung | Quy mô | Giấy phép / ghi chú |
|---|---|---|---|
| `visign` | Video 224×224, 100 lớp | metadata 3.875 clip train (có clip trùng); `private_test` 2.859 + `public_test` 1.630 không nhãn | CC-BY-4.0 |
| `visign_mediapipe` | Keypoint MediaPipe Holistic của visign | 2.806 clip train đã khử trùng, 100 lớp (5–52 clip/lớp) | Không khai báo; dẫn xuất CC-BY-4.0 (suy luận) |
| `signconnect` | 4.362 video, nhãn `Text/label.csv` | 3.315 nhãn, TB 1,3 video/nhãn | MIT do người đăng ghi; **chưa có bằng chứng QIPEDC cho phép** |
| `voya` | Keypoint MediaPipe (60×1605/mẫu), 161 lớp | 56,3 GB | MIT do người đăng ghi, nguồn gốc không nêu |
| `multivsl_skeleton.tar` | Keypoint DWPose | 87.181 file, 3,5 GB | Giấy phép unknown |
| `multivsl_wacv` | Multi-VSL (nhiều signer/góc quay), tên file chứa signer/camera | **1.000 file, 0,9 GB — chỉ là bản demo** | Repo không có license |
| `unified/` | `visign_mp_pp1.npz` (2.806×32×225), metrics, artifact | – | – |

Chưa có: bộ Multi-VSL đầy đủ (`ViSign3V`, ~256 GB, **gated**, cần xin quyền), QIPEDC (chưa có điều khoản tải hàng loạt).

**Đối chiếu với 131 sign của dự án (khớp tên chính xác):** signconnect khớp 67; visign khớp 7–10 (Colab 7, máy cục bộ 10, chưa rõ vì sao lệch); hợp 71–74; **khoảng 60 sign không có nguồn nào**. Khớp tên chưa chắc cùng ký hiệu.

## 3. Phương pháp
- Đặc trưng: theo `frame_feat` hiện có (pose 33 + tay trái 21 + tay phải 21; gốc = giữa 2 vai, thang = rộng vai; thiếu = 0), resample T=32 → 32×225. Hàm chuyển keypoint của visign_mediapipe được test **giống hệt** `frame_feat` (chênh 0) trên dữ liệu giả.
- Mô hình: kNN k=1 cosine; logreg (StandardScaler); GRU 2 chiều (128 hoặc 192), dropout 0,3–0,4, nhiễu 0,05, label smoothing 0,1, AdamW; chạy trên CPU Colab.
- Đánh giá: chia 80/20 phân tầng theo clip; chia theo nhóm clip gần giống (single-linkage cosine, ngưỡng = trung vị khoảng cách tới clip cùng lớp gần nhất); bỏ-một-video (LOVO) cho 131 sign.

## 4. Kết quả
### 4.1 Benchmark visign 100 lớp (chia ngẫu nhiên, 2.244 train / 562 test, seed 42)
| Mô hình | Top-1 | Top-3 | Macro-F1 |
|---|---|---|---|
| kNN k=1 | 0,601 (5-fold 0,562) | – | 0,511 |
| Logreg | 0,664 | 0,802 | 0,537 |
| GRU | **0,868** | **0,934** | 0,753 |

### 4.2 Kiểm tra rò rỉ (3 seed, top-1)
| Mô hình | Chia ngẫu nhiên | Chia theo nhóm | Giảm |
|---|---|---|---|
| kNN | 0,581 ± 0,017 | 0,259 ± 0,019 | −32,2 điểm |
| Logreg | 0,690 ± 0,016 | 0,473 ± 0,008 | −21,7 |
| GRU | 0,880 ± 0,011 | 0,754 ± 0,036 | −12,6 |

1.403/2.806 clip nằm trong nhóm ≥2 clip; ở chia ngẫu nhiên ~48–50% clip test thuộc nhóm đã có trong train. Chia theo nhóm là bài kiểm tra khắt khe (cận dưới).

### 4.3 Tăng cường dữ liệu / độ rộng GRU (chia theo nhóm, 3 seed)
| Cấu hình | Top-1 | Top-3 | Macro-F1 |
|---|---|---|---|
| base | 0,783 ± 0,043 | 0,926 | 0,688 |
| + tăng cường | 0,789 ± 0,037 | 0,920 | 0,681 |
| + tăng cường, GRU 192 | 0,795 ± 0,049 | 0,929 | 0,707 |

Chênh lệch nhỏ hơn nhiều so với độ lệch chuẩn → không kết luận được cấu hình nào hơn.

### 4.4 Tinh chỉnh sang 131 sign dự án (LOVO, 27 video / 13 sign có ≥2 video; chance 0,8%)
| Phương pháp | Top-1 (CI 95%) | Top-3 |
|---|---|---|
| kNN thô (baseline cũ) | 0,074 [0,021–0,234] | 0,111 |
| kNN trên embedding tiền huấn luyện | 0,037 [0,007–0,183] | 0,111 |
| Logreg trên embedding | 0,000 [0,000–0,125] | 0,074 |
| GRU học từ đầu + tinh chỉnh | 0,056 [0,013–0,209] | 0,074 |
| **GRU tiền huấn luyện visign + tinh chỉnh** | **0,019 [0,002–0,155]** | 0,074 |

Chỉ 2/27 video test có sign trùng tên với visign (cả hai đều sai ở mọi phương pháp).

### 4.5 Chẩn đoán lệch miền (project131 so với visign, sau cùng chuẩn hóa)
| Chỉ số | project131 | visign |
|---|---|---|
| Cổ tay: y trung bình (đơn vị rộng vai) | 1,72 | 0,62 |
| Độ phân tán toạ độ pose (std) | 2,17 | 1,53 |
| Độ lớn bàn tay | 0,79 | 0,52 |
| Frame có tay trái / phải | 0,47 / 0,64 | 0,62 / 0,75 |
| Lệch TB so với visign (std visign): pose / tay | 1,03 / 0,34–0,36 | – |

## 5. Phân tích
- **Mô hình tuần tự (GRU) vượt xa kNN/logreg** khi có ~22 clip train/lớp; kNN phụ thuộc mạnh vào clip gần trùng (tụt 32 điểm khi chặn rò rỉ). Vì vậy **không nên dùng kNN thô làm phương án chính** khi có nhiều dữ liệu.
- **Con số đáng báo cho visign:** ~75–80% (cận dưới, chia theo nhóm) đến ~87–88% (lạc quan). Chưa phải kiểm tra người ký mới vì dữ liệu không có thông tin signer.
- **Tại sao tinh chỉnh thất bại cho 131 sign:** (a) 131 lớp nhưng ~1 video huấn luyện mỗi sign (few-shot cực đoan); (b) từ vựng khác (7–10 sign trùng tên); (c) **lệch miền rõ**: tư thế tay thấp hơn, tay lớn hơn, pose lệch ~1 std → đầu vào ngoài phân phối của mô hình tiền huấn luyện. (c) có bằng chứng, nhưng chưa chứng minh là nguyên nhân duy nhất.

## 6. Giới hạn / rủi ro
- Test rất nhỏ: n=27 (LOVO) khiến CI rộng ±15–20 điểm; chênh lệch nhỏ giữa các phương pháp không có ý nghĩa.
- Chỉ 1 lần chạy cho nhiều bước (benchmark gốc 1 seed; 3 seed ở rò rỉ/tăng cường; 2 seed GRU ở tinh chỉnh). Seed GRU ở bước rò rỉ cố định.
- Không có signer ở visign/signconnect → chưa đo được "người ký mới".
- Bản quyền: signconnect, VOYA, multivsl_skeleton có giấy phép không rõ; Multi-VSL không có license. Chỉ nên dùng nội bộ/nghiên cứu cho tới khi làm rõ.
- Số 75,4% (rò rỉ) và 78,3% (tăng cường) cho cùng cấu hình khác nhau do khác tập test và seed → xem như dao động.
- `finetuned_project131.pt` huấn luyện trên cả 145 video, **chưa đánh giá độc lập, không dùng cho sản phẩm**.
- Đã lộ `HF_TOKEN` trong chat (cần thu hồi); Drive còn thư mục tải dở `multivsl_skeleton/` và `Untitled1.ipynb`.

## 7. Khuyến nghị
1. **Ưu tiên dữ liệu cùng miền cho 131 sign**: trích landmark signconnect bằng đúng extractor của pipeline cho 67 sign khớp tên (thêm ~1–3 video/sign; nghi ngờ cùng nguồn QIPEDC với video dự án — chưa xác nhận; cần cân nhắc bản quyền) và quay thêm clip, đặc biệt cho ~60 sign chưa có nguồn nào.
2. **Giảm lệch miền** trước khi thử lại tiền huấn luyện: trích lại landmark visign bằng đúng extractor, hoặc chuẩn hóa theo từng clip/thân người; kiểm tra lại LOVO.
3. **Xin quyền `Abcxyz2501/ViSign3V`** (Multi-VSL đầy đủ, nhiều signer) để đo người ký mới; hỏi chủ repo `Etdihatthoc` về bản đầy đủ và bảng gloss (số → tên ký hiệu).
4. Khi có dữ liệu mới: giữ GRU làm hướng chính; đo bằng chia theo signer; chạy nhiều seed; ghi CI.
5. Dọn dẹp: thu hồi token, xóa thư mục tải dở trên Drive, đồng bộ `colab_download_datasets.ipynb` trong repo với bản chạy trên Colab.

## 8. Tái lập
Script trong `ai-pipeline/experiments/` (chưa commit): `build_train_visign.py`, `leak_check.py`, `gru_aug.py`, `build_project131.py`, `finetune_project131.py`. Chạy trong Colab theo thứ tự đó, sau khi có dữ liệu ở `signbridge_data/`. Đầu ra trên Drive `signbridge_data/unified/`: `visign_mp_pp1.npz`, `metrics.json`, `leak_check.json`, `gru_aug.json`, `finetune_project131.json`, `finetuned_project131.pt`.

## 9. Cập nhật P0 và ĐÍNH CHÍNH (2026-12-01, sau khi trích lại landmark)
### 9.1 Đính chính lỗi ở mục 2 và các CSV trước
- Phép gộp tên trước đây **bỏ dấu**, nên cộng chung các sign khác nghĩa. Kiểm tra trực tiếp thư mục visign: "ho" (35 clip) thực ra là **Ho (5 clip) + Họ (30 clip)**; "đau" (36 clip) thực ra là lớp **Đầu**, visign **không có lớp "Đau"**. "Bàn" (69 clip) chủ yếu là lớp `ban` không dấu của KhangCN, có thể là "Bạn" (chưa xác minh).
- Làm lại có xét thanh điệu (`experiments/sign_coverage.py`, đã ghi đè hai CSV): trong 131 sign dự án, chỉ **6 sign** có ≥20 clip ngoài đáng tin (mệt mỏi, Trường học, Nghe, Chân, Cứu, Bệnh viện), 74 sign có ≥1 clip, 125/131 nằm trong catalog. **Con số "9 sign trùng" và "ho, đau" ở mục 2 là sai.**

### 9.2 Kết quả P0 (trích lại bằng đúng cấu hình app)
- Extractor khớp app: cùng file `holistic_landmarker.task` (SHA-256 trùng), `HolisticLandmarker` chế độ VIDEO, `frame_feat` trùng `frameFeat` của app. Môi trường: Python 3.14 + mediapipe 1.2.3; test pipeline qua 19/19.
- Dữ liệu: visign (cục bộ) + KhangCN (1.332 clip, 3,4 GB, Apache-2.0). `dataset_v1`: **2.221 clip dùng được** (sign 1.232 / lớp âm 894 / kiểm tra 95), tầng A hiện có **18 từ** (Tối chỉ 16 clip visign; 5 từ chỉ có ở KhangCN).
- Cắt đoạn nghỉ theo hiện diện bàn tay **gần như không có tác dụng** (frame TB 39,7 → 38,4) vì MediaPipe vẫn bắt được tay lúc nghỉ → giả thuyết "cắt đoạn nghỉ giảm lệch miền" **không được ủng hộ**.
- **Lệch miền giữa các nguồn vẫn còn sau khi dùng cùng extractor** (clip sign, sau cắt): cổ tay y 0,57 (visign) so với 0,88 (KhangCN); tay trái hiện diện 0,71 so với 0,92; frame TB 27 so với 44.
- **Kiểm tra chéo nguồn trên 5 từ có ở cả hai nguồn** (Cảm ơn, Ăn, Xin lỗi, Đi, Uống; logreg): train visign → test KhangCN top-1 **0,07** (thấp hơn ngẫu nhiên 0,20); train KhangCN → test visign **0,32**. Xem tay video (Ăn): cả hai nguồn đều là động tác đưa tay lên miệng → nhãn khớp, nên đây là **lệch miền/người ký**, không phải sai nhãn.
- Nhãn `toi`/`buoi_toi` của KhangCN: xem tay vài clip thấy `buoi_toi` là động tác hai tay giơ cạnh đầu (khác "Tối" của visign) và `toi` giống "Tôi"; kiểm tra bằng phân loại không kết luận được. Cả hai **không dùng** cho "Tối".

### 9.3 Phát hiện quan trọng: lối tắt "người ký/phiên quay" làm số liệu cũ bị thổi phồng
Chỉ dùng **tư thế nghỉ ở 4 frame đầu của clip** (không chứa thông tin ký hiệu), logreg đoán đúng lớp: **KhangCN 92,8% ± 3,4** (10 lớp, ngẫu nhiên 10%), **visign 51,9% ± 0,6** (13 lớp, ngẫu nhiên 7,7%), chia theo phiên (StratifiedGroupKFold). Nghĩa là trong dữ liệu công khai, **lớp gắn chặt với người ký/phiên quay/khung hình** (xem tay: mỗi lớp KhangCN có vẻ do một người/phòng khác nhau quay).
- Hệ quả: các độ chính xác trong mục 4 (visign GRU 0,75–0,88) **có thể phần lớn là mô hình nhận ra người ký/khung hình chứ không phải ký hiệu**, và chia theo nhóm clip gần giống **không đủ** để loại lối tắt này. Mức thổi phồng cụ thể **chưa đo được**.
- Kết luận: dữ liệu công khai hiện có **không cho phép đo độ chính xác tách người ký đáng tin**; muốn có số liệu đúng cần dữ liệu mà **mỗi người ký thực hiện đủ các sign** (cân bằng người ký–lớp), và tách test theo người ký.

### 9.4 Thử đặc trưng chống lối tắt (`experiments/antishortcut_v1.py`, logreg, T=32, clip thô chưa cắt)
Đo trên 5 từ có ở cả hai nguồn (visign 144 clip, KhangCN 406 clip). Mốc: ngẫu nhiên 0,20; **đoán lớp lớn nhất ≈ 0,28–0,29 ở cả hai chiều** (nên mốc thực tế là 0,29, không phải 0,20). Nhận ra nguồn: mốc 0,74.

| Bộ đặc trưng | Chéo vis→khang | Chéo khang→vis | TB | Nhận ra NGUỒN | Trong-nguồn visign5 | Trong-nguồn khang5 | KhangCN 10 lớp |
|---|---|---|---|---|---|---|---|
| F0 pp1 gốc | 0,027 | 0,347 | 0,187 | 0,993 | 0,896 | 0,969 | 0,974 |
| F1 trừ tư thế nghỉ | **0,310** | 0,403 | **0,357** | 0,987 | 0,861 | 0,959 | 0,964 |
| F2 thân trên xy (bỏ hông/chân, bỏ z pose) | 0,266 | **0,431** | 0,348 | 0,986 | 0,889 | 0,977 | 0,973 |
| F3 tay cục bộ + vị trí | 0,121 | 0,361 | 0,241 | 0,994 | 0,896 | 0,980 | 0,983 |
| F4 chỉ động học | 0,094 | 0,396 | 0,245 | 0,961 | 0,868 | 0,969 | 0,974 |
| F5 vị trí trừ nghỉ | 0,140 | 0,389 | 0,265 | 0,965 | 0,889 | 0,975 | 0,979 |

- **Không bộ đặc trưng nào xóa được dấu vết miền:** nhận ra nguồn vẫn 96–99% (F4/F5 thấp nhất, 0,96).
- Chéo nguồn cải thiện từ 0,19 (F0, thấp hơn ngẫu nhiên) lên khoảng 0,35 ở **F1 và F2**, nhưng chỉ cao hơn mốc đoán-lớp-lớn-nhất (0,29) khoảng 6–7 điểm: khang→vis F2 0,43 có ý nghĩa (n=144, ≈+14 điểm); vis→khang F1 0,31 (+3 điểm, n=406) **không** có ý nghĩa.
- Trong-nguồn vẫn 0,86–0,98 với mọi bộ → không phân tách được "ký hiệu dễ phân biệt" với "lối tắt người ký" bằng phép đo này.
- **F2** (chỉ chọn cột, bỏ hông/chân và z của pose) triển khai được ngay trên app; **F1** cần biết tư thế nghỉ của clip nên chưa dùng được trực tiếp ở luồng thời gian thực.
- Kết luận: kỹ thuật đặc trưng **không bù được** việc dữ liệu công khai gắn lớp với người ký. Cần dữ liệu quay cân bằng người ký–lớp; có thể mang F2 (và có thể F1 cho đợt quay có đoạn nghỉ rõ) sang đó.

### 9.5 Kiểm kê đã MỞ từng bộ (2026-12-01)
| Bộ | Kiểm tra trực tiếp | Kết luận |
|---|---|---|
| VOYA (56 GB) | Mở `class_0001.npz`: (1.001, 60, 1.605) float32, **1 nhãn/file**, 535 điểm×3, không cột rỗng. Cosine giữa các mẫu TB 0,99918; std giữa mẫu 0,0009 so với std theo thời gian 0,0224; có cặp trùng hệt (RMS 0) | Mỗi lớp = **~1.001 bản tăng cường gần trùng của 1 video**. Chỉ **161 lớp** có dữ liệu (161 nhãn đầu của QIPEDC; `labels.json` liệt kê 4.363 nhãn nhưng phần lớn không có file). Trùng 0/17 từ vựng, **1/131 sign dự án** (nhân viên). Không thêm người ký. (Đính chính: con số "trùng 56/131" trước đó tính trên toàn bộ tên nhãn, sai.) |
| Multi-VSL skeleton (3 góc, ~87 nghìn file) | Mở 386 file: `all_xy (T,128,2)` float16, `all_score`, `detected` (100%), fps chủ yếu 30, T 33–789 (TB 86). Bố cục **18 điểm thân kiểu OpenPose + 68 mặt + 2 bàn tay×21** (khối 86–106 gắn cổ tay trái số 7, 107–127 gắn cổ tay phải số 4; lệch 0,06 rộng vai); NaN chỉ ở thân (gối/cổ chân) | **Bộ duy nhất cân bằng người ký**: 30 người ký, 1.000 gloss, mỗi gloss 16–30 người ký (gloss 0–2: 24–30 mỗi góc). 2D, nhãn là số (chưa có tên). Ánh xạ được sang đặc trưng kiểu F2 (vai/khuỷu/cổ tay/mũi/mắt + tay, 2D). |
| signconnect vs video dự án | So 97 cặp cùng tên (67 nhãn): **88/97 cặp có frame gần như trùng hệt** (Hamming ≤20/256, trung vị 2), 75/97 thời lượng lệch <0,15 s | **Video dự án chủ yếu chính là video QIPEDC** (trùng signconnect). Không thể dùng signconnect làm tập test độc lập; ngược lại nó **cùng miền** với dự án (thêm biến thể vùng B/N/T, thêm sign khác). |
| Multi-VSL demo (1.000 video) | Không mở lại (cùng quy ước tên với skeleton) | Là tập con video gốc của Multi-VSL; dùng để kiểm tra ánh xạ DWPose → MediaPipe khi cần. |
| visign, KhangCN | Đã dùng ở P0 | Lớp gắn chặt với người ký/phiên (51,9% / 92,8% từ tư thế nghỉ). |

### 9.6 Đánh giá TÁCH NGƯỜI KÝ trên Multi-VSL (`experiments/multivsl_signer_eval.py`, 2026-12-02)
100 gloss đầu, góc chính diện: 2.953 clip, **28 người ký**, 26–30 clip/gloss. Đặc trưng 2D 104 chiều (10 điểm thân trên + 2 bàn tay từ DWPose, chuẩn hóa theo vai), T=32. BiGRU 192, 40 epoch, CPU.

- **Lối tắt tư thế nghỉ → gloss (tách người ký): 2,8%** (ngẫu nhiên 1%) → khác hẳn visign 51,9% / KhangCN 92,8%; bộ này **không bị lớp gắn với người ký**.

| Mô hình | Chia ngẫu nhiên theo clip (2 fold) | **Tách người ký (5 fold, ~5–6 người ký test/fold, ~590 clip/fold)** |
|---|---|---|
| kNN | 0,310 ± 0,001 | 0,373 ± 0,026 |
| Logreg | 0,390 ± 0,008 (top-5 0,646) | 0,400 ± 0,041 (top-5 0,663) |
| **BiGRU** | 0,754 ± 0,025 (top-5 0,946) | **0,735 ± 0,051 (top-5 0,914)** |

- GRU theo từng fold tách người ký: 0,727 / 0,827 / 0,671 / 0,737 / 0,713 → **độ chênh giữa nhóm người ký lớn (67–83%)**.
- Khoảng cách ngẫu nhiên − tách người ký chỉ ~2 điểm → khi dữ liệu cân bằng người ký, số liệu **không bị thổi phồng**. Đây là **con số "người ký mới" đáng tin đầu tiên**: ~73% top-1 / ~91% top-5 trên 100 lớp.
- Giới hạn: keypoint DWPose 2D (app dùng MediaPipe) → chưa biết mô hình chuyển sang MediaPipe được không; nhãn là số (chưa có tên); mới 100/1.000 gloss, 1 góc quay, 1 seed mỗi fold.

### 9.7 Kiểm tra MediaPipe vs DWPose trên video demo Multi-VSL (`experiments/multivsl_mp_check.py`, `multivsl_mp_fix.py`, Colab, 2026-12-02)
Chạy extractor của app (HolisticLandmarker VIDEO, đúng file `.task`, sha256 khớp) trên **352 video demo góc chính diện** (297 gloss, 30 người ký), so với keypoint DWPose của **chính các clip đó**.

**Điểm-điểm (sai số trung vị, đơn vị rộng vai):** cổ 0,03 · vai 0,04 · khuỷu 0,06 · cổ tay 0,07 · mũi/mắt 0,07–0,10 · **bàn tay 0,032** (đảo trái/phải: 1,12 → quy ước tay trái/phải 2 bên khớp nhau). `frame_size` khớp kích thước video 352/352. → Khi MediaPipe thấy tay, toạ độ gần như trùng DWPose.

**Khác biệt thật: tỉ lệ có tay.** MediaPipe có tay ở **73% (trái) / 71% (phải)** frame; DWPose (score ≥ 0,3) ~**100%** (luôn đoán tay, kể cả khi tay thả xuống/ra mép khung).

**Chuyển giao** (BiGRU học trên DWPose của người ký nhóm chẵn/lẻ khác, 297 gloss, ~3.600 clip/nhóm ≈ 12 clip/gloss; test trên 352 clip demo; gộp 2 nhóm):

| Train (DWPose) | Test | Top-1 | Top-5 |
|---|---|---|---|
| thường | DWPose (trần) | **0,517** | 0,795 |
| thường | MediaPipe thô (tay mất = 0) | 0,168 | 0,350 |
| thường | **MediaPipe + nội suy tay mất** | **0,420** | 0,673 |
| che tay khi score < 0,8 (khớp tỉ lệ 72%) | MediaPipe thô | 0,327 | 0,591 |
| che tay + nội suy (cả train & test) | MediaPipe + nội suy | 0,375 | 0,690 |

- Nguyên nhân chính của tụt điểm là **frame mất tay** (zero), không phải sai lệch toạ độ.
- **Sửa rẻ nhất và tốt nhất: nội suy tuyến tính tay bị mất theo thời gian** trước khi chuẩn hoá (app làm được y hệt trên cửa sổ clip) → 16,8% → 42,0%, còn cách trần DWPose ~10 điểm.
- Che tay theo score DWPose để giả lập MediaPipe **kém hơn** (score DWPose chỉ trùng 76% với frame MediaPipe mất tay) → bỏ.
- Số tuyệt đối thấp hơn 9.6 (73,5%) vì ở đây 297 lớp và chỉ ~12 clip/lớp để train; so sánh chỉ có ý nghĩa giữa các dòng của bảng này.
- Việc tiếp: (1) thêm nội suy tay vào `frameFeat`/cửa sổ của app và vào pipeline train; (2) cách đóng nốt 10 điểm: trích MediaPipe trực tiếp từ video Multi-VSL đầy đủ (nếu lấy được video gốc) hoặc fine-tune trên dữ liệu MediaPipe tự quay.
