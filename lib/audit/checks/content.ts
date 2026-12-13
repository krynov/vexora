import {
  count,
  fail,
  fleschReadingEase,
  headingLevels,
  meta,
  pass,
  skip,
  warn,
  type CatalogCategory,
  type Signals,
} from "./shared";

/* ------------------------------------------------------------------ */
/* Content quality                                                     */
/* ------------------------------------------------------------------ */

function wordsOf(text: string): string[] {
  return text.match(/[A-Za-z0-9''-]+/g) ?? [];
}

function paragraphs(s: Signals): string[] {
  const out: string[] = [];
  s.$("p").each((_: number, el: unknown) => {
    const text = s.$(el).text().replace(/\s+/g, " ").trim();
    if (text) out.push(text);
  });
  return out;
}

function proseText(s: Signals): string {
  const blocks = paragraphs(s);
  return blocks.length > 0 ? blocks.join(" ") : s.text;
}

function sentenceCount(text: string): number {
  return Math.max(1, (text.match(/[.!?]+(?:\s|$)/g) ?? []).length);
}

function inPageAnchors(s: Signals): { total: number; broken: number } {
  let total = 0;
  let broken = 0;
  s.$('a[href^="#"]').each((_: number, el: unknown) => {
    const href = String(s.$(el).attr("href") ?? "");
    if (href.length <= 1) return; // bare "#" is handled by the placeholder check
    total += 1;
    const id = href.slice(1);
    if (!s.$(`[id="${id}"], [name="${id}"]`).length) broken += 1;
  });
  return { total, broken };
}

