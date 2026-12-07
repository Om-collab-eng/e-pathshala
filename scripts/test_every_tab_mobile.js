const { spawn } = require('child_process');
const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://librika.in';
const CDP_PORT = 9224;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUTPUT_DIR = path.join(__dirname, '..', 'evidence', 'mobile-all-tabs');

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.on('open', resolve);
      this.ws.on('error', reject);
    });

    this.ws.on('message', raw => {
      const msg = JSON.parse(raw);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
    }
  }
}

async function startChrome() {
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--ignore-certificate-errors'
  ]);

  let attempts = 0;
  while (attempts < 25) {
    try {
      await sleep(250);
      const res = await new Promise((resolve, reject) => {
        const req = http.request(`http://localhost:${CDP_PORT}/json/new`, { method: 'PUT' }, res => {
          let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d)));
        });
        req.on('error', reject);
        req.end();
      });
      return { chrome, target: res };
    } catch (e) {
      attempts++;
    }
  }
  throw new Error('Could not launch Chrome');
}

const AUDIT_PLAN = [
  // ── 1. LIBRARIAN / SCHOOL ADMIN TABS ───────────────────────────────────
  {
    role: 'Librarian',
    authUrl: `${BASE_URL}/demo-login/librarian`,
    items: [
      { id: 'lib_01_dashboard', name: 'Dashboard Module', url: `${BASE_URL}/admin?module=dashboard` },
      { id: 'lib_02_catalog_books', name: 'Catalog: Books Tab', url: `${BASE_URL}/admin?module=catalog`, switchAction: `switchCatalogTab('books')` },
      { id: 'lib_03_catalog_inventory', name: 'Catalog: Inventory & Copies Tab', url: `${BASE_URL}/admin?module=catalog`, switchAction: `switchCatalogTab('inventory')` },
      { id: 'lib_04_catalog_acquisitions', name: 'Catalog: Acquisitions & Vendors Tab', url: `${BASE_URL}/admin?module=catalog`, switchAction: `switchCatalogTab('acquisitions')` },
      { id: 'lib_05_circulation_issue', name: 'Circulation: Issue Desk', url: `${BASE_URL}/admin?module=circulation`, switchAction: `switchCirculationTab('issue')` },
      { id: 'lib_06_circulation_return', name: 'Circulation: Return Books', url: `${BASE_URL}/admin?module=circulation`, switchAction: `switchCirculationTab('return')` },
      { id: 'lib_07_circulation_renew', name: 'Circulation: Active Loans & Renewals', url: `${BASE_URL}/admin?module=circulation`, switchAction: `switchCirculationTab('renewals')` },
      { id: 'lib_08_members_students', name: 'Members: Students Tab', url: `${BASE_URL}/admin?module=members`, switchAction: `switchMemberTab('students')` },
      { id: 'lib_09_members_teachers', name: 'Members: Teachers Tab', url: `${BASE_URL}/admin?module=members`, switchAction: `switchMemberTab('teachers')` },
      { id: 'lib_10_members_staff', name: 'Members: Staff Tab', url: `${BASE_URL}/admin?module=members`, switchAction: `switchMemberTab('staff')` },
      { id: 'lib_11_requests_reservations', name: 'Requests: Book Reservations', url: `${BASE_URL}/admin?module=requests` },
      { id: 'lib_12_student_progress', name: 'Student Progress Analytics', url: `${BASE_URL}/admin?module=student-progress` },
      { id: 'lib_13_elibrary_books', name: 'E-Library: Books & Content', url: `${BASE_URL}/admin?module=e-library`, switchAction: `switchElibraryTab('books')` },
      { id: 'lib_14_elibrary_reviews', name: 'E-Library: Moderation & Reviews', url: `${BASE_URL}/admin?module=e-library`, switchAction: `switchElibraryTab('reviews')` },
      { id: 'lib_15_studio_upcoming', name: 'Live Studio: Upcoming Sessions', url: `${BASE_URL}/admin?module=studio`, switchAction: `switchStudioTab('upcoming')` },
      { id: 'lib_16_studio_live', name: 'Live Studio: Active Broadcasts', url: `${BASE_URL}/admin?module=studio`, switchAction: `switchStudioTab('live')` },
      { id: 'lib_17_analytics_reports', name: 'Analytics & Financial Reports', url: `${BASE_URL}/admin?module=analytics` },
      { id: 'lib_18_settings_rules', name: 'Settings: Lending & Policy Rules', url: `${BASE_URL}/admin?module=settings`, switchAction: `switchSettingsTab('rules')` },
      { id: 'lib_19_settings_quiz', name: 'Settings: AI Quiz Verification Rules', url: `${BASE_URL}/admin?module=settings`, switchAction: `switchSettingsTab('quiz')` },
      { id: 'lib_20_settings_profile', name: 'Settings: Profile & ID Avatar', url: `${BASE_URL}/admin?module=settings`, switchAction: `switchSettingsTab('profile')` },
      { id: 'lib_21_settings_audit', name: 'Settings: Security Audit Trail', url: `${BASE_URL}/admin?module=settings`, switchAction: `switchSettingsTab('audit')` },
      { id: 'lib_22_support_tickets', name: 'Support & Help Desk', url: `${BASE_URL}/admin?module=support` },
    ]
  },

  // ── 2. STUDENT TABS ───────────────────────────────────────────────────
  {
    role: 'Student',
    authUrl: `${BASE_URL}/demo-login/student`,
    items: [
      { id: 'stu_01_dashboard', name: 'Student Home & Streak', url: `${BASE_URL}/student?module=dashboard` },
      { id: 'stu_02_catalog', name: 'Student Book Catalog Search', url: `${BASE_URL}/student?module=catalog` },
      { id: 'stu_03_borrowings_active', name: 'My Loans: Currently Issued Books', url: `${BASE_URL}/student?module=borrowings`, switchAction: `switchBorrowingsTab('active')` },
      { id: 'stu_04_borrowings_history', name: 'My Loans: Historical Borrowings', url: `${BASE_URL}/student?module=borrowings`, switchAction: `switchBorrowingsTab('history')` },
      { id: 'stu_05_borrowings_fines', name: 'My Loans: Overdue Fines & Fees', url: `${BASE_URL}/student?module=borrowings`, switchAction: `switchBorrowingsTab('fines')` },
      { id: 'stu_06_elibrary', name: 'Digital E-Library Reader Hub', url: `${BASE_URL}/student?module=e-library` },
      { id: 'stu_07_learn_quizzes', name: 'Learn: Offline & Digital Quizzes', url: `${BASE_URL}/student?module=learn`, switchAction: `switchLearnTab('quizzes')` },
      { id: 'stu_08_learn_assignments', name: 'Learn: Class Assignments', url: `${BASE_URL}/student?module=learn`, switchAction: `switchLearnTab('assignments')` },
      { id: 'stu_09_learn_certificates', name: 'Learn: Reading Certificates', url: `${BASE_URL}/student?module=learn`, switchAction: `switchLearnTab('certificates')` },
      { id: 'stu_10_studio_live', name: 'Live Classes & Webinars Studio', url: `${BASE_URL}/student?module=studio` },
      { id: 'stu_11_saved_books', name: 'Saved: Bookmarks & Favorites', url: `${BASE_URL}/student?module=saved`, switchAction: `switchSavedTab('books')` },
      { id: 'stu_12_achievements', name: 'Badges & Reading Achievements', url: `${BASE_URL}/student?module=achievements` },
      { id: 'stu_13_ai_chat', name: 'Librika AI Interactive Tutor', url: `${BASE_URL}/student?module=ai` },
      { id: 'stu_14_profile', name: 'Student Profile & Digital Library Pass', url: `${BASE_URL}/student?module=profile` },
      { id: 'stu_15_support', name: 'Student Support Desk', url: `${BASE_URL}/student?module=support` },
    ]
  },

  // ── 3. TEACHER / FACULTY TABS ─────────────────────────────────────────
  {
    role: 'Teacher',
    authUrl: `${BASE_URL}/demo-login/teacher`,
    items: [
      { id: 'tea_01_studio', name: 'Teacher Studio & Live Webinars', url: `${BASE_URL}/student?module=studio` },
      { id: 'tea_02_dashboard', name: 'Faculty Operations Dashboard', url: `${BASE_URL}/student?module=dashboard` },
      { id: 'tea_03_learn', name: 'Curriculum & Quizzes Hub', url: `${BASE_URL}/student?module=learn` },
      { id: 'tea_04_catalog', name: 'Faculty Physical Catalog', url: `${BASE_URL}/student?module=catalog` },
      { id: 'tea_05_elibrary', name: 'Faculty Digital Library', url: `${BASE_URL}/student?module=e-library` },
    ]
  },

  // ── 4. PARENT PORTAL TABS ─────────────────────────────────────────────
  {
    role: 'Parent',
    authUrl: `${BASE_URL}/demo-login/parent`,
    items: [
      { id: 'par_01_dashboard', name: 'Parent Daily Operations Dashboard', url: `${BASE_URL}/parent?module=dashboard` },
      { id: 'par_02_notifications', name: 'School Alerts & Notifications', url: `${BASE_URL}/parent?module=notifications` },
      { id: 'par_03_child_overview', name: 'Child Profile & Summary', url: `${BASE_URL}/parent?module=child-overview` },
      { id: 'par_04_academics', name: 'Academics & Learning Records', url: `${BASE_URL}/parent?module=academics` },
      { id: 'par_05_quizzes', name: 'Ward Comprehension Quizzes', url: `${BASE_URL}/parent?module=quizzes` },
      { id: 'par_06_classes', name: 'Ward Live Classes & Schedule', url: `${BASE_URL}/parent?module=classes` },
      { id: 'par_07_resources', name: 'Curricular Learning Materials', url: `${BASE_URL}/parent?module=resources` },
      { id: 'par_08_library', name: 'Reading Pulse & Book Borrowing', url: `${BASE_URL}/parent?module=library` },
      { id: 'par_09_borrowed', name: 'Currently Borrowed Physical Books', url: `${BASE_URL}/parent?module=borrowed` },
      { id: 'par_10_due_dates', name: 'Return Due Dates & Fines', url: `${BASE_URL}/parent?module=due-dates` },
      { id: 'par_11_recommendations', name: 'Personalized Reading Recommendations', url: `${BASE_URL}/parent?module=recommendations` },
      { id: 'par_12_tracker', name: 'Daily Reading Activity Tracker', url: `${BASE_URL}/parent?module=reading-tracker` },
      { id: 'par_13_profile', name: 'Parent Account & Family Portability', url: `${BASE_URL}/parent?module=profile` },
      { id: 'par_14_support', name: 'Parent School Support Desk', url: `${BASE_URL}/parent?module=support` },
    ]
  },

  // ── 5. PERSONAL LIBRARY TABS ──────────────────────────────────────────
  {
    role: 'Personal',
    authUrl: `${BASE_URL}/demo-login/personal`,
    items: [
      { id: 'per_01_dashboard', name: 'Personal Library Dashboard & Streak', url: `${BASE_URL}/personal/dashboard` },
      { id: 'per_02_books', name: 'My Private Book Collection', url: `${BASE_URL}/personal/books` },
      { id: 'per_03_books_add', name: 'Manual Add Book Form', url: `${BASE_URL}/personal/books/add` },
      { id: 'per_04_reading', name: 'Reading Sessions & Progress Tracker', url: `${BASE_URL}/personal/reading` },
      { id: 'per_05_borrowing', name: 'Lending & Borrowing System', url: `${BASE_URL}/personal/borrowing` },
      { id: 'per_06_wishlist', name: 'Book Wishlist & Acquisition Targets', url: `${BASE_URL}/personal/wishlist` },
      { id: 'per_07_favorites', name: 'Starred & Favorite Books', url: `${BASE_URL}/personal/favorites` },
      { id: 'per_08_elibrary', name: 'Personal Digital E-Library Documents', url: `${BASE_URL}/personal/elibrary` },
      { id: 'per_09_scanner', name: 'AI Smart Cover & Barcode Scanner', url: `${BASE_URL}/personal/scan` },
      { id: 'per_10_settings', name: 'Personal Library Settings & Subscription', url: `${BASE_URL}/personal/settings` },
    ]
  },

  // ── 6. SUPER ADMIN TABS ───────────────────────────────────────────────
  {
    role: 'SuperAdmin',
    authUrl: `${BASE_URL}/demo-login/superadmin`,
    items: [
      { id: 'sup_01_dashboard', name: 'Global Network Operations Dashboard', url: `${BASE_URL}/super-admin`, switchAction: `switchTab('dashboard')` },
      { id: 'sup_02_schools', name: 'Schools & Tenant Management', url: `${BASE_URL}/super-admin`, switchAction: `switchTab('schools')` },
      { id: 'sup_03_users', name: 'Global Users & RBAC Roster', url: `${BASE_URL}/super-admin`, switchAction: `switchTab('users')` },
      { id: 'sup_04_books', name: 'Global Book Registry & Sync', url: `${BASE_URL}/super-admin`, switchAction: `switchTab('books')` },
      { id: 'sup_05_transactions', name: 'Financial & Subscription Transactions', url: `${BASE_URL}/super-admin`, switchAction: `switchTab('transactions')` },
      { id: 'sup_06_backups', name: 'Encrypted Backups & Disaster Recovery', url: `${BASE_URL}/super-admin`, switchAction: `switchTab('backups')` },
      { id: 'sup_07_audit', name: 'Master Security & Audit Logs', url: `${BASE_URL}/super-admin`, switchAction: `switchTab('audit')` },
      { id: 'sup_08_support', name: 'Institutional Support Ticket Desk', url: `${BASE_URL}/super-admin`, switchAction: `switchTab('support')` },
    ]
  }
];

