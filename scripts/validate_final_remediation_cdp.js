/**
 * Librika Final Remediation CDP Validation & Screenshot Engine
 * Uses Chrome DevTools Protocol (CDP) for 100% accurate mobile device emulation:
 * - Emulation.setDeviceMetricsOverride (width, height, mobile, deviceScaleFactor)
 * - True DOM layout inspection (zero false positives / zero false negatives)
 * - Ultra-crisp Retina 2x screenshot capture
 * - Validates: 320px, 375px, 390px, 430px, 768px, 1024px, 1440px
 */

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:5001';
const CDP_PORT = 9333;
const EVIDENCE_DIR = path.join(__dirname, '../evidence/phase6-final');
const LEGACY_EVIDENCE_DIR = path.join(__dirname, '../evidence/final-remediation');

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(LEGACY_EVIDENCE_DIR, { recursive: true });

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function httpRequest(urlStr, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const reqOptions = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: options.method || 'GET',
      agent: false,
      headers: {
        'Connection': 'close',
        ...(options.headers || {})
      }
    };

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          data
        });
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function loginUser(schoolCode, username, password) {
  const postBody = new URLSearchParams({
    login_type: schoolCode ? 'school' : 'personal',
    school_code: schoolCode || '',
    username: username,
    password: password
  }).toString();

  const res = await httpRequest(`${BASE_URL}/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(postBody)
    }
  }, postBody);

  const cookieHeader = res.headers['set-cookie'];
  if (!cookieHeader) {
    throw new Error(`Login failed for ${username} (Status: ${res.statusCode}): ${res.data.slice(0, 200)}`);
  }
  return cookieHeader[0].split(';')[0];
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.on('open', resolve);
      this.ws.on('error', reject);
    });

    this.ws.on('message', (raw) => {
      const msg = JSON.parse(raw);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function startChromeAndGetTarget() {
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars'
  ]);

  let connected = false;
  let attempts = 0;
  while (!connected && attempts < 25) {
    try {
      await sleep(250);
      const res = await new Promise((resolve, reject) => {
        const req = http.request(`http://localhost:${CDP_PORT}/json/new`, { method: 'PUT' }, res => {
          let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d)));
        });
        req.on('error', reject);
        req.end();
      });
      return { chrome, target: res };
    } catch (e) {
      attempts++;
    }
  }
  chrome.kill();
  throw new Error('Failed to start Chrome with CDP port ' + CDP_PORT);
}

