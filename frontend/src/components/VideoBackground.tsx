"use client";

import { useEffect, useRef } from "react";

const BACKGROUND_VIDEO_URL =
  "https://www.shutterstock.com/shutterstock/videos/3885537283/preview/stock-footage-dynamic-red-and-white-star-vortex-a-shimmering-spiral-motion-graphic-loop-a-high-energy-design.webm";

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
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#FAFAF8]"
    >
      <video
        ref={videoRef}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        className="h-full w-full object-cover opacity-55"
      >
        <source src={BACKGROUND_VIDEO_URL} type="video/webm" />
      </video>
      <div className="absolute inset-0 bg-[#FAFAF8]/45" />
    </div>
  );
}
