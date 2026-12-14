import {
  anchorHrefs,
  count,
  fail,
  headingLevels,
  headingOrderIssue,
  meta,
  pass,
  present,
  skip,
  warn,
  type CatalogCategory,
  type Signals,
} from "./shared";

function collectAttrs(s: Signals): Record<string, number> {
  const attrs: Record<string, number> = {};
  s.$("*").each((_: number, el: unknown) => {
    const attribs = (el as { attribs?: Record<string, string> }).attribs ?? {};
    for (const name of Object.keys(attribs)) {
      const key = name.toLowerCase();
      attrs[key] = (attrs[key] ?? 0) + 1;
    }
  });
  return attrs;
}

function collectIds(s: Signals): string[] {
  const ids: string[] = [];
  s.$("[id]").each((_: number, el: unknown) => {
    const id = String(s.$(el).attr("id") ?? "");
    if (id) ids.push(id);
  });
  return ids;
}

export const htmlStructure: CatalogCategory = {
  id: "html-structure",
  title: "HTML Structure",
  description: "Document validity, landmarks and semantic markup quality read from the response.",
  checks: [
    {
      label: "HTML5 doctype",
      hint: "Standards mode needs <!DOCTYPE html>.",
      run: (s) => (/^\s*<!doctype html>/i.test(s.html) ? pass("Present.") : fail("Missing <!DOCTYPE html>.")),
    },
    {
      label: "html / head / body",
      hint: "The three required document elements.",
      run: (s) => {
        const html = count(s, "html");
        const head = count(s, "head");
        const body = count(s, "body");
        return html === 1 && head === 1 && body === 1
          ? pass("All present exactly once.")
          : fail(`html:${html}, head:${head}, body:${body}.`);
      },
    },
    {
      label: "Language attribute",
      hint: "Declares the document language.",
      run: (s) => {
        const lang = s.$("html").attr("lang");
        return lang ? pass(`lang="${lang}"`) : fail("Missing lang attribute.");
      },
    },
    {
      label: "Character encoding",
      hint: "A charset declaration prevents mojibake.",
      run: (s) => {
        const charset = s.$("meta[charset]").attr("charset") ?? "";
        return charset ? pass(`charset="${charset}"`) : fail("No meta charset found.");
      },
    },
    {
      label: "Viewport meta",
      hint: "Responsive rendering hint.",
      run: (s) => present(meta(s, "viewport"), "Missing viewport meta."),
    },
    {
      label: "Title element",
      hint: "Required for a valid document and search results.",
      run: (s) => present(s.$("title").first().text().trim(), "Missing <title>."),
    },
    {
      label: "Duplicate IDs",
      hint: "IDs must be unique for accessible references.",
      run: (s) => {
        const ids = collectIds(s);
        const seen = new Set<string>();
        const duplicates = new Set<string>();
        for (const id of ids) {
          if (seen.has(id)) duplicates.add(id);
          seen.add(id);
        }
        return duplicates.size === 0
          ? pass(`${ids.length} unique id(s).`)
          : warn(`${duplicates.size} duplicate id(s): ${Array.from(duplicates).slice(0, 4).join(", ")}.`);
      },
    },
    {
      label: "<header> landmark",
      hint: "Marks introductory content.",
      run: (s) => (count(s, "header") > 0 ? pass(`${count(s, "header")} found.`) : warn("No <header> element.")),
    },
    {
      label: "<nav> landmark",
      hint: "Marks the primary navigation.",
      run: (s) => (count(s, "nav") > 0 ? pass(`${count(s, "nav")} found.`) : warn("No <nav> element.")),
    },
    {
      label: "<main> landmark",
      hint: "Marks the primary content area.",
      run: (s) => (count(s, "main") > 0 ? pass(`${count(s, "main")} found.`) : warn("No <main> element.")),
    },
    {
      label: "<footer> landmark",
      hint: "Marks footer content.",
      run: (s) => (count(s, "footer") > 0 ? pass(`${count(s, "footer")} found.`) : warn("No <footer> element.")),
    },
    {
      label: "Sectioning content",
      hint: "<section>/<article> add structure.",
      run: (s) => {
        const n = count(s, "section, article");
        return n > 0 ? pass(`${n} sectioning element(s).`) : warn("No <section> or <article> elements.");
      },
    },
    {
      label: "Single H1",
      hint: "One primary heading per page.",
      run: (s) => {
        const h1 = headingLevels(s).filter((l) => l === 1).length;
        return h1 === 1 ? pass("One <h1>.") : h1 === 0 ? fail("No <h1>.") : warn(`${h1} <h1> elements.`);
      },
    },
    {
      label: "Heading order",
      hint: "Do not skip heading levels.",
      run: (s) => {
        const levels = headingLevels(s);
        if (levels.length === 0) return warn("No headings.");
        const issue = headingOrderIssue(levels);
        return issue ? warn(`Skipped level: ${issue}.`) : pass("No skipped levels.");
      },
    },
    {
      label: "Inline event handlers",
      hint: "onclick/onload attributes mix behaviour into markup.",
      run: (s) => {
        const attrs = collectAttrs(s);
        const handlers = Object.keys(attrs).filter((name) => /^on[a-z]+$/.test(name));
        return handlers.length === 0 ? pass("None found.") : warn(`${handlers.length} inline handler type(s): ${handlers.slice(0, 4).join(", ")}.`);
      },
    },
    {
      label: "Deprecated elements",
      hint: "<font>, <center>, <marquee> and friends are obsolete.",
      run: (s) => {
        const n = count(s, "font, center, marquee, blink, big, strike, tt");
        return n === 0 ? pass("None found.") : warn(`${n} deprecated element(s).`);
      },
    },
    {
      label: "Meta refresh",
      hint: "Meta refresh is a poor redirect and hurts accessibility.",
      run: (s) => {
        const n = count(s, 'meta[http-equiv="refresh" i]');
        return n === 0 ? pass("No meta refresh.") : warn(`${n} meta refresh tag(s).`);
      },
    },
    {
      label: "Iframe titles",
      hint: "Every iframe needs a descriptive title.",
      run: (s) => {
        const frames = s.$("iframe");
        if (frames.length === 0) return skip("No iframes.");
        const untitled = frames.filter((_: number, el: unknown) => !s.$(el).attr("title")).length;
        return untitled === 0 ? pass(`All ${frames.length} iframe(s) titled.`) : warn(`${untitled}/${frames.length} iframe(s) have no title.`);
      },
    },
    {
      label: "Subresource integrity",
      hint: "integrity= protects cross-origin scripts from tampering.",
      run: (s) => {
        const { length, withSri } = thirdPartyScriptElements(s);
        if (length === 0) return skip("No cross-origin scripts to pin.");
        return withSri === length ? pass(`All ${length} cross-origin scripts use SRI.`) : warn(`${withSri}/${length} cross-origin scripts use integrity.`);
      },
    },
    {
      label: "Inline style attributes",
      hint: "Inline styles are hard to override and cache.",
      run: (s) => {
        const n = count(s, "[style]");
        if (n <= 20) return pass(`${n} element(s) with inline style.`);
        if (n <= 50) return warn(`${n} inline style attributes.`);
        return fail(`${n} inline style attributes.`);
      },
    },
  ],
};

