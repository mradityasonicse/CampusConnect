function parseSentryDsn(
  dsn: string | undefined
): { envelopeUrl: string; publicKey: string } | null {
  if (!dsn || !dsn.trim()) return null;
  try {
    const u = new URL(dsn.trim());
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !u.username || !u.hostname) {
      return null;
    }
    const parts = u.pathname.replace(/^\/+|\/+$/g, "").split("/");
    const projectId = parts[parts.length - 1];
    if (!projectId || !/^\d+$/.test(projectId)) return null;
    const prefix = parts.length > 1 ? `/${parts.slice(0, -1).join("/")}` : "";
    const port = u.port ? `:${u.port}` : "";
    return {
      envelopeUrl: `${u.protocol}//${u.hostname}${port}${prefix}/api/${projectId}/envelope/`,
      publicKey: u.username,
    };
  } catch {
    return null;
  }
}

export function reportClientError(error: Error & { digest?: string }): void {
  const cfg = parseSentryDsn(process.env.NEXT_PUBLIC_SENTRY_DSN);
  if (!cfg || typeof window === "undefined") return;

  const eventId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(16).slice(2).padEnd(32, "0");
  const timestamp = new Date().toISOString();
  const safePath = window.location.pathname;

  const envelope = [
    JSON.stringify({ event_id: eventId, sent_at: timestamp }),
    JSON.stringify({ type: "event" }),
    JSON.stringify({
      event_id: eventId,
      timestamp,
      level: "error",
      platform: "javascript",
      request: { url: safePath },
      tags: { digest: error.digest || "none" },
      exception: {
        values: [
          {
            type: error.name || "Error",
            value: error.message?.slice(0, 200) || "Client render error",
          },
        ],
      },
    }),
  ].join("\n");

  const target = `${cfg.envelopeUrl}?sentry_key=${encodeURIComponent(cfg.publicKey)}&sentry_version=7`;
  if (typeof navigator !== "undefined" && navigator.sendBeacon) {
    navigator.sendBeacon(target, new Blob([envelope], { type: "text/plain" }));
    return;
  }
  void fetch(target, {
    method: "POST",
    body: envelope,
    keepalive: true,
    mode: "no-cors",
  }).catch(() => undefined);
}
