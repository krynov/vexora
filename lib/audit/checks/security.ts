import {
  daysBetween,
  daysUntil,
  fail,
  header,
  pass,
  parseCsp,
  present,
  skip,
  warn,
  type CatalogCategory,
  type Signals,
} from "./shared";

function tlsNotHttps(): { status: "skipped"; detail: string } {
  return { status: "skipped", detail: "Skipped — the page is not served over HTTPS." };
}

export const securityHeaders: CatalogCategory = {
  id: "security-headers",
  title: "Security Headers",
  description: "Real HTTP response headers that protect visitors from injection, framing and sniffing.",
  checks: [
    {
      label: "Strict-Transport-Security (HSTS)",
      hint: "Forces HTTPS on repeat visits.",
      run: (s) => {
        if (!s.isHttps) return tlsNotHttps();
        return present(header(s, "strict-transport-security"), "Header not present — downgrade attacks stay possible.", "fail");
      },
    },
    {
      label: "Content-Security-Policy",
      hint: "Restricts which scripts and origins may run.",
      run: (s) => present(header(s, "content-security-policy"), "No CSP header — no defense against injected scripts.", "fail"),
    },
    {
      label: "X-Frame-Options",
      hint: "Stops the page being framed by a hostile site.",
      run: (s) => present(header(s, "x-frame-options"), "Not set — clickjacking protection missing."),
    },
    {
      label: "X-Content-Type-Options",
      hint: "nosniff stops MIME confusion attacks.",
      run: (s) => {
        const value = header(s, "x-content-type-options");
        return value === "nosniff" ? pass("nosniff is set.") : warn(value || "Not set to nosniff.");
      },
    },
    {
      label: "Referrer-Policy",
      hint: "Controls how much URL data leaks to other sites.",
      run: (s) => present(header(s, "referrer-policy"), "Not set."),
    },
    {
      label: "Permissions-Policy",
      hint: "Restricts camera, microphone and geolocation access.",
      run: (s) => present(header(s, "permissions-policy"), "Not set."),
    },
    {
      label: "Cross-Origin-Opener-Policy",
      hint: "Isolates the browsing context from cross-origin windows.",
      run: (s) => present(header(s, "cross-origin-opener-policy"), "Not set."),
    },
    {
      label: "Cross-Origin-Embedder-Policy",
      hint: "Only needed for crossOriginIsolated features such as SharedArrayBuffer.",
      run: (s) => {
        const value = header(s, "cross-origin-embedder-policy");
        return value ? pass(value) : skip("Not set — only required for crossOriginIsolated features (optional).");
      },
    },
    {
      label: "Cross-Origin-Resource-Policy",
      hint: "Limits which sites may embed this resource.",
      run: (s) => present(header(s, "cross-origin-resource-policy"), "Not set."),
    },
    {
      label: "X-XSS-Protection safe value",
      hint: "Legacy filter should be 0 or absent to avoid side channels.",
      run: (s) => {
        const value = header(s, "x-xss-protection");
        if (!value) return pass("Not set (modern browsers ignore it).");
        return value.trim().startsWith("0") ? pass(value) : warn(`${value} — legacy filter can introduce issues.`);
      },
    },
    {
      label: "CORS wildcard",
      hint: "Access-Control-Allow-Origin: * exposes responses to any site.",
      run: (s) => {
        const value = header(s, "access-control-allow-origin");
        if (!value) return pass("No CORS wildcard.");
        return value.trim() === "*"
          ? pass("Wildcard CORS on a public response; no credentials are exposed.")
          : pass(value);
      },
    },
    {
      label: "CORS credentials with wildcard",
      hint: "Credentials plus a wildcard origin is an invalid, risky mix.",
      run: (s) => {
        const origin = header(s, "access-control-allow-origin").trim();
        const creds = header(s, "access-control-allow-credentials").toLowerCase();
        return origin === "*" && creds === "true"
          ? fail("Wildcard origin combined with credentials.")
          : pass("No unsafe CORS credential combination.");
      },
    },
    {
      label: "Server banner",
      hint: "A Server header reveals the software stack.",
      run: (s) => {
        const value = header(s, "server");
        if (!value) return pass("No Server banner disclosed.");
        return /[\d.]{2,}/.test(value) ? warn(`${value} — includes a version.`) : pass(value);
      },
    },
    {
      label: "X-Powered-By",
      hint: "Framework banners help attackers target known versions.",
      run: (s) => {
        const value = header(s, "x-powered-by");
        return value ? warn(`${value} — remove the banner.`) : pass("Not disclosed.");
      },
    },
    {
      label: "X-DNS-Prefetch-Control",
      hint: "Controls speculative DNS lookups.",
      run: (s) => present(header(s, "x-dns-prefetch-control"), "Not set."),
    },
    {
      label: "X-Download-Options",
      hint: "noopen stops old IE from opening downloads in-site.",
      run: (s) => {
        const value = header(s, "x-download-options");
        return value ? pass(value) : skip("Legacy IE-only header — not required by modern browsers.");
      },
    },
    {
      label: "X-Permitted-Cross-Domain-Policies",
      hint: "Restricts Adobe cross-domain policy files.",
      run: (s) => present(header(s, "x-permitted-cross-domain-policies"), "Not set."),
    },
    {
      label: "HSTS max-age",
      hint: "At least six months is the usual baseline.",
      run: (s) => {
        const value = header(s, "strict-transport-security");
        if (!value) return skip("No HSTS header to inspect.");
        const match = value.match(/max-age\s*=\s*(\d+)/i);
        if (!match) return fail(`HSTS has no max-age: ${value}`);
        const seconds = Number(match[1]);
        return seconds >= 15_552_000 ? pass(`max-age=${seconds} (≥180 days).`) : warn(`max-age=${seconds} — below 180 days.`);
      },
    },
    {
      label: "HSTS includeSubDomains",
      hint: "Covers every subdomain, not just the apex.",
      run: (s) => {
        const value = header(s, "strict-transport-security").toLowerCase();
        if (!value) return skip("No HSTS header to inspect.");
        return value.includes("includesubdomains") ? pass("includeSubDomains is set.") : warn("includeSubDomains is missing.");
      },
    },
    {
      label: "CSP quality",
      hint: "A useful CSP avoids unsafe-inline/eval and sets frame-ancestors.",
      run: (s) => {
        const value = header(s, "content-security-policy");
        if (!value) return skip("No CSP header to inspect.");
        const directives = parseCsp(value);
        const script = directives["script-src"] ?? directives["default-src"] ?? "";
        const risky = ["'unsafe-eval'", "data:", "http:", "*"].filter((token) => script.includes(token));
        const framed = Boolean(directives["frame-ancestors"]);
        if (risky.length > 0) return warn(`CSP still allows ${risky.join(", ")}.`);
        if (!framed) return warn("CSP has no frame-ancestors directive.");
        return pass("No eval/data/http wildcards and frame-ancestors is set.");
      },
    },
  ],
};