async function runFullRoleTabAudit() {
  console.log('🚀 Starting Comprehensive Mobile UI Audit Across Every Tab of Every Role...');
  console.log(`Target: ${BASE_URL} | Viewport: 390px (Mobile Standard) & 320px (Ultra-Compact)\n`);

  const { chrome, target } = await startChrome();
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');

  const auditResults = [];
  let totalTested = 0;
  let totalPassed = 0;
  let totalIssues = 0;

  for (const roleGroup of AUDIT_PLAN) {
    console.log(`\n========================================================================`);
    console.log(`👤 AUDITING ROLE: [${roleGroup.role}] (${roleGroup.items.length} Tabs)`);
    console.log(`   Pre-authenticating via: ${roleGroup.authUrl}`);
    console.log(`========================================================================`);

    // Authenticate as role
    await client.send('Page.navigate', { url: roleGroup.authUrl });
    await sleep(2500);

    for (const item of roleGroup.items) {
      totalTested++;
      console.log(`\n📱 [${item.id}] ${item.name}...`);

      // Set standard mobile viewport
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true
      });

      // Navigate to tab url
      await client.send('Page.navigate', { url: item.url });
      await sleep(1800);

      // If there's an in-page tab switch action, trigger it
      if (item.switchAction) {
        await client.send('Runtime.evaluate', {
          expression: `try { ${item.switchAction}; } catch (e) { console.error(e); }`
        });
        await sleep(800);
      } else if (item.tabId) {
        await client.send('Runtime.evaluate', {
          expression: `
            try {
              document.querySelectorAll('.sa-tab-pane').forEach(p => p.classList.remove('active'));
              const targetPane = document.getElementById('${item.tabId}');
              if (targetPane) targetPane.classList.add('active');
            } catch(e) {}
          `
        });
        await sleep(600);
      }

      // Check overflow & layout health
      const evalResult = await client.send('Runtime.evaluate', {
        expression: `
          (() => {
            const vw = window.innerWidth;
            const docWidth = document.documentElement.scrollWidth;
            const hasDocOverflow = docWidth > vw;
            const badElements = [];
            
            document.querySelectorAll('*').forEach(el => {
              if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
              // Check if inside horizontal scroll container
              let parent = el.parentElement;
              let isScrollable = false;
              while (parent && parent !== document.body && parent !== document.documentElement) {
                const s = window.getComputedStyle(parent);
                if (s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowX === 'hidden' || s.overflowX === 'clip') {
                  isScrollable = true;
                  break;
                }
                parent = parent.parentElement;
              }
              if (isScrollable) return;

              const r = el.getBoundingClientRect();
              if (r.right > vw + 2 && el.offsetWidth > 0 && el.offsetHeight > 0) {
                badElements.push({
                  tag: el.tagName,
                  id: el.id || '',
                  cls: (el.className && typeof el.className === 'string') ? el.className.slice(0, 30) : '',
                  right: Math.round(r.right),
                  vw: vw
                });
              }
            });

            return {
              title: document.title,
              url: window.location.href,
              vw: vw,
              scrollWidth: docWidth,
              hasDocOverflow: hasDocOverflow,
              badCount: badElements.length,
              badElements: badElements.slice(0, 3)
            };
          })()
        `,
        returnByValue: true
      });

      const metrics = evalResult?.result?.value || {};
      const isClean = !metrics.hasDocOverflow && metrics.badCount === 0;

      // Also check 320px
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: 320,
        height: 650,
        deviceScaleFactor: 2,
        mobile: true
      });
      await sleep(600);

      const eval320 = await client.send('Runtime.evaluate', {
        expression: `({
          scrollWidth: document.documentElement.scrollWidth,
          vw: window.innerWidth,
          hasDocOverflow: document.documentElement.scrollWidth > window.innerWidth
        })`,
        returnByValue: true
      });
      const m320 = eval320?.result?.value || {};
      const is320Clean = !m320.hasDocOverflow;

      // Switch back to 390px for screenshot
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true
      });
      await sleep(400);

      const shot = await client.send('Page.captureScreenshot', { format: 'png' });
      const imgPath = path.join(OUTPUT_DIR, `${item.id}.png`);
      fs.writeFileSync(imgPath, Buffer.from(shot.data, 'base64'));

      if (isClean && is320Clean) {
        totalPassed++;
        console.log(`   ✅ PASS (390px: 0px overflow, 320px: 0px overflow) | Title: "${metrics.title}"`);
      } else {
        totalIssues++;
        console.warn(`   ⚠️ ISSUE DETECTED! 390px docWidth=${metrics.scrollWidth}px (vw=${metrics.vw}px), bad=${metrics.badCount}; 320px docWidth=${m320.scrollWidth}px (vw=${m320.vw}px)`);
        if (metrics.badElements && metrics.badElements.length) {
          console.warn(`      Elements:`, JSON.stringify(metrics.badElements));
        }
      }

      auditResults.push({
        id: item.id,
        role: roleGroup.role,
        name: item.name,
        url: item.url,
        isClean,
        is320Clean,
        scrollWidth390: metrics.scrollWidth,
        scrollWidth320: m320.scrollWidth,
        screenshot: `${item.id}.png`,
        badElements: metrics.badElements || []
      });
    }
  }

  client.close();
  try { chrome.kill(); } catch (_) {}

  console.log(`\n========================================================================`);
  console.log(`📊 FINAL SUMMARY OF FULL TAB MOBILE AUDIT:`);
  console.log(`   Total Tabs Tested: ${totalTested}`);
  console.log(`   Passed Perfectly:  ${totalPassed}`);
  console.log(`   Issues Identified: ${totalIssues}`);
  console.log(`========================================================================\n`);

  fs.writeFileSync(
    path.join(__dirname, '..', 'evidence', 'mobile_all_tabs_results.json'),
    JSON.stringify(auditResults, null, 2)
  );
}

runFullRoleTabAudit().catch(console.error);
