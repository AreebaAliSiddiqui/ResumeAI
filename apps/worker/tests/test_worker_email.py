"""Tests for transactional email rendering and Brevo SMTP delivery."""

from unittest.mock import MagicMock, patch

from resumeai_worker.email import (
    render_account_deleted_email,
    render_data_export_email,
    render_magic_link_email,
    render_password_reset_email,
    render_verification_email,
    send_email_smtp,
)
from resumeai_worker.settings import WorkerSettings


def test_all_five_transactional_email_templates_render() -> None:
    s1, b1 = render_verification_email(verify_url="https://tailor.example.com/verify?t=1")
    assert "Verify" in s1 and "https://tailor.example.com/verify?t=1" in b1

    s2, b2 = render_magic_link_email(magic_url="https://tailor.example.com/magic?t=2")
    assert "sign-in" in s2.lower() and "Open Magic Link" in b2

    s3, b3 = render_password_reset_email(reset_url="https://tailor.example.com/reset?t=3")
    assert "Reset" in s3 and "Reset Password" in b3

    s4, b4 = render_data_export_email(download_url="https://storage.example.com/export.zip")
    assert "export" in s4.lower() and "Download ZIP" in b4

    s5, b5 = render_account_deleted_email()
    assert "deleted" in s5.lower() and "removed" in b5


def test_send_email_smtp_uses_brevo_starttls() -> None:
    unconfigured = WorkerSettings(
        environment="local",
        smtp_host="",
        smtp_user="",
        smtp_password="",
    )
    assert (
        send_email_smtp(unconfigured, to_email="a@b.com", subject="Hi", html_body="<p>x</p>")
        is False
    )

    configured = WorkerSettings(
        environment="local",
        smtp_host="smtp-relay.brevo.com",
        smtp_port=587,
        smtp_user="login@smtp-brevo.com",
        smtp_password="secret",
        email_from="codeonexain@gmail.com",
    )
    mock_smtp = MagicMock()
    with patch("resumeai_worker.email.smtplib.SMTP", return_value=mock_smtp) as smtp_cls:
        sent = send_email_smtp(
            configured,
            to_email="user@example.com",
            subject="Verify",
            html_body="<p>Hello</p>",
        )
    assert sent is True
    smtp_cls.assert_called_once_with("smtp-relay.brevo.com", 587, timeout=10)
    mock_smtp.__enter__.return_value.starttls.assert_called_once()
    mock_smtp.__enter__.return_value.login.assert_called_once_with("login@smtp-brevo.com", "secret")
    mock_smtp.__enter__.return_value.send_message.assert_called_once()
