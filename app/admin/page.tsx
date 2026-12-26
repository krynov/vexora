import type { Metadata } from "next";
import { AdminOverview } from "@/components/admin/admin-overview";

export const metadata: Metadata = {
  title: "Admin · Overview",
  description: "Private Vexora admin panel for tickets, plans and audit logs.",
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminPage() {
  return <AdminOverview />;
}
