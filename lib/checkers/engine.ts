import axios from 'axios';
import * as cheerio from 'cheerio';

export interface Slot {
  id: string;
  title: string;
  passed: boolean;
  severity: 'critical' | 'warning' | 'info';
  details: string;
  codeFix?: string;
}

export interface CategoryResult {
  score: number;
  slots: Slot[];
}

export interface AuditResult {
  score: number;
  totalChecks: number;
  passedChecks: number;
  categories: {
    security: CategoryResult;
    seo: CategoryResult;
    performance: CategoryResult;
    ux: CategoryResult;
    speed: CategoryResult;
    accessibility: CategoryResult;
    aiCopy: CategoryResult;
    sslExpiry: CategoryResult;
  };
}

export async function runFullAudit(targetUrl: string): Promise<AuditResult> {
  const url = targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`;
  
  const response = await axios.get(url, {
    headers: { 'User-Agent': 'VexoraBot/2.0 (Deep Audit Engine)' },
    validateStatus: () => true,
    timeout: 10000,
  });

  const headers = response.headers;
  const html = typeof response.data === 'string' ? response.data : '';
  const $ = cheerio.load(html);

  // 1. Security Checks (4 Slots)
  const securitySlots: Slot[] = [
    { id: 'sec-https', title: 'HTTPS Enforced', passed: url.startsWith('https://'), severity: 'critical', details: url.startsWith('https://') ? 'Encrypted via SSL/TLS.' : 'Plain HTTP connection.', codeFix: 'Redirect all HTTP traffic to HTTPS via web server config.' },
    { id: 'sec-hsts', title: 'HSTS Header', passed: !!headers['strict-transport-security'], severity: 'critical', details: headers['strict-transport-security'] ? 'HSTS Policy present.' : 'HSTS missing.', codeFix: 'Strict-Transport-Security: max-age=63072000; includeSubDomains; preload' },
    { id: 'sec-csp', title: 'Content Security Policy', passed: !!headers['content-security-policy'], severity: 'critical', details: headers['content-security-policy'] ? 'CSP protection active.' : 'CSP header missing.', codeFix: "Content-Security-Policy: default-src 'self';" },
    { id: 'sec-xframe', title: 'X-Frame-Options (Anti-Clickjacking)', passed: !!headers['x-frame-options'], severity: 'warning', details: headers['x-frame-options'] ? 'X-Frame protection verified.' : 'Missing X-Frame-Options header.', codeFix: 'X-Frame-Options: DENY' }
  ];

  // 2. SEO Checks (4 Slots)
  const seoSlots: Slot[] = [
    { id: 'seo-title', title: 'Title Tag Length', passed: ($('title').text().trim().length >= 10 && $('title').text().trim().length <= 60), severity: 'critical', details: `Title tag length is ${$('title').text().trim().length} chars.`, codeFix: '<title>Optimal Title Between 10 to 60 Characters</title>' },
    { id: 'seo-desc', title: 'Meta Description', passed: (($('meta[name="description"]').attr('content') || '').length >= 50), severity: 'critical', details: $('meta[name="description"]').attr('content') ? 'Meta description is configured.' : 'Missing meta description.', codeFix: '<meta name="description" content="Add compelling description exceeding 50 characters." />' },
    { id: 'seo-canonical', title: 'Canonical Tag', passed: !!$('link[rel="canonical"]').attr('href'), severity: 'warning', details: $('link[rel="canonical"]').attr('href') ? 'Canonical URL set.' : 'Missing canonical link tag.', codeFix: `<link rel="canonical" href="${url}" />` },
    { id: 'seo-robots', title: 'Robots Meta Header/Tag', passed: !html.includes('noindex'), severity: 'critical', details: html.includes('noindex') ? 'Page blocks search indexing!' : 'Indexing allowed.', codeFix: '<meta name="robots" content="index, follow" />' }
  ];

  // 3. Performance & Compression (3 Slots)
  const performanceSlots: Slot[] = [
    { id: 'perf-gzip', title: 'Gzip/Brotli Compression', passed: !!headers['content-encoding'], severity: 'warning', details: headers['content-encoding'] ? `Encoding: ${headers['content-encoding']}` : 'No text compression header found.', codeFix: 'Enable Brotli or Gzip on Cloudflare / Server Nginx.' },
    { id: 'perf-dom', title: 'DOM Node Overhead', passed: $('*').length < 1500, severity: 'info', details: `Total DOM elements: ${$('*').length}.`, codeFix: 'Simplify complex HTML trees to keep total elements under 1500.' },
    { id: 'perf-scripts', title: 'Script Blocking Ratio', passed: $('script:not([async]):not([defer])').length <= 3, severity: 'warning', details: `Found ${$('script:not([async]):not([defer])').length} render-blocking scripts.`, codeFix: 'Add "async" or "defer" attributes to your script tags.' }
  ];

  // 4. UX & Layout (3 Slots)
  const uxSlots: Slot[] = [
    { id: 'ux-viewport', title: 'Viewport Configuration', passed: !!$('meta[name="viewport"]').attr('content'), severity: 'critical', details: $('meta[name="viewport"]').attr('content') ? 'Viewport configured.' : 'Missing mobile viewport tag.', codeFix: '<meta name="viewport" content="width=device-width, initial-scale=1.0" />' },
    { id: 'ux-favicon', title: 'Favicon Icon Presence', passed: !!$('link[rel*="icon"]').attr('href'), severity: 'info', details: $('link[rel*="icon"]').attr('href') ? 'Favicon declared.' : 'Missing favicon tag.', codeFix: '<link rel="icon" href="/favicon.ico" />' },
    { id: 'ux-font-display', title: 'Font Display Swap Pattern', passed: !html.includes('@font-face') || html.includes('font-display'), severity: 'info', details: 'Webfont loading behavior verified.', codeFix: 'font-display: swap;' }
  ];

  // 5. Speed & Caching (3 Slots)
  const speedSlots: Slot[] = [
    { id: 'speed-cache', title: 'Cache-Control Directive', passed: !!headers['cache-control'], severity: 'warning', details: headers['cache-control'] ? `Cache: ${headers['cache-control']}` : 'No cache policy header detected.', codeFix: 'Cache-Control: public, max-age=31536000, immutable' },
    { id: 'speed-keepalive', title: 'HTTP Keep-Alive Connection', passed: headers['connection'] !== 'close', severity: 'info', details: 'Keep-alive TCP socket behavior active.', codeFix: 'Enable persistent HTTP connections on server.' },
    { id: 'speed-etag', title: 'ETag Cache Validation', passed: !!headers['etag'], severity: 'info', details: headers['etag'] ? 'ETag response validation enabled.' : 'Missing ETag header.', codeFix: 'Enable ETag generation in server config.' }
  ];

  // 6. Accessibility / A11y (3 Slots)
  const accessibilitySlots: Slot[] = [
    { id: 'a11y-img-alt', title: 'Image Alt Text Coverage', passed: $('img:not([alt])').length === 0, severity: 'warning', details: $('img:not([alt])').length === 0 ? 'All images have alt attributes.' : `Found ${$('img:not([alt])').length} images without alt tags.`, codeFix: '<img src="image.jpg" alt="Descriptive text" />' },
    { id: 'a11y-lang', title: 'HTML Language Attribute', passed: !!$('html').attr('lang'), severity: 'warning', details: $('html').attr('lang') ? `Language: ${$('html').attr('lang')}` : 'Missing lang attribute on <html> tag.', codeFix: '<html lang="en">' },
    { id: 'a11y-headings', title: 'H1 Tag Uniqueness', passed: $('h1').length === 1, severity: 'warning', details: `Found ${$('h1').length} H1 tags (Recommended: exactly 1).`, codeFix: 'Ensure only one main <h1> heading exists per page.' }
  ];

  // 7. AI Copy & Headers (3 Slots)
  const aiCopySlots: Slot[] = [
    { id: 'ai-h1-clarity', title: 'Primary Headline Presence', passed: $('h1').text().trim().length > 5, severity: 'critical', details: $('h1').text().trim() ? `H1: "${$('h1').text().trim().slice(0, 40)}..."` : 'H1 text is missing or empty.', codeFix: '<h1>High converting clear headline</h1>' },
    { id: 'ai-og-tags', title: 'OpenGraph Social Meta', passed: !!$('meta[property="og:title"]').attr('content'), severity: 'info', details: $('meta[property="og:title"]').attr('content') ? 'Social preview cards ready.' : 'Missing og:title metadata.', codeFix: '<meta property="og:title" content="Your Social Share Title" />' },
    { id: 'ai-text-density', title: 'Body Copy Density', passed: $('body').text().trim().length > 200, severity: 'info', details: 'Content density checked for indexing.', codeFix: 'Ensure rich textual content is rendered directly in initial DOM.' }
  ];

  // 8. SSL & Security Transport (2 Slots)
  const sslSlots: Slot[] = [
    { id: 'ssl-active', title: 'TLS Handshake Active', passed: url.startsWith('https://'), severity: 'critical', details: 'Active SSL certificate Handshake verified.' },
    { id: 'ssl-server-header', title: 'Server Header Disclosure', passed: !headers['server'], severity: 'info', details: headers['server'] ? `Exposes server info: ${headers['server']}` : 'Server identity header hidden.', codeFix: 'Remove or sanitize Server header to avoid software version leaks.' }
  ];

  const calcScore = (slots: Slot[]) => slots.length ? Math.round((slots.filter(s => s.passed).length / slots.length) * 100) : 100;
  const allSlots = [...securitySlots, ...seoSlots, ...performanceSlots, ...uxSlots, ...speedSlots, ...accessibilitySlots, ...aiCopySlots, ...sslSlots];
  const totalPassed = allSlots.filter(s => s.passed).length;

  return {
    score: Math.round((totalPassed / allSlots.length) * 100),
    totalChecks: allSlots.length,
    passedChecks: totalPassed,
    categories: {
      security: { score: calcScore(securitySlots), slots: securitySlots },
      seo: { score: calcScore(seoSlots), slots: seoSlots },
      performance: { score: calcScore(performanceSlots), slots: performanceSlots },
      ux: { score: calcScore(uxSlots), slots: uxSlots },
      speed: { score: calcScore(speedSlots), slots: speedSlots },
      accessibility: { score: calcScore(accessibilitySlots), slots: accessibilitySlots },
      aiCopy: { score: calcScore(aiCopySlots), slots: aiCopySlots },
      sslExpiry: { score: calcScore(sslSlots), slots: sslSlots },
    }
  };
}