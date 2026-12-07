const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const CDP_PORT = 9233;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let chromeProc;
let client;

const artifactDir = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d';
const evidenceFile = path.join(artifactDir, 'action_hub_command_center.png');

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function sendCDP(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1000000);
    const msg = JSON.stringify({ id, method, params });
    const handler = (data) => {
      const res = JSON.parse(data);
      if (res.id === id) {
        client.off('message', handler);
        if (res.error) reject(res.error);
        else resolve(res.result);
      }
    };
    client.on('message', handler);
    client.send(msg);
  });
}

async function run() {
  console.log('🚀 Launching headless Chrome to capture Action Command Center...');
  chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${CDP_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1440,1080',
    'about:blank'
  ]);

  await sleep(2500);

  // Discover page target
  const tabs = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${CDP_PORT}/json`, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });

  const page = tabs.find(t => t.type === 'page') || tabs[0];
  client = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => client.on('open', r));

  await sendCDP('Page.enable');
  await sendCDP('Network.enable');
  await sendCDP('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });

  console.log('Navigating to login...');
  await sendCDP('Page.navigate', { url: 'https://librika.in/login' });
  await sleep(3500);

  // Fill in credentials for librarian
  console.log('Logging in as Librarian...');
  await sendCDP('Runtime.evaluate', {
    expression: `
      const sc = document.getElementById('school_code');
      const u = document.getElementById('username') || document.querySelector('input[name="username"]');
      const p = document.getElementById('password') || document.querySelector('input[name="password"]');
      if (sc) sc.value = 'VBPGZ';
      if (u) u.value = 'lib1.vbpgz@librika.in';
      if (p) p.value = 'TestPassword123!';
      const f = document.getElementById('loginForm') || document.querySelector('form');
      if (f) f.submit();
    `
  });

  await sleep(4000);

  // Navigate to admin
  console.log('Navigating to https://librika.in/admin...');
  await sendCDP('Page.navigate', { url: 'https://librika.in/admin' });
  await sleep(4000);

  // Scroll to command center
  await sendCDP('Runtime.evaluate', {
    expression: `
      const el = document.getElementById('erpActionCommandCenter');
      if (el) {
        const top = el.getBoundingClientRect().top + window.pageYOffset - 100;
        window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
      }
    `
  });
  await sleep(1000);

  console.log('Taking screenshot...');
  const shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(evidenceFile, Buffer.from(shot.data, 'base64'));
  console.log(`✅ Saved evidence to ${evidenceFile}`);

  client.close();
  chromeProc.kill();
  process.exit(0);
}

run().catch(err => {
  console.error('Error:', err);
  if (chromeProc) chromeProc.kill();
  process.exit(1);
});
