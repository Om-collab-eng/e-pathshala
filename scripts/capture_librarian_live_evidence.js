const https = require('https');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const CDP_PORT = 9260;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let chromeProc;
let client;

const artifactDir = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d';
const dashEvidence = path.join(artifactDir, 'librarian_erp_dashboard.png');
const studioEvidence = path.join(artifactDir, 'librarian_live_classes.png');
const membersEvidence = path.join(artifactDir, 'librarian_student_list.png');
const examsEvidence = path.join(artifactDir, 'librarian_manage_exams.png');
const settingsEvidence = path.join(artifactDir, 'librarian_change_password.png');
const policiesEvidence = path.join(artifactDir, 'librarian_circulation_policies.png');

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
      reject(new Error('connect.sid not found in cookies: ' + JSON.stringify(cookies)));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

(async () => {
  try {
    console.log('Obtaining authenticated librarian session cookie for Meenakshi Rao (9810100003)...');
    const sid = await getSessionCookie('VBPGZ', '9810100003', 'TestPassword123!');
    console.log('Got session cookie:', sid.substring(0, 16) + '...');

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

    const wsUrl = tabs[0].webSocketDebuggerUrl;
    client = new WebSocket(wsUrl);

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

    console.log('Injecting session cookie into Chrome...');
    await sendCDP('Network.setCookie', {
      name: 'connect.sid',
      value: sid,
      domain: 'librika.in',
      path: '/',
      secure: true,
      httpOnly: true
    });

    console.log('Navigating directly to /admin ...');
    await sendCDP('Page.navigate', { url: 'https://librika.in/admin' });
    await sleep(5000);

    const currentUrl = await evalInPage('window.location.href');
    console.log('Current URL after navigation:', currentUrl);

    console.log('Capturing Dashboard...');
    let shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(dashEvidence, Buffer.from(shot.data, 'base64'));

    console.log('Navigating to Live Classes (Studio)...');
    await evalInPage(`
      if (typeof navigateToModule === 'function') {
        navigateToModule('studio');
      }
    `);
    await sleep(2500);
    shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(studioEvidence, Buffer.from(shot.data, 'base64'));

    console.log('Navigating to Student List (Members)...');
    await evalInPage(`
      if (typeof navigateToModule === 'function') {
        navigateToModule('members');
      }
    `);
    await sleep(2500);
    shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(membersEvidence, Buffer.from(shot.data, 'base64'));

    console.log('Navigating to Manage Online Exams...');
    await evalInPage(`
      if (typeof navigateToModule === 'function') {
        navigateToModule('student-progress');
      }
    `);
    await sleep(2500);
    shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(examsEvidence, Buffer.from(shot.data, 'base64'));

    console.log('Navigating to Settings / Change Password...');
    await evalInPage(`
      if (typeof navigateToModule === 'function') {
        navigateToModule('settings');
        if (typeof switchSettingsTab === 'function') {
          switchSettingsTab('profile', document.getElementById('btn-tab-settings-profile'));
        }
      }
    `);
    await sleep(2500);
    shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(settingsEvidence, Buffer.from(shot.data, 'base64'));

    console.log('Navigating to Support & Policies...');
    await evalInPage(`
      if (typeof navigateToModule === 'function') {
        navigateToModule('support');
        if (typeof switchSupportTab === 'function') {
          switchSupportTab('policies', document.getElementById('btn-tab-supp-policies'));
        }
      }
    `);
    await sleep(2500);
    shot = await sendCDP('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(policiesEvidence, Buffer.from(shot.data, 'base64'));

    console.log('✅ ALL Librarian screenshots successfully captured!');
  } catch (err) {
    console.error('Capture error:', err);
  } finally {
    if (client) client.close();
    if (chromeProc) chromeProc.kill();
    process.exit(0);
  }
})();
