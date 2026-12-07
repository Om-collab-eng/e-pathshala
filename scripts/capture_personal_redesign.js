/**
 * Capture fresh screenshots of the redesigned Personal Library UI
 */

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:5001';
const CDP_PORT = 9445;
const OUTPUT_DIR = path.join(__dirname, '../evidence/redesign-showcase');

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function httpRequest(urlStr, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr, BASE_URL);
    const reqOptions = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: options.method || 'GET',
      agent: false,
      headers: { 'Connection': 'close', ...(options.headers || {}) }
    };
    if (postData) {
      reqOptions.headers['Content-Type'] = 'application/x-www-form-urlencoded';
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
  const res = await httpRequest('/login', { method: 'POST' }, postBody);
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
  close() { if (this.ws) { try { this.ws.close(); } catch (_) {} } }
}

async function main() {
  console.log('Capturing redesigned Personal Library screenshots...');
  const personalCookie = await loginUser('', '1010', 'TestPassword123!');
  console.log('Logged in Personal User, cookie:', personalCookie);

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars'
  ]);

  await sleep(1000);
  const res = await new Promise((resolve, reject) => {
    const req = http.request(`http://localhost:${CDP_PORT}/json/new`, { method: 'PUT' }, res => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d)));
    });
    req.on('error', reject);
    req.end();
  });

  const client = new CdpClient(res.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('Network.enable');
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false
  });

  if (personalCookie) {
    const [name, value] = personalCookie.split('=');
    await client.send('Network.setCookie', { name, value, domain: 'localhost', path: '/' });
  }

  // 1. Dashboard
  await client.send('Page.navigate', { url: `${BASE_URL}/personal/dashboard` });
  await sleep(1500);
  const dashSnap = await client.send('Page.captureScreenshot', { format: 'png' });
  const dashFile = path.join(OUTPUT_DIR, '08_personal_dashboard_desktop.png');
  fs.writeFileSync(dashFile, Buffer.from(dashSnap.data, 'base64'));
  console.log(`Saved: ${dashFile} (${(fs.statSync(dashFile).size / 1024).toFixed(1)} KB)`);

  // 2. Books
  await client.send('Page.navigate', { url: `${BASE_URL}/personal/books` });
  await sleep(1500);
  const booksSnap = await client.send('Page.captureScreenshot', { format: 'png' });
  const booksFile = path.join(OUTPUT_DIR, '08_personal_books_desktop.png');
  fs.writeFileSync(booksFile, Buffer.from(booksSnap.data, 'base64'));
  console.log(`Saved: ${booksFile} (${(fs.statSync(booksFile).size / 1024).toFixed(1)} KB)`);

  client.close();
  chrome.kill();
  console.log('Done!');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
