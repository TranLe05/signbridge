# Rà soát FE–BE SignBridge — 06/11/2026

## Phạm vi và mức kiểm chứng

Baseline: `main` tại `c3d9e51a938a9c74e43c6261d382cf5e2382b7e2`.
Đã đọc app React/Capacitor, FastAPI, các migration/test, pipeline AI, hợp đồng motion và tài liệu Drive bên dưới.
`website/` là landing page; app người dùng nằm ở `android-app/`. Không có ứng dụng admin riêng trong cây source này.

Phân biệt **đã đọc code**, **đã chạy test/build**, **đã chạy hệ thống thật**. Kết quả test trên SQLite và model parity không chứng minh nhận diện được signer mới hoặc giao dịch VNPay production thành công.

Bản https://app.signbridge.id.vn/home chuyển tới đăng nhập trong phiên kiểm tra. Đã xem màn `/register`: chỉ có họ tên/email/mật khẩu/Google, chưa có loại gói/chu kỳ. Chưa đăng nhập, tạo tài khoản, thanh toán hay thay đổi dữ liệu trên production. Không suy luận phiên bản triển khai từ giao diện đăng ký; các màn được bảo vệ chưa so sánh E2E.

## Trả lời từng yêu cầu

| Yêu cầu | Hiện trạng xác minh được | Thay đổi trong PR / phần còn thiếu |
| --- | --- | --- |
| 1. FE nối hết BE chưa? | **Chưa.** Upload đóng góp và review video có abstraction nhưng không được cấu hình trong `main.tsx`. BE có payment API nhưng FE cũ chỉ hiển thị chưa mở bán. Analytics chưa có dashboard. | PR nối các API học theo chủ đề, chế độ văn bản, chọn gói và trạng thái thanh toán. Upload/review vẫn là khoảng trống, xem bảng chức năng. |
| 2. Kiểm tra tuần tự | Đã chạy test và đọc đường gọi từng nhóm trong bảng tiếp theo. Có lỗi build camera và một test profile cấu hình sai giả định. | Sửa build; sửa test `userMode` để tự cấu hình giá trị mà test yêu cầu. Không đổi chính sách `ALLOWED_USER_MODES` của production. |
| 3. Sign→Text, camera và chuyển văn bản | Runtime có nối adapter on-device, không phải API suy luận BE. Icon đổi camera cũ bị ẩn khi không enumerate đủ hai thiết bị. Kết quả nhận diện bị thay bởi trạng thái idle/no-hand sau đó. Chế độ dễ hiểu là thay từ, khác cú pháp VSL. | Icon hiện khi camera bật, fallback `facingMode` khi không có đủ deviceId, khóa nếu không hỗ trợ. Hiển thị nhãn/thông báo camera; giữ kết quả đã nhận diện để xem lại. Thêm lựa chọn cú pháp VSL dùng BE bên cạnh tiếng Việt chuẩn, từ gốc và bản dễ hiểu. Chưa nghiệm thu camera thật/nhận diện câu liên tục. |
| 4. Text→Sign và nghĩa “trường” | `/translations/resolve` dùng QT1–QT5 + câu mẫu + một pattern hẹp; **không gọi LLM**. Bộ tra từ/motion riêng ở `/text-to-sign/sequence`. Parser từ chối “trường học”, “học sinh”, “phòng khám” khi nhầm động từ bên trong danh từ thành động từ thứ hai. | BE xử lý “trường” độc lập thành “Trường học” theo yêu cầu sản phẩm; ngữ cảnh đích đến như “Tôi đi trường” → “Tôi trường học đi”. Không thay “thị trường”, “chiến trường”, “hiệu trưởng”. Chấp nhận alias catalog đã quản lý. Các câu phức/tên riêng mơ hồ/câu ngoài rule vẫn có thể unsupported; không có AI dịch tổng quát. |
| 5. Tag từ điển chiếm chỗ | Tất cả category hiển thị dạng chip không giới hạn vùng. | Thu gọn mặc định bằng `details/summary`, luôn thấy chủ đề đang chọn, vùng danh sách khi mở có giới hạn chiều cao. |
| 6. Motion mượt và góc thấp | Đã có chuyển tiếp khoảng 180ms giữa hai ký hiệu liền kề. Player lấy `floor(time * fps)`, nên chưa nội suy trong clip. | Nội suy landmark theo thời điểm render, giữ thời lượng/thứ tự/frame gốc, không tạo tay từ dữ liệu thiếu; hạ camera tương ứng góc nhìn lên 4°. Chưa benchmark FPS hoặc nghiệm thu hình tay trên điện thoại; không khẳng định đã giải quyết rung dữ liệu, va chạm ngón hay biểu cảm mặt. |
| 7. Tự động video→motion, admin lọc/chuyển? | Có notebook trích pose trong Drive và CLI nhập pose (`ops/import_poses.py`, `register_reviewed_motions.py`). Pipeline nhận diện xuất đặc trưng 225 chiều, không phải toàn bộ motion avatar. Không có job/API/worker tự chuyển video upload thành pose và publish motion; không có admin UI chuyển đổi. | Chưa bổ sung worker tự động trong PR này. Queue QA hiện chỉ trả id/trạng thái, chưa có hợp đồng media review phù hợp UI FE. Có thể dùng CLI nhập các motion đã kiểm tra; QA accepted không tự tạo motion. |
| 8. Học/luyện theo chủ đề, xem từ/câu | Baseline chỉ một deck `all`. Media từ vựng đã hỗ trợ video và avatar. | Thêm `/learning/topics`, lọc category **trước** lấy limit; màn học từ vựng trước khi quiz; màn câu mẫu theo domain/chủ đề lấy từ dataset BE, phân trang và xem chuỗi video/motion. Câu thiếu từ/motion hiện phần thiếu, không gọi chuỗi rời rạc là bản ký hiệu câu hoàn chỉnh. |
| 9. Đăng ký cá nhân/doanh nghiệp, tháng/năm | Email đăng ký/đăng nhập/Google/quên và đặt lại mật khẩu có API. `CompleteProfilePage`, `VerifyEmailPage`, `OtpInput` rỗng và không có route; BE hiện tự xác minh email theo thiết kế. Payment cũ chỉ có `pro_1m`, `pro_3m`; FE không có checkout/return page. | Thêm loại tài khoản, chu kỳ, tên doanh nghiệp vào đăng ký và BE; bốn offer `personal_monthly/yearly`, `business_monthly/yearly`; trang gói lấy giá từ BE, checkout và `/payment-result` đọc trạng thái đơn từ BE. Mua gói khác với lưu lựa chọn. Chưa có workspace nhiều thành viên/seat management. Giá chưa được chốt nên mặc định không mở bán. |

