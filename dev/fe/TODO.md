# FE TODO và kiểm tra chức năng — 31/10/2026

Nguồn kiểm tra: `feature/fe-recognition-integration`, commit `15bb311`.
App được thao tác thật: https://app.signbridge.id.vn.
Tài khoản: tài khoản thử nghiệm hiện có. Không tạo giao dịch trả phí, không sửa điểm hoặc quyền trên server.

## Cần làm

- [ ] **FE-01 — P1: Màn hình chọn và đăng ký gói trả phí.**
  Hiện App.tsx chưa có route chọn gói/checkout/quản lý đăng ký/lịch sử thanh toán; Settings chỉ xem entitlement.
  Bổ sung so sánh quyền lợi, giá, chu kỳ, nút đăng ký; checkout và trạng thái chờ/thành công/thất bại/hủy/hết hạn; quản lý gói đang dùng, thời hạn, gia hạn/hủy theo chính sách, lịch sử đơn/giao dịch.
  Phụ thuộc BE cung cấp API gói, đơn hàng, thanh toán, subscription và entitlement. Giá và quyền phải lấy từ BE; không tự cấp Pro từ URL trả về.
  Nghiệm thu: người dùng đăng ký được gói, chỉ được cấp quyền sau xác nhận hợp lệ từ BE; tải lại trang vẫn đúng; thử lại không tạo đơn/trả tiền trùng.

- [ ] **FE-02 — P1: Kết nối gửi video đóng góp.**
  Xác nhận bằng source: contribution.service.ts khởi tạo configuration=null; main.tsx chưa gọi configureContributionUpload.
  Có màn quay và màn gửi nhưng chưa có adapter gửi thật. Cấu hình S3 ở BE không tự hoàn thành phần tích hợp FE.
  Nối policy/consent đúng phiên bản, tạo contribution, presign PUT, upload với tiến độ/hủy, xác nhận upload, receipt và thử lại cùng request ID.
  Phụ thuộc storage BE hoạt động, bucket/CORS/quyền truy cập và contract API.
  Nghiệm thu: video thử được gửi thật, có receipt và xuất hiện trong lịch sử; không gửi trùng, không báo thành công khi upload lỗi.

- [ ] **FE-03 — P1: Kết nối đánh giá video.**
  Tái hiện: từ Đóng góp dữ liệu > Đánh giá video, app báo “Chức năng đánh giá video hiện chưa sẵn sàng. Chưa thể tải video để bạn đánh giá.”
  Source: reviewAdapter=null và chưa được cấu hình trong main.tsx.
  Nối lấy task/gửi đánh giá/bỏ qua, ánh xạ contract và quyền; phân biệt chưa cấu hình, hết task, 403 và lỗi mạng.
  Nghiệm thu bằng tài khoản đúng quyền và video có consent phù hợp; không dùng tài khoản thường để kết luận endpoint QA lỗi.

- [ ] **FE-04 — P1, phối hợp BE/AI: Dữ liệu cho văn bản thành ký hiệu.**
  Tái hiện trên app: “Xin chào” = 0/1 thành phần sẵn sàng; “Cảm ơn” = 0/1; “Tôi cần giúp đỡ” = 1/4, chỉ “tôi” có motion, “cần/giúp/đỡ” chưa xác định token.
  Trình phát đúng khi chặn chuỗi thiếu, nhưng các câu gợi ý hiện không dùng được trọn vẹn.
  Đã thu thập 10 pose kỹ thuật hợp lệ từ Drive (9 asset mới và 1 asset Tôi đã có), xem docs/motion-library-20261031.json. Cần đăng ký đủ vào catalog BE theo key chuẩn để Dictionary, text-to-sign và Flashcard cùng thấy. Bổ sung ánh xạ từ/cụm từ; chỉ dẫn thành phần thiếu trước khi mở player.
  “Tôi” có 1/1 motion nhưng chưa xác minh phát 3D trên máy có WebGL.

