import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Reset password",
  description: "Recover access to your Vexora account.",
  robots: { index: false, follow: true },
  alternates: { canonical: "/forgot-password" },
};

export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