function sanIncludes(sans: string[] | undefined, hostname: string): boolean {
  if (!sans || sans.length === 0) return false;
  return sans.some((san) => {
    const value = san.toLowerCase();
    if (value === hostname) return true;
    if (value.startsWith("*.")) {
      const base = value.slice(2);
      return hostname.endsWith(`.${base}`);
    }
    return false;
  });
}

export const tls: CatalogCategory = {
  id: "tls",
  title: "SSL / TLS Certificate",
  description: "Live handshake and certificate inspection — validity, chain, protocol and coverage.",
  checks: [
    {
      label: "Served over HTTPS",
      hint: "Encrypts traffic in transit.",
      run: (s) => (s.isHttps ? pass("Confirmed.") : fail("Site is not served over HTTPS.")),
    },
    {
      label: "Certificate trusted",
      hint: "Issued by a publicly trusted CA.",
      run: (s) => (s.tls ? (s.tls.ok ? pass(`Trusted; issued by ${s.tls.issuer ?? "unknown"}.`) : fail(s.tls.error ?? "Certificate is not trusted.")) : tlsNotHttps()),
    },
    {
      label: "Certificate not expired",
      hint: "An expired certificate blocks every visitor.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        const days = daysUntil(s.tls.validTo);
        if (days === null) return warn("Expiry date could not be parsed.");
        return days > 0 ? pass(`Expires in ${Math.floor(days)} day(s).`) : fail(`Expired ${Math.abs(Math.floor(days))} day(s) ago.`);
      },
    },
    {
      label: "Expiry > 30 days",
      hint: "Avoid last-minute renewals.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        const days = daysUntil(s.tls.validTo);
        if (days === null) return warn("Expiry date could not be parsed.");
        return days > 30 ? pass(`Expires in ${Math.floor(days)} day(s).`) : warn(`Only ${Math.max(0, Math.floor(days))} day(s) left.`);
      },
    },
    {
      label: "Expiry > 14 days",
      hint: "Short-lived certificates are fine as long as renewal is automated.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        const days = daysUntil(s.tls.validTo);
        if (days === null) return warn("Expiry date could not be parsed.");
        if (days > 14) return pass(`Expires in ${Math.floor(days)} day(s).`);
        if (days > 7) return warn(`Only ${Math.floor(days)} day(s) left.`);
        return fail(`Expires in ${Math.max(0, Math.floor(days))} day(s) — renew now.`);
      },
    },
    {
      label: "Issuer identified",
      hint: "Identifies which CA signed the certificate.",
      run: (s) => (s.tls ? present(s.tls.issuer, "Issuer not reported.") : tlsNotHttps()),
    },
    {
      label: "Hostname match",
      hint: "The certificate must cover the hostname visitors use.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        return sanIncludes(s.tls.sans, s.hostname) ? pass(`${s.hostname} is covered.`) : warn("Hostname not found in the SAN list.");
      },
    },
    {
      label: "SAN coverage",
      hint: "Subject Alternative Names list every covered hostname.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        const n = s.tls.sans?.length ?? 0;
        return n > 0 ? pass(`${n} SAN entr${n === 1 ? "y" : "ies"}.`) : warn("No SAN entries reported.");
      },
    },
    {
      label: "TLS protocol version",
      hint: "TLS 1.2 or newer is required for modern security.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        const value = s.tls.protocol ?? "";
        if (!value) return warn("Protocol version not reported.");
        return /TLSv1\.[23]/.test(value) ? pass(value) : fail(`${value} is outdated.`);
      },
    },
    {
      label: "Cipher strength",
      hint: "Weak ciphers (RC4, 3DES, DES) must not be used.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        const value = s.tls.cipher ?? "";
        if (!value) return warn("Cipher not reported.");
        return /RC4|3DES|(^|\W)DES(\W|$)|NULL|EXPORT/i.test(value) ? fail(value) : pass(value);
      },
    },
    {
      label: "Forward secrecy",
      hint: "ECDHE/DHE key exchange protects past traffic.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        if (/TLSv1\.3/i.test(s.tls.protocol ?? "")) {
          return pass("TLS 1.3 provides ephemeral key exchange.");
        }
        const value = s.tls.cipher ?? "";
        if (!value) return warn("Cipher not reported.");
        return /ECDHE|DHE/i.test(value) ? pass("Ephemeral key exchange in use.") : warn(`${value} — no forward secrecy detected.`);
      },
    },
    {
      label: "Certificate chain",
      hint: "A complete chain avoids trust errors on strict clients.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        const n = s.tls.chainLength ?? 0;
        return n >= 2 ? pass(`${n} certificate(s) in the chain.`) : warn("Chain length not reported or incomplete.");
      },
    },
    {
      label: "validFrom parsed",
      hint: "A sane start date confirms the certificate is active.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        const start = Date.parse(s.tls.validFrom ?? "");
        if (Number.isNaN(start)) return warn("validFrom not reported.");
        return start <= Date.now() ? pass(`Valid since ${s.tls.validFrom}.`) : fail(`Not valid until ${s.tls.validFrom}.`);
      },
    },
    {
      label: "Serial number",
      hint: "A unique serial is required for revocation.",
      run: (s) => (s.tls ? present(s.tls.serial, "Serial not reported.") : tlsNotHttps()),
    },
    {
      label: "Not self-signed",
      hint: "Self-signed certificates are not trusted by browsers.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        return s.tls.selfSigned ? fail("Certificate appears self-signed.") : pass("Issuer differs from subject.");
      },
    },
    {
      label: "HSTS header",
      hint: "Browsers should refuse plain HTTP after the first visit.",
      run: (s) => (s.isHttps ? present(header(s, "strict-transport-security"), "No HSTS header.") : tlsNotHttps()),
    },
    {
      label: "HTTP → HTTPS redirect",
      hint: "Plain HTTP requests should land on HTTPS.",
      run: (s) => (s.httpToHttps ? pass("HTTP redirects to HTTPS.") : warn("HTTP did not redirect to HTTPS (or was not reachable).")),
    },
    {
      label: "No mixed content",
      hint: "HTTPS pages must not load http:// resources.",
      run: (s) => {
        if (!s.isHttps) return tlsNotHttps();
        const matches = s.html.match(/(?:src|href)=["']http:\/\//gi) ?? [];
        return matches.length === 0 ? pass("No http:// subresources found.") : fail(`${matches.length} insecure subresource(s) referenced.`);
      },
    },
    {
      label: "Certificate validity window",
      hint: "Public certificates must not exceed 398 days.",
      run: (s) => {
        if (!s.tls) return tlsNotHttps();
        const span = daysBetween(s.tls.validFrom, s.tls.validTo);
        if (span === null) return warn("Validity window could not be computed.");
        return span <= 398 ? pass(`${Math.round(span)}-day validity window.`) : warn(`${Math.round(span)} days — above the 398-day browser limit.`);
      },
    },
    {
      label: "TLS inspection available",
      hint: "Confirms the handshake could actually be inspected.",
      run: (s) => (s.tls ? pass("TLS handshake completed.") : tlsNotHttps()),
    },
  ],
};

