const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const PORT = 5006;
const CDP_PORT = 9228;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function run() {
  const serverProc = spawn('node', ['server_new.js'], {
    env: { ...process.env, PORT: PORT.toString(), NODE_ENV: 'test', USE_SQLITE: '1' }
  });

  for (let i = 0; i < 30; i++) {
    try {
      await sleep(300);
      const res = await new Promise((resolve, reject) => {
        const req = http.request(`http://localhost:${PORT}/login`, resolve);
        req.on('error', reject);
        req.end();
      });
      if (res.statusCode === 200 || res.statusCode === 302) break;
    } catch (_) {}
  }

  // Login
  const postBody = new URLSearchParams({
    login_type: 'school',
    school_code: 'VBPGZ',
    username: 'lib1.vbpgz@librika.in',
    password: 'TestPassword123!'
  }).toString();

  const cookieRes = await new Promise((resolve, reject) => {
    const req = http.request(`http://localhost:${PORT}/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postBody)
      }
    }, res => {
      resolve(res.headers['set-cookie']?.[0]?.split(';')[0]);
    });
    req.on('error', reject);
    req.write(postBody);
    req.end();
  });

  console.log('Session cookie:', cookieRes);

  // Chrome
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars'
  ]);

  await sleep(1000);
  const target = await new Promise((resolve, reject) => {
    const req = http.request(`http://localhost:${CDP_PORT}/json/new`, { method: 'PUT' }, res => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d)));
    });
    req.on('error', reject);
    req.end();
  });

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => ws.on('open', r));

  let msgId = 1;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = msgId++;
    const handler = (raw) => {
      const msg = JSON.parse(raw);
      if (msg.id === id) {
        ws.off('message', handler);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    };
    ws.on('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  const cookieParts = cookieRes.split('=');
  await send('Network.setCookie', {
    name: cookieParts[0],
    value: cookieParts.slice(1).join('='),
    domain: 'localhost',
    path: '/'
  });

  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
    fitWindow: false
  });

  console.log('Navigating to /admin?module=catalog...');
  await send('Page.navigate', { url: `http://localhost:${PORT}/admin?module=catalog` });
  await sleep(2000);

  // Open modal
  console.log('Calling openNewAcquisitionModal()...');
  const evalRes = await send('Runtime.evaluate', {
    expression: `(() => {
      try {
        openNewAcquisitionModal();
        const m = document.getElementById('newAcquisitionModal');
        const s = window.getComputedStyle(m);
        return {
          ok: true,
          position: s.position,
          top: s.top,
          left: s.left,
          right: s.right,
          bottom: s.bottom,
          inset: s.inset,
          width: s.width,
          height: s.height,
          display: s.display,
          overflow: s.overflow,
          parentTag: m.parentElement ? m.parentElement.tagName : null,
          parentId: m.parentElement ? m.parentElement.id : null,
          parentClass: m.parentElement ? m.parentElement.className : null,
          parentDisplay: m.parentElement ? window.getComputedStyle(m.parentElement).display : null,
          zIndex: s.zIndex
        };
      } catch (e) {
        return { ok: false, error: e.message, stack: e.stack };
      }
    })()`,
    returnByValue: true
  });

  console.log('Eval result:', JSON.stringify(evalRes.result?.value, null, 2));
  await sleep(1000);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('test_acq_modal.png', Buffer.from(shot.data, 'base64'));
  console.log('Saved test_acq_modal.png');

  ws.close();
  chrome.kill();
  serverProc.kill();
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
