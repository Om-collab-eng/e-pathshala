const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const fs = require('fs');

const CDP_PORT = 9275;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function sendCDP(ws, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 100000);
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

function apiRequest(path, method = 'GET', body = null, cookie = '') {
  return new Promise((resolve, reject) => {
    const payload = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;
    const isForm = typeof body === 'string';
    const req = https.request('https://45.199.139.18' + path, {
      method,
      rejectUnauthorized: false,
      headers: {
        'Host': 'librika.in',
        ...(cookie ? { 'Cookie': cookie } : {}),
        'Content-Type': isForm ? 'application/x-www-form-urlencoded' : 'application/json',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {})
      }
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        let setCookie = res.headers['set-cookie'];
        let cookieStr = setCookie ? setCookie.map(c => c.split(';')[0]).join('; ') : '';
        resolve({ status: res.statusCode, cookie: cookieStr, raw });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

(async () => {
  let chromeProc;
  let ws;
  try {
    // 1. Login superadmin
    const saLogin = await apiRequest('/login', 'POST', 'school_code=00000&username=superadmin&password=TestPassword123!&login_type=school');
    const saCookie = saLogin.cookie;

    // 2. Turn maintenance ON
    await apiRequest('/super-admin/toggle-maintenance', 'POST', { enabled: true }, saCookie);
    console.log('Maintenance turned ON for screenshot capture');

    // 3. Launch Chrome headless
    chromeProc = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      '--no-sandbox',
      '--disable-gpu',
      '--ignore-certificate-errors',
      '--host-rules=MAP librika.in 45.199.139.18',
      '--window-size=1280,850'
    ]);
    await sleep(2500);

    const tabs = await new Promise((res, rej) => {
      http.get(`http://127.0.0.1:${CDP_PORT}/json`, (r) => {
        let raw = '';
        r.on('data', chunk => raw += chunk);
        r.on('end', () => res(JSON.parse(raw)));
      }).on('error', rej);
    });

    ws = new WebSocket(tabs[0].webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));

    await sendCDP(ws, 'Page.enable');
    await sendCDP(ws, 'Runtime.enable');
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/' });
    await sleep(2500);

    const shot = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d/maintenance_screen_live.png', Buffer.from(shot.data, 'base64'));
    console.log('Saved maintenance_screen_live.png');

    // 4. Turn maintenance back OFF
    await apiRequest('/super-admin/toggle-maintenance', 'POST', { enabled: false }, saCookie);
    console.log('Maintenance turned back OFF');

  } catch(e) {
    console.error('Error:', e);
  } finally {
    if (ws) ws.close();
    if (chromeProc) chromeProc.kill();
    process.exit(0);
  }
})();