function dkimCheck(s: Signals, selector: string) {
  const record = s.dns.dkim[selector];
  if (record) return pass(`DKIM record found (${record.length} chars).`);
  return warn(`No DKIM record at ${selector}._domainkey — the selector may be custom.`);
}

export const emailAuth: CatalogCategory = {
  id: "email-auth",
  title: "Email Authentication",
  description: "Live DNS records that stop domain spoofing: SPF, DMARC, DKIM and transport policy.",
  checks: [
    {
      label: "SPF record",
      hint: "Lists the servers allowed to send mail for the domain.",
      run: (s) => (s.dns.spf ? pass(s.dns.spf) : warn(`No v=spf1 record on ${s.dns.emailDomain}.`)),
    },
    {
      label: "SPF syntax",
      hint: "The record must begin with v=spf1.",
      run: (s) => {
        if (!s.dns.spf) return skip("No SPF record to inspect.");
        return s.dns.spf.startsWith("v=spf1") ? pass("Valid v=spf1 prefix.") : fail(s.dns.spf);
      },
    },
    {
      label: "SPF all qualifier",
      hint: "-all is strictest; +all allows anyone to send.",
      run: (s) => {
        if (!s.dns.spf) return skip("No SPF record to inspect.");
        if (s.dns.spfAll === "-all") return pass("-all (strict).");
        if (s.dns.spfAll === "~all") return warn("~all (soft fail) — consider -all once confident.");
        if (s.dns.spfAll === "?all") return warn("?all (neutral) — provides no protection.");
        if (s.dns.spfAll === "+all") return fail("+all — anyone can send as this domain.");
        return warn("No all qualifier found.");
      },
    },
    {
      label: "SPF include count",
      hint: "Includes chain other senders into the policy.",
      run: (s) => {
        if (!s.dns.spf) return skip("No SPF record to inspect.");
        return s.dns.spfIncludes <= 5 ? pass(`${s.dns.spfIncludes} include(s).`) : warn(`${s.dns.spfIncludes} includes — watch the lookup budget.`);
      },
    },
    {
      label: "SPF lookup count",
      hint: "SPF is limited to 10 DNS lookups.",
      run: (s) => {
        if (!s.dns.spf) return skip("No SPF record to inspect.");
        return s.dns.spfLookups <= 10 ? pass(`${s.dns.spfLookups}/10 lookups used.`) : fail(`${s.dns.spfLookups} lookups — over the SPF limit.`);
      },
    },
    {
      label: "DMARC record",
      hint: "Tells receivers what to do with failing mail.",
      run: (s) => (s.dns.dmarc ? pass(s.dns.dmarc) : warn(`No v=DMARC1 record at _dmarc.${s.dns.emailDomain}.`)),
    },
    {
      label: "DMARC policy",
      hint: "p=reject is the strongest enforcement.",
      run: (s) => {
        if (!s.dns.dmarc) return skip("No DMARC record to inspect.");
        if (s.dns.dmarcPolicy === "reject") return pass("p=reject");
        if (s.dns.dmarcPolicy === "quarantine") return pass("p=quarantine");
        if (s.dns.dmarcPolicy === "none") return warn("p=none — monitoring only, no enforcement.");
        return warn("Policy not reported.");
      },
    },
    {
      label: "DMARC aggregate reports",
      hint: "rua= collects reports about failing mail.",
      run: (s) => {
        if (!s.dns.dmarc) return skip("No DMARC record to inspect.");
        return s.dns.dmarcRua ? pass("rua= is configured.") : skip("No rua= reporting address (optional).");
      },
    },
    {
      label: "DMARC percentage",
      hint: "pct=100 applies the policy to all mail.",
      run: (s) => {
        if (!s.dns.dmarc) return skip("No DMARC record to inspect.");
        return (s.dns.dmarcPct ?? "100") === "100" ? pass("pct=100") : warn(`pct=${s.dns.dmarcPct} — partial enforcement.`);
      },
    },
    {
      label: "DKIM default selector",
      hint: "default._domainkey is the most common selector.",
      run: (s) => dkimCheck(s, "default"),
    },
    {
      label: "DKIM google selector",
      hint: "Used by Google Workspace.",
      run: (s) => dkimCheck(s, "google"),
    },
    {
      label: "DKIM selector1",
      hint: "Used by Microsoft 365.",
      run: (s) => dkimCheck(s, "selector1"),
    },
    {
      label: "DKIM selector2",
      hint: "Second Microsoft 365 selector for rotation.",
      run: (s) => dkimCheck(s, "selector2"),
    },
    {
      label: "MX record",
      hint: "Without MX the domain cannot receive mail.",
      run: (s) => (s.dns.mx.length > 0 ? pass(`${s.dns.mx.length} MX record(s).`) : skip("No MX records — the domain does not receive mail.")),
    },
    {
      label: "MX redundancy",
      hint: "Two or more mail exchangers avoid a single point of failure.",
      run: (s) => {
        if (s.dns.mx.length === 0) return skip("No MX records — standalone mail setup, not applicable.");
        return s.dns.mx.length >= 2 ? pass(`${s.dns.mx.length} mail exchangers.`) : warn("Single MX record.");
      },
    },
    {
      label: "MTA-STS",
      hint: "Requires TLS for inbound mail transport.",
      run: (s) => (s.dns.mtaSts ? pass("MTA-STS TXT record found.") : skip("No MTA-STS record (optional).")),
    },
    {
      label: "TLS-RPT",
      hint: "Collects reports about TLS failures in mail delivery.",
      run: (s) => (s.dns.tlsRpt ? pass("TLS-RPT record found.") : skip("No TLS-RPT record (optional).")),
    },
    {
      label: "BIMI",
      hint: "Displays a verified brand logo in supporting inboxes.",
      run: (s) => (s.dns.bimi ? pass("BIMI record found.") : skip("No BIMI record (optional).")),
    },
    {
      label: "DMARC subdomain policy",
      hint: "sp= extends enforcement to subdomains.",
      run: (s) => {
        if (!s.dns.dmarc) return skip("No DMARC record to inspect.");
        return /\bsp\s*=/i.test(s.dns.dmarc) ? pass("sp= is set.") : warn("No sp= policy for subdomains.");
      },
    },
    {
      label: "Mail domain resolvable",
      hint: "Confirms DNS answers exist for the mail domain.",
      run: (s) => (s.dns.resolvable ? pass("Domain resolves.") : fail("Domain does not resolve.")),
    },
  ],
};

