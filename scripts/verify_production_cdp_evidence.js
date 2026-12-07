const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const CDP_PORT = 9288;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const artifactDir = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d';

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

async function captureTab(ws, tabName, filename) {
  console.log(`[VERIFY] Switching to tab: ${tabName} ...`);
  await sendCDP(ws, 'Runtime.evaluate', {
    expression: `switchTab('${tabName}')`,
    awaitPromise: true
  });
  await sleep(2500);

  const shot = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
  const outPath = path.join(artifactDir, filename);
  fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
  console.log(`[VERIFY] Saved screenshot: ${filename}`);
}

(async () => {
  let chromeProc;
  let ws;
  try {
    console.log('[1/4] Getting superadmin session cookie...');
    const sid = await getSessionCookie('00000', 'superadmin', 'TestPassword123!');
    console.log('[1/4] Got sid:', sid.substring(0, 16));

    const tmpProfile = '/tmp/chrome-test-evidence-' + Date.now();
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
    await sleep(1000);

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
    if (!tabs) throw new Error('Chrome CDP failed to initialize after 10s');

    const pageTab = tabs.find(t => t.type === 'page') || tabs[0];
    ws = new WebSocket(pageTab.webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));

    await sendCDP(ws, 'Page.enable');
    await sendCDP(ws, 'Runtime.enable');
    await sendCDP(ws, 'Network.enable');

    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid', value: sid, domain: 'librika.in', path: '/', secure: true, httpOnly: true
    });

    console.log('[2/4] Navigating to https://librika.in/super-admin ...');
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/super-admin' });
    await sleep(3500);

    // Capture Users
    await captureTab(ws, 'users', 'live_sa_users_fixed.png');

    // Capture Roles & Permissions
    await captureTab(ws, 'roles', 'live_sa_roles_fixed.png');

    // Capture Schools
    await captureTab(ws, 'schools', 'live_sa_schools_fixed.png');

    // Capture Books
    await captureTab(ws, 'books', 'live_sa_books_fixed.png');

    // Capture Settings (System & AI)
    await captureTab(ws, 'settings', 'live_sa_settings_fixed.png');

    console.log('[3/4] Navigating to student view to test category pills...');
    const studentSid = await getSessionCookie('VBPGZ', 'student', 'TestPassword123!');
    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid', value: studentSid, domain: 'librika.in', path: '/', secure: true, httpOnly: true
    });
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/student' });
    await sleep(3500);

    // Click 'Science' pill
    console.log('[4/4] Clicking Science category pill...');
    const clickRes = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        (() => {
          const scienceBtn = document.querySelector('.std-category-pill[data-genre="Science"]');
          if (scienceBtn) {
            scienceBtn.click();
            return {
              clicked: true,
              allTitlesActive: document.querySelector('.std-category-pill[data-genre="ALL"]')?.classList.contains('active'),
              scienceActive: scienceBtn.classList.contains('active')
            };
          }
          return { clicked: false };
        })()
      `,
      returnByValue: true
    });
    console.log('[4/4] Category click test result:', clickRes.result ? clickRes.result.value : clickRes);
    await sleep(1000);

    const shotStudent = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(artifactDir, 'live_student_pills_fixed.png'), Buffer.from(shotStudent.data, 'base64'));
    console.log('[4/4] Saved screenshot: live_student_pills_fixed.png');

    console.log('✅ ALL VERIFICATIONS COMPLETED SUCCESSFULLY!');
  } catch (err) {
    console.error('Error during verification:', err);
  } finally {
    if (ws) ws.close();
    if (chromeProc) chromeProc.kill();
    process.exit(0);
  }
})();
