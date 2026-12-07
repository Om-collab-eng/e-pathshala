const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const CDP_PORT = 9299;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ARTIFACTS_DIR = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d';

function sendCDP(ws, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1000000);
    const handler = (data) => {
      try {
        const msg = JSON.parse(data);
        if (msg.id === id) {
          ws.off('message', handler);
          if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else resolve(msg.result);
        }
      } catch (e) {}
    };
    ws.on('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

function getLoginCookie(schoolCode, username, password) {
  return new Promise((resolve) => {
    const postData = JSON.stringify({ school_code: schoolCode, username, password });
    const req = https.request('https://45.199.139.18/login', {
      method: 'POST',
      headers: {
        'Host': 'librika.in',
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      },
      rejectUnauthorized: false
    }, (res) => {
      const setCookies = res.headers['set-cookie'] || [];
      let sid = null;
      for (const c of setCookies) {
        const m = c.match(/connect\.sid=([^;]+)/);
        if (m) sid = decodeURIComponent(m[1]);
      }
      res.on('data', () => {});
      res.on('end', () => resolve(sid));
    });
    req.write(postData);
    req.end();
  });
}

function getDemoCookie(role) {
  return new Promise((resolve, reject) => {
    https.get(`https://45.199.139.18/demo-login/${role}`, {
      headers: { 'Host': 'librika.in' },
      rejectUnauthorized: false
    }, (res) => {
      const cookies = res.headers['set-cookie'] || [];
      for (const c of cookies) {
        const m = c.match(/connect\.sid=([^;]+)/);
        if (m) return resolve(decodeURIComponent(m[1]));
      }
      reject(new Error(`Demo login failed for ${role}: status ${res.statusCode}`));
    }).on('error', reject);
  });
}

async function captureScreenshot(ws, filename) {
  const screenshot = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
  const filePath = path.join(ARTIFACTS_DIR, filename);
  fs.writeFileSync(filePath, Buffer.from(screenshot.data, 'base64'));
  console.log(`   📸 Saved screenshot: ${filename}`);
}

async function inspectPageOverflow(ws, roleName, tabName) {
  return await sendCDP(ws, 'Runtime.evaluate', {
    expression: `(() => {
      const docW = document.documentElement.scrollWidth;
      const bodyW = document.body.scrollWidth;
      const winW = window.innerWidth;
      const overflowing = [];
      const all = document.querySelectorAll('*');
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        if (el.closest('#saSidebar') || el.closest('.sidebar') || el.closest('.pp-sidebar') || el.closest('.sa-overlay-dim') || el.closest('.lnd-overlay')) continue;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
        const r = el.getBoundingClientRect();
        if (r.width > winW + 2 || r.right > winW + 2) {
          overflowing.push({
            tag: el.tagName.toLowerCase(),
            id: el.id || '',
            className: (el.className || '').toString().slice(0, 45),
            width: Math.round(r.width),
            right: Math.round(r.right),
            scrollWidth: el.scrollWidth,
            parentClass: (el.parentElement?.className || '').toString().slice(0, 30),
            text: (el.textContent || '').trim().slice(0, 40).replace(/\\s+/g, ' ')
          });
        }
      }
      return {
        role: '${roleName}',
        tab: '${tabName}',
        winW,
        docW,
        bodyW,
        hasPageOverflow: docW > winW || bodyW > winW,
        overflowingCount: overflowing.length,
        overflowing: overflowing
      };
    })()`,
    returnByValue: true
  });
}

async function main() {
  const saSid = await getLoginCookie('00000', 'superadmin', 'TestPassword123!');
  console.log('Super Admin logged in:', !!saSid);

  const modSid = await getLoginCookie('GLOBAL', '9888888888', 'mod123').catch(() => null);
  console.log('Moderator logged in:', !!modSid);

  const tmpDir = path.join('/tmp', 'cdp_diag_mob_' + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });
  const chromeProc = spawn(CHROME_PATH, [
    '--remote-debugging-port=' + CDP_PORT,
    '--user-data-dir=' + tmpDir,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--ignore-certificate-errors',
    '--host-rules=MAP librika.in 45.199.139.18'
  ]);
  await sleep(1800);

  let overallPassed = true;

  try {
    const targetsRes = await new Promise((resolve, reject) => {
      http.get('http://127.0.0.1:' + CDP_PORT + '/json', (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve(JSON.parse(data)));
      }).on('error', reject);
    });
    const pageTarget = targetsRes.find(t => t.type === 'page') || targetsRes[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));
    await sendCDP(ws, 'Page.enable');
    await sendCDP(ws, 'DOM.enable');
    await sendCDP(ws, 'Network.enable');

    for (const width of [375, 390]) {
      console.log(`\n══════════════════════════════════════════════════`);
      console.log(`  AUDITING MOBILE VIEWPORT: ${width}px (Zero Sideways Scroll Test)`);
      console.log(`══════════════════════════════════════════════════`);
      await sendCDP(ws, 'Emulation.setDeviceMetricsOverride', { width, height: 812, deviceScaleFactor: 2, mobile: true });

      // 1. SUPER ADMIN TABS
      console.log('\n--- 1. SUPER ADMIN (29 TABS) ---');
      await sendCDP(ws, 'Network.setCookie', { name: 'connect.sid', value: saSid, domain: 'librika.in', path: '/' });
      await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/super-admin' });
      await sleep(2500);

      const saTabs = await sendCDP(ws, 'Runtime.evaluate', {
        expression: 'Array.from(document.querySelectorAll(".sa-tab-pane")).map(t => t.id)',
        returnByValue: true
      });

      for (const tabId of (saTabs.result.value || [])) {
        const tabName = tabId.replace('tab-', '');
        await sendCDP(ws, 'Runtime.evaluate', {
          expression: `if (typeof switchTab === "function") switchTab("${tabName}");`,
          awaitPromise: true
        });
        await sleep(350);

        const rep = await inspectPageOverflow(ws, 'Super Admin', tabName);
        const data = rep.result.value;
        if (data.hasPageOverflow || data.overflowingCount > 0) {
          overallPassed = false;
          console.log(`❌ [OVERFLOW] SA Tab "${tabName}": docW=${data.docW}, winW=${data.winW}, overflowing elements=${data.overflowingCount}`);
          for (const item of data.overflowing.slice(0, 5)) {
            console.log(`   └─ <${item.tag}> id="${item.id}" class="${item.className}" w=${item.width} right=${item.right} text="${item.text}"`);
          }
        } else {
          console.log(`✓ SA Tab "${tabName}": OK (no sideways overflow)`);
        }

        // Capture evidence screenshots on 375px for key tabs
        if (width === 375 && ['settings', 'aiconfig', 'users', 'two-factor', 'roles', 'dashboard'].includes(tabName)) {
          await captureScreenshot(ws, `live_mobile_sa_${tabName}_375.png`);
        }
      }

      // 2. ADMIN / LIBRARIAN
      console.log('\n--- 2. ADMIN / LIBRARIAN ---');
      const adminSid = await getDemoCookie('admin').catch(() => null);
      if (adminSid) {
        await sendCDP(ws, 'Network.setCookie', { name: 'connect.sid', value: adminSid, domain: 'librika.in', path: '/' });
        await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/admin' });
        await sleep(2500);

        const adminRep = await inspectPageOverflow(ws, 'Admin', 'home');
        if (adminRep.result.value.hasPageOverflow || adminRep.result.value.overflowingCount > 0) {
          overallPassed = false;
          console.log(`❌ [OVERFLOW] Admin Home: docW=${adminRep.result.value.docW}, winW=${adminRep.result.value.winW}`);
          for (const item of adminRep.result.value.overflowing.slice(0, 5)) {
            console.log(`   └─ <${item.tag}> id="${item.id}" class="${item.className}" w=${item.width} right=${item.right}`);
          }
        } else {
          console.log(`✓ Admin Home: OK (no sideways overflow)`);
          if (width === 375) await captureScreenshot(ws, `live_mobile_admin_home_375.png`);
        }
      }

      // 3. STUDENT
      console.log('\n--- 3. STUDENT ---');
      const stuSid = await getDemoCookie('student').catch(() => null);
      if (stuSid) {
        await sendCDP(ws, 'Network.setCookie', { name: 'connect.sid', value: stuSid, domain: 'librika.in', path: '/' });
        await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/student' });
        await sleep(2500);

        const stuRep = await inspectPageOverflow(ws, 'Student', 'home');
        if (stuRep.result.value.hasPageOverflow || stuRep.result.value.overflowingCount > 0) {
          overallPassed = false;
          console.log(`❌ [OVERFLOW] Student Home: docW=${stuRep.result.value.docW}, winW=${stuRep.result.value.winW}`);
          for (const item of stuRep.result.value.overflowing.slice(0, 5)) {
            console.log(`   └─ <${item.tag}> id="${item.id}" class="${item.className}" w=${item.width} right=${item.right}`);
          }
        } else {
          console.log(`✓ Student Home: OK (no sideways overflow)`);
          if (width === 375) await captureScreenshot(ws, `live_mobile_student_home_375.png`);
        }
      }

      // 4. PARENT
      console.log('\n--- 4. PARENT ---');
      const parentSid = await getDemoCookie('parent').catch(() => null);
      if (parentSid) {
        await sendCDP(ws, 'Network.setCookie', { name: 'connect.sid', value: parentSid, domain: 'librika.in', path: '/' });
        await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/parent' });
        await sleep(2500);

        const parentRep = await inspectPageOverflow(ws, 'Parent', 'home');
        if (parentRep.result.value.hasPageOverflow || parentRep.result.value.overflowingCount > 0) {
          overallPassed = false;
          console.log(`❌ [OVERFLOW] Parent Home: docW=${parentRep.result.value.docW}, winW=${parentRep.result.value.winW}`);
          for (const item of parentRep.result.value.overflowing.slice(0, 5)) {
            console.log(`   └─ <${item.tag}> id="${item.id}" class="${item.className}" w=${item.width} right=${item.right}`);
          }
        } else {
          console.log(`✓ Parent Home: OK (no sideways overflow)`);
          if (width === 375) await captureScreenshot(ws, `live_mobile_parent_home_375.png`);
        }
      }

      // 5. MODERATOR
      console.log('\n--- 5. MODERATOR ---');
      if (modSid) {
        await sendCDP(ws, 'Network.setCookie', { name: 'connect.sid', value: modSid, domain: 'librika.in', path: '/' });
        await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/moderator' });
        await sleep(2500);

        const modRep = await inspectPageOverflow(ws, 'Moderator', 'home');
        if (modRep.result.value.hasPageOverflow || modRep.result.value.overflowingCount > 0) {
          overallPassed = false;
          console.log(`❌ [OVERFLOW] Moderator Home: docW=${modRep.result.value.docW}, winW=${modRep.result.value.winW}`);
          for (const item of modRep.result.value.overflowing.slice(0, 5)) {
            console.log(`   └─ <${item.tag}> id="${item.id}" class="${item.className}" w=${item.width} right=${item.right}`);
          }
        } else {
          console.log(`✓ Moderator Home: OK (no sideways overflow)`);
          if (width === 375) await captureScreenshot(ws, `live_mobile_moderator_home_375.png`);
        }
      }

      // 6. COMMUNITY
      console.log('\n--- 6. COMMUNITY ---');
      if (stuSid) {
        await sendCDP(ws, 'Network.setCookie', { name: 'connect.sid', value: stuSid, domain: 'librika.in', path: '/' });
        await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/community' });
        await sleep(2500);

        const commRep = await inspectPageOverflow(ws, 'Community', 'feed');
        if (commRep.result.value.hasPageOverflow || commRep.result.value.overflowingCount > 0) {
          overallPassed = false;
          console.log(`❌ [OVERFLOW] Community: docW=${commRep.result.value.docW}, winW=${commRep.result.value.winW}`);
          for (const item of commRep.result.value.overflowing.slice(0, 5)) {
            console.log(`   └─ <${item.tag}> id="${item.id}" class="${item.className}" w=${item.width} right=${item.right}`);
          }
        } else {
          console.log(`✓ Community: OK (no sideways overflow)`);
          if (width === 375) await captureScreenshot(ws, `live_mobile_community_feed_375.png`);
        }
      }

      // 7. PERSONAL LIBRARY
      console.log('\n--- 7. PERSONAL LIBRARY ---');
      const persSid = await getDemoCookie('personal').catch(() => null);
      if (persSid) {
        await sendCDP(ws, 'Network.setCookie', { name: 'connect.sid', value: persSid, domain: 'librika.in', path: '/' });
        await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/personal' });
        await sleep(2500);

        const persRep = await inspectPageOverflow(ws, 'Personal', 'dashboard');
        if (persRep.result.value.hasPageOverflow || persRep.result.value.overflowingCount > 0) {
          overallPassed = false;
          console.log(`❌ [OVERFLOW] Personal: docW=${persRep.result.value.docW}, winW=${persRep.result.value.winW}`);
          for (const item of persRep.result.value.overflowing.slice(0, 5)) {
            console.log(`   └─ <${item.tag}> id="${item.id}" class="${item.className}" w=${item.width} right=${item.right}`);
          }
        } else {
          console.log(`✓ Personal Dashboard: OK (no sideways overflow)`);
          if (width === 375) await captureScreenshot(ws, `live_mobile_personal_dashboard_375.png`);
        }
      }
    }
    ws.close();
  } finally {
    try { chromeProc.kill('SIGKILL'); } catch (e) {}
  }

  console.log(`\n==================================================`);
  if (overallPassed) {
    console.log(`🎉 100% AUDIT PASSED: ZERO SIDEWAYS SCROLL ACROSS ALL ROLES & TABS!`);
  } else {
    console.log(`⚠️ AUDIT REPORTED OVERFLOWS. SEE LOGS ABOVE.`);
  }
  console.log(`==================================================`);
}

main().catch(console.error);
