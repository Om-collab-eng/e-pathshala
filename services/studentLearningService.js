const { query } = require('../db');
const aiService = require('./aiService');
const eduNotif = require('./eduNotificationService');

/**
 * Record or update a student's reading progress for a physical or e-library book.
 */
async function recordReadingProgress(userId, { bookId = null, digitalContentId = null, currentPage = 0, totalPages = 0, status = 'reading', notes = '' }) {
  const curP = Math.max(0, parseInt(currentPage, 10) || 0);
  const totP = Math.max(curP, parseInt(totalPages, 10) || 0);
  const pct = totP > 0 ? Math.min(100, Math.round((curP / totP) * 1000) / 10) : (status === 'completed' ? 100 : 0);
  const finalStatus = pct >= 100 ? 'completed' : (status || 'reading');

  let existing = { rows: [] };
  if (digitalContentId) {
    existing = await query('SELECT id FROM book_reading_progress WHERE user_id = $1 AND digital_content_id = $2 LIMIT 1', [userId, digitalContentId]).catch(() => ({ rows: [] }));
  } else if (bookId) {
    existing = await query('SELECT id FROM book_reading_progress WHERE user_id = $1 AND book_id = $2 LIMIT 1', [userId, bookId]).catch(() => ({ rows: [] }));
  }

  if (existing.rows && existing.rows.length > 0) {
    await query(
      `UPDATE book_reading_progress
       SET current_page = $1, total_pages = $2, percent = $3, status = $4, notes = $5, updated_at = CURRENT_TIMESTAMP
       WHERE id = $6`,
      [curP, totP, pct, finalStatus, notes || '', existing.rows[0].id]
    );
  } else {
    await query(
      `INSERT INTO book_reading_progress (user_id, book_id, digital_content_id, current_page, total_pages, percent, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [userId, bookId || null, digitalContentId || null, curP, totP, pct, finalStatus, notes || '']
    );
  }

  // Also keep legacy e-library reading_progress table in sync when digitalContentId is provided
  if (digitalContentId) {
    const leg = await query('SELECT id FROM reading_progress WHERE user_id = $1 AND content_id = $2 LIMIT 1', [userId, digitalContentId]).catch(() => ({ rows: [] }));
    if (leg.rows && leg.rows.length > 0) {
      await query(
        'UPDATE reading_progress SET current_page = $1, total_pages = $2, progress_percent = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4',
        [curP, totP, Math.round(pct), leg.rows[0].id]
      ).catch(() => {});
    } else {
      await query(
        'INSERT INTO reading_progress (user_id, content_id, current_page, total_pages, progress_percent) VALUES ($1, $2, $3, $4, $5)',
        [userId, digitalContentId, curP, totP, Math.round(pct)]
      ).catch(() => {});
    }
  }

  return { current_page: curP, total_pages: totP, percent: pct, status: finalStatus };
}

/**
 * List all reading progress records for a student across physical & e-library books.
 */
async function getStudentReadingProgress(userId) {
  const res = await query(
    `SELECT brp.*,
            b.title AS book_title, b.author AS book_author, b.cover_url AS book_cover,
            dc.title AS digital_title, dc.author AS digital_author, dc.cover_url AS digital_cover
     FROM book_reading_progress brp
     LEFT JOIN books b ON brp.book_id = b.id
     LEFT JOIN digital_content dc ON brp.digital_content_id = dc.id
     WHERE brp.user_id = $1
     ORDER BY brp.updated_at DESC`,
    [userId]
  ).catch(async () => {
    return await query(
      `SELECT brp.*, b.title AS book_title, b.author AS book_author, b.cover_url AS book_cover
       FROM book_reading_progress brp
       LEFT JOIN books b ON brp.book_id = b.id
       WHERE brp.user_id = $1
       ORDER BY brp.updated_at DESC`,
      [userId]
    ).catch(() => ({ rows: [] }));
  });
  return res.rows || [];
}

/**
 * Check quiz eligibility & lock status for physical and e-library books.
 * - Physical book: locked while ISSUED, unlocked once RETURNED.
 * - E-library book: unlocked once student has read > 0 pages (reading_progress / book_reading_progress).
 */
async function getBookQuizStatusList(userId, schoolCode = 'DEMO01') {
  const items = [];

  // 1. Physical books from transactions (ISSUED or RETURNED)
  const txRes = await query(
    `SELECT t.book_id, t.status, MAX(t.issue_date) AS last_issue, MAX(t.return_date) AS last_return,
            b.title, b.author, b.subject, b.genre, b.cover_url
     FROM transactions t
     JOIN books b ON t.book_id = b.id
     WHERE t.user_id = $1
       AND COALESCE(b.is_deleted, 0) = 0
     GROUP BY t.book_id, t.status, b.title, b.author, b.subject, b.genre, b.cover_url
     ORDER BY last_issue DESC`,
    [userId]
  ).catch(() => ({ rows: [] }));

  const seenPhysical = new Map();
  for (const r of (txRes.rows || [])) {
    const prev = seenPhysical.get(r.book_id);
    // If any active ISSUED exists without RETURNED, or if RETURNED exists, track cleanly
    if (!prev) {
      seenPhysical.set(r.book_id, r);
    } else if (String(r.status).toUpperCase() === 'RETURNED') {
      seenPhysical.set(r.book_id, r);
    }
  }
  for (const [, r] of seenPhysical) {
    const isReturned = String(r.status || '').toUpperCase() === 'RETURNED';
    items.push({
      kind: 'physical',
      book_id: r.book_id,
      title: r.title,
      author: r.author,
      subject: r.subject || r.genre || 'General',
      cover_url: r.cover_url || '',
      unlocked: isReturned,
      status_label: isReturned ? 'Unlocked (Returned)' : 'Locked (Return Book to Unlock)',
      reason: isReturned ? 'Book returned — ready for quiz!' : 'Finish reading and return this physical book to unlock its quiz.'
    });
  }

  // 2. E-library books with reading progress
  const digRes = await query(
    `SELECT dc.id AS digital_content_id, dc.title, dc.author, dc.subject, dc.cover_url,
            COALESCE(brp.current_page, rp.current_page, 0) AS pages_read,
            COALESCE(brp.total_pages, rp.total_pages, 0) AS total_pages
     FROM digital_content dc
     LEFT JOIN book_reading_progress brp ON brp.digital_content_id = dc.id AND brp.user_id = $1
     LEFT JOIN reading_progress rp ON rp.content_id = dc.id AND rp.user_id = $1
     WHERE (LOWER(COALESCE(dc.school_code, $2)) = LOWER($2) OR dc.school_code = 'GLOBAL' OR dc.school_code IS NULL)
     ORDER BY pages_read DESC, dc.id DESC
     LIMIT 30`,
    [userId, schoolCode]
  ).catch(() => ({ rows: [] }));

  for (const d of (digRes.rows || [])) {
    const pagesRead = Number(d.pages_read) || 0;
    const unlocked = pagesRead > 0;
    items.push({
      kind: 'elibrary',
      digital_content_id: d.digital_content_id,
      title: d.title,
      author: d.author,
      subject: d.subject || 'General',
      cover_url: d.cover_url || '',
      pages_read: pagesRead,
      total_pages: Number(d.total_pages) || 0,
      unlocked,
      status_label: unlocked ? `Unlocked (${pagesRead} pages read)` : 'Locked (Read pages first)',
      reason: unlocked
        ? `Quiz will be tailored to the ${pagesRead} page(s) you have read.`
        : 'Open this e-book and record/read at least 1 page to unlock its quiz.'
    });
  }

  return items;
}

/**
 * Generate a 5-question quiz for a physical (returned) or e-library (pages-read) book.
 */
async function generateBookQuiz(userId, { bookId = null, digitalContentId = null }) {
  let title = '';
  let author = '';
  let subject = 'General';
  let contextText = '';
  let pagesRead = 0;

  if (bookId) {
    // Enforce physical book lock rule: must have a RETURNED transaction
    const retCheck = await query(
      `SELECT t.status, b.title, b.author, b.subject, b.genre, b.description, b.summary
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       WHERE t.user_id = $1 AND t.book_id = $2
       ORDER BY CASE WHEN t.status = 'RETURNED' THEN 0 ELSE 1 END, t.id DESC
       LIMIT 1`,
      [userId, bookId]
    );
    const row = retCheck.rows && retCheck.rows[0];
    if (!row) {
      return { locked: true, error: 'Borrow and return this book first to unlock its quiz.' };
    }
    if (String(row.status || '').toUpperCase() !== 'RETURNED') {
      return { locked: true, error: 'This physical book quiz is locked until you return the book.' };
    }
    title = row.title;
    author = row.author || 'Unknown';
    subject = row.subject || row.genre || 'General';
    contextText = row.summary || row.description || `${title} by ${author}`;
  } else if (digitalContentId) {
    const digRes = await query(
      `SELECT dc.*, COALESCE(brp.current_page, rp.current_page, 0) AS pages_read,
              COALESCE(brp.total_pages, rp.total_pages, 10) AS total_pages
       FROM digital_content dc
       LEFT JOIN book_reading_progress brp ON brp.digital_content_id = dc.id AND brp.user_id = $1
       LEFT JOIN reading_progress rp ON rp.content_id = dc.id AND rp.user_id = $1
       WHERE dc.id = $2 LIMIT 1`,
      [userId, digitalContentId]
    );
    const d = digRes.rows && digRes.rows[0];
    if (!d) return { locked: true, error: 'E-library book not found.' };
    pagesRead = Number(d.pages_read) || 0;
    if (pagesRead <= 0) {
      return { locked: true, error: 'Read at least 1 page of this e-library book to unlock a quiz based on your reading progress.' };
    }
    title = d.title;
    author = d.author || 'Unknown';
    subject = d.subject || 'General';
    const fullText = d.extracted_text || d.description || `${title} by ${author}`;
    const totalP = Math.max(pagesRead, Number(d.total_pages) || 10);
    const ratio = Math.min(1, Math.max(0.15, pagesRead / totalP));
    contextText = String(fullText).slice(0, Math.max(500, Math.round(fullText.length * ratio)));
  } else {
    return { locked: true, error: 'Book identifier is required.' };
  }

  let questions = [];
  try {
    const prompt = `Create 5 age-appropriate educational multiple-choice quiz questions based strictly on "${title}" by ${author}${pagesRead > 0 ? ` (covering up to page ${pagesRead})` : ''}.
Return ONLY valid JSON array of 5 objects:
[{"question":"...","options":["A","B","C","D"],"correct_index":0,"explanation":"..."}]

CONTEXT:
${String(contextText).slice(0, 2800)}`;
    const raw = await aiService.callAI(prompt, { temperature: 0.3 }).catch(() => '');
    const m = String(raw || '').match(/\[[\s\S]*\]/);
    if (m) {
      const parsed = JSON.parse(m[0]);
      if (Array.isArray(parsed) && parsed.length >= 3) {
        questions = parsed.slice(0, 5).map(q => ({
          question: String(q.question || '').trim(),
          options: Array.isArray(q.options) ? q.options.slice(0, 4).map(String) : ['Option A', 'Option B', 'Option C', 'Option D'],
          correct_index: Math.min(3, Math.max(0, parseInt(q.correct_index, 10) || 0)),
          explanation: String(q.explanation || '').trim()
        }));
      }
    }
  } catch (_) {}

  if (questions.length === 0) {
    questions = [
      {
        question: `Who is the author of "${title}"?`,
        options: [author || 'Unknown Author', 'Rabindranath Tagore', 'R.K. Narayan', 'Ruskin Bond'],
        correct_index: 0,
        explanation: `"${title}" is authored by ${author || 'the listed author'}.`
      },
      {
        question: `Which subject or category best fits "${title}"?`,
        options: [subject, 'Astrophysics', 'Ancient Architecture', 'Marine Biology'].map((v, i) => i === 0 ? v : (v === subject ? 'General Studies' : v)),
        correct_index: 0,
        explanation: `This book is catalogued under ${subject}.`
      },
      {
        question: 'What is the most effective way to retain key ideas while reading a book?',
        options: ['Summarizing chapters in your own words', 'Skipping headings', 'Reading without reflection', 'Ignoring examples'],
        correct_index: 0,
        explanation: 'Active recall and summarizing chapters significantly improves retention.'
      }
    ];
  }

  return {
    locked: false,
    title,
    author,
    subject,
    pages_read: pagesRead,
    questions
  };
}

const DAILY_QUIZ_BANK = [
  {
    topic: 'Science & Logic',
    questions: [
      { question: 'Which gas do plants primarily absorb from the atmosphere for photosynthesis?', options: ['Carbon dioxide', 'Oxygen', 'Nitrogen', 'Hydrogen'], correct_index: 0, explanation: 'Plants take in CO2 and release oxygen during photosynthesis.' },
      { question: 'What is the value of 12 × 15?', options: ['180', '165', '175', '190'], correct_index: 0, explanation: '12 × 10 = 120 and 12 × 5 = 60, totaling 180.' },
      { question: 'Which planet in our solar system is known for its prominent ring system?', options: ['Saturn', 'Mars', 'Venus', 'Mercury'], correct_index: 0, explanation: 'Saturn has the brightest, most extensive ring system.' },
      { question: 'In English grammar, which word is an adverb in: "She read the chapter carefully"?', options: ['carefully', 'chapter', 'read', 'She'], correct_index: 0, explanation: '"carefully" modifies the verb "read".' },
      { question: 'Which Indian river is the longest river flowing entirely or mostly through India?', options: ['Ganga', 'Kaveri', 'Narmada', 'Tapi'], correct_index: 0, explanation: 'The Ganga is India\'s longest major river (~2,525 km).' }
    ]
  },
  {
    topic: 'Math, History & Literature',
    questions: [
      { question: 'If a triangle has angles 60° and 60°, what is the third angle?', options: ['60°', '90°', '45°', '30°'], correct_index: 0, explanation: 'Angles in a triangle always sum to 180°.' },
      { question: 'Who wrote the classic Indian collection of stories "Malgudi Days"?', options: ['R.K. Narayan', 'Mulk Raj Anand', 'Vikram Seth', 'Arundhati Roy'], correct_index: 0, explanation: 'R.K. Narayan created the fictional town of Malgudi.' },
      { question: 'Water boils at what temperature at standard sea-level pressure?', options: ['100°C', '90°C', '80°C', '120°C'], correct_index: 0, explanation: 'Standard boiling point of water is 100°C (212°F).' },
      { question: 'Which ancient civilization built the pyramids of Giza?', options: ['Ancient Egyptians', 'Mesopotamians', 'Mayans', 'Romans'], correct_index: 0, explanation: 'The Giza pyramids were built during Egypt\'s Old Kingdom.' },
      { question: 'What is 25% of 200?', options: ['50', '40', '25', '75'], correct_index: 0, explanation: '25% equals one-quarter; 200 / 4 = 50.' }
    ]
  }
];

async function getDailyQuiz(userId, timezone = 'Asia/Kolkata') {
  const prefs = await eduNotif.getNotificationPreferences(userId);
  const tz = timezone || prefs.timezone || 'Asia/Kolkata';
  const today = eduNotif.getLocalDateKey(tz);

  let row = (await query('SELECT * FROM daily_quizzes WHERE quiz_date = $1 LIMIT 1', [today]).catch(() => ({ rows: [] }))).rows?.[0];
  if (!row) {
    const dayNum = parseInt(today.replace(/-/g, ''), 10) || 1;
    const template = DAILY_QUIZ_BANK[dayNum % DAILY_QUIZ_BANK.length];
    let questions = template.questions;
    let topic = template.topic;
    try {
      const prompt = `Generate 5 fresh, engaging, age-appropriate school educational multiple-choice questions for today's Daily Quiz (${today}) covering mixed subjects (Math, Science, Reading, Geography, Logic). Return ONLY valid JSON array of 5 objects: [{"question":"...","options":["A","B","C","D"],"correct_index":0,"explanation":"..."}]`;
      const raw = await aiService.callAI(prompt, { temperature: 0.4 }).catch(() => '');
      const m = String(raw || '').match(/\[[\s\S]*\]/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (Array.isArray(parsed) && parsed.length === 5) {
          questions = parsed.map(q => ({
            question: String(q.question || '').trim(),
            options: Array.isArray(q.options) ? q.options.slice(0, 4).map(String) : ['A', 'B', 'C', 'D'],
            correct_index: Math.min(3, Math.max(0, parseInt(q.correct_index, 10) || 0)),
            explanation: String(q.explanation || '').trim()
          }));
          topic = 'Daily Mixed Challenge';
        }
      }
    } catch (_) {}

    await query(
      'INSERT INTO daily_quizzes (quiz_date, topic, title, questions_json) VALUES ($1, $2, $3, $4)',
      [today, topic, `Daily Quiz — ${today}`, JSON.stringify(questions)]
    ).catch(() => {});
    row = (await query('SELECT * FROM daily_quizzes WHERE quiz_date = $1 LIMIT 1', [today]).catch(() => ({ rows: [] }))).rows?.[0];
  }

  const attempt = (await query('SELECT * FROM daily_quiz_attempts WHERE user_id = $1 AND quiz_date = $2 LIMIT 1', [userId, today]).catch(() => ({ rows: [] }))).rows?.[0];
  const parsedQuestions = row ? JSON.parse(row.questions_json || '[]') : DAILY_QUIZ_BANK[0].questions;

  return {
    quiz_date: today,
    topic: row?.topic || 'Daily Mixed Challenge',
    title: row?.title || `Daily Quiz — ${today}`,
    completed: !!attempt,
    attempt: attempt ? {
      score: attempt.score,
      total_questions: attempt.total_questions,
      completed_at: attempt.completed_at
    } : null,
    questions: parsedQuestions.map((q, idx) => ({
      index: idx,
      question: q.question,
      options: q.options,
      ...(attempt ? { correct_index: q.correct_index, explanation: q.explanation } : {})
    }))
  };
}

