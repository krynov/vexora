import type { CheckStatus } from "../types";
import {
  anchorHrefs,
  count,
  fail,
  header,
  headingLevels,
  headingOrderIssue,
  meta,
  pass,
  present,
  prop,
  skip,
  warn,
  type CatalogCategory,
  type Signals,
} from "./shared";

function jsonLdBlocks(s: Signals): { total: number; valid: number } {
  let total = 0;
  let valid = 0;
  s.$('script[type="application/ld+json"]').each((_: number, el: unknown) => {
    total += 1;
    try {
      JSON.parse(s.$(el).contents().text());
      valid += 1;
    } catch {
      /* invalid block */
    }
  });
  return { total, valid };
}

/** Distinct off-origin hosts referenced by scripts, frames or stylesheet links. */
function thirdPartyHosts(s: Signals): Set<string> {
  const hosts = new Set<string>();
  s.$("script[src], iframe[src], link[href]").each((_: number, el: unknown) => {
    const raw = String(s.$(el).attr("src") ?? s.$(el).attr("href") ?? "");
    if (!raw) return;
    try {
      const url = new URL(raw, s.finalUrl);
      if (url.hostname && url.hostname !== s.hostname) hosts.add(url.hostname);
    } catch {
      /* ignore malformed URLs */
    }
  });
  return hosts;
}

