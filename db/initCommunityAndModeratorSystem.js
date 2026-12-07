/**
 * Migration & Initialization: Community System, Moderator Role, and Slang Dictionary
 * Supports both MariaDB / MySQL and SQLite databases.
 */

const db = require('../db');

const INITIAL_SLANG_WORDS = [
  // English Profanities & Vulgar Slang
  { word: 'fuck', category: 'abusive', severity: 'critical', language: 'en' },
  { word: 'fucking', category: 'abusive', severity: 'critical', language: 'en' },
  { word: 'fucker', category: 'abusive', severity: 'critical', language: 'en' },
  { word: 'motherfucker', category: 'abusive', severity: 'critical', language: 'en' },
  { word: 'bitch', category: 'abusive', severity: 'high', language: 'en' },
  { word: 'bitching', category: 'abusive', severity: 'high', language: 'en' },
  { word: 'shit', category: 'vulgar', severity: 'medium', language: 'en' },
  { word: 'bullshit', category: 'vulgar', severity: 'medium', language: 'en' },
  { word: 'asshole', category: 'abusive', severity: 'high', language: 'en' },
  { word: 'bastard', category: 'abusive', severity: 'high', language: 'en' },
  { word: 'cunt', category: 'vulgar', severity: 'critical', language: 'en' },
  { word: 'dick', category: 'vulgar', severity: 'high', language: 'en' },
  { word: 'dickhead', category: 'abusive', severity: 'high', language: 'en' },
  { word: 'pussy', category: 'vulgar', severity: 'critical', language: 'en' },
  { word: 'cock', category: 'vulgar', severity: 'high', language: 'en' },
  { word: 'slut', category: 'harassment', severity: 'critical', language: 'en' },
  { word: 'whore', category: 'harassment', severity: 'critical', language: 'en' },
  { word: 'dumbass', category: 'abusive', severity: 'medium', language: 'en' },
  { word: 'nigger', category: 'hate', severity: 'critical', language: 'en' },
  { word: 'nigga', category: 'hate', severity: 'critical', language: 'en' },
  { word: 'faggot', category: 'hate', severity: 'critical', language: 'en' },
  { word: 'retard', category: 'harassment', severity: 'high', language: 'en' },

  // Hindi / Hinglish Profanities & Slangs
  { word: 'chutiya', category: 'abusive', severity: 'high', language: 'hi' },
  { word: 'chutiye', category: 'abusive', severity: 'high', language: 'hi' },
  { word: 'chutiyapa', category: 'vulgar', severity: 'medium', language: 'hi' },
  { word: 'madarchod', category: 'abusive', severity: 'critical', language: 'hi' },
  { word: 'madarchod', category: 'abusive', severity: 'critical', language: 'hi' },
  { word: 'mc', category: 'abusive', severity: 'critical', language: 'hi' },
  { word: 'behenchod', category: 'abusive', severity: 'critical', language: 'hi' },
  { word: 'bhenchod', category: 'abusive', severity: 'critical', language: 'hi' },
  { word: 'bc', category: 'abusive', severity: 'critical', language: 'hi' },
  { word: 'bhosdike', category: 'abusive', severity: 'critical', language: 'hi' },
  { word: 'bhosdiwale', category: 'abusive', severity: 'critical', language: 'hi' },
  { word: 'bhosda', category: 'vulgar', severity: 'critical', language: 'hi' },
  { word: 'gand', category: 'vulgar', severity: 'high', language: 'hi' },
  { word: 'gaand', category: 'vulgar', severity: 'high', language: 'hi' },
  { word: 'gandu', category: 'abusive', severity: 'high', language: 'hi' },
  { word: 'gaandu', category: 'abusive', severity: 'high', language: 'hi' },
  { word: 'loda', category: 'vulgar', severity: 'critical', language: 'hi' },
  { word: 'lauda', category: 'vulgar', severity: 'critical', language: 'hi' },
  { word: 'lawda', category: 'vulgar', severity: 'critical', language: 'hi' },
  { word: 'lund', category: 'vulgar', severity: 'critical', language: 'hi' },
  { word: 'chut', category: 'vulgar', severity: 'critical', language: 'hi' },
  { word: 'randi', category: 'harassment', severity: 'critical', language: 'hi' },
  { word: 'rndi', category: 'harassment', severity: 'critical', language: 'hi' },
  { word: 'harami', category: 'abusive', severity: 'medium', language: 'hi' },
  { word: 'saala', category: 'abusive', severity: 'medium', language: 'hi' },
  { word: 'kamina', category: 'abusive', severity: 'medium', language: 'hi' },
  { word: 'kamine', category: 'abusive', severity: 'medium', language: 'hi' },
  { word: 'kutti', category: 'abusive', severity: 'medium', language: 'hi' },
  { word: 'kutte', category: 'abusive', severity: 'medium', language: 'hi' },
  { word: 'suar', category: 'abusive', severity: 'medium', language: 'hi' }
];