- [ ] **FE-05 — P1: Hoàn thiện dữ liệu Flashcard và thông tin lịch ôn.**
  **BE/FE Flashcard đã deploy và người dùng xác nhận PASS.** Lịch ôn theo thời gian và lịch sử từng phiên vẫn còn thiếu API.
  Lỗi ban đầu chỉ có 1 thẻ đã sửa: deck chọn ký hiệu có motion hoặc video trong registry chung, 215 mục hiện tại và 10 câu mỗi phiên.
  learning.adapter.ts luôn trả dueCards=null và lastSession=null. Do đó “Chưa có lịch ôn đến hạn” và “Chưa có dữ liệu lần ôn gần nhất” chưa phản ánh một luồng lịch sử hoàn chỉnh.
  Nối dữ liệu lịch ôn/lần học gần nhất nếu BE hỗ trợ; nếu chưa có, hiển thị đúng trạng thái chưa hỗ trợ thay vì suy luận là không có lịch.
  **Yêu cầu đã chốt 31/10: Flashcard dùng chung nguồn Dictionary.**
  - BE /learning/deck bỏ điều kiện bắt buộc có MotionAsset; chọn ký hiệu có media dùng được trong catalog/media registry chung với Dictionary.
  - Giữ sign ID/key/region của Dictionary; không tạo bộ danh sách, ID hoặc dữ liệu thẻ độc lập. Nội dung chưa có motion vẫn được học bằng video người thật của Dictionary.
  - FE mở rộng question/adapter và media component để hỗ trợ motion hoặc video. Ưu tiên motion hợp lệ theo vùng; thiếu motion thì video; nếu WebGL/motion lỗi và có video phù hợp thì chuyển sang video.
  - Video dùng đúng mapping sign ID + key + region hiện có; không ghép bằng tên bỏ dấu vì có thể nhầm Bạn/Bàn/Bán.
  - Media đã tải và phát được mới mở đáp án; video lỗi/404 có thử lại hoặc bỏ qua rõ ràng, không tự chấm và không tính hoàn thành.
  - Trong bài trắc nghiệm, tên/aria-label của video không được để lộ đáp án; vẫn có controls, hỗ trợ bàn phím và trạng thái tải/lỗi.
  - Không hứa 215 thẻ chỉ từ tổng số mục: đếm ký hiệu có media thực sự hợp lệ. Danh sách đủ dữ liệu phải có khả năng tham gia vòng học, không chỉ một thẻ “Tôi”.
  - Nghiệm thu trả lời đúng/sai, tự đánh giá nhớ, kết quả, tiến độ sau reload; thẻ có motion, chỉ có video, không có media, và lỗi WebGL/mạng.

- [ ] **FE-06 — P1: Kết nối phản hồi nhận diện và ánh xạ ID AI/catalog.**
  Xác nhận bằng source: recognition.feedback.ts feedbackAdapter=null, không có nơi gọi configureRecognitionFeedbackAdapter.
  recognition.on-device.adapter.ts trả signId=null, chưa ánh xạ mã lớp AI sang UUID catalog BE.
  Chốt cách lưu/định danh kết quả nhận diện chạy trên thiết bị; nối phản hồi đúng/sai và corrected label với BE, chống gửi trùng.
  Nghiệm thu bằng kết quả nhận diện thật; kiểm tra mở chi tiết ký hiệu và gửi phản hồi được BE xác nhận.

- [ ] **FE-07 — P2: Nút Google ở trang đăng ký chưa kết nối.**
  Tái hiện: /register > “Tiếp tục với Google” chỉ hiện “Đăng ký Google chưa được kết nối.”
  Dùng luồng Google thật đã thống nhất với BE, xử lý tài khoản mới/cũ và lỗi; không để nút trông hoạt động nhưng chỉ báo chưa kết nối.
  Đăng nhập Google end-to-end chưa được xác minh trong lượt này; người dùng chọn chuyển sang tài khoản thường.

