/**
 * =========================================================================
 * LIBRIKA PHASE 4 AUTOMATED SEO & TECHNICAL HYGIENE TEST SUITE
 * Tests:
 * 1. robots.txt and sitemap.xml search engine directives
 * 2. Canonical URLs, Open Graph (og:*), and Twitter Card meta tags
 * 3. Schema.org JSON-LD structured data (EducationalOrganization, SoftwareApplication, Breadcrumbs)
 * 4. Institutional Trust & Security verification badges across global footers
 * 5. Security & Technical hygiene response headers (nosniff, SAMEORIGIN, referrer-policy)
 * =========================================================================
 */

const http = require('http');
const https = require('https');
const assert = require('assert');

const BASE_URL = process.env.TEST_URL || 'http://localhost:5001';
console.log(`[TEST] Targeting server: ${BASE_URL}\n`);

function httpRequest(urlStr, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const client = parsed.protocol === 'https:' ? https : http;
    const reqOptions = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: options.method || 'GET',
      headers: {
        'User-Agent': 'Librika-Phase4-SEOBot/1.0',
        ...(options.headers || {})
      }
    };

    const req = client.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });

    req.on('error', reject);
    req.end();
  });
}

function extractJsonLd(html) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  if (!match) return null;
  try {
    return JSON.parse(match[1].trim());
  } catch (e) {
    throw new Error('Failed to parse JSON-LD: ' + e.message);
  }
}

