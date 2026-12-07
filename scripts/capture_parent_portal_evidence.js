const https = require('https');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const CDP_PORT = 9261;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let chromeProc;
let client;

const artifactDir = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d';
const parentEvidence = path.join(artifactDir, 'parent_unified_portal.png');
const passEvidence = path.join(artifactDir, 'librarian_change_password_scrolled.png');

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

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

async function evalInPage(expression) {
  const res = await sendCDP('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return res.result ? res.result.value : null;
}

function getSessionCookie(school_code, username, password) {
  return new Promise((resolve, reject) => {
    const postData = `school_code=${encodeURIComponent(school_code)}&username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&login_type=school`;
    const req = https.request('https://librika.in/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      const cookies = res.headers['set-cookie'];
      if (!cookies || !cookies.length) {
        return reject(new Error('No cookies returned. Status: ' + res.statusCode));
      }
      for (const c of cookies) {
        const m = c.match(/connect\.sid=([^;]+)/);
        if (m) {
          return resolve(decodeURIComponent(m[1]));
        }
      }
      reject(new Error('connect.sid not found in cookies'));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

(async () => {
  try {
    console.log('1. Obtaining Parent session cookie (Sanjay Singhania: 9810100008)...');
    const parentSid = await getSessionCookie('VBPGZ', '9810100008', 'TestPassword123!');
    console.log('Got parent sid:', parentSid.substring(0, 16));

    console.log('2. Obtaining Librarian session cookie (Meenakshi Rao: 9810100003)...');
    const libSid = await getSessionCookie('VBPGZ', '9810100003', 'TestPassword123!');
    console.log('Got librarian sid:', libSid.substring(0, 16));

    console.log('Launching headless Chrome on port', CDP_PORT);
    chromeProc = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      '--no-sandbox',
      '--disable-gpu',
      '--window-size=1440,920'
    ]);

    await sleep(2000);

    const tabs = await new Promise((res, rej) => {
      http.get(`http://127.0.0.1:${CDP_PORT}/json`, (r) => {
        let raw = '';
        r.on('data', chunk => raw += chunk);
        r.on('end', () => res(JSON.parse(raw)));
      }).on('error', rej);
    });

    client = new WebSocket(tabs[0].webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      client.on('open', res);
      client.on('error', rej);
    });

    await sendCDP('Page.enable');
    await sendCDP('Runtime.enable');
    await sendCDP('Network.enable');
    await sendCDP('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 920,
      deviceScaleFactor: 1,
      mobile: false
    });

    // 1. Capture Parent Unified Portal
    console.log('Navigating to Parent Portal (/parent)...');
    await sendCDP('Network.setCookie', {
      name: 'connect.sid',
      value: parentSid,
      domain: 'librika.in',
      path: '/',
      secure: true,
      httpOnly: true
    });

    await sendCDP('Page.navigate', { url: 'https://librika.in/parent' });
    await sleep(4500);

    console.log('Capturing parent_unified_portal.png...');
    let shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(parentEvidence, Buffer.from(shot.data, 'base64'));
    console.log('Saved:', parentEvidence);

    // 2. Capture Librarian Change Password Card scrolled into view
    console.log('Switching to Librarian session...');
    await sendCDP('Network.setCookie', {
      name: 'connect.sid',
      value: libSid,
      domain: 'librika.in',
      path: '/',
      secure: true,
      httpOnly: true
    });

    await sendCDP('Page.navigate', { url: 'https://librika.in/admin' });
    await sleep(4000);

    await evalInPage(`
      if (typeof navigateToModule === 'function') {
        navigateToModule('settings');
        if (typeof switchSettingsTab === 'function') {
          switchSettingsTab('profile', document.getElementById('btn-tab-settings-profile'));
        }
      }
      setTimeout(() => {
        const card = document.getElementById('adminChangePasswordCard');
        if (card) card.scrollIntoView({ behavior: 'instant', block: 'center' });
      }, 500);
    `);
    await sleep(2500);

    console.log('Capturing librarian_change_password_scrolled.png...');
    shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(passEvidence, Buffer.from(shot.data, 'base64'));
    console.log('Saved:', passEvidence);

    console.log('✅ All done!');
  } catch (e) {
    console.error('Error:', e);
  } finally {
    if (client) client.close();
    if (chromeProc) chromeProc.kill();
    process.exit(0);
  }
})();
