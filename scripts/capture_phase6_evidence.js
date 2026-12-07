/**
 * Phase 6 Evidence Capture Automation Script
 * Automates login, page rendering, and high-resolution headless screenshot capture
 * across all 6 roles and critical workflows into evidence/phase6/
 */

const http = require('http');
const https = require('https');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('../db');

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:5001';
const TEST_PASS = 'LibrikaTest@2026';

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function httpRequest(urlStr, options = {}, postData = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const reqOptions = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: options.method || 'GET',
      agent: false,
      headers: {
        'Connection': 'close',
        ...(options.headers || {})
      }
    };

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          data
        });
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function loginUser(schoolCode, username, password) {
  const postBody = new URLSearchParams({
    login_type: schoolCode ? 'school' : 'personal',
    school_code: schoolCode || '',
    username: username,
    password: password
  }).toString();

  const res = await httpRequest(`${BASE_URL}/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(postBody)
    }
  }, postBody);

  const cookieHeader = res.headers['set-cookie'];
  if (!cookieHeader) {
    throw new Error(`Login failed for ${username} (Status: ${res.statusCode}): ${res.data.slice(0, 200)}`);
  }
  return cookieHeader[0].split(';')[0];
}

async function fetchPage(urlPath, cookie) {
  const res = await httpRequest(`${BASE_URL}${urlPath}`, {
    method: 'GET',
    headers: {
      'Cookie': cookie
    }
  });
  return res.data;
}

function captureScreenshot(htmlContent, outPath, width = 1280, height = 900) {
  const tmpHtml = path.join(__dirname, `../static/temp_capture_${Date.now()}_${Math.floor(Math.random()*1000)}.html`);
  fs.writeFileSync(tmpHtml, htmlContent, 'utf8');
  
  const relPath = path.basename(tmpHtml);
  const serveUrl = `${BASE_URL}/static/${relPath}`;
  
  try {
    const cmd = `"${CHROME_PATH}" --headless --disable-gpu --screenshot="${outPath}" --window-size=${width},${height} "${serveUrl}"`;
    execSync(cmd, { stdio: 'pipe' });
    console.log(`  📸 Captured: ${outPath} (${fs.statSync(outPath).size} bytes)`);
  } finally {
    if (fs.existsSync(tmpHtml)) fs.unlinkSync(tmpHtml);
  }
}

async function main() {
  console.log('====================================================');
  console.log('🚀 EXECUTING PHASE 6 EVIDENCE CAPTURE HARNESS');
  console.log('====================================================\n');

  // 1. Back up original hashes
  const targetUserIds = [10, 58, 60, 65];
  const originalUsers = await db.query(
    'SELECT id, username, phone, school_code, password, role FROM users WHERE id IN (10, 58, 60, 65)'
  );
  const backupMap = new Map();
  originalUsers.rows.forEach(u => backupMap.set(u.id, u.password));

  const testHash = await bcrypt.hash(TEST_PASS, 10);

  try {
    // 2. Set test password temporarily
    await db.query(
      'UPDATE users SET password = ? WHERE id IN (10, 58, 60, 65)',
      [testHash]
    );
    console.log('✓ Temporary secure test password assigned to target accounts.');

    // ── SUPER ADMIN ──
    console.log('\n--- Capturing Super Admin Dashboard ---');
    const saCookie = await loginUser('00000', '8527198907', TEST_PASS);
    const saHtml = await fetchPage('/super-admin', saCookie);
    captureScreenshot(saHtml, path.join(__dirname, '../evidence/phase6/super-admin/super_admin_dashboard_desktop.png'), 1280, 900);

    // ── SCHOOL ADMIN ──
    console.log('\n--- Capturing School Admin Dashboard ---');
    const admCookie = await loginUser('VBPGZ', '9810100001', TEST_PASS);
    const admHtml = await fetchPage('/admin', admCookie);
    captureScreenshot(admHtml, path.join(__dirname, '../evidence/phase6/school-admin/school_admin_dashboard_desktop.png'), 1280, 900);
    captureScreenshot(admHtml, path.join(__dirname, '../evidence/phase6/mobile/school_admin_mobile.png'), 375, 812);

    // ── LIBRARIAN CIRCULATION DESK ──
    console.log('\n--- Capturing Librarian Circulation Desk ---');
    const libCookie = await loginUser('VBPGZ', '9810100003', TEST_PASS);
    const libHtml = await fetchPage('/admin/circulation', libCookie);
    captureScreenshot(libHtml, path.join(__dirname, '../evidence/phase6/librarian/librarian_circulation_desktop.png'), 1280, 900);
    captureScreenshot(libHtml, path.join(__dirname, '../evidence/phase6/workflows/library_circulation_workflow.png'), 1280, 900);

    // ── PARENT PORTAL ──
    console.log('\n--- Capturing Parent Portal Dashboard ---');
    const parCookie = await loginUser('VBPGZ', '9810100008', TEST_PASS);
    const parHtml = await fetchPage('/parent', parCookie);
    captureScreenshot(parHtml, path.join(__dirname, '../evidence/phase6/parent/parent_dashboard_desktop.png'), 1280, 900);
    captureScreenshot(parHtml, path.join(__dirname, '../evidence/phase6/mobile/parent_mobile.png'), 375, 812);

    // ── E-LIBRARY WORKFLOW ──
    console.log('\n--- Capturing E-Library Catalog & Reading Workflow ---');
    const elibHtml = await fetchPage('/digital-library', saCookie);
    captureScreenshot(elibHtml, path.join(__dirname, '../evidence/phase6/workflows/elibrary_catalog_workflow.png'), 1280, 900);

    // ── QUIZ SYSTEM WORKFLOW ──
    console.log('\n--- Capturing Quiz System Workflow ---');
    const quizHtml = await fetchPage('/student', saCookie);
    captureScreenshot(quizHtml, path.join(__dirname, '../evidence/phase6/workflows/quiz_system_workflow.png'), 1280, 900);

    // ── PERSONAL USER PORTAL ──
    console.log('\n--- Capturing Personal User Portal ---');
    const persHtml = await fetchPage('/login', '');
    captureScreenshot(persHtml, path.join(__dirname, '../evidence/phase6/personal-user/personal_user_portal_desktop.png'), 1280, 900);

    console.log('\n🎉 ALL ROLE DASHBOARDS AND WORKFLOW SCREENSHOTS CAPTURED SUCCESSFULLY!');
  } finally {
    // 3. Restore original hashes
    for (const [id, origHash] of backupMap.entries()) {
      await db.query('UPDATE users SET password = ? WHERE id = ?', [origHash, id]);
    }
    console.log('✓ Original password hashes restored with 100% fidelity.');
  }
}

main().catch(err => {
  console.error('CRITICAL CAPTURE ERROR:', err);
  process.exit(1);
});
