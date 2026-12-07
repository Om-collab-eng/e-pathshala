const https = require('https');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const CDP_PORT = 9272;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let chromeProc;
let client;

const artifactDir = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function sendCDP(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 100000);
    const msg = JSON.stringify({ id, method, params });
    const handler = (data) => {
      const res = JSON.parse(data);
      if (res.id === id) {
        client.removeListener('message', handler);
        if (res.error) reject(res.error);
        else resolve(res.result);
      }
    };
    client.on('message', handler);
    client.send(msg);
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
  try {
    const sid = await getSessionCookie('00000', 'superadmin', 'TestPassword123!');
    console.log('Got sid:', sid.substring(0, 16));

    chromeProc = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      '--no-sandbox',
      '--disable-gpu',
      '--ignore-certificate-errors',
      '--host-rules=MAP librika.in 45.199.139.18',
      '--window-size=1440,920'
    ]);
    await sleep(2500);

    const tabs = await new Promise((res, rej) => {
      http.get(`http://127.0.0.1:${CDP_PORT}/json`, (r) => {
        let raw = '';
        r.on('data', chunk => raw += chunk);
        r.on('end', () => res(JSON.parse(raw)));
      }).on('error', rej);
    });

    client = new WebSocket(tabs[0].webSocketDebuggerUrl);
    await new Promise(r => client.on('open', r));

    await sendCDP('Page.enable');
    await sendCDP('Runtime.enable');
    await sendCDP('Network.enable');

    client.on('message', (data) => {
      try {
        const msg = JSON.parse(data);
        if (msg.method === 'Runtime.consoleAPICalled') {
          console.log('[BROWSER CONSOLE]', msg.params.type, msg.params.args.map(a => a.value || a.description || JSON.stringify(a)).join(' '));
        } else if (msg.method === 'Runtime.exceptionThrown') {
          console.error('[BROWSER EXCEPTION]', msg.params.exceptionDetails.text, msg.params.exceptionDetails.exception?.description);
        }
      } catch (e) {}
    });

    await sendCDP('Network.setCookie', {
      name: 'connect.sid', value: sid, domain: 'librika.in', path: '/', secure: true, httpOnly: true
    });

    console.log('Navigating to https://librika.in/super-admin ...');
    await sendCDP('Page.navigate', { url: 'https://librika.in/super-admin' });
    await sleep(4000);

    const checkTab = async (tabName, navId, shotName) => {
      console.log(`\n=== CHECKING TAB: ${tabName} ===`);
      await sendCDP('Runtime.evaluate', { expression: `switchTab('${tabName}', document.getElementById('${navId}'))`, awaitPromise: true });
      await sleep(2500);
      const res = await sendCDP('Runtime.evaluate', {
        expression: `({
          activeTab: document.querySelector('.sa-tab-pane.active')?.id,
          usersWrap: document.getElementById('usersTableWrap')?.innerText?.substring(0, 100),
          rolesWrap: document.getElementById('rolesListWrap')?.innerText?.substring(0, 100),
          schoolsWrap: document.getElementById('schoolsTableWrap')?.innerText?.substring(0, 100),
          booksWrap: document.getElementById('booksTableWrap')?.innerText?.substring(0, 100)
        })`,
        returnByValue: true
      });
      console.log('DOM info:', res.result?.value);
      const shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(artifactDir, shotName), Buffer.from(shot.data, 'base64'));
      console.log(`Saved screenshot: ${shotName}`);
    };

    await checkTab('users', 'nav-users', 'test_users_tab.png');
    await checkTab('roles', 'nav-roles', 'test_roles_tab.png');
    await checkTab('schools', 'nav-schools', 'test_schools_tab.png');
    await checkTab('books', 'nav-books', 'test_books_tab.png');

  } catch (e) {
    console.error('Error:', e);
  } finally {
    if (client) client.close();
    if (chromeProc) chromeProc.kill();
    process.exit(0);
  }
})();