export const seo: CatalogCategory = {
  id: "seo",
  title: "SEO & Metadata",
  description: "Crawlability, indexability and on-page search signals read from the live document.",
  checks: [
    {
      label: "Title tag",
      hint: "A unique 10–60 character title shapes the search snippet.",
      run: (s) => {
        const title = s.$("title").first().text().trim();
        if (!title) return fail("No <title> tag found.");
        if (title.length < 10) return warn(`${title.length} characters — too short: "${title}"`);
        if (title.length > 60) return warn(`${title.length} characters — likely truncated in results: "${title}"`);
        return pass(`${title.length} characters: "${title}"`);
      },
    },
    {
      label: "Meta description",
      hint: "A 50–160 character description controls the snippet copy.",
      run: (s) => {
        const value = meta(s, "description");
        if (!value) return fail("No meta description found.");
        if (value.length < 50) return warn(`${value.length} characters — short; aim for 50–160.`);
        if (value.length > 160) return warn(`${value.length} characters — will be truncated.`);
        return pass(`${value.length} characters.`);
      },
    },
    {
      label: "Canonical tag",
      hint: "Exactly one canonical tag prevents duplicate-content dilution.",
      run: (s) => {
        const nodes = s.$('link[rel="canonical"]');
        if (nodes.length === 1) return pass(`Found: ${nodes.first().attr("href")}`);
        if (nodes.length > 1) return warn(`${nodes.length} canonical tags found — keep exactly one.`);
        return fail("Missing canonical tag — duplicates may compete in search.");
      },
    },
    {
      label: "H1 heading",
      hint: "One clear H1 anchors the page topic.",
      run: (s) => {
        const levels = headingLevels(s);
        const h1 = levels.filter((l) => l === 1).length;
        if (h1 === 1) return pass("Exactly one <h1> found.");
        if (h1 === 0) return fail("No <h1> found.");
        return warn(`${h1} <h1> tags found — use one primary heading.`);
      },
    },
    {
      label: "Heading hierarchy",
      hint: "Headings should descend one level at a time.",
      run: (s) => {
        const levels = headingLevels(s);
        if (levels.length === 0) return warn("No headings found on the page.");
        const issue = headingOrderIssue(levels);
        if (issue) return warn(`Skipped heading level: ${issue}.`);
        return pass(`${levels.length} headings descend in order.`);
      },
    },
    {
      label: "robots.txt",
      hint: "Crawlers look for crawl rules at /robots.txt.",
      run: (s) =>
        s.robots
          ? pass(`Found, ${s.robots.split("\n").filter(Boolean).length} line(s).`)
          : fail("Not found at /robots.txt."),
    },
    {
      label: "sitemap.xml",
      hint: "A sitemap helps search engines discover every page.",
      run: (s) => (s.sitemapOk ? pass("Found at /sitemap.xml.") : warn("Not found at /sitemap.xml.")),
    },
    {
      label: "Structured data (JSON-LD)",
      hint: "Valid schema.org JSON-LD enables rich results.",
      run: (s) => {
        const { total, valid } = jsonLdBlocks(s);
        if (valid > 0) return pass(`${valid} valid JSON-LD block(s) of ${total}.`);
        if (total > 0) return fail(`${total} JSON-LD block(s) found but none parse.`);
        return warn("No JSON-LD structured data found.");
      },
    },
    {
      label: "Meta robots indexable",
      hint: "A stray noindex directive removes the page from search.",
      run: (s) => {
        const value = meta(s, "robots").toLowerCase();
        if (value.includes("noindex")) return fail(`Meta robots says "${value}".`);
        return pass(value ? `Meta robots: ${value}.` : "No restrictive robots meta.");
      },
    },
    {
      label: "X-Robots-Tag indexable",
      hint: "The header can override meta robots for the whole response.",
      run: (s) => {
        const value = header(s, "x-robots-tag").toLowerCase();
        if (value.includes("noindex")) return fail(`X-Robots-Tag: ${value}.`);
        return pass(value || "No restrictive X-Robots-Tag header.");
      },
    },
    {
      label: "Open Graph title",
      hint: "og:title is the headline used when the page is shared.",
      run: (s) => present(prop(s, "og:title"), "og:title is not set."),
    },
    {
      label: "Open Graph description",
      hint: "og:description supplies the share-card summary.",
      run: (s) => present(prop(s, "og:description"), "og:description is not set."),
    },
    {
      label: "Open Graph image",
      hint: "A 1200×630 og:image makes link previews stand out.",
      run: (s) => present(prop(s, "og:image"), "og:image is not set."),
    },
    {
      label: "Twitter card",
      hint: "twitter:card enables rich cards on X.",
      run: (s) => present(meta(s, "twitter:card"), "twitter:card is not set."),
    },
    {
      label: "Language attribute",
      hint: "<html lang> tells search and screen readers the language.",
      run: (s) => {
        const lang = s.$("html").attr("lang");
        return lang ? pass(`Set to "${lang}".`) : fail("No lang attribute on <html>.");
      },
    },
    {
      label: "Viewport meta",
      hint: "Responsive rendering starts with width=device-width.",
      run: (s) => {
        const viewport = meta(s, "viewport");
        if (!viewport) return fail("No viewport meta tag found.");
        if (!viewport.includes("width=device-width")) return warn(`Viewport is "${viewport}" — add width=device-width.`);
        return pass(viewport);
      },
    },
    {
      label: "Favicon",
      hint: "A favicon appears in tabs, bookmarks and search results.",
      run: (s) => {
        const icons = count(s, 'link[rel*="icon"]');
        return icons > 0 ? pass(`${icons} icon link(s) found.`) : warn('No <link rel="icon"> found.');
      },
    },
    {
      label: "Internal links",
      hint: "Internal links spread authority and help discovery.",
      run: (s) => {
        const internal = anchorHrefs(s).filter((a) => a.internal).length;
        return internal > 0 ? pass(`${internal} internal link(s) found.`) : warn("No internal links found on this page.");
      },
    },
    {
      label: "Image alt coverage",
      hint: "Alt text makes images understandable and indexable.",
      run: (s) => {
        const images = s.$("img");
        if (images.length === 0) return skip("No <img> tags found.");
        const missing = images.filter((_: number, el: unknown) => s.$(el).attr("alt") === undefined).length;
        const covered = images.length - missing;
        if (missing === 0) return pass(`All ${images.length} images have alt text.`);
        if (covered / images.length >= 0.8) return warn(`${covered}/${images.length} images have alt text.`);
        return fail(`Only ${covered}/${images.length} images have alt text.`);
      },
    },
    {
      label: "Word count",
      hint: "Thin pages struggle to rank for competitive queries.",
      run: (s) => {
        const words = s.text.trim().split(/\s+/).filter(Boolean).length;
        if (words >= 300) return pass(`${words} words of visible copy.`);
        if (words >= 100) return warn(`${words} words — thin; add useful copy.`);
        return fail(`${words} words — very little indexable text.`);
      },
    },
  ],
};

