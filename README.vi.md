# SignBridge

[Mở ứng dụng đã triển khai](https://app.signbridge.id.vn/home) · [English](README.md)

SignBridge giúp người Điếc và người nghe học, luyện tập ngôn ngữ ký hiệu Việt Nam (VSL). Người học có thể tra một ký hiệu, ôn từ theo chủ đề rồi thực hành ký hiệu được hỗ trợ trước camera điện thoại. Nhóm khai thác dữ liệu ký hiệu từ **CLB Khiếm thính SOL** và phối hợp với CLB để đối chiếu cách gọi, động tác và trải nghiệm sử dụng.

**Dự án đã vào bán kết SVOU Startup 2026.** Tính đến ngày 17/11/2026, nhóm đã trình bày tại bán kết và đang chờ kết quả xét vào chung kết.

## Từ động tác đến kết quả nhận diện

| Thực hành trước camera | Xem và phản hồi kết quả |
| --- | --- |
| ![Màn hình hướng dẫn người học đưa phần thân trên vào khung camera](ai-pipeline/evidence/screens/C1_camera_running.jpg) | ![Màn hình trả về cụm từ Thể dục và cho phép xác nhận hoặc báo sai](ai-pipeline/evidence/screens/C1_result.jpg) |
| Giao diện hướng dẫn người học vào khung hình. Khi camera đã có khung hình để xử lý, ứng dụng bắt đầu nhận diện ngay trên thiết bị. | Trong ví dụ này, ứng dụng trả về cụm từ *Thể dục*. Người học có thể chuyển giữa tiếng Việt chuẩn và cách diễn đạt dễ hiểu, xác nhận kết quả hoặc thử ký hiệu tiếp theo. |

Hai ảnh được ghi lại trong một phiên thử nghiệm nguyên mẫu với ký hiệu riêng lẻ. Độ tin cậy trên màn hình chỉ áp dụng cho lần thử đó. Phạm vi nhận diện hiện giới hạn trong bộ từ vựng được hỗ trợ. Góc camera và mức độ nhìn thấy bàn tay có thể ảnh hưởng kết quả.

## Các luồng học tập

- **Từ điển và flashcard.** Tra cứu ký hiệu, ôn từ vựng và câu theo chủ đề. [Màn hình học theo chủ đề](android-app/src/features/flashcards/pages/TopicStudyPage.tsx)
- **Văn bản sang ký hiệu.** Nhập cụm từ tiếng Việt để xem chuỗi ký hiệu có dữ liệu và phần minh họa tương ứng. [Mã nguồn luồng chuyển đổi](android-app/src/features/text-to-sign)
- **Thực hành với camera.** MediaPipe trích xuất các điểm mốc chuyển động trên thiết bị. Bộ nhận diện dùng các đặc trưng này để đề xuất ký hiệu. [Màn hình camera](android-app/src/features/recognition/pages/SignToTextCameraPage.tsx) · [Quy trình và đánh giá mô hình](ai-pipeline/README.md)

## Thành viên và phân công

| Thành viên | Phần phụ trách |
| --- | --- |
| **Trịnh Thị Anh Thư** | Trưởng nhóm, phụ trách frontend và sản phẩm. Xây dựng các luồng học bằng React/TypeScript, tích hợp API, triển khai phía ứng dụng Android/PWA. Chủ trì kế hoạch kinh doanh và điều phối hồ sơ dự thi. |
| Lê Hoàng Bảo Trân | Chuyển động ký hiệu, ánh xạ động tác lên avatar và làm đầu mối kỹ thuật với SOL để rà soát động tác. |
| Nguyễn Triệu Duy | Backend FastAPI, kiến trúc dữ liệu, lưu trữ và hạ tầng triển khai. |
| Bùi Trọng Nghĩa | Dữ liệu nhận diện, xử lý điểm mốc chuyển động, đánh giá mô hình và tích hợp nhận diện ký hiệu thành văn bản. |

Một lỗi frontend cụ thể xuất hiện khi mở camera: giao diện đã hiển thị video nhưng bộ nhận diện chưa có khung hình để xử lý. Anh Thư đã điều chỉnh chiều hiển thị camera và thời điểm bắt đầu nhận diện. [Commit xử lý lỗi](https://github.com/thuttat/signbridge/commit/25d04569fad37c9a097dc9763960f0c23f9a9245)

## Mã nguồn và chạy frontend

[Ứng dụng học](android-app) dùng React, TypeScript, Vite và Capacitor. [Backend FastAPI](backend) quản lý dữ liệu nghiệp vụ và tham chiếu đến nội dung đa phương tiện. Phần [huấn luyện và đánh giá mô hình](ai-pipeline) và [website giới thiệu](website) nằm trong hai thư mục riêng.

Dùng Node.js 24 theo [cấu hình CI](.github/workflows/frontend-ci.yml). Trong `android-app/.env.local`, đặt `VITE_API_BASE_URL` bằng địa chỉ API có đuôi `/api/v1`, ví dụ `http://localhost:8000/api/v1` nếu chạy backend trên máy. Từ thư mục gốc của repo:

```sh
cd android-app
npm ci
npm run dev
```

Lần chạy đầu tiên cần mạng để tải mô hình MediaPipe. Các chức năng gọi API cần backend đang hoạt động và truy cập được nguồn media đã cấu hình. Trong `android-app/`, chạy `npm test`, `npm run lint` và `npm run build` để kiểm tra frontend.
