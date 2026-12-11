import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Shared audit report",
  description: "A public Vexora audit scorecard shared by a signed-in account.",
  robots: { index: false, follow: false },
};

export default function ShareLayout({ children }: { children: React.ReactNode }) {
  return children;
}
