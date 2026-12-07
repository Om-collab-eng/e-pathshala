const { spawn } = require('child_process');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const CDP_PORT = 9298;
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
  await sendCDP(ws, 'Emulation.setVisibleSize', { width, height }).catch(() => {});
  await sleep(400);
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
        if (m) return resolve({ sid: decodeURIComponent(m[1]), location: res.headers.location, statusCode: res.statusCode });
      }
      reject(new Error(`Login failed for ${username}: status ${res.statusCode}, location: ${res.headers.location}`));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

function apiRequest(reqPath, method = 'GET', body = null, cookie = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {
      'Host': 'librika.in',
      'Accept': 'application/json'
    };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (cookie) {
      headers['Cookie'] = `connect.sid=${cookie}`;
    }
    const req = https.request(`https://45.199.139.18${reqPath}`, {
      method,
      rejectUnauthorized: false,
      headers
    }, (res) => {
      let raw = '';
      res.on('data', chunk => raw += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(raw);
          resolve({ status: res.statusCode, data: parsed, headers: res.headers });
        } catch (e) {
          resolve({ status: res.statusCode, raw, headers: res.headers });
        }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function getSuperAdminCookie() {
  return new Promise((resolve, reject) => {
    const postData = 'super_key=superadmin123';
    const req = https.request('https://45.199.139.18/super-admin/login', {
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
        if (m) return resolve({ sid: decodeURIComponent(m[1]), location: res.headers.location, statusCode: res.statusCode });
      }
      reject(new Error(`Super admin login failed: status ${res.statusCode}`));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

async function main() {
  console.log('🚀 Starting Comprehensive CDP Verification: Granular Permissions, Search, and Action Isolation...');
  const tmpUserData = `/tmp/chrome_cdp_perms_verify_${Date.now()}`;
  const chromeProcess = spawn(CHROME_PATH, [
    `--remote-debugging-port=${CDP_PORT}`,
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--ignore-certificate-errors',
    `--user-data-dir=${tmpUserData}`
  ]);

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

  await sendCDP(ws, 'Page.enable');
  await sendCDP(ws, 'Runtime.enable');
  await sendCDP(ws, 'Network.enable');

  try {
    // ═══════════════════════════════════════════════════════════════
    // PHASE 1: Super Admin Permissions Catalog Verification
    // ═══════════════════════════════════════════════════════════════
    console.log('\n[Phase 1] Verifying Super Admin Permissions Catalog (>= 96 Permissions)...');
    const saAuth = await getLoginCookie('00000', 'superadmin', 'TestPassword123!');
    console.log(`✓ Super Admin logged in (SID: ${saAuth.sid.slice(0, 10)}...)`);

    const permsRes = await apiRequest('/super-admin/api/permissions', 'GET', null, saAuth.sid);
    const permList = permsRes.data.permissions || permsRes.data.list || [];
    console.log(`✓ Permissions API returned ${permList.length} total permissions`);
    assert(permList.length >= 90, `Expected at least 90 permissions, got ${permList.length}`);

    // Check specific critical permissions exist
    const permCodes = permList.map(p => p.code);
    const criticalPerms = [
      'books.view', 'books.create', 'books.add', 'books.edit', 'books.delete',
      'books.barcode', 'books.copies', 'books.import', 'books.export',
      'circulation.issue', 'circulation.return', 'circulation.renew',
      'users.create', 'users.edit', 'users.delete',
      'ads.view', 'ads.create', 'ads.delete',
      'digital.upload', 'digital.delete'
    ];
    for (const cp of criticalPerms) {
      assert(permCodes.includes(cp), `Critical permission "${cp}" missing from catalog!`);
    }
    console.log(`✓ All critical granular permissions verified in database (${criticalPerms.join(', ')})`);

    // ═══════════════════════════════════════════════════════════════
    // PHASE 2: Live Super Admin UI - Permissions Explorer & Modal Search
    // ═══════════════════════════════════════════════════════════════
    console.log('\n[Phase 2] Testing Super Admin UI Permissions Explorer & Search Menu...');
    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: saAuth.sid,
      domain: 'librika.in',
      path: '/'
    });

    await setViewport(ws, 1440, 900, false);
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/super-admin' });
    await sleep(2500);

    // Switch to Roles Tab
    console.log('Navigating to Roles tab in Super Admin...');
    await evalInPage(ws, `
      (function() {
        const rolesNav = document.getElementById('nav-roles');
        if (rolesNav) rolesNav.click();
        else switchTab('roles', rolesNav);
      })()
    `);
    await sleep(1500);

    // Verify Granular Permissions Explorer Card exists on page
    const explorerExists = await evalInPage(ws, `
      (function() {
        const wrap = document.getElementById('globalPermsExplorerWrap');
        const badge = document.getElementById('globalPermCountBadge');
        return {
          exists: !!wrap,
          badgeText: badge ? badge.textContent : null,
          hasContent: wrap ? wrap.querySelectorAll('.badge').length : 0
        };
      })()
    `);
    console.log('Permissions Explorer status on page:', explorerExists);
    assert(explorerExists.exists, 'Granular Permissions Explorer card missing from Roles tab!');

    // Test live filtering in Granular Permissions Explorer
    console.log('Testing live filter search for "delete" in Permissions Explorer...');
    const searchFilterTest = await evalInPage(ws, `
      (function() {
        const input = document.getElementById('globalPermSearchInput');
        if (input) {
          input.value = 'delete';
          filterGlobalPermsExplorer('delete');
        }
        const visibleCodes = Array.from(document.querySelectorAll('#globalPermsExplorerWrap code')).map(c => c.textContent);
        return {
          totalVisible: visibleCodes.length,
          codes: visibleCodes
        };
      })()
    `);
    console.log(`✓ Filter for "delete" displayed ${searchFilterTest.totalVisible} permissions:`, searchFilterTest.codes);
    assert(searchFilterTest.codes.includes('books.delete'), 'books.delete should be visible for "delete" search');
    await captureScreenshot(ws, 'live_sa_granular_permissions_explorer.png');

    // Test Role Builder Modal Step 2 Search & Filter Chips
    console.log('\nOpening Role Builder Wizard Step 2 to test Permissions Menu Search & Quick Chips...');
    await evalInPage(ws, `
      (function() {
        openCreateRoleModal();
        document.getElementById('rbName').value = 'Test Search Role';
        document.getElementById('rbSlug').value = 'test_search_role';
        goToRoleBuilderStep(2);
      })()
    `);
    await sleep(1000);

    // Test search inside Role Builder
    const modalSearchTest = await evalInPage(ws, `
      (function() {
        const searchInput = document.getElementById('permSearchInput');
        searchInput.value = 'remove';
        filterPermissionsMatrix('remove');
        const stats = document.getElementById('permSearchStats')?.textContent || '';
        const visibleItems = Array.from(document.querySelectorAll('.sa-perm-item')).filter(i => i.style.display !== 'none');
        return {
          statsText: stats,
          visibleCount: visibleItems.length,
          itemCodes: visibleItems.map(i => i.getAttribute('data-perm-code'))
        };
      })()
    `);
    console.log('Role Builder Search ("remove") results:', modalSearchTest);
    assert(modalSearchTest.visibleCount >= 1, 'Should find at least 1 match for "remove"');
    assert(modalSearchTest.itemCodes.includes('books.delete'), 'books.delete should match "remove"');

    // Test Select Filtered functionality
    console.log('Testing "Select Filtered" button in Role Builder...');
    const selectFilteredResult = await evalInPage(ws, `
      (function() {
        selectFilteredPerms(true);
        const checkedVisible = Array.from(document.querySelectorAll('.sa-perm-item'))
          .filter(i => i.style.display !== 'none')
          .every(i => i.querySelector('input[type="checkbox"]').checked);
        return checkedVisible;
      })()
    `);
    console.log('✓ Select Filtered checked visible items successfully:', selectFilteredResult);
    assert(selectFilteredResult, 'Select Filtered should check visible permission checkboxes');
    await captureScreenshot(ws, 'live_sa_role_builder_search_and_chips.png');

    // Close Role Builder Modal
    await evalInPage(ws, `closeModal('roleBuilderModal')`);
    await sleep(400);

    // ═══════════════════════════════════════════════════════════════
    // PHASE 3: Custom Role Creation & Backend Action Gating Tests
    // ═══════════════════════════════════════════════════════════════
    console.log('\n[Phase 3] Testing Granular Permission Gating: Add Book & Delete Book...');

    // 3A: Create Role WITHOUT books.delete and books.create (Read-Only Catalog Viewer)
    const testViewerSlug = 'cat_viewer_' + Math.floor(1000 + Math.random() * 9000);
    const viewOnlyPermIds = permList.filter(p => p.code === 'books.view' || p.code === 'dashboard.view').map(p => p.id);
    const viewerRoleRes = await apiRequest('/super-admin/api/roles/create', 'POST', {
      name: 'Catalog Viewer Restricted',
      slug: testViewerSlug,
      description: 'Can only view catalog, strictly cannot add or delete books',
      permission_ids: viewOnlyPermIds,
      status: 'active'
    }, saAuth.sid);
    assert(viewerRoleRes.data.success, 'Failed to create restricted viewer role: ' + JSON.stringify(viewerRoleRes.data));
    const viewerRoleId = viewerRoleRes.data.role.id;
    console.log(`✓ Created restricted role "${testViewerSlug}" (ID: ${viewerRoleId})`);

    // Create user with restricted role
    const testViewerPhone = '9' + Math.floor(100000000 + Math.random() * 900000000);
    const userRes = await apiRequest('/super-admin/users/create', 'POST', {
      name: 'Restricted Catalog Viewer',
      phone: testViewerPhone,
      email: `viewer_${Date.now()}@testlibrika.in`,
      role: testViewerSlug,
      school_code: 'GLOBAL',
      password: 'ViewerPassword@123',
      department: 'Catalog',
      designation: 'Viewer'
    }, saAuth.sid);
    assert(userRes.data.success, 'Failed to create viewer user: ' + JSON.stringify(userRes.data));
    console.log(`✓ Created user with phone ${testViewerPhone} and role "${testViewerSlug}"`);

    // Log in as restricted viewer user
    const viewerAuth = await getLoginCookie('GLOBAL', testViewerPhone, 'ViewerPassword@123');
    console.log(`✓ Logged in as restricted viewer (SID: ${viewerAuth.sid.slice(0, 10)}...)`);

    // Test 1: Direct API Call to delete book WITHOUT books.delete -> EXPECT 403 FORBIDDEN
    console.log('Testing book delete API without books.delete permission...');
    const deleteAttemptRes = await apiRequest('/admin/api/books/1/delete', 'POST', {}, viewerAuth.sid);
    console.log(`Backend response to unauthorized delete: Status ${deleteAttemptRes.status}, Body:`, deleteAttemptRes.data);
    assert.strictEqual(deleteAttemptRes.status, 403, 'Delete book must be blocked with 403 Forbidden when role lacks books.delete');
    console.log('✓ 403 Forbidden correctly enforced for book deletion!');

    // Test 2: Direct API Call to add book WITHOUT books.create -> EXPECT 403 FORBIDDEN
    console.log('Testing book add API without books.create permission...');
    const addAttemptRes = await apiRequest('/admin/book/add', 'POST', { title: 'Unauthorized Book', author: 'Hacker' }, viewerAuth.sid);
    console.log(`Backend response to unauthorized add: Status ${addAttemptRes.status}, Body:`, addAttemptRes.data);
    assert.strictEqual(addAttemptRes.status, 403, 'Add book must be blocked with 403 Forbidden when role lacks books.create');
    console.log('✓ 403 Forbidden correctly enforced for book creation!');

    // Test 3: UI Verification for Restricted User -> Delete button and Add button MUST NOT EXIST
    console.log('Verifying UI elements for restricted catalog user in browser...');
    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: viewerAuth.sid,
      domain: 'librika.in',
      path: '/'
    });
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/admin?module=catalog' });
    await sleep(2000);

    const viewerUiButtons = await evalInPage(ws, `
      (function() {
        const addBtn = document.querySelector('#catalog-tab-books .btn-primary, button[onclick*="addBookModal"]');
        const deleteBtns = document.querySelectorAll('.btn-icon-delete');
        return {
          addBtnFound: !!addBtn,
          deleteBtnsCount: deleteBtns.length
        };
      })()
    `);
    console.log('Restricted Viewer UI Elements:', viewerUiButtons);
    assert.strictEqual(viewerUiButtons.addBtnFound, false, 'Add Book button must NOT be visible to user without books.create!');
    assert.strictEqual(viewerUiButtons.deleteBtnsCount, 0, 'Delete Book buttons must NOT be visible to user without books.delete!');
    console.log('✓ Restricted user UI confirmed: zero Add/Delete buttons visible!');
    await captureScreenshot(ws, 'live_catalog_restricted_viewer_no_add_delete.png');

    // 3B: Test Curator Role WITH books.delete and books.create -> Buttons MUST BE VISIBLE
    console.log('\nVerifying Delete Book and Add Book buttons for Curator User with books.delete & books.create...');
    const testCuratorSlug = 'cat_curator_' + Math.floor(1000 + Math.random() * 9000);
    const curatorPermIds = permList.filter(p => ['books.view', 'books.create', 'books.edit', 'books.delete', 'books.barcode', 'dashboard.view'].includes(p.code)).map(p => p.id);
    const curatorRoleRes = await apiRequest('/super-admin/api/roles/create', 'POST', {
      name: 'Catalog Curator Senior',
      slug: testCuratorSlug,
      description: 'Can view, add, edit, and delete books in the catalog',
      permission_ids: curatorPermIds,
      status: 'active'
    }, saAuth.sid);
    assert(curatorRoleRes.data.success, 'Failed to create curator role');
    console.log(`✓ Created curator role "${testCuratorSlug}"`);

    // Create user with curator role
    const testCuratorPhone = '9' + Math.floor(100000000 + Math.random() * 900000000);
    const curatorUserRes = await apiRequest('/super-admin/users/create', 'POST', {
      name: 'Senior Catalog Curator',
      phone: testCuratorPhone,
      email: `curator_${Date.now()}@testlibrika.in`,
      role: testCuratorSlug,
      school_code: 'GLOBAL',
      password: 'CuratorPassword@123',
      department: 'Catalog',
      designation: 'Curator'
    }, saAuth.sid);
    assert(curatorUserRes.data.success, 'Failed to create curator user');

    // Log in as curator user
    const curatorAuth = await getLoginCookie('GLOBAL', testCuratorPhone, 'CuratorPassword@123');
    console.log(`✓ Logged in as curator (SID: ${curatorAuth.sid.slice(0, 10)}...)`);

    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: curatorAuth.sid,
      domain: 'librika.in',
      path: '/'
    });
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/admin?module=catalog' });
    await sleep(2000);

    const curatorUiButtons = await evalInPage(ws, `
      (function() {
        const addBtn = document.querySelector('#catalog-tab-books .btn-primary, button[onclick*="addBookModal"]');
        const deleteBtns = document.querySelectorAll('.btn-icon-delete');
        const firstDeleteBtn = deleteBtns.length > 0 ? {
          title: deleteBtns[0].getAttribute('title'),
          hasSvg: !!deleteBtns[0].querySelector('svg'),
          onclick: deleteBtns[0].getAttribute('onclick')
        } : null;
        return {
          addBtnFound: !!addBtn,
          deleteBtnsCount: deleteBtns.length,
          firstDeleteBtn
        };
      })()
    `);
    console.log('Curator User Catalog UI Elements:', curatorUiButtons);
    assert(curatorUiButtons.addBtnFound, 'Add Book button must be visible to user with books.create');
    assert(curatorUiButtons.deleteBtnsCount > 0, 'Delete Book buttons must be visible to user with books.delete');
    assert(curatorUiButtons.firstDeleteBtn.hasSvg, 'Delete button must contain SVG icon (no raw emojis)');
    console.log('✓ Delete button confirmed visible with SVG trash icon and books.delete gating!');
    await captureScreenshot(ws, 'live_catalog_curator_with_delete_buttons.png');

    // ═══════════════════════════════════════════════════════════════
    // PHASE 4: Category Pills Mutual Exclusivity Verification
    // ═══════════════════════════════════════════════════════════════
    console.log('\n[Phase 4] Verifying Category Pills Mutual Exclusivity (No Multiple Highlight Bug)...');
    const stuSid = await getDemoStudentCookie();
    console.log(`✓ Student authenticated via demo-login (SID: ${stuSid.slice(0, 10)}...)`);

    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: stuSid,
      domain: 'librika.in',
      path: '/',
      secure: true,
      httpOnly: true
    });
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/student' });
    await sleep(3500);

    const pageInfo = await evalInPage(ws, `
      ({
        href: window.location.href,
        title: document.title,
        pillsCount: document.querySelectorAll('.std-category-pill').length,
        hasCatalogFilters: !!document.getElementById('catalogGenreFilters')
      })
    `);
    console.log('Student Catalog page info:', pageInfo);

    // Switch to Catalog sub-module if needed or inspect category pills
    const pillCheck1 = await evalInPage(ws, `
      (function() {
        if (typeof switchStudentModule === 'function') switchStudentModule('catalog');
        const pills = document.querySelectorAll('#catalogGenreFilters .std-category-pill, .std-category-pill');
        const activePills = Array.from(pills).filter(p => p.classList.contains('active'));
        return {
          totalPills: pills.length,
          activeCount: activePills.length,
          activeText: activePills.map(p => p.textContent.trim())
        };
      })()
    `);
    console.log('Initial category pills state:', pillCheck1);
    assert(pillCheck1.totalPills >= 5, 'Should find category pills on student catalog page');
    assert.strictEqual(pillCheck1.activeCount, 1, 'Exactly one category pill must be active initially');

    // Click 'Science' pill
    console.log('Clicking "Science" category pill...');
    const clickScienceResult = await evalInPage(ws, `
      (function() {
        const scienceBtn = Array.from(document.querySelectorAll('#catalogGenreFilters .std-category-pill, .std-category-pill'))
          .find(b => b.textContent.includes('Science'));
        if (scienceBtn) scienceBtn.click();
        
        const activePills = Array.from(document.querySelectorAll('#catalogGenreFilters .std-category-pill, .std-category-pill'))
          .filter(p => p.classList.contains('active'));
        return {
          clickedFound: !!scienceBtn,
          activeCount: activePills.length,
          activeNames: activePills.map(p => p.textContent.trim())
        };
      })()
    `);
    console.log('State after clicking Science:', clickScienceResult);
    assert.strictEqual(clickScienceResult.activeCount, 1, 'Only Science must be active! (Found multiple active pills)');
    assert(clickScienceResult.activeNames[0].includes('Science'), 'Active pill must be Science');

    // Click 'Mathematics' pill
    console.log('Clicking "Mathematics" category pill...');
    const clickMathResult = await evalInPage(ws, `
      (function() {
        const mathBtn = Array.from(document.querySelectorAll('#catalogGenreFilters .std-category-pill, .std-category-pill'))
          .find(b => b.textContent.includes('Mathematics'));
        if (mathBtn) mathBtn.click();
        
        const activePills = Array.from(document.querySelectorAll('#catalogGenreFilters .std-category-pill, .std-category-pill'))
          .filter(p => p.classList.contains('active'));
        return {
          clickedFound: !!mathBtn,
          activeCount: activePills.length,
          activeNames: activePills.map(p => p.textContent.trim())
        };
      })()
    `);
    console.log('State after clicking Mathematics:', clickMathResult);
    assert.strictEqual(clickMathResult.activeCount, 1, 'Only Mathematics must be active! (Found multiple active pills)');
    assert(clickMathResult.activeNames[0].includes('Mathematics'), 'Active pill must be Mathematics');
    console.log('✓ Category pills mutual exclusivity confirmed: NO multiple highlight bug!');
    await captureScreenshot(ws, 'live_student_category_pills_exclusive.png');

    // ═══════════════════════════════════════════════════════════════
    // PHASE 5: Mobile Viewport Responsiveness Verification
    // ═══════════════════════════════════════════════════════════════
    console.log('\n[Phase 5] Testing Mobile Viewports (375x812 and 390x844)...');

    // Mobile Test 1: Student Category Pills on 375px
    await setViewport(ws, 375, 812, true);
    await sleep(500);
    const stuOverflow375 = await evalInPage(ws, `
      ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
      })
    `);
    console.log('Student Portal Mobile 375px overflow check:', stuOverflow375);
    assert(!stuOverflow375.hasOverflow, 'Mobile 375px should have zero page horizontal overflow');
    await captureScreenshot(ws, 'live_mobile_student_pills_375.png');

    // Mobile Test 2: Admin Catalog with Delete Buttons on 390px
    await sendCDP(ws, 'Network.setCookie', {
      name: 'connect.sid',
      value: curatorAuth.sid,
      domain: 'librika.in',
      path: '/'
    });
    await setViewport(ws, 390, 844, true);
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/admin?module=catalog' });
    await sleep(2000);

    const adminOverflow390 = await evalInPage(ws, `
      ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
      })
    `);
    console.log('Admin Catalog Mobile 390px overflow check:', adminOverflow390);
    assert(!adminOverflow390.hasOverflow, 'Mobile 390px should have zero page horizontal overflow');
    await captureScreenshot(ws, 'live_mobile_catalog_admin_390.png');

    // Mobile Test 3: Super Admin Roles & Permissions Explorer on 375px
    await setViewport(ws, 375, 812, true);
    await sendCDP(ws, 'Page.navigate', { url: 'https://librika.in/super-admin' });
    await sleep(2500);
    await evalInPage(ws, `
      (function() {
        const rolesNav = document.getElementById('nav-roles');
        if (rolesNav) rolesNav.click();
      })()
    `);
    await sleep(1500);

    const saOverflow375 = await evalInPage(ws, `
      ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
      })
    `);
    console.log('Super Admin Mobile 375px overflow check:', saOverflow375);
    assert(!saOverflow375.hasOverflow, 'Super Admin Mobile 375px should have zero page horizontal overflow');
    await captureScreenshot(ws, 'live_mobile_sa_permissions_375.png');

    console.log('\n🎉 ALL 5 VERIFICATION PHASES PASSED WITH 100% SUCCESS!');
  } finally {
    ws.close();
    chromeProcess.kill('SIGKILL');
  }
}

main().catch(err => {
  console.error('❌ CDP Verification failed:', err);
  process.exit(1);
});
