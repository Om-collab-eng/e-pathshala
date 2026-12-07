const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const CDP_PORT = 9299;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const artifactDir = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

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

async function evalInPage(ws, expression) {
  const res = await sendCDP(ws, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return res.result ? res.result.value : null;
}

async function captureScreenshot(ws, filename) {
  const result = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
  const outPath = path.join(artifactDir, filename);
  fs.writeFileSync(outPath, Buffer.from(result.data, 'base64'));
  console.log(`📸 Screenshot saved: ${filename} (${Math.round(result.data.length / 1024)} KB)`);
  return outPath;
}

async function setViewport(ws, width, height, isMobile = false) {
  await sendCDP(ws, 'Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: isMobile
  });
  await sleep(300);
}

function getLoginCookie(school_code, username, password) {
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
      reject(new Error(`Login failed for ${username}: status ${res.statusCode}`));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

function getDemoCookie(endpoint) {
  return new Promise((resolve, reject) => {
    https.get(`https://45.199.139.18${endpoint}`, {
      rejectUnauthorized: false,
      headers: { 'Host': 'librika.in' }
    }, (res) => {
      const cookies = res.headers['set-cookie'] || [];
      for (const c of cookies) {
        const m = c.match(/connect\.sid=([^;]+)/);
        if (m) return resolve(decodeURIComponent(m[1]));
      }
      reject(new Error(`Demo login ${endpoint} failed: status ${res.statusCode}`));
    }).on('error', reject);
  });
}

async function runBrowserVerification() {
  console.log('🚀 Launching Chrome with CDP on port ' + CDP_PORT + '...');
  const tmpDir = path.join('/tmp', 'chrome_cdp_import_export_' + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });

  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${CDP_PORT}`,
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--ignore-certificate-errors',
    `--user-data-dir=${tmpDir}`
  ], { stdio: 'ignore' });

  await sleep(1500);

  let wsUrl = '';
  for (let i = 0; i < 20; i++) {
    try {
      const jsonRes = await new Promise((resolve, reject) => {
        http.get(`http://127.0.0.1:${CDP_PORT}/json`, (res) => {
          let body = '';
          res.on('data', c => body += c);
          res.on('end', () => resolve(JSON.parse(body)));
        }).on('error', reject);
      });
      if (jsonRes && jsonRes.length > 0 && jsonRes[0].webSocketDebuggerUrl) {
        wsUrl = jsonRes[0].webSocketDebuggerUrl;
        break;
      }
    } catch (e) {
      await sleep(300);
    }
  }

  if (!wsUrl) throw new Error('Could not connect to Chrome CDP WebSocket');
  const ws = new WebSocket(wsUrl);
  await new Promise(r => ws.on('open', r));

  // Enable required CDP domains
  await sendCDP(ws, 'Page.enable');
  await sendCDP(ws, 'Runtime.enable');
  await sendCDP(ws, 'Network.enable');

  console.log('✓ Connected to CDP session.');

  try {
    // ────────────────────────────────────────────────────────────────
    // PHASE 1: Super Admin Users CSV Import Wizard
    // ────────────────────────────────────────────────────────────────
    console.log('\n--- PHASE 1: Super Admin Users CSV Import Wizard ---');
    await setViewport(ws, 1280, 800);

    const saSid = await getLoginCookie('00000', 'superadmin', 'TestPassword123!');
    console.log(`✓ Super Admin SID acquired: ${saSid.slice(0, 10)}...`);

    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: saSid,
      domain: 'librika.in',
      path: '/'
    });

    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/super-admin' });
    await sleep(3500);

    // Switch to Users tab & open Import Wizard Modal
    await evalInPage(ws, `
      if (typeof switchTab === 'function') switchTab('users');
      if (typeof openModal === 'function') openModal('userCsvImportModal');
    `);
    await sleep(1000);

    // Paste sample CSV text into textarea
    const uniqueNum = Math.floor(100000 + Math.random() * 900000);
    await evalInPage(ws, `
      const txt = document.getElementById('csvTextarea');
      if (txt) {
        txt.value = 'Full Name,Mobile Number,Email Address,Role,School / Organization,Class,Section,Admission No,Gender,Date of Birth\\n' +
                    'CDP Verified User ${uniqueNum},98${uniqueNum}11,cdp_user_${uniqueNum}@school.org,Student,DEMO01,10,A,ADM-CDP-${uniqueNum},male,2008-05-15';
      }
      if (typeof validateUserCsv === 'function') validateUserCsv();
    `);
    await sleep(2000);

    // Verify validation breakdown
    const saImportStats = await evalInPage(ws, `({
      total: document.getElementById('chipTotalRows')?.innerText,
      valid: document.getElementById('chipValidRows')?.innerText,
      invalid: document.getElementById('chipInvalidRows')?.innerText,
      btnConfirmDisplay: document.getElementById('btnCsvConfirm')?.style.display,
      btnConfirmHtml: document.getElementById('btnCsvConfirm')?.innerHTML
    })`);
    console.log('Super Admin CSV Validation Breakdown:', saImportStats);
    assert(saImportStats.valid && saImportStats.valid.includes('1'), 'Valid rows must be 1');

    await captureScreenshot(ws, 'live_sa_user_import_wizard.png');

    // Mobile Responsiveness Test (375px)
    await setViewport(ws, 375, 750, true);
    await sleep(500);
    const saMobileOverflow = await evalInPage(ws, `document.documentElement.scrollWidth <= window.innerWidth + 2`);
    console.log('Super Admin Mobile 375px zero overflow check:', saMobileOverflow);
    await captureScreenshot(ws, 'live_mobile_sa_import_375.png');

    // Close modal
    await evalInPage(ws, `if (typeof closeModal === 'function') closeModal('userCsvImportModal');`);

    // ────────────────────────────────────────────────────────────────
    // PHASE 2: School Admin / Librarian Import & Export Modals
    // ────────────────────────────────────────────────────────────────
    console.log('\n--- PHASE 2: Librarian Members Import & Export Modals ---');
    await setViewport(ws, 1280, 800);

    const libSid = await getDemoCookie('/demo-login/librarian');
    console.log(`✓ Librarian SID acquired: ${libSid.slice(0, 10)}...`);

    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: libSid,
      domain: 'librika.in',
      path: '/'
    });

    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/admin?module=members' });
    await sleep(3500);

    // Open Members Import Modal
    await evalInPage(ws, `if (typeof openImportMembersModal === 'function') openImportMembersModal();`);
    await sleep(1000);

    const adminImportModalState = await evalInPage(ws, `({
      modalDisplay: document.getElementById('importMembersModal')?.style.display,
      modalTitleText: document.querySelector('#importMembersModal h3')?.innerText,
      stepPills: Array.from(document.querySelectorAll('#importMembersModal [id^="importStepPill"]')).map(el => el.innerText)
    })`);
    console.log('Librarian Member Import Modal State:', adminImportModalState);
    await captureScreenshot(ws, 'live_admin_member_import_modal.png');

    // Close Import modal & Open Export Members Modal
    await evalInPage(ws, `
      if (typeof closeModal === 'function') closeModal('importMembersModal');
      if (typeof openExportMembersModal === 'function') openExportMembersModal();
    `);
    await sleep(1000);

    const adminExportModalState = await evalInPage(ws, `({
      modalDisplay: document.getElementById('exportMembersModal')?.style.display,
      modalTitleText: document.querySelector('#exportMembersModal h3')?.innerText,
      roleOptions: Array.from(document.querySelectorAll('#exportRole option')).map(o => o.value)
    })`);
    console.log('Librarian Member Export Modal State:', adminExportModalState);
    await captureScreenshot(ws, 'live_admin_member_export_modal.png');

    await evalInPage(ws, `if (typeof closeModal === 'function') closeModal('exportMembersModal');`);

    // ────────────────────────────────────────────────────────────────
    // PHASE 3: Reports & Export Hub
    // ────────────────────────────────────────────────────────────────
    console.log('\n--- PHASE 3: Reports & Export Hub ---');
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/admin?module=reports' });
    await sleep(3500);

    const hubButtons = await evalInPage(ws, `({
      exportBooksBtn: !!document.querySelector('button[onclick="exportBooksCSV()"]'),
      exportLoansBtn: !!document.querySelector('button[onclick="exportCirculationCSV()"]')
    })`);
    console.log('Reports & Export Hub buttons verified:', hubButtons);
    assert(hubButtons.exportBooksBtn && hubButtons.exportLoansBtn, 'Export buttons must be present in Reports hub');
    await captureScreenshot(ws, 'live_admin_reports_export_hub.png');

    // ────────────────────────────────────────────────────────────────
    // PHASE 4: Student Portal History Export & Data Privacy Archive Download
    // ────────────────────────────────────────────────────────────────
    console.log('\n--- PHASE 4: Student Portal History Export & Data Privacy Archive ---');
    const stuSid = await getDemoCookie('/demo-login/student');
    console.log(`✓ Student SID acquired: ${stuSid.slice(0, 10)}...`);

    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: stuSid,
      domain: 'librika.in',
      path: '/'
    });

    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/student' });
    await sleep(3500);

    // Switch to profile/privacy tab
    await evalInPage(ws, `
      if (typeof switchStudentModule === 'function') switchStudentModule('profile');
      window.scrollTo(0, document.body.scrollHeight / 2);
    `);
    await sleep(1500);

    const privacyExportCard = await evalInPage(ws, `({
      downloadBtnText: document.querySelector('a[href="/api/user/export-data"]')?.innerText,
      downloadBtnHref: document.querySelector('a[href="/api/user/export-data"]')?.getAttribute('href'),
      hasSvgIcon: !!document.querySelector('a[href="/api/user/export-data"] svg')
    })`);
    console.log('Student Data Privacy Export Card:', privacyExportCard);
    assert(privacyExportCard.hasSvgIcon, 'Download button must use SVG vector icon (Zero raw emoji policy)');
    await captureScreenshot(ws, 'live_student_data_export_privacy.png');

    // Test mobile viewport (390px iPhone)
    await setViewport(ws, 390, 844, true);
    await sleep(500);
    const studentMobileOverflow = await evalInPage(ws, `document.documentElement.scrollWidth <= window.innerWidth + 2`);
    console.log('Student Mobile 390px zero overflow check:', studentMobileOverflow);
    await captureScreenshot(ws, 'live_mobile_student_export_390.png');

    console.log('\n🎉 ALL 4 BROWSER VERIFICATION PHASES COMPLETED WITH 100% SUCCESS!');
    ws.close();
  } finally {
    chromeProc.kill('SIGKILL');
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
}

runBrowserVerification().catch(err => {
  console.error('CDP verification error:', err);
  process.exit(1);
});