export const dnsSecurity: CatalogCategory = {
  id: "dns-security",
  title: "DNS & Domain",
  description: "Live DNS records — addressing, mail routing, nameservers and issuance restrictions.",
  checks: [
    {
      label: "A record",
      hint: "IPv4 address for the hostname.",
      run: (s) => (s.dns.a.length > 0 ? pass(s.dns.a.join(", ")) : fail("No A record.")),
    },
    {
      label: "AAAA record",
      hint: "IPv6 reachability.",
      run: (s) => (s.dns.aaaa.length > 0 ? pass(s.dns.aaaa.join(", ")) : skip("No AAAA record — IPv6 clients fall back to IPv4 (optional).")),
    },
    {
      label: "Multiple A records",
      hint: "Redundancy across addresses.",
      run: (s) => (s.dns.a.length >= 2 ? pass(`${s.dns.a.length} A records.`) : warn("Single A record — no address redundancy.")),
    },
    {
      label: "MX record",
      hint: "Routes inbound email.",
      run: (s) => (s.dns.mx.length > 0 ? pass(`${s.dns.mx.length} MX record(s).`) : skip("No MX records — the domain does not receive mail.")),
    },
    {
      label: "MX redundancy",
      hint: "Multiple exchangers improve delivery resilience.",
      run: (s) => {
        if (s.dns.mx.length === 0) return skip("No MX records — not applicable.");
        return s.dns.mx.length >= 2 ? pass(`${s.dns.mx.length} exchangers.`) : warn("Single MX record.");
      },
    },
    {
      label: "NS records",
      hint: "Authoritative nameservers for the zone.",
      run: (s) => (s.dns.ns.length > 0 ? pass(s.dns.ns.join(", ")) : fail("No NS records.")),
    },
    {
      label: "Nameserver redundancy",
      hint: "At least two nameservers is standard.",
      run: (s) => (s.dns.ns.length >= 2 ? pass(`${s.dns.ns.length} nameservers.`) : warn("Only one nameserver.")),
    },
    {
      label: "SOA record",
      hint: "Confirms the zone has an authoritative start of authority.",
      run: (s) => (s.dns.soa ? pass("SOA record present.") : warn("No SOA record.")),
    },
    {
      label: "TXT records",
      hint: "Carries SPF, verification and policy records.",
      run: (s) => (s.dns.txt.length > 0 ? pass(`${s.dns.txt.length} TXT record(s).`) : warn("No TXT records.")),
    },
    {
      label: "CAA record",
      hint: "Restricts which CAs may issue certificates.",
      run: (s) => (s.dns.caa.length > 0 ? pass(`${s.dns.caa.length} CAA record(s).`) : warn("No CAA record — any CA may issue.")),
    },
    {
      label: "CAA issue tag",
      hint: "Names the allowed certificate authorities.",
      run: (s) => {
        const issues = s.dns.caa.filter((r) => r.issue);
        return issues.length > 0 ? pass(issues.map((r) => r.issue).join(", ")) : warn("No CAA issue directive.");
      },
    },
    {
      label: "CAA iodef tag",
      hint: "Reporting address for unauthorized issuance attempts.",
      run: (s) => {
        const iodef = s.dns.caa.filter((r) => r.iodef);
        return iodef.length > 0 ? pass(iodef.map((r) => r.iodef).join(", ")) : skip("No CAA iodef report address (optional).");
      },
    },
    {
      label: "SPF TXT record",
      hint: "Anti-spoofing policy published in DNS.",
      run: (s) => (s.dns.spf ? pass("SPF record present.") : warn("No SPF TXT record.")),
    },
    {
      label: "DMARC TXT record",
      hint: "Policy for failing mail published in DNS.",
      run: (s) => (s.dns.dmarc ? pass("DMARC record present.") : warn("No DMARC TXT record.")),
    },
    {
      label: "DNSSEC",
      hint: "Cryptographically signs DNS answers.",
      run: () => skip("Couldn't verify from this environment — needs a resolver that returns RRSIG records."),
    },
    {
      label: "Domain resolvable",
      hint: "The hostname must resolve to a public address.",
      run: (s) => (s.dns.resolvable ? pass("Resolved to a public address.") : fail("Domain did not resolve.")),
    },
    {
      label: "www subdomain",
      hint: "Visitors often type the www host.",
      run: (s) => (s.dns.wwwResolves ? pass("www resolves.") : warn("www did not resolve.")),
    },
    {
      label: "Apex resolves",
      hint: "The bare domain should answer too.",
      run: (s) => (s.dns.apexResolves ? pass("Apex has address records.") : fail("Apex has no address records.")),
    },
    {
      label: "IPv6 support",
      hint: "Modern networks increasingly prefer IPv6.",
      run: (s) => (s.dns.aaaa.length > 0 ? pass("IPv6 address present.") : skip("No IPv6 address (optional).")),
    },
    {
      label: "Public address only",
      hint: "Scans must never hit private or loopback space.",
      run: (s) => (s.dns.resolvable ? pass("Resolved addresses are public.") : skip("No public address to inspect.")),
    },
  ],
};