export const contentQuality: CatalogCategory = {
  id: "content-quality",
  title: "Content Quality",
  description: "Readability, structure and copy hygiene measured from the visible text of the page.",
  checks: [
    {
      label: "Paragraph structure",
      hint: "Body copy should be broken into readable paragraphs.",
      run: (s) => {
        const n = paragraphs(s).length;
        if (n >= 3) return pass(`${n} paragraph(s) of body copy.`);
        if (n >= 1) return warn(`${n} paragraph — aim for 3+ short blocks.`);
        return fail("No <p> paragraphs found in the body.");
      },
    },
    {
      label: "Average paragraph length",
      hint: "Very long paragraphs are hard to scan on screens.",
      run: (s) => {
        const blocks = paragraphs(s);
        if (blocks.length === 0) return skip("No paragraphs to measure.");
        const totalWords = blocks.reduce((sum, block) => sum + wordsOf(block).length, 0);
        const avg = Math.round(totalWords / blocks.length);
        if (avg <= 120) return pass(`${avg} words per paragraph on average.`);
        if (avg <= 200) return warn(`${avg} words per paragraph — split long blocks.`);
        return fail(`${avg} words per paragraph — very dense.`);
      },
    },
    {
      label: "Long paragraphs",
      hint: "Paragraphs over ~150 words should be split.",
      run: (s) => {
        const long = paragraphs(s).filter((block) => wordsOf(block).length > 150).length;
        if (long === 0) return pass("No paragraph exceeds 150 words.");
        if (long <= 2) return warn(`${long} paragraph(s) exceed 150 words.`);
        return fail(`${long} paragraphs exceed 150 words.`);
      },
    },
    {
      label: "Average sentence length",
      hint: "Sentences shorter than ~28 words read more easily.",
      run: (s) => {
        const prose = proseText(s);
        const words = wordsOf(prose);
        if (words.length < 30) return skip("Not enough copy to measure sentences.");
        const avg = Math.round(words.length / sentenceCount(prose));
        if (avg <= 28) return pass(`${avg} words per sentence on average.`);
        if (avg <= 40) return warn(`${avg} words per sentence — tighten the long ones.`);
        return fail(`${avg} words per sentence — hard to read.`);
      },
    },
    {
      label: "Readability (Flesch)",
      hint: "A Flesch reading-ease score above ~35 suits a general audience.",
      run: (s) => {
        const score = fleschReadingEase(proseText(s));
        if (score === null) return skip("Not enough copy to score readability.");
        if (score >= 35) return pass(`Flesch reading ease ${score}/100.`);
        if (score >= 20) return warn(`Flesch reading ease ${score}/100 — fairly dense.`);
        return fail(`Flesch reading ease ${score}/100 — very hard to read.`);
      },
    },
    {
      label: "Scannable lists",
      hint: "Lists break up dense copy and aid scanning.",
      run: (s) => {
        const n = count(s, "ul, ol");
        return n > 0 ? pass(`${n} list(s) on the page.`) : warn("No <ul>/<ol> lists found — consider using them.");
      },
    },
    {
      label: "Emphasis for scanning",
      hint: "Bold or italic text helps readers skim.",
      run: (s) => {
        const n = count(s, "strong, em, b, i");
        return n > 0 ? pass(`${n} emphasised phrase(s).`) : skip("No emphasis markup (optional).");
      },
    },
    {
      label: "Heading density",
      hint: "Headings create a scannable outline.",
      run: (s) => {
        const n = headingLevels(s).length;
        if (n >= 3) return pass(`${n} heading(s).`);
        if (n >= 1) return warn(`${n} heading(s) — add more structure.`);
        return fail("No headings found.");
      },
    },
    {
      label: "Lorem ipsum placeholder",
      hint: "Placeholder copy should never ship.",
      run: (s) => (/lorem ipsum/i.test(s.text) ? fail("Lorem ipsum placeholder text found.") : pass("No placeholder copy.")),
    },
    {
      label: "Unfinished TODOs",
      hint: "TODO/FIXME comments often mean unfinished content.",
      run: (s) => (/todo:|fixme:/i.test(s.html) ? warn("TODO/FIXME marker found in the HTML.") : pass("No TODO/FIXME markers.")),
    },
    {
      label: "Placeholder links",
      hint: "Links to \"#\" go nowhere.",
      run: (s) => {
        const n = count(s, 'a[href="#"]');
        return n === 0 ? pass("No dead placeholder links.") : warn(`${n} link(s) point at "#".`);
      },
    },
    {
      label: "\"Coming soon\" copy",
      hint: "Launch placeholders look unfinished.",
      run: (s) => (/coming soon|under construction/i.test(s.text) ? warn("Launch placeholder copy found.") : pass("No launch placeholder copy.")),
    },
    {
      label: "Contact details",
      hint: "Visitors need a way to reach a human.",
      run: (s) => {
        const direct = count(s, 'a[href^="mailto:"], a[href^="tel:"]');
        if (direct > 0) return pass(`${direct} direct contact link(s).`);
        const contact = count(s, 'a[href*="contact" i]');
        if (contact > 0) return pass("Contact page linked.");
        return skip("No direct contact details on this page (optional).");
      },
    },
    {
      label: "Freshness / copyright",
      hint: "A current year signals the site is maintained.",
      run: (s) => {
        const year = new Date().getFullYear();
        if (new RegExp(`©|copyright`).test(s.text) && new RegExp(String(year - 1) + "|" + String(year)).test(s.text)) {
          return pass("Current copyright year present.");
        }
        if (count(s, "time[datetime]") > 0) return pass("Machine-readable date found.");
        if (/©|copyright/i.test(s.text)) return warn("Copyright present but no current year.");
        return skip("No dated content (optional).");
      },
    },
    {
      label: "Duplicate title tags",
      hint: "Multiple title tags confuse search engines.",
      run: (s) => {
        const n = count(s, "title");
        return n <= 1 ? pass(`${n} title tag.`) : warn(`${n} title tags found.`);
      },
    },
    {
      label: "Duplicate meta descriptions",
      hint: "Only one description tag should be present.",
      run: (s) => {
        const n = count(s, 'meta[name="description"]');
        return n <= 1 ? pass(`${n} description tag.`) : warn(`${n} meta descriptions found.`);
      },
    },
    {
      label: "In-page anchors resolve",
      hint: "In-page links should point at an existing id.",
      run: (s) => {
        const { total, broken } = inPageAnchors(s);
        if (total === 0) return skip("No in-page anchors.");
        return broken === 0 ? pass(`All ${total} anchor(s) resolve.`) : warn(`${broken}/${total} anchor(s) point at missing ids.`);
      },
    },
    {
      label: "Non-empty headings",
      hint: "Headings must contain readable text.",
      run: (s) => {
        let empty = 0;
        s.$("h1, h2, h3, h4, h5, h6").each((_: number, el: unknown) => {
          if (!s.$(el).text().trim()) empty += 1;
        });
        return empty === 0 ? pass("All headings have text.") : warn(`${empty} empty heading(s).`);
      },
    },
    {
      label: "All-caps text",
      hint: "Long runs of capitals are hard to read.",
      run: (s) => {
        const words = wordsOf(s.text);
        if (words.length < 50) return skip("Not enough copy to measure.");
        const caps = words.filter((word) => word.length > 2 && word === word.toUpperCase() && /[A-Z]/.test(word)).length;
        const ratio = Math.round((caps / words.length) * 100);
        if (ratio <= 15) return pass(`${ratio}% all-caps words.`);
        return warn(`${ratio}% of words are all-caps — tiring to read.`);
      },
    },
    {
      label: "Exclamation marks",
      hint: "Excessive exclamation marks read as spam.",
      run: (s) => {
        const n = (s.text.match(/!/g) ?? []).length;
        if (n <= 3) return pass(`${n} exclamation mark(s).`);
        return warn(`${n} exclamation marks — tone it down.`);
      },
    },
  ],
};

