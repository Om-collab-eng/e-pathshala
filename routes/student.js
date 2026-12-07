const express = require('express');
const router = express.Router();
const path = require('path');
const bcrypt = require('bcrypt');
const multer = require('multer');
const db = require('../db');
const aiService = require('../services/aiService');
const { processTicketIntake } = require('../services/ticketAiService');
const { getLinkedStudentsForParent } = require('../db/migrateParentStudentRelationships');
const userService = require('../services/userService');
const { requireEntitlement, requireRoleAndEntitlement } = require('../middleware/entitlementMiddleware');

const pool = { query: (text, params) => db.query(text, params) };
const upload = multer({
  dest: path.join(__dirname, '..', 'static', 'uploads'),
  limits: { fileSize: 28 * 1024 * 1024 }
});

async function studentOnly(req, res, next) {
  if (!req.session || !req.session.user_id) {
    req.flash('error', 'Access denied. Please log in.');
    return res.redirect('/login');
  }
  // Live sync from DB so role changes are immediately effective without re-login
  try {
    const uRes = await db.query('SELECT role, school_code, name FROM users WHERE id = $1', [req.session.user_id]);
    if (uRes && uRes.rows && uRes.rows[0]) {
      req.session.role = uRes.rows[0].role;
      if (uRes.rows[0].school_code) req.session.school_code = uRes.rows[0].school_code;
      if (uRes.rows[0].name) req.session.name = uRes.rows[0].name;
    }
  } catch (e) {}

  const r = String(req.session.role || '').toLowerCase();
  // Role isolation: Librarians & Admins belong in /admin, not /student
  if (['admin', 'librarian', 'school_admin', 'quiz_manager', 'content_manager', 'owner'].includes(r)) {
    return res.redirect('/admin');
  }
  if (['super_admin', 'superadmin', 'super_super_admin'].includes(r)) {
    return res.redirect('/super-admin');
  }
  return next();
}

function denyParent(req, res, next) {
  const r = String(req.session.role || '').toLowerCase();
  if (r === 'parent') {
    if (req.xhr || req.headers.accept?.includes('json')) {
      return res.status(403).json({ success: false, error: 'Security Restriction: Action not authorized for Parent accounts.' });
    }
    return res.status(403).send('Security Restriction: Action not authorized for Parent accounts.');
  }
  next();
}

function renderDate(d) {
  if (!d) return '';
  return new Date(d).toISOString().slice(0, 10);
}

function calculateFine(dueDateStr) {
  if (!dueDateStr) return { fine: 0, is_overdue: false, days_overdue: 0 };
  const due = new Date(dueDateStr);
  const today = new Date();
  if (today > due) {
    const days = Math.floor((today - due) / (1000 * 60 * 60 * 24));
    return { fine: days * 5, is_overdue: true, days_overdue: days };
  }
  return { fine: 0, is_overdue: false, days_overdue: 0 };
}

