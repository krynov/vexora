import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Saved reports",
  description: "Reports saved to your Vexora account and cached in this browser.",
  robots: { index: false, follow: false },
};

export default function ReportsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
