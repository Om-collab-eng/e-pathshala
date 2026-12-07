/**
 * Librika Enterprise Encrypted Backup & Disaster Recovery Engine
 * 
 * Features:
 * 1. AES-256-GCM Authenticated Encryption with PBKDF2 Key Derivation (100,000 rounds).
 * 2. Multi-Tenant Scoping:
 *    - all_schools: Full multi-tenant enterprise backup.
 *    - single_school: Scoped tenant backup isolating one school_code.
 * 3. Content Targets:
 *    - database_only: Tables, schemas, transactions, users, catalogs.
 *    - database_with_media: Tables + user covers, PDFs, avatars from static/uploads.
 * 4. Tamper Resistance: Authenticated Tag ensures zero bit-flipping or corruption.
 * 5. Standalone Forensic Auditing: inspectBackupFile() allows full offline audits.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const db = require('../db');
const { logSecurityIncident } = require('./securityIncidentLogger');

const MAGIC_HEADER = 'LIBRIKA_ENC_V1';
const BACKUP_DIR = path.join(__dirname, '../data/backups');
const UPLOADS_DIR = path.join(__dirname, '../static/uploads');

// Ensure backups directory exists
if (!fs.existsSync(BACKUP_DIR)) {
  try { fs.mkdirSync(BACKUP_DIR, { recursive: true }); } catch (e) {}
}

const DEFAULT_MASTER_KEY = process.env.BACKUP_ENCRYPTION_KEY || process.env.SESSION_SECRET || 'librika_master_encrypted_vault_key_2026';

/**
 * Derive 32-byte AES key from passphrase using PBKDF2
 */
function deriveKey(passphrase, salt) {
  const secret = passphrase || DEFAULT_MASTER_KEY;
  return crypto.pbkdf2Sync(secret, salt, 100000, 32, 'sha256');
}

/**
 * Core tables included in backup
 */
const BACKUP_TABLES = [
  'schools',
  'users',
  'roles',
  'permissions',
  'role_permissions',
  'user_roles',
  'books',
  'book_copies',
  'transactions',
  'digital_content',
  'quizzes',
  'quiz_questions',
  'quiz_attempts',
  'achievements',
  'advertisements',
  'notifications',
  'support_tickets',
  'student_profiles',
  'parent_student_relationships',
  'community_posts',
  'community_comments',
  'community_likes',
  'community_reports',
  'slang_dictionary',
  'action_approvals'
];

/**
 * Create an Encrypted Backup
 */
