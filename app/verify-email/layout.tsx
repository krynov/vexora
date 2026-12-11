import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Confirm your email address to unlock audits on your Vexora account.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/verify-email" },
};

export default function VerifyEmailLayout({ children }: { children: React.ReactNode }) {
  return children;
}