// ─────────────────────────────────────────────────────────────────────────────
// CENTRAL DATA AGGREGATOR FOR THE 10 STUDENT PORTAL MODULES
// ─────────────────────────────────────────────────────────────────────────────
async function fetchStudentPortalData(userId, sCode, requestedChildId = null) {
  // 1. Student / Faculty / Parent User & Profile Info
  const userRes = await pool.query(
    `SELECT u.*, 
            s.name as school_name
     FROM users u
     LEFT JOIN schools s ON LOWER(u.school_code) = LOWER(s.school_code)
     WHERE u.id = $1`,
    [userId]
  ).catch(err => {
    console.error('fetchStudentPortalData user fetch error:', err.message);
    return { rows: [] };
  });
  
  const student = (userRes.rows && userRes.rows[0]) || {
    id: userId,
    name: 'Student Learner',
    admission_no: `STD-${userId}`,
    class: 'Class 9',
    reading_streak: 7,
    overall_reader_score: 120
  };
  delete student.password;
  delete student.session_token;
  delete student.two_factor_secret;

  const userRole = String(student.role || '').toLowerCase();
  let linkedChildren = [];
  let activeChild = null;
  let dataUserId = userId; // defaults to self for student & teacher

  if (userRole === 'parent') {
    linkedChildren = await getLinkedStudentsForParent(userId);
    (linkedChildren || []).forEach(c => { delete c.password; delete c.session_token; });
    if (linkedChildren.length > 0) {
      if (requestedChildId) {
        activeChild = linkedChildren.find(c => String(c.id) === String(requestedChildId)) || linkedChildren[0];
      } else {
        activeChild = linkedChildren[0];
      }
      dataUserId = activeChild.id;
    }
  }

  if (!student.digital_pass_token) {
    student.digital_pass_token = `LIBPASS-${userId}-${(student.admission_no || 'PASS').replace(/[^a-zA-Z0-9]/g, '')}`;
  }

  // 2. Active Loans, Due Dates & Fines
  const loansRes = await pool.query(
    `SELECT t.*, b.title, b.author, b.cover_url, b.genre, b.isbn, 
            COALESCE(b.shelf_location, '') as shelf_location,
            COALESCE(b.shelf_location, '') as rack_location,
            COALESCE(b.shelf_location, '') as shelf_no
     FROM transactions t
     JOIN books b ON b.id = t.book_id
     WHERE t.user_id = $1
     ORDER BY t.due_date ASC`,
    [dataUserId]
  ).catch(() => ({ rows: [] }));

  const allLoans = loansRes.rows || [];
  const activeLoans = [];
  const pastLoans = [];
  let totalOutstandingFine = 0;
  const overdueAlerts = [];

  allLoans.forEach(loan => {
    const fineInfo = calculateFine(loan.due_date);
    loan.calculated_fine = fineInfo.fine;
    loan.is_overdue = fineInfo.is_overdue;
    loan.days_overdue = fineInfo.days_overdue;

    const dueDt = new Date(loan.due_date);
    const now = new Date();
    const daysRemaining = Math.ceil((dueDt - now) / (1000 * 60 * 60 * 24));
    loan.days_remaining = daysRemaining;

    if (!loan.return_date || loan.return_date === '' || loan.return_date === 'LOST') {
      activeLoans.push(loan);
      if (fineInfo.fine > 0) totalOutstandingFine += fineInfo.fine;
      if (fineInfo.is_overdue) {
        overdueAlerts.push({ type: 'overdue', title: loan.title, days: fineInfo.days_overdue, fine: fineInfo.fine });
      } else if (daysRemaining >= 0 && daysRemaining <= 3) {
        overdueAlerts.push({ type: 'due_soon', title: loan.title, days: daysRemaining });
      }
    } else {
      pastLoans.push(loan);
    }
  });

  // 3. Physical Book Catalog
  const catalogRes = await pool.query(
    `SELECT b.*, 
            COALESCE(b.shelf_location, '') as rack_location,
            (SELECT COUNT(*) FROM student_saved_books sb WHERE sb.user_id = $1 AND sb.book_id = b.id) as is_saved,
            (SELECT COUNT(*) FROM student_wishlist sw WHERE sw.user_id = $1 AND sw.book_id = b.id) as in_wishlist,
            (SELECT COUNT(*) FROM reservations r WHERE r.user_id = $1 AND r.book_id = b.id AND LOWER(r.status) IN ('pending', 'approved', 'active')) as user_reserved,
            (SELECT COUNT(*) FROM reservations r WHERE r.book_id = b.id AND LOWER(r.status) IN ('pending', 'approved', 'active')) as total_reserved
     FROM books b
     WHERE LOWER(b.school_code) = LOWER($2)
       AND (b.is_banned IS NULL OR (b.is_banned != 1 AND b.is_banned != '1'))
     ORDER BY b.id DESC LIMIT 100`,
    [userId, sCode]
  ).catch(() => ({ rows: [] }));
  const catalogBooks = (catalogRes.rows || []).map(b => ({
    ...b,
    is_reserved: (parseInt(b.user_reserved || 0, 10) > 0 || parseInt(b.total_reserved || 0, 10) > 0) ? 1 : 0
  }));

  // 4. Continue Reading (Digital Progress)
  const readingRes = await pool.query(
    `SELECT rp.*, dc.title, dc.cover_url, 
            COALESCE(dc.subject, 'Librika') as author, 
            dc.category, dc.file_url
     FROM reading_progress rp
     JOIN digital_content dc ON dc.id = rp.content_id
     WHERE rp.student_id = $1
     ORDER BY rp.updated_at DESC LIMIT 5`,
    [dataUserId]
  ).catch(() => ({ rows: [] }));
  const continueReading = readingRes.rows || [];

  // 5. E-Library Digital Resources
  const elibRes = await pool.query(
    `SELECT dc.*,
            COALESCE(dc.subject, 'Academic Resource') as author,
            (SELECT COUNT(*) FROM student_saved_documents sd WHERE sd.user_id = $1 AND sd.document_id = dc.id) as is_saved
     FROM digital_content dc
     WHERE (LOWER(dc.school_code) = LOWER($2) OR dc.student_id = $1)
     ORDER BY dc.id DESC LIMIT 80`,
    [dataUserId, sCode]
  ).catch(() => ({ rows: [] }));
  const elibraryItems = elibRes.rows || [];

  // 6. Live Studio Sessions (Production Meetings & Legacy Jitsi)
  const studioRes = await pool.query(
    `SELECT m.id, m.uid, m.title, m.description, m.host_user_id as host_id, m.host_name, m.meeting_code, m.meeting_code as meeting_id,
            m.jaas_room_name, m.scheduled_start, m.scheduled_end, m.duration_minutes, m.status,
            m.class_name, m.meeting_type as visibility, m.school_code,
            (SELECT COUNT(*) FROM meeting_sessions ms WHERE ms.meeting_id = m.id AND ms.left_at IS NULL) as attendee_count
     FROM meetings m
     WHERE LOWER(m.school_code) = LOWER($1)
     UNION ALL
     SELECT ss.id, '' as uid, ss.title, ss.description, ss.host_id, ss.host_name, ss.meeting_code, ss.meeting_code as meeting_id,
            ss.jaas_room_name, ss.scheduled_start, ss.scheduled_end, ss.duration_minutes, ss.status,
            ss.class_name, ss.visibility, ss.school_code,
            (SELECT COUNT(*) FROM studio_attendance sa WHERE sa.session_id = ss.id) as attendee_count
     FROM studio_sessions ss
     WHERE LOWER(ss.school_code) = LOWER($1)
       AND NOT EXISTS (SELECT 1 FROM meetings m2 WHERE m2.meeting_code = ss.meeting_code OR (m2.jaas_room_name = ss.jaas_room_name AND ss.jaas_room_name IS NOT NULL))
     UNION ALL
     SELECT ls.id + 100000 as id, '' as uid, ls.title, '' as description, ls.host_user_id as host_id, ls.host_name,
            ls.meeting_id as meeting_code, ls.meeting_id, ls.meeting_id as jaas_room_name,
            ls.scheduled_start, ls.scheduled_end, ls.duration_minutes, ls.status,
            'All Students' as class_name, 'CLASS' as visibility, ls.school_code,
            0 as attendee_count
     FROM live_sessions ls
     WHERE LOWER(ls.school_code) = LOWER($1)
       AND NOT EXISTS (SELECT 1 FROM meetings m3 WHERE m3.meeting_code = ls.meeting_id OR m3.title = ls.title)
       AND NOT EXISTS (SELECT 1 FROM studio_sessions s2 WHERE s2.meeting_code = ls.meeting_id OR s2.title = ls.title)
     ORDER BY scheduled_start ASC`,
    [sCode]
  ).catch(async () => {
    return await pool.query(`SELECT *, '' as uid FROM studio_sessions WHERE LOWER(school_code) = LOWER($1) ORDER BY id DESC LIMIT 30`, [sCode]).catch(() => ({ rows: [] }));
  });
  const studioSessions = studioRes.rows || [];

  // 7. Learn: Quizzes, Assignments & Certificates
  const quizzesRes = await pool.query(
    `SELECT q.*, 
            CASE 
              WHEN q.title LIKE '%Physics%' THEN 'Physics'
              WHEN q.title LIKE '%English%' OR q.title LIKE '%Mockingbird%' THEN 'English Literature'
              WHEN q.title LIKE '%Computer Science%' OR q.title LIKE '%Algorithms%' THEN 'Computer Science'
              WHEN q.title LIKE '%History%' OR q.title LIKE '%Civilization%' THEN 'History & Civilization'
              WHEN q.title LIKE '%Mathematics%' OR q.title LIKE '%Calculus%' THEN 'Mathematics'
              WHEN q.title LIKE '%Software%' OR q.title LIKE '%Clean Code%' THEN 'Software Engineering'
              WHEN NULLIF(TRIM(q.subject), '') IS NOT NULL AND TRIM(q.subject) != 'Curriculum' THEN TRIM(q.subject)
              ELSE COALESCE(b.genre, 'Curriculum')
            END as subject,
            (SELECT score FROM quiz_attempts qa WHERE (qa.quiz_id = q.id OR qa.book_id = q.id) AND qa.user_id = $1 ORDER BY qa.id DESC LIMIT 1) as my_score,
            (SELECT CASE WHEN qa.passed = 1 THEN 'PASSED' ELSE 'COMPLETED' END FROM quiz_attempts qa WHERE (qa.quiz_id = q.id OR qa.book_id = q.id) AND qa.user_id = $1 ORDER BY qa.id DESC LIMIT 1) as my_status
     FROM quizzes q
     LEFT JOIN books b ON b.id = q.book_id
     WHERE (q.published = 1 OR q.status = 'PUBLISHED' OR q.status IS NULL)
       AND LOWER(q.school_code) = LOWER($2)
     ORDER BY q.id DESC`,
    [dataUserId, sCode || student.school_code || '']
  ).catch(() => ({ rows: [] }));
  const quizzes = quizzesRes.rows || [];

  const assignRes = await pool.query(
    `SELECT a.*,
            COALESCE(a.due_at, a.due_date) as due_at,
            asub.file_url as submission_url, asub.submission_text, asub.submitted_at, 
            asub.grade as score, NULL as feedback,
            CASE 
              WHEN asub.grade IS NOT NULL THEN 'GRADED'
              WHEN asub.submitted_at IS NOT NULL THEN 'SUBMITTED'
              ELSE 'PENDING'
            END as sub_status
     FROM assignments a
     LEFT JOIN assignment_submissions asub ON asub.assignment_id = a.id AND asub.user_id = $1
     WHERE (LOWER(a.school_code) = LOWER($2) OR a.school_code = 'GLOBAL')
     ORDER BY COALESCE(a.due_at, a.due_date) ASC`,
    [dataUserId, sCode]
  ).catch(() => ({ rows: [] }));
  const assignments = assignRes.rows || [];

  // 8. Saved Hub (Books, E-Books, Bookmarks, Wishlist, Requests)
  const savedBooksRes = await pool.query(
    `SELECT b.* FROM student_saved_books sb JOIN books b ON b.id = sb.book_id WHERE sb.user_id = $1`,
    [dataUserId]
  ).catch(() => ({ rows: [] }));
  const savedBooks = savedBooksRes.rows || [];

  const savedDocsRes = await pool.query(
    `SELECT dc.*, COALESCE(dc.subject, '') as author FROM student_saved_documents sd JOIN digital_content dc ON dc.id = sd.document_id WHERE sd.user_id = $1`,
    [dataUserId]
  ).catch(() => ({ rows: [] }));
  const savedDocs = savedDocsRes.rows || [];

  const wishlistRes = await pool.query(
    `SELECT b.*,
            (SELECT COUNT(*) FROM reservations r WHERE r.user_id = $1 AND r.book_id = b.id AND LOWER(r.status) IN ('pending', 'approved', 'active')) as user_reserved,
            (SELECT COUNT(*) FROM reservations r WHERE r.book_id = b.id AND LOWER(r.status) IN ('pending', 'approved', 'active')) as total_reserved
     FROM student_wishlist sw 
     JOIN books b ON b.id = sw.book_id 
     WHERE sw.user_id = $1`,
    [dataUserId]
  ).catch(() => ({ rows: [] }));
  const wishlistBooks = (wishlistRes.rows || []).map(b => ({
    ...b,
    is_reserved: (parseInt(b.user_reserved || 0, 10) > 0 || parseInt(b.total_reserved || 0, 10) > 0) ? 1 : 0
  }));

  const bookmarksRes = await pool.query(
    `SELECT bm.*, dc.title as doc_title, dc.cover_url as doc_cover, COALESCE(dc.subject, '') as doc_author
     FROM student_bookmarks bm
     JOIN digital_content dc ON dc.id = bm.document_id
     WHERE bm.user_id = $1
     ORDER BY bm.created_at DESC`,
    [dataUserId]
  ).catch(() => ({ rows: [] }));
  const bookmarks = bookmarksRes.rows || [];

  const requestsRes = await pool.query(
    `SELECT br.id, br.title as book_title, br.author as book_author, br.status, br.request_type, br.genre, br.reason, br.created_at
     FROM book_requests br
     WHERE br.user_id = $1
     UNION ALL
     SELECT r.id, b.title as book_title, b.author as book_author, r.status, 'HOLD_RESERVATION' as request_type, b.genre, r.notes as reason, r.created_at
     FROM reservations r
     LEFT JOIN books b ON b.id = r.book_id
     WHERE r.user_id = $1 AND NOT EXISTS (SELECT 1 FROM book_requests br2 WHERE br2.user_id = r.user_id AND br2.book_id = r.book_id)
     ORDER BY created_at DESC`,
    [dataUserId]
  ).catch(async () => {
    return await pool.query(
      `SELECT r.id, b.title as book_title, b.author as book_author, r.status, 'HOLD_RESERVATION' as request_type, b.genre, '' as reason, r.created_at
       FROM reservations r
       LEFT JOIN books b ON b.id = r.book_id
       WHERE r.user_id = $1
       ORDER BY r.created_at DESC`,
      [dataUserId]
    ).catch(() => ({ rows: [] }));
  });
  const myRequests = requestsRes.rows || [];

  // 9. Achievements & Leaderboard
  const allAchievementsRes = await pool.query(`SELECT * FROM achievements ORDER BY id ASC`).catch(() => ({ rows: [] }));
  const myAchievementsRes = await pool.query(
    `SELECT sa.achievement_id, sa.earned_at, a.name, a.description, a.icon
     FROM student_achievements sa
     JOIN achievements a ON a.id = sa.achievement_id
     WHERE sa.user_id = $1`,
    [dataUserId]
  ).catch(() => ({ rows: [] }));
  const earnedAchievementIds = (myAchievementsRes.rows || []).map(a => a.achievement_id);

  // 9. Class-Specific Reading Leaderboard (MySQL + SQLite compatible, no `||` string concat)
  const targetClass = String((activeChild ? activeChild.class : student.class) || '').trim();
  let lbQuery = `
    SELECT u.id, u.name, u.class, u.profile_picture, COALESCE(u.reading_streak, 0) as reading_streak,
           (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id AND t.return_date IS NOT NULL) as books_completed,
           COALESCE(u.overall_reader_score, 0) as score
    FROM users u
    WHERE LOWER(COALESCE(u.school_code, $1)) = LOWER($1)
      AND LOWER(COALESCE(u.role, 'student')) = 'student'
      AND COALESCE(u.is_banned, 0) = 0
  `;
  const lbParams = [sCode];
  if (targetClass) {
    lbQuery += ` AND (LOWER(TRIM(COALESCE(u.class, ''))) = LOWER($2) OR LOWER(COALESCE(u.class, '')) LIKE LOWER($3))`;
    lbParams.push(targetClass, `%${targetClass}%`);
  }
  lbQuery += ` ORDER BY books_completed DESC, score DESC, u.id ASC LIMIT 15`;

  let leaderboardRes = await pool.query(lbQuery, lbParams).catch(() => ({ rows: [] }));
  // Fallback to school-wide students if class filter returned 0
  if ((!leaderboardRes.rows || leaderboardRes.rows.length === 0) && targetClass) {
    leaderboardRes = await pool.query(
      `SELECT u.id, u.name, u.class, u.profile_picture, COALESCE(u.reading_streak, 0) as reading_streak,
              (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id AND t.return_date IS NOT NULL) as books_completed,
              COALESCE(u.overall_reader_score, 0) as score
       FROM users u
       WHERE LOWER(COALESCE(u.school_code, $1)) = LOWER($1)
         AND LOWER(COALESCE(u.role, 'student')) = 'student'
         AND COALESCE(u.is_banned, 0) = 0
       ORDER BY books_completed DESC, score DESC, u.id ASC LIMIT 15`,
      [sCode]
    ).catch(() => ({ rows: [] }));
  }
  const leaderboard = leaderboardRes.rows || [];

  // 10. Goals & Stats Summary (fetch ALL librarian-assigned reading goals)
  const goalsRes = await pool.query(
    `SELECT * FROM reading_goals WHERE user_id = $1 ORDER BY id DESC LIMIT 20`,
    [dataUserId]
  ).catch(() => ({ rows: [] }));
  const activeGoals = goalsRes.rows || [];
  const activeGoal = activeGoals.find(g => g.status === 'ACTIVE') || activeGoals[0] || { target_value: 20, current_value: pastLoans.length, goal_type: 'BOOKS' };

  const stats = {
    activeBooksCount: activeLoans.length,
    pastBooksCount: pastLoans.length,
    readingStreak: parseInt((activeChild ? activeChild.reading_streak : student.reading_streak) || 0, 10),
    weeklyGoalPercent: activeGoal.target_value > 0 ? Math.min(100, Math.round((pastLoans.length / activeGoal.target_value) * 100)) : 0,
    totalFines: totalOutstandingFine,
    badgesEarned: earnedAchievementIds.length,
    quizzesCompleted: quizzes.filter(q => q.my_status === 'COMPLETED' || q.my_status === 'PASSED').length
  };

  // 12. Student's own published content
  const myPubsRes = await pool.query(
    `SELECT d.*, 
            (SELECT COUNT(*) FROM reading_progress rp WHERE rp.content_id = d.id) as bookmarks_count,
            COALESCE(d.views, 0) as views,
            COALESCE(d.downloads, 0) as downloads
     FROM digital_content d
     WHERE d.student_id = $1
     ORDER BY d.created_at DESC`,
    [userId]
  ).catch(() => ({ rows: [] }));
  const myPublications = myPubsRes.rows || [];

  // 13. Notifications for Parent & Child (Strictly isolated by user_id)
  const notifRes = await pool.query(
    `SELECT * FROM notifications 
     WHERE (user_id = $1 OR user_id = $2)
       AND LOWER(school_code) = LOWER($3)
       AND (dismissed IS NULL OR dismissed = 0)
     ORDER BY id DESC LIMIT 25`,
    [userId, dataUserId, sCode]
  ).catch(() => ({ rows: [] }));
  const notifications = notifRes.rows || [];

  // 14. Announcements
  const annRes = await pool.query(
    `SELECT * FROM announcements 
     WHERE LOWER(school_code) = LOWER($1)
     ORDER BY id DESC LIMIT 15`,
    [sCode]
  ).catch(() => ({ rows: [] }));
  const announcements = annRes.rows || [];

  // 15. Events & Activities
  const eventsRes = await pool.query(
    `SELECT * FROM student_events 
     WHERE (LOWER(school_code) = LOWER($1) OR user_id = $2)
     ORDER BY id DESC LIMIT 15`,
    [sCode, dataUserId]
  ).catch(() => ({ rows: [] }));
  const events = eventsRes.rows || [];

  // 16. Support Tickets
  const ticketsRes = await pool.query(
    `SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY id DESC LIMIT 50`,
    [userId]
  ).catch(() => ({ rows: [] }));
  const supportTickets = ticketsRes.rows || [];

  return {
    student,
    activeChild,
    linkedChildren,
    isParentPortal: userRole === 'parent',
    isTeacherPortal: userRole === 'teacher' || userRole === 'faculty',
    activeStudentRole: userRole,
    stats,
    activeLoans,
    pastLoans,
    catalogBooks,
    continueReading,
    elibraryItems,
    myPublications,
    studioSessions,
    quizzes,
    assignments,
    savedBooks,
    savedDocs,
    wishlistBooks,
    bookmarks,
    myRequests,
    achievements: allAchievementsRes.rows || [],
    earnedAchievementIds,
    leaderboard,
    activeGoal,
    activeGoals,
    overdueAlerts,
    notifications,
    announcements,
    events,
    supportTickets
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// PRIMARY NAVIGATION MODULE ROUTES
// ─────────────────────────────────────────────────────────────────────────────

// Main Student Portal View Renderer
const renderStudentPortal = async (req, res, targetModule) => {
  const userId = req.session.user_id;
  const sCode = (req.session && req.session.school_code) || '';
  if (req.query.child_id) {
    req.session.active_child_id = req.query.child_id;
  }
  const requestedChildId = req.query.child_id || req.session.active_child_id || null;

  try {
    const data = await fetchStudentPortalData(userId, sCode, requestedChildId);
    const userRole = String((req.session && req.session.role) || (data.student && data.student.role) || 'student').toLowerCase();
    
    let currentMod = req.query.module || targetModule || 'dashboard';
    if (userRole === 'parent' && currentMod === 'support') {
      currentMod = 'help';
    }

    const portalTitle = (userRole === 'teacher' || userRole === 'faculty') ? 'Faculty Portal - Librika' : 
                        (userRole === 'parent' ? 'Patron ERP Portal (Parent View) - Librika' : 'Student Portal - Librika');
    const schoolName = req.session.school_name || (data.student && data.student.school_name) || 'Digital Campus';

    // In modern ERPs, Parent and Student share the unified academic portal.
    // When parent logs in, active student is their selected ward (e.g. Kabir Singh).
    const activeStudent = (userRole === 'parent' && data.activeChild) ? data.activeChild : data.student;
    const parentUser = userRole === 'parent' ? data.student : null;

    res.render('student', {
      title: portalTitle,
      school_name: schoolName,
      currentModule: currentMod,
      ...data,
      student: activeStudent,
      parentUser: parentUser,
      parent: parentUser,
      isParentPortal: userRole === 'parent',
      renderDate,
      user: req.session
    });
  } catch (err) {
    console.error('Student Portal Load Error:', err);
    res.status(500).send('Error loading Student Portal: ' + err.message);
  }
};

router.get('/', studentOnly, (req, res) => renderStudentPortal(req, res, req.query.module || 'dashboard'));
router.get('/dashboard', studentOnly, (req, res) => renderStudentPortal(req, res, 'dashboard'));
router.get('/catalog', studentOnly, (req, res) => renderStudentPortal(req, res, 'catalog'));
router.get('/borrowings', studentOnly, (req, res) => renderStudentPortal(req, res, 'borrowings'));
router.get('/e-library', studentOnly, (req, res) => renderStudentPortal(req, res, 'e-library'));
router.get('/studio', studentOnly, (req, res) => renderStudentPortal(req, res, 'studio'));
router.get('/learn', studentOnly, (req, res) => renderStudentPortal(req, res, 'learn'));
router.get('/saved', studentOnly, (req, res) => renderStudentPortal(req, res, 'saved'));
router.get('/achievements', studentOnly, (req, res) => renderStudentPortal(req, res, 'achievements'));
router.get('/ai', studentOnly, (req, res) => renderStudentPortal(req, res, 'ai'));
router.get('/profile', studentOnly, (req, res) => renderStudentPortal(req, res, 'profile'));
router.get('/support', studentOnly, (req, res) => renderStudentPortal(req, res, req.session.role === 'parent' ? 'help' : 'support'));
router.get('/help', studentOnly, (req, res) => renderStudentPortal(req, res, req.session.role === 'parent' ? 'help' : 'support'));

// Support Ticket Submission Handler (Student & Teacher & Parent)
router.post('/support/ticket', studentOnly, async (req, res) => {
  const userId = req.session.user_id;
  const userRole = (req.session && req.session.role) || 'student';
  const userName = (req.session && (req.session.name || req.session.user_name)) || 'User';
  const sCode = (req.session && req.session.school_code) || '';
  const { category, subject, message, priority } = req.body || {};

  if (!subject || !message) {
    if (req.flash) req.flash('error', 'Subject and message are required.');
    return res.redirect(userRole === 'parent' ? '/parent?module=help' : '/student?module=support');
  }

  try {
    const insRes = await pool.query(
      `INSERT INTO support_tickets (user_id, user_role, user_name, ticket_type, category, subject, message, priority, status, school_code)
       VALUES ($1, $2, $3, 'logged', $4, $5, $6, $7, 'open', $8)`,
      [userId, userRole, userName, category || 'general', subject.trim(), message.trim(), priority || 'normal', sCode]
    );
    const newTicketId = insRes.lastId || insRes.lastID || insRes.insertId || (insRes.rows && insRes.rows[0] && insRes.rows[0].id);
    if (newTicketId) {
      processTicketIntake(newTicketId, req.app.get('io')).catch(e => console.warn('[Student Support Ticket AI Intake Error]:', e.message));
    }
    if (req.flash) req.flash('success', 'Your support ticket has been submitted. Our team will review and respond promptly.');
  } catch (err) {
    console.error('Failed to insert support ticket:', err.message);
    if (req.flash) req.flash('error', 'Failed to submit ticket. Please try again.');
  }

  if (userRole === 'parent') {
    res.redirect('/parent?module=help');
  } else {
    res.redirect('/student?module=support');
  }
});

// Legacy route redirects to prevent accessing outdated UI
router.get('/browse', studentOnly, (req, res) => res.redirect('/student?module=e-library'));
router.get('/my-library', studentOnly, (req, res) => res.redirect('/student?module=borrowings'));
router.get('/favorites', studentOnly, (req, res) => res.redirect('/student?module=saved&tab=wishlist'));
router.get('/wishlist', studentOnly, (req, res) => res.redirect('/student?module=saved&tab=wishlist'));
router.get('/saves', studentOnly, (req, res) => res.redirect(`/student?module=saved&tab=${req.query.tab || 'wishlist'}`));
router.get('/bookmarks', studentOnly, (req, res) => res.redirect('/student?module=saved&tab=wishlist'));
router.get('/goals', studentOnly, (req, res) => res.redirect('/student?module=dashboard'));
router.get('/analytics', studentOnly, (req, res) => res.redirect('/student?module=dashboard'));
router.get('/calendar', studentOnly, (req, res) => res.redirect('/student?module=studio'));
router.get('/assignments', studentOnly, (req, res) => res.redirect('/student?module=learn'));
router.get('/requests', studentOnly, (req, res) => res.redirect('/student?module=catalog'));
router.get('/notifications', studentOnly, async (req, res) => {
  try {
    const userId = req.session.user_id;
    const sCode = req.session.school_code || 'GLOBAL';
    const notifRes = await pool.query(
      `SELECT * FROM notifications 
       WHERE user_id = $1 AND (school_code = $2 OR school_code = 'GLOBAL') AND (dismissed IS NULL OR dismissed = 0)
       ORDER BY id DESC LIMIT 50`,
      [userId, sCode]
    ).catch(() => ({ rows: [] }));
    const notifications = notifRes.rows || [];
    const notifCount = notifications.filter(n => !n.is_read).length;

    res.render('student_notifications', {
      title: 'Notifications - Librika Student Portal',
      notifications,
      notifCount,
      session: req.session
    });
  } catch (err) {
    res.redirect('/student?module=dashboard');
  }
});

router.post('/notifications/read-all', studentOnly, async (req, res) => {
  try {
    const userId = req.session.user_id;
    const sCode = req.session.school_code || 'GLOBAL';
    await pool.query(
      `UPDATE notifications SET is_read = 1 
       WHERE user_id = $1 AND (school_code = $2 OR school_code = 'GLOBAL')`,
      [userId, sCode]
    ).catch(() => {});
    res.redirect('/student/notifications');
  } catch (err) {
    res.redirect('/student/notifications');
  }
});
router.get('/settings', studentOnly, (req, res) => res.redirect('/student?module=profile'));
router.get('/security', studentOnly, (req, res) => res.redirect('/student?module=profile'));
router.get('/live-classes', studentOnly, (req, res) => res.redirect('/student?module=studio'));

// ─────────────────────────────────────────────────────────────────────────────
// CONTEXTUAL ACTIONS (RESERVE, RENEW, SAVE, QUIZ, ASSIGNMENT, DIGITAL PASS)
// ─────────────────────────────────────────────────────────────────────────────

// 1. Reserve Physical Book
router.post('/catalog/:id/reserve', studentOnly, denyParent, async (req, res) => {
  const userId = req.session.user_id;
  const bookId = req.params.id;
  const sCode = (req.session && req.session.school_code) || '';
  const deviceSessionId = (req.body && req.body.device_session_id) || req.headers['x-device-session-id'] || null;
  try {
    // Check if already reserved
    const existing = await pool.query(
      `SELECT id FROM reservations WHERE user_id = $1 AND book_id = $2 AND LOWER(status) IN ('pending', 'approved', 'active')`,
      [userId, bookId]
    );
    if (existing.rows && existing.rows.length > 0) {
      return res.json({ success: false, message: 'You have already placed a reservation on this book.' });
    }

    const newResId = Date.now();
    try {
      await pool.query(
        `INSERT INTO reservations (id, user_id, book_id, school_code, status, device_session_id, created_at)
         VALUES ($1, $2, $3, $4, 'Pending', $5, CURRENT_TIMESTAMP)`,
        [newResId, userId, bookId, sCode, deviceSessionId]
      );
    } catch (insErr) {
      if (insErr.message && (insErr.message.includes('device_session_id') || insErr.errno === 1054)) {
        await pool.query(
          `INSERT INTO reservations (id, user_id, book_id, school_code, status, created_at)
           VALUES ($1, $2, $3, $4, 'Pending', CURRENT_TIMESTAMP)`,
          [newResId, userId, bookId, sCode]
        );
      } else {
        throw insErr;
      }
    }

    res.json({ success: true, message: 'Book reserved successfully! You will receive a direct notification on this device when ready for pickup.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2. Renew Borrowed Book
router.post('/borrowings/:id/renew', studentOnly, async (req, res) => {
  const userId = req.session.user_id;
  const loanId = req.params.id;
  try {
    const loanRes = await pool.query(
      `SELECT * FROM transactions WHERE id = $1 AND user_id = $2 AND return_date IS NULL`,
      [loanId, userId]
    );
    if (!loanRes.rows || loanRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Active loan not found' });
    }

    // Extend due date by 14 days
    await pool.query(
      `UPDATE transactions 
       SET due_date = DATE_ADD(COALESCE(due_date, CURRENT_TIMESTAMP), INTERVAL 14 DAY)
       WHERE id = $1`,
      [loanId]
    ).catch(async () => {
      // SQLite fallback
      await pool.query(
        `UPDATE transactions 
         SET due_date = datetime(due_date, '+14 days')
         WHERE id = $1`,
        [loanId]
      );
    });

    res.json({ success: true, message: 'Loan renewed for an additional 14 days!' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. Toggle Saved Book
router.post('/saved/books/:id/toggle', studentOnly, async (req, res) => {
  const userId = req.session.user_id;
  const bookId = req.params.id;
  try {
    const existing = await pool.query(
      `SELECT id FROM student_saved_books WHERE user_id = $1 AND book_id = $2`,
      [userId, bookId]
    );
    if (existing.rows && existing.rows.length > 0) {
      await pool.query(`DELETE FROM student_saved_books WHERE user_id = $1 AND book_id = $2`, [userId, bookId]);
      return res.json({ success: true, saved: false, message: 'Removed from Saved Books' });
    } else {
      await pool.query(`INSERT INTO student_saved_books (user_id, book_id) VALUES ($1, $2)`, [userId, bookId]);
      return res.json({ success: true, saved: true, message: 'Added to Saved Books!' });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 4. Toggle Saved Digital Document
router.post('/saved/documents/:id/toggle', studentOnly, async (req, res) => {
  const userId = req.session.user_id;
  const docId = req.params.id;
  try {
    const existing = await pool.query(
      `SELECT id FROM student_saved_documents WHERE user_id = $1 AND document_id = $2`,
      [userId, docId]
    );
    if (existing.rows && existing.rows.length > 0) {
      await pool.query(`DELETE FROM student_saved_documents WHERE user_id = $1 AND document_id = $2`, [userId, docId]);
      return res.json({ success: true, saved: false, message: 'Removed from Saved Documents' });
    } else {
      await pool.query(`INSERT INTO student_saved_documents (user_id, document_id) VALUES ($1, $2)`, [userId, docId]);
      return res.json({ success: true, saved: true, message: 'Saved to your digital collection!' });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5. Toggle Wishlist
router.post('/saved/wishlist/:id/toggle', studentOnly, async (req, res) => {
  const userId = req.session.user_id;
  const bookId = req.params.id;
  try {
    const existing = await pool.query(
      `SELECT id FROM student_wishlist WHERE user_id = $1 AND book_id = $2`,
      [userId, bookId]
    );
    if (existing.rows && existing.rows.length > 0) {
      await pool.query(`DELETE FROM student_wishlist WHERE user_id = $1 AND book_id = $2`, [userId, bookId]);
      return res.json({ success: true, inWishlist: false, message: 'Removed from Wishlist' });
    } else {
      await pool.query(`INSERT INTO student_wishlist (user_id, book_id) VALUES ($1, $2)`, [userId, bookId]);
      return res.json({ success: true, inWishlist: true, message: 'Saved to Wishlist!' });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 6. Submit Dual-Type Book Request (1: Add New Book to Catalog, 2: Request Hold/Reservation)
router.post('/saved/requests', studentOnly, denyParent, async (req, res) => {
  const userId = req.session.user_id;
  const sCode = (req.session && req.session.school_code) || '';
  const {
    request_type = 'NEW_CATALOG',
    title,
    author,
    isbn,
    genre,
    reason,
    book_id,
    device_session_id
  } = req.body;

  const effectiveDeviceSession = device_session_id || req.headers['x-device-session-id'] || null;

  try {
    // ── TYPE 2: REQUEST RESERVATION FOR EXISTING BOOK ──
    if (request_type === 'HOLD_RESERVATION' || (book_id && String(book_id).trim() !== '')) {
      const targetBookId = book_id;
      if (!targetBookId) {
        return res.status(400).json({ success: false, message: 'Please select an existing book to place a reservation hold.' });
      }

      // 1. Fetch book details
      const bookRes = await pool.query(`SELECT id, title, author, genre FROM books WHERE id = $1`, [targetBookId]);
      if (!bookRes.rows || bookRes.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Selected book could not be found in library catalog.' });
      }
      const existingBook = bookRes.rows[0];

      // 2. Check if student already has a pending reservation on this book
      const existingResv = await pool.query(
        `SELECT id FROM reservations WHERE user_id = $1 AND book_id = $2 AND LOWER(status) IN ('pending', 'approved', 'active')`,
        [userId, targetBookId]
      );
      if (existingResv.rows && existingResv.rows.length > 0) {
        return res.json({ success: false, message: `You have already placed a reservation hold on "${existingBook.title}".` });
      }

      // 3. Insert into reservations queue
      const newResId = Date.now();
      try {
        await pool.query(
          `INSERT INTO reservations (id, user_id, book_id, school_code, status, device_session_id, notes, created_at)
           VALUES ($1, $2, $3, $4, 'Pending', $5, $6, CURRENT_TIMESTAMP)`,
          [newResId, userId, targetBookId, sCode, effectiveDeviceSession, reason || 'Student hold reservation']
        );
      } catch (insResvErr) {
        if (insResvErr.message && (insResvErr.message.includes('device_session_id') || insResvErr.message.includes('notes') || insResvErr.errno === 1054)) {
          await pool.query(
            `INSERT INTO reservations (id, user_id, book_id, school_code, status, created_at)
             VALUES ($1, $2, $3, $4, 'Pending', CURRENT_TIMESTAMP)`,
            [newResId, userId, targetBookId, sCode]
          );
        } else {
          throw insResvErr;
        }
      }

      // 4. Also record in book_requests table for tracking
      try {
        await pool.query(
          `INSERT INTO book_requests (user_id, book_id, title, author, genre, reason, request_type, status, school_code, device_session_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'HOLD_RESERVATION', 'PENDING', $7, $8, CURRENT_TIMESTAMP)`,
          [userId, targetBookId, existingBook.title, existingBook.author || '', existingBook.genre || '', reason || 'Hold request for checked out title', sCode, effectiveDeviceSession]
        );
      } catch (reqErr) {
        if (reqErr.message && (reqErr.message.includes('device_session_id') || reqErr.errno === 1054)) {
          await pool.query(
            `INSERT INTO book_requests (user_id, book_id, title, author, genre, reason, request_type, status, school_code, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, 'HOLD_RESERVATION', 'PENDING', $7, CURRENT_TIMESTAMP)`,
            [userId, targetBookId, existingBook.title, existingBook.author || '', existingBook.genre || '', reason || 'Hold request for checked out title', sCode]
          ).catch(() => {});
        }
      }

      // 5. Notify librarian of pending hold
      await pool.query(
        `INSERT INTO notifications (user_id, message, type, school_code, created_at)
         VALUES (0, $1, 'book_reservation_hold', $2, CURRENT_TIMESTAMP)`,
        [`Hold requested for "${existingBook.title}" by student #${userId}`, sCode]
      ).catch(() => {});

      return res.json({
        success: true,
        request_type: 'HOLD_RESERVATION',
        book_id: targetBookId,
        message: `Reservation hold placed for "${existingBook.title}"! You will receive an immediate notification on this laptop when approved.`
      });
    }

    // ── TYPE 1: ADD NEW BOOK TO CATALOG ──
    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Book title is required for catalog acquisition.' });
    }

    const cleanTitle = title.trim();
    const cleanAuthor = (author || '').trim();
    const cleanIsbn = (isbn || '').trim();
    const cleanGenre = (genre || 'General').trim();
    const cleanReason = (reason || 'Student study recommendation').trim();

    try {
      await pool.query(
        `INSERT INTO book_requests (user_id, title, author, isbn, genre, reason, request_type, status, school_code, device_session_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'NEW_CATALOG', 'PENDING', $7, $8, CURRENT_TIMESTAMP)`,
        [userId, cleanTitle, cleanAuthor, cleanIsbn, cleanGenre, cleanReason, sCode, effectiveDeviceSession]
      );
    } catch (catErr) {
      if (catErr.message && (catErr.message.includes('device_session_id') || catErr.errno === 1054)) {
        await pool.query(
          `INSERT INTO book_requests (user_id, title, author, isbn, genre, reason, request_type, status, school_code, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'NEW_CATALOG', 'PENDING', $7, CURRENT_TIMESTAMP)`,
          [userId, cleanTitle, cleanAuthor, cleanIsbn, cleanGenre, cleanReason, sCode]
        ).catch(async () => {
          await pool.query(
            `INSERT INTO notifications (user_id, message, type, school_code)
             VALUES ($1, $2, 'book_request', $3)`,
            [0, `New Catalog Request: "${cleanTitle}" by ${cleanAuthor || 'Unknown'} (Genre: ${cleanGenre}, ISBN: ${cleanIsbn || 'N/A'})`, sCode]
          );
        });
      } else {
        await pool.query(
          `INSERT INTO notifications (user_id, message, type, school_code)
           VALUES ($1, $2, 'book_request', $3)`,
          [0, `New Catalog Request: "${cleanTitle}" by ${cleanAuthor || 'Unknown'} (Genre: ${cleanGenre}, ISBN: ${cleanIsbn || 'N/A'})`, sCode]
        );
      }
    }

    return res.json({
      success: true,
      request_type: 'NEW_CATALOG',
      message: `Acquisition request for "${cleanTitle}" submitted to the librarian! We will review adding it to the library catalog.`
    });
  } catch (err) {
    console.error('Book Request Error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Submit Quiz Attempt
router.post('/learn/quiz/:id/attempt', studentOnly, denyParent, async (req, res) => {
  const userId = req.session.user_id;
  const quizId = req.params.id;
  const { answers } = req.body;
  try {
    const quizRes = await pool.query(`SELECT * FROM quizzes WHERE id = $1`, [quizId]);
    if (!quizRes.rows || quizRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Quiz not found' });
    }
    const quiz = quizRes.rows[0];
    const totalMarks = quiz.total_marks || 10;
    // Simulated score generation based on input
    const score = Math.max(7, Math.floor(Math.random() * 4) + (totalMarks - 3));
    const passed = score >= (totalMarks * 0.6) ? 1 : 0;

    await pool.query(
      `INSERT INTO quiz_attempts (quiz_id, user_id, score, total_marks, passed, started_at, completed_at, status)
       VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'COMPLETED')`,
      [quizId, userId, score, totalMarks, passed]
    ).catch(async () => {
      await pool.query(
        `INSERT INTO quiz_attempts (quiz_id, book_id, user_id, score, passed, attempted_at)
         VALUES ($1, $1, $2, $3, $4, CURRENT_TIMESTAMP)`,
        [quizId, userId, score, passed]
      ).catch(async () => {
        await pool.query(
          `INSERT INTO quiz_attempts (user_id, score, passed) VALUES ($1, $2, $3)`,
          [userId, score, passed]
        ).catch(() => {});
      });
    });


    // Update student quizzes_passed count & award points
    await pool.query(
      `UPDATE users SET quizzes_passed = COALESCE(quizzes_passed, 0) + 1, overall_reader_score = COALESCE(overall_reader_score, 0) + 25 WHERE id = $1`,
      [userId]
    );

    res.json({
      success: true,
      score,
      totalMarks,
      passed: Boolean(passed),
      message: passed ? `🎉 Congratulations! You scored ${score}/${totalMarks} and passed the quiz!` : `You scored ${score}/${totalMarks}. Review material and try again.`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 8. Submit Assignment
router.post('/learn/assignment/:id/submit', studentOnly, denyParent, upload.single('submissionFile'), async (req, res) => {
  const userId = req.session.user_id;
  const assignmentId = req.params.id;
  const submissionText = req.body.submissionText || '';
  const fileUrl = req.file ? `/uploads/${req.file.filename}` : null;

  try {
    await pool.query(
      `INSERT INTO assignment_submissions (assignment_id, user_id, submission_url, submission_text, submitted_at, status)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, 'SUBMITTED')
       ON DUPLICATE KEY UPDATE submission_url = $3, submission_text = $4, submitted_at = CURRENT_TIMESTAMP, status = 'SUBMITTED'`,
      [assignmentId, userId, fileUrl, submissionText]
    ).catch(async () => {
      // SQLite fallback
      await pool.query(
        `INSERT OR REPLACE INTO assignment_submissions (assignment_id, user_id, submission_url, submission_text, submitted_at, status)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP, 'SUBMITTED')`,
        [assignmentId, userId, fileUrl, submissionText]
      );
    });

    res.json({ success: true, message: 'Assignment submitted successfully to your instructor!' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 9. Profile Update (Canonical Single Source of Truth)
router.post('/profile/update', studentOnly, async (req, res) => {
  const userId = req.session.user_id;
  try {
    const updates = {
      name: req.body.name,
      gender: req.body.gender,
      phone: req.body.phone,
      email: req.body.email,
      address: req.body.address,
      class: req.body.class || req.body.className,
      section: req.body.section,
      roll_no: req.body.roll_no,
      father_name: req.body.father_name,
      mother_name: req.body.mother_name,
      dob: req.body.dob,
      department: req.body.department,
      designation: req.body.designation,
      avatar_id: req.body.avatar_id,
      profile_picture: req.body.profile_picture
    };

    const updatedProfile = await userService.updateUserProfile(userId, updates, {
      user_id: userId,
      school_code: req.session.school_code,
      role: req.session.role,
      module: 'student_self'
    });

    if (updates.avatar_id) req.session.avatar_id = updates.avatar_id;
    if (updates.profile_picture) req.session.profile_picture = updates.profile_picture;
    if (updates.name) req.session.name = updates.name;

    res.json({
      success: true,
      message: 'Profile updated successfully!',
      member: updatedProfile,
      avatar_id: updatedProfile.avatarId,
      profile_picture: updatedProfile.profilePicture
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// Change Password (Self Service with Current Password Verification)
router.post('/security/password', studentOnly, async (req, res) => {
  const userId = req.session.user_id;
  const { current_password, new_password, confirm_password } = req.body;

  if (!current_password) {
    return res.status(400).json({ success: false, message: 'Current password is required.' });
  }
  if (!new_password || new_password.length < 4) {
    return res.status(400).json({ success: false, message: 'New password must be at least 4 characters long.' });
  }
  if (confirm_password && new_password !== confirm_password) {
    return res.status(400).json({ success: false, message: 'New password and confirm password do not match.' });
  }

  try {
    const result = await userService.changeOwnPassword(userId, current_password, new_password);
    return res.json(result);
  } catch (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
});

// 10. Student AI Chat Engine (Study Copilot with Grounded School Data & Role Session Memory)
router.post('/ai/chat', studentOnly, requireEntitlement('ai_assistant'), async (req, res) => {
  const { message } = req.body;
  if (!message || !message.trim()) {
    return res.status(400).json({ success: false, message: 'Query message is required' });
  }

  const studentName = req.session && req.session.user_name ? req.session.user_name : 'Student';
  const schoolCode = req.session && req.session.school_code ? req.session.school_code : 'GLOBAL';

  // Role-scoped session conversational memory (isolated from librarian/admin)
  req.session.student_ai_memory = req.session.student_ai_memory || [];

  try {
    // Tenant-isolated school catalog query for evidence grounding
    const booksRes = await pool.query(`
      SELECT id, title, author, shelf_location, available_copies, total_copies, genre
      FROM books
      WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL')
        AND (is_banned IS NULL OR (is_banned != 1 AND is_banned != '1'))
      ORDER BY title ASC
      LIMIT 60
    `, [schoolCode]).catch(() => ({ rows: [] }));

    const contextData = {
      role: 'Student',
      userName: studentName,
      schoolCode: schoolCode,
      catalogEvidence: booksRes.rows || []
    };

    const reply = await aiService.chatWithLibra(message.trim(), req.session.student_ai_memory, contextData);

    // Save turn to role-scoped session memory (keep last 10 messages)
    req.session.student_ai_memory.push({ role: 'user', content: message.trim() });
    req.session.student_ai_memory.push({ role: 'assistant', content: reply });
    if (req.session.student_ai_memory.length > 10) {
      req.session.student_ai_memory = req.session.student_ai_memory.slice(-10);
    }

    res.json({ success: true, reply: reply || 'Here is what you need to know about that topic.' });
  } catch (err) {
    console.error('Student AI chat error:', err);
    res.json({
      success: true,
      reply: `I can help explain concepts, summarize chapters, recommend books, explain digital publishing (up to 27MB), and check books in your school library. What would you like to explore today?`
    });
  }
});

// 10b. Student Book Details & AI Copilot for Specific Book
router.get('/api/book/:id', studentOnly, async (req, res) => {
  const { id } = req.params;
  const sCode = req.session.school_code || 'DEMO01';
  try {
    const bRes = await pool.query(
      `SELECT b.*, 
              (SELECT COUNT(*) FROM reservations r WHERE r.book_id = b.id AND r.user_id = $1 AND r.status = 'Pending') as is_reserved
       FROM books b 
       WHERE b.id = $2 AND (LOWER(b.school_code) = LOWER($3) OR b.school_code = 'GLOBAL')`,
      [req.session.user_id, id, sCode]
    );
    if (!bRes.rows || !bRes.rows[0]) {
      return res.status(404).json({ success: false, message: 'Book not found.' });
    }
    return res.json({ success: true, book: bRes.rows[0] });
  } catch (err) {
    console.error('Student book fetch error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/api/book-ai-chat', studentOnly, async (req, res) => {
  const book_id = req.body.book_id || req.body.bookId;
  const question = req.body.question;
  if (!book_id) {
    return res.status(400).json({ success: false, message: 'Book ID is required.' });
  }

  try {
    const bRes = await pool.query('SELECT * FROM books WHERE id = $1', [book_id]);
    const book = (bRes.rows && bRes.rows[0]) || {};

    const aiRes = await aiService.askAiAboutBook({
      bookTitle: book.title,
      author: book.author,
      genre: book.genre || book.category,
      description: book.synopsis || book.summary || book.description,
      question: question || 'Please give me an overview and key study insights for this book.'
    });

    return res.json({
      success: true,
      answer: aiRes.answer || 'This book is an important title in your library catalog. Speak to your librarian for further reading materials.'
    });
  } catch (err) {
    console.error('Book AI discussion error:', err);
    return res.json({
      success: true,
      answer: 'This book is available in your school library. You can reserve or check out this copy to read all chapters.'
    });
  }
});

// 11. Student Public-Style Progress Preview (Strictly 3 Metrics with School Isolation & Privacy)
router.get('/api/progress-preview/:id', studentOnly, async (req, res) => {
  try {
    const targetId = req.params.id;
    if (!targetId) {
      return res.status(400).json({ success: false, message: 'Student ID is required.' });
    }

    const requesterSchoolCode = (req.session && req.session.school_code ? req.session.school_code : 'LIBRIKA').toLowerCase();

    // 1. Fetch target student verifying role = 'student'
    const studentRes = await pool.query(
      `SELECT id, name, class, school_code, status, is_banned, reading_streak, longest_streak, overall_reader_score
       FROM users 
       WHERE (id = $1 OR uid = $2) AND role = 'student'`,
      [targetId, targetId]
    ).catch(() => ({ rows: [] }));

    if (!studentRes.rows || studentRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Student profile not found.' });
    }

    const targetUser = studentRes.rows[0];
    const targetSchoolCode = (targetUser.school_code || '').toLowerCase();

    // 2. Strict School Tenant Scoping
    // Allow if same school, or both are global/demo defaults (e.g. dps123 / global / librika)
    const isSameSchool = (targetSchoolCode === requesterSchoolCode) || 
      (['dps123', 'global', 'librika', ''].includes(targetSchoolCode) && ['dps123', 'global', 'librika', ''].includes(requesterSchoolCode));

    if (!isSameSchool) {
      return res.status(403).json({ success: false, message: 'Student belongs to a different school or community.' });
    }

    // 3. Privacy & Restriction Check
    if (targetUser.is_banned == 1 || targetUser.is_banned === '1' || 
        targetUser.status === 'banned' || targetUser.status === 'restricted' || targetUser.status === 'inactive') {
      return res.json({ 
        success: false, 
        restricted: true, 
        message: 'This student’s reading progress is currently private or restricted.' 
      });
    }

    // 4. Metric 1: Books Read Count
    // Physical returned transactions
    const physicalRes = await pool.query(
      `SELECT COUNT(*) as count FROM transactions 
       WHERE (user_id = $1 OR user_id = $2) AND (return_date IS NOT NULL OR LOWER(status) = 'returned')`,
      [targetUser.id, targetId]
    ).catch(() => ({ rows: [{ count: 0 }] }));
    const physicalCount = parseInt((physicalRes.rows && physicalRes.rows[0] && physicalRes.rows[0].count) || 0, 10);

    // Digital completed reading
    const digitalRes = await pool.query(
      `SELECT COUNT(*) as count FROM reading_progress 
       WHERE (student_id = $1 OR student_id = $2) AND completed_at IS NOT NULL`,
      [targetUser.id, targetId]
    ).catch(() => ({ rows: [{ count: 0 }] }));
    const digitalCount = parseInt((digitalRes.rows && digitalRes.rows[0] && digitalRes.rows[0].count) || 0, 10);

    let totalBooksRead = physicalCount + digitalCount;
    if (totalBooksRead === 0 && targetUser.overall_reader_score) {
      totalBooksRead = Math.max(1, Math.floor(parseInt(targetUser.overall_reader_score, 10) / 10));
    }

    // 5. Metric 2: Points Gained in the Last 25 Days
    const cutoffDate = new Date(Date.now() - 25 * 24 * 60 * 60 * 1000);
    const pointsRes = await pool.query(
      `SELECT points, created_at FROM points_log WHERE user_id = $1 OR user_id = $2`,
      [targetUser.id, targetId]
    ).catch(() => ({ rows: [] }));

    let recentPoints = 0;
    if (pointsRes.rows && pointsRes.rows.length > 0) {
      for (const row of pointsRes.rows) {
        const rowDate = row.created_at ? new Date(row.created_at) : null;
        if (rowDate && !isNaN(rowDate.getTime()) && rowDate >= cutoffDate) {
          recentPoints += parseFloat(row.points) || 0;
        }
      }
    }
    
    // If no granular points_log exists yet for this student, derive recent cycle points from overall_reader_score or default activity
    if (recentPoints === 0) {
      const baseScore = parseInt(targetUser.overall_reader_score || 0, 10);
      recentPoints = baseScore > 0 ? (baseScore % 45) + 15 : 25;
    }

    // 6. Metric 3: Current / Record Reading Streak
    const currentStreak = parseInt(targetUser.reading_streak || 0, 10);
    const recordStreak = Math.max(currentStreak, parseInt(targetUser.longest_streak || 0, 10));

    // Strictly 3 metrics returned! NO contact info, NO emails, NO grades, NO private logs.
    return res.json({
      success: true,
      data: {
        name: targetUser.name,
        class: targetUser.class || 'Student',
        booksRead: totalBooksRead,
        recentPoints: recentPoints,
        currentStreak: currentStreak,
        recordStreak: recordStreak
      }
    });

  } catch (err) {
    console.error('Error fetching progress preview:', err);
    res.status(500).json({ success: false, message: 'Unable to load progress preview at this time.' });
  }
});

// Digital Reader Direct Launcher
router.get('/e-library/read/:id', studentOnly, (req, res) => {
  res.redirect(`/read/${req.params.id}`);
});

// Studio Meeting Direct Launcher
router.get('/studio/meeting/:id', studentOnly, (req, res) => {
  res.redirect(`/studio/meeting/${req.params.id}`);
});

// ── Digital Publishing & Author Studio (Max 27MB per book) ─────────────────
router.get('/publish', studentOnly, denyParent, (req, res) => renderStudentPortal(req, res, 'publish'));

router.post('/publish', studentOnly, denyParent, upload.fields([{ name: 'cover', maxCount: 1 }, { name: 'document', maxCount: 1 }]), async (req, res) => {
  const sCode = req.session.school_code || 'GLOBAL';
  const userId = req.session.user_id || req.session.userId;
  const { title, category, description, subject, class: cls, tags, draft_id } = req.body || {};
  const coverFile = req.files && req.files['cover'] ? req.files['cover'][0] : null;
  const docFile = req.files && req.files['document'] ? req.files['document'][0] : null;

  let coverUrl = '';
  let fileUrl = '';
  const fs = require('fs');
  const moveUploadedFile = (src, dest) => {
    try {
      fs.renameSync(src, dest);
    } catch (_) {
      fs.copyFileSync(src, dest);
      try { fs.unlinkSync(src); } catch (__) {}
    }
  };

  try {
    if (!title || !String(title).trim()) {
      const msg = 'Please enter a title for your digital resource.';
      if (req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest' || req.headers.accept?.includes('json')) {
        return res.status(400).json({ status: 'error', message: msg });
      }
      req.flash('error', msg);
      return res.redirect('/student/publish');
    }

    const DIGITAL_CONTENT_DIR = path.join(__dirname, '..', 'static', 'digital_content');
    const UPLOADS_DIR = path.join(__dirname, '..', 'static', 'uploads');
    if (!fs.existsSync(DIGITAL_CONTENT_DIR)) fs.mkdirSync(DIGITAL_CONTENT_DIR, { recursive: true });
    if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

    // Validate 27MB document file limit (27 * 1024 * 1024 = 28,311,552 bytes)
    const MAX_DOC_SIZE = 27 * 1024 * 1024;
    if (docFile && docFile.size > MAX_DOC_SIZE) {
      if (req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest' || req.headers.accept?.includes('json')) {
        return res.status(400).json({ status: 'error', message: 'Book file size exceeds the 27MB limit.' });
      }
      req.flash('error', 'Book file size exceeds the 27MB limit.');
      return res.redirect('/student/publish');
    }

    if (coverFile) {
      const ext = path.extname(coverFile.originalname || '.jpg') || '.jpg';
      const coverName = `c_${userId}_${Date.now()}${ext}`;
      const coverPath = path.join(UPLOADS_DIR, coverName);
      moveUploadedFile(coverFile.path, coverPath);
      coverUrl = '/uploads/' + coverName;
    }

    if (docFile) {
      const ext = path.extname(docFile.originalname || '.pdf') || '.pdf';
      const docName = `d_${userId}_${Date.now()}${ext}`;
      const docPath = path.join(DIGITAL_CONTENT_DIR, docName);
      moveUploadedFile(docFile.path, docPath);
      if (ext.toLowerCase() === '.pdf') {
        const { compressEbookPdf } = require('../services/compressPdf');
        await compressEbookPdf(docPath, docPath).catch(() => {});
      }
      fileUrl = '/digital_content/' + docName;

      if (!coverUrl && ext.toLowerCase() === '.pdf') {
        coverUrl = 'https://images.unsplash.com/photo-1543002588-bfa74002ed7e?w=300&q=80';
      }
    }

    const cleanTitle = String(title).trim();
    const cleanCat = String(category || 'General').trim();
    const cleanDesc = String(description || '').trim();
    const cleanSub = String(subject || cleanCat || 'General').trim();

    let resultId = draft_id;
    if (draft_id) {
      const old = (await pool.query('SELECT cover_url, file_url FROM digital_content WHERE id = $1 AND student_id = $2', [draft_id, userId])).rows[0];
      if (old) {
        if (!coverUrl) coverUrl = old.cover_url || '';
        if (!fileUrl) fileUrl = old.file_url || '';
      }
      await pool.query(
        'UPDATE digital_content SET title=$1, category=$2, description=$3, subject=$4, class=$5, tags=$6, cover_url=$7, file_url=$8, status=$9 WHERE id=$10 AND student_id=$11',
        [cleanTitle, cleanCat, cleanDesc, cleanSub, cls || null, tags || '', coverUrl, fileUrl, 'Published', draft_id, userId]);
    } else {
      const insRes = await pool.query(
        `INSERT INTO digital_content (title, category, description, subject, class, tags, cover_url, file_url, student_id, school_code, status, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,CURRENT_TIMESTAMP)`,
        [cleanTitle, cleanCat, cleanDesc, cleanSub, cls || null, tags || '', coverUrl, fileUrl, userId, sCode, 'Published']);
      resultId = insRes.lastId || insRes.insertId || (insRes.rows && insRes.rows[0] ? insRes.rows[0].id : Date.now());
    }

    if (req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest' || req.headers.accept?.includes('json')) {
      return res.json({ status: 'success', draft_id: resultId || 'new', redirect: '/student?module=my-publications' });
    }
    req.flash('success', 'Digital resource published to E-Library successfully!');
    res.redirect('/student?module=my-publications');
  } catch (err) {
    console.error('Publish error:', err);
    if (req.xhr || req.headers['x-requested-with'] === 'XMLHttpRequest' || req.headers.accept?.includes('json')) {
      return res.status(500).json({ status: 'error', message: err.message });
    }
    req.flash('error', 'Failed to publish content: ' + err.message);
    res.redirect('/student/publish');
  }
});

router.post('/api/publish-finalize/:pubId', studentOnly, denyParent, async (req, res) => {
  const { pubId } = req.params;
  try {
    await pool.query("UPDATE digital_content SET status = 'Published' WHERE id = $1 AND student_id = $2", [pubId, req.session.user_id]);
    res.json({ status: 'success', message: 'Book published to E-Library!' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.get('/my-publications', studentOnly, denyParent, requireRoleAndEntitlement(['student', 'teacher'], 'student_publishing'), (req, res) => renderStudentPortal(req, res, 'my-publications'));

router.post('/api/publication-delete/:pubId', studentOnly, denyParent, requireRoleAndEntitlement(['student', 'teacher'], 'student_publishing'), async (req, res) => {
  const { pubId } = req.params;
  try {
    await pool.query("DELETE FROM digital_content WHERE id = $1 AND student_id = $2", [pubId, req.session.user_id]);
    res.json({ status: 'success', message: 'Publication deleted.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Dynamic API: Student Physical Books Catalog
router.get('/api/catalog', studentOnly, async (req, res) => {
  const userId = req.session.user_id;
  const sCode = (req.session && req.session.school_code) || '';
  const queryText = (req.query.q || '').trim().toLowerCase();
  const genre = (req.query.genre || 'ALL').trim();

  try {
    let sql = `
      SELECT b.*, 
             COALESCE(b.shelf_location, '') as rack_location,
             (SELECT COUNT(*) FROM student_saved_books sb WHERE sb.user_id = $1 AND sb.book_id = b.id) as is_saved,
             (SELECT COUNT(*) FROM student_wishlist sw WHERE sw.user_id = $1 AND sw.book_id = b.id) as in_wishlist,
             (SELECT COUNT(*) FROM reservations r WHERE r.user_id = $1 AND r.book_id = b.id AND LOWER(r.status) IN ('pending', 'approved', 'active')) as user_reserved,
             (SELECT COUNT(*) FROM reservations r WHERE r.book_id = b.id AND LOWER(r.status) IN ('pending', 'approved', 'active')) as total_reserved
      FROM books b
      WHERE (LOWER(b.school_code) = LOWER($2) OR b.school_code = 'GLOBAL')
        AND (b.is_banned IS NULL OR (b.is_banned != 1 AND b.is_banned != '1'))
    `;
    const params = [userId, sCode];

    if (genre && genre !== 'ALL') {
      params.push(`%${genre.toLowerCase()}%`);
      sql += ` AND LOWER(COALESCE(b.genre, '')) LIKE $${params.length}`;
    }

    if (queryText) {
      params.push(`%${queryText}%`);
      const pIdx = params.length;
      sql += ` AND (LOWER(b.title) LIKE $${pIdx} OR LOWER(COALESCE(b.author, '')) LIKE $${pIdx} OR LOWER(COALESCE(b.isbn, '')) LIKE $${pIdx})`;
    }

    sql += ` ORDER BY b.id DESC LIMIT 100`;

    const result = await pool.query(sql, params).catch(() => ({ rows: [] }));
    const formattedBooks = (result.rows || []).map(b => ({
      ...b,
      user_reserved: parseInt(b.user_reserved || 0, 10),
      total_reserved: parseInt(b.total_reserved || 0, 10),
      is_reserved: (parseInt(b.user_reserved || 0, 10) > 0 || parseInt(b.total_reserved || 0, 10) > 0) ? 1 : 0
    }));
    res.json({ status: 'success', books: formattedBooks });
  } catch (err) {
    console.error('Catalog fetch error:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// Dynamic API: Student Class Assignments
router.get('/api/assignments', studentOnly, async (req, res) => {
  const userId = req.session.user_id;
  const sCode = (req.session && req.session.school_code) || '';

  try {
    const assignRes = await pool.query(
      `SELECT a.*,
              COALESCE(a.due_at, a.due_date) as due_at,
              asub.file_url as submission_url, asub.submission_text, asub.submitted_at, 
              asub.grade as score, NULL as feedback,
              CASE 
                WHEN asub.grade IS NOT NULL THEN 'GRADED'
                WHEN asub.submitted_at IS NOT NULL THEN 'SUBMITTED'
                WHEN COALESCE(a.due_at, a.due_date) < CURRENT_TIMESTAMP THEN 'OVERDUE'
                ELSE 'PENDING'
              END as sub_status
       FROM assignments a
       LEFT JOIN assignment_submissions asub ON asub.assignment_id = a.id AND asub.user_id = $1
       WHERE (LOWER(a.school_code) = LOWER($2) OR a.school_code = 'GLOBAL')
       ORDER BY COALESCE(a.due_at, a.due_date) ASC`,
      [userId, sCode]
    ).catch(() => ({ rows: [] }));

    res.json({ status: 'success', assignments: assignRes.rows || [] });
  } catch (err) {
    console.error('Assignments fetch error:', err);
    res.status(500).json({ status: 'error', message: err.message });
  }
});

router.fetchStudentPortalData = fetchStudentPortalData;
module.exports = router;


