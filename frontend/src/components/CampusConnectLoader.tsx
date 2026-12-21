"use client";

import { useId } from "react";

import "./CampusConnectLoader.css";

interface CampusConnectLoaderProps {
  /** "once" for startup splash fill-in, "loop" for page loading state. */
  mode?: "once" | "loop";
  /** Optional invert theme (#000 ink on #fff canvas). Defaults to #fff on #000. */
  invert?: boolean;
  /** Fades out the splash overlay smoothly before unmount. */
  exiting?: boolean;
}

export function CampusConnectLoader({
  mode = "loop",
  invert = false,
  exiting = false,
}: CampusConnectLoaderProps) {
  const rawId = useId();
  const clipId = `cc-loader-clip-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Campus Connect"
      className={`cc-loader-screen${invert ? " cc-loader-invert" : ""}${
        exiting ? " cc-loader-exit" : ""
      }`}
    >
      <svg
        className="cc-loader-svg"
        viewBox="0 0 1200 180"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <text
              x="600"
              y="124"
              textAnchor="middle"
              fontFamily="'Helvetica Neue', Arial, system-ui, sans-serif"
              fontSize="94"
              fontWeight="800"
              letterSpacing="5"
            >
              CAMPUS CONNECT
            </text>
          </clipPath>
        </defs>

        {/* Rising liquid fill clipped strictly inside CAMPUS CONNECT letterforms */}
        <g clipPath={`url(#${clipId})`}>
          <rect
            x="0"
            y="0"
            width="1200"
            height="180"
            className={`cc-loader-fill ${
              mode === "once" ? "cc-loader-fill-once" : "cc-loader-fill-loop"
            }`}
          />
        </g>

        {/* Crisp monochrome outline matching CodePen OJPpaPw */}
        <text
          x="600"
          y="124"
          textAnchor="middle"
          fontFamily="'Helvetica Neue', Arial, system-ui, sans-serif"
          fontSize="94"
          fontWeight="800"
          letterSpacing="5"
          className="cc-loader-outline"
        >
          CAMPUS CONNECT
        </text>
      </svg>
    </div>
  );
}
