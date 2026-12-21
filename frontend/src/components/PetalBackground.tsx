"use client";

export function PetalBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden bg-[#faf8f1] [contain:strict]"
    >
      {/* Top-right pastel blue glass petal */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/bg/blue-1.png"
        alt=""
        draggable={false}
        decoding="async"
        className="cc-petal-float-a absolute right-0 top-[1.5%] h-auto w-[108px] opacity-70 mix-blend-multiply sm:w-[150px] sm:opacity-90 lg:w-[185px] lg:opacity-95"
      />

      {/* Upper-left pastel peach glass petal */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/bg/peach-1.png"
        alt=""
        draggable={false}
        decoding="async"
        className="cc-petal-float-b absolute left-0 top-[14%] h-auto w-[118px] opacity-70 mix-blend-multiply sm:w-[175px] sm:opacity-90 lg:w-[235px] lg:opacity-95"
      />

      {/* Mid-right smaller pastel blue glass petal */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/bg/blue-2.png"
        alt=""
        draggable={false}
        decoding="async"
        className="cc-petal-float-c absolute right-0 top-[36%] h-auto w-[86px] opacity-65 mix-blend-multiply sm:w-[122px] sm:opacity-85 lg:w-[155px] lg:opacity-95"
      />

      {/* Center-left full unclipped pastel peach glass petal */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/bg/peach-2.png"
        alt=""
        draggable={false}
        decoding="async"
        className="cc-petal-float-a absolute left-[3%] top-[49%] h-auto w-[155px] opacity-50 mix-blend-multiply sm:left-[4%] sm:w-[230px] sm:opacity-75 lg:left-[5%] lg:w-[300px] lg:opacity-90"
      />

      {/* Lower-right pastel blue glass petal */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/bg/blue-3.png"
        alt=""
        draggable={false}
        decoding="async"
        className="cc-petal-float-b absolute bottom-[12%] right-0 h-auto w-[132px] opacity-65 mix-blend-multiply sm:bottom-[6%] sm:w-[205px] sm:opacity-85 lg:bottom-[4%] lg:w-[265px] lg:opacity-95"
      />

      {/* Bottom-left pastel peach glass petal */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/bg/peach-3.png"
        alt=""
        draggable={false}
        decoding="async"
        className="cc-petal-float-c absolute bottom-0 left-0 h-auto w-[112px] opacity-65 mix-blend-multiply sm:w-[175px] sm:opacity-85 lg:w-[225px] lg:opacity-95"
      />
    </div>
  );
}