- [ ] **FE-08 — P2: Hoàn thiện lịch sử đóng góp.**
  Danh sách hiện tải được và hiển thị rỗng đúng cho tài khoản thử.
  Chưa có bộ lọc trạng thái/thống kê tổng hợp; adapter từ chối filter khác all. Chưa thể kiểm chứng lý do từ chối/điểm cho đóng góp đã kiểm định với tài khoản chưa có dữ liệu.
  Nối contract BE cho filter/count/rejection reason/reward; nghiệm thu phân trang bằng tài khoản có nhiều trạng thái.

- [ ] **FE-09 — P2: Làm rõ “Cập nhật gói”.**
  Hiện nút chỉ tải lại entitlement, không mở mua/nâng cấp. Đổi thành “Tải lại thông tin gói”; bổ sung CTA “Xem/Nâng cấp gói” khi FE-01 hoàn thành.

- [ ] **FE-10 — P2: Làm sạch lint.**
  Chạy ESLint 10.11.0 trên source kiểm tra: 36 errors, 0 warnings.
  Nhóm lỗi: set-state-in-effect 17, preserve-caught-error 14, refs 3, immutability 1, no-control-regex 1.
  Có cả SelectControl và entitlement code mới. Đây là lỗi kiểm tra chất lượng code, không đồng nghĩa cả 36 lỗi đều gây hỏng chức năng khi chạy.
  Sửa nguyên nhân và chạy lại với lockfile của dự án, không tắt toàn bộ rule để lấy PASS.

- [ ] **FE-11 — P3: Phiên bản ứng dụng.**
  Settings hiển thị 0.0.0 từ package.json. Đồng bộ số phiên bản phát hành để người kiểm thử biết bản đang dùng.

## Kết quả đã quan sát trực tiếp

| Chức năng | Kết quả và phạm vi |
| --- | --- |
| Đăng nhập email/mật khẩu | Thành công, vào /home và thấy tài khoản thử |
| Đăng xuất và trang bảo vệ | Đăng xuất trở về /login; mở lại /settings bị chuyển về đăng nhập |
| Từ điển | Tải 215 ký hiệu, 11 trang; chuyển sang trang 2 được |
| Lọc chủ đề | Số đếm trả 11 ký hiệu |
| Tìm kiếm không có kết quả | Có thông báo rỗng và cách xóa bộ lọc; xóa từ khóa phục hồi danh sách |
| Chi tiết ký hiệu 0 | Tải được; MP4 miền Nam readyState=4, duration khoảng 2,57 giây, không thấy media error |
| Văn bản thành ký hiệu | API trả kết quả; mức độ dữ liệu như FE-04 |
| Flashcard | Tải tổng quan, bắt đầu được phiên 1 câu; chặn trả lời khi chưa hiển thị được motion |
| Cài đặt cỡ chữ | Combobox mở/chọn được; Lớn cho preview 20px và giữ sau reload; đã khôi phục Mặc định |
| Tốc độ avatar | Combobox có 0.5×/1×/1.5×, Escape đóng được; chưa nghiệm thu tốc độ phát 3D |
| Entitlement | Free, Reward Pro chưa kích hoạt, 0 điểm; tải lại thông tin được |
| Điểm thưởng | API tải 0 điểm và mốc 50 điểm/30 ngày; chưa có giao dịch |
| Lịch sử đóng góp | Tải được trạng thái chưa có đóng góp; phân trang bị vô hiệu đúng |
| Đánh giá video | Không dùng được, xem FE-03 |
| Quay video | Màn hướng dẫn và preview mở được; chưa quay/gửi |
| Đăng ký thường | Form báo lỗi họ tên/email/mật khẩu trống; chưa tạo tài khoản mới |
| Quên mật khẩu | Mở được form; email trống bị chặn; chưa gửi email hoặc đổi mật khẩu |

## Kiểm thử tự động và giới hạn nghiệm thu

