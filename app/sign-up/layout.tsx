import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create a Vexora account and run your first live website audit for free.",
  robots: { index: false, follow: true },
  alternates: { canonical: "/sign-up" },
};

export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