async function runPhase4Tests() {
  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    return fn()
      .then(() => {
        console.log(`  ✅ PASS: ${name}`);
        passed++;
      })
      .catch(err => {
        console.error(`  ❌ FAIL: ${name}\n     Error: ${err.message}`);
      });
  }

  console.log('--- TEST GROUP 1: ROBOTS.TXT & SITEMAP.XML DIRECTIVES ---');

  await test('GET /robots.txt returns valid search engine crawl directives', async () => {
    const res = await httpRequest(`${BASE_URL}/robots.txt`);
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.headers['content-type']?.includes('text/plain'), 'Expected text/plain');
    assert.ok(res.body.includes('Sitemap: https://librika.in/sitemap.xml'), 'Missing Sitemap directive');
    assert.ok(res.body.includes('Allow: /terms'), 'Missing Allow: /terms');
    assert.ok(res.body.includes('Allow: /privacy'), 'Missing Allow: /privacy');
    assert.ok(res.body.includes('Disallow: /admin/'), 'Missing Disallow: /admin/');
    assert.ok(res.body.includes('Disallow: /student/'), 'Missing Disallow: /student/');
    assert.ok(res.body.includes('Disallow: /api/'), 'Missing Disallow: /api/');
  });

  await test('GET /sitemap.xml returns compliant XML sitemap with canonical URLs & images', async () => {
    const res = await httpRequest(`${BASE_URL}/sitemap.xml`);
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.body.includes('<?xml'), 'Missing XML declaration');
    assert.ok(res.body.includes('<urlset'), 'Missing urlset tag');
    assert.ok(res.body.includes('<loc>https://librika.in/</loc>'), 'Missing root loc');
    assert.ok(res.body.includes('<loc>https://librika.in/terms</loc>'), 'Missing /terms loc');
    assert.ok(res.body.includes('<loc>https://librika.in/privacy</loc>'), 'Missing /privacy loc');
    assert.ok(res.body.includes('<loc>https://librika.in/pricing</loc>'), 'Missing /pricing loc');
    assert.ok(res.body.includes('<loc>https://librika.in/security</loc>'), 'Missing /security loc');
    assert.ok(res.body.includes('<image:image>'), 'Missing image:image tags');
  });

  console.log('\n--- TEST GROUP 2: CANONICAL, OPEN GRAPH & TWITTER CARDS ---');

  const pages = [
    { path: '/', name: 'Homepage' },
    { path: '/terms', name: 'Terms of Service' },
    { path: '/privacy', name: 'Privacy Policy' },
    { path: '/security', name: 'Security Architecture' },
    { path: '/about', name: 'About Librika' },
    { path: '/contact', name: 'Contact & Support' },
    { path: '/pricing', name: 'Plans & Pricing' },
    { path: '/status', name: 'System Status' },
    { path: '/accessibility', name: 'Accessibility' }
  ];

  for (const p of pages) {
    await test(`Page (${p.path}) renders canonical link, OpenGraph & Twitter tags`, async () => {
      const res = await httpRequest(`${BASE_URL}${p.path}`);
      assert.strictEqual(res.statusCode, 200);
      assert.ok(res.body.includes('<link rel="canonical"'), `Missing rel="canonical" on ${p.path}`);
      assert.ok(res.body.includes('<meta property="og:site_name" content="Librika">'), `Missing og:site_name on ${p.path}`);
      assert.ok(res.body.includes('<meta property="og:title"'), `Missing og:title on ${p.path}`);
      assert.ok(res.body.includes('<meta property="og:description"'), `Missing og:description on ${p.path}`);
      assert.ok(res.body.includes('<meta property="og:image"'), `Missing og:image on ${p.path}`);
      assert.ok(res.body.includes('<meta name="twitter:card" content="summary_large_image">'), `Missing twitter:card on ${p.path}`);
    });
  }

  console.log('\n--- TEST GROUP 3: SCHEMA.ORG JSON-LD STRUCTURED DATA ---');

  await test('Homepage (/) contains valid EducationalOrganization & SoftwareApplication schema', async () => {
    const res = await httpRequest(`${BASE_URL}/`);
    assert.strictEqual(res.statusCode, 200);
    const jsonLd = extractJsonLd(res.body);
    assert.ok(jsonLd, 'No JSON-LD found on homepage');
    assert.strictEqual(jsonLd['@context'], 'https://schema.org');
    
    const org = jsonLd['@graph']?.find(i => i['@type'] === 'EducationalOrganization');
    assert.ok(org, 'Missing EducationalOrganization in schema');
    assert.strictEqual(org.name, 'Librika');
    assert.strictEqual(org.legalName, 'Librika Educational Technologies Private Limited');
    assert.ok(Array.isArray(org.contactPoint), 'Expected contactPoint array in schema');

    const app = jsonLd['@graph']?.find(i => i['@type'] === 'SoftwareApplication');
    assert.ok(app, 'Missing SoftwareApplication in schema');
    assert.strictEqual(app.name, 'Librika Library Cloud & Learning Suite');
  });

  await test('Terms of Service (/terms) contains BreadcrumbList schema', async () => {
    const res = await httpRequest(`${BASE_URL}/terms`);
    assert.strictEqual(res.statusCode, 200);
    const jsonLd = extractJsonLd(res.body);
    assert.ok(jsonLd, 'No JSON-LD found on /terms');
    const breadcrumb = jsonLd['@graph']?.find(i => i['@type'] === 'BreadcrumbList');
    assert.ok(breadcrumb, 'Missing BreadcrumbList in schema on /terms');
    assert.strictEqual(breadcrumb.itemListElement[0].name, 'Home');
    assert.strictEqual(breadcrumb.itemListElement[1].name, 'Terms of Service');
  });

  console.log('\n--- TEST GROUP 4: INSTITUTIONAL TRUST BADGES & SECURITY HEADERS ---');

  await test('Public Footer renders Institutional Trust & Security verification bar', async () => {
    const res = await httpRequest(`${BASE_URL}/privacy`);
    assert.strictEqual(res.statusCode, 200);
    assert.ok(res.body.includes('cr-footer-trust-bar'), 'Missing cr-footer-trust-bar');
    assert.ok(res.body.includes('256-Bit TLS'), 'Missing 256-Bit TLS badge');
    assert.ok(res.body.includes('DPDP Act 2023 &amp; GDPR'), 'Missing DPDP & GDPR badge');
    assert.ok(res.body.includes('FERPA &amp; COPPA'), 'Missing FERPA & COPPA badge');
    assert.ok(res.body.includes('99.98%'), 'Missing 99.98% SLA badge');
    assert.ok(res.body.includes('Multi-Tenant'), 'Missing Multi-Tenant badge');
  });

  await test('Public routes enforce technical hygiene & security headers', async () => {
    const res = await httpRequest(`${BASE_URL}/terms`);
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.headers['x-content-type-options'], 'nosniff');
    assert.strictEqual(res.headers['x-frame-options'], 'SAMEORIGIN');
    assert.strictEqual(res.headers['referrer-policy'], 'strict-origin-when-cross-origin');
  });

  console.log(`\n=======================================================`);
  console.log(`PHASE 4 TEST SUMMARY: ${passed}/${total} TESTS PASSED`);
  console.log(`=======================================================`);

  if (passed !== total) {
    process.exit(1);
  }
}

runPhase4Tests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
