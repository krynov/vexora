import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Competitor VS Battle",
  description:
    "Compare your site against a competitor side by side — overall score, winner and category-by-category results from live checks.",
  alternates: { canonical: "/battle" },
};

export default function BattleLayout({ children }: { children: React.ReactNode }) {
  return children;
}
