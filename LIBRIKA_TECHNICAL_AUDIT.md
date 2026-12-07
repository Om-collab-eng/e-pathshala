# LIBRIKA TECHNICAL AUDIT REPORT

**Date:** November 13, 2026  
**Auditor:** Antigravity (Lead Developer Agent)  
**Project:** Librika — EdTech & E-Library SaaS Platform  
**Target File:** `LIBRIKA_TECHNICAL_AUDIT.md`

---

## 1. Executive Summary & Overall Project Health

| Health Metric | Rating | Summary |
|---|:---:|---|
| **Core Business Logic** | **B+** | Rich functionality across circulation, subscriptions, quizzes, and parent-student linkages. |
| **Database Reliability** | **C** | SQLite `library_v3.db` has severe MySQL-migration schema artifacts (`INTEGER unsigned NOT NULL` on PKs breaking auto-increment in 13+ tables). Multiple 0-byte orphan SQLite databases exist. |
| **Security Posture** | **C-** | 28 users stored with plaintext passwords; plaintext login comparison fallback; hardcoded demo credentials in non-production. |
| **Frontend Architecture** | **C** | Monolithic EJS views (`admin.ejs` is 648 KB, `super_admin_dashboard.ejs` is 417 KB, `student.ejs` is 303 KB); dual layout engines (`ejsMate` + `express-ejs-layouts`). |
| **Test Suite Coverage** | **C+** | Unit verifications pass (`test_subscriptions.js` 6/6, `test_quiz_system.js` 7/7); integration tests fail on missing tables, schema constraints, and hardcoded port 3000 expectations. |

---

## 2. Area-by-Area Audit Findings

### A. Database Architecture

* **Active Database:**
  * `library_v3.db` (954 KB) is the **sole active SQLite database** connected via `db.js:136`.
  * `database.sqlite` (0 bytes), `db.sqlite` (0 bytes), `demo.db` (0 bytes), and `dev.sqlite` (0 bytes) are dead orphan stub files. `database.sqlite` is only referenced as a target for wiping in `scripts/reset_blank_catalog_and_elibrary.js:68`.
* **Multi-Engine Abstraction Layer (`db.js`):**
  * Employs custom placeholder conversions (`convertPlaceholders`) converting `$1, $2` to `?` and regex replacements for `ILIKE` $\to$ `LIKE`, `RANDOM()` $\to$ `RAND()`, and stripping `RETURNING` clauses.
  * **Missing Foreign Key Enforcement:** `db.js` does NOT execute `PRAGMA foreign_keys = ON;` upon SQLite connection, allowing orphaned foreign references across relational tables.
* **Critical SQLite PK Auto-Increment Defect:**
  * **File:** `library_v3.db` (Schema)
  * **Problem:** In 13+ tables, primary keys were migrated from MySQL using syntax `"id" INTEGER unsigned NOT NULL ... PRIMARY KEY ("id")`. In SQLite, unless defined exactly as `id INTEGER PRIMARY KEY` (without `unsigned NOT NULL`), SQLite does not alias the column to `rowid` and does not auto-increment.
  * **Impact:** Any `INSERT` statement omitting `id` immediately throws:
    `SQLITE_CONSTRAINT: NOT NULL constraint failed: <table_name>.id`
  * **Affected Tables:**
    1. `meeting_participants`
    2. `meeting_sessions`
    3. `meeting_join_requests`
    4. `meeting_recordings`
    5. `quiz_attempts`
    6. `quiz_answers`
    7. `loans`
    8. `fines`
    9. `audit_logs`
    10. `digital_book_readings`
    11. `digital_documents`
    12. `library_settings`
    13. `studio_attendance`
* **Missing Relational Tables:**
  * `student_profiles`: Expected by `tests/testMemberCsvImportExport.js:24`. Does not exist in `library_v3.db` (only `staff_profiles` and unified `users` table exist).

---

### B. Authentication, Authorization & RBAC

* **Roles Defined:** `super_admin`, `school_admin`, `librarian`, `student`, `personal`, `parent`.
* **RBAC Engine:**
  * Configured in `permissions.js` (45 permissions, 9 roles, 142 role-permission mappings in DB).
  * Enforced via `services/rbacService.js` and `middleware/roleHome.js`.
  * Server-side route isolation: `middleware/roleHome.js:superAdminIsolation` successfully redirects `super_admin` away from school-level views to `/super-admin`.