export const performance: CatalogCategory = {
  id: "performance",
  title: "Performance",
  description: "Measured from this real fetch — response time, page weight and render-blocking work.",
  checks: [
    {
      label: "Server response time",
      hint: "The initial HTML response should arrive quickly.",
      run: (s) => {
        if (s.responseTimeMs < 1_000) return pass(`${s.responseTimeMs}ms for the HTML document.`);
        // Cold serverless starts and a slow client link can push a single
        // request well past 2s without the origin being unhealthy, so only a
        // genuinely broken (>10s) response is a hard failure.
        if (s.responseTimeMs < 10_000) return warn(`${s.responseTimeMs}ms — noticeable delay (re-run to rule out a cold start).`);
        return fail(`${s.responseTimeMs}ms — slow origin response.`);
      },
    },
    {
      label: "HTML document weight",
      hint: "Large HTML delays parsing and costs bandwidth.",
      run: (s) => {
        const kb = Math.round(s.htmlBytes / 1024);
        if (kb < 300) return pass(`${kb}KB of HTML.`);
        if (kb < 600) return warn(`${kb}KB of HTML — consider trimming.`);
        return fail(`${kb}KB of HTML — heavy.`);
      },
    },
    {
      label: "Compression enabled",
      hint: "Text responses should be compressed in transit.",
      run: (s) => {
        const encoding = header(s, "content-encoding");
        return encoding ? pass(`Compressed with ${encoding}.`) : warn("No Content-Encoding header — text is sent uncompressed.");
      },
    },
    {
      label: "Compression algorithm",
      hint: "Brotli usually beats gzip for text assets.",
      run: (s) => {
        const encoding = header(s, "content-encoding").toLowerCase();
        if (encoding.includes("br")) return pass("Brotli compression in use.");
        if (encoding) return warn(`${encoding} compression in use — Brotli is typically smaller.`);
        return fail("No compression algorithm advertised.");
      },
    },
    {
      label: "External scripts",
      hint: "Every external script adds a network dependency.",
      run: (s) => {
        const n = count(s, "script[src]");
        if (n <= 12) return pass(`${n} external script(s).`);
        if (n <= 25) return warn(`${n} external scripts — review for duplicates.`);
        return fail(`${n} external scripts — high request count.`);
      },
    },
    {
      label: "Inline scripts",
      hint: "Large inline scripts block parsing and bypass caching.",
      run: (s) => {
        const n = s.$("script:not([src])").length;
        if (n <= 6) return pass(`${n} inline script block(s).`);
        if (n <= 15) return warn(`${n} inline script blocks.`);
        return fail(`${n} inline script blocks — move code to cacheable files.`);
      },
    },
    {
      label: "Stylesheets",
      hint: "Each stylesheet is a render-blocking request.",
      run: (s) => {
        const n = count(s, 'link[rel="stylesheet"]');
        if (n <= 6) return pass(`${n} stylesheet(s).`);
        if (n <= 12) return warn(`${n} stylesheets — consider bundling.`);
        return fail(`${n} stylesheets — excessive render-blocking CSS.`);
      },
    },
    {
      label: "Inline style blocks",
      hint: "Large <style> blocks are re-downloaded on every page view.",
      run: (s) => {
        const n = count(s, "style");
        if (n <= 2) return pass(`${n} inline <style> block(s).`);
        if (n <= 6) return warn(`${n} inline style blocks.`);
        return fail(`${n} inline style blocks — move to a cached stylesheet.`);
      },
    },
    {
      label: "Render-blocking scripts",
      hint: "Scripts without async/defer pause HTML parsing (type=module defers automatically).",
      run: (s) => {
        let blocking = 0;
        s.$("script[src]").each((_: number, el: unknown) => {
          const $el = s.$(el);
          const isModule = String($el.attr("type") ?? "").toLowerCase() === "module";
          if (!isModule && $el.attr("async") === undefined && $el.attr("defer") === undefined) blocking += 1;
        });
        if (blocking <= 1) return pass(`${blocking} render-blocking script(s).`);
        if (blocking <= 3) return warn(`${blocking} script(s) block rendering.`);
        return fail(`${blocking} scripts block rendering.`);
      },
    },
    {
      label: "Render-blocking stylesheets",
      hint: "Non-critical CSS can load asynchronously.",
      run: (s) => {
        let blocking = 0;
        s.$('link[rel="stylesheet"]').each((_: number, el: unknown) => {
          const media = String(s.$(el).attr("media") ?? "all").toLowerCase();
          if (media === "all" || media === "screen") blocking += 1;
        });
        if (blocking <= 1) return pass(`${blocking} render-blocking stylesheet(s).`);
        if (blocking <= 3) return warn(`${blocking} render-blocking stylesheet(s).`);
        return fail(`${blocking} render-blocking stylesheets.`);
      },
    },
    {
      label: "Preconnect hints",
      hint: "preconnect warms up origins used by critical assets.",
      run: (s) => {
        const n = count(s, 'link[rel="preconnect"]');
        if (n > 0) return pass(`${n} preconnect hint(s).`);
        if (thirdPartyHosts(s).size === 0) return skip("No third-party origins to warm up.");
        return warn("Third-party origins are used but no preconnect hints found.");
      },
    },
    {
      label: "DNS-prefetch hints",
      hint: "dns-prefetch resolves third-party hosts early.",
      run: (s) => {
        const n = count(s, 'link[rel="dns-prefetch"]');
        if (n > 0) return pass(`${n} dns-prefetch hint(s).`);
        if (thirdPartyHosts(s).size === 0) return skip("No third-party origins to resolve early.");
        return warn("Third-party origins are used but no dns-prefetch hints found.");
      },
    },
    {
      label: "Preload hints",
      hint: "preload starts critical fonts and images sooner.",
      run: (s) => {
        const n = count(s, 'link[rel="preload"]');
        return n > 0 ? pass(`${n} preload hint(s).`) : skip("No preload hints (optional).");
      },
    },
    {
      label: "Resource hints total",
      hint: "Hints should cover the origins and assets that matter.",
      run: (s) => {
        const n = count(s, 'link[rel="preconnect"], link[rel="dns-prefetch"], link[rel="preload"], link[rel="prefetch"]');
        return n > 0 ? pass(`${n} resource hint(s) found.`) : skip("No resource hints (optional).");
      },
    },
    {
      label: "Image count",
      hint: "A very high image count multiplies requests and weight.",
      run: (s) => {
        const n = count(s, "img");
        if (n <= 40) return pass(`${n} image(s) on the page.`);
        if (n <= 80) return warn(`${n} images — check that each earns its place.`);
        return fail(`${n} images — consider lazy loading and trimming.`);
      },
    },
    {
      label: "Lazy-loaded images",
      hint: "Offscreen images should use loading=lazy.",
      run: (s) => {
        const images = count(s, "img");
        if (images === 0) return skip("No images found.");
        const lazy = count(s, 'img[loading="lazy"]');
        if (lazy > 0) return pass(`${lazy}/${images} images are lazy-loaded.`);
        return warn(`None of ${images} images use loading="lazy".`);
      },
    },
    {
      label: "HTML Cache-Control",
      hint: "Cache headers control how long the document is reused.",
      run: (s) => {
        const value = header(s, "cache-control");
        return value ? pass(value) : warn("No Cache-Control header on the HTML response.");
      },
    },
    {
      label: "ETag",
      hint: "ETag enables cheap conditional revalidation.",
      run: (s) => {
        const value = header(s, "etag");
        return value ? pass(value) : warn("No ETag header.");
      },
    },
    {
      label: "Last-Modified",
      hint: "Last-Modified gives caches a validation timestamp.",
      run: (s) => {
        const value = header(s, "last-modified");
        return value ? pass(value) : skip("No Last-Modified header (ETag or Cache-Control is sufficient).");
      },
    },
    {
      label: "Scripts in <head>",
      hint: "Head scripts without async/defer delay first paint (type=module is deferred).",
      run: (s) => {
        let n = 0;
        s.$("head script[src]").each((_: number, el: unknown) => {
          const $el = s.$(el);
          const isModule = String($el.attr("type") ?? "").toLowerCase() === "module";
          if (!isModule && $el.attr("async") === undefined && $el.attr("defer") === undefined) {
            n += 1;
          }
        });
        if (n <= 1) return pass(`${n} blocking script(s) in <head>.`);
        if (n <= 3) return warn(`${n} blocking script(s) in <head>.`);
        return fail(`${n} blocking scripts in <head> — move them out or defer them.`);
      },
    },
  ],
};

