/**
 * Full Mobile UI Screenshot & Responsiveness Audit Engine
 *
 * Viewport: iPhone 14 / Modern Smartphone (390 x 844, scale 2)
 * Targets: All Librika User Interfaces on https://librika.in
 *
 * Saves images to:
 * 1. evidence/mobile-showcase/
 * 2. <Artifact Directory Path>/browser_sandbox/uploads/ (for ChatGPT browser subagent upload)
 */

const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CDP_PORT = 9445;
const BASE_URL = 'https://librika.in';

const ARTIFACT_UPLOADS = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d/browser_sandbox/uploads';
const LOCAL_EVIDENCE = path.join(__dirname, '../evidence/mobile-showcase');

fs.mkdirSync(ARTIFACT_UPLOADS, { recursive: true });
fs.mkdirSync(LOCAL_EVIDENCE, { recursive: true });

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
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

    this.ws.on('message', raw => {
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
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
    }
  }
}

async function startChromeAndGetTarget() {
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--ignore-certificate-errors'
  ]);

  let attempts = 0;
  while (attempts < 25) {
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
  console.log('📱 Starting Full Mobile UI Audit & Screenshot Capture Engine...');
  console.log(`Target Host: ${BASE_URL}\n`);

  const { chrome, target } = await startChromeAndGetTarget();
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Network.enable');

  // Pre-set cookie consent so it does not block mobile viewports
  await client.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      try {
        localStorage.setItem('librika_cookie_consent', JSON.stringify({
          necessary: true,
          analytics: true,
          functional: true,
          action: 'accept_all',
          timestamp: new Date().toISOString()
        }));
      } catch(e) {}
    `
  });

  // Set iPhone 14 mobile metrics
  const MOBILE_WIDTH = 390;
  const MOBILE_HEIGHT = 844;
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: MOBILE_WIDTH,
    height: MOBILE_HEIGHT,
    deviceScaleFactor: 2,
    mobile: true
  });

  await client.send('Emulation.setUserAgentOverride', {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1 LibrikaApp/3.0'
  });

  // Warm up connection and verify server is healthy
  console.log('🔄 Verifying server health before capture...');
  for (let i = 0; i < 10; i++) {
    try {
      await client.send('Page.navigate', { url: `${BASE_URL}/login` });
      await sleep(1500);
      const testMeta = await client.send('Runtime.evaluate', { expression: `document.title` });
      const title = testMeta?.result?.value || '';
      if (!title.includes('503') && !title.includes('Service Unavailable') && title.length > 0) {
        console.log(`✓ Server ready: title="${title}"\n`);
        break;
      }
    } catch (e) {}
    console.log(`Waiting for server warm-up (${i+1}/10)...`);
    await sleep(2000);
  }

  const screens = [
    {
      id: '01_mobile_login',
      title: 'Mobile Login Gateway (School & Personal Modes)',
      url: `${BASE_URL}/login`,
      waitMs: 2000
    },
    {
      id: '02_mobile_register',
      title: 'Mobile Registration Screen',
      url: `${BASE_URL}/register`,
      waitMs: 2000
    },
    {
      id: '03_mobile_landing',
      title: 'Mobile Landing Page & Brand Showcase',
      url: `${BASE_URL}/`,
      waitMs: 2500
    },
    {
      id: '04_mobile_student_home',
      title: 'Mobile Student Portal (Dashboard & Reading Streak)',
      url: `${BASE_URL}/demo-login/student`,
      waitMs: 3000
    },
    {
      id: '05_mobile_student_learn',
      title: 'Mobile Student Learn & Study Hub',
      url: `${BASE_URL}/student?module=learn`,
      waitMs: 2500
    },
    {
      id: '06_mobile_student_elibrary',
      title: 'Mobile Student Digital E-Library',
      url: `${BASE_URL}/student?module=elibrary`,
      waitMs: 2500
    },
    {
      id: '07_mobile_student_quizzes',
      title: 'Mobile Student Book Verification Quizzes',
      url: `${BASE_URL}/student?module=quizzes`,
      waitMs: 2500
    },
    {
      id: '08_mobile_librarian_books',
      title: 'Mobile Librarian Console - Book Catalog & Search',
      preAuthUrl: `${BASE_URL}/demo-login/librarian`,
      url: `${BASE_URL}/admin?module=books`,
      waitMs: 3000
    },
    {
      id: '09_mobile_librarian_circulation',
      title: 'Mobile Librarian Circulation Desk & Scanner',
      url: `${BASE_URL}/admin?module=circulation`,
      waitMs: 2500
    },
    {
      id: '10_mobile_parent_portal',
      title: 'Mobile Parent Portal - Ward Activity & Reading Tracker',
      url: `${BASE_URL}/demo-login/parent`,
      waitMs: 3000
    },
    {
      id: '11_mobile_personal_dashboard',
      title: 'Mobile Personal Library Dashboard',
      url: `${BASE_URL}/demo-login/personal`,
      waitMs: 3000
    },
    {
      id: '12_mobile_personal_books',
      title: 'Mobile Personal Bookshelf (My Books)',
      url: `${BASE_URL}/personal/books`,
      waitMs: 2500
    },
    {
      id: '14_mobile_personal_reading',
      title: 'Mobile Personal Reading Tracker',
      url: `${BASE_URL}/personal/reading`,
      waitMs: 2500
    },
    {
      id: '15_mobile_personal_lending',
      title: 'Mobile Personal Lending System',
      url: `${BASE_URL}/personal/borrowing`,
      waitMs: 2500
    },
    {
      id: '16_mobile_320px_circulation',
      title: '320px Ultra-Compact Viewport Check - Circulation Desk',
      preAuthUrl: `${BASE_URL}/demo-login/librarian`,
      url: `${BASE_URL}/admin?module=circulation`,
      width: 320,
      waitMs: 2500
    },
    {
      id: '17_mobile_320px_student_learn',
      title: '320px Ultra-Compact Viewport Check - Student Learn Tabs',
      preAuthUrl: `${BASE_URL}/demo-login/student`,
      url: `${BASE_URL}/student?module=learn`,
      width: 320,
      waitMs: 2500
    },
    {
      id: '13_mobile_teacher_studio',
      title: 'Mobile Teacher Live Studio & Webinar Hub',
      url: `${BASE_URL}/demo-login/teacher`,
      waitMs: 3000
    }
  ];

  const results = [];

  for (const s of screens) {
    console.log(`\n📸 Capturing [${s.id}] - ${s.title}...`);

    const w = s.width || 390;
    const h = s.height || 844;
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor: 2,
      mobile: true
    });

    if (s.preAuthUrl) {
      console.log(`   Pre-authenticating via: ${s.preAuthUrl}`);
      await client.send('Page.navigate', { url: s.preAuthUrl });
      await sleep(2500);
    }

    console.log(`   Navigating to: ${s.url}`);
    await client.send('Page.navigate', { url: s.url });
    await sleep(s.waitMs);

    // Get current location & title
    const metaInfo = await client.send('Runtime.evaluate', {
      expression: `({ title: document.title, href: window.location.href })`,
      returnByValue: true
    });
    console.log(`   📍 Title: "${metaInfo?.result?.value?.title}" | URL: ${metaInfo?.result?.value?.href}`);

    // Evaluate horizontal overflow
    const overflowCheck = await client.send('Runtime.evaluate', {
      expression: `
        (() => {
          const vw = window.innerWidth;
          const bad = [];
          document.querySelectorAll('*').forEach(el => {
            if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
            // Skip elements inside scroll/hidden containers
            let parent = el.parentElement;
            let insideScroll = false;
            while (parent && parent !== document.body && parent !== document.documentElement) {
              const style = window.getComputedStyle(parent);
              if (style.overflowX === 'auto' || style.overflowX === 'scroll' || style.overflowX === 'hidden' || style.overflowX === 'clip') {
                insideScroll = true;
                break;
              }
              parent = parent.parentElement;
            }
            if (insideScroll) return;
            const r = el.getBoundingClientRect();
            if (r.right > vw + 2 && el.offsetWidth > 0 && el.offsetHeight > 0) {
              bad.push({
                tag: el.tagName,
                cls: (el.className && typeof el.className === 'string') ? el.className.slice(0, 40) : '',
                id: el.id || '',
                right: Math.round(r.right),
                vw: vw
              });
            }
          });
          return {
            hasOverflow: document.documentElement.scrollWidth > window.innerWidth,
            docScrollWidth: document.documentElement.scrollWidth,
            windowInnerWidth: window.innerWidth,
            badElements: bad.slice(0, 5)
          };
        })()
      `,
      returnByValue: true
    });

    const flowData = overflowCheck?.result?.value || {};
    const overflowDetected = flowData.hasOverflow || (flowData.badElements && flowData.badElements.length > 0);

    if (overflowDetected) {
      console.warn(`   ⚠️ Overflow detected! scrollWidth=${flowData.docScrollWidth}px (viewport=${flowData.windowInnerWidth}px)`);
      if (flowData.badElements && flowData.badElements.length) {
        console.warn(`   ⚠️ Offending elements:`, JSON.stringify(flowData.badElements));
      }
    } else {
      console.log(`   ✅ 100% Mobile Safe (0 horizontal overflow)`);
    }

    // Capture mobile screenshot
    const shot = await client.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');

    const fileName = `${s.id}.png`;
    const localPath = path.join(LOCAL_EVIDENCE, fileName);
    const uploadPath = path.join(ARTIFACT_UPLOADS, fileName);

    fs.writeFileSync(localPath, buffer);
    fs.writeFileSync(uploadPath, buffer);

    console.log(`   💾 Saved ${fileName} (${Math.round(buffer.length / 1024)} KB)`);
    results.push({
      id: s.id,
      title: s.title,
      fileName,
      overflow: overflowDetected,
      badElements: flowData.badElements || []
    });
  }

  client.close();
  chrome.kill();

  console.log('\n======================================================');
  console.log(`🎉 Mobile Audit Complete: ${results.length} Screens Captured.`);
  console.log(`📁 Upload Stage: ${ARTIFACT_UPLOADS}`);
  console.log('======================================================\n');
  return results;
}

runAudit().catch(err => {
  console.error('Fatal audit error:', err);
  process.exit(1);
});
