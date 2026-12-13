"""Shared helper to record workflow notification events in the same transaction."""

from uuid import UUID

from app.core.db import AsyncDBConnection


async def record_notification(
    conn: AsyncDBConnection,
    *,
    recipient_user_id: UUID,
    event_type: str,
    subject: str,
    body_preview: str,
) -> None:
    """Persist a notification outbox record for reliable delivery & audit."""

    await conn.execute(
        """
        INSERT INTO campus_private.notification_events (
          recipient_user_id, event_type, channel, status, subject, body_preview
        ) VALUES (%s, %s, 'email', 'queued', %s, %s)
        """,
        (recipient_user_id, event_type, subject[:300], body_preview[:2000]),
    )