async function submitDailyQuiz(userId, answers = [], timezone = 'Asia/Kolkata') {
  const prefs = await eduNotif.getNotificationPreferences(userId);
  const tz = timezone || prefs.timezone || 'Asia/Kolkata';
  const today = eduNotif.getLocalDateKey(tz);

  const existing = await query('SELECT * FROM daily_quiz_attempts WHERE user_id = $1 AND quiz_date = $2 LIMIT 1', [userId, today]).catch(() => ({ rows: [] }));
  if (existing.rows && existing.rows[0]) {
    return { already_completed: true, attempt: existing.rows[0] };
  }

  const row = (await query('SELECT * FROM daily_quizzes WHERE quiz_date = $1 LIMIT 1', [today]).catch(() => ({ rows: [] }))).rows?.[0];
  const questions = row ? JSON.parse(row.questions_json || '[]') : DAILY_QUIZ_BANK[0].questions;
  let score = 0;
  const breakdown = questions.map((q, i) => {
    const chosen = parseInt(answers[i], 10);
    const isCorrect = chosen === q.correct_index;
    if (isCorrect) score++;
    return { index: i, chosen, correct_index: q.correct_index, is_correct: isCorrect, explanation: q.explanation };
  });

  await query(
    'INSERT INTO daily_quiz_attempts (user_id, quiz_date, score, total_questions, answers_json) VALUES ($1, $2, $3, $4, $5)',
    [userId, today, score, questions.length, JSON.stringify(answers)]
  );

  // Also update daily streak cleanly
  const streak = await updateDailyLearningStreak(userId, { won: score >= Math.ceil(questions.length / 2), isMatch: false, timezone: tz });

  return {
    already_completed: false,
    quiz_date: today,
    score,
    total_questions: questions.length,
    percent: Math.round((score / Math.max(1, questions.length)) * 100),
    breakdown,
    streak
  };
}

