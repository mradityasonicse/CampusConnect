"""Secret-protected internal worker endpoints (zero-cost cron compatible)."""

import hmac
import logging
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict

from app.core.config import settings
from app.core.db import DatabaseManager, get_db_manager
from app.services.email_service import EmailService

logger = logging.getLogger("campusconnect.worker")

router = APIRouter(prefix="/internal")
_default_email_service = EmailService()


def get_email_service(request: Request) -> EmailService:
    return getattr(request.app.state, "email_service", _default_email_service)


def _require_worker_secret(
    x_worker_secret: str | None = Header(default=None, alias="X-Worker-Secret"),
) -> None:
    expected = settings.INTERNAL_WORKER_SECRET
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Internal worker secret is not configured.",
        )
    if not x_worker_secret or not hmac.compare_digest(
        x_worker_secret.encode("utf-8"), expected.encode("utf-8")
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid worker authorization secret.",
        )


class NotificationDispatchSummary(BaseModel):
    """Result counts for a single outbox dispatch run."""

    model_config = ConfigDict(extra="forbid")

    claimed: int
    sent: int
    retried: int
    failed: int
    skipped_no_email: int


@router.post(
    "/notifications/dispatch",
    response_model=NotificationDispatchSummary,
    tags=["Health"],
    summary="Claim and deliver due queued email notifications",
    include_in_schema=False,
    dependencies=[Depends(_require_worker_secret)],
)
async def dispatch_email_notifications(
    batch_size: int = Query(default=20, ge=1, le=100),
    db: DatabaseManager = Depends(get_db_manager),
    email_service: EmailService = Depends(get_email_service),
) -> NotificationDispatchSummary:
    if not email_service.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email provider is not configured.",
        )

    # Phase 1: Claim due rows in a short DB transaction (never hold DB locks
    # open while waiting on external provider HTTP calls).
    async with db.runtime_transaction(None) as conn:
        await conn.execute("SELECT set_config('app.worker_authorized', 'true', true)")
        cur = await conn.execute(
            """
            SELECT id, recipient_email, subject, body_preview,
                   idempotency_key, attempt_count, max_attempts
              FROM campus_private.claim_email_notifications(%s, %s)
            """,
            (batch_size, 120),
        )
        claimed_rows: list[dict[str, Any]] = await cur.fetchall()

    if not claimed_rows:
        return NotificationDispatchSummary(
            claimed=0, sent=0, retried=0, failed=0, skipped_no_email=0
        )

    # Phase 2: Deliver outside the database transaction.
    outcomes: list[tuple[UUID, bool, str | None, str | None]] = []
    skipped_no_email = 0
    for row in claimed_rows:
        notif_id = UUID(str(row["id"]))
        recipient = str(row.get("recipient_email") or "").strip()
        if not recipient:
            skipped_no_email += 1
            outcomes.append((notif_id, False, None, "missing_recipient_email"))
            continue
        result = await email_service.send(
            to_email=recipient,
            subject=str(row["subject"]),
            body_text=str(row["body_preview"]),
            idempotency_key=str(row["idempotency_key"]),
        )
        outcomes.append(
            (notif_id, result.success, result.provider_message_id, result.error)
        )

    # Phase 3: Persist delivery outcomes in a second short transaction.
    sent = 0
    retried = 0
    failed = 0
    async with db.runtime_transaction(None) as conn:
        await conn.execute("SELECT set_config('app.worker_authorized', 'true', true)")
        for notif_id, ok, msg_id, err in outcomes:
            cur = await conn.execute(
                """
                SELECT campus_private.complete_email_notification(%s, %s, %s, %s) AS status
                """,
                (notif_id, ok, msg_id, err),
            )
            status_row = await cur.fetchone()
            final_status = str(status_row["status"]) if status_row else "missing"
            if final_status == "sent":
                sent += 1
            elif final_status == "failed":
                failed += 1
            elif final_status == "queued":
                retried += 1

    logger.info(
        "Email outbox dispatch completed (claimed=%d sent=%d retried=%d failed=%d)",
        len(claimed_rows),
        sent,
        retried,
        failed,
    )
    return NotificationDispatchSummary(
        claimed=len(claimed_rows),
        sent=sent,
        retried=retried,
        failed=failed,
        skipped_no_email=skipped_no_email,
    )
