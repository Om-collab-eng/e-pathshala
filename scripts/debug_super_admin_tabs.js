const https = require('https');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const CDP_PORT = 9271;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let chromeProc;
let client;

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
        } else if (msg.method === 'Network.responseReceived') {
          const resp = msg.params.response;
          if (resp.status >= 400) {
            console.warn('[NETWORK ERROR]', resp.status, resp.url);
          }
        }
      } catch (e) {}
    });

    await sendCDP('Network.setCookie', {
      name: 'connect.sid', value: sid, domain: 'librika.in', path: '/', secure: true, httpOnly: true
    });

    console.log('Navigating to https://librika.in/super-admin ...');
    await sendCDP('Page.navigate', { url: 'https://librika.in/super-admin' });
    await sleep(4000);

    console.log('--- Testing tab: users ---');
    await sendCDP('Runtime.evaluate', { expression: "switchTab('users', document.getElementById('nav-users'))", awaitPromise: true });
    await sleep(2000);

    console.log('--- Testing tab: roles ---');
    await sendCDP('Runtime.evaluate', { expression: "switchTab('roles', document.getElementById('nav-roles'))", awaitPromise: true });
    await sleep(2000);

    console.log('--- Testing tab: schools ---');
    await sendCDP('Runtime.evaluate', { expression: "switchTab('schools', document.getElementById('nav-schools'))", awaitPromise: true });
    await sleep(2000);

    console.log('--- Testing tab: books ---');
    await sendCDP('Runtime.evaluate', { expression: "switchTab('books', document.getElementById('nav-books'))", awaitPromise: true });
    await sleep(2000);

  } catch (e) {
    console.error('Error:', e);
  } finally {
    if (client) client.close();
    if (chromeProc) chromeProc.kill();
    process.exit(0);
  }
})();
