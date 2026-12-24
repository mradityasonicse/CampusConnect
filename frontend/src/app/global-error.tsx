"use client";

import { useEffect } from "react";

import { reportClientError } from "@/lib/errorReporting";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          background: "#173f32",
          color: "#faf8f1",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
          textAlign: "center",
        }}
      >
        <main style={{ maxWidth: "560px" }}>
          <p
            style={{
              fontFamily: "ui-monospace, monospace",
              fontSize: "11px",
              letterSpacing: "0.22em",
              textTransform: "uppercase",
              opacity: 0.78,
              marginBottom: "12px",
            }}
          >
            CampusConnect &middot; Temporary Disruption
          </p>
          <h1
            style={{
              fontSize: "clamp(2rem, 5vw, 3rem)",
              fontWeight: 700,
              margin: "0 0 12px",
              lineHeight: 1.15,
            }}
          >
            We&apos;ll be back to you soon
          </h1>
          <p style={{ fontSize: "14px", opacity: 0.85, lineHeight: 1.6, margin: "0 0 24px" }}>
            Something went wrong unexpectedly. Please refresh or try again in a
            moment.
          </p>
          {error.digest && (
            <p style={{ fontFamily: "ui-monospace, monospace", fontSize: "11px", opacity: 0.6, marginBottom: "20px" }}>
              Reference ID: {error.digest}
            </p>
          )}
          <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                border: "none",
                borderRadius: "9999px",
                padding: "11px 24px",
                background: "#faf8f1",
                color: "#173f32",
                fontWeight: 600,
                fontSize: "14px",
                cursor: "pointer",
              }}
            >
              Try Again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                border: "1px solid rgba(250, 248, 241, 0.4)",
                borderRadius: "9999px",
                padding: "11px 24px",
                color: "#faf8f1",
                textDecoration: "none",
                fontWeight: 500,
                fontSize: "14px",
              }}
            >
              Go to Home
            </a>
          </div>
          <p
            style={{
              marginTop: "36px",
              fontFamily: "ui-monospace, monospace",
              fontSize: "11px",
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              opacity: 0.78,
              lineHeight: 1.6,
            }}
          >
            Developers: Aditya Soni &middot; Sumit Keshari &middot; Anand Kumar Nirmalkar
          </p>
        </main>
      </body>
    </html>
  );
}
