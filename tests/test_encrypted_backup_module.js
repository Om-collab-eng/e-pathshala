/**
 * Comprehensive Automated Test Suite:
 * Visual Encrypted Backup & Restore Module, Scheduler, and Forensic Auditing
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const backupEngine = require('../services/backupEngine');
const { getRecentLogs, logSecurityIncident } = require('../services/securityIncidentLogger');

const BASE_URL = process.env.TEST_URL || 'http://localhost:5001';

console.log('═════════════════════════════════════════════════════════════════════');
console.log('  TEST SUITE: ENCRYPTED BACKUP & RESTORE MODULE, SCHEDULER & CLI');
console.log(`  Target URL: ${BASE_URL}`);
console.log('═════════════════════════════════════════════════════════════════════\n');

async function runTests() {
  let passed = 0;
  let failed = 0;

  function record(title, ok, detail = '') {
    if (ok) {
      console.log(`  ✅ [PASS] ${title}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${title} -> ${detail}`);
      failed++;
    }
  }

  // ──────────────────────────────────────────────────────────────────
  // TEST GROUP 1: BACKUP ENGINE CORE & ENCRYPTION
  // ──────────────────────────────────────────────────────────────────
  console.log('\n--- Group 1: Backup Engine Core & Authenticated AES-256-GCM ---');
  let globalBackup = null;
  let scopedBackup = null;

  try {
    globalBackup = await backupEngine.createEncryptedBackup({
      scope: 'all_schools',
      target: 'database_only',
      createdBy: 'test_runner'
    });
    record('Create All-Schools Encrypted Backup', globalBackup.success && fs.existsSync(globalBackup.filePath), `File: ${globalBackup.filename}`);
  } catch (e) {
    record('Create All-Schools Encrypted Backup', false, e.message);
  }

  try {
    scopedBackup = await backupEngine.createEncryptedBackup({
      scope: 'single_school',
      schoolCode: 'VBPGZ',
      target: 'database_only',
      passphrase: 'custom_test_passphrase_2026',
      createdBy: 'test_runner'
    });
    record('Create Single-School Scoped Encrypted Backup', scopedBackup.success && fs.existsSync(scopedBackup.filePath), `File: ${scopedBackup.filename}`);
  } catch (e) {
    record('Create Single-School Scoped Encrypted Backup', false, e.message);
  }

  // ──────────────────────────────────────────────────────────────────
  // TEST GROUP 2: CONTAINER INSPECTION & TAMPER RESISTANCE
  // ──────────────────────────────────────────────────────────────────
  console.log('\n--- Group 2: Container Inspection & Tamper Detection ---');

  try {
    const inspected = backupEngine.inspectBackupFile(globalBackup.filePath);
    record('Header Inspection Valid Signature (LIBRIKA_ENC_V1)', inspected.valid_signature === true);
    record('Metadata Reflects Scope & Record Counts', inspected.metadata.scope === 'all_schools' && inspected.metadata.total_records > 0, `Records: ${inspected.metadata.total_records}`);
    record('SHA-256 Checksum Embedded in Container', typeof inspected.metadata.sha256_checksum === 'string' && inspected.metadata.sha256_checksum.length === 64);
  } catch (e) {
    record('Header Inspection', false, e.message);
  }

  try {
    const inspectedScoped = backupEngine.inspectBackupFile(scopedBackup.filePath);
    record('Scoped Backup Header Contains school_code', inspectedScoped.metadata.scope === 'single_school' && inspectedScoped.metadata.school_code === 'VBPGZ');
  } catch (e) {
    record('Scoped Backup Header', false, e.message);
  }

  // Tamper Test: Corrupting 1 byte in container
  try {
    const tamperedPath = path.join(backupEngine.BACKUP_DIR, 'tampered_test.enc');
    const originalBuf = fs.readFileSync(scopedBackup.filePath);
    const corruptedBuf = Buffer.from(originalBuf);
    corruptedBuf[corruptedBuf.length - 10] ^= 0xFF; // Flip bits
    fs.writeFileSync(tamperedPath, corruptedBuf);

    let failedAsExpected = false;
    try {
      backupEngine.inspectBackupFile(tamperedPath, { passphrase: 'custom_test_passphrase_2026', decryptData: true });
    } catch (err) {
      failedAsExpected = true;
    }
    fs.unlinkSync(tamperedPath);
    record('Tamper Resistance: Bit-Flipping Triggers Decryption Failure', failedAsExpected);
  } catch (e) {
    record('Tamper Resistance', false, e.message);
  }

  // ──────────────────────────────────────────────────────────────────
  // TEST GROUP 3: OFFLINE DECRYPTION & FORENSIC EXTRACTION
  // ──────────────────────────────────────────────────────────────────
  console.log('\n--- Group 3: Offline Forensic Extraction CLI Utility ---');
  const auditOutDir = path.join(__dirname, '../data/backups/test_audit_extraction');
  try {
    const extractRes = backupEngine.decryptBackupToDirectory(scopedBackup.filePath, auditOutDir, 'custom_test_passphrase_2026');
    record('Extract Backup to JSON Directory', fs.existsSync(extractRes.dbDumpPath));

    const dumpedData = JSON.parse(fs.readFileSync(extractRes.dbDumpPath, 'utf8'));
    record('Dumped Dataset Contains Tables and Rows', typeof dumpedData.tables === 'object' && Object.keys(dumpedData.tables).length > 0);
    record('Scoped School users count verified', dumpedData.table_counts.users >= 0);

    // Clean up test audit extraction
    fs.rmSync(auditOutDir, { recursive: true, force: true });
  } catch (e) {
    record('Offline Forensic Extraction', false, e.message);
  }

  // ──────────────────────────────────────────────────────────────────
  // TEST GROUP 4: RESTORATION ENGINE
  // ──────────────────────────────────────────────────────────────────
  console.log('\n--- Group 4: Safe Restoration Engine ---');
  try {
    let unconfirmedFailed = false;
    try {
      await backupEngine.restoreEncryptedBackup(scopedBackup.filePath, { passphrase: 'custom_test_passphrase_2026', confirm: false });
    } catch (e) {
      unconfirmedFailed = true;
    }
    record('Unconfirmed Restoration Aborted (Safety Gate)', unconfirmedFailed);

    const restoreRes = await backupEngine.restoreEncryptedBackup(scopedBackup.filePath, { passphrase: 'custom_test_passphrase_2026', confirm: true });
    record('Confirmed Restoration Successfully Re-inserts Scoped Records', restoreRes.success === true && restoreRes.school_code === 'VBPGZ');
  } catch (e) {
    record('Safe Restoration Engine', false, e.message);
  }

  // ──────────────────────────────────────────────────────────────────
  // TEST GROUP 5: HTTP API ENDPOINTS
  // ──────────────────────────────────────────────────────────────────
  console.log('\n--- Group 5: HTTP Endpoints & Live Telemetry ---');

  function makeRequest(path, options = {}) {
    return new Promise((resolve, reject) => {
      const url = new URL(path, BASE_URL);
      const isHttps = url.protocol === 'https:';
      const lib = isHttps ? https : http;

      const reqOpts = {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: url.pathname + url.search,
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-audit-key': process.env.SESSION_SECRET || 'librika_master_encrypted_vault_key_2026',
          ...(options.headers || {})
        },
        timeout: 6000
      };

      const req = lib.request(reqOpts, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(body); } catch (e) {}
          resolve({ status: res.statusCode, headers: res.headers, body, json });
        });
      });

      req.on('error', reject);
      req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });

      if (options.body) {
        req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
      }
      req.end();
    });
  }

  try {
    const listRes = await makeRequest('/super-admin/backups');
    record('GET /super-admin/backups returns 200 with list', listRes.status === 200 && Array.isArray(listRes.json?.backups));
    if (listRes.json?.backups?.length > 0) {
      const b0 = listRes.json.backups[0];
      record('Backup item contains scope, target, is_encrypted metadata', b0.is_encrypted === true && typeof b0.scope === 'string');
    }
  } catch (e) {
    record('GET /super-admin/backups', false, e.message);
  }

  try {
    const schoolsRes = await makeRequest('/super-admin/api/schools-list');
    record('GET /super-admin/api/schools-list returns distinct schools', schoolsRes.status === 200 && Array.isArray(schoolsRes.json?.schools));
  } catch (e) {
    record('GET /super-admin/api/schools-list', false, e.message);
  }

  try {
    const telemetryRes = await makeRequest('/super-admin/api/security-telemetry?limit=10');
    record('GET /super-admin/api/security-telemetry returns live incidents', telemetryRes.status === 200 && Array.isArray(telemetryRes.json?.telemetry?.incidents));
  } catch (e) {
    record('GET /super-admin/api/security-telemetry', false, e.message);
  }

  try {
    const schedRes = await makeRequest('/super-admin/backup-schedules');
    record('GET /super-admin/backup-schedules returns schedules', schedRes.status === 200 && Array.isArray(schedRes.json?.schedules));
  } catch (e) {
    record('GET /super-admin/backup-schedules', false, e.message);
  }

  // ──────────────────────────────────────────────────────────────────
  // SUMMARY
  // ──────────────────────────────────────────────────────────────────
  console.log('\n═════════════════════════════════════════════════════════════════════');
  console.log(`  RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log('═════════════════════════════════════════════════════════════════════\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
