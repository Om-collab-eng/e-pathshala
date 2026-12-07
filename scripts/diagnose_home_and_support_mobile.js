const { spawn } = require('child_process');
const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://librika.in';
const CDP_PORT = 9225;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const EVIDENCE_DIR = path.join(__dirname, '..', 'evidence', 'mobile-audit-home-support');

if (!fs.existsSync(EVIDENCE_DIR)) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
}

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

    this.ws.on('message', data => {
      try {
        const msg = JSON.parse(data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else resolve(msg.result);
        }
      } catch (e) {
        console.error('WS parse error:', e);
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

async function startChrome() {
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--ignore-certificate-errors',
    '--window-size=390,844'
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
  throw new Error('Could not launch Chrome');
}

async function setViewport(cdp, width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: true,
    screenOrientation: { angle: 0, type: 'portraitPrimary' }
  });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
}

async function takeScreenshot(cdp, filepath, fullPage = false) {
  const params = { format: 'png' };
  if (fullPage) {
    const layout = await cdp.send('Page.getLayoutMetrics');
    const contentHeight = Math.ceil(layout.contentSize.height);
    const contentWidth = Math.ceil(layout.contentSize.width);
    params.clip = { x: 0, y: 0, width: contentWidth, height: contentHeight, scale: 1 };
    params.captureBeyondViewport = true;
  }
  const result = await cdp.send('Page.captureScreenshot', params);
  fs.writeFileSync(filepath, Buffer.from(result.data, 'base64'));
}

async function evalJs(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  if (res.exceptionDetails) {
    throw new Error('Eval error: ' + JSON.stringify(res.exceptionDetails));
  }
  return res.result ? res.result.value : undefined;
}

async function auditOverflow(cdp, label) {
  return await evalJs(cdp, `
    (function() {
      const docW = document.documentElement.scrollWidth;
      const bodyW = document.body ? document.body.scrollWidth : 0;
      const innerW = window.innerWidth;
      const overflowingElements = [];
      
      const all = document.querySelectorAll('*');
      for (const el of all) {
        if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'NOSCRIPT') continue;
        const rect = el.getBoundingClientRect();
        const computed = window.getComputedStyle(el);
        if (computed.display === 'none' || computed.visibility === 'hidden') continue;
        
        if (rect.right > innerW + 1.5 || (el.scrollWidth > innerW + 1.5 && el.offsetWidth > innerW)) {
          overflowingElements.push({
            tag: el.tagName.toLowerCase(),
            id: el.id || '',
            className: (el.className && typeof el.className === 'string') ? el.className.slice(0, 80) : '',
            rectRight: Math.round(rect.right),
            scrollWidth: el.scrollWidth,
            offsetWidth: el.offsetWidth,
            innerWidth: innerW,
            diff: Math.round(Math.max(rect.right - innerW, el.scrollWidth - innerW)),
            textSnippet: (el.innerText || '').slice(0, 50).replace(/\\n/g, ' ')
          });
        }
      }
      
      return {
        label: ${JSON.stringify(label)},
        innerW,
        docW,
        bodyW,
        maxW: Math.max(docW, bodyW),
        hasOverflow: Math.max(docW, bodyW) > innerW + 1,
        overflowPixels: Math.max(0, Math.max(docW, bodyW) - innerW),
        overflowingElementsCount: overflowingElements.length,
        topOverflowing: overflowingElements.slice(0, 10)
      };
    })()
  `);
}

async function run() {
  console.log('🚀 Starting Chrome for Home & Support Mobile UI Audit...');
  const { chrome, target } = await startChrome();

  try {
    const cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    const results = [];

    // ==========================================
    // 1. AUDIT HOME PAGE (/)
    // ==========================================
    console.log('\n--- AUDITING HOME PAGE (/) ---');
    for (const width of [390, 320]) {
      console.log(`Setting viewport: ${width}x844...`);
      await setViewport(cdp, width, 844);
      await cdp.send('Page.navigate', { url: `${BASE_URL}/` });
      await sleep(2500);

      const overflow = await auditOverflow(cdp, `Home Page (${width}px)`);
      console.log(`[Home ${width}px] innerW: ${overflow.innerW}, docW: ${overflow.docW}, bodyW: ${overflow.bodyW}, overflow: ${overflow.overflowPixels}px`);
      if (overflow.hasOverflow) {
        console.log('  ⚠️ OVERFLOW DETECTED:');
        console.log(JSON.stringify(overflow.topOverflowing, null, 2));
      } else {
        console.log('  ✅ No horizontal overflow!');
      }

      const shotPath = path.join(EVIDENCE_DIR, `home_${width}px.png`);
      await takeScreenshot(cdp, shotPath, false);
      const fullShotPath = path.join(EVIDENCE_DIR, `home_${width}px_full.png`);
      await takeScreenshot(cdp, fullShotPath, true);
      results.push(overflow);
    }

    // ==========================================
    // 2. AUDIT SUPER ADMIN SUPPORT TAB
    // ==========================================
    console.log('\n--- AUDITING SUPER ADMIN SUPPORT TAB ---');
    await setViewport(cdp, 390, 844);
    await cdp.send('Page.navigate', { url: `${BASE_URL}/superadmin-login` });
    await sleep(1500);

    // Login to superadmin
    await evalJs(cdp, `
      (function() {
        const u = document.querySelector('input[name="username"]') || document.querySelector('#username');
        const p = document.querySelector('input[name="password"]') || document.querySelector('#password');
        const b = document.querySelector('button[type="submit"]') || document.querySelector('.login-btn');
        if (u) u.value = 'superadmin';
        if (p) p.value = 'SuperSecure2026!';
        if (b) b.click();
      })()
    `);
    await sleep(2500);

    // Switch to support tab
    await evalJs(cdp, `
      (function() {
        if (typeof switchTab === 'function') {
          switchTab('support');
        } else {
          location.hash = '#support';
        }
      })()
    `);
    await sleep(2000);

    for (const width of [390, 320]) {
      await setViewport(cdp, width, 844);
      await sleep(1000);

      const overflow = await auditOverflow(cdp, `Super Admin Support (${width}px)`);
      console.log(`[SuperAdmin Support ${width}px] innerW: ${overflow.innerW}, docW: ${overflow.docW}, overflow: ${overflow.overflowPixels}px`);
      if (overflow.hasOverflow) {
        console.log('  ⚠️ OVERFLOW DETECTED:');
        console.log(JSON.stringify(overflow.topOverflowing, null, 2));
      } else {
        console.log('  ✅ No horizontal overflow!');
      }

      const shotPath = path.join(EVIDENCE_DIR, `superadmin_support_${width}px.png`);
      await takeScreenshot(cdp, shotPath, false);
      const fullShotPath = path.join(EVIDENCE_DIR, `superadmin_support_${width}px_full.png`);
      await takeScreenshot(cdp, fullShotPath, true);
      results.push(overflow);
    }

    // ==========================================
    // 3. AUDIT LIBRARIAN SUPPORT DESK
    // ==========================================
    console.log('\n--- AUDITING LIBRARIAN SUPPORT DESK ---');
    await setViewport(cdp, 390, 844);
    await cdp.send('Page.navigate', { url: `${BASE_URL}/demo-login/librarian` });
    await sleep(2500);

    await cdp.send('Page.navigate', { url: `${BASE_URL}/admin?module=support` });
    await sleep(2000);

    for (const width of [390, 320]) {
      await setViewport(cdp, width, 844);
      await sleep(1000);

      const overflow = await auditOverflow(cdp, `Librarian Support (${width}px)`);
      console.log(`[Librarian Support ${width}px] innerW: ${overflow.innerW}, docW: ${overflow.docW}, overflow: ${overflow.overflowPixels}px`);
      if (overflow.hasOverflow) {
        console.log('  ⚠️ OVERFLOW DETECTED:');
        console.log(JSON.stringify(overflow.topOverflowing, null, 2));
      } else {
        console.log('  ✅ No horizontal overflow!');
      }

      const shotPath = path.join(EVIDENCE_DIR, `librarian_support_${width}px.png`);
      await takeScreenshot(cdp, shotPath, false);
      const fullShotPath = path.join(EVIDENCE_DIR, `librarian_support_${width}px_full.png`);
      await takeScreenshot(cdp, fullShotPath, true);
      results.push(overflow);
    }

    // ==========================================
    // 4. AUDIT STUDENT SUPPORT DESK
    // ==========================================
    console.log('\n--- AUDITING STUDENT SUPPORT DESK ---');
    await setViewport(cdp, 390, 844);
    await cdp.send('Page.navigate', { url: `${BASE_URL}/demo-login/student` });
    await sleep(2500);

    await cdp.send('Page.navigate', { url: `${BASE_URL}/student?module=support` });
    await sleep(2000);

    for (const width of [390, 320]) {
      await setViewport(cdp, width, 844);
      await sleep(1000);

      const overflow = await auditOverflow(cdp, `Student Support (${width}px)`);
      console.log(`[Student Support ${width}px] innerW: ${overflow.innerW}, docW: ${overflow.docW}, overflow: ${overflow.overflowPixels}px`);
      if (overflow.hasOverflow) {
        console.log('  ⚠️ OVERFLOW DETECTED:');
        console.log(JSON.stringify(overflow.topOverflowing, null, 2));
      } else {
        console.log('  ✅ No horizontal overflow!');
      }

      const shotPath = path.join(EVIDENCE_DIR, `student_support_${width}px.png`);
      await takeScreenshot(cdp, shotPath, false);
      const fullShotPath = path.join(EVIDENCE_DIR, `student_support_${width}px_full.png`);
      await takeScreenshot(cdp, fullShotPath, true);
      results.push(overflow);
    }

    console.log('\n==========================================');
    console.log('AUDIT SUMMARY:');
    console.log(JSON.stringify(results.map(r => ({
      label: r.label,
      innerW: r.innerW,
      maxW: r.maxW,
      overflowPixels: r.overflowPixels,
      elementsCount: r.overflowingElementsCount
    })), null, 2));
    console.log('==========================================');

    cdp.close();
  } catch (err) {
    console.error('Audit run error:', err);
  } finally {
    chrome.kill();
  }
}

run();
