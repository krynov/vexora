import { ImageResponse } from "next/og";
import { siteDescription, siteName, siteUrl } from "@/lib/site";

export const ogSize = { width: 1200, height: 630 };

export function renderOgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#07090e",
          padding: "64px 72px",
          fontFamily: "sans-serif",
          color: "#ffffff",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 66,
              height: 66,
              borderRadius: 18,
              border: "2px solid rgba(240,180,41,0.45)",
              backgroundColor: "rgba(240,180,41,0.08)",
              color: "#F0B429",
              fontSize: 38,
              fontWeight: 700,
            }}
          >
            V
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: -0.5 }}>{siteName}</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              fontSize: 66,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: -2,
              maxWidth: 940,
            }}
          >
            Ship sites that pass every check.
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 24,
              fontSize: 26,
              lineHeight: 1.4,
              color: "#9AA3B5",
              maxWidth: 860,
            }}
          >
            Live security, SEO, performance and accessibility audits — with the exact fix to ship.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 22,
            color: "#8B93A7",
          }}
        >
          <div style={{ display: "flex" }}>{siteUrl.replace(/^https?:\/\//, "")}</div>
          <div style={{ display: "flex", color: "#F0B429" }}>20 categories · 400 live checks</div>
        </div>
      </div>
    ),
    { ...ogSize }
  );
}

export const ogAlt = `${siteName} — ${siteDescription}`;
