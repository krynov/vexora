export interface AuditCheck {
  id: string;
  ruleName: string;
  category: "security" | "seo";
  status: "pass" | "fail";
  severity: "high" | "medium" | "low";
  message: string;
  originalCode?: string;
}

function checkContentSecurityPolicy(headers: Headers): AuditCheck {
  const value = headers.get("content-security-policy");
  const id = "security-csp";
  const ruleName = "Content Security Policy (CSP)";

  if (!value) {
    return {
      id,
      ruleName,
      category: "security",
      status: "fail",
      severity: "high",
      message: "No Content-Security-Policy header was found. Without it, the site is vulnerable to Cross-Site Scripting (XSS) and data injection attacks.",
      originalCode: "// No CSP header present",
    };
  }

  return {
    id,
    ruleName,
    category: "security",
    status: "pass",
    severity: "low",
    message: "Content-Security-Policy header is present.",
  };
}

function checkStrictTransportSecurity(headers: Headers): AuditCheck {
  const value = headers.get("strict-transport-security");
  const id = "security-hsts";
  const ruleName = "Strict-Transport-Security (HSTS)";

  if (!value) {
    return {
      id,
      ruleName,
      category: "security",
      status: "fail",
      severity: "high",
      message: "HTTP Strict Transport Security (HSTS) is not enforced. Browsers may connect over unencrypted HTTP.",
      originalCode: "// No HSTS header present",
    };
  }

  return {
    id,
    ruleName,
    category: "security",
    status: "pass",
    severity: "low",
    message: "Strict-Transport-Security header is present.",
  };
}

function checkXFrameOptions(headers: Headers): AuditCheck {
  const value = headers.get("x-frame-options");
  const id = "security-xfo";
  const ruleName = "X-Frame-Options";

  if (!value) {
    return {
      id,
      ruleName,
      category: "security",
      status: "fail",
      severity: "medium",
      message: "X-Frame-Options header is missing. The site may be vulnerable to clickjacking attacks.",
      originalCode: "// No X-Frame-Options header present",
    };
  }

  return {
    id,
    ruleName,
    category: "security",
    status: "pass",
    severity: "low",
    message: "X-Frame-Options header is present.",
  };
}

function checkXContentTypeOptions(headers: Headers): AuditCheck {
  const value = headers.get("x-content-type-options");
  const id = "security-xcto";
  const ruleName = "X-Content-Type-Options";

  if (!value) {
    return {
      id,
      ruleName,
      category: "security",
      status: "fail",
      severity: "medium",
      message: "X-Content-Type-Options header is missing. Browsers may MIME-sniff response content.",
      originalCode: "// No X-Content-Type-Options header present",
    };
  }

  return {
    id,
    ruleName,
    category: "security",
    status: "pass",
    severity: "low",
    message: "X-Content-Type-Options header is present.",
  };
}

function checkReferrerPolicy(headers: Headers): AuditCheck {
  const value = headers.get("referrer-policy");
  const id = "security-ref";
  const ruleName = "Referrer-Policy";

  if (!value) {
    return {
      id,
      ruleName,
      category: "security",
      status: "fail",
      severity: "low",
      message: "Referrer-Policy header is missing.",
      originalCode: "// No Referrer-Policy header present",
    };
  }

  return {
    id,
    ruleName,
    category: "security",
    status: "pass",
    severity: "low",
    message: "Referrer-Policy header is present.",
  };
}

function checkPermissionsPolicy(headers: Headers): AuditCheck {
  const value = headers.get("permissions-policy");
  const id = "security-permissions";
  const ruleName = "Permissions-Policy";

  if (!value) {
    return {
      id,
      ruleName,
      category: "security",
      status: "fail",
      severity: "medium",
      message: "No Permissions-Policy header was found. Without it, powerful browser features (camera, microphone, geolocation, etc.) are not explicitly restricted.",
      originalCode: "// No Permissions-Policy header present",
    };
  }

  const sensitiveFeatures = ["camera", "microphone", "geolocation", "payment", "usb"];
  const openWildcardPattern = new RegExp(
    `(${sensitiveFeatures.join("|")})=\\(\\*\\)`,
    "i"
  );

  if (openWildcardPattern.test(value)) {
    return {
      id,
      ruleName,
      category: "security",
      status: "fail",
      severity: "medium",
      message: "Permissions-Policy grants a sensitive feature to all origins via a wildcard.",
      originalCode: `Permissions-Policy: ${value}`,
    };
  }

  return {
    id,
    ruleName,
    category: "security",
    status: "pass",
    severity: "low",
    message: "Permissions-Policy header is present.",
  };
}

export function runSecurityChecks(headers: Headers): AuditCheck[] {
  return [
    checkContentSecurityPolicy(headers),
    checkStrictTransportSecurity(headers),
    checkXFrameOptions(headers),
    checkXContentTypeOptions(headers),
    checkReferrerPolicy(headers),
    checkPermissionsPolicy(headers),
  ];
}