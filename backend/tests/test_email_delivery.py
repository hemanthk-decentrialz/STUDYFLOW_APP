from unittest.mock import MagicMock

import pytest
from pydantic import SecretStr

from app.core import email_delivery
from app.core.config import get_settings

pytestmark = pytest.mark.unit


@pytest.mark.parametrize("transport", ["starttls", "ssl"])
def test_smtp_delivery_uses_tls_and_authentication(monkeypatch, transport):
    settings = get_settings().model_copy(
        update={
            "EMAIL_MODE": "smtp",
            "SMTP_HOST": "smtp.example.com",
            "SMTP_PORT": 587,
            "SMTP_TLS": transport,
            "SMTP_USERNAME": "mailer",
            "SMTP_PASSWORD": SecretStr("test-only"),
        }
    )
    connection = MagicMock()
    smtp = connection.__enter__.return_value
    factory = MagicMock(return_value=connection)
    monkeypatch.setattr(
        email_delivery.smtplib, "SMTP" if transport == "starttls" else "SMTP_SSL", factory
    )
    email_delivery.deliver_email(
        settings, email_delivery.AccountEmail("student@example.com", "Test", "Test message")
    )
    factory.assert_called_once()
    assert smtp.starttls.called == (transport == "starttls")
    smtp.login.assert_called_once_with("mailer", "test-only")
    smtp.send_message.assert_called_once()
