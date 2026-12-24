"""Provider-agnostic transactional email sender (Resend / Brevo free tiers)."""

import html
import logging
from dataclasses import dataclass
from typing import Literal

import httpx

from app.core.config import settings

logger = logging.getLogger("campusconnect.email")

EmailProviderName = Literal["disabled", "resend", "brevo"]


@dataclass(frozen=True)
class EmailSendResult:
    """Normalized delivery outcome returned by any configured provider."""

    success: bool
    provider_message_id: str | None = None
    error: str | None = None


def _render_html(subject: str, body_text: str) -> str:
    safe_subject = html.escape(subject)
    safe_body = html.escape(body_text).replace("\n", "<br>")
    return (
        "<div style=\"font-family:Arial,sans-serif;max-width:560px;margin:0 auto;"
        "padding:24px;color:#123527;background:#faf8f1;border:1px solid #d7e0d0;"
        "border-radius:12px;\">"
        f"<h2 style=\"margin:0 0 12px;font-size:18px;\">{safe_subject}</h2>"
        f"<p style=\"margin:0;font-size:14px;line-height:1.6;\">{safe_body}</p>"
        "<hr style=\"border:none;border-top:1px solid #d7e0d0;margin:20px 0;\">"
        "<p style=\"margin:0;font-size:11px;color:#4a584b;\">"
        "Sent automatically by CampusConnect."
        "</p></div>"
    )


class EmailService:
    """Minimal zero-SDK HTTP client for Resend and Brevo transactional APIs."""

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._transport = transport

    def is_configured(self) -> bool:
        return (
            settings.EMAIL_PROVIDER in {"resend", "brevo"}
            and bool(settings.EMAIL_API_KEY)
            and bool(settings.EMAIL_FROM_ADDRESS)
        )

    async def send(
        self,
        *,
        to_email: str,
        subject: str,
        body_text: str,
        idempotency_key: str | None = None,
    ) -> EmailSendResult:
        provider = settings.EMAIL_PROVIDER
        if provider == "disabled":
            return EmailSendResult(success=False, error="email_provider_disabled")
        if not settings.EMAIL_API_KEY:
            return EmailSendResult(success=False, error="missing_email_api_key")

        html_body = _render_html(subject, body_text)
        timeout = httpx.Timeout(connect=5.0, read=10.0, write=5.0, pool=5.0)
        try:
            async with httpx.AsyncClient(
                timeout=timeout, transport=self._transport
            ) as client:
                if provider == "resend":
                    headers = {
                        "Authorization": f"Bearer {settings.EMAIL_API_KEY}",
                        "Content-Type": "application/json",
                    }
                    if idempotency_key:
                        headers["Idempotency-Key"] = idempotency_key
                    sender = (
                        f"{settings.EMAIL_FROM_NAME} <{settings.EMAIL_FROM_ADDRESS}>"
                        if settings.EMAIL_FROM_NAME
                        else settings.EMAIL_FROM_ADDRESS
                    )
                    res = await client.post(
                        "https://api.resend.com/emails",
                        headers=headers,
                        json={
                            "from": sender,
                            "to": [to_email],
                            "subject": subject,
                            "text": body_text,
                            "html": html_body,
                        },
                    )
                    if 200 <= res.status_code < 300:
                        data = res.json() if res.content else {}
                        msg_id = str(data.get("id")) if isinstance(data, dict) and data.get("id") else None
                        return EmailSendResult(success=True, provider_message_id=msg_id)
                    return EmailSendResult(
                        success=False,
                        error=f"resend_http_{res.status_code}",
                    )

                if provider == "brevo":
                    res = await client.post(
                        "https://api.brevo.com/v3/smtp/email",
                        headers={
                            "api-key": settings.EMAIL_API_KEY,
                            "Content-Type": "application/json",
                            "Accept": "application/json",
                        },
                        json={
                            "sender": {
                                "name": settings.EMAIL_FROM_NAME,
                                "email": settings.EMAIL_FROM_ADDRESS,
                            },
                            "to": [{"email": to_email}],
                            "subject": subject,
                            "textContent": body_text,
                            "htmlContent": html_body,
                        },
                    )
                    if 200 <= res.status_code < 300:
                        data = res.json() if res.content else {}
                        msg_id = (
                            str(data.get("messageId"))
                            if isinstance(data, dict) and data.get("messageId")
                            else None
                        )
                        return EmailSendResult(success=True, provider_message_id=msg_id)
                    return EmailSendResult(
                        success=False,
                        error=f"brevo_http_{res.status_code}",
                    )

                return EmailSendResult(success=False, error="unsupported_email_provider")
        except httpx.HTTPError as exc:
            logger.warning("Email send transport error (%s)", type(exc).__name__)
            return EmailSendResult(success=False, error=f"transport_{type(exc).__name__}")
