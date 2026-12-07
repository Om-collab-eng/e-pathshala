/**
 * Full End-to-End browser verification for:
 * 1. Super Admin "Create New User" modal — username is name only, form submits without asking for username
 * 2. Super Admin "Support Helpdesk & Resolution Console" — all tickets render in the table without any network/server error
 */

const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const db = require('../db');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const PORT = 5003;
const CDP_PORT = 9225;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let serverProc;
let chromeProc;
let client;

const evidenceDir = path.join(__dirname, '../evidence/superadmin-verification');
if (!fs.existsSync(evidenceDir)) {
  fs.mkdirSync(evidenceDir, { recursive: true });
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
      if (typeof postData === 'object' && !Buffer.isBuffer(postData)) {
        postData = JSON.stringify(postData);
        reqOptions.headers['Content-Type'] = 'application/json';
      } else if (typeof postData === 'string' && !reqOptions.headers['Content-Type']) {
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

async function run() {
  console.log('═══════════════════════════════════════════════════════════════════');
  console.log('  SUPER ADMIN BROWSER VERIFICATION: USER CREATE & SUPPORT DESK');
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
    // Step 2: Login Super Admin via HTTP to acquire session cookie
    console.log('\n[Step 2] Logging in as Super Admin (superadmin)...');
    const sessionCookie = await loginUser('00000', 'superadmin', 'TestPassword123!');
    assert(sessionCookie, 'Super Admin login failed: no session cookie returned');
    console.log(`✓ Super Admin session acquired: ${sessionCookie.split('=')[0]}=***`);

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

    // Set Cookie
    const cookieParts = sessionCookie.split('=');
    await client.send('Network.setCookie', {
      name: cookieParts[0],
      value: cookieParts.slice(1).join('='),
      domain: 'localhost',
      path: '/'
    });

    // Set desktop viewport
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 2,
      mobile: false,
      fitWindow: false
    });

    // Step 4: Navigate to Super Admin Dashboard
    console.log('\n[Step 4] Navigating to http://localhost:' + PORT + '/super-admin...');
    await client.send('Page.navigate', { url: `http://localhost:${PORT}/super-admin` });
    await sleep(2000);

    // Step 5: Verify User Creation Modal (Username is Name Only)
    console.log('\n[Step 5] Testing User Creation Modal (without username)...');
    const uniqueName = 'Aarav Sharma ' + Math.floor(100 + Math.random() * 900);
    const uniquePhone = '98' + Math.floor(10000000 + Math.random() * 90000000);
    const uniqueAdm = 'ADM-' + Date.now().toString().slice(-5);

    const createResult = await client.send('Runtime.evaluate', {
      expression: `(async () => {
        // 1. Open modal
        openModal('createUserModal');
        document.getElementById('cuName').value = '${uniqueName}';
        document.getElementById('cuPhone').value = '${uniquePhone}';
        document.getElementById('cuPassword').value = 'pass1234';
        document.getElementById('cuRole').value = 'student';
        document.getElementById('cuSchool').value = 'DEMO01';
        document.getElementById('cuClass').value = '11';
        document.getElementById('cuSection').value = 'B';
        document.getElementById('cuAdmNo').value = '${uniqueAdm}';

        // 2. Call createUser()
        await createUser();
        return { success: true };
      })()`,
      awaitPromise: true,
      returnByValue: true
    });

    console.log('User Create Execution Result:', createResult.result?.value);
    await sleep(1500);

    // Verify DB record
    const createdUserRes = await db.query('SELECT * FROM users WHERE phone = $1', [uniquePhone]);
    assert(createdUserRes.rows.length > 0, 'User must exist in DB');
    const createdUser = createdUserRes.rows[0];
    console.log(`✓ User successfully created in DB:
      ID: ${createdUser.id}
      Name: "${createdUser.name}"
      Username: "${createdUser.username}"
      Role: ${createdUser.role}
    `);
    assert.strictEqual(createdUser.username, uniqueName, 'Username must match Full Name!');
    console.log('✅ TASK 1 VERIFIED: "Create New User" modal works seamlessly with username = name only.');

    // Step 6: Test Support Desk Tickets Table
    console.log('\n[Step 6] Testing Support Desk Tickets Table (loadSupportTickets)...');
    await client.send('Runtime.evaluate', {
      expression: `(async () => {
        switchTab('support');
        await loadSupportTickets(1);
      })()`,
      awaitPromise: true,
      returnByValue: true
    });
    await sleep(2000);

    const tableEvaluation = await client.send('Runtime.evaluate', {
      expression: `(() => {
        const tbody = document.getElementById('saSupportTicketsTableBody');
        const rows = tbody ? tbody.querySelectorAll('tr') : [];
        const text = tbody ? tbody.innerText : '';
        const totalKpi = document.getElementById('kpiSupportTotal')?.innerText;
        const openKpi = document.getElementById('kpiSupportOpen')?.innerText;
        const inProgressKpi = document.getElementById('kpiSupportInProgress')?.innerText;
        const resolvedKpi = document.getElementById('kpiSupportResolved')?.innerText;
        const urgentKpi = document.getElementById('kpiSupportUrgent')?.innerText;

        return {
          rowCount: rows.length,
          hasError: text.includes('Network or server error loading tickets'),
          hasFailed: text.includes('Failed to load tickets'),
          totalKpi,
          openKpi,
          inProgressKpi,
          resolvedKpi,
          urgentKpi,
          firstRowText: rows[0] ? rows[0].innerText.replace(/\\s+/g, ' ').substring(0, 140) : 'None'
        };
      })()`,
      returnByValue: true
    });

    const state = tableEvaluation.result?.value || {};
    console.log('Support Desk Table Live State:', state);

    assert.strictEqual(state.hasError, false, 'Table must NOT show network or server error!');
    assert.strictEqual(state.hasFailed, false, 'Table must NOT show failed to load!');
    assert(state.rowCount > 0, `Table must render ticket rows (got ${state.rowCount})`);
    console.log(`✓ Rendered ${state.rowCount} ticket rows successfully!`);
    console.log(`✓ KPIs: Total=${state.totalKpi}, Open=${state.openKpi}, Resolved=${state.resolvedKpi}, Urgent=${state.urgentKpi}`);
    console.log(`✓ First Ticket Sample: "${state.firstRowText}"`);

    // Take screenshot of populated Support Helpdesk Console
    const shot = await client.send('Page.captureScreenshot', { format: 'png' });
    const shotPath = path.join(evidenceDir, 'superadmin_support_desk_populated.png');
    fs.writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
    console.log(`📸 Screenshot saved: ${shotPath}`);

    // Cleanup created user
    await db.query('DELETE FROM users WHERE id = $1', [String(createdUser.id)]).catch(() => {});
    await db.query('DELETE FROM student_profiles WHERE user_id = $1', [String(createdUser.id)]).catch(() => {});

    console.log('\n═══════════════════════════════════════════════════════════════════');
    console.log('  🎉 BOTH VERIFICATIONS PASSED 100% IN HEADLESS CHROME!');
    console.log('═══════════════════════════════════════════════════════════════════');

    client.close();
    if (chromeProc) chromeProc.kill();
    serverProc.kill();
    process.exit(0);
  } catch (err) {
    console.error('❌ Verification error in flow:', err);
    if (client) client.close();
    if (chromeProc) chromeProc.kill();
    if (serverProc) serverProc.kill();
    process.exit(1);
  }
}

run().catch(err => {
  console.error('❌ Verification fatal error:', err);
  if (client) client.close();
  if (chromeProc) chromeProc.kill();
  if (serverProc) serverProc.kill();
  process.exit(1);
});
