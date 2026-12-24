"""Transactional email templates and Brevo SMTP delivery for ResumeAI Worker."""

import html
import smtplib
import ssl
from email.message import EmailMessage

from resumeai_worker.settings import WorkerSettings


def _wrap_tailor_email(*, title: str, body_html: str, cta_label: str, cta_url: str) -> str:
    safe_title = html.escape(title)
    safe_label = html.escape(cta_label)
    safe_url = html.escape(cta_url, quote=True)
    cta_block = (
        f'<p style="margin:24px 0;"><a href="{safe_url}" '
        'style="display:inline-block;background:#164534;color:#FFFEFA;text-decoration:none;'
        'padding:12px 24px;border-radius:8px;font-weight:600;font-size:14px;">'
        f"{safe_label}</a></p>"
        if cta_url
        else ""
    )
    return (
        "<!doctype html><html><body style='margin:0;padding:32px;background:#F5F3EB;"
        "font-family:Inter,system-ui,sans-serif;color:#202820;'>"
        "<div style='max-width:540px;margin:0 auto;background:#FFFEFA;border:1px solid #DFE2D7;"
        "border-radius:16px;padding:32px;'>"
        "<div style='font-weight:800;font-size:18px;letter-spacing:0.08em;color:#164534;"
        "margin-bottom:20px;'>TAILOR</div>"
        f"<h1 style='font-size:22px;margin:0 0 12px;color:#202820;'>{safe_title}</h1>"
        f"<div style='font-size:14px;line-height:1.6;color:#5F685F;'>{body_html}</div>"
        f"{cta_block}"
        "<p style='margin-top:28px;font-size:12px;color:#5F685F;'>"
        "If you did not request this email, you can safely ignore it.</p>"
        "</div></body></html>"
    )


def render_verification_email(*, code: str) -> tuple[str, str]:
    subject = f"{code} is your Tailor verification code"
    body = _wrap_tailor_email(
        title="Verify your email",
        body_html="<p>Enter this code to activate your account. It expires in 10 minutes.</p>"
        f"<p style='font-size:28px;font-weight:700;letter-spacing:0.3em;'>{html.escape(code)}</p>",
        cta_label="",
        cta_url="",
    )
    return subject, body


def render_magic_link_email(*, magic_url: str) -> tuple[str, str]:
    subject = "Your Tailor sign-in link"
    body = _wrap_tailor_email(
        title="Sign in to Tailor",
        body_html="<p>Use the one-time link below to sign in. It expires in 10 minutes.</p>",
        cta_label="Open Magic Link",
        cta_url=magic_url,
    )
    return subject, body


def render_password_reset_email(*, reset_url: str) -> tuple[str, str]:
    subject = "Reset your Tailor password"
    body = _wrap_tailor_email(
        title="Reset your password",
        body_html="<p>Click below to choose a new password. This link expires in 1 hour.</p>",
        cta_label="Reset Password",
        cta_url=reset_url,
    )
    return subject, body


def render_data_export_email(*, download_url: str) -> tuple[str, str]:
    subject = "Your Tailor data export is ready"
    body = _wrap_tailor_email(
        title="Your data export is ready",
        body_html="<p>Your ZIP archive of account JSON and uploaded files is ready. "
        "This download link expires in 24 hours.</p>",
        cta_label="Download ZIP",
        cta_url=download_url,
    )
    return subject, body


def render_account_deleted_email() -> tuple[str, str]:
    subject = "Your Tailor account has been deleted"
    body = _wrap_tailor_email(
        title="Account deleted",
        body_html="<p>All account records, sessions, and stored files have been removed.</p>",
        cta_label="",
        cta_url="",
    )
    return subject, body


def send_email_smtp(
    settings: WorkerSettings,
    *,
    to_email: str,
    subject: str,
    html_body: str,
) -> bool:
    """Send an HTML email via Brevo SMTP (STARTTLS on port 587)."""
    if not settings.smtp_host or not settings.smtp_user or not settings.smtp_password:
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.email_from
    msg["To"] = to_email
    msg.set_content("Please view this email in an HTML-capable client.")
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        smtp.login(settings.smtp_user, settings.smtp_password)
        smtp.send_message(msg)
    return True
