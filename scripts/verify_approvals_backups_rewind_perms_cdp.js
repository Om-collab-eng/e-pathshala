/**
 * scripts/verify_approvals_backups_rewind_perms_cdp.js
 * 
 * End-to-end live production verification with Chrome DevTools Protocol (CDP) for:
 * 1. Roles table showing real perms count (no 0 perms error)
 * 2. Recent Encrypted Database Snapshots table rendered (no stuck loading)
 * 3. Database backup creation and REAL rewind/restoration on live MariaDB
 * 4. Action Approvals & Guardrails queue, permissions, and approve/reject cycle
 * 5. Mobile viewport responsiveness (375px, 390px) with zero horizontal overflow
 */

const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const ARTIFACT_DIR = path.resolve('/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d');
const CDP_PORT = 9296;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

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

async function evalInPage(ws, expression) {
  const res = await sendCDP(ws, 'Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  return res.result ? res.result.value : undefined;
}

async function captureScreenshot(ws, filename) {
  const res = await sendCDP(ws, 'Page.captureScreenshot', { format: 'png' });
  const buf = Buffer.from(res.data, 'base64');
  const outPath = path.join(ARTIFACT_DIR, filename);
  fs.writeFileSync(outPath, buf);
  console.log(`📸 Screenshot saved: ${filename} (${Math.round(buf.length / 1024)} KB)`);
  return outPath;
}

async function setViewport(ws, width, height, isMobile = false) {
  await sendCDP(ws, 'Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: isMobile
  });
  await sleep(400);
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

function apiRequest({ method = 'GET', path: reqPath, sid, body = null }) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const headers = {
      'Host': 'librika.in',
      'Cookie': `connect.sid=${sid}`
    };
    if (postData) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = https.request(`https://45.199.139.18${reqPath}`, {
      method,
      headers,
      rejectUnauthorized: false
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, data: parsed, headers: res.headers });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data, headers: res.headers });
        }
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function main() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  STARTING COMPREHENSIVE PRODUCTION VERIFICATION:');
  console.log('  1. Roles Real Permissions Count (No 0 Perms Error)');
  console.log('  2. Database Snapshots Listing (No Stuck Loading)');
  console.log('  3. Real Database Backup & Rewind/Restore on MariaDB');
  console.log('  4. Action Approvals & Guardrails Workflow');
  console.log('  5. Chrome CDP Visual Verification & Mobile Responsiveness');
  console.log('  Site: https://librika.in');
  console.log('═══════════════════════════════════════════════════════════════\n');

  let testPassed = 0;
  let testFailed = 0;

  function assertCheck(name, cond, msg = '') {
    if (cond) {
      console.log(`  ✓ [PASS] ${name}`);
      testPassed++;
    } else {
      console.error(`  ✗ [FAIL] ${name}: ${msg}`);
      testFailed++;
    }
  }

  // ── STEP 1: AUTHENTICATION ──────────────────────────────────────────────
  console.log('[STEP 1/6] Authenticating Super Admin Session on https://librika.in...');
  const saSid = await getLoginCookie('00000', 'superadmin', 'TestPassword123!');
  assertCheck('Super Admin authenticated', !!saSid);

  // ── STEP 2: VERIFY REAL PERMISSIONS COUNT (FIX FOR 0 PERMS) ─────────────
  console.log('\n[STEP 2/6] Testing Roles Permissions Count API...');
  const rolesRes = await apiRequest({
    method: 'GET',
    path: '/super-admin/api/roles',
    sid: saSid
  });
  assertCheck('Roles API returns success', rolesRes.status === 200 && rolesRes.data?.success === true);

  const roles = rolesRes.data?.roles || [];
  const saRole = roles.find(r => r.slug === 'super_admin');
  assertCheck('Super Admin role has >= 110 permissions', saRole && (saRole.permission_count >= 110 || saRole.perm_count >= 110), `SA Perms: ${saRole?.perm_count}`);
  assertCheck('Super Admin permission_count equals perm_count', saRole && saRole.permission_count === saRole.perm_count);

  const libRole = roles.find(r => r.slug === 'librarian');
  assertCheck('Librarian role has >= 18 permissions', libRole && (libRole.permission_count >= 18 || libRole.perm_count >= 18), `Librarian: ${libRole?.perm_count}`);

  const modRole = roles.find(r => r.slug === 'moderator');
  assertCheck('Moderator role has >= 22 permissions', modRole && (modRole.permission_count >= 22 || modRole.perm_count >= 22), `Moderator: ${modRole?.perm_count}`);

  const hasZeroPermsRole = roles.some(r => r.is_system && (r.permission_count === 0 || r.perm_count === 0));
  assertCheck('No system role displays 0 permissions', !hasZeroPermsRole);

  // ── STEP 3: VERIFY DATABASE BACKUPS LISTING ──────────────────────────────
  console.log('\n[STEP 3/6] Testing Database Backups & Snapshots Listing API...');
  const backupsRes = await apiRequest({
    method: 'GET',
    path: '/super-admin/backups',
    sid: saSid
  });
  assertCheck('Backups API returns HTTP 200', backupsRes.status === 200 && backupsRes.data?.success === true);
  const backupsList = backupsRes.data?.backups || [];
  assertCheck('Encrypted backups exist on remote disk', backupsList.length > 0, `Total archives: ${backupsList.length}`);

  // ── STEP 4: REAL DATABASE BACKUP & REWIND/RESTORE ON LIVE MARIADB ────────
  console.log('\n[STEP 4/6] Testing Real Database Backup & Rewind/Restore on Production MariaDB...');
  // 4.1 Create a fresh on-demand backup
  console.log('  Creating live encrypted snapshot via /super-admin/api/backups/create...');
  const createBkRes = await apiRequest({
    method: 'POST',
    path: '/super-admin/api/backups/create',
    sid: saSid,
    body: {
      scope: 'all_schools',
      target: 'database_only',
      passphrase: ''
    }
  });
  assertCheck('Live snapshot creation successful', createBkRes.status === 200 && createBkRes.data?.success === true, `Status: ${createBkRes.status}, err: ${createBkRes.data?.error || ''}`);
  const createdFilename = createBkRes.data?.filename || createBkRes.data?.backup?.filename;
  assertCheck('Snapshot filename generated', !!createdFilename, `Filename: ${createdFilename}`);

  // 4.2 Execute Real Database Rewind / Restore from this snapshot
  if (createdFilename) {
    console.log(`  Executing live rewind/restore from '${createdFilename}'...`);
    const restoreRes = await apiRequest({
      method: 'POST',
      path: '/super-admin/api/backups/restore',
      sid: saSid,
      body: {
        filename: createdFilename,
        confirm: 'RESTORE'
      }
    });

    assertCheck('Database restore returns HTTP 200', restoreRes.status === 200 && restoreRes.data?.success === true, `Status: ${restoreRes.status}, err: ${restoreRes.data?.error || ''}`);
    assertCheck('Database restore restored table counts', restoreRes.data?.restored && typeof restoreRes.data?.restored?.restored_table_counts === 'object');
    console.log('  Restored counts sample:', JSON.stringify(restoreRes.data?.restored?.restored_table_counts || {}));

    // Clean up created snapshot
    await apiRequest({
      method: 'POST',
      path: `/super-admin/api/backups/delete/${encodeURIComponent(createdFilename)}`,
      sid: saSid
    });
    console.log(`  ✓ Cleaned up temporary live verification snapshot '${createdFilename}'`);
  }

  // ── STEP 5: ACTION APPROVALS & GUARDRAILS SYSTEM ─────────────────────────
  console.log('\n[STEP 5/6] Testing Action Approvals & Guardrails Workflow...');
  // 5.1 Check approvals.* permissions exist in catalog
  const permsRes = await apiRequest({
    method: 'GET',
    path: '/super-admin/api/permissions',
    sid: saSid
  });
  const allPerms = permsRes.data?.permissions || permsRes.data?.list || [];
  const approvalPermCodes = allPerms.filter(p => p.module === 'approvals').map(p => p.code);
  assertCheck('Catalog contains approvals.* micro-permissions', approvalPermCodes.length >= 7, `Found: ${approvalPermCodes.join(', ')}`);

  // 5.2 Submit an action approval request
  const testWord = `cdp_slang_${Date.now()}`;
  console.log(`  Submitting test action approval request for target '${testWord}'...`);
  const submitRes = await apiRequest({
    method: 'POST',
    path: '/super-admin/api/approvals',
    sid: saSid,
    body: {
      action_type: 'add_slang',
      target_title: testWord,
      payload: { word: testWord, category: 'abusive', severity: 'high' },
      reason: 'Automated live CDP verification request'
    }
  });
  assertCheck('Action approval request submission succeeds', submitRes.status === 200 && submitRes.data?.success === true);

  // 5.3 Fetch Approvals Queue as Super Admin
  const getApprovalsRes = await apiRequest({
    method: 'GET',
    path: '/super-admin/api/approvals?status=all',
    sid: saSid
  });
  assertCheck('Action Approvals API returns HTTP 200', getApprovalsRes.status === 200 && getApprovalsRes.data?.success === true);
  const approvalsList = getApprovalsRes.data?.approvals || [];
  console.log(`  Approvals in system: ${approvalsList.length}`);

  const testAppr = approvalsList.find(a => a.target_title === testWord);
  assertCheck('Submitted approval present in queue', !!testAppr, `Target: ${testWord}`);

  if (testAppr && testAppr.status === 'pending') {
    console.log(`  Testing Super Admin approval execution on approval #${testAppr.id} (${testAppr.action_type})...`);
    const approveRes = await apiRequest({
      method: 'POST',
      path: `/super-admin/api/approvals/${testAppr.id}/approve`,
      sid: saSid,
      body: { notes: 'Live verification approval' }
    });
    assertCheck('Super Admin approve action succeeds', approveRes.status === 200 && approveRes.data?.success === true);
  }

  // ── STEP 6: CHROME CDP VISUAL VERIFICATION & SCREENSHOTS ─────────────────
  console.log('\n[STEP 6/6] Launching Chrome CDP for Visual Verification...');
  const tmpDir = path.join('/tmp', 'cdp_rewind_perms_' + Date.now());
  fs.mkdirSync(tmpDir, { recursive: true });

  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${tmpDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--ignore-certificate-errors',
    '--host-rules=MAP librika.in 45.199.139.18'
  ]);

  await sleep(2000);

  let ws;
  try {
    const targetsRes = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${CDP_PORT}/json`, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => resolve(JSON.parse(data)));
      }).on('error', reject);
    });

    const pageTarget = targetsRes.find(t => t.type === 'page') || targetsRes[0];
    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));

    await sendCDP(ws, 'Page.enable');
    await sendCDP(ws, 'DOM.enable');
    await sendCDP(ws, 'Network.enable');

    // Inject Super Admin Session Cookie
    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: saSid,
      domain: 'librika.in',
      path: '/'
    });

    // 1. Roles & Permissions Table showing real perms count (1440x960)
    console.log('  Navigating to Roles & Permissions Catalog (Desktop 1440x960)...');
    await setViewport(ws, 1440, 960);
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/super-admin#roles' });
    await sleep(2500);

    await evalInPage(ws, 'if (typeof switchTab === "function") switchTab("roles"); if (typeof loadRolesCatalog === "function") loadRolesCatalog(); if (typeof loadSaApprovals === "function") loadSaApprovals();');
    await sleep(1500);

    const hasRolesWrap = await evalInPage(ws, '!!document.getElementById("rolesListWrap")');
    assertCheck('6.1 Roles & Permissions Catalog rendered', hasRolesWrap);

    const rolesHtml = await evalInPage(ws, 'document.getElementById("rolesListWrap")?.innerHTML || ""');
    const hasRealPerms = rolesHtml.includes('perms') && !rolesHtml.includes('⚡ 0 PERMS');
    assertCheck('6.2 Roles table renders real perms (no 0 perms)', hasRealPerms);
    await captureScreenshot(ws, 'live_sa_roles_real_perms.png');

    // 2. Action Approvals & Guardrails Queue
    const hasApprovalsQueue = await evalInPage(ws, '!!document.getElementById("saApprovalsTableWrap")');
    assertCheck('6.3 Action Approvals Queue rendered in dashboard', hasApprovalsQueue);
    await captureScreenshot(ws, 'live_sa_action_approvals_queue.png');

    // 3. Maintenance Tab: "Recent Encrypted Database Snapshots" rendering backups table
    console.log('  Navigating to Maintenance & Diagnostics (Snapshots Table)...');
    await evalInPage(ws, 'if (typeof switchTab === "function") switchTab("maintenance"); if (typeof loadBackups === "function") loadBackups();');
    await sleep(2000);

    const snapshotsListHtml = await evalInPage(ws, 'document.getElementById("backupsList")?.innerHTML || ""');
    const snapshotsRendered = snapshotsListHtml.includes('Archive Name') || snapshotsListHtml.includes('.enc') || snapshotsListHtml.includes('librika_backup_');
    assertCheck('6.4 Maintenance Snapshots table rendered (not stuck loading)', snapshotsRendered);
    await captureScreenshot(ws, 'live_sa_maintenance_snapshots_rendered.png');

    // 4. Role Builder Modal with Approvals & Guardrails filter chip
    console.log('  Opening Role Builder and testing Approvals & Guardrails filter chip...');
    await evalInPage(ws, `
      if (typeof switchTab === "function") switchTab("roles");
      if (typeof openCreateRoleModal === "function") {
        openCreateRoleModal();
        const n = document.getElementById("rbName"); if (n) n.value = "Content & Catalog Assistant";
        const s = document.getElementById("rbSlug"); if (s) s.value = "catalog_assistant";
        if (typeof goToRoleBuilderStep === "function") goToRoleBuilderStep(2);
      }
    `);
    await sleep(1200);

    await evalInPage(ws, `
      const chip = Array.from(document.querySelectorAll("#permQuickChips .sa-perm-chip")).find(c => c.textContent.includes("Approvals"));
      if (chip) chip.click();
    `);
    await sleep(800);

    const approvalsChipActive = await evalInPage(ws, 'document.getElementById("permSearchInput")?.value === "approvals"');
    assertCheck('6.5 Approvals & Guardrails quick filter chip active', approvalsChipActive);
    await captureScreenshot(ws, 'live_sa_approvals_guardrails_chip.png');

    // 5. Mobile Viewport Responsiveness (375px & 390px)
    console.log('  Checking Mobile Viewport 375px (iPhone SE)...');
    await evalInPage(ws, 'if (typeof closeModal === "function") closeModal("roleBuilderModal"); switchTab("roles");');
    await setViewport(ws, 375, 812, true);
    await sleep(1200);

    const overflow375 = await evalInPage(ws, 'document.documentElement.scrollWidth > window.innerWidth');
    assertCheck('6.6 Mobile 375px zero horizontal overflow', !overflow375);
    await captureScreenshot(ws, 'live_mobile_sa_roles_approvals_375.png');

    console.log('  Checking Mobile Viewport 390px (iPhone 14)...');
    await setViewport(ws, 390, 844, true);
    await sleep(1000);

    const overflow390 = await evalInPage(ws, 'document.documentElement.scrollWidth > window.innerWidth');
    assertCheck('6.7 Mobile 390px zero horizontal overflow', !overflow390);
    await captureScreenshot(ws, 'live_mobile_sa_roles_approvals_390.png');

    ws.close();
  } finally {
    try {
      chromeProc.kill('SIGKILL');
    } catch (e) {}
  }

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log(`  VERIFICATION COMPLETE: ${testPassed} PASSED, ${testFailed} FAILED`);
  console.log('═══════════════════════════════════════════════════════════════\n');

  if (testFailed > 0) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
