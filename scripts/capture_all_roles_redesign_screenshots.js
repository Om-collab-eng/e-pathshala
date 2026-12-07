/**
 * Librika Full-Platform Redesign Screenshot Capture Engine
 * Uses Chrome DevTools Protocol (CDP) to snapshot all redesigned role interfaces
 */

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:5001';
const CDP_PORT = 9444;
const OUTPUT_DIR = path.join(__dirname, '../evidence/redesign-showcase');

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function httpRequest(urlStr, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr, BASE_URL);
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

    if (postData) {
      reqOptions.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      reqOptions.headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request(reqOptions, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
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

async function loginUser(school_code, username, password) {
  const postBody = new URLSearchParams({
    login_type: school_code ? 'school' : 'personal',
    school_code: school_code || '',
    username: username,
    password: password
  }).toString();

  const res = await httpRequest('/login', {
    method: 'POST',
    headers: {
      'x-test-suite': 'librika-automated-test'
    }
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
    '--hide-scrollbars'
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

async function capture() {
  console.log('🚀 Starting Full-Platform Redesign Screenshot Capture...');

  // Authenticate sessions
  console.log('Authenticating all roles...');
  const saCookie = await loginUser('00000', 'superadmin', 'TestPassword123!');
  const adminCookie = await loginUser('VBPGZ', 'admin1.vbpgz@librika.in', 'TestPassword123!');
  const libCookie = await loginUser('VBPGZ', 'lib1.vbpgz@librika.in', 'TestPassword123!');
  const studentCookie = await loginUser('dps123', '123', '123');
  const parentCookie = await loginUser('VBPGZ', '9810100008', 'TestPassword123!');
  const personalCookie = await loginUser('', '1010', 'TestPassword123!');

  console.log('🖥️ Launching Headless Chrome with Remote Debugging...');
  const { chrome, target } = await startChromeAndGetTarget();
  console.log('✅ Chrome CDP attached to:', target.webSocketDebuggerUrl);

  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Network.enable');

  const targets = [
    { name: '01_login_minimal_desktop', url: '/login', cookie: null, width: 1440, height: 900, mobile: false },
    { name: '01_login_minimal_mobile', url: '/login', cookie: null, width: 390, height: 844, mobile: true },
    { name: '02_register_minimal_desktop', url: '/register', cookie: null, width: 1440, height: 900, mobile: false },
    { name: '03_super_admin_desktop', url: '/super-admin', cookie: saCookie, width: 1440, height: 900, mobile: false },
    { name: '04_school_admin_desktop', url: '/admin', cookie: adminCookie, width: 1440, height: 900, mobile: false },
    { name: '05_librarian_circulation_desktop', url: '/admin?module=circulation', cookie: libCookie, width: 1440, height: 900, mobile: false },
    { name: '06_student_dashboard_desktop', url: '/student', cookie: studentCookie, width: 1440, height: 900, mobile: false },
    { name: '06_student_dashboard_mobile', url: '/student', cookie: studentCookie, width: 390, height: 844, mobile: true },
    { name: '07_parent_portal_desktop', url: '/parent', cookie: parentCookie, width: 1440, height: 900, mobile: false },
    { name: '07_parent_portal_mobile', url: '/parent', cookie: parentCookie, width: 390, height: 844, mobile: true },
    { name: '08_personal_dashboard_desktop', url: '/personal/dashboard', cookie: personalCookie, width: 1440, height: 900, mobile: false },
    { name: '09_digital_library_desktop', url: '/digital-library', cookie: studentCookie, width: 1440, height: 900, mobile: false }
  ];

  for (const t of targets) {
    console.log(`📸 Capturing ${t.name} (${t.width}x${t.height})...`);
    await client.send('Network.clearBrowserCookies');

    if (t.cookie) {
      const cookieVal = t.cookie.slice(t.cookie.indexOf('=') + 1);
      await client.send('Network.setCookie', {
        name: 'connect.sid',
        value: cookieVal,
        domain: 'localhost',
        path: '/'
      });
    }

    await client.send('Emulation.setDeviceMetricsOverride', {
      width: t.width,
      height: t.height,
      deviceScaleFactor: 2,
      mobile: t.mobile
    });

    await client.send('Page.navigate', { url: `${BASE_URL}${t.url}` });
    await sleep(2000);

    const shot = await client.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    const outPath = path.join(OUTPUT_DIR, `${t.name}.png`);
    fs.writeFileSync(outPath, buffer);
    console.log(`  ✅ Saved ${t.name}.png (${buffer.length} bytes)`);
  }

  client.close();
  chrome.kill();
  console.log('\n🎉 ALL 12 ROLE REDESIGN SCREENSHOTS CAPTURED SUCCESSFULLY!');
  console.log(`Directory: ${OUTPUT_DIR}`);
}

capture().catch(err => {
  console.error('Error during screenshot capture:', err);
  process.exit(1);
});
