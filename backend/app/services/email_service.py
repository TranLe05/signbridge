import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger("app.email")


def _send(to: str, subject: str, body: str) -> None:
    if not settings.SMTP_HOST:
        logger.warning(
            "SMTP not configured - email not sent (subject=%s)",
            subject,
        )
        if settings.ENV == "local":
            logger.info("[DEV ONLY] %s", body)
        return

    message = EmailMessage()
    message["From"] = settings.EMAIL_FROM
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)

    context = ssl.create_default_context()

    if settings.SMTP_PORT == 465:
        connection = smtplib.SMTP_SSL(
            settings.SMTP_HOST,
            settings.SMTP_PORT,
            timeout=15,
            context=context,
        )
    else:
        if not settings.SMTP_STARTTLS:
            raise RuntimeError(
                "SMTP requires TLS: use port 465 or enable SMTP_STARTTLS."
            )

        connection = smtplib.SMTP(
            settings.SMTP_HOST,
            settings.SMTP_PORT,
            timeout=15,
        )

    with connection as smtp:
        if settings.SMTP_PORT != 465:
            smtp.ehlo()
            smtp.starttls(context=context)
            smtp.ehlo()

        if settings.SMTP_USER:
            smtp.login(
                settings.SMTP_USER,
                settings.SMTP_PASSWORD,
            )

        smtp.send_message(message)

    logger.info("Sent email '%s'", subject)


def send_password_reset_email(to: str, token: str) -> None:
    link = (
        f"{settings.FRONTEND_BASE_URL}"
        f"/reset-password?token={token}"
    )

    _send(
        to,
        "SignBridge Password Reset",
        f"Click the link below to reset your password:\n{link}\n"
        f"This link will expire in "
        f"{settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes.\n"
        "If you did not request this, please ignore this email.",
    )




def send_org_invitation_email(to: str, org_name: str, role: str, token: str) -> None:
    link = f"{settings.FRONTEND_BASE_URL}/accept-invitation?token={token}"
    role_text = "giáo viên" if role == "teacher" else "học viên"
    _send(
        to,
        "SignBridge - Organization Invitation",
        f"You have been invited to join {org_name or 'an organization'} with the role of {role_text}.\n"
        f"Sign in using this exact email address, then open the link below:\n{link}\n"
        "This link will expire in 7 days. If you were not expecting this email, please ignore it.",
    )
