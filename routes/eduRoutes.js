const express = require('express');
const router = express.Router();
const learningSvc = require('../services/studentLearningService');
const eduNotif = require('../services/eduNotificationService');
const bgSvc = require('../services/battlegroundService');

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

// ── 6. Learning Battleground (Topics, Matchmaking, Friends, Invites) ──
router.get('/battleground/overview', requireLoggedInStudent, async (req, res) => {
  try {
    const [topicsData, streak, history, friendsData, invitations] = await Promise.all([
      bgSvc.getTopicsAndVotes(req.eduUserId),
      bgSvc.getStudentStreak(req.eduUserId),
      bgSvc.getMatchHistory(req.eduUserId),
      bgSvc.listFriendsAndRequests(req.eduUserId),
      bgSvc.getInvitations(req.eduUserId)
    ]);
    res.json({
      success: true,
      ...topicsData,
      streak,
      history,
      ...friendsData,
      invitations
    });
  } catch (err) {
    console.error('[EDU] Battleground overview error:', err);
    res.status(500).json({ success: false, error: 'Could not load Learning Battleground.' });
  }
});

router.post('/battleground/topics/vote', requireLoggedInStudent, async (req, res) => {
  try {
    const topicId = parseInt(req.body?.topic_id, 10);
    if (!topicId) return res.status(400).json({ success: false, error: 'Topic is required.' });
    const data = await bgSvc.voteForTopic(req.eduUserId, topicId);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not record topic vote.' });
  }
});

router.get('/battleground/friends/search', requireLoggedInStudent, async (req, res) => {
  try {
    const players = await bgSvc.searchSafePlayers(req.eduUserId, req.query.q || '');
    res.json({ success: true, players });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not search players.' });
  }
});

router.post('/battleground/friends/request', requireLoggedInStudent, async (req, res) => {
  try {
    const result = await bgSvc.sendFriendRequest(req.eduUserId, req.body?.player_ref || '');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not send friend request.' });
  }
});

router.post('/battleground/friends/respond', requireLoggedInStudent, async (req, res) => {
  try {
    const result = await bgSvc.respondFriendRequest(req.eduUserId, req.body?.request_id, req.body?.action);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not respond to friend request.' });
  }
});

router.post('/battleground/invite', requireLoggedInStudent, async (req, res) => {
  try {
    const result = await bgSvc.sendMatchInvite(req.eduUserId, req.body?.player_ref, req.body?.topic_slug || 'mathematics');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not send match invitation.' });
  }
});

router.post('/battleground/invite/respond', requireLoggedInStudent, async (req, res) => {
  try {
    const result = await bgSvc.respondToInvite(req.eduUserId, req.body?.invite_id, req.body?.action);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not respond to match invitation.' });
  }
});

router.post('/battleground/matchmaking/enter', requireLoggedInStudent, async (req, res) => {
  try {
    const result = await bgSvc.enterRandomMatchmaking(req.eduUserId, req.body?.topic_slug || 'mathematics');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not enter matchmaking.' });
  }
});

router.post('/battleground/matchmaking/cancel', requireLoggedInStudent, async (req, res) => {
  try {
    const result = await bgSvc.cancelMatchmaking(req.eduUserId, req.body?.match_id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not cancel matchmaking.' });
  }
});

router.post('/battleground/matchmaking/practice-bot', requireLoggedInStudent, async (req, res) => {
  try {
    const result = await bgSvc.startPracticeBotMatch(req.eduUserId, req.body?.match_id, req.body?.topic_slug || 'mathematics');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not start Practice Bot match.' });
  }
});

router.get('/battleground/match/:id', requireLoggedInStudent, async (req, res) => {
  try {
    const match = await bgSvc.getMatchState(req.eduUserId, Number(req.params.id));
    if (!match) return res.status(404).json({ success: false, error: 'Match not found.' });
    res.json({ success: true, match });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not load match state.' });
  }
});

router.post('/battleground/match/:id/progress', requireLoggedInStudent, async (req, res) => {
  try {
    const match = await bgSvc.updateMatchProgress(req.eduUserId, Number(req.params.id), Number(req.body?.answered || 0), req.body?.answers || []);
    res.json({ success: true, match });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not update match progress.' });
  }
});

router.post('/battleground/match/:id/submit', requireLoggedInStudent, async (req, res) => {
  try {
    const result = await bgSvc.submitMatchAnswers(req.eduUserId, Number(req.params.id), req.body?.answers || [], req.body?.timezone);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not submit match answers.' });
  }
});

module.exports = router;
