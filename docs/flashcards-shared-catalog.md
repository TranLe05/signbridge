# SignBridge — Flashcard dùng chung Dictionary (31/10/2026)

Thay đổi: Flashcard lấy ký hiệu từ catalog Dictionary, dùng motion khi có và video người thật khi chưa có motion hoặc trình phát 3D lỗi. Video được kiểm tra đúng UUID/key/vùng, nút đáp án chỉ mở sau khi media tải được. Đáp án và trạng thái ghi nhớ vẫn do BE lưu, không tự chấm ở FE.

Registry video chuẩn là backend/data/catalog_videos_south_ou2026.json, đang có 215 mục. npm run assets tự xuất bản đúng registry này sang đường dẫn Dictionary đang dùng; không duy trì danh sách Flashcard riêng. Không thay schema/ENV, không cần migration.

**Flashcard BE/FE đã deploy và người dùng xác nhận PASS. Trân đã xác nhận 10 motion dùng được; người dùng xác nhận vùng Miền Nam. Phần đăng ký motion vào DB chưa thực hiện; xem register-reviewed-motions.md.**


## Kiểm thử


- BE: 210 passed, 5 subtests passed trên SQLite cục bộ (gồm nguồn đủ 215 video, thẻ video-only, vùng/ID sai, ưu tiên motion, trả lời và lưu nhớ).
- FE: 5 tests mới PASS cho shared registry và adapter; TypeScript PASS, Vite production build PASS.
- Tương tác React/DOM: PASS loading/canplay/waiting/error/retry, ưu tiên motion, lỗi 3D và chuyển tay sang video, chặn khi không có media, nhãn không lộ đáp án.
- Registry Dictionary/BE bằng nhau từng byte.
- 36 lỗi lint cũ vẫn còn, không tăng sau thay đổi; không khẳng định toàn bộ lint đã PASS.
- Sau triển khai, người dùng xác nhận Flashcard PASS. Camera/GPU thật, thanh toán, đổi điểm và upload video đóng góp không được suy rộng từ xác nhận này.

## Triển khai
Cài backend trước (learning route/schema/media service và registry), restart release 18082, rồi git pull/build FE bằng ENV hiện có và triển khai dist. Hướng dẫn và script có trong gói SignBridge-Flashcards-20261031.zip. Không tự đánh dấu hoàn tất nghiệm thu hosting.

## ZIP Windows

Từ lần đóng gói tiếp theo, lưu ZIP trực tiếp ở `D:\`, ngoài thư mục repo `D:\signbridge`.
