import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Audit results",
  description: "Live security, SEO, performance and accessibility results for your website.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/audit" },
};

export default function AuditLayout({ children }: { children: React.ReactNode }) {
  return children;
}
