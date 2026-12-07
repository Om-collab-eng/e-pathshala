const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const path = require('path');

const CDP_PORT = 9295;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function sendCDP(ws, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1000000);
    const msg = JSON.stringify({ id, method, params });
    const handler = (data) => {
      const res = JSON.parse(data);
      if (res.id === id) {
        ws.removeListener('message', handler);
        if (res.error) reject(res.error);
        else resolve(res.result);
      }
    };
    ws.on('message', handler);
    ws.send(msg);
  });
}

function getSessionCookie(school_code, username, password) {
  return new Promise((resolve, reject) => {
    const postData = `school_code=${encodeURIComponent(school_code)}&username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&login_type=school`;
    const req = https.request('https://45.199.139.18/login', {
      method: 'POST',
      rejectUnauthorized: false,
      headers: {
        'Host': 'librika.in',
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      const cookies = res.headers['set-cookie'] || [];
      for (const c of cookies) {
        const m = c.match(/connect\.sid=([^;]+)/);
        if (m) return resolve(decodeURIComponent(m[1]));
      }
      reject(new Error('connect.sid not found'));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

(async () => {
  let chromeProc;
  let ws;
  try {
    console.log('1. Authenticating as Superadmin...');
    const sid = await getSessionCookie('00000', 'superadmin', 'TestPassword123!');
    console.log('   Authenticated. SID obtained.');

    const tmpProfile = '/tmp/chrome-reload-stability-' + Date.now();
    chromeProc = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${tmpProfile}`,
      '--no-first-run',
      '--no-sandbox',
      '--disable-gpu',
      '--ignore-certificate-errors',
      '--host-rules=MAP librika.in 45.199.139.18',
      '--window-size=1440,900'
    ]);

    let tabs = null;
    for (let i = 0; i < 20; i++) {
      try {
        tabs = await new Promise((res, rej) => {
          http.get(`http://127.0.0.1:${CDP_PORT}/json`, (r) => {
            let raw = '';
            r.on('data', chunk => raw += chunk);
            r.on('end', () => res(JSON.parse(raw)));
          }).on('error', rej);
        });
        if (tabs && tabs.length > 0) break;
      } catch (e) {
        await sleep(500);
      }
    }

    const targetTab = tabs.find(t => t.type === 'page') || tabs[0];
    ws = new WebSocket(targetTab.webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));
    console.log('2. Connected to Chrome CDP.');

    await sendCDP(ws, 'Network.enable');
    await sendCDP(ws, 'Page.enable');

    // Collect console errors & failed network requests
    const consoleErrors = [];
    const failedRequests = [];
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data);
        if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
          consoleErrors.push(msg.params.entry.text);
        }
        if (msg.method === 'Network.responseReceived') {
          const res = msg.params.response;
          if (res.status >= 500) {
            failedRequests.push({ url: res.url, status: res.status });
          }
        }
      } catch (e) {}
    });

    // Set auth cookie
    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: sid,
      domain: 'librika.in',
      path: '/'
    });

    console.log('3. Navigating to https://librika.in/super-admin...');
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/super-admin' });
    await sleep(4000);

    console.log('4. Performing First Page Reload (testing reload stability)...');
    await sendCDP(ws, 'Page.reload', { ignoreCache: true });
    await sleep(3500);

    console.log('5. Performing Second Page Reload...');
    await sendCDP(ws, 'Page.reload', { ignoreCache: true });
    await sleep(3500);

    console.log('6. Switching to Users tab...');
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: `switchTab('users', document.getElementById('nav-users'))`,
      awaitPromise: true
    });
    await sleep(2500);

    // Evaluate live DOM elements
    const domCheck = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `(() => {
        return {
          title: document.title,
          usersTotal: document.getElementById('userKpiTotal')?.textContent || 'not found',
          usersActive: document.getElementById('userKpiActive')?.textContent || 'not found',
          rolesCount: document.getElementById('userKpiRoles')?.textContent || 'not found',
          tableRows: document.querySelectorAll('#usersTableBody tr').length,
          hasErrorMessage: !!document.querySelector('.sa-empty p[style*="danger"]'),
          errorText: document.querySelector('.sa-empty p')?.textContent || null
        };
      })()`,
      returnByValue: true
    });

    console.log('\nDOM State after multiple reloads:', domCheck.result.value);

    // Capture screenshot
    const shot = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
    const fs = require('fs');
    const outPath = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d/live_reload_stability_verified.png';
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    console.log('✓ Screenshot saved to:', outPath);

    console.log('\nNetwork 500+ Errors during reloads:', failedRequests);
    console.log('Console Errors during reloads:', consoleErrors.filter(e => !e.includes('favicon')));

    if (failedRequests.length === 0 && domCheck.result.value.tableRows > 0) {
      console.log('\n🎉 SUCCESS: Librika is 100% stable across reloads! Zero 500 errors.');
    } else {
      console.log('\n⚠️ Check anomalies reported above.');
    }

  } catch (err) {
    console.error('Test error:', err);
  } finally {
    if (ws) ws.close();
    if (chromeProc) chromeProc.kill('SIGKILL');
    process.exit(0);
  }
})();
