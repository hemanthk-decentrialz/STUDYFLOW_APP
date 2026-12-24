import logging
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from uuid import uuid4

from app.core.config import Settings

logger = logging.getLogger("studyflow.email")


@dataclass(frozen=True)
class AccountEmail:
    recipient: str
    subject: str
    body: str


def deliver_email(settings: Settings, email: AccountEmail) -> None:
    try:
        message = EmailMessage()
        message["From"] = settings.EMAIL_FROM
        message["To"] = email.recipient
        message["Subject"] = email.subject
        message["Date"] = formatdate(usegmt=True)
        message["Message-ID"] = make_msgid(domain=settings.EMAIL_FROM.rsplit("@", 1)[1])
        message.set_content(email.body)
        if settings.EMAIL_MODE == "local":
            # Local-only mailbox; never print action links to application logs.
            settings.EMAIL_OUTBOX_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
            path = settings.EMAIL_OUTBOX_DIR / f"{uuid4().hex}.eml"
            with path.open("xb") as output:
                output.write(message.as_bytes())
            return
        context = ssl.create_default_context()
        connection = (
            smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10, context=context)
            if settings.SMTP_TLS == "ssl"
            else smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10)
        )
        with connection as smtp:
            if settings.SMTP_TLS == "starttls":
                smtp.starttls(context=context)
            if settings.SMTP_USERNAME:
                smtp.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD.get_secret_value())
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException, ValueError):
        # Resend is available when delivery fails; avoid logging credentials or links.
        logger.error("account_email_delivery_failed")
