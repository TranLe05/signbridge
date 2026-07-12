# RESTful API 

Tài liệu mô tả chi tiết danh sách các Endpoint RESTful API được phân chia theo từng nhóm chức năng trong hệ thống.

---

##  Mục Lục
1. [Quản Lý Người Dùng & Xác Thực (Auth & Users)](#1-quản-lý-người-dùng--xác-thực-auth--users)
2. [Từ Điển Ký Hiệu (Sign Dictionary)](#2-từ-điển-ký-hiệu-sign-dictionary)
3. [Quản Lý Truyền Thông & Dataset (Media & Dataset)](#3-quản-lý-truyền-thông--dataset-media--dataset)
4. [Trò Chuyện & Phiên Dịch (Conversations & Messages)](#4-trò-chuyện--phiên-dịch-conversations--messages)
5. [Học Tập Lặp Lại Ngắt Quãng - SM-2 (Flashcards)](#5-học-tập-lặp-lại-ngắt-quãng---sm-2-flashcards)
6. [Hệ Thống Khẩn Cấp (SOS System)](#6-hệ-thống-khẩn-cấp-sos-system)
7. [Hệ Thống Trợ Lý Ảo (AI Chatbot)](#7-hệ-thống-trợ-lý-ảo-ai-chatbot)

---

## 1. Quản Lý Người Dùng & Xác Thực (Auth & Users)

| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Đăng ký tài khoản mới |
| `POST` | `/api/auth/login` | Public | Đăng nhập hệ thống |
| `POST` | `/api/auth/logout` | User | Đăng xuất |
| `POST` | `/api/auth/refresh-token` | Public / User | Làm mới Access Token |
| `GET` | `/api/users/me` | User | Lấy thông tin cá nhân hiện tại |
| `PUT` | `/api/users/me` | User | Cập nhật thông tin cá nhân |
| `PATCH` | `/api/users/me/medical-info` | User | Cập nhật thông tin y tế (`medical_info`, `blood_type`) |
| `DELETE` | `/api/users/me` | User | Xóa / Vô hiệu hóa tài khoản cá nhân |
| `GET` | `/api/users/{id}` | **Admin** | Xem thông tin chi tiết một User |
| `GET` | `/api/users` | **Admin** | Lấy danh sách tất cả Users |

---

## 2. Từ Điển Ký Hiệu (Sign Dictionary)

### 2.1. Danh Mục (Categories)
| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/categories` | Public | Lấy danh sách danh mục |
| `GET` | `/api/categories/{id}` | Public | Lấy chi tiết một danh mục |
| `POST` | `/api/categories` | **Admin** | Tạo danh mục mới |
| `PUT` | `/api/categories/{id}` | **Admin** | Cập nhật danh mục |
| `DELETE` | `/api/categories/{id}` | **Admin** | Xóa danh mục |

### 2.2. Từ Vựng Ký Hiệu (Signs)
| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/signs` | Public | Lấy danh sách từ vựng |
| `GET` | `/api/signs/{id}` | Public | Xem chi tiết 1 từ vựng (kèm animation clips) |
| `GET` | `/api/signs/search` | Public | Tìm kiếm từ vựng theo Tiếng Việt (`?q=keyword`) |
| `POST` | `/api/signs` | **Admin** | Tạo từ vựng mới |
| `PUT` | `/api/signs/{id}` | **Admin** | Cập nhật từ vựng |
| `DELETE` | `/api/signs/{id}` | **Admin** | Xóa từ vựng |

### 2.3. Ánh Xạ Vùng Miền (Sign Mappings)
| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/sign-mappings` | Public | Lấy danh sách ánh xạ vùng miền |
| `GET` | `/api/sign-mappings/{sign_id}` | Public | Xem danh sách ánh xạ theo một `sign_id` cụ thể |
| `POST` | `/api/sign-mappings` | **Admin** | Tạo ánh xạ vùng miền mới |
| `PUT` | `/api/sign-mappings/{id}` | **Admin** | Cập nhật trạng thái / ghi chú ánh xạ |
| `DELETE` | `/api/sign-mappings/{id}` | **Admin** | Xóa ánh xạ |

---

## 3. Quản Lý Truyền Thông & Dataset (Media & Dataset)

### 3.1. Clip Animation Ký Hiệu
| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/signs/{sign_id}/clips` | Public | Lấy danh sách clip animation của 1 từ vựng |
| `POST` | `/api/signs/{sign_id}/clips` | **Admin** | Upload clip mới lên Cloudinary |
| `PUT` | `/api/clips/{id}` | **Admin** | Cập nhật thông tin clip |
| `DELETE` | `/api/clips/{id}` | **Admin** | Xóa clip |

### 3.2. Dataset Video Huấn Luyện AI
| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/dataset-videos` | User | Đóng góp video hỗ trợ huấn luyện AI |
| `GET` | `/api/dataset-videos` | **Admin** | Lấy danh sách dataset (Lọc theo `status`) |
| `GET` | `/api/dataset-videos/{id}` | **Admin** | Xem chi tiết video dataset |
| `PATCH` | `/api/dataset-videos/{id}/status` | **Admin** | Cập nhật trạng thái xử lý video |
| `DELETE` | `/api/dataset-videos/{id}` | **Admin** | Xóa video dataset |

---

## 4. Trò Chuyện & Phiên Dịch (Conversations & Messages)

### 4.1. Hội Thoại (Conversations)
| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/conversations` | User | Lấy danh sách hội thoại của người dùng |
| `POST` | `/api/conversations` | User | Tạo cuộc hội thoại mới |
| `GET` | `/api/conversations/{id}` | User | Xem chi tiết cuộc hội thoại |
| `PUT` | `/api/conversations/{id}` | User | Đổi tiêu đề cuộc hội thoại |
| `DELETE` | `/api/conversations/{id}` | User | Xóa cuộc hội thoại |

### 4.2. Tin Nhắn & Phân Rã Ký Hiệu (Messages & Signs)
| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/conversations/{id}/messages` | User | Lấy danh sách tin nhắn trong cuộc hội thoại |
| `POST` | `/api/conversations/{id}/messages` | User | Gửi tin nhắn mới (`text`/`sign`/`simplified`) |
| `GET` | `/api/messages/{id}` | User | Xem chi tiết 1 tin nhắn |
| `DELETE` | `/api/messages/{id}` | User | Xóa tin nhắn |
| `GET` | `/api/messages/{id}/signs` | User | Lấy danh sách từ ký hiệu đã phân rã từ tin nhắn |
| `POST` | `/api/messages/{id}/signs` | User | Thêm thủ công ánh xạ `message-sign` |

---

## 5. Học Tập Lặp Lại Ngắt Quãng - SM-2 (Flashcards)

| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/flashcards/due` | User | Lấy danh sách thẻ cần ôn tập hôm nay (`next_review <= now`) |
| `GET` | `/api/flashcards/progress` | User | Lấy toàn bộ tiến độ học tập của người dùng |
| `GET` | `/api/flashcards/progress/{sign_id}` | User | Xem tiến độ học của 1 từ cụ thể |
| `POST` | `/api/flashcards/review` | User | Ghi nhận 1 lượt ôn tập (Tính toán thuật toán SM-2) |
| `GET` | `/api/flashcards/reviews` | User | Xem lịch sử ôn tập (dùng cho phân tích/thống kê) |
| `GET` | `/api/flashcards/stats` | User | Lấy thống kê tổng quan về tiến độ học tập |

---

## 6. Hệ Thống Khẩn Cấp (SOS System)

### 6.1. Liên Hệ & Cấu Hình Khẩn Cấp
| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/sos/contacts` | User | Lấy danh sách liên hệ khẩn cấp |
| `POST` | `/api/sos/contacts` | User | Thêm mới người liên hệ khẩn cấp |
| `PUT` | `/api/sos/contacts/{id}` | User | Cập nhật người liên hệ (`tên`, `sđt`, `priority`, `is_active`) |
| `DELETE` | `/api/sos/contacts/{id}` | User | Xóa người liên hệ khẩn cấp |
| `GET` | `/api/sos/settings` | User | Lấy cấu hình cài đặt SOS của người dùng |
| `PUT` | `/api/sos/settings` | User | Cập nhật cài đặt (`hold_duration_sec`, `mẫu SMS`) |

### 6.2. Kích Hoạt & Nhật Ký Xử Lý Sự Cố (SOS Logs & Calls)
| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/sos/trigger` | User | Kích hoạt SOS (Tạo `SOS_LOGS` & bắt đầu quy trình gọi/gửi tin) |
| `GET` | `/api/sos/logs` | User | Xem lịch sử các sự cố SOS |
| `GET` | `/api/sos/logs/{id}` | User | Xem chi tiết 1 sự cố (kèm vị trí GPS, lượt gọi) |
| `PATCH` | `/api/sos/logs/{id}/status` | User | Cập nhật trạng thái sự cố (`resolved` / `cancelled`) |
| `POST` | `/api/sos/logs/{id}/location` | User | Cập nhật vị trí GPS thời gian thực trong khi xảy ra sự cố |
| `GET` | `/api/sos/logs/{id}/call-attempts` | User | Lấy danh sách các cuộc gọi tự động đã thực hiện |
| `POST` | `/api/sos/logs/{id}/call-attempts` | System/User | Ghi nhận 1 lượt gọi tự động mới |
| `PATCH` | `/api/call-attempts/{id}/status` | System/User | Cập nhật trạng thái cuộc gọi (`connected` / `no_answer`) |

---

## 7. Hệ Thống Trợ Lý Ảo (AI Chatbot)

| HTTP Method | Endpoint | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/chatbot/ask` | User | Gửi câu hỏi cho Chatbot (Kiểm tra Cache -> Gọi Gemini API nếu Cache miss) |
| `GET` | `/api/chatbot/cache` | **Admin** | Xem danh sách Cache theo từng domain |
| `POST` | `/api/chatbot/cache` | **Admin** | Thêm dữ liệu Cache thủ công |
| `PUT` | `/api/chatbot/cache/{id}` | **Admin** | Cập nhật dữ liệu Cache |
| `DELETE` | `/api/chatbot/cache/{id}` | **Admin** | Xóa dữ liệu Cache |