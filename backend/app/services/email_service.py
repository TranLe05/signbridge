import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger("app.email")


def _send(to: str, subject: str, body: str) -> None:
    if not settings.SMTP_HOST:
        logger.warning("SMTP not configured - email not sent (subject=%s)", subject)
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
    logger.info("Sent email '%s'", subject)


def send_password_reset_email(to: str, token: str) -> None:
    link = f"{settings.FRONTEND_BASE_URL}/reset-password?token={token}"
    _send(
        to,
        "SignBridge Password Reset",
        f"Click the link below to reset your password:\n{link}\n"
        f"This link will expire in {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes.\n"
        "If you did not request this, please ignore this email.",
    )