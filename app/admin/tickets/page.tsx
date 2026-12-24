import type { Metadata } from "next";
import { AdminTickets } from "@/components/admin-tickets";

export const metadata: Metadata = {
  title: "Admin · Tickets",
  description: "Private admin view for Vexora contact tickets.",
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminTicketsPage() {
  return <AdminTickets />;
}
