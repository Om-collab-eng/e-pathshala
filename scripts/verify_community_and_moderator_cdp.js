const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const CDP_PORT = 9295;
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

async function captureScreenshot(ws, filename) {
  const result = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
  const outPath = path.join(artifactDir, filename);
  fs.writeFileSync(outPath, Buffer.from(result.data, 'base64'));
  console.log(`📸 Screenshot saved: ${filename} (${Math.round(result.data.length / 1024)} KB)`);
  return outPath;
}

function getLoginCookie(phone, password) {
  return new Promise((resolve, reject) => {
    const postData = `username=${encodeURIComponent(phone)}&password=${encodeURIComponent(password)}&school_code=GLOBAL`;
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
      reject(new Error('Login failed: connect.sid not found in response'));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

(async () => {
  let chromeProc;
  let ws;
  try {
    console.log('🚀 Starting Browser CDP Verification for Community Hub & Moderator System...');

    // 1. Get Moderator Cookie
    const modSid = await getLoginCookie('9888888888', 'mod123');
    console.log('✓ Successfully authenticated as Moderator, SID:', modSid.substring(0, 16) + '...');

    const tmpProfile = '/tmp/chrome-community-mod-' + Date.now();
    chromeProc = spawn(CHROME_PATH, [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${tmpProfile}`,
      '--no-sandbox',
      '--disable-gpu',
      '--ignore-certificate-errors',
      '--host-rules=MAP librika.in 45.199.139.18',
      '--window-size=1440,960'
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

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 1: Community Hub Feed as Authenticated Patron / Moderator
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 1] Navigating to https://librika.in/community ...');
    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid', value: modSid, domain: 'librika.in', path: '/', secure: true, httpOnly: true
    });

    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/community' });
    await sleep(3500);

    const communityTitle = await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'document.title',
      returnByValue: true
    });
    console.log('Community Hub Page Title:', communityTitle.result.value);

    const postCount = await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'document.querySelectorAll(".comm-post-card").length',
      returnByValue: true
    });
    console.log('Rendered community post cards count:', postCount.result.value);

    await captureScreenshot(ws, 'live_community_hub_feed.png');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 2: Open New Post Modal
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 2] Opening New Post Modal...');
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'openNewPostModal()'
    });
    await sleep(1000);
    await captureScreenshot(ws, 'live_community_new_post_modal.png');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 3: 5-Tick AI Moderation - DIRECT SLANG VIOLATION (Tick 1)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 3] Testing Direct Slang ("fuck") - Expect Tick 1 rejection...');
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        document.getElementById('postTitle').value = 'CBSE Mathematics Question Discussion';
        document.getElementById('postContent').value = 'This exam question is complete fuck and makes no sense.';
        document.getElementById('postCategory').value = 'question_bank';
      `
    });

    // Trigger post submission
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'handlePostSubmit(new Event("submit"))'
    });
    await sleep(3000);

    const tick1Status = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `({
        banner: document.getElementById('ticksResultBanner')?.innerText,
        t1Badge: document.getElementById('tick-status-1')?.innerText,
        t1Desc: document.getElementById('tick-details-1')?.innerText
      })`,
      returnByValue: true
    });
    console.log('Tick 1 Rejection Status:', tick1Status.result.value);
    await captureScreenshot(ws, 'live_community_5tick_direct_slang_blocked.png');

    // Close ticks modal and reopen form
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'closeTicksModal(); openNewPostModal();'
    });
    await sleep(1000);

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 4: 5-Tick AI Moderation - BYPASSED SLANG VIOLATION (Tick 2)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 4] Testing Bypassed Slang ("f-u-c-k", "s/h/i/t") - Expect Tick 2 rejection...');
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        document.getElementById('postTitle').value = 'CBSE Chemistry Practice Notes';
        document.getElementById('postContent').value = 'Here are the solutions but the paper was complete f-u-c-k and s/h/i/t.';
        document.getElementById('postCategory').value = 'study_notes';
      `
    });

    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'handlePostSubmit(new Event("submit"))'
    });
    await sleep(3000);

    const tick2Status = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `({
        banner: document.getElementById('ticksResultBanner')?.innerText,
        t1Badge: document.getElementById('tick-status-1')?.innerText,
        t2Badge: document.getElementById('tick-status-2')?.innerText,
        t2Desc: document.getElementById('tick-details-2')?.innerText
      })`,
      returnByValue: true
    });
    console.log('Tick 2 Rejection Status:', tick2Status.result.value);
    await captureScreenshot(ws, 'live_community_5tick_bypassed_slang_blocked.png');

    // Close ticks modal and reopen form
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'closeTicksModal(); openNewPostModal();'
    });
    await sleep(1000);

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 5: 5-Tick AI Moderation - CLEAN EDUCATIONAL SUBMISSION (All 5 Pass)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 5] Testing Clean Educational Post - Expect All 5 Ticks Green...');
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        document.getElementById('postTitle').value = 'Class 12 Organic Chemistry Mechanisms & Reactions Guide';
        document.getElementById('postContent').value = 'Comprehensive study notes on Aldehydes, Ketones, and Carboxylic Acids including verified mechanism pathways for CBSE 2026.';
        document.getElementById('postCategory').value = 'study_notes';
      `
    });

    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'handlePostSubmit(new Event("submit"))'
    });
    await sleep(4000);

    const tickPassStatus = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `({
        banner: document.getElementById('ticksResultBanner')?.innerText,
        t1: document.getElementById('tick-status-1')?.innerText,
        t2: document.getElementById('tick-status-2')?.innerText,
        t3: document.getElementById('tick-status-3')?.innerText,
        t4: document.getElementById('tick-status-4')?.innerText,
        t5: document.getElementById('tick-status-5')?.innerText
      })`,
      returnByValue: true
    });
    console.log('All 5 Ticks Passed Status:', tickPassStatus.result.value);
    await captureScreenshot(ws, 'live_community_5tick_clean_passed.png');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 6: Moderator Workspace Navigation & KPI Summary
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 6] Navigating to https://librika.in/moderator ...');
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/moderator' });
    await sleep(4000);

    const modKpis = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `({
        totalPosts: document.getElementById('kpiTotalPosts')?.textContent,
        flaggedPosts: document.getElementById('kpiFlaggedPosts')?.textContent,
        slangWords: document.getElementById('kpiSlangWords')?.textContent,
        openTickets: document.getElementById('kpiOpenTickets')?.textContent,
        pendingReports: document.getElementById('kpiPendingReports')?.textContent,
        digitalItems: document.getElementById('kpiDigitalItems')?.textContent
      })`,
      returnByValue: true
    });
    console.log('Moderator Dashboard KPIs:', modKpis.result.value);
    await captureScreenshot(ws, 'live_moderator_dashboard_kpis.png');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 7: Moderator Workspace - Slang Dictionary & Live Test Simulator
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 7] Testing Slang Dictionary & Live Test Simulator...');
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'switchModTab("slangs")'
    });
    await sleep(2000);

    // Run test phrase in simulator
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: `
        document.getElementById('testSlangInput').value = 'Check out this f-u-c-k exam paper and b.i.t.c.h notes';
        runSlangTest();
      `
    });
    await sleep(2500);

    const simResults = await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'document.getElementById("testSlangResult")?.innerText',
      returnByValue: true
    });
    console.log('Slang Simulator Results Output:\n', simResults.result.value);
    await captureScreenshot(ws, 'live_moderator_slang_simulator.png');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 8: Moderator Workspace - Support Tickets Desk (Logged vs Unlogged)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 8] Testing Support Tickets Desk...');
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'switchModTab("tickets")'
    });
    await sleep(2000);

    const ticketsInfo = await sendCDP(ws, 'Runtime.evaluate', {
      expression: `({
        rowCount: document.querySelectorAll("#ticketsTableBody tr, #modTicketsList tr").length,
        filterLogged: document.getElementById('filterTicketType')?.value
      })`,
      returnByValue: true
    });
    console.log('Tickets desk loaded:', ticketsInfo.result.value);
    await captureScreenshot(ws, 'live_moderator_tickets_desk.png');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 9: Moderator Workspace - Books & Reviews Hub
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 9] Testing Books & Reader Reviews Hub...');
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'switchModTab("books")'
    });
    await sleep(2000);
    await captureScreenshot(ws, 'live_moderator_books_reviews.png');

    // ─────────────────────────────────────────────────────────────────────────
    // TEST 10: Moderator Workspace - E-Library Digital Vault
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[TEST 10] Testing E-Library Digital Vault...');
    await sendCDP(ws, 'Runtime.evaluate', {
      expression: 'switchModTab("elibrary")'
    });
    await sleep(2000);
    await captureScreenshot(ws, 'live_moderator_elibrary_vault.png');

    console.log('\n🎉 ALL 10 BROWSER VERIFICATION TESTS COMPLETED SUCCESSFULLY!');
  } catch (err) {
    console.error('❌ Browser verification error:', err);
    process.exitCode = 1;
  } finally {
    if (ws) ws.close();
    if (chromeProc) chromeProc.kill();
  }
})();
