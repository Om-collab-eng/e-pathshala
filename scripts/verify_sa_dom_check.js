const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');

const CDP_PORT = 9292;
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
    const sid = await getSessionCookie('00000', 'superadmin', 'TestPassword123!');
    const tmpProfile = '/tmp/chrome-sa-dom-check-' + Date.now();
    chromeProc = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${tmpProfile}`,
      '--no-sandbox',
      '--disable-gpu',
      '--ignore-certificate-errors',
      '--host-rules=MAP librika.in 45.199.139.18',
      '--window-size=1440,920'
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

    const pageTab = tabs.find(t => t.type === 'page') || tabs[0];
    ws = new WebSocket(pageTab.webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));

    await sendCDP(ws, 'Page.enable');
    await sendCDP(ws, 'Runtime.enable');
    await sendCDP(ws, 'Network.enable');

    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid', value: sid, domain: 'librika.in', path: '/', secure: true, httpOnly: true
    });

    console.log('Navigating to https://librika.in/super-admin ...');
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/super-admin' });
    await sleep(4000);

    // 1. Check Users Tab
    await sendCDP(ws, 'Runtime.evaluate', { expression: `switchTab('users')`, awaitPromise: true });
    await sleep(2000);
    const usersCheck = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        (() => {
          return {
            kpiTotal: document.getElementById('userKpiTotal')?.textContent,
            kpiActive: document.getElementById('userKpiActive')?.textContent,
            kpiSuspended: document.getElementById('userKpiSuspended')?.textContent,
            kpiRoles: document.getElementById('userKpiRoles')?.textContent,
            userRowCount: document.querySelectorAll('#usersTableWrap tbody tr').length,
            hasFailedUsers: document.getElementById('usersTableWrap')?.textContent.includes('Failed to load'),
            hasFailedAudit: document.getElementById('recentUserAuditFeed')?.textContent.includes('Failed to load')
          };
        })()
      `,
      returnByValue: true
    });
    console.log('[DOM CHECK] Users tab:', usersCheck.result.value);

    // 2. Check Roles Tab
    await sendCDP(ws, 'Runtime.evaluate', { expression: `switchTab('roles')`, awaitPromise: true });
    await sleep(2000);
    const rolesCheck = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        (() => {
          const wrap = document.getElementById('rolesListWrap');
          return {
            rolesCount: document.querySelectorAll('#rolesListWrap tbody tr').length,
            hasSpanClassBug: wrap ? wrap.innerHTML.includes('<span class= ') : false,
            hasBlackCircle: document.querySelector('#rolesListWrap svg circle[cx=\"11\"]') !== null,
            searchInputPlaceholder: document.getElementById('roleSearchInput')?.placeholder,
            searchInputValue: document.getElementById('roleSearchInput')?.value
          };
        })()
      `,
      returnByValue: true
    });
    console.log('[DOM CHECK] Roles tab:', rolesCheck.result.value);

    // 3. Check Schools Tab
    await sendCDP(ws, 'Runtime.evaluate', { expression: `switchTab('schools')`, awaitPromise: true });
    await sleep(2000);
    const schoolsCheck = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        (() => {
          return {
            schoolRowCount: document.querySelectorAll('#schoolsTableWrap tbody tr').length,
            hasFailedSchools: document.getElementById('schoolsTableWrap')?.textContent.includes('Failed to load')
          };
        })()
      `,
      returnByValue: true
    });
    console.log('[DOM CHECK] Schools tab:', schoolsCheck.result.value);

    // 4. Check Books Tab
    await sendCDP(ws, 'Runtime.evaluate', { expression: `switchTab('books')`, awaitPromise: true });
    await sleep(2000);
    const booksCheck = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        (() => {
          return {
            bookRowCount: document.querySelectorAll('#booksTableWrap tbody tr').length,
            hasFailedBooks: document.getElementById('booksTableWrap')?.textContent.includes('Failed to load')
          };
        })()
      `,
      returnByValue: true
    });
    console.log('[DOM CHECK] Books tab:', booksCheck.result.value);

    // 5. Check System & AI (Settings & Maintenance)
    await sendCDP(ws, 'Runtime.evaluate', { expression: `switchTab('settings')`, awaitPromise: true });
    await sleep(2000);
    const settingsCheck = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        (() => {
          return {
            siteName: document.querySelector('input[name=\"site_name\"], #setting_site_name')?.value,
            maintenanceStatus: document.getElementById('maintenanceStateBadge')?.textContent?.trim() || document.getElementById('maintenanceToggleBtn')?.textContent?.trim()
          };
        })()
      `,
      returnByValue: true
    });
    console.log('[DOM CHECK] Settings & Maintenance:', settingsCheck.result.value);

  } catch (err) {
    console.error('Error:', err);
  } finally {
    if (ws) ws.close();
    if (chromeProc) chromeProc.kill();
    process.exit(0);
  }
})();
