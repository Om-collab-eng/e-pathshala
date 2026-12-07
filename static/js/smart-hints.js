/**
 * Librika Universal Smart Field & Dashboard Guide
 * Non-intrusive, role-aware hints explaining:
 *  - What each area, card, button, or field does
 *  - How it fetches / updates data
 *  - A concrete example
 */
(function () {
  if (window.__librikaSmartHintsLoaded) return;
  window.__librikaSmartHintsLoaded = true;

  const PATH = window.location.pathname || '';
  const IS_DASHBOARD = /^\/(student|admin|parent|personal|super-admin)/.test(PATH);
  if (!IS_DASHBOARD) return;

  const RULES = [
    // ── Personal Library Dashboard & Pages ──
 { match: /\/personal\/books\/add|add book/i, title: ' Add Book', what: 'Adds a physical book or digital PDF/eBook to your personal collection.', how: 'Saves title, author, ISBN, shelf location, and optional file to your personal_books database.', example: 'Add "Atomic Habits" by James Clear to your "Self-Growth" shelf.' },
 { match: /\/personal\/scan|scan cover/i, title: ' Scan Cover / Barcode', what: 'Uses your camera or uploaded photo to auto-detect book details.', how: 'Sends the cover/barcode image to Librika OCR & AI metadata lookup to pre-fill title and author.', example: 'Snap a book cover to catalog it in 3 seconds without typing.' },
 { match: /\/personal\/reading|reading progress|tracker/i, title: ' Reading Progress', what: 'Tracks pages read, active books, and daily reading consistency.', how: 'Reads your personal reading logs and calculates completion percentage and pages read.', example: 'Update "Page 120 of 300" after today’s reading session.' },
 { match: /\/personal\/borrowing|lend book|lending/i, title: ' Lend Book', what: 'Tracks physical books lent to friends or family with return dates.', how: 'Stores borrower name, lent date, and due date in personal lending records.', example: 'Record "Lent Dune to Rahul — Due 15 Dec".' },
 { match: /\/personal\/libraries|collections/i, title: ' Collections / Shelves', what: 'Groups your books into custom bookshelves or topic folders.', how: 'Fetches and organizes books by personal_libraries shelf IDs.', example: 'Create shelves like "Sci-Fi", "Exam Prep", or "Home Study".' },
 { match: /total books/i, title: ' Total Books KPI', what: 'Shows the total number of books cataloged across your personal shelves.', how: 'Live count queried from personal_books for your user account.', example: 'Adds +1 automatically whenever you add or scan a book.' },
 { match: /currently reading/i, title: ' Currently Reading', what: 'Shows books you have started and not yet marked as finished.', how: 'Filters your personal reading tracker for status = READING.', example: 'Click Reading Progress to move a book to Completed.' },
 { match: /wishlist/i, title: ' Wishlist', what: 'Keeps track of books you want to buy or read next.', how: 'Fetches saved wishlist items linked to your personal account.', example: 'Save upcoming releases before purchasing.' },
 { match: /read this month|completion rate|total pages read/i, title: ' Reading Tracker Insights', what: 'Summarizes your monthly reading velocity and total pages finished.', how: 'Aggregates completed books and logged page counts from your reading history.', example: 'Read 20 pages daily to raise your monthly Completion Rate.' },
    { match: /favorites collection/i, title: '⭐ Favorites Collection', what: 'Quick access to books and authors you starred as favorites.', how: 'Queries your starred items sorted by most recently favorited.', example: 'Star top reference books so they stay pinned here.' },

    // ── Student & Teacher Dashboard ──
 { match: /reading streak/i, title: ' Reading Streak', what: 'Tracks consecutive days you have read e-books, logged reading, or passed quizzes.', how: 'Calculated from your user last_read_date and daily activity logs.', example: 'Read for 5 minutes today to extend your streak by +1 day.' },
 { match: /active borrowings/i, title: ' Active Borrowings', what: 'Shows physical library books currently issued to you and their due dates.', how: 'Fetches open transactions (return_date IS NULL) for your student ID.', example: 'Check due dates here to return books on time and avoid fines.' },
 { match: /annual reading goal/i, title: ' Annual Reading Goal', what: 'Shows progress toward your yearly book target.', how: 'Compares completed books & verified quizzes against your goal setting.', example: 'Aim for 12 books/year — each finished book advances the bar.' },
 { match: /digital pass|pass/i, title: ' Digital Library Pass', what: 'Your scannable student ID card with barcode/QR for instant library checkouts.', how: 'Generates a unique pass token linked to your canonical student profile.', example: 'Show this pass at the school library desk to borrow a book.' },
 { match: /e-library|digital library/i, title: ' E-Library', what: 'Browse and read digital PDFs, e-books, and study materials online.', how: 'Loads published digital_content scoped to your school and global catalog.', example: 'Open a textbook PDF directly in the built-in reader.' },
 { match: /quiz|quizzes/i, title: ' Book Quizzes', what: 'Take comprehension quizzes on books you borrowed or read digitally.', how: 'Fetches published quizzes matching your school and tracks your attempts & score.', example: 'Finish reading a book, then pass its quiz to earn leaderboard points.' },
 { match: /live class|classes|meeting/i, title: ' Live Classes', what: 'Join scheduled live video classrooms hosted by your teachers or school.', how: 'Connects to 8x8 JaaS live sessions and records your attendance duration automatically.', example: 'Click Join Now when a session is marked Live.' },
 { match: /leaderboard/i, title: ' Leaderboard', what: 'Shows top readers in your school ranked by reading & quiz points.', how: 'Aggregates physical_reader_score, digital_reader_score, and quizzes_passed.', example: 'Pass quizzes and maintain streaks to climb the ranks.' },
 { match: /libra ai|ask libra/i, title: ' Libra AI Assistant', what: 'Your built-in AI tutor for book summaries, recommendations, and study help.', how: 'Sends your question securely to Librika AI with your school/library context.', example: 'Ask: "Summarize The Alchemist in 5 bullet points".' },

    // ── School Admin & Librarian Dashboard ──
 { match: /circulation|issue|return/i, title: ' Circulation Desk', what: 'Issue books to members and process returns or overdue fines.', how: 'Matches borrower (ID/Admission No) + book (Barcode/ISBN) and updates transactions atomically.', example: 'Scan Student Pass + Book Barcode to issue a book in one click.' },
    { match: /export csv|download csv/i, title: '⬇️ Export CSV', what: 'Downloads your school’s member directory as a spreadsheet-ready CSV.', how: 'Queries canonical users, student_profiles, and staff_profiles scoped strictly to your school (passwords excluded).', example: 'Filter by Student + Class 10, then click Export CSV.' },
    { match: /import csv/i, title: '⬆️ Import CSV', what: 'Bulk-adds new members or updates changed details safely without deleting existing users.', how: 'Parses CSV in memory, previews diffs & validation errors, then commits inside a database transaction.', example: 'Download Template → fill student rows → preview changes → confirm import.' },
 { match: /add member|create user/i, title: ' Add Member', what: 'Creates a single student, teacher, librarian, or parent account.', how: 'Saves canonical identity in users + role extension in student_profiles/staff_profiles.', example: 'Add a newly admitted student with Admission No & Class.' },
 { match: /catalog|acquisitions|books/i, title: ' Library Catalog', what: 'Manage all physical books, copies, ISBNs, shelf racks, and barcodes.', how: 'Reads and updates books table scoped to your school_code.', example: 'Search by ISBN or generate printable barcode labels for new stock.' },
 { match: /analytics/i, title: ' School Analytics', what: 'Visualizes borrowing trends, popular genres, overdue counts, and active readers.', how: 'Aggregates live transactions, quiz_attempts, and user activity for your institution.', example: 'Identify which classes borrow the most books each month.' },

    // ── Parent Dashboard ──
 { match: /ward|child|student selector|ppchild/i, title: '‍‍ Ward Selector', what: 'Switch between your linked children to view each child’s library activity.', how: 'Fetches verified parent_student_relationships linked to your parent account.', example: 'Select your child’s name to refresh their borrowings and quiz scores.' },
 { match: /fine|overdue/i, title: ' Overdue & Fines', what: 'Shows any late book returns or pending library fines for your ward.', how: 'Queries open overdue transactions and fine records for the selected student.', example: 'Remind your ward to return overdue books before fines increase.' },

    // ── Super Admin Dashboard ──
 { match: /schools|tenant|institution/i, title: ' Schools & Tenants', what: 'Manage onboarded schools, school codes, subscription plans, and limits.', how: 'Reads and updates the schools master table and plan entitlements.', example: 'Upgrade a school from FREE to PROFESSIONAL or inspect usage.' },
 { match: /ticket|support/i, title: ' Support Tickets', what: 'View user/visitor helpdesk inquiries, AI triage notes, and send email replies.', how: 'Queries support_tickets and sends replies via Librika SMTP mailService.', example: 'Open a ticket to send an official Gmail response to the user.' },
 { match: /maintenance/i, title: ' Maintenance Mode', what: 'Temporarily restricts standard user logins during scheduled platform updates.', how: 'Toggles maintenance status in system_settings checked on every login.', example: 'Enable before major database upgrades; Super Admins remain allowed.' },

    // ── Universal Form Fields & Controls ──
 { match: /school_code|library code/i, title: ' School / Library Code', what: 'Unique institutional code identifying your school’s isolated library.', how: 'Scopes queries strictly to matching school_code records.', example: 'e.g. VBPGZ or DPS123' },
 { match: /admission_no|admission/i, title: ' Admission Number', what: 'Your official school enrollment ID used for verification and borrowing.', how: 'Matches admission_no in users and student_profiles.', example: 'e.g. ADM-2026-104' },
 { match: /isbn/i, title: ' ISBN Number', what: '10- or 13-digit standard book identifier used to fetch book metadata.', how: 'Looks up existing catalog copies or external book metadata.', example: 'e.g. 9780735211292' },
 { match: /barcode/i, title: ' Barcode ID', what: 'Unique sticker code for fast issue/return scanning.', how: 'Matches barcode_id on physical book copies.', example: 'Scan with handheld scanner or camera.' },
 { match: /search|filter|⌘k|ctrl\+k/i, title: ' Search & Filter', what: 'Quickly narrows down books, members, or records as you type.', how: 'Filters visible lists or queries backend endpoints by keyword.', example: 'Type a book title, author, student name, or ID.' },
 { match: /notification|bell/i, title: ' Notifications', what: 'Shows due-date reminders, class alerts, and admin announcements.', how: 'Fetches unread notifications and Web Push alerts for your user ID.', example: 'Check here for upcoming live classes or return reminders.' },
 { match: /profile|avatar|settings/i, title: ' Profile & Settings', what: 'View your canonical profile, update preferences, or manage 2FA security.', how: 'Reads/updates your unified user profile across all modules.', example: 'Update your reading interests or avatar anytime.' },
 { match: /logout|sign out/i, title: ' Sign Out', what: 'Safely ends your current session on this device.', how: 'Destroys server session and clears the session cookie.', example: 'Always sign out on shared school computers.' }
  ];

  function getElementDescriptor(el) {
    if (!el) return '';
    const parts = [
      el.id || '',
      el.name || '',
      el.getAttribute('href') || '',
      el.getAttribute('onclick') || '',
      el.getAttribute('placeholder') || '',
      el.getAttribute('aria-label') || '',
      (el.innerText || el.textContent || '').slice(0, 80)
    ];
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  function findRule(el) {
    const desc = getElementDescriptor(el);
    if (!desc) return null;
    for (const r of RULES) {
      if (r.match.test(desc)) return r;
    }
    return null;
  }

  // Build floating Guide UI (bottom-left so it never clashes with bottom-right Libra AI)
  const style = document.createElement('style');
  style.textContent = `
    #librikaGuidePill {
      position: fixed;
      left: 14px;
      bottom: 76px;
      z-index: 9990;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 13px;
      border-radius: 9999px;
      background: #FFFFFF;
      color: #1E293B;
      border: 1.5px solid #CBD5E1;
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
      font-family: Inter, -apple-system, sans-serif;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.18s ease;
    }
    #librikaGuidePill.active {
      background: #4361EE;
      color: #FFFFFF;
      border-color: #4361EE;
      box-shadow: 0 8px 24px rgba(67, 97, 238, 0.35);
    }
    #librikaGuideCard {
      position: fixed;
      left: 14px;
      bottom: 124px;
      z-index: 9991;
      width: min(360px, calc(100vw - 28px));
      background: #FFFFFF;
      border: 1.5px solid #BFDBFE;
      border-radius: 14px;
      padding: 14px 16px;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.18);
      font-family: Inter, -apple-system, sans-serif;
      display: none;
    }
    .librika-hint-highlight {
      outline: 2px solid #4361EE !important;
      outline-offset: 2px !important;
      border-radius: 8px;
    }
    @media (min-width: 769px) {
      #librikaGuidePill { bottom: 20px; left: 20px; }
      #librikaGuideCard { bottom: 68px; left: 20px; }
    }
  `;
  document.head.appendChild(style);

  const pill = document.createElement('button');
  pill.id = 'librikaGuidePill';
  pill.type = 'button';
  pill.title = 'Turn on Interactive Guide Mode to inspect any button, card, or field';
  pill.innerHTML = '<span><svg class="lb-svg-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-0.18em;flex-shrink:0;" aria-hidden="true"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/></svg></span><span id="librikaGuidePillText">Guide</span>';

  const card = document.createElement('div');
  card.id = 'librikaGuideCard';
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
      <strong id="lgCardTitle" style="font-size:14.5px;color:#0F172A;"><svg class='lb-svg-icon' width='1em' height='1em' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' style='display:inline-block;vertical-align:-0.18em;flex-shrink:0;' aria-hidden='true'><path d='M9 18h6'/><path d='M10 22h4'/><path d='M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14'/></svg> Guide Mode Active</strong>
      <button type="button" id="lgCardClose" style="background:none;border:none;color:#64748B;font-size:15px;cursor:pointer;padding:0 4px;">✕</button>
    </div>
    <div id="lgCardWhat" style="font-size:13px;color:#334155;line-height:1.45;margin-bottom:6px;">Hover or tap any card, button, tab, or input field to see what it does and how it fetches data.</div>
    <div id="lgCardHow" style="font-size:12px;color:#64748B;line-height:1.4;margin-bottom:6px;"></div>
    <div id="lgCardExample" style="font-size:12px;color:#1D4ED8;background:#EFF6FF;padding:6px 9px;border-radius:8px;display:none;"></div>
  `;

  let guideActive = false;
  let lastHighlighted = null;

  function showRuleInCard(rule) {
    if (!rule) return;
    document.getElementById('lgCardTitle').textContent = rule.title;
    document.getElementById('lgCardWhat').textContent = rule.what;
    const howEl = document.getElementById('lgCardHow');
    howEl.innerHTML = rule.how ? `<strong>How it works:</strong> ${rule.how}` : '';
    const exEl = document.getElementById('lgCardExample');
    if (rule.example) {
      exEl.style.display = 'block';
      exEl.innerHTML = `<strong>Example:</strong> ${rule.example}`;
    } else {
      exEl.style.display = 'none';
    }
    card.style.display = 'block';
  }

  function toggleGuide(force) {
    guideActive = typeof force === 'boolean' ? force : !guideActive;
    pill.classList.toggle('active', guideActive);
    document.getElementById('librikaGuidePillText').textContent = guideActive ? 'Guide: ON' : 'Guide';
    card.style.display = guideActive ? 'block' : 'none';
    if (!guideActive && lastHighlighted) {
      lastHighlighted.classList.remove('librika-hint-highlight');
      lastHighlighted = null;
    }
  }

  function tagElements() {
    const candidates = document.querySelectorAll('a, button, input, select, textarea, .stat-card, .sp-stat-card, .lp-stat-card, .sa-stat-card, .personal-card');
    candidates.forEach(el => {
      if (el.closest('#librikaGuideCard') || el.id === 'librikaGuidePill') return;
      if (el.dataset.libHintTagged) return;
      const rule = findRule(el);
      if (rule) {
        el.dataset.libHintTagged = '1';
        if (!el.getAttribute('title')) {
          el.setAttribute('title', `${rule.title}: ${rule.what} (${rule.example})`);
        }
      }
    });
  }

  function inspectTarget(target) {
    if (!guideActive || !target || target.closest('#librikaGuideCard') || target.id === 'librikaGuidePill') return;
    const el = target.closest('a, button, input, select, textarea, .stat-card, .sp-stat-card, .lp-stat-card, .sa-stat-card, .personal-card');
    if (!el) return;
    const rule = findRule(el);
    if (!rule) return;
    if (lastHighlighted && lastHighlighted !== el) {
      lastHighlighted.classList.remove('librika-hint-highlight');
    }
    el.classList.add('librika-hint-highlight');
    lastHighlighted = el;
    showRuleInCard(rule);
  }

  function init() {
    document.body.appendChild(pill);
    document.body.appendChild(card);
    pill.addEventListener('click', () => toggleGuide());
    document.getElementById('lgCardClose').addEventListener('click', () => toggleGuide(false));

    tagElements();
    document.addEventListener('mouseover', (e) => inspectTarget(e.target), true);
    document.addEventListener('focusin', (e) => inspectTarget(e.target), true);
    document.addEventListener('click', (e) => {
      if (!guideActive) return;
      const el = e.target.closest('a, button, input, select, textarea, .stat-card, .sp-stat-card, .lp-stat-card, .sa-stat-card, .personal-card');
      if (el && !el.closest('#librikaGuideCard') && el.id !== 'librikaGuidePill' && findRule(el)) {
        inspectTarget(el);
      }
    }, true);

    let debounceTimer = null;
    try {
      const obs = new MutationObserver(() => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(tagElements, 350);
      });
      obs.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