## Đối chiếu lần lượt các nhóm chức năng

| Thứ tự | Chức năng | API / thành phần | Trạng thái và lỗi/giới hạn |
| --- | --- | --- | --- |
| 1 | Đăng ký, login, Google, refresh, logout | `auth.service.ts`, `/auth/*` | Đã nối; Google/SMTP thực cần cấu hình riêng, chưa gọi dịch vụ thật trong kiểm thử. Chọn gói được thêm trong PR. |
| 2 | Quên/đặt lại mật khẩu | `/auth/forgot-password`, `/auth/reset-password` | Đã nối; test SMTP được mock, không chứng minh email đến inbox thật. Không có bước OTP/xác minh email vì BE đang tự verify, không phải mất màn trong route. |
| 3 | Hồ sơ/vùng ký hiệu | `profile.api.ts`, `/me` | Tên/vùng đã nối. `userMode` bị BE khóa nếu cấu hình rỗng, FE chưa có lựa chọn này. Không nhầm userMode với accountType mới. |
| 4 | Từ điển/chi tiết | `catalog.service.ts`, `/categories`, `/signs`, `/motions` | Có tìm kiếm/lọc/phân trang và media; tag quá lớn đã thu gọn. Độ đầy đủ phụ thuộc catalog/manifest/asset thực. |
| 5 | Text→cú pháp ký hiệu | `translation.api.ts`, `/translations/resolve` | Đã nối BE, lưu lịch sử/proposal/vote. Rule giới hạn, bản góp ý không tự thành bản dịch chính thức. Compound nouns/ngữ cảnh trường được sửa. |
| 6 | Ghép chuỗi avatar/video | `/text-to-sign/sequence`, `sequence-media.service.ts`, `retargeting-sequence.adapter.ts` | Đã nối. Thiếu sign/motion vẫn có thể trả partial. Video fallback có thể cần CDN. Thay đổi nội suy và góc camera chưa có nghiệm thu người ký hiệu. |
| 7 | Camera/nhận diện | `main.tsx` → `onDeviceRecognitionAdapter` → MediaPipe + logistic regression | Có đường chạy, không có BE recognition inference endpoint. Cần WASM, holistic task, meta và weights. Chưa có independent signer E2E. Model accuracy là blocker chất lượng riêng. |
| 8 | Feedback nhận diện | `recognition.feedback.api.ts`, `/recognition/feedback` | Đã nối, có kiểm thử retry/owner. FE vẫn gửi `predictedSignId: null`: class AI dạng `S...` chưa được map thành catalog UUID trong đường chạy này. |
| 9 | Ghi/tải video đóng góp | `contribution.service.ts`, `/contributions`, presign/consent/complete | **P0 còn thiếu tích hợp:** `configureContributionUpload()` không có call site; màn submit không có adapter. BE có API, không có nghĩa FE upload hoạt động. |
| 10 | Lịch sử đóng góp | `contribution.history.adapter.ts`, `GET /contributions` | Đã nối. Chỉ hỗ trợ filter `all`; BE chưa có filter trạng thái. Không lọc cục bộ một trang vì sai phân trang. |
| 11 | Đánh giá video | `contribution.review.ts`, `/reviews/queue`, `POST /contributions/{id}/reviews` | **P0 chưa nối:** `configureContributionReviewAdapter()` không có call site. UI yêu cầu rating/meaning/videoUrl/idempotent receipt, BE schema hiện là accepted/rejected/reason và queue chưa trả mediaUrl. Endpoint BE yêu cầu role `qa`, không phải mọi tài khoản. |
| 12 | Điểm/đổi Reward Pro | `rewards.api.ts`, `rewards.redeem.api.ts`, `/rewards/*` | Có client và dialog gửi thật; timeout redeem được coi chưa xác nhận, không tự retry ghi trùng. Không gọi giao dịch điểm production. |
| 13 | Học, quiz, review, progress | `learning.api.ts`, `/learning/*` | Đã nối; PR thêm học theo chủ đề và câu mẫu. POST answers chưa idempotent nên lỗi mạng có thể yêu cầu bắt đầu phiên mới. `lastSession`/`dueCards` chưa có API tương ứng. |
| 14 | Quyền/gói/checkout | `/me/entitlements`, `/payment/*` | Entitlements có client trước PR; PR thêm checkout/return và bốn offer. Mock kiểm tra IPN không chứng minh cấu hình merchant thật. |
| 15 | Admin, analytics, conversion | `/translations/analytics`, QA endpoints, các CLI | Không có dashboard admin riêng, không có video→motion job API. Cần thực hiện như một phần việc BE/admin riêng, không phải bật một flag có sẵn. |
| 16 | Offline/PWA | `vite.config.ts`, `PwaUpdatePrompt.tsx` | App shell cache; không cache runtime API/model/video/motion. Offline không đảm bảo nhận diện hay học media hoạt động. Chỉ kiểm thử build, chưa thử vòng đời SW trên thiết bị thật. |