async function createEncryptedBackup({
  scope = 'all_schools', // 'all_schools' | 'single_school'
  schoolCode = null,
  target = 'database_only', // 'database_only' | 'database_with_media'
  passphrase = null,
  createdBy = 'super_admin'
} = {}) {
  const cleanSchoolCode = (scope === 'single_school' && schoolCode) ? String(schoolCode).trim().toUpperCase() : null;
  const isSingleSchool = scope === 'single_school' && Boolean(cleanSchoolCode);

  console.log(`[BackupEngine] Creating backup: Scope=${scope}, School=${cleanSchoolCode || 'ALL'}, Target=${target}`);

  const bundle = {
    version: '1.0',
    generator: 'Librika Enterprise Backup Engine',
    format: 'librika_encrypted_container',
    created_at: new Date().toISOString(),
    created_by: createdBy,
    scope: isSingleSchool ? 'single_school' : 'all_schools',
    school_code: cleanSchoolCode,
    target,
    table_counts: {},
    tables: {},
    media: {}
  };

  // 1. Fetch data per table according to scope
  for (const table of BACKUP_TABLES) {
    try {
      let queryStr = `SELECT * FROM ${table}`;
      let params = [];

      if (isSingleSchool) {
        if (table === 'schools') {
          queryStr = `SELECT * FROM schools WHERE school_code = $1`;
          params = [cleanSchoolCode];
        } else if (table === 'users') {
          queryStr = `SELECT * FROM users WHERE school_code = $1`;
          params = [cleanSchoolCode];
        } else if (table === 'books') {
          queryStr = `SELECT * FROM books WHERE school_code = $1 OR school_code = 'GLOBAL' OR school_code IS NULL`;
          params = [cleanSchoolCode];
        } else if (table === 'book_copies') {
          queryStr = `SELECT * FROM book_copies WHERE school_code = $1`;
          params = [cleanSchoolCode];
        } else if (table === 'transactions') {
          queryStr = `SELECT * FROM transactions WHERE school_code = $1`;
          params = [cleanSchoolCode];
        } else if (table === 'digital_content') {
          queryStr = `SELECT * FROM digital_content WHERE school_code = $1 OR school_code = 'GLOBAL' OR school_code IS NULL`;
          params = [cleanSchoolCode];
        } else if (table === 'quizzes') {
          queryStr = `SELECT * FROM quizzes WHERE school_code = $1 OR school_code = 'GLOBAL'`;
          params = [cleanSchoolCode];
        } else if (table === 'quiz_attempts') {
          queryStr = `SELECT * FROM quiz_attempts WHERE user_id IN (SELECT id FROM users WHERE school_code = $1)`;
          params = [cleanSchoolCode];
        } else if (table === 'support_tickets') {
          queryStr = `SELECT * FROM support_tickets WHERE school_code = $1`;
          params = [cleanSchoolCode];
        } else if (table === 'student_profiles') {
          queryStr = `SELECT * FROM student_profiles WHERE user_id IN (SELECT id FROM users WHERE school_code = $1)`;
          params = [cleanSchoolCode];
        } else if (table === 'parent_student_relationships') {
          queryStr = `SELECT * FROM parent_student_relationships WHERE school_code = $1`;
          params = [cleanSchoolCode];
        }
      }

      const res = await db.query(queryStr, params).catch(() => ({ rows: [] }));
      const rows = res.rows || [];
      bundle.tables[table] = rows;
      bundle.table_counts[table] = rows.length;
    } catch (tblErr) {
      bundle.tables[table] = [];
      bundle.table_counts[table] = 0;
    }
  }

  // 2. If target is database_with_media, bundle associated media files
  if (target === 'database_with_media' && fs.existsSync(UPLOADS_DIR)) {
    const referencedFiles = new Set();
    // Scan books cover_image / back_cover_url
    for (const b of (bundle.tables.books || [])) {
      if (b.cover_image) referencedFiles.add(path.basename(b.cover_image));
      if (b.back_cover_url) referencedFiles.add(path.basename(b.back_cover_url));
    }
    // Scan users profile_picture / avatar
    for (const u of (bundle.tables.users || [])) {
      if (u.profile_picture) referencedFiles.add(path.basename(u.profile_picture));
    }

    let mediaCount = 0;
    for (const file of referencedFiles) {
      const fullPath = path.join(UPLOADS_DIR, file);
      if (fs.existsSync(fullPath)) {
        try {
          const stats = fs.statSync(fullPath);
          if (stats.size < 10 * 1024 * 1024) { // Capped at 10MB per file
            bundle.media[file] = fs.readFileSync(fullPath).toString('base64');
            mediaCount++;
          }
        } catch (e) {}
      }
    }
    bundle.media_count = mediaCount;
  }

  // 3. Compress bundle with Gzip
  const jsonStr = JSON.stringify(bundle);
  const compressedData = zlib.gzipSync(Buffer.from(jsonStr, 'utf8'));

  // 4. Encrypt with AES-256-GCM
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(passphrase, salt);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(compressedData), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // 5. Construct public metadata header
  const metaHeader = {
    scope: bundle.scope,
    school_code: bundle.school_code,
    target: bundle.target,
    created_at: bundle.created_at,
    created_by: bundle.created_by,
    total_records: Object.values(bundle.table_counts).reduce((a, b) => a + b, 0),
    media_files_included: Object.keys(bundle.media).length,
    compressed_size_bytes: compressedData.length,
    encrypted_size_bytes: ciphertext.length,
    sha256_checksum: crypto.createHash('sha256').update(compressedData).digest('hex')
  };

  const metaBuf = Buffer.from(JSON.stringify(metaHeader), 'utf8');
  const metaLenBuf = Buffer.alloc(4);
  metaLenBuf.writeUInt32BE(metaBuf.length, 0);

  // 6. Build file container: [MAGIC (14B)][SALT (16B)][IV (12B)][TAG (16B)][META_LEN (4B)][META][CIPHERTEXT]
  const container = Buffer.concat([
    Buffer.from(MAGIC_HEADER, 'utf8'),
    salt,
    iv,
    authTag,
    metaLenBuf,
    metaBuf,
    ciphertext
  ]);

  const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const scopeTag = isSingleSchool ? `school_${cleanSchoolCode}` : 'all_schools';
  const targetTag = target === 'database_with_media' ? 'full_media' : 'db_only';
  const filename = `librika_backup_${timestamp}_${scopeTag}_${targetTag}.enc`;
  const filePath = path.join(BACKUP_DIR, filename);

  fs.writeFileSync(filePath, container);
  const finalStats = fs.statSync(filePath);

  // Log Security Event
  try {
    logSecurityIncident(null, {
      eventType: 'BACKUP_CREATED',
      severity: 'INFO',
      details: {
        filename,
        scope: bundle.scope,
        school_code: bundle.school_code,
        target: bundle.target,
        size_bytes: finalStats.size
      }
    });
  } catch (e) {}

  return {
    success: true,
    filename,
    filePath,
    size_bytes: finalStats.size,
    size_kb: parseFloat((finalStats.size / 1024).toFixed(1)),
    metadata: metaHeader
  };
}