* **Critical Security Vulnerabilities:**
  1. **Plaintext Passwords in Database:**
     * **File:** `library_v3.db` (`users` table)
     * **Problem:** 28 user records (15 `owner`, 13 `student`) contain plaintext passwords instead of bcrypt hashes (`$2a$` / `$2b$`).
     * **Impact:** Confirmed by failure in `tests/testUnifiedUserProfile.js:25`.
  2. **Plaintext Password Comparison Fallback:**
     * **File:** `controllers/authController.js:81-85`
     * **Problem:** Falls back to unhashed string comparison (`userPass === inputPass`) if the stored password does not start with `$2a$` or `$2b$`.
  3. **Hardcoded Master Demo Credentials:**
     * **File:** `controllers/authController.js:88-94`
     * **Problem:** When `ALLOW_DEMO_LOGINS === 'true'` or `NODE_ENV !== 'production'`, hardcoded login identifiers (`8527198907`, `superadmin`, `admin`, `123`) bypass standard password hashing with weak passwords (`12345`, `admin123`, `2321`).
  4. **Inconsistent Server-Side Route Guarding:**
     * **File:** `routes/apiRoutes.js` and `routes/dataRoutes.js`
     * **Problem:** Several API endpoints check `req.session.user_id` but do not consistently verify role or school ownership, allowing potential horizontal cross-school data access if school_code is supplied via query/body.

---

### C. Core Library Management

* **Acquisition & Procurement:**
  * **Files:** `routes/admin.js:520+`, `views/admin_acquisitions.ejs`
  * **Status:** Fully functional UI and API for vendor management, purchase orders, and item cataloguing.
  * **Entitlement:** Properly protected by Goldium/Plantinium plan gates via `middleware/entitlementMiddleware.js`.
* **Cataloguing & Metadata Crawler:**
  * **Files:** `services/bookMetadataService.js`, `services/bookCrawlerService.js`, `services/groqBookAgent.js`
  * **Status:** Implements automated ISBN lookup and AI-driven bibliographic enrichment using Google Books and OpenLibrary APIs.
* **Scanning & AI OCR:**
  * **Files:** `services/ocrEngineService.js`, `ocr-scanner-system/`, `views/scanner_v2.ejs`
  * **Status:** Integrated with Tesseract (`eng.traineddata`, 5.2 MB in root). Allows scanning book titles, authors, and accession numbers.
* **Copy Management & Barcode Generation:**
  * **Files:** `services/bookCopyService.js`, `bwip-js` dependency in `package.json`
  * **Status:** Supports barcode printing (Code128, SVG), individual accession numbering, and copy condition tracking (`NEW`, `GOOD`, `DAMAGED`).
* **Circulation (Issuing, Returning, Renewals, Reservations):**
  * **Files:** `routes/admin.js`, `controllers/quizController.js`
  * **Status:** Logic for borrowing periods based on book size (Small: 7 days, Medium: 15 days, Big: 25 days) is verified in `test_quiz_system.js`.
  * **Bug:** Direct loan creation fails when SQLite attempts to insert into `loans` without providing `id` due to the `INTEGER unsigned NOT NULL` bug.
* **E-Library & Digital Publishing:**
  * **Files:** `routes/digital.js`, `views/digital_library.ejs`, `views/content_view.ejs`
  * **Status:** Supports student/author publications, chapter readers, digital reading timers, and content verification.

---

### D. Learning Management & Quizzes

* **Book-Based Quiz System:**
  * **Files:** `controllers/quizController.js`, `routes/quizRoutes.js`, `db/initQuizTables.js`
  * **Status:** **100% verified (7/7 checks passed in `test_quiz_system.js`)**.
  * **Capabilities:** Anti-bypass digital reading verification, server-side grading, book size borrowed-days mapping, return calculation, and points awarding.
* **Live Classes & Meetings (JaaS 8x8 WebRTC Integration):**
  * **Files:** `controllers/meetingController.js`, `services/jaasService.js`, `test_meeting_system.js`
  * **Status:** Implements RS256 JWT generation for 8x8 JaaS rooms, lobby moderation, and attendance heartbeats.
  * **Bug Discovered:** In `test_meeting_system.js:122`, invited students received HTTP 403. Root cause: `INSERT INTO meeting_participants` failed silently due to `meeting_participants.id` missing `AUTOINCREMENT` in `library_v3.db`.
* **Parent-Student Connectivity:**
  * **Files:** `db/migrateParentStudentRelationships.js`, `views/parent.ejs`, `static/parent-portal.css`, `routes/student.js`
  * **Status:** Schema and migration in place (7 parent-student mappings active in DB). Allows parents to track reading progress, quiz scores, and library attendance.

---

### E. Subscription & Entitlement Engine

* **Tiers Supported:** `FREEMIUM`, `GOLDIUM`, `PLANTINIUM`.
* **Files:** `services/subscriptionService.js`, `middleware/entitlementMiddleware.js`, `views/plan_upgrade_required.ejs`
* **Status:** **100% verified (6/6 checks passed in `test_subscriptions.js`)**.
  * Core circulation: Freemium.
  * AI Scanner, Acquisitions, Quizzes, Custom Reports: Goldium/Plantinium.
  * Live Classes, Advanced Analytics, White-labeling: Plantinium.
  * Intercepts unentitled requests with HTTP 403 and renders `plan_upgrade_required.ejs` or JSON error code `PLAN_UPGRADE_REQUIRED`.