/* ------------------------------------------------------------------ */
/* Structured data (schema.org)                                        */
/* ------------------------------------------------------------------ */

type JsonLd = Record<string, unknown>;

function jsonLdNodes(s: Signals): { nodes: JsonLd[]; invalid: number } {
  const nodes: JsonLd[] = [];
  let invalid = 0;
  s.$('script[type="application/ld+json"]').each((_: number, el: unknown) => {
    const raw = s.$(el).contents().text();
    if (!raw.trim()) return;
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of list) {
        if (node && typeof node === "object") nodes.push(node as JsonLd);
      }
    } catch {
      invalid += 1;
    }
  });
  return { nodes, invalid };
}

function typeValues(node: JsonLd): string[] {
  const value = node["@type"];
  if (typeof value === "string") return [value.toLowerCase()];
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string").map((v) => v.toLowerCase());
  return [];
}

function flatten(nodes: JsonLd[]): JsonLd[] {
  const out: JsonLd[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!value || typeof value !== "object") return;
    const node = value as JsonLd;
    out.push(node);
    if ("@graph" in node) walk(node["@graph"]);
    for (const key of ["mainEntity", "itemListElement", "author", "publisher", "creator"]) {
      if (key in node) walk(node[key]);
    }
  };
  nodes.forEach(walk);
  return out;
}

function allTypes(nodes: JsonLd[]): Set<string> {
  const out = new Set<string>();
  for (const node of flatten(nodes)) for (const type of typeValues(node)) out.add(type);
  return out;
}

function findType(nodes: JsonLd[], wanted: string[]): JsonLd | null {
  const targets = wanted.map((w) => w.toLowerCase());
  return flatten(nodes).find((node) => typeValues(node).some((type) => targets.includes(type))) ?? null;
}

function stringField(node: JsonLd | null, key: string): string {
  if (!node) return "";
  const value = node[key];
  if (typeof value === "string") return value.trim();
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const inner = value as JsonLd;
    for (const candidate of ["name", "url", "@id"]) {
      if (typeof inner[candidate] === "string") return (inner[candidate] as string).trim();
    }
  }
  if (Array.isArray(value) && value.length > 0) return stringField({ [key]: value[0] }, key);
  return "";
}

function requireType(nodes: JsonLd[], types: string[], label: string): ReturnType<typeof pass> {
  const node = findType(nodes, types);
  if (!node) return skip(`No ${label} schema on this page (optional).`);
  return pass(`${label} schema found.`);
}

