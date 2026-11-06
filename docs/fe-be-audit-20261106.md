# Kiểm tra FE–BE SignBridge — cập nhật sau PR #52

## Baseline và phạm vi

- Main đã đối chiếu: `1230a2931b85d21f6e245fd0625de872cd4ced67` (merge PR #52, backend payment/security).
- PR FE: #53, nhánh `fix/fe-be-audit-20261106`. Chỉ cập nhật nhánh, không merge và không deploy.
- Theo yêu cầu mới, **giữ nguyên toàn bộ payment BE của main**: payment API/schema/model/service, tổ chức/B2B, entitlements, auth/schema account, config, migration và test của BE.
- Đã bỏ khỏi diff migration `20261106accountplans`, các trường `accountType/billingCycle/organizationName/paidPlanId` tự thêm ở BE, các biến giá `SUBSCRIPTION_SALES_ENABLED/*_PRICE` và bản sửa IPN ở PR cũ.
- BE còn thay đổi của PR này chỉ gồm học theo chủ đề/câu mẫu, chuyển văn bản và test tương ứng. Đường deck/answers/reviews và kiểm tra Free/Pro mới được giữ theo main.

Đây là kiểm tra source, test/build và API smoke trên DB SQLite riêng. Chưa phải nghiệm thu signer/camera thật, thanh toán VNPay thật hoặc staging production. Bản app đang deploy chưa bị thay đổi. Trong lần đối chiếu trước, `/home` yêu cầu đăng nhập, chỉ xem được màn đăng ký công khai.

## Kết quả đối chiếu payment mới

FE đọc đúng hợp đồng `/payment/plans`: `id`, `kind`, `label`, `amount`, `days`, `seatLimit`, `selfServe`. Giá/nhãn/thời hạn lấy từ BE; không tự tạo offer hoặc suy quyền từ lựa chọn giao diện.

| Nhóm trên FE | Gói BE hiện có | Cách xử lý |
| --- | --- | --- |
| Cá nhân / tháng | `pro_1m` | Cho checkout bằng `planId` của BE. |
| Cá nhân / năm | Chưa có | Hiện chưa được cung cấp; không tạo gói/giá/checkout giả. |
| Doanh nghiệp / thí điểm | `b2b_pilot` | Người mua phải là owner của tổ chức; gửi `organizationId`. Ghi rõ số ngày/seat từ BE, không gọi là tự gia hạn hàng tháng. |
| Doanh nghiệp / năm | `b2b_annual`, `selfServe=false` | Hiện thông tin gói qua hợp đồng, không mở nút thanh toán trực tiếp. |

Đăng ký chỉ gửi email/password/displayName theo schema auth hiện tại. Lựa chọn loại gói/thời hạn đi qua đường dẫn `/plans?type=...&cycle=...` sau đăng nhập; **không còn PATCH các trường preference mà BE chưa hỗ trợ**. Tạo tổ chức là thao tác riêng do người dùng bấm, qua API có sẵn. Khi POST tạo tổ chức chưa xác nhận, phải GET lại trước khi cho thử tạo tiếp.

Trang thanh toán chỉ chuyển hướng tới host VNPay được kiểm tra; trang return gọi trạng thái đơn từ BE. Query string thành công không tự cấp Pro. Thành công đơn B2B không đòi `paidProUntil` cá nhân phải có giá trị. Parser quyền hỗ trợ `Organization Pro`/`organizationPro`; lỗi BE không bị biến thành tài khoản Free.

## Hai lỗi BE cần owner xử lý — đã tái hiện, chưa sửa

Các kiểm thử hiện có PASS nhưng chưa bao phủ đủ hai đường này. Smoke dưới đây chạy local với code payment/auth/me **giữ nguyên main**, dùng tài khoản/DB thử riêng, không gọi gateway và không sửa dữ liệu production.

### BE-P0-01: `GET /api/v1/me/entitlements` trả 500

- Đăng ký và đăng nhập tài khoản bình thường, gửi Bearer token tới endpoint.
- Kết quả: HTTP 500, code `INTERNAL_ERROR`.
- Stack trace: `backend/app/api/v1/me.py`, `get_entitlements`, truy cập `current_user.contribution_points`.
- Nguyên nhân source: model `User` không có thuộc tính `contribution_points`; số dư đang nằm trong `PointLedger`.
- Ảnh hưởng: panel quyền sử dụng và nơi dùng `/me/entitlements` không đọc được gói/điểm.
- Không thay file này trong PR #53. Owner BE cần xác định nguồn số dư chuẩn và thêm test gọi API có auth, không chỉ test hàm dựng summary.

### BE-P1-02: `/me` báo Free cho tài khoản còn hạn Paid Pro

- Trong DB test, đặt `paid_pro_until = now_utc() + timedelta(days=3)` cho tài khoản đã đăng nhập.
- Gọi `GET /api/v1/me`: HTTP 200 nhưng `data.user.isPro=false` và không có nguồn Pro phù hợp.
- `auth_service.to_summary(user, db=None)` khởi tạo `is_pro=False`; những call site đang gọi không truyền db. Không thay auth service hoặc tính quyền thay BE tại FE.
- Ảnh hưởng: người dùng có thể thấy trạng thái không nhất quán giữa hồ sơ và quyền học. Owner BE cần rà login/refresh/me và quyền từ tổ chức.

**Hai lỗi này cần được BE xác nhận/sửa trước khi nghiệm thu trọn luồng quyền sử dụng/thanh toán.** CI xanh không phủ nhận kết quả smoke 500/isPro sai. PR FE xử lý lỗi rõ ràng và không giả lập quyền để che vấn đề.

## Rà soát theo yêu cầu ban đầu

| Mục | Hiện trạng và thay đổi |
| --- | --- |
| FE đã nối hết BE? | Chưa. Upload contribution và review video vẫn chưa cấu hình adapter trong `main.tsx`. Payment FE đã chuyển sang hợp đồng mới. Analytics, quản lý thành viên/admin còn thiếu UI đầy đủ. |
| Camera Sign→Text | Sửa lỗi TypeScript chặn build; hiện icon đổi camera, fallback facingMode nếu thiếu enumerate deviceId; hiển thị thông báo/nhãn camera và giữ kết quả đã nhận diện sau idle/no-hand. Cần test front/back thật trên Android/iOS. |
| Văn bản thường / VSL | Thêm lựa chọn VSL qua `/translations/text-modes`, không lưu lịch sử chỉ vì mở kết quả. Bản tiếng Việt dễ hiểu vẫn là chế độ riêng; không đánh đồng thay từ dễ hiểu với cú pháp VSL. |
| Text→Sign / “trường” | BE dùng QT1–QT5 + cặp câu mẫu và pattern hẹp, không gọi LLM. Xử lý shorthand “trường”, “Tôi đi trường”; không sửa “thị trường”, “chiến trường”, “hiệu trưởng”. Sửa parser danh từ ghép chứa động từ như “trường học”, “học sinh”, “phòng khám”. Câu phức/đa nghĩa ngoài rule vẫn có thể unsupported. |
| Tag từ điển | Thu gọn bằng details/summary, luôn hiển thị chủ đề chọn; vùng tag khi mở giới hạn chiều cao. |
| Motion | Nội suy giữa các frame theo thời điểm render, giữ thời lượng/source, không bịa hand tracking thiếu. Hạ góc nhìn lên nhẹ 4°. Chưa đo FPS/so sánh tay với người biết VSL trên thiết bị thật. |
| Video→motion/admin | Có notebook trích xuất và CLI nhập pose; chưa có worker/API tự chuyển video upload rồi publish motion. QA accepted không tự tạo motion. Queue review và UI FE chưa có hợp đồng tích hợp hoàn chỉnh. |
| Học/luyện theo chủ đề | Thêm topics, màn học từ trước quiz và câu mẫu theo domain/topic. Danh sách từ dùng kiểm tra access của BE mới, hiển thị khóa Pro; giữ nguyên kiểm tra deck/answers/reviews. Câu mẫu là minh họa dịch/tra cứu, không cấp quyền khóa học Pro hoặc thay đổi tiến độ. |
| Đăng ký và gói | Gửi schema auth hiện tại, chuyển lựa chọn FE tới trang gói; đọc giá/quyền/mode bán từ BE. Không còn migration/schema/config gói riêng của PR cũ. Cá nhân năm chưa có; doanh nghiệp năm qua hợp đồng. |

## Kiểm tra lần lượt các luồng

| Luồng | Mức kiểm chứng / giới hạn |
| --- | --- |
| Register → Login/Google → Refresh/Logout | Auth giữ theo main. FE không gửi trường gói ngoài schema. Google/SMTP thật chưa nghiệm thu. |
| Forgot/Reset password | Có client/API và test hiện có. Không có bước OTP/verify email đang hoạt động; BE tự verify theo thiết kế hiện tại. |
| Profile | Tên/vùng có client/API. `userMode` phụ thuộc cấu hình BE. Trạng thái Pro của `/me` có lỗi BE-P1-02. |
| Dictionary → Sign detail → Video/avatar | Có gọi catalog, phân trang/lọc; tag thu gọn. Media thật phụ thuộc CDN/manifest. |
| Text → VSL → Sequence | Có API history/rule/proposal/vote và sequence. Từ/motion thiếu báo partial; không nhận là ký hiệu câu hoàn chỉnh. |
| Camera → Model → Result → Feedback | Adapter on-device có đường chạy; feedback gửi thật. Class AI `S...` chưa được map thành UUID catalog trong runtime, `predictedSignId` vẫn null. |
| Learning topics → Study → Quiz → Progress | Tôn trọng Free/Pro do BE quyết định. Không đổi access service, entitlements hoặc cấu hình danh mục miễn phí. POST answers cũ chưa idempotent nên timeout không tự gửi trùng. |
| Sentence study | Chọn domain/topic, phân trang, xem phần video/motion có sẵn, báo phần thiếu. Không bịa motion cho từ chưa có. |
| Plans → Org → Checkout → Return | FE contract tests kiểm tra kind/selfServe/organizationId, host redirect, pending/success B2B và parser Organization Pro. Chưa giao dịch VNPay thật. `/me/entitlements` còn lỗi BE-P0-01. |
| Contribution upload / QA | Chưa có call site configure adapter. BE queue chỉ có id/trạng thái, chưa đáp ứng rating/meaning/videoUrl/idempotent receipt của UI. Cần gói tích hợp riêng. |
| Rewards | Có client đổi điểm; lỗi mạng coi là chưa xác nhận, không tự retry ghi trùng. Panel điểm phụ thuộc BE-P0-01. |
| PWA/offline | App shell được build precache; API/model/video/motion không có runtime cache đảm bảo offline. Chưa thử vòng đời SW trên thiết bị thật. |

## Model Sign→Text còn là blocker riêng

Báo cáo có sẵn ở `ai-pipeline/runs/metrics.json`: holdout 13 video, logistic 0/13, KNN 1/13; tập train 131, val 1. FE meta dùng `bl-logreg-1.0.0+ds-bbd24a7a` với 131 lớp. Đây là số liệu cũ trong repo, không phải benchmark mới. Không thay/train model và không hạ threshold chỉ để hiện kết quả.

Cần owner AI bàn giao model/registry và 3–5 ký hiệu với signer độc lập để kiểm tra unknown/low-confidence, FPS/latency và độ đúng. Camera lên hoặc test parity PASS chưa đủ để nói nhận diện đã ổn định. Retargeting còn hạn chế ngón tay/IK/biểu cảm mặt theo tài liệu motion.

## Kiểm thử và cách review

- FE: 202 tests / 20 files PASS theo lockfile; lint và production build PASS. Có test hợp đồng payment BE mới và lỗi server, không đổi giá/logic BE để làm test PASS.
- BE: full suite trên SQLite sau khi hợp nhất cập nhật main: 323 tests và 5 subtests PASS. Test mới chỉ cho translation/learning; test payment/B2B của main giữ nguyên.
- Smoke riêng phát hiện BE-P0-01 và BE-P1-02 như trên. Không đưa test cố ý FAIL vào CI rồi sửa payment BE ngoài phạm vi.
- Diff cuối phải không chứa payment/auth/org/entitlements/config/schema/migration/test payment của BE.
- Migration tổ chức của PR #52 thuộc phía BE; PR FE không còn thêm migration. Deploy BE API mới trước/cùng FE.
- Trước phát hành: nghiệm thu camera, tay/góc nhìn/FPS, partial media, session hết hạn, VNPay sandbox và trạng thái gói sau callback. Chưa dùng unit tests làm bằng chứng E2E production.

## Nguồn đối chiếu

- Main `1230a2931b85d21f6e245fd0625de872cd4ced67`, đặc biệt `/payment/plans`, schemas payment/organization, access, learning và auth/me.
- [QT1–QT5 và cặp câu mẫu](https://docs.google.com/spreadsheets/d/1zoYzB6BTFGB_SPJdhzOeeqsFl7LRqg7E9VMysOqrEwU/edit?gid=1171126415).
- [AI Sign→Text](https://docs.google.com/spreadsheets/d/1A8Irc6dYQ_-Ea-89v_1YWnjhtuAyG-7Cf4Uo4yyA6f8/edit?gid=6112111), `CHOT_MVP_06_11`.
- [Motion TODO](https://docs.google.com/spreadsheets/d/1sDPyUhfdIfOINIaEP3GEmcUqwLjEb1_yjWHJdkpKAKo/edit), [hạn chế retargeting](https://drive.google.com/file/d/1ydYpxAnLeTe0qY-jXSYMzbQd0CwGwP-4/view).

Chỉ đọc các tài liệu liên quan phạm vi kiểm tra; không dùng tài liệu tài khoản/mật khẩu trong Drive để đăng nhập production.
