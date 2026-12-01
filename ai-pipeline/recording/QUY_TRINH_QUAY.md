# Quy trình quay dữ liệu nhận diện ngôn ngữ ký hiệu (cân bằng người ký × sign)

Phiên bản 1 · 2026-12-01 · Mục đích: có dữ liệu để **đo độ chính xác tách người ký đáng tin** và huấn luyện.
Mọi con số ngưỡng/số lượng trong tài liệu là **đề xuất của tôi, chưa được bạn chốt** (đánh dấu ◇). Chưa chạy thử quy trình này trên người thật.

## 0. Vì sao phải quay kiểu này (bằng chứng từ P0)
- Dữ liệu công khai gắn **lớp với người ký/phiên quay**: chỉ dùng tư thế nghỉ 4 frame đầu đã đoán đúng lớp 92,8% (KhangCN) và 51,9% (visign). Chéo nguồn chỉ ≈ mốc đoán-lớp-lớn-nhất. Nên mô hình có thể "học người ký" chứ không học ký hiệu.
- Cách chữa cơ bản: **mỗi người ký thực hiện ĐỦ mọi sign** (người ký không còn dự báo được lớp), và **chia train/val/test theo người ký**.
- Tư thế nghỉ ở đầu/cuối clip dùng để chuẩn hóa (đặc trưng F1/F2 trong `BAO_CAO_DATA_VA_TRAIN.md` 9.4) → mỗi clip phải có đoạn nghỉ rõ.

## 1. Phạm vi
- **Từ vựng v1: 17 sign** trong [vocab_v1.csv](vocab_v1.csv), tất cả có trong catalog từ điển (kiểm tra khớp tên chính xác). "Tối" bị loại vì **không có trong catalog** (khớp nhầm trước đây do trùng "Tôi"). Bạn đổi cột `include` để thêm/bớt.
- **12 sign ngoài từ vựng** trong [oov_v1.csv](oov_v1.csv) dùng làm clip âm (có trong catalog nhưng không thuộc v1).
- **Biến thể vùng:** catalog hiện là bản **miền Nam** (`ou2026_south`). Người ký phải làm đúng biến thể trong video catalog (xem video catalog trước khi quay); ghi `variant_note` khi người ký dùng biến thể khác.

## 2. Thiết kế mẫu
| Hạng mục | Đề xuất ◇ | Lý do |
|---|---|---|
| Số người ký | **tối thiểu 6, mục tiêu 8–10** | ≥3 train, 1 val, **≥2 test** (người ký test không tham gia chọn mô hình) |
| Clip mỗi (người ký, sign) | **10** (5 bối cảnh A + 5 bối cảnh B) | đủ biến thiên trong người; tối thiểu cổng 8 |
| Clip âm mỗi người ký | **≥24**: 6 `idle` (tay xuôi), 6 `gesture` (gãi đầu, chỉnh tóc, vẫy tay, vỗ tay, chạm điện thoại…), 6 `transition` (hai sign liền không nghỉ), 6 `oov` (sign ngoài từ vựng, 3 clip × 2 sign xoay vòng) | đo báo nhầm (cổng ≤5%) |
| Tổng ước lượng (6 người) | 17×10×6 = 1.020 clip sign + ~144 âm | tập test 2 người ≈ 340 clip sign (≈ ±4–5 điểm ở mức ~80%, giả định độc lập) |
| Thời gian quay/người | ≈ 1,5–2 giờ gồm chuẩn bị | **ước lượng thô, chưa đo** |

**Đợt thử trước (pilot)** — làm TRƯỚC khi quay đủ: 5 sign phân biệt rõ về động tác (Cảm ơn, Ăn, Uống, Đi, Nghe) × **3 người ký** × 10 clip + clip âm. Đánh giá bỏ-một-người-ký (huấn luyện 2 người, thử người còn lại), ngẫu nhiên = 20%:
- top-1 ≥ 60% → **tiếp tục** quay đủ;
- 40–60% → xem lại đặc trưng/quy trình (đặc biệt chuẩn hóa tư thế nghỉ);
- < 40% → **dừng**, tìm nguyên nhân trước khi tốn công (ngưỡng ◇ là đề xuất).

