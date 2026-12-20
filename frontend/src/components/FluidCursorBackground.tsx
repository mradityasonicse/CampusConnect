"use client";

import SplashCursor from "./SplashCursor";

export function FluidCursorBackground() {
  return (
    <>
      {/* Warm ivory editorial paper backdrop with forest-green dot matrix */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#faf8f1]"
      >
        <div className="absolute inset-0 bg-[radial-gradient(rgba(23,63,50,0.14)_0.9px,transparent_0.95px)] bg-[size:22px_22px]" />
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_16%_10%,rgba(208,223,131,0.32),transparent_65%),radial-gradient(50%_45%_at_86%_16%,rgba(47,107,83,0.12),transparent_65%),radial-gradient(65%_50%_at_50%_96%,rgba(23,63,50,0.08),transparent_70%)]" />
      </div>

      {/* React Bits WebGL2 SplashCursor — tuned for silky 60-120fps across laptops & mobile */}
      <SplashCursor
        rainbow
        size={1}
        force={1}
        swirl={3}
        trail={0.9}
        shading={0}
        glow={0}
        quality="low"
        clickSplash
        intro
        theme="light"
        zIndex={35}
      />
    </>
  );
}