## Blocker chất lượng nhận diện

`ai-pipeline/runs/metrics.json` ở baseline ghi split `holdout-last-video`: 131 mẫu train, 1 val, 13 test. Logistic regression: accuracy 0.0 (0/13), KNN: 0.0769 (1/13). Đây là báo cáo có sẵn, **không phải benchmark mới của PR** và tập rất nhỏ. FE meta đang dùng `bl-logreg-1.0.0+ds-bbd24a7a`, 131 lớp.

Vì vậy không kết luận “camera lên nhưng không nhận diện” chỉ là thiếu nút FE. Cần owner AI bàn giao model/registry versioned và clip kiểm thử độc lập; thử 3–5 ký hiệu/signer thật, unknown/low confidence, FPS/latency. Không hạ threshold chỉ để hiện kết quả.

## Kiểm thử đã thực hiện

- FE cài theo `package-lock.json` bằng `npm ci`: 195 tests / 19 files PASS; lint PASS; production build PASS.
- BE full suite cuối cùng: 312 tests PASS, kèm 5 subtests PASS. Bộ 24 test tập trung (bao gồm migration) cũng PASS.
- Migration mới đã thử upgrade/downgrade trên SQLite, giữ tài khoản cũ và mặc định personal/monthly, không cấp Pro.
- Test kiểm tra nhận diện text modes không tạo history; school context; compound noun; topic counts/filter; câu mẫu phân trang; đăng ký gói; không cho tự patch paid entitlement; order ownership; chữ ký IPN; số tiền chính xác; callback trùng không cộng thêm quyền.
- Thêm CI FE để test/lint/build trên PR. Chưa có bằng chứng GitHub Actions hoàn tất cho commit này cho tới khi run thực sự kết thúc.
- Còn warning bundle FE lớn hơn 500kB. Không đo HAR/FPS nên chưa tối ưu chunk theo phỏng đoán.
- BE test ban đầu có một lỗi `test_user_mode_is_accepted_when_configured` vì test không cấu hình `ALLOWED_USER_MODES`; đã cho test tự đặt cấu hình bằng monkeypatch. Production mặc định vẫn giữ nguyên.

## Cách áp dụng và nghiệm thu

