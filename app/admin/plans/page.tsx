import type { Metadata } from "next";
import { PlanAssignment } from "@/components/admin/plan-assignment";

export const metadata: Metadata = {
  title: "Admin · Plans",
  description: "Private Vexora admin panel for assigning and extending plans.",
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminPlansPage() {
  return <PlanAssignment />;
}
