import {
  anchorHrefs,
  count,
  fail,
  has,
  header,
  pass,
  present,
  prop,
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

const AI_BOTS = [
  ["GPTBot", /gptbot/i],
  ["Google-Extended", /google-extended/i],
  ["CCBot", /ccbot/i],
  ["ClaudeBot", /claudebot/i],
  ["anthropic-ai", /anthropic-ai/i],
  ["PerplexityBot", /perplexitybot/i],
  ["Bytespider", /bytespider/i],
  ["Amazonbot", /amazonbot/i],
  ["Applebot-Extended", /applebot-extended/i],
] as const;

export const aiCrawler: CatalogCategory = {
  id: "ai-crawler",
  title: "AI Crawler Readiness",
  description: "Optional controls and discovery files for AI answer engines. Missing entries are informational.",
  checks: [
    {
      label: "robots.txt",
      hint: "The first place crawlers look.",
      run: (s) => (s.robots ? pass("Present.") : fail("Not found.")),
    },
    ...AI_BOTS.map(([name, pattern]) => ({
      label: `${name} rule`,
      hint: `Explicit allow/deny for ${name}.`,
      run: (s: Signals) => {
        if (!s.robots) return skip("No robots.txt.");
        return pattern.test(s.robots) ? pass(`${name} is named in robots.txt.`) : skip(`No ${name} rule — the default (allow) applies.`);
      },
    })),
    {
      label: "meta noai",
      hint: "Opts content out of AI training in supporting tools.",
      run: (s) => {
        const value = `${s.$('meta[name="robots"]').attr("content") ?? ""} ${s.$('meta[name="noai"]').attr("content") ?? ""}`;
        return /noai/i.test(value) ? pass("noai directive found.") : skip("No noai directive.");
      },
    },
    {
      label: "meta noimageai",
      hint: "Opts images out of AI training.",
      run: (s) => {
        const value = `${s.$('meta[name="robots"]').attr("content") ?? ""} ${s.$('meta[name="noimageai"]').attr("content") ?? ""}`;
        return /noimageai/i.test(value) ? pass("noimageai directive found.") : skip("No noimageai directive.");
      },
    },
    {
      label: "llms.txt",
      hint: "Emerging summary file for LLMs.",
      run: (s) => (s.llmsTxtOk ? pass("Found at /llms.txt.") : skip("Not found (optional convention).")),
    },
    {
      label: "llms-full.txt",
      hint: "Expanded machine-readable site content.",
      run: (s) => (s.llmsFullOk ? pass("Found at /llms-full.txt.") : skip("Not found (optional convention).")),
    },
    {
      label: "ai.txt",
      hint: "Early convention for AI usage rules.",
      run: (s) => (s.aiTxtOk ? pass("Found at /ai.txt.") : skip("Not found (optional convention).")),
    },
    {
      label: "sitemap in robots.txt",
      hint: "Points AI and search crawlers at the sitemap.",
      run: (s) => (s.robots && /sitemap\s*:/i.test(s.robots) ? pass("Sitemap directive found.") : warn("No sitemap directive in robots.txt.")),
    },
    {
      label: "crawl-delay",
      hint: "Politeness setting for crawlers.",
      run: (s) => (s.robots && /crawl-delay/i.test(s.robots) ? pass("crawl-delay is set.") : skip("No crawl-delay (not required).")),
    },
    {
      label: "Schema.org JSON-LD",
      hint: "Structured facts AI engines can quote.",
      run: (s) => (count(s, 'script[type="application/ld+json"]') > 0 ? pass("JSON-LD present.") : warn("No JSON-LD.")),
    },
    {
      label: "Semantic landmarks",
      hint: "Clean structure helps extraction.",
      run: (s) => {
        const n = count(s, "main, article, section, nav, header, footer");
        return n >= 4 ? pass(`${n} semantic element(s).`) : warn(`${n} semantic element(s).`);
      },
    },
    {
      label: "TDM reservation",
      hint: "Reserves text and data mining rights where supported.",
      run: (s) => {
        const value = `${s.$('meta[name="tdm-reservation"]').attr("content") ?? ""} ${header(s, "tdm-reservation")} ${s.robots ?? ""}`;
        return /tdm-reservation/i.test(value) ? pass("TDM reservation declared.") : skip("No TDM reservation declared (optional).");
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
        return banner > 0 ? pass("Consent UI marker found.") : warn("No consent UI marker found alongside ads.");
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

const AI_SIGNATURES = [
  ["Lovable builder fingerprint", /lovable\.dev|lovableproject/i],
  ["Bolt.new fingerprint", /bolt\.new/i],
  ["v0 fingerprint", /v0\.dev|v0-generated/i],
  ["Same.new fingerprint", /same\.new/i],
  ["Lorem Ipsum placeholder", /lorem ipsum/i],
  ["TODO/FIXME comment", /todo:|fixme:/i],
  ["Placeholder # links", /href=["']#["']/i],
  ["example.com placeholder", /example\.com/i],
  ['"coming soon" copy', /coming soon/i],
  ['"under construction" copy', /under construction/i],
  ["console.log in shipped HTML", /console\.log\s*\(/i],
] as const;

export const aiPattern: CatalogCategory = {
  id: "ai-pattern",
  title: "AI-Generated Pattern Signals",
  description: "Heuristic scan for builder fingerprints and leftover placeholder content.",
  checks: [
    ...AI_SIGNATURES.map(([name, pattern]) => ({
      label: name,
      hint: "A common unfinished or generated-code signal.",
      run: (s: Signals) => (pattern.test(s.html) ? warn(`Found: ${name}.`) : pass("Not found.")),
    })),
    {
      label: "Duplicate meta tags",
      hint: "Generated heads often repeat title/description tags.",
      run: (s) => {
        const titles = count(s, "title");
        const descs = count(s, 'meta[name="description"]');
        return titles <= 1 && descs <= 1 ? pass("No duplicate core meta tags.") : warn(`title:${titles}, description:${descs}.`);
      },
    },
    {
      label: "Generic page title",
      hint: "Default titles like \"Home\" or \"Untitled\" appear in AI scaffolds.",
      run: (s) => {
        const title = s.$("title").first().text().trim().toLowerCase();
        return ["", "home", "untitled", "new page", "index"].includes(title) ? warn(`Title is "${title || "(empty)"}".`) : pass("Title looks specific.");
      },
    },
    {
      label: "Placeholder phone number",
      hint: "555 numbers are placeholders.",
      run: (s) => (/\b555[-.\s]?\d{3}[-.\s]?\d{4}\b/.test(s.text) ? warn("A 555 placeholder phone number was found.") : pass("No placeholder phone number.")),
    },
    {
      label: "Default favicon",
      hint: "A stock /favicon.ico can signal an unconfigured build.",
      run: (s) => {
        const href = String(s.$('link[rel*="icon"]').first().attr("href") ?? "");
        return /favicon\.ico$/i.test(href) ? warn("Only the default favicon.ico is linked.") : pass(href || "No default favicon.");
      },
    },
    {
      label: "Dev server markers",
      hint: "HMR/webpack dev markers should never ship.",
      run: (s) => (/webpackHotUpdate|__NEXT_HMR|vite\/client|@vite\/client/i.test(s.html) ? fail("Development server markers found in production HTML.") : pass("No dev markers.")),
    },
    {
      label: "Source maps exposed",
      hint: ".map references expose original source.",
      run: (s) => (/sourceMappingURL=.*\.map/i.test(s.html) ? warn("A source map is referenced.") : pass("No source map reference.")),
    },
    {
      label: "Unminified assets",
      hint: "Readable variable-heavy scripts usually mean an unminified build.",
      run: (s) => {
        const suspicious = (s.html.match(/\b(function|const|let)\s+[A-Za-z_$][\w$]*\s*=\s*/g) ?? []).length;
        return suspicious > 40 ? warn(`${suspicious} unminified declarations in HTML.`) : pass("No heavy unminified code in HTML.");
      },
    },
    {
      label: "Base64 images",
      hint: "Generated scaffolds often inline large base64 images.",
      run: (s) => {
        const n = (s.html.match(/data:image\/[a-z]+;base64,/gi) ?? []).length;
        return n <= 2 ? pass(`${n} base64 image(s).`) : warn(`${n} base64 images bloat the document.`);
      },
    },
    {
      label: "Broken in-page anchors",
      hint: "Anchors should point at an existing id.",
      run: (s) => {
        let broken = 0;
        s.$('a[href^="#"]').each((_: number, el: unknown) => {
          const href = String(s.$(el).attr("href") ?? "");
          if (href.length <= 1) return;
          const id = href.slice(1);
          if (!s.$(`[id="${id}"], [name="${id}"]`).length) broken += 1;
        });
        return broken === 0 ? pass("All in-page anchors resolve.") : warn(`${broken} anchor(s) point at missing ids.`);
      },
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
        return n > 0 ? pass(`${n} consent marker(s).`) : warn("No consent UI marker found.");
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
      run: (s) => present(header(s, "last-modified"), "No Last-Modified."),
    },
    {
      label: "Expires",
      hint: "Legacy cache expiry header.",
      run: (s) => present(header(s, "expires"), "No Expires header."),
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
        return signal ? pass(`Detected ${signal}.`) : warn("No common CDN header detected.");
      },
    },
    {
      label: "Via",
      hint: "Proxy/CDN hop information.",
      run: (s) => present(header(s, "via"), "No Via header."),
    },
    {
      label: "x-cache",
      hint: "HIT/MISS status from a CDN.",
      run: (s) => present(header(s, "x-cache"), "No x-cache header."),
    },
    {
      label: "cf-ray",
      hint: "Cloudflare edge request id.",
      run: (s) => present(header(s, "cf-ray"), "Not served by Cloudflare."),
    },
    {
      label: "x-vercel-id",
      hint: "Vercel edge/deployment id.",
      run: (s) => present(header(s, "x-vercel-id"), "Not served by Vercel."),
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
