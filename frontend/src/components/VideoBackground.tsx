"use client";

import { useEffect, useRef } from "react";

const BACKGROUND_VIDEO_URL = "/ocean-waves-bg.mp4";

export function VideoBackground() {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPlayback = () => {
      if (motionQuery.matches) {
        video.pause();
      } else {
        video.play().catch(() => {
          // Ignore autoplay restriction errors
        });
      }
    };

    syncPlayback();
    motionQuery.addEventListener("change", syncPlayback);
    return () => {
      motionQuery.removeEventListener("change", syncPlayback);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-white [contain:strict]"
    >
      <video
        ref={videoRef}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        poster="/ocean-waves-poster.jpg"
        disablePictureInPicture
        disableRemotePlayback
        className="h-full w-full transform-gpu object-cover opacity-45 will-change-transform"
      >
        <source src={BACKGROUND_VIDEO_URL} type="video/mp4" />
      </video>
      <div className="pointer-events-none absolute inset-0 bg-white/75" />
    </div>
  );
}
