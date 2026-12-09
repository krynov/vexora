import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Account settings",
  description: "Manage your Vexora account, saved reports and local data.",
  robots: { index: false, follow: false },
};

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
