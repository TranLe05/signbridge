import requests

contribution_id = "4ead3d4c-ac4a-4b99-a7bb-7f2d3821801e"
base_url = "http://localhost:8000/api/v1"

# Sử dụng Access Token hợp lệ của bạn
token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjOGI0ODY5Zi1jNjE4LTQ0MjMtOTBhNC0wYmVmMDEzZThkYTIiLCJzaWQiOiIxZmQ0N2NiNy0zMjEwLTQzMzUtOGVhNi02Yjk5YzkwOWMxMDYiLCJ0eXAiOiJhY2Nlc3MiLCJpYXQiOjE3OTM5ODM4MDYsImV4cCI6MTc5Mzk4NTYwNn0.95EyIc33DmK7x3u4z-ZtemwmZhgfkVItk5xg6Hs1nco"

auth_headers = {
    "Authorization": f"Bearer {token}"
}

# Bước 0: Gửi xác nhận chấp nhận chính sách consent
print("0. Đang gửi xác nhận chính sách dữ liệu...")
consent_res = requests.post(
    f"{base_url}/contributions/{contribution_id}/consents",
    json={
        "policy_version": "2026-11-v1",
        "consents": [
            {"purpose": "storage", "granted": True},
            {"purpose": "qa_review", "granted": True}
        ]
    },
    headers=auth_headers
)
print("Consent Response:", consent_res.json())

# Bước 1: Xin Presigned URL
print("\n1. Đang xin Presigned URL...")
res = requests.post(
    f"{base_url}/contributions/{contribution_id}/media/presign", 
    json={"content_type": "video/mp4"},
    headers=auth_headers
)
presign_data = res.json()
print("Presign Response:", presign_data)

# SỬA Ở ĐÂY: Trích xuất upload_url từ bên trong gói "data" của envelope phản hồi
data_obj = presign_data.get("data", {})
upload_url = data_obj.get("uploadUrl")

# Bước 2: Upload trực tiếp lên Cloudflare R2 bằng uploadUrl
if upload_url:
    print("\n2. Đang upload file lên Cloudflare R2...")
    try:
        with open("sample_video.mp4", "rb") as f:
            upload_res = requests.put(
                upload_url, 
                headers={"Content-Type": "video/mp4"}, 
                data=f
            )
            print("Upload Status:", upload_res.status_code)
    except FileNotFoundError:
        print("LỖI: Không tìm thấy file sample_video.mp4 trong thư mục backend!")
        exit()
else:
    print("LỖI: Không lấy được uploadUrl từ phản hồi của server.")

# Bước 3: Xác nhận hoàn tất với backend
print("\n3. Đang báo cáo hoàn tất cho backend...")
complete_res = requests.post(
    f"{base_url}/contributions/{contribution_id}/media/complete",
    headers=auth_headers
)
print("Complete Response:", complete_res.json())