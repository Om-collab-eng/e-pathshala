/**
 * Comprehensive Automated Verification Suite for Librika Phase 4:
 * UI Architecture, Modularization, Design System & Frontend Performance
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const ejsMate = require('ejs-mate');

async function runPhase4Tests() {
  console.log('🎨 Starting Phase 4: Frontend Architecture & UI Modernization Tests...\n');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 1: Design System CSS Verification
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 1: Unified Design System CSS ---');
  const cssPath = path.join(__dirname, '../static/librika-design-system.css');
  assert(fs.existsSync(cssPath), 'librika-design-system.css must exist');
  const cssContent = fs.readFileSync(cssPath, 'utf8');

  // Verify critical design tokens
  assert(cssContent.includes('--lib-primary:'), 'Missing --lib-primary token');
  assert(cssContent.includes('--lib-surface:'), 'Missing --lib-surface token');
  assert(cssContent.includes('--lib-font-sans:'), 'Missing --lib-font-sans token');
  assert(cssContent.includes('--lib-touch-min: 44px;'), 'Missing 44px touch target standard');
  assert(cssContent.includes('.lib-btn-primary'), 'Missing .lib-btn-primary class');
  assert(cssContent.includes('.lib-card'), 'Missing .lib-card class');
  assert(cssContent.includes('.lib-stat-card'), 'Missing .lib-stat-card class');
  assert(cssContent.includes('.lib-table'), 'Missing .lib-table class');
  assert(cssContent.includes('.lib-empty-state'), 'Missing .lib-empty-state class');
  assert(cssContent.includes('.lib-skeleton'), 'Missing .lib-skeleton class');
  assert(cssContent.includes('.lib-grid-4'), 'Missing responsive grid tokens');
  console.log('✅ Test 1 Passed: Design system tokens & component classes verified.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 2: Layout Engine Unification & Error Views
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 2: Layout Engine Unification & Error Handlers ---');
  const serverCode = fs.readFileSync(path.join(__dirname, '../server_new.js'), 'utf8');
  assert(!serverCode.includes("require('express-ejs-layouts')"), 'express-ejs-layouts must be removed');
  assert(!serverCode.includes("app.use(expressLayouts)"), 'app.use(expressLayouts) must be removed');
  assert(serverCode.includes("app.engine('ejs', ejsMate)"), 'ejsMate must be the active engine');
  assert(serverCode.includes("render('404'"), '404 handler must render views/404.ejs');
  assert(serverCode.includes("render('500'"), '500 handler must render views/500.ejs');

  // Verify 404 & 500 template contents
  const err404 = fs.readFileSync(path.join(__dirname, '../views/404.ejs'), 'utf8');
  const err500 = fs.readFileSync(path.join(__dirname, '../views/500.ejs'), 'utf8');
  assert(err404.includes('layout("base")'), '404.ejs must use base layout');
  assert(err500.includes('layout("base")'), '500.ejs must use base layout');
  assert(err404.includes('Page Not Found'), '404.ejs must display user-friendly title');
  assert(err500.includes('System Error Encountered'), '500.ejs must display user-friendly title');
  console.log('✅ Test 2 Passed: Single layout engine unified and modern error views wired.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 3: Reusable EJS Component Partials
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 3: Reusable EJS Component Partials ---');
  const partials = [
    'unified_topbar.ejs',
    'unified_sidebar.ejs',
    'stat_card.ejs',
    'empty_state.ejs',
    'loading_state.ejs',
    'pagination.ejs',
    'modal.ejs'
  ];

  for (const p of partials) {
    const pPath = path.join(__dirname, '../views/partials', p);
    assert(fs.existsSync(pPath), `Partial views/partials/${p} must exist`);
    const content = fs.readFileSync(pPath, 'utf8');
    assert(content.length > 50, `Partial ${p} must contain valid markup`);
  }
  console.log('✅ Test 3 Passed: All 7 core reusable frontend partials verified.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 4: EJS Partial Render Testing
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 4: Dynamic Component Rendering ---');
  // 4a. Stat Card Render
  const statCardEjs = fs.readFileSync(path.join(__dirname, '../views/partials/stat_card.ejs'), 'utf8');
  const renderedStat = ejs.render(statCardEjs, {
    icon: '📚',
    label: 'Total Circulated Books',
    value: '1,420',
    subtext: 'past 30 days',
    trend: '+12%',
    color: '#0056D2',
    lightColor: '#E8F0FE'
  });
  assert(renderedStat.includes('Total Circulated Books'), 'Stat card must render label');
  assert(renderedStat.includes('1,420'), 'Stat card must render value');
  assert(renderedStat.includes('+12%'), 'Stat card must render trend');

  // 4b. Empty State Render
  const emptyStateEjs = fs.readFileSync(path.join(__dirname, '../views/partials/empty_state.ejs'), 'utf8');
  const renderedEmpty = ejs.render(emptyStateEjs, {
    icon: '📭',
    title: 'No Active Reservations',
    description: 'You currently have no hold requests in queue.',
    actionText: 'Browse Catalog',
    actionUrl: '/student/browse'
  });
  assert(renderedEmpty.includes('No Active Reservations'), 'Empty state must render title');
  assert(renderedEmpty.includes('Browse Catalog'), 'Empty state must render CTA');

  // 4c. Pagination Render
  const paginationEjs = fs.readFileSync(path.join(__dirname, '../views/partials/pagination.ejs'), 'utf8');
  const renderedPagination = ejs.render(paginationEjs, {
    currentPage: 2,
    totalPages: 5,
    baseUrl: '/catalog/books',
    queryParams: 'genre=Science'
  });
  assert(renderedPagination.includes('page=1'), 'Pagination must link previous page');
  assert(renderedPagination.includes('page=3'), 'Pagination must link next page');
  assert(renderedPagination.includes('active">'), 'Active page must have active class');

  console.log('✅ Test 4 Passed: Dynamic partial components render cleanly without syntax errors.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 5: Role-Specific Navigation Contracts
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 5: Role-Specific Navigation Contracts ---');
  const sidebarEjs = fs.readFileSync(path.join(__dirname, '../views/partials/unified_sidebar.ejs'), 'utf8');

  // Super Admin view
  const saNav = ejs.render(sidebarEjs, { user: { role: 'super_admin', name: 'Super Admin' }, activeTab: 'dashboard' });
  assert(saNav.includes('Global Overview'), 'Super Admin must have Global Overview');
  assert(saNav.includes('Institutions'), 'Super Admin must have Institutions');
  assert(saNav.includes('Subscriptions & Tiers'), 'Super Admin must have Plans');
  assert(saNav.includes('Global Audit Logs'), 'Super Admin must have Audit Logs');

  // Librarian view
  const libNav = ejs.render(sidebarEjs, { user: { role: 'librarian', name: 'Mrs. Librarian' }, activeTab: 'dashboard' });
  assert(libNav.includes('Operations Center'), 'Librarian must have Operations Center');
  assert(libNav.includes('Checkout / Issue'), 'Librarian must have Checkout');
  assert(libNav.includes('Book Catalogue'), 'Librarian must have Book Catalogue');
  assert(libNav.includes('Members Roster'), 'Librarian must have Members Roster');

  // Student view
  const stdNav = ejs.render(sidebarEjs, { user: { role: 'student', name: 'Rohan' }, activeTab: 'dashboard' });
  assert(stdNav.includes('Student Home'), 'Student must have Student Home');
  assert(stdNav.includes('Explore Catalog'), 'Student must have Catalog');
  assert(stdNav.includes('My Bookshelf'), 'Student must have Bookshelf');
  assert(stdNav.includes('Chapter Quizzes'), 'Student must have Quizzes');
  assert(stdNav.includes('Live Classroom'), 'Student must have Live Classroom');

  // Parent view
  const parNav = ejs.render(sidebarEjs, { user: { role: 'parent', name: 'Mrs. Priya' }, activeTab: 'overview' });
  assert(parNav.includes('Children Overview'), 'Parent must have Children Overview');
  assert(parNav.includes('Reading Activity'), 'Parent must have Reading Activity');
  assert(parNav.includes('Live Class Attendance'), 'Parent must have Attendance');

  console.log('✅ Test 5 Passed: All role navigation contracts strictly satisfied.');

  // ───────────────────────────────────────────────────────────────────────────
  // TEST 6: Documentation Deliverables
  // ───────────────────────────────────────────────────────────────────────────
  console.log('--- Test 6: Documentation Deliverables ---');
  assert(fs.existsSync(path.join(__dirname, '../LIBRIKA_DESIGN_SYSTEM.md')), 'LIBRIKA_DESIGN_SYSTEM.md must exist');
  console.log('✅ Test 6 Passed: Design system documentation verified.');

  console.log('\n🎉 ALL 6 PHASE 4 FRONTEND VERIFICATION TESTS PASSED!\n');
}

runPhase4Tests()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ Phase 4 test failed:', err);
    process.exit(1);
  });
