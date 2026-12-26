import type { Metadata } from "next";
import { AdminAudit } from "@/components/admin/audit-page";

export const metadata: Metadata = {
  title: "Admin · Audit Logs",
  description: "Private Vexora admin view of recent plan audit logs.",
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminAuditPage() {
  return <AdminAudit />;
}
