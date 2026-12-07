const express = require('express');
const router = express.Router();
const learningSvc = require('../services/studentLearningService');
const eduNotif = require('../services/eduNotificationService');

function requireLoggedInStudent(req, res, next) {
  const uid = req.session && (req.session.user_id || req.session.userId || (req.user && req.user.id));
  if (!uid) {
    return res.status(401).json({ success: false, error: 'Please sign in to continue.' });
  }
  req.eduUserId = Number(uid);
  req.eduSchoolCode = (req.session && req.session.school_code) || 'DEMO01';
  next();
}

// ── 1. Student Reading Progress (Physical & E-Library) ──────────────
router.get('/reading-progress', requireLoggedInStudent, async (req, res) => {
  try {
    const items = await learningSvc.getStudentReadingProgress(req.eduUserId);
    res.json({ success: true, items });
  } catch (err) {
    console.error('[EDU] Get reading progress error:', err);
    res.status(500).json({ success: false, error: 'Could not load reading progress.' });
  }
});

router.post('/reading-progress', requireLoggedInStudent, async (req, res) => {
  try {
    const { book_id, digital_content_id, current_page, total_pages, status, notes } = req.body || {};
    if (!book_id && !digital_content_id) {
      return res.status(400).json({ success: false, error: 'Please select a book first.' });
    }
    const saved = await learningSvc.recordReadingProgress(req.eduUserId, {
      bookId: book_id ? Number(book_id) : null,
      digitalContentId: digital_content_id ? Number(digital_content_id) : null,
      currentPage: current_page,
      totalPages: total_pages,
      status,
      notes
    });
    res.json({ success: true, progress: saved });
  } catch (err) {
    console.error('[EDU] Save reading progress error:', err);
    res.status(500).json({ success: false, error: 'Could not save reading progress.' });
  }
});

// ── 1b. Student Reading Goals (assigned by Librarian) ──────────────────
router.get('/reading-goals', requireLoggedInStudent, async (req, res) => {
  try {
    const db = require('../db');
    const targetUserId = (req.session && req.session.activeChildId) ? Number(req.session.activeChildId) : req.eduUserId;
    const r = await db.query('SELECT * FROM reading_goals WHERE user_id = $1 ORDER BY id DESC LIMIT 20', [targetUserId]).catch(() => ({ rows: [] }));
    res.json({ success: true, goals: r.rows || [] });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not load reading goals.' });
  }
});

// ── 2. Book Quizzes (Physical Return Lock & E-Library Progress-Based) ─
router.get('/book-quizzes', requireLoggedInStudent, async (req, res) => {
  try {
    const items = await learningSvc.getBookQuizStatusList(req.eduUserId, req.eduSchoolCode);
    res.json({ success: true, items });
  } catch (err) {
    console.error('[EDU] List book quizzes error:', err);
    res.status(500).json({ success: false, error: 'Could not load book quizzes.' });
  }
});

router.post('/book-quizzes/generate', requireLoggedInStudent, async (req, res) => {
  try {
    const { book_id, digital_content_id } = req.body || {};
    const quiz = await learningSvc.generateBookQuiz(req.eduUserId, {
      bookId: book_id ? Number(book_id) : null,
      digitalContentId: digital_content_id ? Number(digital_content_id) : null
    });
    if (quiz.locked) {
      return res.status(403).json({ success: false, locked: true, error: quiz.error });
    }
    res.json({ success: true, quiz });
  } catch (err) {
    console.error('[EDU] Generate book quiz error:', err);
    res.status(500).json({ success: false, error: 'Could not generate quiz right now.' });
  }
});

// ── 3. Personalized Report Card ───────────────────────────────────────
router.get('/report-card', requireLoggedInStudent, async (req, res) => {
  try {
    const report = await learningSvc.generateStudentReportCard(req.eduUserId);
    res.json({ success: true, report });
  } catch (err) {
    console.error('[EDU] Report card error:', err);
    res.status(500).json({ success: false, error: 'Could not load report card.' });
  }
});

// ── 4. Daily Quiz ─────────────────────────────────────────────────────
router.get('/daily-quiz', requireLoggedInStudent, async (req, res) => {
  try {
    const tz = req.query.tz || undefined;
    const quiz = await learningSvc.getDailyQuiz(req.eduUserId, tz);
    res.json({ success: true, quiz });
  } catch (err) {
    console.error('[EDU] Daily quiz error:', err);
    res.status(500).json({ success: false, error: 'Could not load today\'s Daily Quiz.' });
  }
});

router.post('/daily-quiz/submit', requireLoggedInStudent, async (req, res) => {
  try {
    const { answers, timezone } = req.body || {};
    const result = await learningSvc.submitDailyQuiz(req.eduUserId, Array.isArray(answers) ? answers : [], timezone);
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[EDU] Submit daily quiz error:', err);
    res.status(500).json({ success: false, error: 'Could not submit Daily Quiz.' });
  }
});

// ── 5. Configurable Notification Preferences & Daily Nudges ───────────
router.get('/notifications/preferences', requireLoggedInStudent, async (req, res) => {
  try {
    const preferences = await eduNotif.getNotificationPreferences(req.eduUserId);
    res.json({ success: true, preferences });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not load notification preferences.' });
  }
});

router.post('/notifications/preferences', requireLoggedInStudent, async (req, res) => {
  try {
    const preferences = await eduNotif.saveNotificationPreferences(req.eduUserId, req.body || {});
    res.json({ success: true, preferences });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not save notification preferences.' });
  }
});

router.post('/notifications/check-nudges', requireLoggedInStudent, async (req, res) => {
  try {
    await eduNotif.checkAndSendDailyNudges(req.eduUserId);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to check notifications.' });
  }
});

module.exports = router;