function labeledInputCount(s: Signals): { total: number; labeled: number } {
  let total = 0;
  let labeled = 0;
  s.$("input, select, textarea").each((_: number, el: unknown) => {
    const type = String(s.$(el).attr("type") ?? "").toLowerCase();
    if (type === "hidden" || type === "submit" || type === "button" || type === "reset") return;
    total += 1;
    const id = s.$(el).attr("id");
    const wrapped = s.$(el).closest("label").length > 0;
    const linked = id ? s.$(`label[for="${id}"]`).length > 0 : false;
    const aria = Boolean(s.$(el).attr("aria-label") || s.$(el).attr("aria-labelledby") || s.$(el).attr("title"));
    if (wrapped || linked || aria) labeled += 1;
  });
  return { total, labeled };
}

export const accessibility: CatalogCategory = {
  id: "accessibility",
  title: "Accessibility",
  description: "Static markup checks aligned with common WCAG 2.1 failure points.",
  checks: [
    {
      label: "Images with alt text",
      hint: "Alt text describes meaningful images.",
      run: (s) => {
        const images = s.$("img");
        if (images.length === 0) return skip("No images.");
        const missing = images.filter((_: number, el: unknown) => s.$(el).attr("alt") === undefined).length;
        return missing === 0 ? pass(`All ${images.length} images have alt.`) : fail(`${missing}/${images.length} images lack alt.`);
      },
    },
    {
      label: "Decorative images",
      hint: "Decorative images should use alt=\"\".",
      run: (s) => {
        const images = s.$("img[alt='']");
        return images.length > 0 ? pass(`${images.length} decorative image(s) hidden from AT.`) : skip("No empty-alt decorative images.");
      },
    },
    {
      label: "Document language",
      hint: "Screen readers need the page language.",
      run: (s) => (s.$("html").attr("lang") ? pass(`lang="${s.$("html").attr("lang")}"`) : fail("Missing lang attribute.")),
    },
    {
      label: "Heading order",
      hint: "Skipped levels confuse navigation.",
      run: (s) => {
        const levels = headingLevels(s);
        if (levels.length === 0) return warn("No headings.");
        const issue = headingOrderIssue(levels);
        return issue ? warn(`Skipped level: ${issue}.`) : pass("Levels descend in order.");
      },
    },
    {
      label: "Single H1",
      hint: "One clear page heading.",
      run: (s) => {
        const h1 = headingLevels(s).filter((l) => l === 1).length;
        return h1 === 1 ? pass("One <h1>.") : h1 === 0 ? fail("No <h1>.") : warn(`${h1} <h1> elements.`);
      },
    },
    {
      label: "Labelled form fields",
      hint: "Every field needs a programmatic label.",
      run: (s) => {
        const { total, labeled } = labeledInputCount(s);
        if (total === 0) return skip("No form fields.");
        return labeled === total ? pass(`All ${total} fields labelled.`) : fail(`${total - labeled}/${total} fields have no label.`);
      },
    },
    {
      label: "Button names",
      hint: "Buttons need visible text or aria-label.",
      run: (s) => {
        const buttons = s.$("button");
        if (buttons.length === 0) return skip("No buttons.");
        const unnamed = buttons.filter((_: number, el: unknown) => {
          const text = s.$(el).text().trim();
          return !text && !s.$(el).attr("aria-label") && !s.$(el).attr("title");
        }).length;
        return unnamed === 0 ? pass(`All ${buttons.length} buttons named.`) : fail(`${unnamed}/${buttons.length} buttons are unnamed.`);
      },
    },
    {
      label: "Link text",
      hint: "Links should describe their destination.",
      run: (s) => {
        const links = s.$("a[href]");
        if (links.length === 0) return skip("No links.");
        const empty = links.filter((_: number, el: unknown) => {
          const text = s.$(el).text().trim();
          return !text && !s.$(el).attr("aria-label") && !s.$(el).find("img[alt]").length;
        }).length;
        return empty === 0 ? pass("All links have discernible text.") : fail(`${empty} link(s) have no text.`);
      },
    },
    {
      label: "Generic link text",
      hint: "\"click here\" tells users nothing out of context.",
      run: (s) => {
        const matches: string[] = [];
        s.$("a[href]").each((_: number, el: unknown) => {
          const text = s.$(el).text().trim().toLowerCase();
          if (["click here", "here", "read more", "learn more", "more"].includes(text)) matches.push(text);
        });
        return matches.length === 0 ? pass("No generic link labels.") : warn(`${matches.length} generic link label(s).`);
      },
    },
    {
      label: "Skip link",
      hint: "Keyboard users need a way past navigation.",
      run: (s) => {
        let found = false;
        s.$("a[href^='#']").each((_: number, el: unknown) => {
          const text = s.$(el).text().toLowerCase();
          if (text.includes("skip")) found = true;
        });
        return found ? pass("Skip link found.") : warn("No skip link found.");
      },
    },
    {
      label: "Iframe titles",
      hint: "Frames need a title for screen readers.",
      run: (s) => {
        const frames = s.$("iframe");
        if (frames.length === 0) return skip("No iframes.");
        const untitled = frames.filter((_: number, el: unknown) => !s.$(el).attr("title")).length;
        return untitled === 0 ? pass("All frames titled.") : fail(`${untitled} frame(s) without title.`);
      },
    },
    {
      label: "Positive tabindex",
      hint: "tabindex > 0 breaks natural focus order.",
      run: (s) => {
        const n = s.$("[tabindex]").filter((_: number, el: unknown) => Number(s.$(el).attr("tabindex")) > 0).length;
        return n === 0 ? pass("No positive tabindex.") : warn(`${n} element(s) use tabindex > 0.`);
      },
    },
    {
      label: "aria-hidden on focusable",
      hint: "Hidden focusable elements trap keyboard users.",
      run: (s) => {
        const n = s.$('[aria-hidden="true"] a[href], [aria-hidden="true"] button, [aria-hidden="true"] input, [aria-hidden="true"] [tabindex]').length;
        return n === 0 ? pass("None found.") : fail(`${n} focusable element(s) inside aria-hidden.`);
      },
    },
    {
      label: "Landmarks",
      hint: "header/nav/main/footer give structure.",
      run: (s) => {
        const n = count(s, "header, nav, main, footer, [role='banner'], [role='navigation'], [role='main'], [role='contentinfo']");
        return n >= 3 ? pass(`${n} landmark(s).`) : warn(`${n} landmark(s) — add header/nav/main/footer.`);
      },
    },
    {
      label: "Table headers",
      hint: "Data tables need <th> cells.",
      run: (s) => {
        const tables = s.$("table");
        if (tables.length === 0) return skip("No tables.");
        const without = tables.filter((_: number, el: unknown) => s.$(el).find("th, [role='columnheader'], [role='rowheader']").length === 0).length;
        return without === 0 ? pass("All tables have headers.") : warn(`${without}/${tables.length} tables have no header cells.`);
      },
    },
    {
      label: "List structure",
      hint: "<ul>/<ol> should only contain <li>.",
      run: (s) => {
        let bad = 0;
        s.$("ul, ol").each((_: number, el: unknown) => {
          const children = s.$(el).children();
          let nonLi = 0;
          children.each((__: number, child: unknown) => {
            const tag = String(s.$(child).prop("tagName") ?? "").toLowerCase();
            if (tag !== "li" && tag !== "script" && tag !== "template") nonLi += 1;
          });
          if (nonLi > 0) bad += 1;
        });
        return bad === 0 ? pass("All lists contain only list items.") : warn(`${bad} list(s) contain non-<li> children.`);
      },
    },
    {
      label: "Autoplay media",
      hint: "Autoplay audio/video is disorienting.",
      run: (s) => {
        const n = s.$("audio[autoplay], video[autoplay]").length;
        return n === 0 ? pass("No autoplaying media.") : warn(`${n} autoplaying media element(s).`);
      },
    },
    {
      label: "Zoom not disabled",
      hint: "Pinch-zoom must stay available.",
      run: (s) => {
        const viewport = meta(s, "viewport");
        return /user-scalable\s*=\s*no|maximum-scale\s*=\s*1\b/i.test(viewport)
          ? fail(`Viewport restricts zoom: ${viewport}`)
          : pass(viewport || "No zoom restriction.");
      },
    },
    {
      label: "Language format",
      hint: "Use a valid BCP-47 tag such as en or en-US.",
      run: (s) => {
        const lang = s.$("html").attr("lang") ?? "";
        if (!lang) return fail("Missing lang.");
        return /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i.test(lang) ? pass(lang) : warn(`"${lang}" may not be a valid language tag.`);
      },
    },
    {
      label: "Colour contrast",
      hint: "Contrast needs a rendered page to measure.",
      run: () => skip("Requires a rendered browser — not measurable from the HTML alone."),
    },
  ],
};

