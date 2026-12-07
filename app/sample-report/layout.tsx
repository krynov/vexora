import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sample report",
  description:
    "See exactly what a Vexora audit report looks like — scores, evidence and copy-ready fixes.",
  alternates: { canonical: "/sample-report" },
};

export default function SampleReportLayout({ children }: { children: React.ReactNode }) {
  return children;
}
