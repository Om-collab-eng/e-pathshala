const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const ARTIFACT_DIR = path.resolve('/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d');
const CDP_PORT = 9297;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function sendCDP(ws, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1000000);
    const handler = (data) => {
      try {
        const msg = JSON.parse(data);
        if (msg.id === id) {
          ws.off('message', handler);
          if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else resolve(msg.result);
        }
      } catch (e) {}
    };
    ws.on('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalInPage(ws, expression) {
  const res = await sendCDP(ws, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return res.result ? res.result.value : undefined;
}

async function captureScreenshot(ws, filename) {
  const res = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
  const buf = Buffer.from(res.data, 'base64');
  const outPath = path.join(ARTIFACT_DIR, filename);
  fs.writeFileSync(outPath, buf);
  console.log(`📸 Screenshot saved: ${filename} (${Math.round(buf.length / 1024)} KB)`);
  return outPath;
}

function getLoginCookie(schoolCode, username, password) {
  return new Promise((resolve) => {
    const postData = JSON.stringify({ school_code: schoolCode, username, password });
    const req = https.request('https://45.199.139.18/login', {
      method: 'POST',
      headers: {
        'Host': 'librika.in',
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      },
      rejectUnauthorized: false
    }, (res) => {
      const setCookies = res.headers['set-cookie'] || [];
      let sid = null;
      for (const c of setCookies) {
        const m = c.match(/connect\.sid=([^;]+)/);
        if (m) sid = decodeURIComponent(m[1]);
      }
      res.on('data', () => {});
      res.on('end', () => resolve(sid));
    });
    req.write(postData);
    req.end();
  });
}

async function main() {
  const saSid = await getLoginCookie('00000', 'superadmin', 'TestPassword123!');
  console.log('Super Admin logged in:', !!saSid);

  const tmpDir = path.join('/tmp', 'cdp_scroll_shot_' + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });

  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${tmpDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--ignore-certificate-errors',
    '--host-rules=MAP librika.in 45.199.139.18'
  ]);

  await sleep(1800);

  try {
    const targetsRes = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${CDP_PORT}/json`, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve(JSON.parse(data)));
      }).on('error', reject);
    });

    const pageTarget = targetsRes.find(t => t.type === 'page') || targetsRes[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));

    await sendCDP(ws, 'Page.enable');
    await sendCDP(ws, 'DOM.enable');
    await sendCDP(ws, 'Network.enable');

    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: saSid,
      domain: 'librika.in',
      path: '/'
    });

    await sendCDP(ws, 'Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 2, mobile: false });

    // 1. Action Approvals Queue in Roles Tab
    console.log('Navigating to Roles tab & scrolling to Action Approvals Queue...');
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/super-admin#roles' });
    await sleep(2500);
    await evalInPage(ws, `
      if (typeof switchTab === 'function') switchTab('roles');
      if (typeof loadSaApprovals === 'function') loadSaApprovals();
      const wrap = document.getElementById('saApprovalsCard') || document.getElementById('saApprovalsTableWrap');
      if (wrap) wrap.scrollIntoView({ behavior: 'instant', block: 'center' });
    `);
    await sleep(1200);
    await captureScreenshot(ws, 'live_sa_action_approvals_queue.png');

    // 2. Encrypted Database Snapshots in Maintenance Tab
    console.log('Navigating to Maintenance tab & scrolling to Snapshots table...');
    await evalInPage(ws, `
      if (typeof switchTab === 'function') switchTab('maintenance');
      if (typeof loadBackups === 'function') loadBackups();
    `);
    await sleep(2000);
    await evalInPage(ws, `
      const bList = document.getElementById('backupsList');
      if (bList) bList.scrollIntoView({ behavior: 'instant', block: 'center' });
    `);
    await sleep(1000);
    await captureScreenshot(ws, 'live_sa_maintenance_snapshots_rendered.png');

    ws.close();
  } finally {
    try { chromeProc.kill('SIGKILL'); } catch (e) {}
  }
}

main().catch(console.error);
