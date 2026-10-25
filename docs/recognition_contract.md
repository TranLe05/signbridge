# Recognition Feedback Contract

## Endpoint
POST /api/v1/recognition/feedback   (cần đăng nhập, tối đa 60 lần/phút)

## Body
| Field | Bắt buộc | Ghi chú |
|---|---|---|
| predictionId | có | 1-100 ký tự, do FE/model sinh. (user, predictionId) là duy nhất |
| label | có | Nhãn model dự đoán. **Chờ Nghĩa chốt: sign.key hay gloss** |
| isCorrect | có | Người dùng xác nhận đúng hay sai |
| correctedLabel | không | Chỉ gửi khi isCorrect=false |
| confidence | không | 0 đến 1 |
| predictedSignId | không | UUID của sign, sai thì 404 |
| modelVersion | không | Chuỗi tự do, tối đa 50 ký tự. **Chờ Nghĩa chốt chuỗi thật** |
| preprocessingVersion | không | Chuỗi tự do, tối đa 50 ký tự |

## Kết quả
- Lần đầu: 201, `created: true`
- Gửi lại cùng predictionId: 200, `created: false`, dữ liệu được cập nhật (không tạo bản trùng)
- 422 khi: confidence ngoài [0,1], label rỗng, có correctedLabel mà isCorrect=true
- 404 khi predictedSignId không tồn tại

## Quy ước version
- modelVersion khớp tên artifact trong `models/{modelVersion}/...`
- preprocessingVersion khớp bảng `preprocessing_versions.version`
- Nhãn đổi khi huấn luyện lại thì thêm trường `labelSetVersion` (chờ xác nhận)