function scriptSources(s: Signals): string[] {
  const out: string[] = [];
  s.$("script[src]").each((_: number, el: unknown) => {
    const src = String(s.$(el).attr("src") ?? "");
    if (src) out.push(src);
  });
  return out;
}

/** Scripts loaded from another origin — the only ones SRI realistically covers. */
function thirdPartyScriptElements(s: Signals): { length: number; withSri: number } {
  let length = 0;
  let withSri = 0;
  s.$("script[src]").each((_: number, el: unknown) => {
    const src = String(s.$(el).attr("src") ?? "");
    if (!src) return;
    let host = "";
    try {
      host = new URL(src, s.finalUrl).hostname;
    } catch {
      return;
    }
    if (!host || host === s.hostname) return;
    length += 1;
    if (s.$(el).attr("integrity")) withSri += 1;
  });
  return { length, withSri };
}

function hostOf(value: string, base: string): string | null {
  try {
    const url = new URL(value, base);
    return url.hostname;
  } catch {
    return null;
  }
}

function matches(value: string, pattern: RegExp): boolean {
  return pattern.test(value);
}

const ANALYTICS = /google-analytics|googletagmanager|gtag|plausible|umami|matomo|segment|mixpanel|hotjar|clarity/i;
const TAG_MANAGER = /googletagmanager|tagmanager|tealium|adobedtm/i;
const ADS = /doubleclick|googlesyndication|adsystem|adnxs|taboola|outbrain|criteo/i;
const SOCIAL = /facebook|twitter|x\.com|linkedin|instagram|tiktok|youtube|pinterest/i;
const FONTS = /fonts\.googleapis|fonts\.gstatic|use\.typekit|fontawesome|fonts\.bunny/i;
const CDN = /cdn\.|cloudflare|jsdelivr|unpkg|cdnjs|akamai|fastly/i;
const PIXELS = /pixel|track|beacon|1x1|facebook\.com\/tr|google-analytics/i;

