"""HMAC-SHA256 verified Razorpay subscription webhook handler (₹0 monthly fee)."""

import hashlib
import hmac
import json
import logging
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict

from app.core.config import settings
from app.core.db import DatabaseManager, get_db_manager

logger = logging.getLogger("campusconnect.billing")

router = APIRouter(prefix="/billing")

_MAX_WEBHOOK_BYTES = 262_144

_EVENT_STATUS_MAP: dict[str, str] = {
    "subscription.activated": "active",
    "subscription.charged": "active",
    "payment.captured": "active",
    "subscription.pending": "past_due",
    "payment.failed": "past_due",
    "subscription.halted": "grace_readonly",
    "subscription.paused": "grace_readonly",
    "subscription.cancelled": "grace_readonly",
}


class BillingWebhookAck(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str
    event_type: str
    target_status: str | None = None


def verify_razorpay_signature(raw_body: bytes, signature: str, secret: str) -> bool:
    """Verify Razorpay X-Razorpay-Signature using constant-time HMAC-SHA256."""
    expected = hmac.new(
        secret.encode("utf-8"), raw_body, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, signature.strip().lower())


def _extract_entity_fields(
    payload: dict[str, Any],
) -> tuple[str | None, UUID | None, int | None, str]:
    sub_entity = (
        payload.get("payload", {}).get("subscription", {}).get("entity")
        if isinstance(payload.get("payload"), dict)
        else None
    )
    pay_entity = (
        payload.get("payload", {}).get("payment", {}).get("entity")
        if isinstance(payload.get("payload"), dict)
        else None
    )
    entity = pay_entity if isinstance(pay_entity, dict) else sub_entity if isinstance(sub_entity, dict) else {}
    notes = entity.get("notes") if isinstance(entity.get("notes"), dict) else {}
    if not notes and isinstance(sub_entity, dict) and isinstance(sub_entity.get("notes"), dict):
        notes = sub_entity["notes"]

    raw_slug = notes.get("campus_slug")
    campus_slug = str(raw_slug).strip().lower() if isinstance(raw_slug, str) and raw_slug.strip() else None

    campus_id: UUID | None = None
    raw_cid = notes.get("campus_id")
    if isinstance(raw_cid, str) and raw_cid.strip():
        try:
            campus_id = UUID(raw_cid.strip())
        except ValueError:
            campus_id = None

    raw_amount = entity.get("amount")
    amount_paise = int(raw_amount) if isinstance(raw_amount, int) and raw_amount >= 0 else None
    raw_currency = entity.get("currency")
    currency = str(raw_currency).strip().upper()[:10] if isinstance(raw_currency, str) and raw_currency.strip() else "INR"
    return campus_slug, campus_id, amount_paise, currency


@router.post(
    "/webhooks/razorpay",
    response_model=BillingWebhookAck,
    tags=["Owner Governance"],
    summary="Receive HMAC-verified Razorpay subscription lifecycle webhooks",
    include_in_schema=False,
)
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None, alias="X-Razorpay-Signature"),
    x_razorpay_event_id: str | None = Header(default=None, alias="X-Razorpay-Event-Id"),
    db: DatabaseManager = Depends(get_db_manager),
) -> BillingWebhookAck:
    secret = settings.RAZORPAY_WEBHOOK_SECRET
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Billing webhook secret is not configured.",
        )

    raw_body = await request.body()
    if len(raw_body) > _MAX_WEBHOOK_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Webhook payload exceeds maximum allowed size.",
        )

    if not x_razorpay_signature or not verify_razorpay_signature(
        raw_body, x_razorpay_signature, secret
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Razorpay webhook signature.",
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid JSON webhook body.",
        ) from exc

    if not isinstance(payload, dict) or not isinstance(payload.get("event"), str):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Webhook payload must include an event string.",
        )

    event_type = payload["event"].strip().lower()
    target_status = _EVENT_STATUS_MAP.get(event_type)
    event_id = (
        x_razorpay_event_id.strip()
        if x_razorpay_event_id and x_razorpay_event_id.strip()
        else hashlib.sha256(raw_body).hexdigest()
    )

    campus_slug, campus_id, amount_paise, currency = _extract_entity_fields(payload)
    summary = json.dumps(
        {
            "event": event_type,
            "campus_slug": campus_slug,
            "campus_id": str(campus_id) if campus_id else None,
            "amount_paise": amount_paise,
            "currency": currency,
        }
    )

    async with db.runtime_transaction(None) as conn:
        await conn.execute(
            "SELECT set_config('app.billing_webhook_authorized', 'true', true)"
        )
        cur = await conn.execute(
            """
            SELECT campus_private.apply_razorpay_billing_event(
              %s, %s, %s, %s, %s, %s, %s, %s::jsonb
            ) AS outcome
            """,
            (
                event_id,
                event_type,
                campus_slug,
                campus_id,
                amount_paise,
                currency,
                target_status,
                summary,
            ),
        )
        row = await cur.fetchone()
        outcome = str(row["outcome"]) if row else "processed"

    logger.info(
        "Razorpay webhook event=%s outcome=%s target_status=%s",
        event_type,
        outcome,
        target_status,
    )
    return BillingWebhookAck(
        status=outcome, event_type=event_type, target_status=target_status
    )
