/**
 * Phase 1: Database Hardening Migration Script
 * Targets: library_v3.db
 * 
 * Safely converts 13 tables with "id INTEGER unsigned NOT NULL" to standard SQLite "id INTEGER PRIMARY KEY AUTOINCREMENT"
 * Ensures student_profiles table exists and backfills from student users.
 * Validates integrity, foreign keys, and record preservation.
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, '..', 'library_v3.db');
const backupPath = path.join(__dirname, '..', 'library_v3.db.bak.20261113_205500');

if (!fs.existsSync(backupPath)) {
  console.error('ERROR: Verified backup file not found at:', backupPath);
  process.exit(1);
}

const db = new sqlite3.Database(dbPath);

const tablesToMigrate = [
  {
    name: 'meeting_participants',
    createSql: `CREATE TABLE _new_meeting_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id INTEGER unsigned NOT NULL,
      meeting_uid varchar(30) DEFAULT NULL,
      user_id INTEGER unsigned NOT NULL,
      user_uid varchar(30) DEFAULT NULL,
      user_name varchar(255) DEFAULT NULL,
      role varchar(20) DEFAULT 'participant',
      invitation_status varchar(20) DEFAULT 'pending',
      invited_at TEXT DEFAULT CURRENT_TIMESTAMP,
      responded_at TEXT DEFAULT NULL
    );`
  },
  {
    name: 'meeting_sessions',
    createSql: `CREATE TABLE _new_meeting_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id INTEGER unsigned NOT NULL,
      meeting_uid varchar(30) DEFAULT NULL,
      user_id INTEGER unsigned NOT NULL,
      user_name varchar(255) DEFAULT NULL,
      user_role varchar(50) DEFAULT 'participant',
      session_token varchar(64) DEFAULT NULL,
      joined_at TEXT NOT NULL,
      left_at TEXT DEFAULT NULL,
      duration_seconds INTEGER DEFAULT 0,
      last_heartbeat_at TEXT DEFAULT NULL,
      join_method varchar(20) DEFAULT 'direct',
      device_info varchar(255) DEFAULT NULL
    );`
  },
  {
    name: 'meeting_join_requests',
    createSql: `CREATE TABLE _new_meeting_join_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id INTEGER unsigned NOT NULL,
      meeting_uid varchar(30) DEFAULT NULL,
      user_id INTEGER unsigned NOT NULL,
      user_name varchar(255) DEFAULT NULL,
      user_role varchar(50) DEFAULT NULL,
      status varchar(20) DEFAULT 'pending',
      requested_at TEXT DEFAULT CURRENT_TIMESTAMP,
      decided_at TEXT DEFAULT NULL,
      decided_by INTEGER unsigned DEFAULT NULL
    );`
  },
  {
    name: 'meeting_recordings',
    createSql: `CREATE TABLE _new_meeting_recordings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      meeting_id INTEGER unsigned NOT NULL,
      meeting_uid varchar(30) DEFAULT NULL,
      recording_url text DEFAULT NULL,
      duration_seconds INTEGER DEFAULT 0,
      file_size_bytes INTEGER DEFAULT 0,
      status varchar(20) DEFAULT 'processing',
      started_at TEXT DEFAULT NULL,
      ended_at TEXT DEFAULT NULL,
      created_at TEXT NULL DEFAULT CURRENT_TIMESTAMP
    );`
  },
  {
    name: 'quiz_attempts',
    createSql: `CREATE TABLE _new_quiz_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id varchar(255) NOT NULL,
      book_id varchar(255) NOT NULL,
      book_type varchar(50) NOT NULL DEFAULT 'physical',
      score decimal(5,2) DEFAULT 0.00,
      passed INTEGER DEFAULT 0,
      attempted_at varchar(100) DEFAULT NULL,
      quiz_id INTEGER DEFAULT NULL,
      total_marks INTEGER DEFAULT 10,
      status varchar(50) DEFAULT 'COMPLETED',
      started_at TEXT DEFAULT NULL,
      completed_at TEXT DEFAULT NULL,
      student_id INTEGER unsigned NOT NULL DEFAULT 0,
      library_type varchar(20) DEFAULT 'OFFLINE',
      digital_content_id INTEGER unsigned DEFAULT NULL,
      attempt_number INTEGER DEFAULT 1,
      percentage decimal(5,2) DEFAULT 0.00,
      time_taken_seconds INTEGER DEFAULT 0,
      points_awarded INT DEFAULT 0,
      is_expired_points TINYINT(1) DEFAULT 0,
      librarian_override TINYINT(1) DEFAULT 0,
      school_code VARCHAR(50) DEFAULT 'DPS123',
      submitted_at DATETIME NULL
    );`
  },
  {
    name: 'quiz_answers',
    createSql: `CREATE TABLE _new_quiz_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attempt_id INTEGER unsigned NOT NULL,
      question_id INTEGER unsigned NOT NULL,
      selected_answer text NOT NULL,
      is_correct INTEGER DEFAULT 0,
      marks_obtained decimal(5,2) DEFAULT 0.00,
      answered_at TEXT DEFAULT CURRENT_TIMESTAMP
    );`
  },
  {
    name: 'loans',
    createSql: `CREATE TABLE _new_loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      book_id INTEGER NOT NULL,
      book_copy_id INTEGER DEFAULT NULL,
      barcode varchar(100) DEFAULT NULL,
      issued_at TEXT NULL DEFAULT CURRENT_TIMESTAMP,
      due_at TEXT NOT NULL,
      returned_at TEXT NULL DEFAULT NULL,
      status varchar(50) DEFAULT 'ACTIVE',
      renewal_count INTEGER DEFAULT 0,
      fine_amount decimal(10,2) DEFAULT 0.00,
      school_code varchar(50) DEFAULT 'DEMO01'
    );`
  },
  {
    name: 'fines',
    createSql: `CREATE TABLE _new_fines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loan_id INTEGER DEFAULT NULL,
      member_id INTEGER NOT NULL,
      amount decimal(10,2) NOT NULL DEFAULT 0.00,
      reason varchar(255) DEFAULT 'Overdue Loan',
      status varchar(50) DEFAULT 'PENDING',
      paid_at TEXT NULL DEFAULT NULL,
      waived_at TEXT NULL DEFAULT NULL,
      school_code varchar(50) DEFAULT 'DEMO01',
      created_at TEXT NULL DEFAULT CURRENT_TIMESTAMP
    );`
  },
  {
    name: 'audit_logs',
    createSql: `CREATE TABLE _new_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER DEFAULT NULL,
      action varchar(100) NOT NULL,
      entity_type varchar(100) DEFAULT NULL,
      entity_id INTEGER DEFAULT NULL,
      description text DEFAULT NULL,
      ip_address varchar(50) DEFAULT NULL,
      school_code varchar(50) DEFAULT 'DEMO01',
      created_at TEXT NULL DEFAULT CURRENT_TIMESTAMP
    );`
  },
  {
    name: 'digital_book_readings',
    createSql: `CREATE TABLE _new_digital_book_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER unsigned NOT NULL,
      content_id INTEGER unsigned NOT NULL,
      school_code varchar(50) DEFAULT 'DPS123',
      started_at TEXT NOT NULL,
      last_read_at TEXT NOT NULL,
      total_reading_time INTEGER DEFAULT 0,
      pages_read INTEGER DEFAULT 0,
      total_pages INTEGER DEFAULT 1,
      progress_percentage INTEGER DEFAULT 0,
      reading_sessions INTEGER DEFAULT 1,
      reading_status varchar(30) DEFAULT 'READING',
      quiz_status varchar(30) DEFAULT 'LOCKED',
      quiz_eligible_at TEXT DEFAULT NULL,
      created_at TEXT NULL DEFAULT CURRENT_TIMESTAMP,
      verified_range_end INT DEFAULT 0,
      meaningful_pages_read INT DEFAULT 0,
      quiz_unlock_date DATETIME NULL,
      points_deadline DATETIME NULL,
      librarian_override TINYINT(1) DEFAULT 0,
      retry_locked TINYINT(1) DEFAULT 0,
      reread_required_pages INT DEFAULT 0
    );`
  },
  {
    name: 'digital_documents',
    createSql: `CREATE TABLE _new_digital_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title varchar(255) NOT NULL,
      author varchar(255) DEFAULT NULL,
      description text DEFAULT NULL,
      file_url text NOT NULL,
      cover_url text DEFAULT NULL,
      document_type varchar(50) DEFAULT 'EBOOK',
      access_level varchar(50) DEFAULT 'ALL',
      reading_time_mins INTEGER DEFAULT 15,
      school_code varchar(50) DEFAULT 'DEMO01',
      created_at TEXT NULL DEFAULT CURRENT_TIMESTAMP
    );`
  },
  {
    name: 'library_settings',
    createSql: `CREATE TABLE _new_library_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      school_code varchar(50) DEFAULT 'DEMO01',
      setting_key varchar(100) NOT NULL,
      setting_value text DEFAULT NULL,
      updated_at TEXT NULL DEFAULT CURRENT_TIMESTAMP
    );`
  },
  {
    name: 'studio_attendance',
    createSql: `CREATE TABLE _new_studio_attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER unsigned NOT NULL,
      member_id INTEGER unsigned NOT NULL,
      member_name varchar(255) DEFAULT NULL,
      role varchar(50) DEFAULT 'student',
      joined_at TEXT NOT NULL,
      left_at TEXT DEFAULT NULL,
      duration_seconds INTEGER DEFAULT 0,
      created_at TEXT NULL DEFAULT CURRENT_TIMESTAMP,
      user_id INTEGER unsigned DEFAULT NULL,
      last_heartbeat_at TEXT DEFAULT NULL
    );`
  }
];

function run(sql) {
  return new Promise((resolve, reject) => {
    db.run(sql, function(err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}

function all(sql) {
  return new Promise((resolve, reject) => {
    db.all(sql, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

async function executePhase1Migration() {
  console.log('====================================================');
  console.log('🚀 EXECUTING PHASE 1: DATABASE SCHEMA HARDENING');
  console.log('Target Database:', dbPath);
  console.log('Verified Backup:', backupPath);
  console.log('====================================================\n');

  const beforeCounts = {};
  for (const t of tablesToMigrate) {
    const res = await all(`SELECT count(*) as c FROM ${t.name}`);
    beforeCounts[t.name] = res[0].c;
  }
  console.log('Initial record counts:', beforeCounts);

  await run('PRAGMA foreign_keys = OFF;');
  await run('BEGIN TRANSACTION;');

  try {
    for (const t of tablesToMigrate) {
      console.log(`Migrating table '${t.name}' (current: ${beforeCounts[t.name]} rows)...`);
      await run(t.createSql);
      await run(`INSERT INTO _new_${t.name} SELECT * FROM ${t.name};`);
      await run(`DROP TABLE ${t.name};`);
      await run(`ALTER TABLE _new_${t.name} RENAME TO ${t.name};`);
      
      const res = await all(`SELECT count(*) as c FROM ${t.name}`);
      const afterCount = res[0].c;
      if (afterCount !== beforeCounts[t.name]) {
        throw new Error(`CRITICAL: Row count mismatch on ${t.name}: before=${beforeCounts[t.name]}, after=${afterCount}`);
      }
      console.log(`  ✅ Successfully migrated '${t.name}', preserved ${afterCount} rows.`);
    }

    // Step 4: Ensure student_profiles table exists with autoincrement and relational integrity
    console.log('\nEnsuring student_profiles table exists...');
    await run(`
      CREATE TABLE IF NOT EXISTS student_profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL UNIQUE,
        student_id TEXT,
        admission_no TEXT,
        roll_no TEXT,
        class_name TEXT,
        section TEXT,
        academic_year TEXT,
        father_name TEXT,
        mother_name TEXT,
        dob TEXT,
        digital_pass_token TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('  ✅ student_profiles table verified/created.');

    // Backfill student profiles from existing student users
    const backfillRes = await run(`
      INSERT OR IGNORE INTO student_profiles (
        user_id, student_id, admission_no, roll_no, class_name, section,
        academic_year, father_name, mother_name, dob, digital_pass_token
      )
      SELECT id, student_id, admission_no, roll_no, class, section, academic_year, father_name, mother_name, dob, ('LIBPASS-' || id)
      FROM users WHERE role = 'student';
    `);
    console.log(`  ✅ Synchronized/backfilled student_profiles (${backfillRes.changes} records added).`);

    await run('COMMIT;');
    await run('PRAGMA foreign_keys = ON;');
    console.log('\n✅ Transaction committed. PRAGMA foreign_keys = ON;');

    // Verification checks
    const fkCheck = await all('PRAGMA foreign_key_check;');
    if (fkCheck.length > 0) {
      console.error('Foreign key check failed:', fkCheck);
      throw new Error('Foreign key violations detected!');
    }
    console.log('✅ PRAGMA foreign_key_check passed (0 violations).');

    const intCheck = await all('PRAGMA integrity_check;');
    if (intCheck[0].integrity_check !== 'ok') {
      console.error('Integrity check failed:', intCheck);
      throw new Error('Database integrity check failed!');
    }
    console.log('✅ PRAGMA integrity_check passed (ok).');

    // Test AUTOINCREMENT inserts without specifying id
    console.log('\nTesting autoincrement behavior across repaired tables...');
    
    // 1. meeting_participants
    const mpRes = await run(`
      INSERT INTO meeting_participants (meeting_id, meeting_uid, user_id, user_uid, user_name, role, invitation_status)
      VALUES (9999, 'mtg_verify_test', 202, 'lib_usr_000202', 'Test Participant', 'participant', 'pending')
    `);
    console.log(`  ✅ meeting_participants autoincrement verified (ID: ${mpRes.lastID})`);
    await run(`DELETE FROM meeting_participants WHERE id = ${mpRes.lastID}`);

    // 2. loans
    const loanRes = await run(`
      INSERT INTO loans (member_id, book_id, due_at, status)
      VALUES (9999, 8888, '2026-12-31', 'ACTIVE')
    `);
    console.log(`  ✅ loans autoincrement verified (ID: ${loanRes.lastID})`);
    await run(`DELETE FROM loans WHERE id = ${loanRes.lastID}`);

    // 3. quiz_attempts
    const qaRes = await run(`
      INSERT INTO quiz_attempts (user_id, book_id, status)
      VALUES ('9999', '8888', 'COMPLETED')
    `);
    console.log(`  ✅ quiz_attempts autoincrement verified (ID: ${qaRes.lastID})`);
    await run(`DELETE FROM quiz_attempts WHERE id = ${qaRes.lastID}`);

    console.log('\n🎉 ALL PHASE 1 DATABASE HARDENING STEPS COMPLETED SUCCESSFULLY!');
  } catch (err) {
    await run('ROLLBACK;');
    console.error('CRITICAL: Migration error, safely rolled back:', err);
    process.exit(1);
  } finally {
    db.close();
  }
}

executePhase1Migration();
