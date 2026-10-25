# Release Checklist (BE)

## Trước khi deploy
- [ ] Đã pull origin/main, không còn xung đột
- [ ] `python -m pytest -q` xanh (kèm test_api_surface)
- [ ] `alembic heads` = 1 head; `alembic check` sạch
- [ ] Migration cuối đã đọc lại bằng mắt (check constraint, đổi kiểu cột viết tay)
- [ ] CI GitHub Actions xanh trên Postgres
- [ ] `python -m ops.config_check` không có [LỖI]
- [ ] Không có bí mật trong Git (.env, key, dump)
- [ ] Leader đã duyệt: ERD mới, role QA, bỏ xác thực email, /auth/me -> /me, idempotency

## Deploy
- [ ] Backup DB trước khi migrate (`ops/backup.sh`)
- [ ] `alembic upgrade head`
- [ ] `python -m ops.apply_bucket_policy --apply` (CORS cho đúng domain FE)
- [ ] Khởi động uvicorn với `--no-access-log --proxy-headers`

## Sau deploy
- [ ] `python -m ops.smoke_test <url> --write` toàn PASS (staging)
- [ ] GET /config: mọi feature true, policyVersion đúng
- [ ] Upload thật từ FE: presign -> PUT -> complete -> status uploaded
- [ ] Log JSON có requestId, không có token hay URL ký
- [ ] FE xác nhận: Auth, Dictionary, Contribution, Reward (điểm lấy từ API), Learning, Feedback

## Bằng chứng nộp
- [ ] Output pytest, alembic current/heads/check
- [ ] Ảnh GitHub Actions xanh
- [ ] Output smoke_test, config_check
- [ ] restore_report_*.txt kết quả PASS
- [ ] Ảnh FE chạy bằng API thật (không dùng fallback demo)

## Rollback
- [ ] Giữ bản dump trước migrate; `alembic downgrade -1` chỉ khi đã thử trên staging
- [ ] Biết cách FE chuyển về dữ liệu demo nếu BE lỗi (cờ trong /config và /health)