export const thirdParty: CatalogCategory = {
  id: "third-party",
  title: "Third-Party Scripts",
  description: "Every external origin the page loads, grouped by what it is used for.",
  checks: [
    {
      label: "External script domains",
      hint: "Each domain is another party you trust.",
      run: (s) => {
        const domains = new Set(scriptSources(s).map((src) => hostOf(src, s.finalUrl)).filter((h): h is string => Boolean(h) && h !== s.hostname));
        return domains.size <= 5 ? pass(`${domains.size} domain(s).`) : warn(`${domains.size} third-party script domains.`);
      },
    },
    {
      label: "Total external scripts",
      hint: "More third-party scripts means more requests and failure modes.",
      run: (s) => {
        const n = thirdPartyScriptElements(s).length;
        if (n <= 8) return pass(`${n} third-party script(s).`);
        if (n <= 15) return warn(`${n} third-party scripts.`);
        return fail(`${n} third-party scripts — trim unused vendors.`);
      },
    },
    {
      label: "Inline scripts",
      hint: "Inline code cannot be cached or integrity-checked.",
      run: (s) => {
        const n = s.$("script:not([src])").length;
        return n <= 5 ? pass(`${n} inline block(s).`) : warn(`${n} inline script blocks.`);
      },
    },
    {
      label: "Analytics",
      hint: "Analytics scripts set cookies and collect usage.",
      run: (s) => {
        const hit = scriptSources(s).find((src) => matches(src, ANALYTICS));
        return hit ? warn(hit) : pass("No common analytics script detected.");
      },
    },
    {
      label: "Tag manager",
      hint: "Tag managers can inject arbitrary third-party code.",
      run: (s) => {
        const hit = scriptSources(s).find((src) => matches(src, TAG_MANAGER));
        return hit ? warn(hit) : pass("No tag manager detected.");
      },
    },
    {
      label: "Ad network",
      hint: "Ad scripts add trackers and page weight.",
      run: (s) => {
        const hit = s.html.match(ADS);
        return hit ? warn(`Detected: ${hit[0]}`) : pass("No ad-network script detected.");
      },
    },
    {
      label: "Social widgets",
      hint: "Social embeds can follow visitors across sites.",
      run: (s) => {
        const hit = scriptSources(s).find((src) => matches(src, SOCIAL));
        return hit ? warn(hit) : pass("No social widget scripts.");
      },
    },
    {
      label: "External fonts",
      hint: "Font providers see every visitor's IP.",
      run: (s) => {
        const hit = scriptSources(s).find((src) => matches(src, FONTS)) ?? (s.html.match(FONTS)?.[0] ?? "");
        return hit ? warn(String(hit)) : pass("No external font provider detected.");
      },
    },
    {
      label: "External CDN",
      hint: "CDNs add a dependency and a trust boundary.",
      run: (s) => {
        const hit = scriptSources(s).find((src) => matches(src, CDN));
        return hit ? warn(hit) : pass("No third-party CDN scripts.");
      },
    },
    {
      label: "Preconnect to third parties",
      hint: "Preconnects reveal the third parties used.",
      run: (s) => {
        let n = 0;
        s.$('link[rel="preconnect"]').each((_: number, el: unknown) => {
          const href = String(s.$(el).attr("href") ?? "");
          const host = hostOf(href, s.finalUrl);
          if (host && host !== s.hostname) n += 1;
        });
        return n <= 4 ? pass(`${n} third-party preconnect(s).`) : warn(`${n} third-party preconnects.`);
      },
    },
    {
      label: "Third-party iframes",
      hint: "Embeds run with their own cookies and scripts.",
      run: (s) => {
        let n = 0;
        const hosts = new Set<string>();
        s.$("iframe[src]").each((_: number, el: unknown) => {
          const host = hostOf(String(s.$(el).attr("src") ?? ""), s.finalUrl);
          if (host && host !== s.hostname) {
            n += 1;
            hosts.add(host);
          }
        });
        return n === 0 ? pass("No third-party iframes.") : warn(`${n} iframe(s) from ${Array.from(hosts).slice(0, 4).join(", ")}.`);
      },
    },
    {
      label: "Tracking pixels",
      hint: "Pixels report visits without visible UI.",
      run: (s) => {
        let n = 0;
        s.$("img[src]").each((_: number, el: unknown) => {
          if (matches(String(s.$(el).attr("src") ?? ""), PIXELS)) n += 1;
        });
        return n === 0 ? pass("No tracking pixels detected.") : warn(`${n} possible tracking pixel(s).`);
      },
    },
    {
      label: "Known libraries",
      hint: "Identifies common client-side libraries.",
      run: (s) => {
        const found: string[] = [];
        if (/jquery/i.test(s.html)) found.push("jQuery");
        if (/react/i.test(s.html)) found.push("React");
        if (/vue/i.test(s.html)) found.push("Vue");
        if (/angular/i.test(s.html)) found.push("Angular");
        if (/bootstrap/i.test(s.html)) found.push("Bootstrap");
        return found.length > 0 ? pass(found.join(", ")) : skip("No framework fingerprint detected.");
      },
    },
    {
      label: "Subresource integrity",
      hint: "SRI pins the exact bytes of a cross-origin script.",
      run: (s) => {
        const { length, withSri } = thirdPartyScriptElements(s);
        if (length === 0) return skip("No cross-origin scripts to pin.");
        return withSri === length ? pass(`All ${length} cross-origin scripts use SRI.`) : warn(`${withSri}/${length} cross-origin scripts use integrity.`);
      },
    },
    {
      label: "async / defer coverage",
      hint: "Non-blocking scripts improve first paint (type=module is deferred).",
      run: (s) => {
        const scripts = s.$("script[src]");
        if (scripts.length === 0) return skip("No external scripts.");
        const blocking = scripts.filter((_: number, el: unknown) => {
          const $el = s.$(el);
          const isModule = String($el.attr("type") ?? "").toLowerCase() === "module";
          return !isModule && $el.attr("async") === undefined && $el.attr("defer") === undefined;
        }).length;
        return blocking <= 1 ? pass(`${blocking} script(s) block parsing.`) : warn(`${blocking}/${scripts.length} scripts block parsing.`);
      },
    },
    {
      label: "Third-party over HTTP",
      hint: "Insecure scripts can be modified in transit.",
      run: (s) => {
        if (!s.isHttps) return skip("Page is not HTTPS.");
        const n = (s.html.match(/(?:src|href)=["']http:\/\//gi) ?? []).length;
        return n === 0 ? pass("All subresources use HTTPS.") : fail(`${n} insecure subresource(s).`);
      },
    },
    {
      label: "Scripts in <head>",
      hint: "Head scripts delay rendering unless deferred (type=module defers automatically).",
      run: (s) => {
        let n = 0;
        s.$("head script[src]").each((_: number, el: unknown) => {
          const $el = s.$(el);
          const isModule = String($el.attr("type") ?? "").toLowerCase() === "module";
          if (!isModule && $el.attr("async") === undefined && $el.attr("defer") === undefined) n += 1;
        });
        if (n <= 1) return pass(`${n} blocking script(s) in <head>.`);
        if (n <= 3) return warn(`${n} blocking script(s) in <head>.`);
        return fail(`${n} blocking scripts in <head>.`);
      },
    },
    {
      label: "Unique third-party hosts",
      hint: "Counts every distinct external host.",
      run: (s) => {
        const hosts = new Set<string>();
        s.$("script[src], iframe[src], link[href]").each((_: number, el: unknown) => {
          const host = hostOf(String(s.$(el).attr("src") ?? s.$(el).attr("href") ?? ""), s.finalUrl);
          if (host && host !== s.hostname) hosts.add(host);
        });
        return hosts.size <= 8 ? pass(`${hosts.size} host(s).`) : warn(`${hosts.size} distinct third-party hosts.`);
      },
    },
    {
      label: "Cookie-setting embeds",
      hint: "Cannot attribute cookies to a specific embed from HTML alone.",
      run: () => skip("Requires executing each embed to observe its cookies."),
    },
    {
      label: "Third-party request count",
      hint: "A high count increases latency and privacy risk.",
      run: (s) => {
        const scripts = thirdPartyScriptElements(s).length;
        const frames = s.$("iframe[src]").length;
        const n = scripts + frames;
        return n <= 10 ? pass(`${n} third-party request(s).`) : warn(`${n} third-party requests.`);
      },
    },
  ],
};

function imageInfo(s: Signals) {
  const images = s.$("img");
  const total = images.length;
  let missingDims = 0;
  let missingAlt = 0;
  let lazy = 0;
  let srcset = 0;
  let sizes = 0;
  let modern = 0;
  let asyncDecoding = 0;
  let fetchPriority = 0;
  let http = 0;
  const srcs: string[] = [];
  images.each((_: number, el: unknown) => {
    const img = s.$(el);
    if (!img.attr("width") || !img.attr("height")) missingDims += 1;
    if (img.attr("alt") === undefined) missingAlt += 1;
    if (img.attr("loading") === "lazy") lazy += 1;
    if (img.attr("srcset")) srcset += 1;
    if (img.attr("sizes")) sizes += 1;
    const src = String(img.attr("src") ?? "");
    if (src) {
      srcs.push(src);
      if (/\.(webp|avif)(\?|$)/i.test(src)) modern += 1;
      if (/^http:\/\//i.test(src)) http += 1;
    }
    if (img.attr("decoding") === "async") asyncDecoding += 1;
    if (img.attr("fetchpriority")) fetchPriority += 1;
  });
  return { total, missingDims, missingAlt, lazy, srcset, sizes, modern, asyncDecoding, fetchPriority, http, srcs };
}

export const imageOptimization: CatalogCategory = {
  id: "image-optimization",
  title: "Image Optimization",
  description: "Sizing, formats and loading attributes that decide image cost and layout stability.",
  checks: [
    {
      label: "Width/height attributes",
      hint: "Explicit dimensions prevent layout shift.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        return i.missingDims === 0 ? pass(`All ${i.total} images sized.`) : warn(`${i.missingDims}/${i.total} images lack width/height.`);
      },
    },
    {
      label: "Lazy loading",
      hint: "Offscreen images should defer loading.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        return i.lazy > 0 ? pass(`${i.lazy}/${i.total} lazy.`) : warn("No images use loading=lazy.");
      },
    },
    {
      label: "Alt attributes",
      hint: "Alt text is required for meaningful images.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        return i.missingAlt === 0 ? pass(`All ${i.total} images have alt.`) : warn(`${i.missingAlt}/${i.total} lack alt.`);
      },
    },
    {
      label: "srcset",
      hint: "Responsive candidates let browsers pick a smaller file.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        return i.srcset > 0 ? pass(`${i.srcset}/${i.total} use srcset.`) : warn("No responsive srcset found.");
      },
    },
    {
      label: "sizes",
      hint: "sizes tells the browser the rendered width.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        return i.sizes > 0 ? pass(`${i.sizes}/${i.total} declare sizes.`) : warn("No sizes attributes found.");
      },
    },
    {
      label: "Modern formats",
      hint: "WebP/AVIF are usually far smaller than JPEG/PNG.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        return i.modern > 0 ? pass(`${i.modern}/${i.total} use WebP/AVIF.`) : warn("No WebP/AVIF images detected.");
      },
    },
    {
      label: "<picture> element",
      hint: "<picture> enables format and art-direction fallbacks.",
      run: (s) => {
        if (imageInfo(s).total === 0) return skip("No images to art-direct.");
        return count(s, "picture") > 0 ? pass(`${count(s, "picture")} <picture> element(s).`) : warn("No <picture> elements.");
      },
    },
    {
      label: "decoding=async",
      hint: "Async decoding keeps the main thread free.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        return i.asyncDecoding > 0 ? pass(`${i.asyncDecoding}/${i.total} async.`) : warn("No images use decoding=async.");
      },
    },
    {
      label: "fetchpriority",
      hint: "fetchpriority=high marks the LCP image.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        return i.fetchPriority > 0 ? pass(`${i.fetchPriority} image(s) set fetchpriority.`) : warn("No fetchpriority hint found.");
      },
    },
    {
      label: "First image eager",
      hint: "The first/hero image should not be lazy-loaded.",
      run: (s) => {
        const first = s.$("img").first();
        if (first.length === 0) return skip("No images.");
        const loading = String(first.attr("loading") ?? "");
        return loading === "lazy" ? warn("First image is lazy-loaded — delays the hero.") : pass("First image is not lazy-loaded.");
      },
    },
    {
      label: "SVG usage",
      hint: "SVGs stay sharp and are usually small.",
      run: (s) => {
        const n = (s.html.match(/<svg\b|\.svg(\?|")/gi) ?? []).length;
        return n > 0 ? pass(`${n} inline or referenced SVG(s).`) : warn("No SVG detected.");
      },
    },
    {
      label: "Data URI images",
      hint: "Base64 images bloat HTML and cannot be cached separately.",
      run: (s) => {
        const n = (s.html.match(/src=["']data:image\//gi) ?? []).length;
        return n <= 2 ? pass(`${n} data-URI image(s).`) : warn(`${n} data-URI images inflate the HTML.`);
      },
    },
    {
      label: "HTTPS images",
      hint: "Mixed-content images break on secure pages.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        return i.http === 0 ? pass("All images use HTTPS.") : fail(`${i.http} image(s) use http://.`);
      },
    },
    {
      label: "Descriptive filenames",
      hint: "Readable filenames help image search.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        const poor = i.srcs.filter((src) => /(?:^|\/)(img|image|photo|pic)[-_]?\d{2,}/i.test(src)).length;
        return poor === 0 ? pass("Filenames look descriptive.") : warn(`${poor} generic filename(s).`);
      },
    },
    {
      label: "Alt is not a filename",
      hint: "Alt text should describe the image, not repeat the file.",
      run: (s) => {
        let n = 0;
        s.$("img[alt]").each((_: number, el: unknown) => {
          const alt = String(s.$(el).attr("alt") ?? "");
          if (/\.(jpe?g|png|webp|avif|gif)$/i.test(alt)) n += 1;
        });
        return n === 0 ? pass("No filename-style alt text.") : warn(`${n} alt value(s) look like filenames.`);
      },
    },
    {
      label: "Alt is not generic",
      hint: "\"image\" or \"photo\" adds no information.",
      run: (s) => {
        let n = 0;
        s.$("img[alt]").each((_: number, el: unknown) => {
          const alt = String(s.$(el).attr("alt") ?? "").trim().toLowerCase();
          if (["image", "photo", "picture", "img"].includes(alt)) n += 1;
        });
        return n === 0 ? pass("No generic alt text.") : warn(`${n} generic alt value(s).`);
      },
    },
    {
      label: "Alt length",
      hint: "Alt text should be concise (under ~125 chars).",
      run: (s) => {
        let n = 0;
        s.$("img[alt]").each((_: number, el: unknown) => {
          if (String(s.$(el).attr("alt") ?? "").length > 125) n += 1;
        });
        return n === 0 ? pass("Alt text is concise.") : warn(`${n} alt value(s) exceed 125 characters.`);
      },
    },
    {
      label: "Image count",
      hint: "Very high counts multiply requests.",
      run: (s) => {
        const i = imageInfo(s);
        return i.total <= 40 ? pass(`${i.total} image(s).`) : warn(`${i.total} images.`);
      },
    },
    {
      label: "Duplicate image sources",
      hint: "Repeated files should be reused from cache.",
      run: (s) => {
        const i = imageInfo(s);
        if (i.total === 0) return skip("No images.");
        const unique = new Set(i.srcs);
        return unique.size === i.srcs.length ? pass("No duplicate image sources.") : warn(`${i.srcs.length - unique.size} duplicate source(s).`);
      },
    },
    {
      label: "CSS background images",
      hint: "Background images cannot use srcset or lazy loading.",
      run: (s) => {
        const n = (s.html.match(/background(?:-image)?\s*:\s*url\(/gi) ?? []).length;
        return n <= 3 ? pass(`${n} CSS background image(s).`) : warn(`${n} CSS background images — hard to optimise responsively.`);
      },
    },
  ],
};

export const brokenLinks: CatalogCategory = {
  id: "broken-links",
  title: "Links & Navigation",
  description: "Live-probed links plus the rel/target hygiene that affects users and crawlers.",
  checks: [
    {
      label: "Links found",
      hint: "The page should link onward to useful content.",
      run: (s) => {
        const total = s.links.length;
        return total > 0 ? pass(`${total} link(s) checked.`) : skip("No checkable links found.");
      },
    },
    {
      label: "Broken links",
      hint: "4xx/5xx links waste crawl budget and frustrate users.",
      run: (s) => {
        if (s.links.length === 0) return skip("No links checked.");
        const broken = s.links.filter((l) => !l.ok && l.status !== 0 && l.status >= 400 && !l.blocked);
        if (broken.length === 0) return pass("No broken links found.");
        return fail(`${broken.length}/${s.links.length} link(s) failed: ${broken.slice(0, 3).map((l) => l.status).join(", ")}.`);
      },
    },
    {
      label: "Blocked links",
      hint: "401/403/429 usually means bot protection, not a broken link.",
      run: (s) => {
        const blocked = s.links.filter((l) => l.blocked).length;
        return blocked === 0 ? pass("No links blocked automated checks.") : warn(`${blocked} link(s) blocked the probe — verify manually.`);
      },
    },
    {
      label: "Internal links",
      hint: "Internal links spread authority.",
      run: (s) => {
        const n = anchorHrefs(s).filter((a) => a.internal).length;
        return n > 0 ? pass(`${n} internal link(s).`) : warn("No internal links.");
      },
    },
    {
      label: "External links",
      hint: "Outbound links add context but leave your site.",
      run: (s) => {
        const n = anchorHrefs(s).filter((a) => a.external).length;
        return pass(`${n} external link(s).`);
      },
    },
    {
      label: "Anchor links",
      hint: "In-page anchors aid long documents.",
      run: (s) => {
        const n = count(s, 'a[href^="#"]');
        return pass(`${n} anchor link(s).`);
      },
    },
    {
      label: "mailto links",
      hint: "Email links should be intentional.",
      run: (s) => {
        const n = count(s, 'a[href^="mailto:"]');
        return n <= 3 ? pass(`${n} mailto link(s).`) : warn(`${n} mailto links.`);
      },
    },
    {
      label: "tel links",
      hint: "Phone links help mobile visitors.",
      run: (s) => {
        const n = count(s, 'a[href^="tel:"]');
        return pass(`${n} telephone link(s).`);
      },
    },
    {
      label: "target=_blank links",
      hint: "New-tab links should be deliberate.",
      run: (s) => {
        const n = count(s, 'a[target="_blank"]');
        return n <= 5 ? pass(`${n} new-tab link(s).`) : warn(`${n} links open a new tab.`);
      },
    },
    {
      label: "Unsafe target=_blank",
      hint: "target=_blank without rel=noopener exposes window.opener.",
      run: (s) => {
        let n = 0;
        s.$('a[target="_blank"]').each((_: number, el: unknown) => {
          const rel = String(s.$(el).attr("rel") ?? "").toLowerCase();
          if (!rel.includes("noopener") && !rel.includes("noreferrer")) n += 1;
        });
        return n === 0 ? pass("All new-tab links use rel=noopener.") : warn(`${n} new-tab link(s) lack rel=noopener.`);
      },
    },
    {
      label: "nofollow links",
      hint: "nofollow tells crawlers not to endorse the target.",
      run: (s) => {
        const n = count(s, 'a[rel*="nofollow" i]');
        return pass(`${n} nofollow link(s).`);
      },
    },
    {
      label: "sponsored links",
      hint: "Paid links should be marked sponsored.",
      run: (s) => {
        const n = count(s, 'a[rel*="sponsored" i]');
        return pass(`${n} sponsored link(s).`);
      },
    },
    {
      label: "UGC links",
      hint: "User-generated links should be marked ugc.",
      run: (s) => {
        const n = count(s, 'a[rel*="ugc" i]');
        return pass(`${n} ugc link(s).`);
      },
    },
    {
      label: "HTTP links on HTTPS",
      hint: "Secure pages should not link to insecure URLs.",
      run: (s) => {
        if (!s.isHttps) return skip("Page is not HTTPS.");
        const n = (s.html.match(/href=["']http:\/\//gi) ?? []).length;
        return n === 0 ? pass("No insecure links.") : warn(`${n} link(s) point to http://.`);
      },
    },
    {
      label: "Empty link text",
      hint: "Links need text or an accessible name.",
      run: (s) => {
        let n = 0;
        s.$("a[href]").each((_: number, el: unknown) => {
          const text = s.$(el).text().trim();
          if (!text && !s.$(el).attr("aria-label") && s.$(el).find("img[alt]").length === 0) n += 1;
        });
        return n === 0 ? pass("No empty links.") : fail(`${n} link(s) have no text.`);
      },
    },
    {
      label: "Generic link text",
      hint: "\"click here\" is ambiguous out of context.",
      run: (s) => {
        let n = 0;
        s.$("a[href]").each((_: number, el: unknown) => {
          const text = s.$(el).text().trim().toLowerCase();
          if (["click here", "here", "read more", "learn more"].includes(text)) n += 1;
        });
        return n === 0 ? pass("No generic link labels.") : warn(`${n} generic label(s).`);
      },
    },
    {
      label: "Long link URLs",
      hint: "Very long URLs are hard to share and read.",
      run: (s) => {
        const n = anchorHrefs(s).filter((a) => a.href.length > 200).length;
        return n === 0 ? pass("No overly long URLs.") : warn(`${n} link(s) exceed 200 characters.`);
      },
    },
    {
      label: "Duplicate hrefs",
      hint: "Repeated targets are fine but worth knowing.",
      run: (s) => {
        const hrefs = anchorHrefs(s).map((a) => a.href);
        const unique = new Set(hrefs);
        return pass(`${hrefs.length - unique.size} repeated href(s).`);
      },
    },
    {
      label: "Total link count",
      hint: "Extremely high link counts dilute attention.",
      run: (s) => {
        const n = count(s, "a[href]");
        return n <= 100 ? pass(`${n} link(s).`) : warn(`${n} links on one page.`);
      },
    },
    {
      label: "rel=noopener coverage",
      hint: "Confirms new-tab links set a safe rel.",
      run: (s) => {
        const links = s.$('a[target="_blank"]');
        if (links.length === 0) return skip("No new-tab links.");
        const safe = links.filter((_: number, el: unknown) => /noopener|noreferrer/i.test(String(s.$(el).attr("rel") ?? ""))).length;
        return safe === links.length ? pass("All new-tab links are safe.") : warn(`${safe}/${links.length} new-tab links are safe.`);
      },
    },
  ],
};
