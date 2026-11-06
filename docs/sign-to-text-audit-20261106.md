# Kiểm tra sign-to-text và camera — 06/11/2026

Nguồn đối chiếu: main `9b70693b3f4f263132577196c540026dae7ee01c`. Không sửa BE, payment, DB hoặc model weights trong bản sửa này.

## Kết quả xác minh

- API công khai `/api/v1/health`: version `0.1.0+9411e4c`, status `ok`, database `up`. `/config` công bố các route hiện có; cờ nhận diện phản hồi không phải cam kết model nhận diện tốt.
- Browser mở được `/offline/camera` và tải danh sách **131 nhãn** từ model đang phục vụ. Các nhãn có Học, Bác sĩ, Trường học; **chưa có Tôi, Bạn, Đi, Tới, Xin chào**. Đã đối chiếu danh sách này với artifact model trong repo.
- Trình duyệt kiểm tra từ xa không có thiết bị camera và báo NotFoundError khi mở camera. Không dùng kết quả đó để kết luận camera người dùng hỏng; chưa xác nhận end-to-end trên camera điện thoại/webcam vật lý.
- Lệnh HTTP từ môi trường shell kiểm tra bị trả 403, trong khi browser vẫn mở app/API được. Các kết luận về API live ở trên dựa trên browser, không suy ra website bị sập từ lỗi mạng của shell.

## Hai lỗi FE đã xác định và sửa

1. Thẻ video trong màn camera mới mất class `camera-video`, trong khi CSS áp dụng gương nằm ở class này. Khôi phục class và đặt hướng xem theo camera thực: trước → gương, sau → không gương; thêm nút bật/tắt gương có aria-label và aria-pressed. Đổi camera sẽ reset override về mặc định phù hợp. Chỉ đổi CSS, MediaPipe vẫn đọc đúng video gốc, không đảo tọa độ hay tráo tay đưa vào model.
2. Luồng trước đây mở camera rồi chờ người dùng bấm thêm nút Play nhỏ để khởi động model. Màn mới tự khởi động nhận diện một lần khi video có frame đang phát; không tự khởi động lại sau khi người dùng chủ động dừng. Khi đổi stream sẽ tạo phiên mới. Có nút bắt đầu/thử lại hiển thị chữ và thời gian chờ tải model lần đầu dài hơn.

Bổ sung heartbeat khoảng một giây: số frame đã xử lý và trạng thái thấy thân trên/tay trái/tay phải. Khi model chưa đủ tin cậy, gợi ý ở mục riêng được ghi rõ chưa xác nhận, không được chuyển thành văn bản thành công. Heartbeat không tạo thêm ID hoặc đổi timestamp của kết quả đã nhận diện. Dừng/đổi camera/rời trang phải hủy phiên và đóng tracker, kể cả tracker tải xong muộn.

## Giới hạn AI còn tồn tại

Pipeline hiện là classifier ký hiệu riêng lẻ chạy trên thiết bị, không phải bộ dịch câu ký hiệu tự do. `frameFeat` cần pose/vai để chuẩn hóa; đưa riêng bàn tay sát camera có thể tạo vector thiếu dữ liệu ngay cả khi người dùng thấy tay trong preview.

Artifact vẫn `bl-logreg-1.0.0+ds-bbd24a7a`, preprocessing `pp1`, 131 lớp, `weightsSha256=8ac5749259a992b011e2b1effbb973b9375eedb7c7bda1f0606f115229e26d1e`. Ngưỡng accept 0.5, unknown 0.15 và smoothing 3 lần giữ nguyên. Không hạ ngưỡng để ép xuất nhãn hoặc thêm nhãn vào metadata khi chưa có weights tương ứng.

`ai-pipeline/runs/metrics.json` ghi holdout **13 clip**: LogReg **0/13**, KNN **1/13** top-1. Tập nhỏ này không đại diện một tỷ lệ chính xác chung, nhưng không đủ bằng chứng dùng model hiện tại ổn định cho người ký/camera mới. Bốn fixture landmark Câu hỏi/Bàn/họng/sưng trong repo cho xác suất toàn clip khoảng 0.99 và có chuyển động vượt ngưỡng idle; đó là fixture tương thích model, không phải đánh giá độc lập. Cần dữ liệu nhiều người ký/camera, hiệu chỉnh cửa sổ thời gian và đánh giá độc lập trước khi phát hành model nhận diện mới.

S3/VNPay không tham gia suy luận sign-to-text trên thiết bị. Thiếu các cấu hình đó làm các luồng upload/payment chưa sẵn sàng; thay `.env` BE không tự cải thiện classifier này.

## Kiểm chứng và bước sau deploy

- Test pipeline với đúng cấu trúc kết quả MediaPipe 1.1.1; xác nhận adapter truyền video gốc, báo tracking/heartbeat, hủy tracker đang tải và không phát sinh ID/timestamp nhận diện giả từ heartbeat.
- Test readiness: chỉ tự bắt đầu khi có frame đang phát, chạy một lần, hủy listener khi rời màn.
- Test camera trước/sau và override gương; test parser chấp nhận/copy diagnostics hợp lệ và từ chối frame count lỗi.
- Các test feature/model Python–TypeScript và checksum model cũ tiếp tục phải qua.
- Sau merge/deploy FE, thử trên camera thật: mở camera → thấy model đang tải → thấy bộ đếm frame tăng → kiểm tra thân trên và cả hai tay → thử từ có trong danh sách. Ghi lại trạng thái no_hand/idle/unknown/low_confidence nếu không ra nhãn để phân biệt tracking với chất lượng model.
- Những màn tài khoản/học/quản trị cần phiên đăng nhập thật; lần kiểm tra browser này không đăng nhập thay người dùng và không tạo giao dịch, tài khoản hoặc dữ liệu thử trên production.
