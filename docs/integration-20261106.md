# Hoàn thiện kết nối SignBridge — 2026-11-06

Base: main `5707fb55838173cd45d08ec939da0039a3d7fc52`. Bản này bổ sung luồng thật; không tự merge/deploy. Logic payment, giá gói, bảng giao dịch và migration cũ của BE được giữ nguyên.

## Các luồng đã bổ sung

| Chức năng | FE | BE / điều kiện vận hành |
|---|---|---|
| Đóng góp video | Lấy chính sách và vùng hỗ trợ thật; gửi có tiến độ/hủy/thử lại | Tạo contribution → consent → presign → PUT trực tiếp storage → complete có SHA-256 |
| Duyệt video QA | Hàng đợi, video riêng tư, chất lượng/nghĩa, biên nhận thật | Chặn tự duyệt; idempotency giữ cùng review và chỉ cộng điểm một lần |
| Quyền dữ liệu | Trang consent từng video; không tự bật training/commercial/motion | Thêm consent riêng `motion_publication`; rút quyền và ẩn motion trong cùng transaction |
| Admin video / motion | `/admin/motions`: lọc, xem video, duyệt, chọn vùng, xếp hàng, tiến độ, xem avatar, công bố/ẩn/thử lại | Job có lease, khóa đồng thời, retry; CPU worker riêng trích MediaPipe; không tự công bố |
| Danh mục motion | Ưu tiên `assetUrl` tải được thay vì object key `assetUri` | Motion đã duyệt được thêm thành phiên bản riêng; bản verified mới nhất ưu tiên trong cùng vùng; bản revoked ẩn khỏi từ điển/chuyển đổi/học |
| Doanh nghiệp | Tạo/tham gia tổ chức, danh sách/xóa thành viên, cập nhật số ghế | Dùng API membership hiện có; UI admin đọc tổ chức/hợp đồng và gọi API kích hoạt hợp đồng hiện có |
| Hợp đồng năm | Trang liên hệ riêng lấy email công bố từ BE | Giữ nguyên hợp đồng/giá/mode do BE trả; không tự tạo gói cá nhân năm |
| Chuyển đổi câu | QA/admin duyệt đề xuất tại `/review/translations`; hiển thị trạng thái quyền | Chỉ câu đã được người khác duyệt mới vào bảng reference; phiếu bầu không tự làm bản dịch chính thức; câu gần giống không tự áp dụng |
| Camera / offline | Danh sách nhãn model thực; `/offline` tải/checksum tài nguyên; `/offline/camera` dùng model trên thiết bị không cần đăng nhập | Cache chỉ tài nguyên công khai, không API/JWT/video camera. Chuyển cú pháp BE, học/lịch sử theo tài khoản và upload vẫn cần mạng |
| Mật khẩu | Đọc tài khoản bằng `/me` chính thức | SHA-256 có version trước bcrypt cho mật khẩu mới/reset, tránh cắt 72 byte; vẫn xác minh hash bcrypt cũ |
| Triển khai | Không thay file cPanel hoặc đổi proxy đang chạy | `python -m ops.deploy_preflight [--database]` kiểm tra cấu hình công khai, kể cả secret payment trống khi ENV=staging; không in secret hoặc thay cấu hình |

Các sửa trước trong main vẫn được giữ: phân biệt `tới`/`tôi`, cấu trúc `Tôi trường học đi`, nút đổi camera, hai chế độ văn bản, tag từ điển đóng/mở, nội suy motion/góc camera, học theo chủ đề và câu, các trang plans/checkout/subscription tách riêng.

## Video → motion

1. Người dùng chủ động ghi/chọn và gửi video, đồng ý lưu/QA. Consent công bố avatar là tùy chọn riêng, mặc định tắt. Video cũ chưa có consent này không đủ điều kiện xử lý/công bố.
2. QA/admin khác người đóng góp duyệt video. Admin chọn đúng vùng và xếp hàng tại trang quản trị.
3. Worker đọc object riêng tư, kiểm dung lượng/hash, trích tối đa 120 giây/1.800 frame, giới hạn 15fps, kiểm cấu trúc/tracking/tay; lưu pose gzip riêng tư. Không lấy video từ URL tùy ý và không tự huấn luyện model nhận diện.
4. Admin phải phát hết bản xem thử và xác nhận đúng tay/nghĩa/vùng trước khi công bố. Pose được thêm phiên bản riêng, không ghi đè tệp Tôi hoặc motion đang có.
5. Rút storage/QA/motion consent hủy job và ẩn asset ngay trong cùng transaction. URL ký đã cấp có thể còn dùng được đến khi hết hạn (tối đa 5 phút); không thể xóa dữ liệu người xem đã tải. `motions/jobs/` phải là prefix **private**, kể cả khi motion curated dùng CDN công khai.

Đã chạy extractor thực tế trên video `Tôi.mov` trong Drive: 45 frame / 3 giây / 15fps, đầy đủ world body; 83 lượt frame tay, 0 dấu hiệu đổi nhãn tay hoặc forward-fill, 0 cảnh báo validator. Đây là kiểm tra kỹ thuật trích pose, không phải xác nhận ngôn ngữ ký hiệu hay độ chính xác nhận diện.

### Chạy worker riêng

Không cài MediaPipe vào virtualenv web cPanel. CPU worker cần truy cập cùng DB và bucket riêng tư. Có Dockerfile tách môi trường và thư viện hệ điều hành:

