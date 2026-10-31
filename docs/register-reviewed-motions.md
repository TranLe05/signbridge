# SignBridge — đăng ký 9 motion Miền Nam, giữ nguyên Tôi (31/10/2026)

Gói này chuẩn bị importer cho 9 motion còn thiếu, giữ nguyên bản Tôi đang dùng vì người dùng xác nhận đó là bản mới hơn. Người dùng đã xác nhận vùng Miền Nam. Chưa chạy import trên DB của người dùng; không có commit/push tự động.

## 1. Áp dụng và kiểm tra trên Windows trước

Lưu ZIP tải về trực tiếp tại D:\SignBridge-Motions-South-20261031.zip.

Trong PowerShell:

```powershell
Expand-Archive -LiteralPath 'D:\SignBridge-Motions-South-20261031.zip' -DestinationPath 'D:\' -Force

& 'D:\signbridge-motions-south-20261031\Apply-Motions.ps1'
& 'D:\signbridge-motions-south-20261031\Test-Motions.ps1'
```

Apply-Motions.ps1 kiểm tra toàn bộ baseline trước khi sửa và sao lưu file cũ ngoài repo. Chỉ áp source, không sửa DB và không commit/push.
Nếu cảnh báo script tải từ Internet, chọn Run once khi đã kiểm tra gói. Không cần đổi ExecutionPolicy.

Test-Motions.ps1 dùng SQLite tạm riêng và khôi phục biến môi trường sau khi chạy; không dùng DATABASE_URL thật của ứng dụng. Có 17 tests mới. Cần môi trường Python BE có các dependency hiện có và pytest; script ưu tiên backend\.venv hoặc repo\.venv rồi mới Python hệ thống. Nếu thiếu pytest, cài vào đúng môi trường BE đó rồi chạy lại; không thay interpreter tùy tiện.

Sau khi test PASS có thể build FE để kiểm tra hồi quy bằng ENV hiện có, nhưng lần này không có thay đổi giao diện FE. Gói chỉ chứa 9 file pose bổ sung. Không kèm/không ghi đè toi_pose.json và không cập nhật bản ghi Tôi.

## 2. Em tự commit/push sau khi kiểm tra local

```powershell
& {
    $ErrorActionPreference = 'Stop'
    Set-Location 'D:\signbridge'
    $sbPaths = @(
        'backend/app/scripts/register_reviewed_motions.py'
        'backend/data/reviewed_motions_20261031.json'
        'backend/tests/test_register_reviewed_motions.py'
        'docs/register-reviewed-motions.md'
        'docs/motion-library-20261031.json'
        'docs/motion-library-20261031.md'
        'docs/flashcards-shared-catalog.md'
        'dev/fe/TODO.md'
    )
    $sbBranch = git branch --show-current
    if ($LASTEXITCODE -ne 0 -or $sbBranch -ne 'feature/fe-recognition-integration') { throw 'Sai nhánh.' }
    git add -- $sbPaths
    if ($LASTEXITCODE -ne 0) { throw 'Git add thất bại.' }
    git diff --cached --check -- $sbPaths
    if ($LASTEXITCODE -ne 0) { throw 'Diff còn lỗi.' }
    git --no-pager diff --cached --stat -- $sbPaths
    git diff --cached --quiet -- $sbPaths
    $sbDiff = $LASTEXITCODE
    if ($sbDiff -eq 1) {
        git commit --only -m "feat: register reviewed South-region motions with safe preview and import" -- $sbPaths
        if ($LASTEXITCODE -ne 0) { throw 'Commit thất bại.' }
    } elseif ($sbDiff -ne 0) { throw 'Không kiểm tra được diff.' }
    git push origin feature/fe-recognition-integration
    if ($LASTEXITCODE -ne 0) { throw 'Push thất bại; không force push.' }
    git status --short --branch
}
```

## 3. Chỉ sau local PASS và em tự push: cPanel

Upload nguyên ZIP source này vào Home cPanel (không phải public_html). Dùng Terminal giải nén để tránh nhầm thư mục lồng/chữ hoa:

```bash
/home/wphakgyv/signbridge-backend-release-20261027/.venv/bin/python \
  -m zipfile -e "$HOME/SignBridge-Motions-South-20261031.zip" "$HOME"

/home/wphakgyv/signbridge-backend-release-20261027/.venv/bin/python \
  "$HOME/signbridge-motions-south-20261031/Install-Server.py" --check-only
```

