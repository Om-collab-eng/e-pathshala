const http = require('http');
const { app } = require('../server_new');

async function testPublicTrustRoutes() {
  console.log('🧪 Testing Public Trust & Standards Pages...');
  
  const testServer = http.createServer(app);
  await new Promise((resolve) => testServer.listen(0, resolve));
  const port = testServer.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  
  const endpoints = [
    { path: '/terms', title: 'Terms of Service' },
    { path: '/privacy', title: 'Privacy Policy' },
    { path: '/security', title: 'Security Architecture' },
    { path: '/about', title: 'About Librika' },
    { path: '/contact', title: 'Contact' },
    { path: '/pricing', title: 'Pricing' },
    { path: '/status', title: 'System Status' },
    { path: '/accessibility', title: 'Accessibility Statement' },
    { path: '/robots.txt', contentType: 'text/plain' },
    { path: '/sitemap.xml', contentType: 'application/xml' }
  ];

  let passed = 0;
  let failed = 0;

  for (const ep of endpoints) {
    try {
      const res = await fetch(`${baseUrl}${ep.path}`);
      const text = await res.text();
      
      if (res.status !== 200) {
        console.error(`❌ [FAIL] ${ep.path} returned HTTP ${res.status}`);
        failed++;
        continue;
      }
      
      if (ep.title && !text.includes(ep.title)) {
        console.error(`❌ [FAIL] ${ep.path} missing title substring: "${ep.title}"`);
        failed++;
        continue;
      }

      if (ep.contentType && !res.headers.get('content-type')?.includes(ep.contentType)) {
        console.error(`❌ [FAIL] ${ep.path} expected content-type "${ep.contentType}", got "${res.headers.get('content-type')}"`);
        failed++;
        continue;
      }

      console.log(`  ✓ [200 OK] ${ep.path} (${text.length} bytes)`);
      passed++;
    } catch (err) {
      console.error(`❌ [ERROR] ${ep.path} fetch failed:`, err.message);
      failed++;
    }
  }

  // Test POST /contact submission
  try {
    const postRes = await fetch(`${baseUrl}/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        name: 'Principal Sharma',
        email: 'sharma@heritage-academy.edu',
        institution: 'Heritage Global Academy',
        phone: '+91 9988776655',
        role: 'Principal',
        topic: 'Onboarding',
        message: 'Requesting onboarding demonstration for 1,200 students and library catalog.'
      }),
      redirect: 'manual'
    });

    if (postRes.status === 302 && postRes.headers.get('location')?.includes('/contact?submitted=1')) {
      console.log('  ✓ [302 FOUND] POST /contact submitted successfully and redirected with ?submitted=1');
      passed++;
    } else {
      console.error(`❌ [FAIL] POST /contact returned status ${postRes.status}, location: ${postRes.headers.get('location')}`);
      failed++;
    }
  } catch (postErr) {
    console.error('❌ [ERROR] POST /contact failed:', postErr.message);
    failed++;
  }

  // Test Help Center routing
  try {
    const helpRes = await fetch(`${baseUrl}/help`, { redirect: 'manual' });
    if (helpRes.status === 302 && helpRes.headers.get('location') === '/contact') {
      console.log('  ✓ [302 FOUND] /help intelligently redirects unauthenticated guest to /contact');
      passed++;
    } else {
      console.error(`❌ [FAIL] /help returned status ${helpRes.status}, location: ${helpRes.headers.get('location')}`);
      failed++;
    }
  } catch (helpErr) {
    console.error('❌ [ERROR] /help failed:', helpErr.message);
    failed++;
  }

  testServer.close();

  console.log(`\n=============================================`);
  console.log(`TEST RESULTS: ${passed} Passed, ${failed} Failed`);
  console.log(`=============================================`);

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

testPublicTrustRoutes().catch(err => {
  console.error('Master test runner exception:', err);
  process.exit(1);
});
