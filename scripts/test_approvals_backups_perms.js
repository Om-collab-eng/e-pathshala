/**
 * scripts/test_approvals_backups_perms.js
 * 
 * Comprehensive local test suite for:
 * 1. Roles perm_count / permission_count resolution
 * 2. Database Backup & Restore (Rewind verification)
 * 3. Action Approvals table & workflow
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const db = require('../db');
const { getAllRoles, getUserEffectivePermissions } = require('../services/rbacService');
const backupEngine = require('../services/backupEngine');
const { initActionApprovalsTable } = require('../db/initActionApprovalsTable');

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  TESTING ROLES PERMS, BACKUP REWIND & ACTION APPROVALS');
  console.log('═══════════════════════════════════════════════════════════════\n');

  let passed = 0;
  let failed = 0;

  function check(name, cond, msg = '') {
    if (cond) {
      console.log(`  ✓ [PASS] ${name}`);
      passed++;
    } else {
      console.error(`  ✗ [FAIL] ${name}: ${msg}`);
      failed++;
    }
  }

  // ── TEST 1: Role Permissions Count Resolution ──────────────────────────────
  console.log('[TEST 1] Testing Roles perm_count and permission_count resolution...');
  const roles = await getAllRoles();
  check('Roles array returned', Array.isArray(roles) && roles.length > 0);

  const saRole = roles.find(r => r.slug === 'super_admin');
  check('Super Admin role exists', !!saRole);
  check('Super Admin perm_count > 0', saRole && (saRole.perm_count > 0 || saRole.permission_count > 0), `Count: ${saRole?.perm_count}`);
  check('Super Admin permission_count alias defined', saRole && saRole.permission_count === saRole.perm_count);

  const libRole = roles.find(r => r.slug === 'librarian');
  check('Librarian role has positive permissions count', libRole && (libRole.permission_count || libRole.perm_count) > 0, `Count: ${libRole?.permission_count}`);

  // ── TEST 2: Action Approvals Table & API ────────────────────────────────────
  console.log('\n[TEST 2] Testing Action Approvals table and workflow...');
  await initActionApprovalsTable();

  // Insert a test action approval request
  const insRes = await db.query(`
    INSERT INTO action_approvals (action_type, target_title, requester_id, requester_name, requester_role, payload, reason, status)
    VALUES ('add_slang', 'test_slang_word', '999', 'Test Moderator', 'moderator', '{"word":"test_slang_word","category":"abusive","severity":"high"}', 'Need word blocked', 'pending')
  `);

  const fetchRes = await db.query("SELECT * FROM action_approvals WHERE target_title = 'test_slang_word' AND status = 'pending'");
  check('Action approval inserted with pending status', fetchRes.rows && fetchRes.rows.length > 0);

  const approvalItem = fetchRes.rows[0];
  check('Requester details preserved', approvalItem && approvalItem.requester_name === 'Test Moderator');

  // Simulate approval resolution
  await db.query("UPDATE action_approvals SET status = 'approved', reviewed_by = 'Super Admin' WHERE id = $1", [approvalItem.id]);
  const resolvedRes = await db.query("SELECT status, reviewed_by FROM action_approvals WHERE id = $1", [approvalItem.id]);
  check('Action approval updated to approved', resolvedRes.rows[0]?.status === 'approved');
  check('Reviewed by Super Admin recorded', resolvedRes.rows[0]?.reviewed_by === 'Super Admin');

  // Clean up test approval
  await db.query("DELETE FROM action_approvals WHERE id = $1", [approvalItem.id]);

  // ── TEST 3: Database Backup Creation & Rewind / Restore ─────────────────────
  console.log('\n[TEST 3] Testing Database Backup Creation & Rewind / Restore...');
  const backupRes = await backupEngine.createEncryptedBackup({
    scope: 'all_schools',
    target: 'database_only',
    createdBy: 'test_runner'
  });

  check('Backup created successfully', backupRes && backupRes.success === true);
  check('Backup file exists on disk', fs.existsSync(backupRes.filePath));
  check('Backup size > 0', backupRes.size_bytes > 0);

  // Inspect the created backup
  const inspectRes = backupEngine.inspectBackupFile(backupRes.filePath, { decryptData: true });
  check('Backup container has valid signature', inspectRes.valid_signature === true);
  check('Backup total records count verified', inspectRes.metadata && inspectRes.metadata.total_records > 0, `Records: ${inspectRes.metadata?.total_records}`);
  check('Tables bundle includes core tables', inspectRes.decrypted_bundle && Object.keys(inspectRes.decrypted_bundle.table_counts).length > 5);

  // Perform rewind / restore
  console.log('  Executing rewind/restore from created snapshot...');
  const restoreRes = await backupEngine.restoreEncryptedBackup(backupRes.filePath, {
    confirm: true
  });

  check('Restore executed successfully', restoreRes && restoreRes.success === true);
  check('Restored table counts recorded', restoreRes.restored_table_counts && typeof restoreRes.restored_table_counts === 'object');

  // Clean up created test backup file
  try {
    fs.unlinkSync(backupRes.filePath);
    console.log('  ✓ Cleaned up temporary test backup archive');
  } catch (e) {}

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log(`  TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('═══════════════════════════════════════════════════════════════');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().then(() => process.exit(0)).catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