const OG_FIELDS = ["og:title", "og:description", "og:image", "og:url", "og:type", "og:site_name", "og:locale", "og:image:width", "og:image:height", "og:image:alt"];

export const social: CatalogCategory = {
  id: "social-metadata",
  title: "Social & Sharing",
  description: "Open Graph and Twitter tags that decide how shared links look.",
  checks: [
    ...OG_FIELDS.map((field) => ({
      label: field,
      hint: `${field} controls part of the shared-link preview.`,
      run: (s: Signals) => present(prop(s, field), `${field} is not set.`),
    })),
    ...[
      ["twitter:card", "Card style used by X link previews.", "warn"],
      ["twitter:title", "Headline on the X card.", "warn"],
      ["twitter:description", "Summary on the X card.", "warn"],
      ["twitter:image", "Image on the X card.", "warn"],
      ["twitter:site", "The site's X handle.", "skipped"],
      ["twitter:creator", "The author's X handle.", "skipped"],
      ["theme-color", "Browser UI colour on mobile.", "skipped"],
    ].map(([field, hint, missing]) => ({
      label: field,
      hint,
      run: (s: Signals) => present(meta(s, field), `${field} is not set.`, missing as CheckStatus),
    })),
    {
      label: "apple-touch-icon",
      hint: "iOS home-screen icon for saved pages.",
      run: (s) => present(s.$('link[rel="apple-touch-icon"]').attr("href"), "No apple-touch-icon linked."),
    },
    {
      label: "Web app manifest",
      hint: "Links the installable manifest used by browsers.",
      run: (s) => present(s.$('link[rel="manifest"]').attr("href"), "No manifest linked."),
    },
    {
      label: "Favicon",
      hint: "Icon used by tabs and bookmarks.",
      run: (s) => (count(s, 'link[rel*="icon"]') > 0 ? pass("Favicon linked.") : warn("No favicon link found.")),
    },
  ],
};

