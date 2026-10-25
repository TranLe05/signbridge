# Object Storage Contract

## Nguyên tắc
- Bucket private. Video không đi qua BE: FE PUT thẳng lên storage bằng presigned URL.
- Presigned PUT sống tối đa 15 phút (mặc định 10 phút).

## Luồng upload
1. POST /api/v1/contributions            -> status=draft
2. POST /api/v1/contributions/{id}/media/presign
   body (tùy chọn): { "contentType": "video/webm", "sizeBytes": 1234567 }
   trả: { uploadUrl, mediaId, objectKey, method: "PUT", headers: { "Content-Type": ... }, expiresIn }
3. PUT {uploadUrl} với đúng header trong `headers` (sai Content-Type -> storage từ chối)
4. POST /api/v1/contributions/{id}/media/complete   body (tùy chọn): { mediaId, sha256 }
   BE kiểm tra file tồn tại và size khớp -> status=uploaded

## Giới hạn
- contentType: video/mp4, video/webm, video/quicktime (đuôi ";codecs=..." được tự bỏ)
- Kích thước tối đa: MAX_UPLOAD_BYTES (mặc định 100 MB)

## Cấu trúc key
- raw/{contributionId}/{mediaId}.{ext}
- derived/{contributionId}/{mediaId}/{preprocessingVersion}/{filename}
- models/{modelVersion}/{filename}
- motions/{skeletonVersion}/{motionId}.glb
Từ key luôn truy ngược được contributionId.

## Mã lỗi
| HTTP | code | Khi nào |
|---|---|---|
| 422 | VALIDATION_ERROR | contentType hoặc sizeBytes không hợp lệ |
| 409 | INVALID_STATE | đã upload, không presign lại |
| 400 | UPLOAD_NOT_FOUND | gọi complete khi file chưa lên storage |
| 400 | UPLOAD_SIZE_MISMATCH | size thực khác size đã khai báo |
| 503 | SERVICE_UNAVAILABLE | storage không phản hồi |

## Truy vết dữ liệu
model_versions -> dataset_versions -> dataset_items -> contribution_media -> contributions -> users.
dataset_items lưu object_key và sha256 tại lúc freeze. Dataset đã freeze không thêm hoặc xóa item.

## Retention
RAW_RETENTION_DAYS=0 nghĩa là chưa tự xóa raw. Giá trị thật do Leader chốt.
Xóa raw sẽ làm dataset_items đã freeze trỏ tới file không còn.