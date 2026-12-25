import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/logo";

/**
 * Single shared brand header for the auth screens. Every auth page renders
 * this once — the logo already contains the Vexora wordmark, so pages must
 * never add a second wordmark next to it.
 */
export function AuthHeader({
  actionHref,
  actionLabel,
}: {
  actionHref: string;
  actionLabel: string;
}) {
  return (
    <div className="mb-8 flex items-center justify-between gap-4">
      <Logo />
      <Link
        href={actionHref}
        className="inline-flex shrink-0 items-center gap-1.5 text-xs text-[#8B93A7] transition-colors hover:text-white"
      >
        <ArrowLeft size={14} />
        {actionLabel}
      </Link>
    </div>
  );
}