export const mobile: CatalogCategory = {
  id: "mobile",
  title: "Mobile & PWA",
  description: "Viewport, touch icons and web-app manifest fields read from the live page.",
  checks: [
    {
      label: "Viewport meta",
      hint: "Required for responsive layout.",
      run: (s) => {
        const value = meta(s, "viewport");
        return value ? pass(value) : fail("No viewport meta tag found.");
      },
    },
    {
      label: "width=device-width",
      hint: "Matches the layout to the device width.",
      run: (s) => {
        const value = meta(s, "viewport");
        return value.includes("width=device-width") ? pass(value) : fail(value || "Viewport missing width=device-width.");
      },
    },
    {
      label: "initial-scale=1",
      hint: "Prevents the initial zoom level from being wrong.",
      run: (s) => {
        const value = meta(s, "viewport");
        return /initial-scale\s*=\s*1(\.0)?/.test(value) ? pass(value) : warn(value || "initial-scale not set.");
      },
    },
    {
      label: "Zoom allowed",
      hint: "maximum-scale=1 blocks pinch-zoom for low-vision users.",
      run: (s) => {
        const value = meta(s, "viewport");
        return /maximum-scale\s*=\s*1(\.0)?\b/.test(value) ? warn(value) : pass(value || "No maximum-scale restriction.");
      },
    },
    {
      label: "user-scalable enabled",
      hint: "user-scalable=no removes a key accessibility tool.",
      run: (s) => {
        const value = meta(s, "viewport");
        return /user-scalable\s*=\s*no/i.test(value) ? fail(value) : pass(value || "Zoom is not disabled.");
      },
    },
    {
      label: "apple-mobile-web-app-capable",
      hint: "Enables standalone mode when saved to iOS home screen.",
      run: (s) => {
        const value = meta(s, "apple-mobile-web-app-capable");
        return value ? pass(value) : skip("Not set (optional for standalone iOS mode).");
      },
    },
    {
      label: "apple-mobile-web-app-status-bar-style",
      hint: "Controls the iOS status bar when launched standalone.",
      run: (s) => {
        const value = meta(s, "apple-mobile-web-app-status-bar-style");
        return value ? pass(value) : skip("Not set (optional for standalone iOS mode).");
      },
    },
    {
      label: "apple-touch-icon",
      hint: "Home-screen icon on iOS.",
      run: (s) => present(s.$('link[rel="apple-touch-icon"]').attr("href"), "Not linked."),
    },
    {
      label: "Manifest linked",
      hint: "Browsers need a link to the web-app manifest.",
      run: (s) => present(s.$('link[rel="manifest"]').attr("href"), "No manifest link in <head>."),
    },
    {
      label: "Manifest fetch",
      hint: "The manifest must load and parse.",
      run: (s) => (s.manifest ? pass("Manifest loaded and parsed.") : skip("No manifest could be fetched.")),
    },
    {
      label: "Manifest name",
      hint: "Full application name used by install prompts.",
      run: (s) => (s.manifest ? present(s.manifest.name, "Manifest has no name.") : skip("No manifest.")),
    },
    {
      label: "Manifest short_name",
      hint: "Short label used under the home-screen icon.",
      run: (s) => (s.manifest ? present(s.manifest.shortName, "Manifest has no short_name.") : skip("No manifest.")),
    },
    {
      label: "Manifest start_url",
      hint: "The page opened when the installed app launches.",
      run: (s) => (s.manifest ? present(s.manifest.startUrl, "Manifest has no start_url.") : skip("No manifest.")),
    },
    {
      label: "Manifest display",
      hint: "standalone/fullscreen makes the app feel native.",
      run: (s) => {
        if (!s.manifest) return skip("No manifest.");
        const value = s.manifest.display ?? "";
        return value === "standalone" || value === "fullscreen" || value === "minimal-ui"
          ? pass(value)
          : warn(value || "display is not set.");
      },
    },
    {
      label: "Manifest icons",
      hint: "Install prompts require at least one icon.",
      run: (s) => {
        if (!s.manifest) return skip("No manifest.");
        return (s.manifest.iconCount ?? 0) > 0 ? pass(`${s.manifest.iconCount} icon(s).`) : fail("No icons declared.");
      },
    },
    {
      label: "Manifest 192px icon",
      hint: "Android install usually needs a 192×192 icon.",
      run: (s) => (s.manifest ? (s.manifest.has192 ? pass("192×192 icon present.") : warn("No 192×192 icon declared.")) : skip("No manifest.")),
    },
    {
      label: "Manifest 512px icon",
      hint: "A 512×512 icon is used for splash screens.",
      run: (s) => (s.manifest ? (s.manifest.has512 ? pass("512×512 icon present.") : warn("No 512×512 icon declared.")) : skip("No manifest.")),
    },
    {
      label: "Manifest theme_color",
      hint: "Tints the browser UI around the app.",
      run: (s) => (s.manifest ? present(s.manifest.themeColor, "theme_color is not set.") : skip("No manifest.")),
    },
    {
      label: "Manifest background_color",
      hint: "Background shown while the app starts.",
      run: (s) => (s.manifest ? present(s.manifest.backgroundColor, "background_color is not set.") : skip("No manifest.")),
    },
    {
      label: "theme-color meta",
      hint: "Colours the address bar on mobile browsers.",
      run: (s) => present(meta(s, "theme-color"), "theme-color is not set."),
    },
  ],
};