## 3. Thiết bị và khung hình (khớp app)
- App mở camera **trước** (`facingMode: user`), ưu tiên **1280×720** (đã đọc trong `SignToTextCameraPage.tsx`). → Quay bằng **camera trước điện thoại**, 720p, 30 fps, **cùng chiều máy với app** (kiểm tra app đang hiển thị dọc hay ngang trước khi quay đợt đầu).
- ≥2 mẫu điện thoại khác nhau (ghi `camera` = tên máy). Không dùng chế độ làm đẹp/ổn định/zoom; khóa phơi sáng nếu được.
- **Khung hình:** thấy từ đầu đến hông, **hai tay luôn trong khung kể cả khi giơ cao**, cách máy ~1–1,5 m, máy ngang tầm ngực–mắt, đứng hoặc ngồi thẳng. Không đội mũ che mặt, không đeo găng, tay áo không che bàn tay.
- **Bối cảnh:** mỗi người ký quay ≥2 setting (A/B) khác nhau về nền hoặc ánh sáng (ghi `background`, `setting`). Quần áo khác tông với nền; tránh nền hỗn loạn.
- **Ánh sáng:** đủ sáng, không ngược sáng mạnh.
- Có thể quay **ngay trong luồng đóng góp của app** (`RecordContributionPage`, MediaRecorder 1280×720, camera trước) để khớp tuyệt đối pipeline camera của app — **chưa kiểm** định dạng file xuất ra và nơi lưu; xác nhận với người làm FE/BE trước khi dùng.

## 4. Cấu trúc một clip
1. Bắt đầu đứng yên, **tay xuôi/đặt thoải mái ~1 giây** (đoạn nghỉ đầu).
2. **Làm đúng 1 sign, 1 lần**, tốc độ tự nhiên.
3. Hạ tay về tư thế nghỉ, giữ **~1 giây** (đoạn nghỉ cuối).
- Mỗi clip 1 sign; độ dài mong đợi 2–6 giây (công cụ kiểm tra cảnh báo ngoài [1,5; 8] giây).
- Quay clip riêng từng lần (đếm ngược 3-2-1 trước mỗi clip). Quay liền cả đợt rồi cắt sau chỉ dùng khi có công cụ cắt (chưa có).
- Thứ tự quay mỗi người: **xáo ngẫu nhiên** các sign (không quay xong sign này mới sang sign khác) để tránh trôi tư thế/ánh sáng gắn với sign.

## 5. Người ký và chất lượng nhãn
- Ưu tiên **người Điếc hoặc người ký thành thạo**; ghi cột phụ (ẩn danh) nếu có: nhóm (Điếc/CODA/thông dịch/học viên), vùng quen dùng. Người học mới dễ ký sai → nhãn nhiễu.
- **Người duyệt** (Điếc/thành thạo, không phải người ký của clip đó): xem **100% clip của đợt pilot**, về sau **≥10% ngẫu nhiên + 100% clip bị chấm nghi ngờ**; ghi `reviewer_ok = yes/no`. Clip `no` quay lại hoặc loại.
- Mã người ký **ẩn danh** `S01…`, không dùng tên thật trong tên file/nhãn.

## 6. Đặt tên và nhãn
- Thư mục: `<đợt>/<S01>/`; file: `S01_<slug-sign>_<A|B>_<NN>.mp4`; clip âm: `S01_idle_A_01.mp4`, `S01_oov-em_A_01.mp4`.
- `labels.csv` (UTF-8): xem [labels_template.csv](labels_template.csv). Cột bắt buộc để chạy `eval-independent`/`evals`: `filename,sign_name,signer,camera,background`; thêm `kind` (sign|negative), `neg_type` (idle|gesture|transition|oov), `setting`, `reviewer_ok`, `variant_note`. Clip âm để trống `sign_name`.
- Tên sign **đúng như `vocab_v1.csv`** (đúng dấu, NFC).