- Backend đúng nguồn commit 15bb311: pytest **202 passed**, 5 subtests passed trên SQLite cục bộ.
- Kiểm thử tương tác SelectControl và entitlement adapter: PASS keyboard/click/Escape, disabled/single option, API path, refresh 401, 403, invalid schema, abort, và không nâng Pro chỉ vì có nhiều điểm.
- Unit/integration test không chứng minh SMTP, S3 hoặc cổng thanh toán production hoạt động; các dịch vụ bên ngoài có mock trong test.
- Engine nhận diện Vitest chưa chạy được trong bản source audit ban đầu vì chưa mang theo public model meta/weights; không kết luận là model trên hosting bị thiếu.
- Trình duyệt kiểm tra báo WebGL disabled. Avatar/Flashcard 3D cần kiểm tra lại trên thiết bị có GPU/WebGL; không quy lỗi môi trường này thành lỗi trên máy người dùng.
- Màn Camera trả “Không tìm thấy camera đã chọn”; Settings báo quyền camera bị chặn. Chưa nghiệm thu hình ảnh thật, độ chính xác nhận diện, chuyển camera hay quay video.
- Tài khoản có 0 điểm và chưa có đóng góp: chưa thực hiện đổi Reward Pro thật hoặc luồng QA/cộng điểm; chưa xác minh hết hạn/gia hạn trên production.
- Chưa nghiệm thu thanh toán thực, PWA offline/cài đặt/cập nhật service worker, Android APK, iOS, mọi kích thước màn hình hoặc toàn bộ 215 video.
- Các mục chưa kiểm chứng phải được nghiệm thu riêng; không đánh dấu PASS toàn bộ dự án chỉ từ build hoặc bộ test cục bộ.

## Thứ tự thực hiện theo nguồn Drive mới

1. [x] **Thu thập và kiểm tra kỹ thuật motion:** 16 bản pose -> 10 chuyển động riêng biệt. Đã áp toàn bộ frame qua engine lên rig Harry 50/50 bones; giữ đủ 10 file trong repo (Tôi đã có sẵn, thêm 9 file). Nguồn và kết quả ở docs/motion-library-20261031.json.
2. [ ] **Đăng ký 9 motion còn thiếu, giữ nguyên bản Tôi mới hơn (code/gói local đã chuẩn bị, chưa ghi DB thật):** dùng key đã đối chiếu trong manifest, đăng ký/idempotent upsert MotionAsset và metadata đúng; kiểm tra không sinh ký hiệu hoặc motion trùng. Người dùng đã xác nhận rõ Miền Nam; importer khớp UUID/key/nhãn/vùng và checksum, preview mặc định, backup/transaction/idempotency. 227 tests BE PASS gồm 17 tests mới; áp dụng theo docs/register-reviewed-motions.md sau khi người dùng kiểm tra local và tự commit/push.
3. [x] **Code FE-05 dùng chung Dictionary:** BE chọn ký hiệu có motion hoặc video trong registry dùng chung, FE ưu tiên motion và fallback video khi thiếu/lỗi 3D. Registry 215 mục được đồng bộ vào manifest Dictionary khi build. 210 tests BE + 5 tests FE + kiểm tra tương tác media, TypeScript/build PASS. [x] BE/FE đã deploy và người dùng xác nhận PASS.
4. [ ] **Nghiệm thu tích hợp sau import:** so 10 motion với video nguồn, xem trên máy có WebGL; kiểm tra tay/ngón, nhãn, phương ngữ, chuyển cảnh và fallback video. Trân đã xác nhận cả 10 dùng được theo thông tin người dùng; vùng Miền Nam được người dùng xác nhận riêng. Chưa nghiệm thu sau khi đăng ký DB. Build/test, đóng gói assets và seed/import; sao lưu trước khi áp dụng lên hosting.

## Quy trình làm việc đã chốt

- Chuẩn bị bản sửa → người dùng áp dụng/kiểm tra local → người dùng tự commit/push → triển khai cPanel.
- Không tự cập nhật nhánh remote thay người dùng.
- ZIP mới tạo trên Windows lưu trực tiếp ở `D:\`, không lưu trong `D:\signbridge`.

- Sửa scope theo xác nhận mới: Tôi đang dùng là bản mới hơn. Chỉ đăng ký 9 motion khác; importer/installer không thay bản ghi hoặc file Tôi. Preview dự kiến 9 insert + 1 preserve; chạy lại 9 unchanged + 1 preserve.
