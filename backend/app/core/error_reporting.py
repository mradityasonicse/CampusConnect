"""Zero-SDK redacted error reporting (Sentry Free DSN & webhook alerts)."""

import json
import logging
import re
import time
import traceback
from datetime import UTC, datetime
from threading import Lock
from typing import Any
from urllib.parse import urlparse
from uuid import uuid4

import httpx

from app.core.config import settings

logger = logging.getLogger("campusconnect.alerts")

_UUID_RE = re.compile(
    r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
)
_ALERT_DEDUP_SECONDS = 60.0


def parse_sentry_dsn(dsn: str | None) -> tuple[str, str] | None:
    """Parse a Sentry DSN into ``(envelope_url, public_key)`` or ``None``."""
    if not dsn or not dsn.strip():
        return None
    parsed = urlparse(dsn.strip())
    if parsed.scheme not in {"https", "http"} or not parsed.username or not parsed.hostname:
        return None
    project_id = parsed.path.strip("/").split("/")[-1]
    if not project_id.isdigit():
        return None
    port = f":{parsed.port}" if parsed.port else ""
    prefix_parts = [p for p in parsed.path.strip("/").split("/")[:-1] if p]
    prefix = f"/{'/'.join(prefix_parts)}" if prefix_parts else ""
    envelope_url = f"{parsed.scheme}://{parsed.hostname}{port}{prefix}/api/{project_id}/envelope/"
    return envelope_url, parsed.username


class ErrorReporter:
    """Sends redacted unhandled exception events without heavy SDK overhead."""

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._transport = transport
        self._lock = Lock()
        self._recent_alerts: dict[str, float] = {}

    def _should_alert(self, fingerprint: str) -> bool:
        now = time.monotonic()
        with self._lock:
            expired = [
                k for k, ts in self._recent_alerts.items() if now - ts >= _ALERT_DEDUP_SECONDS
            ]
            for k in expired:
                self._recent_alerts.pop(k, None)
            if fingerprint in self._recent_alerts:
                return False
            self._recent_alerts[fingerprint] = now
            return True

    def _build_redacted_frames(self, exc: Exception) -> list[dict[str, Any]]:
        frames = traceback.extract_tb(exc.__traceback__)
        return [
            {
                "filename": frame.filename,
                "lineno": frame.lineno,
                "function": frame.name,
            }
            for frame in frames[-25:]
        ]

    async def capture_exception(
        self,
        exc: Exception,
        *,
        method: str,
        path: str,
        request_id: str | None = None,
    ) -> None:
        sentry_cfg = parse_sentry_dsn(settings.SENTRY_DSN)
        webhook_url = (settings.ALERT_WEBHOOK_URL or "").strip() or None
        if not sentry_cfg and not webhook_url:
            return

        exc_type = type(exc).__name__
        safe_path = _UUID_RE.sub("{id}", path.split("?", 1)[0])
        fingerprint = f"{exc_type}:{method}:{safe_path}"
        if not self._should_alert(fingerprint):
            return

        frames = self._build_redacted_frames(exc)
        event_id = uuid4().hex
        timestamp = datetime.now(UTC).isoformat()
        timeout = httpx.Timeout(connect=2.0, read=3.0, write=2.0, pool=2.0)

        try:
            async with httpx.AsyncClient(
                timeout=timeout, transport=self._transport
            ) as client:
                if sentry_cfg:
                    envelope_url, public_key = sentry_cfg
                    header = {
                        "event_id": event_id,
                        "sent_at": timestamp,
                    }
                    item_header = {"type": "event"}
                    # Deliberately omit raw exception messages, bodies, and headers
                    # to prevent leaking credentials or PII to third-party trackers.
                    event_payload = {
                        "event_id": event_id,
                        "timestamp": timestamp,
                        "level": "error",
                        "platform": "python",
                        "environment": settings.ENVIRONMENT,
                        "release": settings.PROJECT_VERSION,
                        "request": {
                            "method": method,
                            "url": safe_path,
                        },
                        "tags": {
                            "request_id": request_id or "none",
                        },
                        "exception": {
                            "values": [
                                {
                                    "type": exc_type,
                                    "value": f"Unhandled {exc_type} (message redacted)",
                                    "stacktrace": {"frames": frames},
                                }
                            ]
                        },
                    }
                    envelope = "\n".join(
                        [
                            json.dumps(header),
                            json.dumps(item_header),
                            json.dumps(event_payload),
                        ]
                    )
                    auth_header = (
                        "Sentry sentry_version=7, sentry_client=campusconnect/1.0, "
                        f"sentry_key={public_key}"
                    )
                    await client.post(
                        envelope_url,
                        content=envelope,
                        headers={
                            "Content-Type": "application/x-sentry-envelope",
                            "X-Sentry-Auth": auth_header,
                        },
                    )

                if webhook_url:
                    summary = (
                        f"[CampusConnect {settings.ENVIRONMENT}] "
                        f"500 {exc_type} on {method} {safe_path} (req={request_id or 'none'})"
                    )
                    await client.post(
                        webhook_url,
                        json={"text": summary, "content": summary},
                    )
        except httpx.HTTPError as report_exc:
            logger.warning("Error reporter delivery failed (%s)", type(report_exc).__name__)


default_error_reporter = ErrorReporter()