export const structuredData: CatalogCategory = {
  id: "structured-data",
  title: "Structured Data",
  description: "schema.org JSON-LD parsed from the page — the markup behind rich search results.",
  checks: [
    {
      label: "JSON-LD present",
      hint: "JSON-LD is the format search engines prefer.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        return nodes.length > 0 ? pass(`${nodes.length} JSON-LD node(s) found.`) : warn("No JSON-LD structured data.");
      },
    },
    {
      label: "JSON-LD parses",
      hint: "Invalid JSON is ignored entirely by crawlers.",
      run: (s) => {
        const { nodes, invalid } = jsonLdNodes(s);
        if (invalid > 0) return fail(`${invalid} JSON-LD block(s) failed to parse.`);
        return nodes.length > 0 ? pass("All JSON-LD blocks parse.") : skip("No JSON-LD to parse.");
      },
    },
    {
      label: "@context is schema.org",
      hint: "The @context tells parsers which vocabulary is used.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        if (nodes.length === 0) return skip("No JSON-LD to inspect.");
        const ok = nodes.filter((node) => typeof node["@context"] === "string" && /schema\.org/i.test(node["@context"] as string)).length;
        return ok === nodes.length ? pass("All blocks use schema.org.") : warn(`${nodes.length - ok} block(s) missing a schema.org @context.`);
      },
    },
    {
      label: "@type declared",
      hint: "Every entity should declare what it is.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        if (nodes.length === 0) return skip("No JSON-LD to inspect.");
        const typed = flatten(nodes).filter((node) => typeValues(node).length > 0).length;
        return typed > 0 ? pass(`${typed} typed node(s); ${Array.from(allTypes(nodes)).slice(0, 6).join(", ")}.`) : warn("No @type declarations found.");
      },
    },
    {
      label: "Organization schema",
      hint: "Identifies the publisher behind the site.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        return requireType(nodes, ["Organization", "LocalBusiness", "Corporation", "NGO"], "Organization");
      },
    },
    {
      label: "WebSite schema",
      hint: "Describes the site as a whole.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        return requireType(nodes, ["WebSite"], "WebSite");
      },
    },
    {
      label: "Page/content type",
      hint: "WebPage, Article or FAQPage describe the page itself.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        return requireType(nodes, ["WebPage", "Article", "BlogPosting", "NewsArticle", "FAQPage", "CollectionPage"], "page");
      },
    },
    {
      label: "BreadcrumbList schema",
      hint: "Breadcrumbs replace the URL in search results.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        return requireType(nodes, ["BreadcrumbList"], "BreadcrumbList");
      },
    },
    {
      label: "Product / Offer schema",
      hint: "Needed for product rich results.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        return requireType(nodes, ["Product", "Offer", "AggregateOffer"], "Product");
      },
    },
    {
      label: "FAQ schema",
      hint: "FAQPage can earn expandable results.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        return requireType(nodes, ["FAQPage", "Question", "QAPage"], "FAQ");
      },
    },
    {
      label: "Person schema",
      hint: "Author markup strengthens E-E-A-T.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        return requireType(nodes, ["Person"], "Person");
      },
    },
    {
      label: "Organization name",
      hint: "The publisher should be named.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        const org = findType(nodes, ["Organization", "LocalBusiness", "Corporation"]);
        if (!org) return skip("No Organization schema.");
        return stringField(org, "name") ? pass(stringField(org, "name")) : warn("Organization schema has no name.");
      },
    },
    {
      label: "Organization URL",
      hint: "The publisher's canonical address.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        const org = findType(nodes, ["Organization", "LocalBusiness", "Corporation"]);
        if (!org) return skip("No Organization schema.");
        return stringField(org, "url") ? pass(stringField(org, "url")) : warn("Organization schema has no url.");
      },
    },
    {
      label: "Organization logo",
      hint: "Logo markup feeds brand knowledge panels.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        const org = findType(nodes, ["Organization", "LocalBusiness", "Corporation"]);
        if (!org) return skip("No Organization schema.");
        return stringField(org, "logo") || stringField(org, "image") ? pass("Logo/image present.") : warn("Organization schema has no logo.");
      },
    },
    {
      label: "Organization sameAs",
      hint: "sameAs links social profiles to the entity.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        const org = findType(nodes, ["Organization", "LocalBusiness", "Corporation"]);
        if (!org) return skip("No Organization schema.");
        const sameAs = org["sameAs"];
        return (Array.isArray(sameAs) && sameAs.length > 0) || typeof sameAs === "string" ? pass("sameAs profiles linked.") : skip("No sameAs profiles (optional).");
      },
    },
    {
      label: "WebSite name",
      hint: "Names the site for sitelinks search boxes.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        const site = findType(nodes, ["WebSite"]);
        if (!site) return skip("No WebSite schema.");
        return stringField(site, "name") ? pass(stringField(site, "name")) : warn("WebSite schema has no name.");
      },
    },
    {
      label: "WebSite URL",
      hint: "The site's canonical home URL.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        const site = findType(nodes, ["WebSite"]);
        if (!site) return skip("No WebSite schema.");
        return stringField(site, "url") ? pass(stringField(site, "url")) : warn("WebSite schema has no url.");
      },
    },
    {
      label: "Primary entity image",
      hint: "Images make rich result cards possible.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        if (nodes.length === 0) return skip("No JSON-LD to inspect.");
        const withImage = flatten(nodes).some((node) => typeof node["image"] === "string" || (typeof node["image"] === "object" && node["image"] !== null));
        return withImage ? pass("Structured data references an image.") : skip("No image on the primary entity (optional).");
      },
    },
    {
      label: "No duplicate @type blocks",
      hint: "Repeated entities should be merged via @graph/@id.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        if (nodes.length === 0) return skip("No JSON-LD to inspect.");
        const counts = new Map<string, number>();
        for (const node of flatten(nodes)) {
          for (const type of typeValues(node)) counts.set(type, (counts.get(type) ?? 0) + 1);
        }
        const dupes = Array.from(counts.entries()).filter(([, n]) => n > 1);
        return dupes.length === 0 ? pass("No duplicate entity types.") : warn(`Repeated types: ${dupes.map(([t]) => t).slice(0, 4).join(", ")}.`);
      },
    },
    {
      label: "@graph grouping",
      hint: "@graph keeps related entities in one block.",
      run: (s) => {
        const { nodes } = jsonLdNodes(s);
        if (nodes.length === 0) return skip("No JSON-LD to inspect.");
        return nodes.some((node) => "@graph" in node) ? pass("@graph is used.") : skip("No @graph (fine for a single entity).");
      },
    },
  ],
};