/**
 * Timezone-aware daily streak updater:
 * - First attempt ever -> streak = 1
 * - Same calendar day -> keep current streak (no more than 1 streak day per calendar day!)
 * - Consecutive calendar day -> current_streak + 1
 * - Missed >= 1 day -> reset streak = 1
 */
async function updateDailyLearningStreak(userId, { won = true, draw = false, isMatch = true, timezone = 'Asia/Kolkata' } = {}) {
  const prefs = await eduNotif.getNotificationPreferences(userId);
  const tz = timezone || prefs.timezone || 'Asia/Kolkata';
  const today = eduNotif.getLocalDateKey(tz);

  // Compute yesterday's YYYY-MM-DD in the same timezone
  const yDate = new Date(Date.now() - 86400000);
  const yesterday = eduNotif.getLocalDateKey(tz, yDate);

  const curRes = await query('SELECT * FROM student_streaks WHERE user_id = $1 LIMIT 1', [userId]).catch(() => ({ rows: [] }));
  const cur = curRes.rows && curRes.rows[0];

  let nextStreak = 1;
  let longest = 1;
  let lossStreak = 0;
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let matches = 0;

  if (cur) {
    if (cur.last_attempt_date === today) {
      nextStreak = Math.max(1, Number(cur.current_streak) || 1);
    } else if (cur.last_attempt_date === yesterday) {
      nextStreak = (Number(cur.current_streak) || 0) + 1;
    } else {
      nextStreak = 1;
    }
    longest = Math.max(nextStreak, Number(cur.longest_streak) || 0);
    wins = Number(cur.total_wins) || 0;
    losses = Number(cur.total_losses) || 0;
    draws = Number(cur.total_draws) || 0;
    matches = Number(cur.total_matches) || 0;
    lossStreak = Number(cur.loss_streak) || 0;
  }

  if (isMatch) {
    matches += 1;
    if (draw) {
      draws += 1;
      lossStreak = 0;
    } else if (won) {
      wins += 1;
      lossStreak = 0;
    } else {
      losses += 1;
      lossStreak += 1;
    }
  }

  if (cur) {
    await query(
      `UPDATE student_streaks
       SET current_streak = $1, longest_streak = $2, last_attempt_date = $3,
           loss_streak = $4, total_wins = $5, total_losses = $6, total_draws = $7,
           total_matches = $8, timezone = $9, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = $10`,
      [nextStreak, longest, today, lossStreak, wins, losses, draws, matches, tz, userId]
    );
  } else {
    await query(
      `INSERT INTO student_streaks
       (user_id, current_streak, longest_streak, last_attempt_date, loss_streak, total_wins, total_losses, total_draws, total_matches, timezone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [userId, nextStreak, longest, today, lossStreak, wins, losses, draws, matches, tz]
    );
  }

  // Send streak earned or supportive loss-streak notification (respecting prefs & quiet hours & dedupe)
  if (!cur || cur.last_attempt_date !== today) {
    await eduNotif.dispatchEduNotification(userId, 'streak_status', {
      title: `Streak: ${nextStreak} day${nextStreak === 1 ? '' : 's'}!`,
      message: nextStreak === 1
        ? 'You started a fresh learning streak today. Come back tomorrow to make it 2!'
        : `Awesome consistency! You reached a ${nextStreak}-day learning streak.`,
      dedupeKey: `streak_earned_${today}`,
      link: '/student?module=battlegrounds'
    });
  }
  if (isMatch && !won && !draw && lossStreak >= 2) {
    await eduNotif.dispatchEduNotification(userId, 'loss_streak_support', {
      title: 'Keep going — every round builds mastery!',
      message: 'Tough matches happen to everyone. Try a quick Daily Quiz or Practice Bot round to warm up!',
      dedupeKey: `loss_support_${today}_${lossStreak}`,
      link: '/student?module=learn'
    });
  }

  return {
    current_streak: nextStreak,
    longest_streak: longest,
    last_attempt_date: today,
    loss_streak: lossStreak,
    total_wins: wins,
    total_losses: losses,
    total_draws: draws,
    total_matches: matches
  };
}

/**
 * Generate a personalized, encouraging Report Card from real quiz, daily quiz, and Battleground scores.
 */
async function generateStudentReportCard(userId) {
  const userRow = (await query('SELECT id, name, class FROM users WHERE id = $1 LIMIT 1', [userId]).catch(() => ({ rows: [] }))).rows?.[0] || { name: 'Student' };

  const quizAttempts = (await query(
    `SELECT qa.score, qa.total_questions, qa.completed_at, COALESCE(q.subject, q.title, 'General') AS topic
     FROM quiz_attempts qa
     LEFT JOIN quizzes q ON qa.quiz_id = q.id
     WHERE qa.user_id = $1
     ORDER BY qa.completed_at DESC LIMIT 50`,
    [userId]
  ).catch(() => ({ rows: [] }))).rows || [];

  const dailyAttempts = (await query(
    'SELECT score, total_questions, quiz_date FROM daily_quiz_attempts WHERE user_id = $1 ORDER BY quiz_date DESC LIMIT 30',
    [userId]
  ).catch(() => ({ rows: [] }))).rows || [];

  const bgMatches = (await query(
    `SELECT topic_name, player1_id, player2_id, p1_correct, p2_correct, questions_json, winner_id, completed_at
     FROM battleground_matches
     WHERE (player1_id = $1 OR player2_id = $1) AND status = 'completed'
     ORDER BY completed_at DESC LIMIT 30`,
    [userId]
  ).catch(() => ({ rows: [] }))).rows || [];

  const topicMap = new Map();
  const addTopicSample = (topic, correct, total) => {
    const key = String(topic || 'General').trim() || 'General';
    const prev = topicMap.get(key) || { topic: key, correct: 0, total: 0, attempts: 0 };
    prev.correct += Number(correct) || 0;
    prev.total += Math.max(1, Number(total) || 1);
    prev.attempts += 1;
    topicMap.set(key, prev);
  };

  for (const a of quizAttempts) addTopicSample(a.topic, a.score, a.total_questions);
  for (const d of dailyAttempts) addTopicSample('Daily Quiz', d.score, d.total_questions);
  for (const m of bgMatches) {
    const isP1 = Number(m.player1_id) === Number(userId);
    const qLen = (() => { try { return JSON.parse(m.questions_json || '[]').length || 5; } catch (_) { return 5; } })();
    addTopicSample(m.topic_name || 'Battleground', isP1 ? m.p1_correct : m.p2_correct, qLen);
  }

  const breakdown = Array.from(topicMap.values()).map(t => ({
    ...t,
    accuracy: Math.round((t.correct / Math.max(1, t.total)) * 100)
  }));

  const totalCorrect = breakdown.reduce((s, b) => s + b.correct, 0);
  const totalQuestions = breakdown.reduce((s, b) => s + b.total, 0);
  const overallAccuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

  const strengths = breakdown.filter(b => b.accuracy >= 75).map(b => `${b.topic} (${b.accuracy}%)`);
  const toImprove = breakdown.filter(b => b.accuracy < 75).map(b => `${b.topic} (${b.accuracy}%)`);

  let nextSteps = [];
  if (totalQuestions === 0) {
    nextSteps = [
      'Complete today\'s Daily Quiz to establish your baseline score.',
      'Read an e-library book or return a borrowed book to unlock your first Book Quiz.',
      'Try a friendly Battleground match to build a daily learning streak.'
    ];
  } else {
    if (toImprove.length > 0) {
      nextSteps.push(`Review key concepts in ${toImprove[0].split(' (')[0]} and try a short quiz to boost confidence.`);
    }
    if (strengths.length > 0) {
      nextSteps.push(`Great momentum in ${strengths[0].split(' (')[0]} — challenge yourself with a 1v1 Battleground round!`);
    }
    nextSteps.push('Keep reading a few pages daily and record your progress to unlock new book quizzes.');
  }

  const encouragement = totalQuestions === 0
    ? `Welcome, ${userRow.name}! Your learning journey is ready — take your first quiz to populate your Report Card.`
    : overallAccuracy >= 80
      ? `Outstanding work, ${userRow.name}! Your ${overallAccuracy}% accuracy shows strong consistency and curiosity.`
      : overallAccuracy >= 60
        ? `Steady progress, ${userRow.name}! You're building solid foundations at ${overallAccuracy}% accuracy.`
        : `Great effort showing up, ${userRow.name}! Every quiz you complete helps strengthen your understanding.`;

  const streakRow = (await query('SELECT * FROM student_streaks WHERE user_id = $1 LIMIT 1', [userId]).catch(() => ({ rows: [] }))).rows?.[0] || {};

  return {
    student_name: userRow.name,
    class_name: userRow.class || '',
    overall_accuracy: overallAccuracy,
    total_assessments: quizAttempts.length + dailyAttempts.length + bgMatches.length,
    total_correct: totalCorrect,
    total_questions: totalQuestions,
    current_streak: Number(streakRow.current_streak) || 0,
    longest_streak: Number(streakRow.longest_streak) || 0,
    breakdown,
    strengths,
    topics_to_improve: toImprove,
    next_steps: nextSteps,
    encouragement
  };
}

module.exports = {
  recordReadingProgress,
  getStudentReadingProgress,
  getBookQuizStatusList,
  generateBookQuiz,
  getDailyQuiz,
  submitDailyQuiz,
  updateDailyLearningStreak,
  generateStudentReportCard
};