1. Review PR, backup DB và chạy `python -m alembic upgrade head` trong môi trường BE đã cấu hình. Migration mới: `20261106accountplans`, sau `f30e86156251`. Chưa chạy lên DB production/PostgreSQL staging.
2. Deploy BE có schema/API mới **trước hoặc cùng** FE. FE cần `VITE_API_BASE_URL` chứa prefix `/api/v1` và CORS đúng origin. Dùng `npm ci`, `npm run build`; bước assets chuẩn bị WASM/holistic task. Model/pose/GLB cũ được giữ nguyên.
3. Test login → Dictionary → thu/mở tag → Sign Detail/video/avatar → học từ theo chủ đề → quiz/progress → học câu mẫu. Test topic không có media, API lỗi, mạng chậm và session hết hạn.
4. Camera: Android Chrome, iOS Safari và desktop; quyền bị từ chối, đổi front/back, stop, rời trang khi đang load. Quay thực tế 3–5 ký hiệu trong model. Kiểm tra giữ kết quả sau idle/no-hand; so sánh tiếng Việt chuẩn/VSL/dễ hiểu và nội dung chưa hỗ trợ.
5. Motion: so sánh trước/sau với người biết VSL; tay gần mặt, chạm tay, thiếu landmark; clip lặp, seek, pause/replay, speed 0.5/1/1.5 và chuỗi có video hoặc từ thiếu. Đo FPS trên điện thoại; 4° là thay đổi code cần nghiệm thu góc nhìn.
6. Tạo tài khoản personal/business cho cả monthly/yearly; lưu và đọc lại preference. Google đi qua bước lưu preference sau sign-in. Tài khoản cũ vẫn đăng nhập và dùng Free.
7. Giá để trống sẽ hiển thị chưa công bố, nút mua tắt. Chỉ khi có giá đã chốt, đặt `PERSONAL_MONTHLY_PRICE`, `PERSONAL_YEARLY_PRICE`, `BUSINESS_MONTHLY_PRICE`, `BUSINESS_YEARLY_PRICE` (VND), thông tin VNPay và `SUBSCRIPTION_SALES_ENABLED=true`. Không dùng các mức giá thử nghiệm trong Drive như giá được duyệt. Thời hạn hiện quy định rõ 30/365 ngày; không tự động thu tiền/gia hạn.
8. Với VNPay sandbox, kiểm tra success/fail/pending, quay lại app khi chưa có IPN, callback lặp, sai chữ ký/số tiền và tài khoản khác truy cập order. Return URL không tự cấp quyền, chỉ BE IPN xác minh mới cấp. Business hiện là offer trên một tài khoản, chưa có cơ chế ghế/thành viên chung.

## Nguồn đã đối chiếu

- Repo baseline và các đường dẫn source ghi trong bảng trên.
- [Quy tắc QT1–QT5](https://docs.google.com/spreadsheets/d/1zoYzB6BTFGB_SPJdhzOeeqsFl7LRqg7E9VMysOqrEwU/edit?gid=1171126415), tab `Task_Trọng_Nghĩa`; BE giữ 1.497 cặp câu mẫu, các ví dụ có chỗ khác thứ tự QT. PR tiếp tục ưu tiên bảng quy tắc cho cấu trúc được hỗ trợ.
- [AI Sign→Text](https://docs.google.com/spreadsheets/d/1A8Irc6dYQ_-Ea-89v_1YWnjhtuAyG-7Cf4Uo4yyA6f8/edit?gid=6112111), tab `CHOT_MVP_06_11`: controlled recognition/model handoff còn PARTIAL, continuous recognition chưa nghiệm thu.
- [Motion TODO](https://docs.google.com/spreadsheets/d/1sDPyUhfdIfOINIaEP3GEmcUqwLjEb1_yjWHJdkpKAKo/edit): chất lượng/manifest còn PARTIAL, sentence blending chưa có nghiệm thu ngôn ngữ.
- [Motion KNOWN_LIMITATIONS.md](https://drive.google.com/file/d/1ydYpxAnLeTe0qY-jXSYMzbQd0CwGwP-4/view): chưa làm mượt từng frame; chưa đầy đủ va chạm ngón/IK/biểu cảm mặt.
- [Kịch bản thương mại hóa](https://docs.google.com/document/d/1rnCJh6Hava6CNSsckXIpyXE56bMEaTlTEnhbTpwcrGc/edit): giá B2C/B2B là test points, không phải bảng giá đã mở bán.

Chưa đọc mọi tài liệu trong toàn bộ Drive: đã duyệt thư mục chính và đọc những tài liệu trực tiếp liên quan phạm vi này. Không sử dụng tài liệu tài khoản/mật khẩu trong Drive để đăng nhập production.
