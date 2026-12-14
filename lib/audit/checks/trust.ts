import {
  count,
  fail,
  header,
  pass,
  present,
  securityTxtField,
  skip,
  warn,
  type CatalogCategory,
  type Signals,
} from "./shared";

function links(s: Signals): { href: string; text: string }[] {
  const out: { href: string; text: string }[] = [];
  s.$("a[href]").each((_: number, el: unknown) => {
    out.push({
      href: String(s.$(el).attr("href") ?? "").toLowerCase(),
      text: s.$(el).text().trim().toLowerCase(),
    });
  });
  return out;
}

function hasKeywordLink(s: Signals, pattern: RegExp): string | null {
  const match = links(s).find((link) => pattern.test(link.href) || pattern.test(link.text));
  return match ? match.href : null;
}

function jsonLdText(s: Signals): string {
  let text = "";
  s.$('script[type="application/ld+json"]').each((_: number, el: unknown) => {
    text += s.$(el).contents().text();
  });
  return text;
}

export const trustSignals: CatalogCategory = {
  id: "trust-signals",
  title: "Trust & Compliance",
  description: "Disclosure policies, legal pages and signals that make a site feel accountable.",
  checks: [
    {
      label: "security.txt",
      hint: "A disclosure policy gives researchers a contact.",
      run: (s) => (s.securityTxt ? pass("Found at /.well-known/security.txt.") : skip("Not published (optional).")),
    },
    {
      label: "security.txt contact",
      hint: "The file must name a reachable contact.",
      run: (s) => {
        const contact = securityTxtField(s.securityTxt, "Contact");
        return s.securityTxt ? present(contact, "security.txt has no Contact field.") : skip("No security.txt.");
      },
    },
    {
      label: "security.txt expires",
      hint: "An expiry keeps the policy from going stale.",
      run: (s) => {
        const expires = securityTxtField(s.securityTxt, "Expires");
        if (!s.securityTxt) return skip("No security.txt.");
        if (!expires) return warn("No Expires field.");
        const time = Date.parse(expires);
        return Number.isNaN(time) ? warn(`Expires is not a valid date: ${expires}`) : time > Date.now() ? pass(`Valid until ${expires}.`) : fail(`Expired on ${expires}.`);
      },
    },
    {
      label: "Privacy policy",
      hint: "Required by most privacy laws.",
      run: (s) => {
        const link = hasKeywordLink(s, /privacy/);
        return link ? pass(link) : fail("No privacy policy link found.");
      },
    },
    {
      label: "Terms of service",
      hint: "Sets the rules for using the site.",
      run: (s) => {
        const link = hasKeywordLink(s, /\bterms\b|tos|eula/);
        return link ? pass(link) : warn("No terms link found.");
      },
    },
    {
      label: "Cookie policy",
      hint: "Explains cookies and tracking.",
      run: (s) => {
        const link = hasKeywordLink(s, /cookie/);
        return link ? pass(link) : warn("No cookie policy link found.");
      },
    },
    {
      label: "Contact page",
      hint: "Visitors need a way to reach the organisation.",
      run: (s) => {
        const link = hasKeywordLink(s, /contact/);
        return link ? pass(link) : warn("No contact link found.");
      },
    },
    {
      label: "About page",
      hint: "Explains who is behind the site.",
      run: (s) => {
        const link = hasKeywordLink(s, /about/);
        return link ? pass(link) : warn("No about link found.");
      },
    },
    {
      label: "Sitemap link",
      hint: "A human-facing sitemap helps navigation.",
      run: (s) => {
        const link = hasKeywordLink(s, /sitemap/);
        return link ? pass(link) : skip("No HTML sitemap link.");
      },
    },
    {
      label: "robots.txt",
      hint: "Crawl policy published at the root.",
      run: (s) => (s.robots ? pass("Present.") : fail("Not found.")),
    },
    {
      label: "Favicon",
      hint: "A small credibility signal in tabs.",
      run: (s) => (count(s, 'link[rel*="icon"]') > 0 ? pass("Linked.") : warn("Not linked.")),
    },
    {
      label: "Web app manifest",
      hint: "Makes the site installable and brandable.",
      run: (s) => present(s.$('link[rel="manifest"]').attr("href"), "Not linked."),
    },
    {
      label: "HTTPS",
      hint: "Encrypts traffic and enables modern APIs.",
      run: (s) => (s.isHttps ? pass("Enabled.") : fail("Not enabled.")),
    },
    {
      label: "HSTS",
      hint: "Prevents protocol downgrade on repeat visits.",
      run: (s) => (s.isHttps ? present(header(s, "strict-transport-security"), "No HSTS header.") : skip("Not HTTPS.")),
    },
    {
      label: "No mixed content",
      hint: "Secure pages must not load insecure assets.",
      run: (s) => {
        if (!s.isHttps) return skip("Not HTTPS.");
        const n = (s.html.match(/(?:src|href)=["']http:\/\//gi) ?? []).length;
        return n === 0 ? pass("No insecure subresources.") : fail(`${n} insecure subresource(s).`);
      },
    },
    {
      label: "Copyright notice",
      hint: "Shows the site is maintained.",
      run: (s) => (/(?:©|copyright)/i.test(s.text) ? pass("Copyright notice found.") : warn("No copyright notice.")),
    },
    {
      label: "Accessibility statement",
      hint: "Documents the site's accessibility commitment.",
      run: (s) => {
        const link = hasKeywordLink(s, /accessibility/);
        return link ? pass(link) : skip("No accessibility statement link.");
      },
    },
    {
      label: "Status page",
      hint: "Gives users a place to check incidents.",
      run: (s) => {
        const link = hasKeywordLink(s, /status/);
        return link ? pass(link) : skip("No status page link.");
      },
    },
    {
      label: "Organization schema",
      hint: "JSON-LD Organization helps machines identify the publisher.",
      run: (s) => {
        const schema = jsonLdText(s);
        return /"@type"\s*:\s*"(organization|localbusiness|corporation)"/i.test(schema)
          ? pass("Organization schema found.")
          : warn("No Organization JSON-LD.");
      },
    },
    {
      label: "Security disclosure link",
      hint: "A visible security contact builds trust.",
      run: (s) => {
        const link = hasKeywordLink(s, /security|vulnerability|responsible-disclosure/);
        return link || s.securityTxt ? pass(link ?? "security.txt present.") : skip("No disclosure link found.");
      },
    },
  ],
};

export const monetization: CatalogCategory = {
  id: "monetization",
  title: "Monetization Setup",
  description: "ads.txt, ad-network scripts and the hygiene around paid placements.",
  checks: [
    {
      label: "ads.txt",
      hint: "Declares authorised sellers of ad inventory.",
      run: (s) => (s.adsTxt ? pass("Found at /ads.txt.") : skip("Not found — only relevant if the site sells ads.")),
    },
    {
      label: "ads.txt records",
      hint: "Counts declared seller records.",
      run: (s) => {
        if (!s.adsTxt) return skip("No ads.txt.");
        const n = s.adsTxt.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#")).length;
        return n > 0 ? pass(`${n} record(s).`) : warn("ads.txt is empty.");
      },
    },
    {
      label: "ads.txt DIRECT records",
      hint: "Direct records identify inventory you control.",
      run: (s) => (s.adsTxt && /\bDIRECT\b/i.test(s.adsTxt) ? pass("DIRECT records present.") : skip("No DIRECT records.")),
    },
    {
      label: "ads.txt RESELLER records",
      hint: "Reseller records name downstream sellers.",
      run: (s) => (s.adsTxt && /\bRESELLER\b/i.test(s.adsTxt) ? pass("RESELLER records present.") : skip("No RESELLER records.")),
    },
    {
      label: "Ad network script",
      hint: "Detects a known ad-network loader.",
      run: (s) => {
        const hit = s.html.match(/doubleclick\.net|googlesyndication|adsystem\.amazon|adnxs|criteo/i);
        return hit ? warn(`Detected ${hit[0]}.`) : pass("No ad-network script.");
      },
    },
    {
      label: "Google AdSense",
      hint: "Detects the AdSense loader.",
      run: (s) => (/adsbygoogle|pagead2\.googlesyndication/i.test(s.html) ? warn("AdSense detected.") : pass("Not detected.")),
    },
    {
      label: "Google Ad Manager",
      hint: "Detects GPT/Ad Manager.",
      run: (s) => (/securepubads|googletag\./i.test(s.html) ? warn("Ad Manager detected.") : pass("Not detected.")),
    },
    {
      label: "Amazon ads",
      hint: "Detects Amazon advertising scripts.",
      run: (s) => (/adsystem\.amazon|amazon-adsystem/i.test(s.html) ? warn("Amazon ads detected.") : pass("Not detected.")),
    },
    {
      label: "Criteo",
      hint: "Detects Criteo retargeting.",
      run: (s) => (/criteo/i.test(s.html) ? warn("Criteo detected.") : pass("Not detected.")),
    },
    {
      label: "Prebid",
      hint: "Detects a header-bidding wrapper.",
      run: (s) => (/prebid/i.test(s.html) ? warn("Prebid detected.") : pass("Not detected.")),
    },
    {
      label: "Ad slots",
      hint: "Visible ad containers.",
      run: (s) => {
        const n = count(s, ".adsbygoogle, ins.adsbygoogle, [id*='ad-slot' i], [class*='ad-slot' i]");
        return n > 0 ? pass(`${n} ad slot(s).`) : skip("No ad slots found.");
      },
    },
    {
      label: "Ad preconnect",
      hint: "Warms up the ad exchange origin.",
      run: (s) => {
        let n = 0;
        s.$('link[rel="preconnect"]').each((_: number, el: unknown) => {
          if (/doubleclick|googlesyndication|adnxs|criteo|adsystem/i.test(String(s.$(el).attr("href") ?? ""))) n += 1;
        });
        return n > 0 ? pass(`${n} ad preconnect(s).`) : skip("No ad preconnects.");
      },
    },
    {
      label: "Ad iframes",
      hint: "Ad creative often renders in an iframe.",
      run: (s) => {
        let n = 0;
        s.$("iframe[src]").each((_: number, el: unknown) => {
          if (/doubleclick|googlesyndication|adnxs|criteo|adsystem/i.test(String(s.$(el).attr("src") ?? ""))) n += 1;
        });
        return n > 0 ? pass(`${n} ad iframe(s).`) : skip("No ad iframes.");
      },
    },
    {
      label: "Ad scripts async",
      hint: "Ad loaders should not block rendering.",
      run: (s) => {
        const scripts = s.$("script[src]").filter((_: number, el: unknown) =>
          /doubleclick|googlesyndication|adnxs|criteo|adsystem|adsbygoogle/i.test(String(s.$(el).attr("src") ?? ""))
        );
        if (scripts.length === 0) return skip("No ad scripts.");
        const blocking = scripts.filter((_: number, el: unknown) => s.$(el).attr("async") === undefined && s.$(el).attr("defer") === undefined).length;
        return blocking === 0 ? pass("All ad scripts are non-blocking.") : warn(`${blocking}/${scripts.length} ad scripts block.`);
      },
    },
    {
      label: "Ad scripts SRI",
      hint: "Integrity pins the ad loader bytes.",
      run: (s) => {
        const scripts = s.$("script[src]").filter((_: number, el: unknown) =>
          /doubleclick|googlesyndication|adnxs|criteo|adsystem|adsbygoogle/i.test(String(s.$(el).attr("src") ?? ""))
        );
        if (scripts.length === 0) return skip("No ad scripts.");
        const withSri = scripts.filter((_: number, el: unknown) => Boolean(s.$(el).attr("integrity"))).length;
        return withSri === scripts.length ? pass("All ad scripts use SRI.") : warn(`${withSri}/${scripts.length} use integrity.`);
      },
    },
    {
      label: "Sponsored links",
      hint: "Paid links should be marked rel=sponsored.",
      run: (s) => {
        const n = count(s, 'a[rel*="sponsored" i]');
        return n > 0 ? pass(`${n} sponsored link(s).`) : skip("No sponsored links.");
      },
    },
    {
      label: "Affiliate links",
      hint: "Affiliate links often use rel=sponsored.",
      run: (s) => {
        const n = links(s).filter((l) => /aff|ref=|affiliate|partner/i.test(l.href)).length;
        return n > 0 ? pass(`${n} possible affiliate link(s).`) : skip("No affiliate links detected.");
      },
    },
    {
      label: "Ad consent",
      hint: "Ad cookies normally require consent.",
      run: (s) => {
        const banner = count(s, '[class*="cookie" i], [id*="cookie" i], [class*="consent" i], [id*="consent" i]');
        const ads = s.adsTxt || /doubleclick|googlesyndication|adsystem|adnxs|criteo|adsbygoogle/i.test(s.html);
        if (banner > 0) return pass("Consent UI marker found.");
        return ads ? warn("No consent UI marker found alongside ads.") : skip("No ad inventory — ad consent is not applicable.");
      },
    },
    {
      label: "Ad privacy policy",
      hint: "Ad personalisation must be disclosed.",
      run: (s) => (hasKeywordLink(s, /privacy/) ? pass("Privacy policy link present.") : warn("No privacy policy link.")),
    },
    {
      label: "Ad inventory declared",
      hint: "ads.txt or ad slots should declare monetised inventory.",
      run: (s) => (s.adsTxt || count(s, ".adsbygoogle, ins.adsbygoogle") > 0 ? pass("Ad inventory detected.") : skip("No ad inventory detected.")),
    },
  ],
};

function cookieIsSecure(cookie: string): boolean {
  return /;\s*secure(?:;|$)/i.test(cookie);
}
function cookieIsHttpOnly(cookie: string): boolean {
  return /;\s*httponly(?:;|$)/i.test(cookie);
}
function cookieSameSite(cookie: string): string {
  const match = cookie.match(/;\s*samesite\s*=\s*([a-z]+)/i);
  return match ? match[1].toLowerCase() : "";
}

export const privacy: CatalogCategory = {
  id: "privacy",
  title: "Privacy & Cookies",
  description: "Cookie flags, consent surfaces and the trackers that set them.",
  checks: [
    {
      label: "Cookies set",
      hint: "Counts cookies on the first response.",
      run: (s) => {
        const n = s.cookies.length;
        return n === 0 ? pass("No cookies set on the first response.") : pass(`${n} cookie(s) set.`);
      },
    },
    {
      label: "Secure flag",
      hint: "Cookies must not travel over plain HTTP.",
      run: (s) => {
        if (s.cookies.length === 0) return skip("No cookies.");
        const insecure = s.cookies.filter((c) => !cookieIsSecure(c));
        return insecure.length === 0 ? pass("All cookies are Secure.") : warn(`${insecure.length}/${s.cookies.length} cookies lack Secure.`);
      },
    },
    {
      label: "HttpOnly flag",
      hint: "Stops JavaScript from reading sensitive cookies.",
      run: (s) => {
        if (s.cookies.length === 0) return skip("No cookies.");
        const exposed = s.cookies.filter((c) => !cookieIsHttpOnly(c));
        return exposed.length === 0 ? pass("All cookies are HttpOnly.") : warn(`${exposed.length}/${s.cookies.length} cookies lack HttpOnly.`);
      },
    },
    {
      label: "SameSite flag",
      hint: "Mitigates cross-site request forgery.",
      run: (s) => {
        if (s.cookies.length === 0) return skip("No cookies.");
        const missing = s.cookies.filter((c) => !cookieSameSite(c));
        return missing.length === 0 ? pass("All cookies declare SameSite.") : warn(`${missing.length}/${s.cookies.length} cookies lack SameSite.`);
      },
    },
    {
      label: "SameSite=None is Secure",
      hint: "SameSite=None only works with Secure.",
      run: (s) => {
        const bad = s.cookies.filter((c) => cookieSameSite(c) === "none" && !cookieIsSecure(c));
        return bad.length === 0 ? pass("No invalid SameSite=None cookie.") : fail(`${bad.length} SameSite=None cookie(s) lack Secure.`);
      },
    },
    {
      label: "__Host- prefix",
      hint: "Host-only cookies should use the __Host- prefix.",
      run: (s) => {
        const n = s.cookies.filter((c) => /^\s*__Host-/i.test(c)).length;
        return n > 0 ? pass(`${n} __Host- cookie(s).`) : skip("No __Host- cookies.");
      },
    },
    {
      label: "__Secure- prefix",
      hint: "Secure cookies can use the __Secure- prefix.",
      run: (s) => {
        const n = s.cookies.filter((c) => /^\s*__Secure-/i.test(c)).length;
        return n > 0 ? pass(`${n} __Secure- cookie(s).`) : skip("No __Secure- cookies.");
      },
    },
    {
      label: "Consent banner",
      hint: "Non-essential cookies need consent in many regions.",
      run: (s) => {
        const n = count(s, '[class*="cookie" i], [id*="cookie" i], [class*="consent" i], [id*="consent" i], [class*="gdpr" i]');
        if (n > 0) return pass(`${n} consent marker(s).`);
        const trackers = s.cookies.length > 0 || /google-analytics|googletagmanager|doubleclick|googlesyndication|facebook\.net\/tr|hotjar|clarity/i.test(s.html);
        return trackers ? warn("No consent UI marker found.") : skip("No cookies or trackers — a consent banner is not required.");
      },
    },
    {
      label: "Privacy policy",
      hint: "Explains data collection to visitors.",
      run: (s) => (hasKeywordLink(s, /privacy/) ? pass("Privacy policy linked.") : fail("No privacy policy link.")),
    },
    {
      label: "Cookie policy",
      hint: "Lists cookies and their purpose.",
      run: (s) => (hasKeywordLink(s, /cookie/) ? pass("Cookie policy linked.") : warn("No cookie policy link.")),
    },
    {
      label: "Terms of service",
      hint: "Sets expectations for data and use.",
      run: (s) => (hasKeywordLink(s, /\bterms\b|tos|eula/) ? pass("Terms linked.") : warn("No terms link.")),
    },
    {
      label: "GDPR mention",
      hint: "Signals EU privacy handling.",
      run: (s) => (/gdpr|general data protection regulation/i.test(s.text) ? pass("GDPR referenced.") : skip("No GDPR reference.")),
    },
    {
      label: "CCPA mention",
      hint: "Signals California privacy handling.",
      run: (s) => (/ccpa|california consumer privacy/i.test(s.text) ? pass("CCPA referenced.") : skip("No CCPA reference.")),
    },
    {
      label: "Analytics scripts",
      hint: "Analytics usually sets cookies.",
      run: (s) => {
        const n = s.$("script[src]").filter((_: number, el: unknown) =>
          /google-analytics|googletagmanager|plausible|umami|matomo|mixpanel|hotjar|clarity/i.test(String(s.$(el).attr("src") ?? ""))
        ).length;
        return n > 0 ? warn(`${n} analytics script(s).`) : pass("No analytics scripts detected.");
      },
    },
    {
      label: "Ad trackers",
      hint: "Ad tech follows visitors across sites.",
      run: (s) => (/doubleclick|googlesyndication|adnxs|criteo|facebook\.net\/tr/i.test(s.html) ? warn("Ad tracker detected.") : pass("No ad tracker detected.")),
    },
    {
      label: "Social trackers",
      hint: "Social embeds can profile visitors.",
      run: (s) => (/connect\.facebook\.net|platform\.twitter\.com|snap\.licdn\.com|tiktok\.com\/embed/i.test(s.html) ? warn("Social tracker detected.") : pass("No social tracker detected.")),
    },
    {
      label: "Fingerprinting scripts",
      hint: "Fingerprinting bypasses cookie consent.",
      run: (s) => (/fingerprintjs|fingerprint2|clientjs|canvas fingerprint/i.test(s.html) ? fail("Fingerprinting library detected.") : pass("No fingerprinting library.")),
    },
    {
      label: "Tracker preconnects",
      hint: "Preconnects reveal tracking origins.",
      run: (s) => {
        let n = 0;
        s.$('link[rel="preconnect"]').each((_: number, el: unknown) => {
          if (/doubleclick|googlesyndication|facebook|analytics|segment|hotjar/i.test(String(s.$(el).attr("href") ?? ""))) n += 1;
        });
        return n === 0 ? pass("No tracker preconnects.") : warn(`${n} tracker preconnect(s).`);
      },
    },
    {
      label: "Email collection forms",
      hint: "Forms that collect personal data need a policy.",
      run: (s) => {
        const n = count(s, 'input[type="email"]');
        if (n === 0) return skip("No email fields.");
        return hasKeywordLink(s, /privacy/) ? pass(`${n} email field(s), privacy policy linked.`) : warn(`${n} email field(s) without a privacy policy link.`);
      },
    },
    {
      label: "Do Not Track support",
      hint: "Honouring DNT/GPC is a trust signal, but not verifiable from markup.",
      run: () => skip("Requires observing client-side behaviour — not measurable from the response alone."),
    },
  ],
};

export const caching: CatalogCategory = {
  id: "caching",
  title: "Caching & CDN",
  description: "Cache headers, validators and edge signals that control repeat-visit speed.",
  checks: [
    {
      label: "Cache-Control",
      hint: "The primary caching directive.",
      run: (s) => present(header(s, "cache-control"), "No Cache-Control header."),
    },
    {
      label: "max-age",
      hint: "Browser cache lifetime.",
      run: (s) => {
        const value = header(s, "cache-control");
        const match = value.match(/max-age\s*=\s*(\d+)/i);
        return match ? pass(`max-age=${match[1]}`) : warn("No max-age directive.");
      },
    },
    {
      label: "s-maxage",
      hint: "Shared/CDN cache lifetime.",
      run: (s) => {
        const value = header(s, "cache-control");
        const match = value.match(/s-maxage\s*=\s*(\d+)/i);
        return match ? pass(`s-maxage=${match[1]}`) : skip("No s-maxage directive.");
      },
    },
    {
      label: "no-store",
      hint: "Prevents caching entirely.",
      run: (s) => (/no-store/i.test(header(s, "cache-control")) ? warn("no-store — nothing is cached.") : pass("Not no-store.")),
    },
    {
      label: "public / private",
      hint: "Declares who may cache the response.",
      run: (s) => {
        const value = header(s, "cache-control");
        if (/public/i.test(value)) return pass("public");
        if (/private/i.test(value)) return pass("private");
        return warn("Neither public nor private declared.");
      },
    },
    {
      label: "ETag",
      hint: "Cheap conditional revalidation.",
      run: (s) => present(header(s, "etag"), "No ETag."),
    },
    {
      label: "Last-Modified",
      hint: "Timestamp-based validation.",
      run: (s) => {
        const value = header(s, "last-modified");
        return value ? pass(value) : skip("No Last-Modified (ETag or Cache-Control is sufficient).");
      },
    },
    {
      label: "Expires",
      hint: "Legacy cache expiry header.",
      run: (s) => {
        const value = header(s, "expires");
        return value ? pass(value) : skip("No Expires header (Cache-Control supersedes it).");
      },
    },
    {
      label: "Vary",
      hint: "Tells caches which request headers matter.",
      run: (s) => present(header(s, "vary"), "No Vary header."),
    },
    {
      label: "Age",
      hint: "Shows how long a shared cache has held it.",
      run: (s) => {
        const value = header(s, "age");
        return value ? pass(`Age: ${value}s`) : skip("No Age header (not served from a shared cache).");
      },
    },
    {
      label: "CDN detected",
      hint: "Identifies an edge network in front of the origin.",
      run: (s) => {
        const signal = ["cf-ray", "x-vercel-id", "x-cache", "x-amz-cf-id", "x-fastly-request-id"].find((name) => Boolean(header(s, name))) ?? (header(s, "server").toLowerCase().includes("cloudflare") ? "server: cloudflare" : "");
        return signal ? pass(`Detected ${signal}.`) : skip("No common CDN header detected (direct origin is fine).");
      },
    },
    {
      label: "Via",
      hint: "Proxy/CDN hop information.",
      run: (s) => {
        const value = header(s, "via");
        return value ? pass(value) : skip("No Via header (optional proxy metadata).");
      },
    },
    {
      label: "x-cache",
      hint: "HIT/MISS status from a CDN.",
      run: (s) => {
        const value = header(s, "x-cache");
        return value ? pass(value) : skip("No x-cache header (vendor-specific).");
      },
    },
    {
      label: "cf-ray",
      hint: "Cloudflare edge request id.",
      run: (s) => {
        const value = header(s, "cf-ray");
        return value ? pass(value) : skip("Not served by Cloudflare (vendor-specific).");
      },
    },
    {
      label: "x-vercel-id",
      hint: "Vercel edge/deployment id.",
      run: (s) => {
        const value = header(s, "x-vercel-id");
        return value ? pass(value) : skip("Not served by Vercel (vendor-specific).");
      },
    },
    {
      label: "immutable",
      hint: "Fingerprinted assets can be cached forever.",
      run: (s) => (/immutable/i.test(header(s, "cache-control")) ? pass("immutable is set.") : skip("No immutable directive.")),
    },
    {
      label: "stale-while-revalidate",
      hint: "Serves a stale copy while refreshing in the background.",
      run: (s) => {
        const value = header(s, "cache-control");
        const match = value.match(/stale-while-revalidate\s*=\s*(\d+)/i);
        return match ? pass(`stale-while-revalidate=${match[1]}`) : skip("No stale-while-revalidate directive.");
      },
    },
    {
      label: "must-revalidate",
      hint: "Forces revalidation once stale.",
      run: (s) => (/must-revalidate/i.test(header(s, "cache-control")) ? pass("must-revalidate is set.") : skip("No must-revalidate directive.")),
    },
    {
      label: "proxy-revalidate",
      hint: "Shared caches must revalidate once stale.",
      run: (s) => (/proxy-revalidate/i.test(header(s, "cache-control")) ? pass("proxy-revalidate is set.") : skip("No proxy-revalidate directive.")),
    },
    {
      label: "no-transform",
      hint: "Stops intermediaries rewriting the payload.",
      run: (s) => (/no-transform/i.test(header(s, "cache-control")) ? pass("no-transform is set.") : skip("No no-transform directive.")),
    },
  ],
};
