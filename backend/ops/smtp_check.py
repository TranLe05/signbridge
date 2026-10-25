import sys

from app.core.config import settings
from app.services.email_service import _send

if not settings.SMTP_HOST:
    sys.exit("SMTP_HOST chưa cấu hình")
if len(sys.argv) < 2:
    sys.exit("Dùng: python -m ops.smtp_check <email nhận>")
_send(sys.argv[1], "SignBridge SMTP check", "Nếu bạn đọc được mail này thì SMTP hoạt động.")
print("Đã gửi.")