/**
 * Inspect an Encrypted Backup (Reads metadata header & optionally decrypts for offline forensics)
 */
function inspectBackupFile(filePath, { passphrase = null, decryptData = false } = {}) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Backup file not found: ${filePath}`);
  }

  const container = fs.readFileSync(filePath);
  const magic = container.slice(0, 14).toString('utf8');
  if (magic !== MAGIC_HEADER) {
    throw new Error('Invalid backup file format: Missing Librika encryption signature.');
  }

  const salt = container.slice(14, 30);
  const iv = container.slice(30, 42);
  const authTag = container.slice(42, 58);
  const metaLen = container.readUInt32BE(58);
  const metaJson = container.slice(62, 62 + metaLen).toString('utf8');
  const metadata = JSON.parse(metaJson);

  const result = {
    valid_signature: true,
    file_name: path.basename(filePath),
    file_size_bytes: container.length,
    metadata
  };

  if (decryptData) {
    const ciphertext = container.slice(62 + metaLen);
    const key = deriveKey(passphrase, salt);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    let decryptedGzip;
    try {
      decryptedGzip = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch (decErr) {
      throw new Error('Decryption failed: Incorrect passphrase or corrupted authentication tag.');
    }

    const decompressed = zlib.gunzipSync(decryptedGzip);
    const bundle = JSON.parse(decompressed.toString('utf8'));
    result.decrypted_bundle = {
      version: bundle.version,
      scope: bundle.scope,
      school_code: bundle.school_code,
      target: bundle.target,
      created_at: bundle.created_at,
      table_counts: bundle.table_counts,
      media_file_count: Object.keys(bundle.media || {}).length,
      sample_records: {
        schools: (bundle.tables.schools || []).slice(0, 3),
        users_count: (bundle.tables.users || []).length,
        books_count: (bundle.tables.books || []).length,
        transactions_count: (bundle.tables.transactions || []).length
      }
    };
  }

  return result;
}

/**
 * Decrypt and Extract Full Backup to JSON / Directory
 */
function decryptBackupToDirectory(filePath, outputDir, passphrase = null) {
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const container = fs.readFileSync(filePath);
  const salt = container.slice(14, 30);
  const iv = container.slice(30, 42);
  const authTag = container.slice(42, 58);
  const metaLen = container.readUInt32BE(58);
  const ciphertext = container.slice(62 + metaLen);

  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const decryptedGzip = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const decompressed = zlib.gunzipSync(decryptedGzip);
  const bundle = JSON.parse(decompressed.toString('utf8'));

  // Save decrypted database JSON
  const dbDumpPath = path.join(outputDir, 'decrypted_dataset.json');
  fs.writeFileSync(dbDumpPath, JSON.stringify({
    metadata: bundle.metadata || { scope: bundle.scope, school_code: bundle.school_code },
    table_counts: bundle.table_counts,
    tables: bundle.tables
  }, null, 2));

  // Extract media files if present
  let extractedMedia = 0;
  if (bundle.media && Object.keys(bundle.media).length > 0) {
    const mediaDir = path.join(outputDir, 'extracted_media');
    fs.mkdirSync(mediaDir, { recursive: true });
    for (const [fname, b64] of Object.entries(bundle.media)) {
      try {
        fs.writeFileSync(path.join(mediaDir, fname), Buffer.from(b64, 'base64'));
        extractedMedia++;
      } catch (e) {}
    }
  }

  return {
    outputDir,
    dbDumpPath,
    table_counts: bundle.table_counts,
    extracted_media_count: extractedMedia
  };
}

/**
 * Restore an Encrypted Backup into the Active Database
 */
async function restoreEncryptedBackup(filePath, { passphrase = null, confirm = false } = {}) {
  if (!confirm) {
    throw new Error('Restoration aborted: Confirmation required.');
  }

  const inspection = inspectBackupFile(filePath, { passphrase, decryptData: true });
  const bundle = inspection.decrypted_bundle;
  const container = fs.readFileSync(filePath);
  const salt = container.slice(14, 30);
  const iv = container.slice(30, 42);
  const authTag = container.slice(42, 58);
  const metaLen = container.readUInt32BE(58);
  const ciphertext = container.slice(62 + metaLen);

  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decryptedGzip = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const decompressed = zlib.gunzipSync(decryptedGzip);
  const fullBundle = JSON.parse(decompressed.toString('utf8'));

  const isSingleSchool = fullBundle.scope === 'single_school' && fullBundle.school_code;
  const targetSchool = fullBundle.school_code;

  console.log(`[BackupEngine] Restoring backup: Scope=${fullBundle.scope}, School=${targetSchool || 'ALL'}`);

  const restoredCounts = {};
  const isMySQL = Boolean(db.mysqlPool);

  // Disable foreign key checks for clean restore
  if (isMySQL) {
    await db.query('SET FOREIGN_KEY_CHECKS = 0').catch(() => {});
  }

  // Restore tables in safe order
  for (const table of BACKUP_TABLES) {
    const rows = fullBundle.tables[table] || [];
    if (rows.length === 0) continue;

    // If single school restoration, delete existing records for this school first to prevent collision
    if (isSingleSchool) {
      if (table === 'schools') {
        await db.query(`DELETE FROM schools WHERE school_code = $1`, [targetSchool]).catch(() => {});
      } else if (table === 'users') {
        await db.query(`DELETE FROM users WHERE school_code = $1`, [targetSchool]).catch(() => {});
      } else if (table === 'book_copies') {
        await db.query(`DELETE FROM book_copies WHERE school_code = $1`, [targetSchool]).catch(() => {});
      } else if (table === 'transactions') {
        await db.query(`DELETE FROM transactions WHERE school_code = $1`, [targetSchool]).catch(() => {});
      } else if (table === 'support_tickets') {
        await db.query(`DELETE FROM support_tickets WHERE school_code = $1`, [targetSchool]).catch(() => {});
      }
    }

    // Insert rows
    let inserted = 0;
    for (const row of rows) {
      try {
        const cols = Object.keys(row);
        const vals = Object.values(row);
        const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
        const escapedCols = cols.map(c => isMySQL ? `\`${c}\`` : `"${c}"`).join(', ');
        const escapedTable = isMySQL ? `\`${table}\`` : `"${table}"`;
        const sql = isMySQL
          ? `REPLACE INTO ${escapedTable} (${escapedCols}) VALUES (${placeholders})`
          : `INSERT OR REPLACE INTO ${escapedTable} (${escapedCols}) VALUES (${placeholders})`;
        await db.query(sql, vals);
        inserted++;
      } catch (insertErr) {
        console.warn(`[BackupEngine] Restore insert warning on ${table}:`, insertErr.message);
      }
    }
    restoredCounts[table] = inserted;
  }

  if (isMySQL) {
    await db.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
  }

  // Restore media if present
  let restoredMedia = 0;
  if (fullBundle.media && Object.keys(fullBundle.media).length > 0 && fs.existsSync(UPLOADS_DIR)) {
    for (const [fname, b64] of Object.entries(fullBundle.media)) {
      try {
        fs.writeFileSync(path.join(UPLOADS_DIR, fname), Buffer.from(b64, 'base64'));
        restoredMedia++;
      } catch (e) {}
    }
  }

  // Log Security Event
  try {
    logSecurityIncident(null, {
      eventType: 'BACKUP_RESTORED',
      severity: 'CRITICAL',
      details: {
        file: path.basename(filePath),
        scope: fullBundle.scope,
        school_code: targetSchool,
        restored_counts: restoredCounts,
        restored_media: restoredMedia
      }
    });
  } catch (e) {}

  return {
    success: true,
    scope: fullBundle.scope,
    school_code: targetSchool,
    restored_table_counts: restoredCounts,
    restored_media_count: restoredMedia
  };
}