## 7. Chia dữ liệu (quy tắc cứng)
- Chia **theo người ký**, không theo clip. `check_recording.py` tạo `signer_split.csv` xác định theo mã hash: ≥2 người ký test, 1 val, còn lại train.
- **Khóa danh sách này trước khi xem kết quả.** Người ký test: không dùng để huấn luyện, chọn siêu tham số, hiệu chỉnh hay chọn ngưỡng. Val dùng cho các việc đó.
- Dữ liệu công khai (visign, KhangCN…) chỉ được dùng để **tiền huấn luyện**, không đưa vào test.

## 8. Kiểm tra sau mỗi đợt
```powershell
python recording/check_recording.py <thư-mục-đợt> [--vocab recording/vocab_v1.csv]
```
In ra các cổng: đủ người ký, mọi người ký đủ mọi sign, mỗi (người ký, sign) ≥8 clip, ≥24 clip âm/người, đã duyệt ≥95% và không có `no`, ≥2 setting/người, không lỗi nhãn; cảnh báo clip quá ngắn/dài (cần cv2). Chỉ khi **tất cả đạt** mới coi là đủ để huấn luyện + đánh giá. Đánh giá bằng `python -m signtext evals <thư-mục-test>` (ra top-1/precision/báo nhầm/ECE/cổng + `leaderboard.csv`).

## 9. Đồng ý và quyền riêng tư (mẫu — không phải tư vấn pháp lý)
Mỗi người ký ký **phiếu đồng ý bằng văn bản** trước khi quay, nêu rõ: (1) mục đích (huấn luyện/đánh giá mô hình nhận diện của SignBridge); (2) dữ liệu gồm video có khuôn mặt, kèm tùy chọn **"chỉ lưu landmark, xóa video"**; (3) ai được truy cập, lưu ở đâu, bao lâu; (4) quyền rút lại và yêu cầu xóa; (5) không công khai/chia sẻ ra ngoài nếu không có đồng ý riêng; (6) có/không đồng ý cho dùng trong sản phẩm thương mại; (7) người dưới 18 tuổi cần người giám hộ ký. Lưu video mã hóa, tách khỏi danh tính ký tên. Nên nhờ bộ phận pháp lý đối chiếu quy định bảo vệ dữ liệu cá nhân (ví dụ Nghị định 13/2023/NĐ-CP — tôi **chưa kiểm tra chi tiết**).

## 10. Việc cần chốt trước khi quay
1. Danh sách sign (sửa `include` trong `vocab_v1.csv`).
2. Số người ký và lịch; ai là người duyệt nhãn (Điếc/thành thạo).
3. Mẫu điện thoại và chiều máy khớp app; có quay qua luồng đóng góp của app không.
4. Mẫu phiếu đồng ý và nơi lưu trữ (kiểm tra pháp lý).
5. Các ngưỡng ◇ (6 người, 10 clip/ô, 24 clip âm, cổng pilot 60%/40%).

## 11. Danh sách kiểm tra ngày quay
- [ ] Phiếu đồng ý đã ký; mã `S0x` đã cấp.
- [ ] Máy: camera trước, 720p/30fps, tắt làm đẹp/zoom, đúng chiều; pin và dung lượng.
- [ ] Khung hình: đầu–hông, hai tay trong khung khi giơ cao; đo thử 1 clip rồi xem lại.
- [ ] Bối cảnh A xong (5 clip/sign + âm), nghỉ, đổi sang B (nền/ánh sáng khác).
- [ ] Thứ tự sign đã xáo; đã xem video catalog cho biến thể miền Nam.
- [ ] Ghi `labels.csv` ngay trong ngày; sao lưu; chạy `check_recording.py`.