---

### F. Notifications & Real-Time Engine

* **WebSockets Engine:**
  * **File:** `services/liveSocket.js`
  * **Status:** Socket.IO engine attached to HTTP server in `server_new.js:24`. Handles room-based broadcasts (`school_${schoolCode}`, `user_${userId}`).
* **Web Push Notifications (VAPID):**
  * **Files:** `services/pushNotificationService.js`, `services/deviceNotificationEngine.js`, `static/sw.js`
  * **Status:** VAPID keys loaded from `.env`. Implements background push payloads and subscription storage in `push_subscriptions`.
* **In-App Notification Feed:**
  * **Files:** `routes/notificationRoutes.js`, `library_v3.db` (`notifications` table has 2,460 rows).
  * **Status:** Active and serving real-time alerts.

---

### G. UI/UX & Views Architecture

* **Monolithic Views:**
  * `views/admin.ejs` (648 KB): Over 16,000 lines of mixed HTML, inline CSS, and JavaScript. Bundles 9 sub-dashboards (Catalog, Members, Circulation, Acquisitions, Digital, Analytics, Settings, Barcode Printing, Audits) into a single file.
  * `views/super_admin_dashboard.ejs` (417 KB): Massive single-file dashboard for tenant administration.
  * `views/student.ejs` (303 KB): Monolithic student portal.
  * `views/parent.ejs` (102 KB): Parent portal.
* **Layout Engine Conflict:**
  * **File:** `server_new.js:12-14, 44-48, 104`
  * **Problem:** Both `ejsMate` (`app.engine('ejs', ejsMate)`) and `express-ejs-layouts` (`app.use(expressLayouts)`) are configured simultaneously. In `base.ejs` and `server_new.js`, shim functions (`res.locals.contentFor = () => {}`) are required to prevent runtime crashes.
* **Dead Error Views:**
  * **File:** `server_new.js:600-613`
  * **Problem:** Express 404 and 500 error handlers return bare inline HTML/JSON strings (`res.status(404).send('Page not found')`) instead of rendering the styled templates `views/404.ejs` and `views/500.ejs`.

---

## 3. Test Suite Execution Results

| Test Script | Status | Root Cause of Failure (if applicable) |
|---|:---:|---|
| `test_subscriptions.js` | **PASS (6/6)** | All tier permissions, gating, and plan normalization verified. |
| `test_quiz_system.js` | **PASS (7/7)** | Schema, book sizes, return calculation, grading, and anti-cheat verified. |
| `tests/testUnifiedUserProfile.js` | **FAIL** | `AssertionError: Found 28 plaintext passwords in users table! (28 !== 0)`. |
| `tests/testMemberCsvImportExport.js` | **FAIL** | `SQLITE_ERROR: no such table: student_profiles`. |
| `test_meeting_system.js` | **FAIL** | `AssertionError: Invited student should be allowed (403 !== 200)` caused by silent insert failure on `meeting_participants.id` (missing autoincrement). |
| `test_integration_http.js` | **FAIL** | `ECONNREFUSED ::1:3000` (test script targets hardcoded port 3000 while server runs on 5001 or was offline). |
| `tests/testHttpEndpoints.js` | **FAIL** | `fetch failed: ECONNREFUSED` (requires live server running on test port). |

---

## 4. Prioritized Implementation Roadmap

Based on this comprehensive technical audit, here is the suggested priority order:

1. **Phase 1: Database Schema Hardening (Immediate Priority)**
   * Fix the 13 tables in `library_v3.db` where `"id" INTEGER unsigned NOT NULL` prevents auto-increment.
   * Add `PRAGMA foreign_keys = ON;` in `db.js:136`.
   * Add missing `student_profiles` view or table definition to restore member CSV acceptance tests.
   * Archive or remove dead 0-byte SQLite files (`database.sqlite`, `db.sqlite`, `dev.sqlite`, `demo.db`).

2. **Phase 2: Security & Password Sanitization**
   * Migrate the 28 plaintext user passwords in `library_v3.db` to standard bcrypt hashes (`$2b$10$...`).
   * Remove plaintext password comparison fallback in `controllers/authController.js:83-85`.
   * Restrict master demo login bypass strictly to explicitly flag-controlled staging environments.

3. **Phase 3: Fix Meeting Participant Admission Bug**
   * Ensure `meeting_participants` auto-increments `id` properly so invitations are recorded and invited students join smoothly (resolving `test_meeting_system.js`).

4. **Phase 4: View Modularization & Error Page Hookup**
   * Hook up `views/404.ejs` and `views/500.ejs` in `server_new.js`.
   * Resolve layout engine dual-declaration (`ejsMate` vs `express-ejs-layouts`).
   * Progressively break down monolithic `admin.ejs` (648 KB) and `student.ejs` (303 KB) into reusable partials.
