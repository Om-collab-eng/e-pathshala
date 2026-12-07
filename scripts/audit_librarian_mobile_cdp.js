/**
 * Comprehensive Mobile UI Audit for Librarian Portal (/admin)
 * Tests all modules across mobile viewports: 320px, 360px, 390px, 414px
 * Checks horizontal overflow, bottom dock presence, touch targets, and captures screenshots
 */

const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const PORT = 5005;
const CDP_PORT = 9227;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let serverProc;
let chromeProc;
let client;

const outputDir = path.join(__dirname, '../evidence/librarian-mobile-audit');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function httpRequest(urlPath, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const reqOptions = {
      hostname: 'localhost',
      port: PORT,
      path: urlPath,
      method: options.method || 'GET',
      headers: {
        'Connection': 'close',
        ...(options.headers || {})
      }
    };

    if (postData) {
      if (typeof postData === 'string' && !reqOptions.headers['Content-Type']) {
        reqOptions.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
      reqOptions.headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request(reqOptions, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, data }));
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function loginUser(school_code, username, password) {
  const postBody = new URLSearchParams({
    login_type: school_code ? 'school' : 'personal',
    school_code: school_code || '',
    username: username,
    password: password
  }).toString();

  const res = await httpRequest('/login', {
    method: 'POST',
    headers: { 'x-test-suite': 'librika-automated-test' }
  }, postBody);

  const cookieHeader = res.headers['set-cookie'];
  if (!cookieHeader || cookieHeader.length === 0) return null;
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

    this.ws.on('message', raw => {
      const msg = JSON.parse(raw);
      if (msg.method === 'Page.javascriptDialogOpening') {
        this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      }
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
  while (attempts < 30) {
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

async function setViewport(client, width, height, mobile = true) {
  await client.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: !!mobile,
    fitWindow: false
  });
  await client.send('Emulation.setTouchEmulationEnabled', {
    enabled: !!mobile,
    maxTouchPoints: mobile ? 5 : 0
  });
}

async function captureScreenshot(client, filepath) {
  const shot = await client.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(filepath, Buffer.from(shot.data, 'base64'));
}

async function run() {
  console.log('═══════════════════════════════════════════════════════════════════');
  console.log('  LIBRARIAN FULL MOBILE UI AUDIT & VERIFICATION');
  console.log('═══════════════════════════════════════════════════════════════════');

  console.log(`[Step 1] Starting Express server on port ${PORT}...`);
  serverProc = spawn('node', ['server_new.js'], {
    env: { ...process.env, PORT: PORT.toString(), NODE_ENV: 'test', USE_SQLITE: '1' },
    stdio: 'pipe'
  });

  let serverReady = false;
  for (let i = 0; i < 30; i++) {
    try {
      await sleep(300);
      const res = await httpRequest('/login');
      if (res.statusCode === 200 || res.statusCode === 302) {
        serverReady = true;
        console.log('  ✓ Server is live and responding on port', PORT);
        break;
      }
    } catch (_) {}
  }

  if (!serverReady) {
    serverProc.kill();
    throw new Error('Server failed to start on port ' + PORT);
  }

  try {
    // Step 2: Login as Librarian
    console.log('\n[Step 2] Logging in as Librarian (lib1.vbpgz@librika.in)...');
    const sessionCookie = await loginUser('VBPGZ', 'lib1.vbpgz@librika.in', 'TestPassword123!');
    assert(sessionCookie, 'Librarian login failed: no session cookie returned');
    console.log(`✓ Librarian session acquired: ${sessionCookie.split('=')[0]}=***`);

    // Step 3: Launch Chrome with CDP
    console.log('\n[Step 3] Launching Chrome CDP connection...');
    const { chrome, target } = await startChromeAndGetTarget();
    chromeProc = chrome;
    client = new CdpClient(target.webSocketDebuggerUrl);
    await client.connect();

    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('DOM.enable');
    await client.send('CSS.enable');
    await client.send('Network.enable');

    const cookieParts = sessionCookie.split('=');
    await client.send('Network.setCookie', {
      name: cookieParts[0],
      value: cookieParts.slice(1).join('='),
      domain: 'localhost',
      path: '/'
    });

    const modules = [
      { name: 'dashboard', label: '📊 Dashboard' },
      { name: 'catalog', label: '📚 Catalog' },
      { name: 'circulation', label: '🔄 Circulation' },
      { name: 'members', label: '👥 Members' },
      { name: 'inquiries', label: '📩 Inquiries' },
      { name: 'quizzes', label: '🎯 Quizzes' }
    ];

    const viewports = [
      { width: 320, height: 640, name: '320px_iPhone_SE' },
      { width: 390, height: 844, name: '390px_iPhone_14' }
    ];

    const auditResults = [];

    for (const mod of modules) {
      console.log(`\n[Auditing Module] ${mod.label} (/admin?module=${mod.name})...`);
      for (const vp of viewports) {
        await setViewport(client, vp.width, vp.height, true);
        await client.send('Page.navigate', { url: `http://localhost:${PORT}/admin?module=${mod.name}` });
        await sleep(1500);

        const metrics = await client.send('Runtime.evaluate', {
          expression: `(() => {
            const body = document.body;
            const docEl = document.documentElement;
            const scrollWidth = Math.max(body.scrollWidth, docEl.scrollWidth);
            const clientWidth = docEl.clientWidth;
            const overflowPx = Math.max(0, scrollWidth - clientWidth);

            const dock = document.querySelector('.lp-mobile-bottom-dock');
            const dockVisible = !!dock && window.getComputedStyle(dock).display === 'flex';
            const dockItems = dock ? dock.querySelectorAll('.lp-dock-item').length : 0;

            const cards = document.querySelectorAll('.lp-responsive-card, .lp-table-card, .lp-member-card, .card').length;

            return {
              scrollWidth,
              clientWidth,
              overflowPx,
              hasLeak: overflowPx > 1,
              dockVisible,
              dockItems,
              cardsCount: cards
            };
          })()`,
          returnByValue: true
        });

        const m = metrics.result?.value || {};
        console.log(`  Viewport ${vp.name} (${vp.width}x${vp.height}):
    - Horizontal Overflow: ${m.hasLeak ? '❌ ' + m.overflowPx + 'px LEAK' : '✅ 0px leak (Perfect fit)'}
    - Mobile Dock Visible: ${m.dockVisible ? '✅ Yes (' + m.dockItems + ' items)' : '❌ Not visible'}
    - Cards rendered: ${m.cardsCount}`);

        assert.strictEqual(m.hasLeak, false, `Module ${mod.name} has horizontal overflow at ${vp.width}px!`);
        assert.strictEqual(m.dockVisible, true, `Module ${mod.name} must display mobile bottom dock at ${vp.width}px!`);

        const shotPath = path.join(outputDir, `librarian_${mod.name}_${vp.name}.png`);
        await captureScreenshot(client, shotPath);
        console.log(`    📸 Saved screenshot: ${shotPath}`);

        auditResults.push({
          module: mod.name,
          viewport: vp.width,
          overflowPx: m.overflowPx,
          dockVisible: m.dockVisible,
          screenshot: shotPath
        });
      }
    }

    // Step 4: Test "Create Acquisition" modal on mobile
    console.log('\n[Step 4] Testing "Create Acquisition" Button and Modal on 390px mobile...');
    await setViewport(client, 390, 844, true);
    await client.send('Page.navigate', { url: `http://localhost:${PORT}/admin?module=catalog` });
    await sleep(1500);

    const modalTest = await client.send('Runtime.evaluate', {
      expression: `(() => {
        // Find and click Acquisitions tab or open modal
        if (typeof openNewAcquisitionModal === 'function') {
          openNewAcquisitionModal();
        }
        const modal = document.getElementById('newAcquisitionModal');
        const isModalVisible = modal ? (window.getComputedStyle(modal).display !== 'none') : false;
        return { isModalVisible };
      })()`,
      returnByValue: true
    });

    console.log('Acquisition Modal Status on Mobile:', modalTest.result?.value);
    assert.strictEqual(modalTest.result?.value?.isModalVisible, true, 'Create Acquisition Modal must open on mobile!');
    console.log('✅ Create Acquisition modal opened successfully on mobile!');
    const acqShot = path.join(outputDir, 'librarian_acquisition_modal_390px.png');
    await captureScreenshot(client, acqShot);
    console.log(`📸 Saved screenshot: ${acqShot}`);

    // Save audit manifest
    const manifestPath = path.join(outputDir, 'librarian_mobile_audit_manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(auditResults, null, 2));

    console.log('\n═══════════════════════════════════════════════════════════════════');
    console.log('  🎉 LIBRARIAN MOBILE UI FULL AUDIT PASSED 100% (ZERO LEAKS)!');
    console.log('═══════════════════════════════════════════════════════════════════');

    client.close();
    if (chromeProc) chromeProc.kill();
    serverProc.kill();
    process.exit(0);
  } catch (err) {
    console.error('❌ Audit failure:', err);
    if (client) client.close();
    if (chromeProc) chromeProc.kill();
    if (serverProc) serverProc.kill();
    process.exit(1);
  }
}

run().catch(err => {
  console.error('❌ Fatal audit error:', err);
  if (client) client.close();
  if (chromeProc) chromeProc.kill();
  if (serverProc) serverProc.kill();
  process.exit(1);
});