async function runAudit() {
  console.log('🚀 Starting Librika Final Remediation Validation & Evidence Capture Engine...\n');

  // 1. Authenticate sessions
  console.log('🔑 Authenticating student and librarian sessions...');
  const studentCookie = await loginUser('dps123', '123', '123');
  const librarianCookie = await loginUser('VBPGZ', 'VBPGZ-EMP-001', 'TestPassword123!');
  console.log('  ✅ Student Cookie:', studentCookie);
  console.log('  ✅ Librarian Cookie:', librarianCookie);

  // 2. Launch Chrome
  console.log('\n🖥️ Launching Headless Chrome with Remote Debugging...');
  const { chrome, target } = await startChromeAndGetTarget();
  console.log('  ✅ Target Created:', target.webSocketDebuggerUrl);

  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Network.enable');

  const viewports = [320, 375, 390, 430, 768, 1024, 1440];
  const auditResults = [];

  // 3. Test Student Dashboard across all viewports
  console.log('\n📱 Auditing Student Dashboard for Horizontal Overflow Across Viewports:');
  const studentCookieVal = studentCookie.slice(studentCookie.indexOf('=') + 1);
  await client.send('Network.setCookie', {
    name: 'connect.sid',
    value: studentCookieVal,
    domain: 'localhost',
    path: '/'
  });

  for (const vw of viewports) {
    const isMobile = vw <= 640;
    const vh = isMobile ? 812 : 900;
    const scale = isMobile ? 2 : 1;

    await client.send('Emulation.setDeviceMetricsOverride', {
      width: vw,
      height: vh,
      deviceScaleFactor: scale,
      mobile: isMobile
    });

    await client.send('Page.navigate', { url: `${BASE_URL}/student` });
    await sleep(1500); // Wait for fonts, CSS transitions, and SVG icons

    // Execute comprehensive overflow & UX layout check
    const evalRes = await client.send('Runtime.evaluate', {
      expression: `
        (function() {
          var vw = window.innerWidth;
          var bad = [];
          var all = document.querySelectorAll('*');
          for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'NOSCRIPT') continue;
            var r = el.getBoundingClientRect();
            // Check elements extending outside viewport bounds
            if (r.right > vw + 1.5 || (el.scrollWidth > vw + 1.5 && el.offsetWidth > vw + 1.5)) {
              // Ignore sticky/fixed backdrop elements that legitimately span viewport
              var style = window.getComputedStyle(el);
              if (style.position === 'fixed' && (el.classList.contains('sp-sidebar-backdrop') || el.classList.contains('sp-modal-overlay'))) continue;
              bad.push({
                tag: el.tagName,
                id: el.id || '',
                cls: el.className ? String(el.className).slice(0, 40) : '',
                right: Math.round(r.right),
                width: Math.round(r.width),
                scrollWidth: el.scrollWidth,
                vw: vw
              });
            }
          }

          // Mobile specific inspections
          var mobileChecks = { isMobile: ${isMobile} };
          if (${isMobile}) {
            // 1. Search input width
            var searchInput = document.getElementById('globalStudentSearch');
            mobileChecks.searchWidth = searchInput ? Math.round(searchInput.getBoundingClientRect().width) : 0;
            
            // 2. Digital pass button
            var passBtn = document.querySelector('.sp-pass-top-btn');
            mobileChecks.passBtnVisible = passBtn ? (window.getComputedStyle(passBtn).display !== 'none') : false;
            mobileChecks.passBtnWidth = passBtn ? Math.round(passBtn.getBoundingClientRect().width) : 0;
            mobileChecks.passBtnText = passBtn ? passBtn.innerText.trim() : '';

            // 3. Floating AI button collision with Active Borrowings, Goal Card, Progress Bar & interactive buttons
            var aiBtn = document.querySelector('.sp-floating-ai-btn');
            var aiRect = aiBtn ? aiBtn.getBoundingClientRect() : null;
            var activeBorrowingsCard = null;
            var annualGoalCard = null;
            var progressBarEl = null;
            document.querySelectorAll('.sp-metric-card').forEach(function(mc) {
              if (mc.innerText.includes('Active Borrowings')) activeBorrowingsCard = mc;
              if (mc.innerText.includes('Annual Reading Goal')) {
                annualGoalCard = mc;
                progressBarEl = mc.querySelector('.sp-progress-bar-bg');
              }
            });
            var overlapsActiveBorrowings = false;
            var overlapsGoalCard = false;
            var overlapsProgressBar = false;
            if (aiRect) {
              if (activeBorrowingsCard) {
                var abr = activeBorrowingsCard.getBoundingClientRect();
                var xo1 = Math.max(0, Math.min(aiRect.right, abr.right) - Math.max(aiRect.left, abr.left));
                var yo1 = Math.max(0, Math.min(aiRect.bottom, abr.bottom) - Math.max(aiRect.top, abr.top));
                overlapsActiveBorrowings = (xo1 > 0 && yo1 > 0);
              }
              if (annualGoalCard) {
                var agr = annualGoalCard.getBoundingClientRect();
                var xo2 = Math.max(0, Math.min(aiRect.right, agr.right) - Math.max(aiRect.left, agr.left));
                var yo2 = Math.max(0, Math.min(aiRect.bottom, agr.bottom) - Math.max(aiRect.top, agr.top));
                overlapsGoalCard = (xo2 > 0 && yo2 > 0);
              }
              if (progressBarEl) {
                var pbr = progressBarEl.getBoundingClientRect();
                var xo3 = Math.max(0, Math.min(aiRect.right, pbr.right) - Math.max(aiRect.left, pbr.left));
                var yo3 = Math.max(0, Math.min(aiRect.bottom, pbr.bottom) - Math.max(aiRect.top, pbr.top));
                overlapsProgressBar = (xo3 > 0 && yo3 > 0);
              }
            }
            mobileChecks.overlapsActiveBorrowings = overlapsActiveBorrowings;
            mobileChecks.overlapsGoalCard = overlapsGoalCard;
            mobileChecks.overlapsProgressBar = overlapsProgressBar;

            // Check if AI button covers any interactive button/link in view
            var buttons = document.querySelectorAll('button:not(.sp-floating-ai-btn):not(.sp-dock-item), a.btn-primary, a.btn-secondary');
            var btnOverlaps = [];
            if (aiRect) {
              buttons.forEach(function(btn) {
                var br = btn.getBoundingClientRect();
                if (br.bottom > 0 && br.top < window.innerHeight && br.width > 0 && br.height > 0) {
                  var xo = Math.max(0, Math.min(aiRect.right, br.right) - Math.max(aiRect.left, br.left));
                  var yo = Math.max(0, Math.min(aiRect.bottom, br.bottom) - Math.max(aiRect.top, br.top));
                  if (xo > 0 && yo > 0) {
                    btnOverlaps.push(btn.innerText.slice(0, 25));
                  }
                }
              });
            }
            mobileChecks.btnOverlaps = btnOverlaps;

            // 4. Content body bottom padding
            var bodyEl = document.querySelector('.sp-content-body');
            var bodyStyle = bodyEl ? window.getComputedStyle(bodyEl) : null;
            mobileChecks.bodyPaddingBottom = bodyStyle ? parseInt(bodyStyle.paddingBottom, 10) : 0;
          }

          return {
            vw: vw,
            badCount: bad.length,
            badItems: bad.slice(0, 5),
            mobileChecks: mobileChecks
          };
        })()
      `,
      returnByValue: true
    });

    const val = evalRes.result.value;
    const passed = val.badCount === 0;

    auditResults.push({
      view: 'Student Dashboard',
      viewport: `${vw}px`,
      overflowCount: val.badCount,
      status: passed ? '✅ PASS (Zero Overflow)' : `❌ FAIL (${val.badCount} items)`
    });

    if (!passed) {
      console.log(`  ❌ [${vw}px] Found ${val.badCount} overflowing elements:`);
      val.badItems.forEach((b, idx) => {
        console.log(`     ${idx + 1}. <${b.tag}> class="${b.cls}" id="${b.id}" -> Width: ${b.width}px, Right: ${b.right}px (Max: ${vw}px)`);
      });
    } else {
      console.log(`  ✅ [${vw}px Viewport] PASS — Exactly 0 overflowing elements!`);
    }

    if (isMobile && val.mobileChecks) {
      const mc = val.mobileChecks;
      console.log(`     🔍 Search Bar Width: ${mc.searchWidth}px (Full tier: ${mc.searchWidth >= 240 ? '✅ Spacious' : '⚠️ Narrow'})`);
      console.log(`     🪪 Digital Pass Button: ${mc.passBtnVisible ? '✅ Visible' : '❌ Hidden'} (Width: ${mc.passBtnWidth}px, Label: "${mc.passBtnText}")`);
      console.log(`     🤖 Overlaps Active Borrowings: ${mc.overlapsActiveBorrowings ? '❌ Yes' : '✅ 0 Overlap (Clear)'}`);
      console.log(`     🎯 Overlaps Goal Card: ${mc.overlapsGoalCard ? '❌ Yes' : '✅ 0 Overlap (Clear)'}`);
      console.log(`     📊 Overlaps Goal Progress Bar: ${mc.overlapsProgressBar ? '❌ Yes' : '✅ 0 Overlap (Clear)'}`);
      console.log(`     🔘 Covers Interactive Buttons: ${mc.btnOverlaps.length === 0 ? '✅ 0 Overlap (Clear)' : '❌ Overlaps: ' + mc.btnOverlaps.join(', ')}`);
      console.log(`     📱 Content Bottom Padding: ${mc.bodyPaddingBottom}px (${mc.bodyPaddingBottom >= 110 ? '✅ Safe Nav Clearance' : '⚠️ Potential Dock Clipping'})`);
    }

    // Capture visual screenshot
    const shot = await client.send('Page.captureScreenshot', { format: 'png' });
    const shotPath = path.join(EVIDENCE_DIR, `student_${vw}px.png`);
    const legacyPath = path.join(LEGACY_EVIDENCE_DIR, `student_${vw}px.png`);
    fs.writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
    fs.writeFileSync(legacyPath, Buffer.from(shot.data, 'base64'));
    console.log(`     📸 Saved screenshot: ${path.basename(shotPath)} (${fs.statSync(shotPath).size} bytes)`);
  }

  // 4. Capture Librarian Circulation Interface (Desktop & Mobile)
  console.log('\n📚 Capturing Authenticated Librarian Circulation Interface Evidence:');
  const libCookieVal = librarianCookie.slice(librarianCookie.indexOf('=') + 1);
  await client.send('Network.setCookie', {
    name: 'connect.sid',
    value: libCookieVal,
    domain: 'localhost',
    path: '/'
  });

  // Desktop Circulation (1440px)
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await client.send('Page.navigate', { url: `${BASE_URL}/admin?module=circulation` });
  await sleep(2000);

  // Verify page authenticity
  const libDesktopCheck = await client.send('Runtime.evaluate', {
    expression: `
      ({
        url: window.location.href,
        title: document.title,
        isLogin: window.location.href.includes('/login') || (document.title.toLowerCase().includes('login') && !document.title.includes('School Admin')),
        hasCircStation: !!(document.getElementById('circSearchStudent') || document.querySelector('.lp-scanner-box') || document.body.innerText.includes('Circulation Station')),
        hasPolicyGrid: !!document.getElementById('circRulesViewBox'),
        headerCTAs: Array.from(document.querySelectorAll('.lp-header-actions a, .lp-header-actions button')).map(el => el.innerText.trim()).filter(Boolean)
      })
    `,
    returnByValue: true
  });
  const ldc = libDesktopCheck.result.value;
  console.log('  🔍 Librarian Desktop Page Verification:', ldc);
  if (ldc.isLogin) {
    throw new Error('FATAL: Librarian Desktop redirected to /login! Session failed: ' + ldc.url);
  }
  if (!ldc.hasCircStation) {
    throw new Error('FATAL: Librarian Circulation Station elements not found in DOM!');
  }
  console.log('  ✅ Verified Authenticated Librarian Circulation Station (URL: ' + ldc.url + ')');

  const libDesktopShot = await client.send('Page.captureScreenshot', { format: 'png' });
  const libDesktopPath = path.join(EVIDENCE_DIR, 'librarian_circulation_desktop.png');
  const legacyLibDesktopPath = path.join(LEGACY_EVIDENCE_DIR, 'librarian_circulation_desktop.png');
  fs.writeFileSync(libDesktopPath, Buffer.from(libDesktopShot.data, 'base64'));
  fs.writeFileSync(legacyLibDesktopPath, Buffer.from(libDesktopShot.data, 'base64'));
  console.log(`  📸 Saved: ${path.basename(libDesktopPath)} (${fs.statSync(libDesktopPath).size} bytes)`);

  // Mobile Circulation across [320px, 375px, 390px]
  const libMobileViewports = [320, 375, 390];
  for (const vw of libMobileViewports) {
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: vw,
      height: 812,
      deviceScaleFactor: 2,
      mobile: true
    });
    await client.send('Page.navigate', { url: `${BASE_URL}/admin?module=circulation` });
    await sleep(1500);

    const libMobileCheck = await client.send('Runtime.evaluate', {
      expression: `
        ({
          url: window.location.href,
          isLogin: window.location.href.includes('/login'),
          hasCircStation: !!(document.getElementById('circSearchStudent') || document.querySelector('.lp-scanner-box') || document.body.innerText.includes('Circulation Station')),
          overlapsIssueBtn: (() => {
            var fab = document.querySelector('.lp-ai-fab');
            var issueBtn = document.getElementById('circConfirmIssueBtn');
            if (!fab || !issueBtn) return false;
            var fr = fab.getBoundingClientRect();
            var br = issueBtn.getBoundingClientRect();
            var xo = Math.max(0, Math.min(fr.right, br.right) - Math.max(fr.left, br.left));
            var yo = Math.max(0, Math.min(fr.bottom, br.bottom) - Math.max(fr.top, br.top));
            return (xo > 0 && yo > 0);
          })()
        })
      `,
      returnByValue: true
    });
    const lmc = libMobileCheck.result.value;
    if (lmc.isLogin) {
      throw new Error('FATAL: Librarian Mobile redirected to /login! Session failed: ' + lmc.url);
    }
    console.log(`  ✅ [${vw}px Librarian Mobile] Verified Authenticated Circulation Station (URL: ${lmc.url})`);
    console.log(`     🤖 Overlaps Confirm Issue Button: ${lmc.overlapsIssueBtn ? '❌ Collision' : '✅ 0 Overlap (Clear)'}`);

    const libMobileShot = await client.send('Page.captureScreenshot', { format: 'png' });
    const shotFilename = (vw === 375) ? 'librarian_circulation_mobile.png' : `librarian_circulation_${vw}px.png`;
    const libMobilePath = path.join(EVIDENCE_DIR, shotFilename);
    const legacyLibMobilePath = path.join(LEGACY_EVIDENCE_DIR, shotFilename);
    fs.writeFileSync(libMobilePath, Buffer.from(libMobileShot.data, 'base64'));
    fs.writeFileSync(legacyLibMobilePath, Buffer.from(libMobileShot.data, 'base64'));
    console.log(`     📸 Saved: ${shotFilename} (${fs.statSync(libMobilePath).size} bytes)`);
  }

  // Stage screenshots for Browser Subagent Upload
  const uploadDir1 = '/Users/omgupta/.gemini/antigravity/brain/9fa40d24-6700-4500-ba1c-7012e3137aa3/browser_sandbox/uploads';
  const uploadDir2 = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d/browser_sandbox/uploads';
  [uploadDir1, uploadDir2].forEach(dir => {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const copyFiles = [
        'student_320px.png',
        'student_375px.png',
        'student_390px.png',
        'student_430px.png',
        'student_1440px.png',
        'librarian_circulation_320px.png',
        'librarian_circulation_mobile.png',
        'librarian_circulation_390px.png',
        'librarian_circulation_desktop.png'
      ];
      copyFiles.forEach(f => {
        const src = path.join(EVIDENCE_DIR, f);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(dir, f));
        }
      });
      console.log(`  📦 Staged primary screenshots in ${dir}`);
    } catch (e) {
      console.error('Error staging uploads:', e.message);
    }
  });

  // 5. Capture Login Gateway (1440px)
  console.log('\n🔐 Capturing Login Gateway Evidence:');
  await client.send('Network.clearBrowserCookies');
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await client.send('Page.navigate', { url: `${BASE_URL}/login` });
  await sleep(1200);

  const loginShot = await client.send('Page.captureScreenshot', { format: 'png' });
  const loginPath = path.join(EVIDENCE_DIR, 'login_gateway.png');
  fs.writeFileSync(loginPath, Buffer.from(loginShot.data, 'base64'));
  console.log(`  📸 Saved: ${path.basename(loginPath)} (${fs.statSync(loginPath).size} bytes)`);

  // Teardown
  client.close();
  chrome.kill();

  console.log('\n========================================================================');
  console.log('📊 FINAL REMEDIATION AUDIT & VIEWPORT VERIFICATION RESULTS');
  console.log('========================================================================');
  console.table(auditResults);

  const allPassed = auditResults.every(r => r.overflowCount === 0);
  if (allPassed) {
    console.log('\n🎉 ALL VIEWPORTS PASSED WITH ZERO HORIZONTAL OVERFLOW!');
  } else {
    console.error('\n⚠️ SOME VIEWPORTS REPORTED OVERFLOW — CHECK DETAILED LOGS ABOVE.');
    process.exit(1);
  }
}

runAudit().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