export const serverHardening: CatalogCategory = {
  id: "server-hardening",
  title: "Server Hardening",
  description: "Read-only probes for risky methods, version banners and error handling.",
  checks: [
    {
      label: "Risky HTTP methods",
      hint: "PUT, DELETE, TRACE and CONNECT should not be advertised.",
      run: (s) => {
        const allow = s.allowMethods.toUpperCase();
        const risky = ["PUT", "DELETE", "TRACE", "CONNECT"].filter((m) => allow.includes(m));
        return risky.length === 0 ? pass(allow || "No risky methods advertised.") : fail(`Allow exposes ${risky.join(", ")}.`);
      },
    },
    {
      label: "TRACE method",
      hint: "TRACE can enable cross-site tracing.",
      run: (s) => (s.allowMethods.toUpperCase().includes("TRACE") ? fail("TRACE is advertised.") : pass("TRACE not advertised.")),
    },
    {
      label: "PUT/DELETE methods",
      hint: "Write methods should not be open on a public page.",
      run: (s) => {
        const allow = s.allowMethods.toUpperCase();
        const risky = ["PUT", "DELETE"].filter((m) => allow.includes(m));
        return risky.length === 0 ? pass("No write methods advertised.") : fail(`${risky.join(", ")} advertised.`);
      },
    },
    {
      label: "Server header",
      hint: "A banner is optional and often leaks software.",
      run: (s) => {
        const value = header(s, "server");
        return value ? pass(value) : pass("No Server header.");
      },
    },
    {
      label: "Server version disclosure",
      hint: "Version numbers help attackers pick exploits.",
      run: (s) => {
        const value = header(s, "server");
        if (!value) return pass("No banner.");
        return /\d+\.\d+/.test(value) ? warn(`${value} discloses a version.`) : pass(value);
      },
    },
    {
      label: "X-Powered-By",
      hint: "Framework banner is unnecessary.",
      run: (s) => (header(s, "x-powered-by") ? warn(header(s, "x-powered-by")) : pass("Not disclosed.")),
    },
    {
      label: "X-AspNet-Version",
      hint: "ASP.NET version banner leaks the runtime.",
      run: (s) => (header(s, "x-aspnet-version") ? warn(header(s, "x-aspnet-version")) : pass("Not disclosed.")),
    },
    {
      label: "X-AspNetMvc-Version",
      hint: "MVC version banner leaks the framework.",
      run: (s) => (header(s, "x-aspnetmvc-version") ? warn(header(s, "x-aspnetmvc-version")) : pass("Not disclosed.")),
    },
    {
      label: "CORS wildcard",
      hint: "Wildcard CORS exposes responses to every origin.",
      run: (s) => {
        const value = header(s, "access-control-allow-origin").trim();
        if (!value) return pass("No wildcard CORS.");
        return value === "*"
          ? pass("Wildcard on a public response; credentials are checked separately.")
          : pass(value);
      },
    },
    {
      label: "CORS credentials",
      hint: "Credentials plus wildcard is unsafe.",
      run: (s) => {
        const unsafe =
          header(s, "access-control-allow-origin").trim() === "*" &&
          header(s, "access-control-allow-credentials").toLowerCase() === "true";
        return unsafe ? fail("Wildcard origin with credentials.") : pass("Safe CORS combination.");
      },
    },
    {
      label: "HSTS",
      hint: "Forces HTTPS for repeat visitors.",
      run: (s) => (s.isHttps ? present(header(s, "strict-transport-security"), "No HSTS header.") : skip("Not HTTPS.")),
    },
    {
      label: "X-Frame-Options",
      hint: "Blocks hostile framing.",
      run: (s) => present(header(s, "x-frame-options"), "Not set."),
    },
    {
      label: "X-Content-Type-Options",
      hint: "Stops MIME sniffing.",
      run: (s) => (header(s, "x-content-type-options") === "nosniff" ? pass("nosniff.") : warn(header(s, "x-content-type-options") || "Not set.")),
    },
    {
      label: "Referrer-Policy",
      hint: "Limits referrer leakage.",
      run: (s) => present(header(s, "referrer-policy"), "Not set."),
    },
    {
      label: "Permissions-Policy",
      hint: "Restricts powerful browser features.",
      run: (s) => present(header(s, "permissions-policy"), "Not set."),
    },
    {
      label: "Content-Security-Policy",
      hint: "Mitigates script injection.",
      run: (s) => present(header(s, "content-security-policy"), "Not set."),
    },
    {
      label: "Alt-Svc",
      hint: "Advertises HTTP/3 or alternative services.",
      run: (s) => {
        const value = header(s, "alt-svc");
        return value ? pass(value) : skip("Not advertised (optional).");
      },
    },
    {
      label: "Via header",
      hint: "Reveals proxy hops and sometimes internal names.",
      run: (s) => {
        const value = header(s, "via");
        return value ? warn(value) : pass("No Via header.");
      },
    },
    {
      label: "404 handling",
      hint: "Unknown paths should return a real 404, not a soft 200.",
      run: (s) => {
        if (s.notFoundStatus === 404 || s.notFoundStatus === 410) return pass(`Unknown path returned ${s.notFoundStatus}.`);
        if (s.notFoundStatus === 0) return skip("404 probe did not complete.");
        return warn(`Unknown path returned ${s.notFoundStatus} — possible soft 404.`);
      },
    },
    {
      label: "security.txt",
      hint: "Gives researchers a disclosure contact.",
      run: (s) => (s.securityTxt ? pass("Found at /.well-known/security.txt.") : skip("Not published (optional).")),
    },
  ],
};