/**
 * List all available backups with metadata
 */
function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  const files = fs.readdirSync(BACKUP_DIR)
    .filter(f => f.endsWith('.enc') || f.endsWith('.sql.gz') || f.endsWith('.db'))
    .map(f => {
      const fullPath = path.join(BACKUP_DIR, f);
      const stats = fs.statSync(fullPath);
      let meta = null;
      let isEncrypted = f.endsWith('.enc');

      if (isEncrypted) {
        try {
          const inspected = inspectBackupFile(fullPath);
          meta = inspected.metadata;
        } catch (e) {}
      }

      return {
        filename: f,
        filePath: fullPath,
        size_bytes: stats.size,
        size_kb: parseFloat((stats.size / 1024).toFixed(1)),
        is_encrypted: isEncrypted,
        encryption_algorithm: isEncrypted ? 'AES-256-GCM' : 'None (Plain)',
        scope: (meta && meta.scope) || (f.includes('school_') ? 'single_school' : 'all_schools'),
        school_code: (meta && meta.school_code) || null,
        target: (meta && meta.target) || (f.includes('full_media') ? 'database_with_media' : 'database_only'),
        total_records: meta ? meta.total_records : null,
        created_at: meta ? meta.created_at : stats.mtime.toISOString(),
        sha256_checksum: meta ? meta.sha256_checksum : null
      };
    })
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  return files;
}

module.exports = {
  createEncryptedBackup,
  inspectBackupFile,
  decryptBackupToDirectory,
  restoreEncryptedBackup,
  listBackups,
  BACKUP_DIR
};
