import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger("app.email")


def _send(to: str, subject: str, body: str) -> None:
    if not settings.SMTP_HOST:
        logger.warning("SMTP chua cau hinh - email toi %s khong duoc gui (subject=%s)", to, subject)
        if settings.ENV == "local":
            logger.info("[DEV ONLY] %s", body)
        return

    message = EmailMessage()
    message["From"] = settings.EMAIL_FROM
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
        if settings.SMTP_STARTTLS:
            smtp.starttls()
        if settings.SMTP_USER:
            smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        smtp.send_message(message)
    logger.info("Da gui email '%s' toi %s", subject, to)


def send_verification_email(to: str, token: str) -> None:
    link = f"{settings.FRONTEND_BASE_URL}/verify-email?token={token}"
    _send(
        to,
        "Xac thuc tai khoan SignBridge",
        f"Nhan vao lien ket de xac thuc tai khoan:\n{link}\n"
        f"Lien ket het han sau {settings.EMAIL_VERIFICATION_EXPIRE_HOURS} gio.",
    )


def send_password_reset_email(to: str, token: str) -> None:
    link = f"{settings.FRONTEND_BASE_URL}/reset-password?token={token}"
    _send(
        to,
        "Dat lai mat khau SignBridge",
        f"Nhan vao lien ket de dat lai mat khau:\n{link}\n"
        f"Lien ket het han sau {settings.PASSWORD_RESET_EXPIRE_MINUTES} phut.\n"
        "Neu ban khong yeu cau, hay bo qua email nay.",
    )
