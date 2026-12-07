const db = require('../db');
const { query } = db;

async function safeAlter(sql) {
  try {
    await query(sql);
  } catch (_) {}
}

async function createDualTable(mysqlSql, sqliteSql) {
  try {
    if (db.mysqlPool) {
      await query(mysqlSql);
    } else {
      await query(sqliteSql);
    }
  } catch (e) {
    console.warn('[EDU V3 DB] Table init note:', e.message);
  }
}

async function initEduFeaturesV3() {
  console.log('[EDU V3 DB] Initializing educational features, scanner, quiz, and battleground tables...');

  // 1. Extend books & book_copies & users safely
  await safeAlter('ALTER TABLE books ADD COLUMN is_deleted INT DEFAULT 0');
  await safeAlter('ALTER TABLE books ADD COLUMN deleted_at DATETIME NULL');
  await safeAlter('ALTER TABLE books ADD COLUMN metadata_inferred TEXT NULL');
  await safeAlter('ALTER TABLE books ADD COLUMN standard_barcode VARCHAR(100) NULL');
  await safeAlter('ALTER TABLE books ADD COLUMN language VARCHAR(80) NULL');
  await safeAlter('ALTER TABLE books ADD COLUMN subject VARCHAR(120) NULL');
  await safeAlter('ALTER TABLE books ADD COLUMN class VARCHAR(80) NULL');

  await safeAlter('ALTER TABLE book_copies ADD COLUMN librika_barcode VARCHAR(120) NULL');
  await safeAlter('ALTER TABLE users ADD COLUMN friend_code VARCHAR(32) NULL');

  // Backfill friend_code for existing students where missing
  try {
    const missingCodes = await query("SELECT id FROM users WHERE (friend_code IS NULL OR friend_code = '')");
    for (const u of (missingCodes.rows || [])) {
      const code = `LIB-${String(u.id).padStart(3, '0')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
      await query('UPDATE users SET friend_code = $1 WHERE id = $2', [code, u.id]).catch(() => {});
    }
  } catch (_) {}

  // 2. Book Reading Progress (both physical and e-library)
  await createDualTable(
    `CREATE TABLE IF NOT EXISTS book_reading_progress (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      book_id INT NULL,
      digital_content_id INT NULL,
      current_page INT DEFAULT 0,
      total_pages INT DEFAULT 0,
      percent DECIMAL(5,2) DEFAULT 0,
      status VARCHAR(30) DEFAULT 'reading',
      notes TEXT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_brp_user (user_id),
      INDEX idx_brp_book (book_id)
    )`,
    `CREATE TABLE IF NOT EXISTS book_reading_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      book_id INTEGER NULL,
      digital_content_id INTEGER NULL,
      current_page INTEGER DEFAULT 0,
      total_pages INTEGER DEFAULT 0,
      percent REAL DEFAULT 0,
      status TEXT DEFAULT 'reading',
      notes TEXT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  );

  // 3. Daily Quizzes & Attempts
  await createDualTable(
    `CREATE TABLE IF NOT EXISTS daily_quizzes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      quiz_date VARCHAR(20) NOT NULL UNIQUE,
      topic VARCHAR(120) NOT NULL,
      title VARCHAR(255) NOT NULL,
      questions_json LONGTEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS daily_quizzes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quiz_date TEXT NOT NULL UNIQUE,
      topic TEXT NOT NULL,
      title TEXT NOT NULL,
      questions_json TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  );

  await createDualTable(
    `CREATE TABLE IF NOT EXISTS daily_quiz_attempts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      quiz_date VARCHAR(20) NOT NULL,
      score INT DEFAULT 0,
      total_questions INT DEFAULT 5,
      answers_json TEXT NULL,
      completed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_user_daily_quiz (user_id, quiz_date)
    )`,
    `CREATE TABLE IF NOT EXISTS daily_quiz_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      quiz_date TEXT NOT NULL,
      score INTEGER DEFAULT 0,
      total_questions INTEGER DEFAULT 5,
      answers_json TEXT NULL,
      completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, quiz_date)
    )`
  );

  // 4. Student Streaks (Battleground & Daily learning streaks)
  await createDualTable(
    `CREATE TABLE IF NOT EXISTS student_streaks (
      user_id INT PRIMARY KEY,
      current_streak INT DEFAULT 0,
      longest_streak INT DEFAULT 0,
      last_attempt_date VARCHAR(20) NULL,
      loss_streak INT DEFAULT 0,
      total_wins INT DEFAULT 0,
      total_losses INT DEFAULT 0,
      total_draws INT DEFAULT 0,
      total_matches INT DEFAULT 0,
      timezone VARCHAR(80) DEFAULT 'Asia/Kolkata',
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS student_streaks (
      user_id INTEGER PRIMARY KEY,
      current_streak INTEGER DEFAULT 0,
      longest_streak INTEGER DEFAULT 0,
      last_attempt_date TEXT NULL,
      loss_streak INTEGER DEFAULT 0,
      total_wins INTEGER DEFAULT 0,
      total_losses INTEGER DEFAULT 0,
      total_draws INTEGER DEFAULT 0,
      total_matches INTEGER DEFAULT 0,
      timezone TEXT DEFAULT 'Asia/Kolkata',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  );

  // 5. Notification Preferences & Delivery Deduplication Log
  await createDualTable(
    `CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id INT PRIMARY KEY,
      daily_quiz INT DEFAULT 1,
      daily_battleground INT DEFAULT 1,
      streak_status INT DEFAULT 1,
      loss_streak_support INT DEFAULT 1,
      class_updates INT DEFAULT 1,
      quiet_hours_start VARCHAR(10) DEFAULT '22:00',
      quiet_hours_end VARCHAR(10) DEFAULT '07:00',
      timezone VARCHAR(80) DEFAULT 'Asia/Kolkata',
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id INTEGER PRIMARY KEY,
      daily_quiz INTEGER DEFAULT 1,
      daily_battleground INTEGER DEFAULT 1,
      streak_status INTEGER DEFAULT 1,
      loss_streak_support INTEGER DEFAULT 1,
      class_updates INTEGER DEFAULT 1,
      quiet_hours_start TEXT DEFAULT '22:00',
      quiet_hours_end TEXT DEFAULT '07:00',
      timezone TEXT DEFAULT 'Asia/Kolkata',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  );

  // Ensure new columns exist if notification_preferences was created by an earlier migration
  await safeAlter('ALTER TABLE notification_preferences ADD COLUMN daily_quiz INT DEFAULT 1');
  await safeAlter('ALTER TABLE notification_preferences ADD COLUMN daily_battleground INT DEFAULT 1');
  await safeAlter('ALTER TABLE notification_preferences ADD COLUMN streak_status INT DEFAULT 1');
  await safeAlter('ALTER TABLE notification_preferences ADD COLUMN loss_streak_support INT DEFAULT 1');
  await safeAlter('ALTER TABLE notification_preferences ADD COLUMN class_updates INT DEFAULT 1');
  await safeAlter("ALTER TABLE notification_preferences ADD COLUMN quiet_hours_start VARCHAR(10) DEFAULT '22:00'");
  await safeAlter("ALTER TABLE notification_preferences ADD COLUMN quiet_hours_end VARCHAR(10) DEFAULT '07:00'");
  await safeAlter("ALTER TABLE notification_preferences ADD COLUMN timezone VARCHAR(80) DEFAULT 'Asia/Kolkata'");
  await safeAlter('ALTER TABLE notification_preferences ADD COLUMN updated_at DATETIME NULL');

  await createDualTable(
    `CREATE TABLE IF NOT EXISTS notification_delivery_log (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      notif_type VARCHAR(60) NOT NULL,
      dedupe_key VARCHAR(120) NOT NULL,
      sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_user_dedupe (user_id, dedupe_key)
    )`,
    `CREATE TABLE IF NOT EXISTS notification_delivery_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      notif_type TEXT NOT NULL,
      dedupe_key TEXT NOT NULL,
      sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, dedupe_key)
    )`
  );

  // 6. Battleground Topics & Votes
  await createDualTable(
    `CREATE TABLE IF NOT EXISTS battleground_topics (
      id INT AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(60) NOT NULL UNIQUE,
      name VARCHAR(120) NOT NULL,
      description VARCHAR(255) NULL,
      is_featured INT DEFAULT 0,
      vote_count INT DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS battleground_topics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NULL,
      is_featured INTEGER DEFAULT 0,
      vote_count INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  );

  await createDualTable(
    `CREATE TABLE IF NOT EXISTS battleground_topic_votes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      topic_id INT NOT NULL,
      vote_date VARCHAR(20) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_user_topic_vote (user_id, vote_date)
    )`,
    `CREATE TABLE IF NOT EXISTS battleground_topic_votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      topic_id INTEGER NOT NULL,
      vote_date TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, vote_date)
    )`
  );

  // Repair any SQLite rows where id was null from an earlier non-INTEGER-PK table
  if (!db.mysqlPool) {
    await query('UPDATE battleground_topics SET id = rowid WHERE id IS NULL').catch(() => {});
  }

  // Seed default educational topics
  const topics = [
    ['mathematics', 'Mathematics', 'Arithmetic, algebra, geometry, and problem solving', 1],
    ['science', 'Science', 'Physics, chemistry, biology, and scientific reasoning', 0],
    ['history', 'History & Civics', 'World history, Indian heritage, and civics', 0],
    ['geography', 'Geography', 'Continents, climate, rivers, and earth science', 0],
    ['literature', 'Literature & Reading', 'Classic books, authors, poetry, and comprehension', 0],
    ['coding', 'Computer Science & Logic', 'Algorithms, coding basics, and digital literacy', 0],
    ['grammar', 'English & Vocabulary', 'Grammar, comprehension, idioms, and usage', 0],
    ['general_knowledge', 'General Knowledge', 'Current affairs, inventions, sports, and arts', 0]
  ];
  for (const [slug, name, desc, feat] of topics) {
    try {
      const existing = await query('SELECT id FROM battleground_topics WHERE slug = $1', [slug]);
      if (!existing.rows || existing.rows.length === 0) {
        await query(
          'INSERT INTO battleground_topics (slug, name, description, is_featured, vote_count) VALUES ($1, $2, $3, $4, 0)',
          [slug, name, desc, feat]
        );
      }
    } catch (_) {}
  }

  // 7. Battleground Friends & Invitations
  await createDualTable(
    `CREATE TABLE IF NOT EXISTS battleground_friends (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requester_id INT NOT NULL,
      addressee_id INT NOT NULL,
      status VARCHAR(20) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_bgf_req (requester_id),
      INDEX idx_bgf_add (addressee_id)
    )`,
    `CREATE TABLE IF NOT EXISTS battleground_friends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL,
      addressee_id INTEGER NOT NULL,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  );

  await createDualTable(
    `CREATE TABLE IF NOT EXISTS battleground_invitations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      sender_id INT NOT NULL,
      receiver_id INT NOT NULL,
      topic_slug VARCHAR(60) NOT NULL,
      status VARCHAR(20) DEFAULT 'pending',
      match_id INT NULL,
      expires_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_bgi_rec (receiver_id, status)
    )`,
    `CREATE TABLE IF NOT EXISTS battleground_invitations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      topic_slug TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      match_id INTEGER NULL,
      expires_at DATETIME NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  );

  // 8. Battleground 1v1 Matches
  await createDualTable(
    `CREATE TABLE IF NOT EXISTS battleground_matches (
      id INT AUTO_INCREMENT PRIMARY KEY,
      match_type VARCHAR(20) DEFAULT 'random',
      topic_slug VARCHAR(60) NOT NULL,
      topic_name VARCHAR(120) NOT NULL,
      status VARCHAR(20) DEFAULT 'waiting',
      player1_id INT NOT NULL,
      player2_id INT NULL,
      player1_class VARCHAR(60) NULL,
      is_bot_opponent INT DEFAULT 0,
      bot_name VARCHAR(80) NULL,
      questions_json LONGTEXT NOT NULL,
      time_limit_sec INT DEFAULT 90,
      p1_answered INT DEFAULT 0,
      p1_correct INT DEFAULT 0,
      p1_score INT DEFAULT 0,
      p1_answers_json TEXT NULL,
      p1_finished INT DEFAULT 0,
      p2_answered INT DEFAULT 0,
      p2_correct INT DEFAULT 0,
      p2_score INT DEFAULT 0,
      p2_answers_json TEXT NULL,
      p2_finished INT DEFAULT 0,
      winner_id INT NULL,
      started_at DATETIME NULL,
      completed_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_bgm_status (status, match_type),
      INDEX idx_bgm_p1 (player1_id),
      INDEX idx_bgm_p2 (player2_id)
    )`,
    `CREATE TABLE IF NOT EXISTS battleground_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_type TEXT DEFAULT 'random',
      topic_slug TEXT NOT NULL,
      topic_name TEXT NOT NULL,
      status TEXT DEFAULT 'waiting',
      player1_id INTEGER NOT NULL,
      player2_id INTEGER NULL,
      player1_class TEXT NULL,
      is_bot_opponent INTEGER DEFAULT 0,
      bot_name TEXT NULL,
      questions_json TEXT NOT NULL,
      time_limit_sec INTEGER DEFAULT 90,
      p1_answered INTEGER DEFAULT 0,
      p1_correct INTEGER DEFAULT 0,
      p1_score INTEGER DEFAULT 0,
      p1_answers_json TEXT NULL,
      p1_finished INTEGER DEFAULT 0,
      p2_answered INTEGER DEFAULT 0,
      p2_correct INTEGER DEFAULT 0,
      p2_score INTEGER DEFAULT 0,
      p2_answers_json TEXT NULL,
      p2_finished INTEGER DEFAULT 0,
      winner_id INTEGER NULL,
      started_at DATETIME NULL,
      completed_at DATETIME NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`
  );

  console.log('[EDU V3 DB] ✅ Educational features V3 schema ready.');
}

if (require.main === module) {
  initEduFeaturesV3()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[EDU V3 DB] Error:', err);
      process.exit(1);
    });
}

module.exports = { initEduFeaturesV3 };
