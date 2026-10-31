# Motion đã thu thập — 31/10/2026

Nguồn: https://drive.google.com/drive/folders/1RA7IXLGk0BbEOvRaHADqTQILy94ChWmq

Đã kiểm tra 16 bản pose JSON ở thư mục batch, retargeting package, JSON ghép câu và old-evidence. Bốn bản trùng hoàn toàn; hai bản cũ chỉ khác trường word (dữ liệu frame không đổi). Có 10 chuyển động riêng biệt, không tính avatar, demo HTML, notebook hay video evidence là motion mới.

| Ký hiệu | Frames | Thời lượng dữ liệu | Kỹ thuật |
| --- | ---: | ---: | --- |
| Ăn | 54 | 1.76 giây | PASS |
| Bác sĩ | 94 | 3.10 giây | PASS |
| Bạn | 73 | 2.40 giây | PASS |
| Đi | 72 | 2.37 giây | PASS |
| Đọc sách | 99 | 3.27 giây | PASS |
| Làm việc | 66 | 2.17 giây | PASS |
| Mua sắm | 71 | 2.33 giây | PASS |
| Tôi | 89 | 2.93 giây | PASS |
| Trường học | 96 | 3.17 giây | PASS |
| Xin chào | 64 | 2.10 giây | PASS |

Toàn bộ file qua parser parsePoseData hiện có, đúng số frame/thời gian tăng, landmark 33/21 và giá trị hữu hạn. Engine retargeting hiện có áp được mọi frame lên skeleton Harry với 50/50 bone được ánh xạ, không xuất hiện transform NaN/Infinity. Đây là kiểm tra dữ liệu và phép tính headless, chưa phải kiểm tra render hoặc xác nhận đúng ngôn ngữ ký hiệu. Xin chào có dữ liệu một tay ở các frame; không loại vì không thấy cả hai tay.

Đã giữ nguyên dữ liệu nguồn. File Tôi đã có trong repo; chín file còn lại được thêm cùng thư mục android-app/public/motion/retargeting. Manifest JSON cạnh báo cáo ghi nguồn, catalog key, chất lượng và trạng thái tích hợp.

Các nhãn khớp duy nhất với catalog Dictionary hiện có. Phương ngữ motion chưa được xác nhận; không lấy phương ngữ của video Dictionary để suy ra phương ngữ motion.

**Chưa áp dụng lên hosting hoặc DB đang chạy.** Cần đăng ký MotionAsset trong BE, nối media chung cho Flashcard, kiểm thử và triển khai theo dev/fe/TODO.md. Không sửa schema/ENV hay entitlement khi thu thập asset.

Flashcard đã được chốt yêu cầu: dùng chung catalog Dictionary; ưu tiên motion, chưa có motion thì video người thật; lỗi WebGL/motion có video phù hợp thì fallback video. Phải sửa cả bộ chọn deck BE đang lọc theo MotionAsset và trình phát/điều kiện mở đáp án FE.
