const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const CDP_PORT = 9290;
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

function getDemoStudentCookie() {
  return new Promise((resolve, reject) => {
    https.get('https://45.199.139.18/demo-login/student', {
      rejectUnauthorized: false,
      headers: { 'Host': 'librika.in' }
    }, (res) => {
      const cookies = res.headers['set-cookie'] || [];
      for (const c of cookies) {
        const m = c.match(/connect\.sid=([^;]+)/);
        if (m) return resolve(decodeURIComponent(m[1]));
      }
      reject(new Error('connect.sid not found'));
    }).on('error', reject);
  });
}

(async () => {
  let chromeProc;
  let ws;
  try {
    const sid = await getDemoStudentCookie();
    console.log('Got student sid:', sid.substring(0, 16));

    const tmpProfile = '/tmp/chrome-student-pill-' + Date.now();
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

    console.log('Navigating to https://librika.in/student ...');
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/student' });
    await sleep(4000);

    // Initial state of category pills
    const initialState = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        Array.from(document.querySelectorAll('#catalogGenreFilters .std-category-pill')).map(b => ({
          genre: b.getAttribute('data-genre'),
          active: b.classList.contains('active'),
          classes: b.className
        }))
      `,
      returnByValue: true
    });
    console.log('Initial pills state:', initialState.result.value);

    // Click 'Science' pill
    console.log('Clicking Science pill...');
    const afterScience = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        (() => {
          const btn = document.querySelector('#catalogGenreFilters .std-category-pill[data-genre="Science"]');
          if (btn) btn.click();
          return Array.from(document.querySelectorAll('#catalogGenreFilters .std-category-pill')).map(b => ({
            genre: b.getAttribute('data-genre'),
            active: b.classList.contains('active')
          }));
        })()
      `,
      returnByValue: true
    });
    console.log('After clicking Science:', afterScience.result.value);

    // Click 'Mathematics' pill
    console.log('Clicking Mathematics pill...');
    const afterMath = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        (() => {
          const btn = document.querySelector('#catalogGenreFilters .std-category-pill[data-genre="Mathematics"]');
          if (btn) btn.click();
          return Array.from(document.querySelectorAll('#catalogGenreFilters .std-category-pill')).map(b => ({
            genre: b.getAttribute('data-genre'),
            active: b.classList.contains('active')
          }));
        })()
      `,
      returnByValue: true
    });
    console.log('After clicking Mathematics:', afterMath.result.value);

    // Capture screenshot of category pills section
    const shot = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(artifactDir, 'live_student_category_pills_verified.png'), Buffer.from(shot.data, 'base64'));
    console.log('Saved screenshot: live_student_category_pills_verified.png');

  } catch (err) {
    console.error('Error:', err);
  } finally {
    if (ws) ws.close();
    if (chromeProc) chromeProc.kill();
    process.exit(0);
  }
})();
