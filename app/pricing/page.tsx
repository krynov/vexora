import type { Metadata } from "next";
import { PricingView } from "@/components/pricing-view";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Vexora pricing: Free ($0, 2 audits/day), Standard ($5/mo, 5 audits/day) and Pro ($15/mo, 8 audits/day). Shared engine, live audits and Developer API access.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return <PricingView />;
}
