/**
 * services/browserQaAgent.js
 * Lightweight, memory-bounded Browser & UI QA Agent.
 * Executes real HTTP/session navigation + DOM/EJS/CSS leak & security checks
 * against the local server and saves private .md reports viewable only in Super Admin Web Agent.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const db = require('../db');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const REPORTS_DIR = path.join(PROJECT_ROOT, 'data', 'agent_reports');
const MAX_BODY_BYTES = 256 * 1024; // Cap per-response memory buffer at 256 KB
const MAX_DELTA_RSS_MB = 140;      // Abort gracefully if QA run raises RSS by >140 MB

let activeRunLock = false;

function ensureReportsDir() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
}

function sanitizeReportFilename(name) {
  const base = path.basename(String(name || ''));
  if (!/^[a-zA-Z0-9._-]+\.md$/.test(base)) return null;
  const full = path.resolve(REPORTS_DIR, base);
  if (!full.startsWith(REPORTS_DIR + path.sep)) return null;
  return full;
}

function listReports() {
  ensureReportsDir();
  const files = fs.readdirSync(REPORTS_DIR)
    .filter(f => f.endsWith('.md'))
    .map(f => {
      const full = path.join(REPORTS_DIR, f);
      const st = fs.statSync(full);
      let title = f;
      try {
        const firstLine = fs.readFileSync(full, 'utf8').split('\n').find(l => l.startsWith('# '));
        if (firstLine) title = firstLine.replace(/^#\s+/, '').trim();
      } catch (e) {}
      return {
        filename: f,
        title: title.slice(0, 90),
        sizeBytes: st.size,
        updatedAt: st.mtime.toISOString()
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return files.slice(0, 40);
}

function readReport(filename) {
  const full = sanitizeReportFilename(filename);
  if (!full || !fs.existsSync(full)) return null;
  return {
    filename: path.basename(full),
    content: fs.readFileSync(full, 'utf8')
  };
}

function deleteReport(filename) {
  const full = sanitizeReportFilename(filename);
  if (!full || !fs.existsSync(full)) return false;
  fs.unlinkSync(full);
  return true;
}

function getTargetPort() {
  return parseInt(process.env.PORT || '3000', 10) || 3000;
}

function httpStep(urlPath, { method = 'GET', cookie = '', headers = {}, maxRedirects = 2 } = {}) {
  return new Promise((resolve) => {
    const port = getTargetPort();
    const startMs = Date.now();
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      method,
      timeout: 5000,
      headers: {
        'User-Agent': 'Librika-BrowserQA/1.0',
        'Connection': 'close',
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers
      }
    }, (res) => {
      const chunks = [];
      let received = 0;
      res.on('data', (chunk) => {
        if (received < MAX_BODY_BYTES) {
          const slice = chunk.slice(0, MAX_BODY_BYTES - received);
          chunks.push(slice);
          received += slice.length;
        }
      });
      res.on('end', () => {
        const rawSetCookie = res.headers['set-cookie'];
        let nextCookie = cookie;
        if (Array.isArray(rawSetCookie) && rawSetCookie.length > 0) {
          const sid = rawSetCookie.map(c => c.split(';')[0]).find(c => c.startsWith('connect.sid='));
          if (sid) nextCookie = sid;
        }
        const status = res.statusCode || 0;
        const loc = res.headers.location || '';
        if (maxRedirects > 0 && [301, 302, 303, 307, 308].includes(status) && loc.startsWith('/')) {
          return httpStep(loc, { method: 'GET', cookie: nextCookie, headers, maxRedirects: maxRedirects - 1 })
            .then(resolve);
        }
        resolve({
          status,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
          cookie: nextCookie,
          ms: Date.now() - startMs,
          finalPath: urlPath
        });
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ status: 0, error: 'Request timed out (5s)', body: '', headers: {}, cookie, ms: Date.now() - startMs, finalPath: urlPath });
    });
    req.on('error', (err) => {
      resolve({ status: 0, error: err.message, body: '', headers: {}, cookie, ms: Date.now() - startMs, finalPath: urlPath });
    });
    req.end();
  });
}

function getRssMB() {
  return Math.round(process.memoryUsage().rss / 1048576);
}

async function runBrowserQaSuite({ target = 'full', focus = '' } = {}) {
  if (activeRunLock) {
    throw new Error('A Browser QA Agent run is already in progress. Please wait for it to finish.');
  }
  activeRunLock = true;
  ensureReportsDir();

  const startedAt = new Date();
  const baseRss = getRssMB();
  let peakRss = baseRss;
  const results = [];

  function record(name, ok, detail, ms = 0) {
    const rss = getRssMB();
    if (rss > peakRss) peakRss = rss;
    results.push({ name, ok: Boolean(ok), detail: String(detail || ''), ms, rss });
    if ((rss - baseRss) > MAX_DELTA_RSS_MB) {
      throw new Error(`Memory safety guard triggered (+${rss - baseRss} MB RSS). Aborting remaining checks.`);
    }
  }

  try {
    // 1. Public Routes & Security Headers
    for (const p of ['/', '/login', '/register', '/api/ads']) {
      const r = await httpStep(p);
      const hasStackLeak = /ReferenceError:|TypeError:|SyntaxError:|at\s+\/.*:\d+:\d+/.test(r.body);
      const hasSecHeaders = Boolean(r.headers['x-content-type-options'] && r.headers['content-security-policy']);
      record(
        `Public Route GET ${p}`,
        r.status === 200 && !hasStackLeak && hasSecHeaders,
        `HTTP ${r.status} (${r.ms}ms) · SecHeaders: ${hasSecHeaders ? 'OK' : 'Missing'} · StackLeak: ${hasStackLeak ? 'YES' : 'None'}`,
        r.ms
      );
    }

    // 2. Super Admin Auth Boundary (must reject unauthenticated requests)
    for (const p of ['/super-admin/analytics', '/super-admin/api/roles', '/super-admin/api/mobile-agent/reports']) {
      const r = await httpStep(p, { headers: { Accept: 'application/json' }, maxRedirects: 0 });
      const blocked = r.status === 401 || r.status === 403 || r.status === 302;
      record(`Auth Gate GET ${p}`, blocked, `HTTP ${r.status} (${r.ms}ms) — unauthenticated blocked=${blocked}`, r.ms);
    }

    // 3. Demo Librarian Flow & Credential/DOM Leak Check
    if (target === 'full' || target === 'librarian') {
      const libLogin = await httpStep('/demo-login/librarian', { maxRedirects: 2 });
      const libBody = libLogin.body || '';
      const hasSecretLeak = /\b(plain_pass|two_factor_secret|reset_token)\b/i.test(libBody) || /\$2[aby]\$\d{2}\$/.test(libBody);
      const hasHorizontalGuard = libBody.includes('librarian-pro.css');
      record(
        'Demo Librarian Portal (/admin)',
        libLogin.status === 200 && !hasSecretLeak && hasHorizontalGuard,
        `HTTP ${libLogin.status} (${libLogin.ms}ms) · SecretLeak: ${hasSecretLeak ? 'FOUND' : 'None'} · LayoutCSS: ${hasHorizontalGuard ? 'OK' : 'Missing'}`,
        libLogin.ms
      );

      // Check Librarian API /admin/api/ads & /admin/api/circulation/search-books
      if (libLogin.cookie) {
        const booksApi = await httpStep('/admin/api/circulation/search-books?q=', { cookie: libLogin.cookie });
        record('Librarian Search Books API', booksApi.status === 200, `HTTP ${booksApi.status} (${booksApi.ms}ms)`, booksApi.ms);
        await httpStep('/logout', { cookie: libLogin.cookie, maxRedirects: 0 });
      }
    }

    // 4. Restricted Role DOM Isolation Audit (ad_manager rendering check)
    try {
      const adminTpl = fs.readFileSync(path.join(PROJECT_ROOT, 'views', 'admin.ejs'), 'utf8');
      const restrictedHtml = ejs.render(adminTpl, {
        title: 'Test',
        currentModule: 'ads',
        currentTab: 'default',
        renderDate: (d) => String(d || ''),
        school: { name: 'Test School', school_code: 'TEST01' },
        subscription: {},
        librarian: { name: 'Ad Mgr', role: 'ad_manager' },
        patronTickets: [],
        session: { user_id: 1, role: 'ad_manager', school_code: 'TEST01', name: 'Ad Mgr' },
        settings: {},
        stats: { total_books: 0, total_copies: 0, available_copies: 0, damaged_copies: 0, lost_copies: 0, active_issues: 0, overdue_count: 0, due_today: 0, total_members: 0, total_students: 0, total_teachers: 0, total_staff: 0, total_returned: 0, total_digital: 0, pending_reservations: 0, student_progress_count: 0 },
        books: [], bookCopies: [], students: [], teachers: [], parents: [], librarians: [], admins: [], staff: [], allUsers: [],
        activeLoans: [], returnedLoans: [], allTransactions: [], reservations: [], digitalItems: [], studioSessions: [], auditLogs: [],
        notificationsList: [], reviews: [], barcodeSettings: {},
        acqStats: { total_acquisitions: 0, total_books: 0, total_copies: 0, total_value: 0 },
        acquisitions: [], acqVendors: [],
        studentProgressItems: [], studentProgressCounts: { total: 0, books: 0, quizzes: 0, courses: 0, students: 0 },
        dailyQuote: { quote: 'Test', author: 'Test', index: 0 },
        libraryQuotes: [],
        hasPerm: (p) => String(p).startsWith('ads.'),
        isSuperAdminOrImpersonating: false,
        isImpersonating: false
      }, { filename: path.join(PROJECT_ROOT, 'views', 'admin.ejs') });
      const leakedRestricted = restrictedHtml.includes('id="module-members"') ||
        restrictedHtml.includes('id="module-settings"') ||
        restrictedHtml.includes('id="module-catalog"') ||
        restrictedHtml.includes('id="agyFloatRoot"');
      record(
        'Restricted Role DOM Isolation (ad_manager)',
        !leakedRestricted && restrictedHtml.includes('id="module-ads"'),
        leakedRestricted ? 'Unauthorized module/overlay leaked into restricted DOM!' : 'Only ads module rendered; members/settings/catalog/overlay absent'
      );
    } catch (ejsErr) {
      record('Restricted Role DOM Isolation (ad_manager)', false, 'EJS render error: ' + ejsErr.message);
    }

    // 5. Demo Student & Parent Portals
    if (target === 'full') {
      for (const rName of ['student', 'parent']) {
        const res = await httpStep(`/demo-login/${rName}`, { maxRedirects: 2 });
        const leak = /ReferenceError:|TypeError:|at\s+\/.*:\d+:\d+/.test(res.body || '');
        record(`Demo ${rName.toUpperCase()} Portal`, res.status === 200 && !leak, `HTTP ${res.status} (${res.ms}ms)`, res.ms);
        if (res.cookie) await httpStep('/logout', { cookie: res.cookie, maxRedirects: 0 });
      }
    }

    // 6. Core EJS Template Compilation Sweep
    const viewsToCheck = [
      'views/mobile_agent.ejs',
      'views/partials/agy_floating_overlay.ejs',
      'views/admin.ejs',
      'views/student.ejs',
      'views/parent.ejs'
    ];
    for (const v of viewsToCheck) {
      try {
        const src = fs.readFileSync(path.join(PROJECT_ROOT, v), 'utf8');
        ejs.compile(src, { filename: path.join(PROJECT_ROOT, v) });
        record(`EJS Compile ${v}`, true, 'Compiled cleanly');
      } catch (e) {
        record(`EJS Compile ${v}`, false, e.message);
      }
    }

    // 7. Database RBAC Integrity Check
    try {
      const rolesRes = await db.query('SELECT id, name, slug, is_system FROM roles ORDER BY id ASC');
      const roles = rolesRes.rows || [];
      const hasAdTwo = roles.some(r => r.slug === 'ad_manager_two');
      const leftoverTestRoles = roles.filter(r => /^(cat_viewer|cat_curator|ad_specialist)_\d+$/i.test(r.slug));
      record(
        'RBAC Roles Table Check',
        leftoverTestRoles.length === 0,
        `Total roles: ${roles.length} · ad_manager_two: ${hasAdTwo ? 'present' : 'missing'} · Leftover test roles: ${leftoverTestRoles.length}`
      );
    } catch (dbErr) {
      record('RBAC Roles Table Check', false, dbErr.message);
    }
  } catch (abortErr) {
    record('Memory / Execution Guard', false, abortErr.message);
  } finally {
    activeRunLock = false;
  }

  const endRss = getRssMB();
  const passed = results.filter(r => r.ok).length;
  const failed = results.length - passed;
  const durationSec = ((Date.now() - startedAt.getTime()) / 1000).toFixed(2);

  const mdLines = [
    `# Browser & UI QA Agent Report (${target.toUpperCase()})`,
    ``,
    `- **Generated At:** ${startedAt.toISOString()}`,
    `- **Focus:** ${focus || 'Full UI, Librarian Leak, RBAC & Route Smoke Suite'}`,
    `- **Result:** **${passed}/${results.length} passed** (${failed} failed)`,
    `- **Duration:** ${durationSec}s`,
    `- **Memory Footprint:** Start RSS \`${baseRss} MB\` → Peak RSS \`${peakRss} MB\` → End RSS \`${endRss} MB\` (Delta: \`+${Math.max(0, peakRss - baseRss)} MB\`)`,
    ``,
    `## Step-by-Step Test Results`,
    ``,
    `| # | Check | Status | Details |`,
    `|---|-------|--------|---------|`,
    ...results.map((r, i) => `| ${i + 1} | ${r.name} | ${r.ok ? 'PASS' : 'FAIL'} | ${r.detail.replace(/\|/g, '\\|')} |`),
    ``
  ];

  const slug = String(focus || target || 'qa').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28) || 'qa';
  const filename = `qa_${startedAt.toISOString().replace(/[:.]/g, '-').slice(0, 19)}_${slug}.md`;
  const fullPath = path.join(REPORTS_DIR, filename);
  const content = mdLines.join('\n');
  fs.writeFileSync(fullPath, content, 'utf8');

  return {
    filename,
    passed,
    failed,
    total: results.length,
    durationSec: Number(durationSec),
    memoryMB: { start: baseRss, peak: peakRss, end: endRss, delta: Math.max(0, peakRss - baseRss) },
    content
  };
}

module.exports = {
  REPORTS_DIR,
  runBrowserQaSuite,
  listReports,
  readReport,
  deleteReport,
  isQaRunning: () => activeRunLock
};