Nếu PASS, cài importer/manifest và bổ sung file pose còn thiếu:

```bash
/home/wphakgyv/signbridge-backend-release-20261027/.venv/bin/python \
  "$HOME/signbridge-motions-south-20261031/Install-Server.py" --install
```

Install-Server.py không ghi DB, không restart, không thay index.html/.htaccess/videos. Nếu asset hoặc importer hiện tại khác checksum đã rà soát thì dừng, không tự ghi đè. File đã giống bản đã duyệt thì giữ nguyên.

## 4. Xem trước mapping trên DB thật, chưa ghi

```bash
cd "$HOME/signbridge-backend-release-20261027"
./.venv/bin/python -m app.scripts.register_reviewed_motions \
  --assets-root "$HOME/app.signbridge.id.vn" --dry-run --check-assets
```

Phải hiện đủ 10 mục kế hoạch, gồm Tôi có action preserve. Chỉ 9 asset bổ sung được kiểm tra checksum web. Dự kiến 9 insert + 1 preserve; nếu 9 motion đã tồn tại đúng thì action là unchanged. Bản Tôi hiện có được giữ nguyên ID, URI, phiên bản, metadata và timestamps. Importer không tự tạo Sign/alias, không đổi ID catalog, không xóa motion khác. Nếu URL đã thuộc sign khác hoặc tồn tại motion miền Nam khác, dừng để đối chiếu, không bypass.

## 5. Ghi DB khi xem trước đúng

```bash
./.venv/bin/python -m app.scripts.register_reviewed_motions \
  --assets-root "$HOME/app.signbridge.id.vn" --apply
```

--apply luôn kiểm tra lại đủ URL HTTPS trước khi ghi, tạo backup JSON các bản ghi cũ ở ~/signbridge-backups, rồi ghi trong một transaction. Lỗi giữa chừng rollback toàn bộ. Chạy lại phải báo 9 unchanged + 1 preserve, không sinh trùng. PostgreSQL dùng advisory transaction lock; UUID mới được xác định ổn định. Không cập nhật Tôi. Nếu không tìm thấy motion Tôi hiện có phù hợp miền Nam thì dừng, không lấy bản cũ trong batch thay thế.

Không cần restart API vì chỉ thêm/cập nhật dữ liệu mà các endpoint đọc lại theo request. Không có migration/schema/ENV thay đổi. Các runtime đang mở nên tải lại trang.

## 6. Nghiệm thu

- Dictionary: từng ký hiệu có motion miền Nam, asset đúng, thử chuyển avatar/video.
- Văn bản → ký hiệu: thử riêng Xin chào, Bạn, Tôi, Ăn, Đi, Bác sĩ, Đọc sách, Làm việc, Mua sắm, Trường học. Không hứa câu ngoài 10 từ/cụm này tự có đủ motion.
- Flashcard: thẻ tương ứng ưu tiên motion, video fallback vẫn hoạt động khi WebGL/motion lỗi. Tổng catalog không tăng vì không tạo thêm Sign.
- Không tự coi Cảm ơn/cần/giúp/đỡ là đã có motion vì không nằm trong bộ này.
- Xác nhận số MotionAsset đúng và chạy lại --dry-run để thấy unchanged.

## Kết quả kiểm thử gói

- 227 tests BE PASS, 5 subtests PASS trên SQLite, gồm 17 tests mới cho importer.
- Bao phủ: preview không ghi; đủ 10 mapping; import lại không trùng; giữ nguyên toàn bộ bản ghi Tôi mới hơn và motion miền Bắc khác; không cần đọc file Tôi trong batch; sai ID/vùng/nhãn; URL đã thuộc sign khác; bản ghi trùng; backup lỗi; lỗi sau flush rollback; checksum nguồn/web; Dictionary/text-to-sign/learning đọc được motion sau import.
- Chưa chạy PostgreSQL/cPanel thật trong lượt này; nhánh advisory lock được chuẩn bị cho PostgreSQL. Script PowerShell được rà soát nhưng chưa chạy trên Windows của người dùng.
- Nội dung và vùng của motion dựa trên xác nhận của người dùng/Trân; không thay thế bằng suy đoán của kiểm thử tự động.

## Quy ước ZIP

ZIP mới trên Windows lưu trực tiếp ở D:\, ví dụ D:\signbridge-motions-south-yyyyMMdd-HHmmss.zip. Không lưu ZIP mới trong D:\signbridge.