```bash
docker build -f backend/ops/Dockerfile.motion-worker -t signbridge-motion-worker .
docker run --rm --name signbridge-motion-worker --memory=1g --cpus=2 \
  --env-file /duong-dan-rieng-tu/worker.env signbridge-motion-worker
```

`worker.env` chứa cấu hình DB/storage/JWT riêng, không commit. Nếu chạy không Docker: Python 3.12, `pip install -r backend/requirements-motion-worker.txt`, cài OS libraries tương ứng (`libgles2`, `libegl1`, `libglib2.0-0`, `libgl1`), rồi từ `backend/` chạy:

```bash
python -m ops.motion_worker --model ../android-app/public/models/holistic_landmarker.task
```

`--once` xử lý một job. Chỉ retry thủ công sau khi xem `errorCode`. Worker phải được vận hành liên tục/supervise trên máy xử lý; deploy API riêng chưa làm job tự chạy. Cần chính sách dọn output private bị hủy/orphan theo retention được thống nhất, không tự xóa video gốc trong bản này.

## Migration và cPanel

Migration mới `20261106motion` kế thừa head hiện tại `943c8a56f777`: thêm reviewed_translations, motion_jobs và purpose tùy chọn. Không sửa migration organizations/payment cũ.

1. Kiểm tra CI, lấy release mới đúng commit. Các ZIP ca4c443/fb62b56/0edcb8b đã gửi trước không chứa toàn bộ phần này.
2. Backup DB bằng `pg_dump`, bảo vệ bản backup và `.env`; giữ code, virtualenv và proxy 18083 hiện tại để rollback. Không chạy script deploy cũ với checksum/bundle cũ.
3. Tạo release riêng và virtualenv web từ `backend/requirements-deploy.txt`; giữ cấu hình/secrets do đội vận hành quản lý. `python -m ops.deploy_preflight` phải qua trước khi quyết định public cutover. Người phụ trách payment sửa cấu hình secret/merchant/return URL nếu gate báo thiếu; bản này không sửa payment BE.
4. Backup xong mới chạy `alembic upgrade head`, `alembic check`, `python -m ops.deploy_preflight --database` trong release mới. Staging ở port mới dự kiến 18084; kiểm `/health`, `/config`, đăng nhập, contribution/S3 CORS, QA, org, translate, học, rồi mới đổi proxy từ 18083. Lệnh cutover cụ thể phải dựa trên release/path mới và trạng thái máy chủ thực tế.
5. Rollback bằng code/proxy, **không tự chạy downgrade**. Downgrade migration mới chặn nếu đã có job/reference/consent để tránh mất dữ liệu; migration payment cũ còn lỗi downgrade đã nêu ở audit. Code rollback cần giữ hàm xác minh hash `bcrypt-sha256-v1$` vì các mật khẩu tạo/reset sau nâng cấp dùng format này. Hash bcrypt cũ vẫn được đọc; muốn bỏ giới hạn lịch sử trên tài khoản cũ cần người dùng reset mật khẩu.

Storage phải cho PUT từ origin FE chính xác và GET asset có CORS. Không cấp quyền public cho `contributions/` hoặc `motions/jobs/`. SMTP thực, Google OAuth origin/client, VNPAY và email liên hệ cần cấu hình thật; code không thể tự tạo credentials nhà cung cấp.

## Giới hạn cần dữ liệu/quyết định thực tế

- Model nhận diện vẫn là 131 lớp cũ; chưa có Tôi/Bạn/Đi/Tới/Xin chào. Holdout trong repo: LogReg 0/13, KNN 1/13. Không đổi nhãn/weights để giả hỗ trợ. Có pipeline huấn luyện/export/eval trong `ai-pipeline`; cần thêm video nhiều người ký/camera và đánh giá độc lập trước khi phát hành model mới. Trích motion thành công không phải huấn luyện nhận diện thành công.
- Không dùng LLM và không gửi văn bản tới nhà cung cấp AI. BE dùng rule + mẫu + reference do người duyệt xác nhận; câu chưa hỗ trợ được báo rõ, cần bổ sung/duyệt nội dung thay vì bịa cú pháp.
- Gói cá nhân năm chưa có trong catalog BE. Không tự thêm giá/đơn/payment theo yêu cầu giữ nguyên payment BE. Doanh nghiệp năm dùng quy trình hợp đồng hiện có.
- PWA/camera offline có luồng mới; native APK có sẵn chưa được rebuild/ký hoặc kiểm tra trên điện thoại. Không gọi APK đó là bản mới của PR này.
- Cần kiểm thử camera/micro permission, chuyển camera và avatar bằng thiết bị thật; unit/build/pose validator không thay thế kiểm thử tay nhìn trên trình duyệt.

## Kiểm chứng

Tests mới kiểm upload retry/không lộ auth sang storage, motion URL, tải/cache offline có hash/hủy, join/member API; BE kiểm QA permission/media/idempotency/điểm, job/lease/cancel/publish/withdraw, worker với storage/extractor giả, duyệt bản dịch và xóa dữ liệu, mật khẩu UTF-8 và deployment gate. CI BE còn chạy PostgreSQL migration upgrade + model drift check; CI FE chạy test/lint/build. Kết quả số lượng và trạng thái CI cuối cùng ghi trong PR.
