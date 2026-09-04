import { AuditCheck } from "./security";

export function runSeoChecks(htmlContent: string): AuditCheck[] {
  const checks: AuditCheck[] = [];

  // Check Title Tag
  const hasTitle = /<title[^>]*>([\s\S]*?)<\/title>/i.test(htmlContent);
  checks.push({
    id: "seo-title",
    ruleName: "Document Title",
    category: "seo",
    status: hasTitle ? "pass" : "fail",
    severity: hasTitle ? "low" : "high",
    message: hasTitle
      ? "Title tag is present."
      : "Missing <title> tag in the HTML.",
  });

  // Check Meta Description
  const hasMetaDesc = /<meta[^>]*name=["']description["'][^>]*>/i.test(htmlContent);
  checks.push({
    id: "seo-description",
    ruleName: "Meta Description",
    category: "seo",
    status: hasMetaDesc ? "pass" : "fail",
    severity: hasMetaDesc ? "low" : "medium",
    message: hasMetaDesc
      ? "Meta description is present."
      : "Missing meta description tag.",
  });

  // Check H1 Heading
  const hasH1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.test(htmlContent);
  checks.push({
    id: "seo-h1",
    ruleName: "H1 Heading",
    category: "seo",
    status: hasH1 ? "pass" : "fail",
    severity: hasH1 ? "low" : "medium",
    message: hasH1
      ? "H1 heading is present."
      : "Missing <h1> tag on the page.",
  });

  // Check Viewport Meta Tag
  const hasViewport = /<meta[^>]*name=["']viewport["'][^>]*>/i.test(htmlContent);
  checks.push({
    id: "seo-viewport",
    ruleName: "Viewport Meta Tag",
    category: "seo",
    status: hasViewport ? "pass" : "fail",
    severity: hasViewport ? "low" : "high",
    message: hasViewport
      ? "Viewport meta tag is present for mobile responsiveness."
      : "Missing viewport meta tag.",
  });

  return checks;
}