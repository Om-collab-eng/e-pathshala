const { spawn } = require('child_process');
const WebSocket = require('ws');
const http = require('http');

const CDP_PORT = 9226;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function startChrome() {
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--ignore-certificate-errors'
  ]);

  let attempts = 0;
  while (attempts < 25) {
    try {
      await sleep(250);
      const res = await new Promise((resolve, reject) => {
        const req = http.request(`http://localhost:${CDP_PORT}/json/new`, { method: 'PUT' }, res => {
          let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d)));
        });
        req.on('error', reject);
        req.end();
      });
      return { chrome, target: res };
    } catch (e) {
      attempts++;
    }
  }
  throw new Error('Could not launch Chrome');
}

async function run() {
  const { chrome, target } = await startChrome();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(r => ws.on('open', r));

  let id = 1;
  const send = (m, p={}) => new Promise(r => {
    const cur = id++;
    const handler = (raw) => {
      const msg = JSON.parse(raw);
      if (msg.id === cur) {
        ws.off('message', handler);
        r(msg.result);
      }
    };
    ws.on('message', handler);
    ws.send(JSON.stringify({ id: cur, method: m, params: p }));
  });

  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 650, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: 'https://librika.in/demo-login/parent' });
  await sleep(2500);

  // Test dashboard on 320px
  await send('Page.navigate', { url: 'https://librika.in/parent?module=dashboard' });
  await sleep(2000);

  const dashCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const bad = [];
      document.querySelectorAll('*').forEach(el => {
        if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
        const r = el.getBoundingClientRect();
        if (r.right > 322 && el.offsetWidth > 0) {
          bad.push({
            tag: el.tagName,
            cls: (el.className && typeof el.className === 'string') ? el.className.slice(0, 35) : '',
            id: el.id,
            width: Math.round(r.width),
            right: Math.round(r.right),
            text: (el.textContent || '').trim().slice(0, 35)
          });
        }
      });
      return {
        scrollWidth: document.documentElement.scrollWidth,
        bad: bad.slice(0, 10)
      };
    })()`,
    returnByValue: true
  });

  console.log('--- Parent Dashboard at 320px ---');
  console.log('docScrollWidth:', dashCheck.result.value.scrollWidth);
  console.log('Bad elements:', JSON.stringify(dashCheck.result.value.bad, null, 2));

  // Test support on 390px
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: 'https://librika.in/parent?module=support' });
  await sleep(2000);

  const supportCheck = await send('Runtime.evaluate', {
    expression: `(() => {
      const bad = [];
      document.querySelectorAll('*').forEach(el => {
        if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
        const r = el.getBoundingClientRect();
        if (r.right > 392 && el.offsetWidth > 0) {
          bad.push({
            tag: el.tagName,
            cls: (el.className && typeof el.className === 'string') ? el.className.slice(0, 35) : '',
            id: el.id,
            width: Math.round(r.width),
            right: Math.round(r.right),
            text: (el.textContent || '').trim().slice(0, 35)
          });
        }
      });
      return {
        scrollWidth: document.documentElement.scrollWidth,
        bad: bad.slice(0, 10)
      };
    })()`,
    returnByValue: true
  });

  console.log('\n--- Parent Support at 390px ---');
  console.log('docScrollWidth:', supportCheck.result.value.scrollWidth);
  console.log('Bad elements:', JSON.stringify(supportCheck.result.value.bad, null, 2));

  ws.close();
  chrome.kill();
}

run().catch(console.error);