async function initCommunityAndModeratorSystem() {
  console.log('[COMMUNITY DB] Initializing Community, Moderator Role, and Slang Dictionary...');
  const isMySQL = !!db.mysqlPool;

  try {
    // 1. Seed / Ensure `moderator` role exists in `roles` table
    const modRoleDesc = 'Handles community safety, content approval, slang blacklist/dictionary, support tickets, book reviews, digital e-library curation, and moderation queue.';
    if (isMySQL) {
      await db.query(`
        INSERT INTO roles (name, slug, description, is_system, status)
        VALUES ('Moderator', 'moderator', $1, 1, 'active')
        ON DUPLICATE KEY UPDATE description = $1, status = 'active', is_system = 1
      `, [modRoleDesc]).catch(async () => {
        await db.query(`INSERT IGNORE INTO roles (name, slug, description, is_system, status) VALUES ('Moderator', 'moderator', $1, 1, 'active')`, [modRoleDesc]).catch(() => {});
      });
    } else {
      await db.query(`
        INSERT OR IGNORE INTO roles (name, slug, description, is_system, status)
        VALUES ('Moderator', 'moderator', $1, 1, 'active')
      `, [modRoleDesc]).catch(() => {});
    }
    console.log('[COMMUNITY DB] ✓ Moderator role verified/seeded.');

    // 2. Ensure `slang_dictionary` table exists
    if (isMySQL) {
      await db.query(`
        CREATE TABLE IF NOT EXISTS slang_dictionary (
          id INT AUTO_INCREMENT PRIMARY KEY,
          word VARCHAR(150) NOT NULL UNIQUE,
          category VARCHAR(50) DEFAULT 'slang',
          severity VARCHAR(20) DEFAULT 'high',
          language VARCHAR(20) DEFAULT 'universal',
          is_regex TINYINT(1) DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
    } else {
      await db.query(`
        CREATE TABLE IF NOT EXISTS slang_dictionary (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          word TEXT NOT NULL UNIQUE,
          category TEXT DEFAULT 'slang',
          severity TEXT DEFAULT 'high',
          language TEXT DEFAULT 'universal',
          is_regex INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
    }
    console.log('[COMMUNITY DB] ✓ slang_dictionary table verified/created.');

    // Seed initial slangs
    for (const item of INITIAL_SLANG_WORDS) {
      if (isMySQL) {
        await db.query(`
          INSERT INTO slang_dictionary (word, category, severity, language)
          VALUES ($1, $2, $3, $4)
          ON DUPLICATE KEY UPDATE category = $2, severity = $3, language = $4
        `, [item.word, item.category, item.severity, item.language]).catch(() => {});
      } else {
        await db.query(`
          INSERT OR IGNORE INTO slang_dictionary (word, category, severity, language)
          VALUES ($1, $2, $3, $4)
        `, [item.word, item.category, item.severity, item.language]).catch(() => {});
      }
    }
    console.log('[COMMUNITY DB] ✓ Seeded baseline slang dictionary.');

    // 3. Ensure `community_posts` table exists
    if (isMySQL) {
      await db.query(`
        CREATE TABLE IF NOT EXISTS community_posts (
          id INT AUTO_INCREMENT PRIMARY KEY,
          author_id VARCHAR(100) NOT NULL,
          author_name VARCHAR(255) NOT NULL,
          author_role VARCHAR(50) DEFAULT 'student',
          school_code VARCHAR(50) DEFAULT 'GLOBAL',
          title VARCHAR(300) NOT NULL,
          content MEDIUMTEXT NOT NULL,
          category VARCHAR(50) DEFAULT 'exam_papers',
          target_class VARCHAR(50) NULL,
          target_subject VARCHAR(100) NULL,
          attachment_url TEXT NULL,
          attachment_type VARCHAR(20) NULL,
          attachment_name VARCHAR(255) NULL,
          attachment_size INT NULL,
          moderation_status VARCHAR(30) DEFAULT 'approved',
          ai_ticks TEXT NULL,
          moderation_reason TEXT NULL,
          moderated_by VARCHAR(100) NULL,
          moderated_at DATETIME NULL,
          likes_count INT DEFAULT 0,
          comments_count INT DEFAULT 0,
          is_pinned TINYINT(1) DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          INDEX idx_comm_school (school_code),
          INDEX idx_comm_status (moderation_status),
          INDEX idx_comm_category (category)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
    } else {
      await db.query(`
        CREATE TABLE IF NOT EXISTS community_posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          author_id TEXT NOT NULL,
          author_name TEXT NOT NULL,
          author_role TEXT DEFAULT 'student',
          school_code TEXT DEFAULT 'GLOBAL',
          title TEXT NOT NULL,
          content TEXT NOT NULL,
          category TEXT DEFAULT 'exam_papers',
          target_class TEXT NULL,
          target_subject TEXT NULL,
          attachment_url TEXT NULL,
          attachment_type TEXT NULL,
          attachment_name TEXT NULL,
          attachment_size INTEGER NULL,
          moderation_status TEXT DEFAULT 'approved',
          ai_ticks TEXT NULL,
          moderation_reason TEXT NULL,
          moderated_by TEXT NULL,
          moderated_at DATETIME NULL,
          likes_count INTEGER DEFAULT 0,
          comments_count INTEGER DEFAULT 0,
          is_pinned INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
    }
    console.log('[COMMUNITY DB] ✓ community_posts table verified/created.');

    // 4. Ensure `community_comments` table exists
    if (isMySQL) {
      await db.query(`
        CREATE TABLE IF NOT EXISTS community_comments (
          id INT AUTO_INCREMENT PRIMARY KEY,
          post_id INT NOT NULL,
          user_id VARCHAR(100) NOT NULL,
          user_name VARCHAR(255) NOT NULL,
          user_role VARCHAR(50) DEFAULT 'student',
          school_code VARCHAR(50) DEFAULT 'GLOBAL',
          comment_text TEXT NOT NULL,
          moderation_status VARCHAR(30) DEFAULT 'approved',
          ai_ticks TEXT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_comment_post (post_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
    } else {
      await db.query(`
        CREATE TABLE IF NOT EXISTS community_comments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          post_id INTEGER NOT NULL,
          user_id TEXT NOT NULL,
          user_name TEXT NOT NULL,
          user_role TEXT DEFAULT 'student',
          school_code TEXT DEFAULT 'GLOBAL',
          comment_text TEXT NOT NULL,
          moderation_status TEXT DEFAULT 'approved',
          ai_ticks TEXT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
    }
    console.log('[COMMUNITY DB] ✓ community_comments table verified/created.');

    // 5. Ensure `community_likes` table exists
    if (isMySQL) {
      await db.query(`
        CREATE TABLE IF NOT EXISTS community_likes (
          id INT AUTO_INCREMENT PRIMARY KEY,
          post_id INT NOT NULL,
          user_id VARCHAR(100) NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uq_post_user_like (post_id, user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
    } else {
      await db.query(`
        CREATE TABLE IF NOT EXISTS community_likes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          post_id INTEGER NOT NULL,
          user_id TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(post_id, user_id)
        );
      `);
    }
    console.log('[COMMUNITY DB] ✓ community_likes table verified/created.');

    // 6. Ensure `community_reports` table exists
    if (isMySQL) {
      await db.query(`
        CREATE TABLE IF NOT EXISTS community_reports (
          id INT AUTO_INCREMENT PRIMARY KEY,
          post_id INT NOT NULL,
          reporter_id VARCHAR(100) NOT NULL,
          reporter_name VARCHAR(255) NULL,
          reason VARCHAR(255) NOT NULL,
          details TEXT NULL,
          status VARCHAR(30) DEFAULT 'pending',
          resolved_by VARCHAR(255) NULL,
          resolved_at DATETIME NULL,
          resolution_action VARCHAR(100) NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
      await db.query(`ALTER TABLE community_reports ADD COLUMN resolved_by VARCHAR(255) NULL`).catch(() => {});
      await db.query(`ALTER TABLE community_reports ADD COLUMN resolved_at DATETIME NULL`).catch(() => {});
      await db.query(`ALTER TABLE community_reports ADD COLUMN resolution_action VARCHAR(100) NULL`).catch(() => {});
    } else {
      await db.query(`
        CREATE TABLE IF NOT EXISTS community_reports (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          post_id INTEGER NOT NULL,
          reporter_id TEXT NOT NULL,
          reporter_name TEXT NULL,
          reason TEXT NOT NULL,
          details TEXT NULL,
          status TEXT DEFAULT 'pending',
          resolved_by TEXT NULL,
          resolved_at DATETIME NULL,
          resolution_action TEXT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await db.query(`ALTER TABLE community_reports ADD COLUMN resolved_by TEXT NULL`).catch(() => {});
      await db.query(`ALTER TABLE community_reports ADD COLUMN resolved_at DATETIME NULL`).catch(() => {});
      await db.query(`ALTER TABLE community_reports ADD COLUMN resolution_action TEXT NULL`).catch(() => {});
    }
    console.log('[COMMUNITY DB] ✓ community_reports table verified/created.');

    // 7. Seed sample approved community posts (Exam Papers & Study Notes) so the feed is alive immediately
    const sampleCheck = await db.query('SELECT COUNT(*) as count FROM community_posts');
    const existingCount = parseInt(sampleCheck.rows[0]?.count || 0, 10);
    if (existingCount === 0) {
      const sampleTicks = JSON.stringify({
        tick1: { pass: true, label: 'Direct Slang & Profanity', details: 'No abusive terms found' },
        tick2: { pass: true, label: 'Obfuscated & Bypassed Slang', details: 'Zero obfuscation detected' },
        tick3: { pass: true, label: 'Attachment Verification (Image/PDF)', details: 'Verified authentic educational paper' },
        tick4: { pass: true, label: 'Academic Relevance & Privacy', details: '100% relevant past exam question set' },
        tick5: { pass: true, label: 'Final AI Safety Clearance', details: 'Approved for community learning' },
        safety_score: 99,
        decision: 'APPROVED'
      });

      const samplePosts = [
        {
          author_id: '10',
          author_name: 'Dr. Vikram Sarabhai Academy',
          author_role: 'teacher',
          school_code: 'GLOBAL',
          title: 'Class 10 CBSE Board Physics & Chemistry Model Exam Paper 2026',
          content: 'Here is the comprehensive solved model exam paper for Class 10 Science (Physics, Chemistry, and Biology sections) with detailed step-by-step numerical explanations, ray diagrams, and balancing equations. Perfect for board exam revisions and practice sessions!',
          category: 'exam_papers',
          target_class: 'Class 10',
          target_subject: 'Science',
          attachment_url: '/static/sample_cbse_class10_science_model_paper.pdf',
          attachment_type: 'pdf',
          attachment_name: 'CBSE_Class10_Science_Model_Paper_2026.pdf',
          attachment_size: 1420500,
          likes_count: 14,
          comments_count: 3
        },
        {
          author_id: '18',
          author_name: 'Ashish Kumar Gupta',
          author_role: 'super_admin',
          school_code: 'GLOBAL',
          title: 'Mathematics Advanced Coordinate Geometry & Calculus Question Bank',
          content: 'Sharing our curated question bank containing 50 high-yield questions on Conic Sections, Limits, Derivatives, and Definite Integrals. Includes previous years questions (PYQs) with marking schemes. Feel free to discuss problem #14 and #28 in comments below!',
          category: 'question_bank',
          target_class: 'Class 12',
          target_subject: 'Mathematics',
          attachment_url: null,
          attachment_type: null,
          attachment_name: null,
          attachment_size: null,
          likes_count: 22,
          comments_count: 5
        },
        {
          author_id: '24',
          author_name: 'Rohan Verma',
          author_role: 'student',
          school_code: 'GLOBAL',
          title: 'Computer Science: Python Data Structures & Algorithmic Complexity Quick Notes',
          content: 'Hey everyone, I compiled concise handwritten revision notes covering Big-O analysis, binary search trees, stacks/queues implementation in Python, and recursion tips. Hope this helps anyone preparing for tomorrow practical lab assessments!',
          category: 'study_notes',
          target_class: 'Class 11',
          target_subject: 'Computer Science',
          attachment_url: null,
          attachment_type: null,
          attachment_name: null,
          attachment_size: null,
          likes_count: 9,
          comments_count: 2
        }
      ];

      for (const p of samplePosts) {
        await db.query(`
          INSERT INTO community_posts (
            author_id, author_name, author_role, school_code,
            title, content, category, target_class, target_subject,
            attachment_url, attachment_type, attachment_name, attachment_size,
            moderation_status, ai_ticks, likes_count, comments_count, is_pinned
          ) VALUES (
            $1, $2, $3, $4,
            $5, $6, $7, $8, $9,
            $10, $11, $12, $13,
            'approved', $14, $15, $16, 1
          )
        `, [
          p.author_id, p.author_name, p.author_role, p.school_code,
          p.title, p.content, p.category, p.target_class, p.target_subject,
          p.attachment_url, p.attachment_type, p.attachment_name, p.attachment_size,
          sampleTicks, p.likes_count, p.comments_count
        ]);
      }
      console.log('[COMMUNITY DB] ✓ Seeded baseline verified community posts.');
    }

    console.log('[COMMUNITY DB] ✅ All Community, Moderator, and Slang tables initialized successfully.');
  } catch (err) {
    console.error('[COMMUNITY DB ERROR]', err);
    throw err;
  }
}

if (require.main === module) {
  initCommunityAndModeratorSystem()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { initCommunityAndModeratorSystem, INITIAL_SLANG_WORDS };
