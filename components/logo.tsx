"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, type MouseEvent } from "react";

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  const rawId = useId();
  const gradientId = `vexora-mark-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient
          id={gradientId}
          x1="5"
          y1="3"
          x2="35"
          y2="37"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#F9D873" />
          <stop offset="0.55" stopColor="#F0B429" />
          <stop offset="1" stopColor="#DB970A" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${gradientId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="38.5"
        height="38.5"
        rx="10.25"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.18"
      />
      <path
        d="M10.5 12 L20 28.5 L29.5 12"
        fill="none"
        stroke="#0A0E14"
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 12 L20 19.25 L24.5 12"
        fill="none"
        stroke="#0A0E14"
        strokeOpacity="0.42"
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="30" cy="10" r="2.4" fill="#0A0E14" stroke="#F9D873" strokeWidth="1.2" />
    </svg>
  );
}

export function Logo({
  className = "",
  markClassName = "h-8 w-8",
  onClick,
}: {
  className?: string;
  markClassName?: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const pathname = usePathname();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    // Already home: Next won't re-scroll, so take the visitor back to the top.
    if (pathname === "/") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  return (
    <Link
      href="/"
      onClick={handleClick}
      className={`inline-flex items-center gap-2.5 rounded-md transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${className}`}
      aria-label="Vexora — home"
    >
      <LogoMark className={markClassName} />
      <span className="text-lg font-semibold tracking-tight text-white">Vexora</span>
    </Link>
  );
}
