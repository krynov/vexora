"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="0.5" y="0.5" width="31" height="31" rx="8" fill="#0B0F17" stroke="rgba(240,180,41,0.25)" />
      <path
        d="M6.5 8.5 L16 25 L25.5 8.5"
        fill="none"
        stroke="#F0B429"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.5 8.5 L16 16.5 L20.5 8.5"
        fill="none"
        stroke="#F0B429"
        strokeOpacity="0.45"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
      className={`inline-flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${className}`}
      aria-label="Vexora — home"
    >
      <LogoMark className={markClassName} />
      <span className="text-lg font-semibold tracking-tight text-white">Vexora</span>
    </Link>
  );
}
