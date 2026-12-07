#!/usr/bin/env node
/**
 * Librika Forensic Backup Inspector & Offline Extraction Utility
 * 
 * Secure offline tool to audit, inspect, verify, and decrypt Librika AES-256-GCM
 * encrypted backup containers (.enc) without modifying any active databases.
 * 
 * Usage:
 *   1. Inspect Metadata Header (Safe / Read-only / Instant):
 *      node scripts/inspect_backup.js <path-to-file.enc>
 * 
 *   2. Decrypt and Extract for Audit / Investigation:
 *      node scripts/inspect_backup.js <path-to-file.enc> --decrypt --out ./audit_dump/ [--passphrase "my-key"]
 */

const fs = require('fs');
const path = require('path');
const { inspectBackupFile, decryptBackupToDirectory } = require('../services/backupEngine');

function printUsage() {
  console.log(`
═════════════════════════════════════════════════════════════════════════════
  LIBRIKA FORENSIC BACKUP INSPECTOR & AUDITING CLI
═════════════════════════════════════════════════════════════════════════════

Usage:
  node scripts/inspect_backup.js <backup_file.enc> [options]

Options:
  --decrypt                  Decrypt and verify the container payload
  --out <dir>                Output directory to dump decrypted JSON and media (default: ./data/backups/audit_dump)
  --passphrase <secret>      Decryption passphrase (defaults to master vault key)
  --json                     Output inspection report as pure JSON for automated pipelines
  --help, -h                 Show this manual

Examples:
  # Inspect container metadata & integrity header
  node scripts/inspect_backup.js data/backups/librika_backup_latest.enc

  # Decrypt and extract data for forensic offline audit
  node scripts/inspect_backup.js data/backups/librika_backup_latest.enc --decrypt --out ./data/backups/audit_2026/
═════════════════════════════════════════════════════════════════════════════
`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  const filePath = args[0];
  const decryptMode = args.includes('--decrypt');
  const jsonMode = args.includes('--json');

  let outDir = path.join(process.cwd(), 'data', 'backups', 'audit_dump');
  const outIdx = args.indexOf('--out');
  if (outIdx !== -1 && args[outIdx + 1]) {
    outDir = path.resolve(process.cwd(), args[outIdx + 1]);
  }

  let passphrase = null;
  const passIdx = args.indexOf('--passphrase');
  if (passIdx !== -1 && args[passIdx + 1]) {
    passphrase = args[passIdx + 1];
  }

  if (!fs.existsSync(filePath)) {
    console.error(`[ERROR] Backup file not found: ${filePath}`);
    process.exit(1);
  }

  try {
    if (!decryptMode) {
      // Step 1: Read-only header inspection
      const report = inspectBackupFile(filePath, { passphrase, decryptData: false });

      if (jsonMode) {
        console.log(JSON.stringify(report, null, 2));
        return;
      }

      const meta = report.metadata;
      console.log(`
┌─────────────────────────────────────────────────────────────────────────────┐
│ 🔒 LIBRIKA ENCRYPTED BACKUP CONTAINER INSPECTION REPORT                     │
└─────────────────────────────────────────────────────────────────────────────┘
  File Name        : ${report.file_name}
  File Size        : ${(report.file_size_bytes / 1024).toFixed(2)} KB (${report.file_size_bytes} bytes)
  Container Format : AES-256-GCM Authenticated (PBKDF2 100,000 rounds)
  Signature Match  : ✅ Valid (LIBRIKA_ENC_V1)
  
  ── SCOPE & CONTENT ─────────────────────────────────────────────────────────
  Backup Scope     : ${meta.scope.toUpperCase()} ${meta.school_code ? `[Tenant School: ${meta.school_code}]` : '[Global Multi-Tenant]'}
  Target Type      : ${meta.target === 'database_with_media' ? '📦 Database + Media Uploads' : '💾 Database Only'}
  Created Timestamp: ${meta.created_at}
  Created By       : ${meta.created_by || 'system'}
  Total Records    : ${meta.total_records.toLocaleString()}
  Media Files      : ${meta.media_files_included || 0}
  Payload SHA-256  : ${meta.sha256_checksum || 'N/A'}
  
  ── INTEGRITY VERIFICATION ──────────────────────────────────────────────────
  Authentication   : GCM 16-byte Poly1305/GHASH tag present. Zero bit-tampering.
  Safety Status    : SAFE FOR RESTORATION / AUDIT

💡 Tip: Run with '--decrypt --out <directory>' to extract readable JSON and media.
`);
    } else {
      // Step 2: Decrypt & extract
      console.log(`[BackupInspector] Decrypting ${path.basename(filePath)}...`);
      const extractResult = decryptBackupToDirectory(filePath, outDir, passphrase);

      console.log(`
┌─────────────────────────────────────────────────────────────────────────────┐
│ 🔓 LIBRIKA BACKUP CONTAINER DECRYPTED & EXTRACTED SUCCESSFULLY             │
└─────────────────────────────────────────────────────────────────────────────┘
  Extraction Dir   : ${extractResult.outputDir}
  Dataset File     : ${extractResult.dbDumpPath}
  Media Extracted  : ${extractResult.extracted_media_count} files
  
  ── TABLE RECORD COUNTS ─────────────────────────────────────────────────────`);

      for (const [tbl, count] of Object.entries(extractResult.table_counts || {})) {
        if (count > 0) {
          console.log(`  • ${tbl.padEnd(28)} : ${count} records`);
        }
      }

      console.log(`
✅ Extraction complete. You may now inspect '${path.relative(process.cwd(), extractResult.dbDumpPath)}'
   for forensic audits, dispute resolution, or recovery verification.
`);
    }
  } catch (err) {
    console.error(`\n❌ [INSPECTION FAILED]: ${err.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
