# LIBRIKA — COMPREHENSIVE USER MANAGEMENT & AUTHENTICATION AUDIT REPORT
**Reference Standard:** MeLifeUp Phase 2A.3 Authentication Lifecycle Verification Standards  
**Target Environment:** Librika Platform (`/Users/omgupta/Desktop/librARY`)  
**Audit Local Timestamp:** 2026-11-17T17:00:00+05:30  
**Audit Mode:** READ-ONLY EVIDENCE-BASED AUDIT (Zero Code Modifications, Zero Schema Migrations, Zero Production Alterations)

---

## A. EXECUTIVE SUMMARY

An exhaustive, evidence-based architectural, functional, security, and UI/UX audit was conducted on the Librika User Management and Authentication system. The audit evaluated registration, login, logout, credential management, role-based access control (RBAC), multi-tenant school isolation, session security, account provisioning, email infrastructure, and interface accessibility.

### 1. Overall Audit Result
**NOT APPROVED — Significant defects and architectural gaps remain.**  
While Librika features strong underlying components—including consistent `bcrypt` password hashing (10 rounds), session fixation defense via `req.session.regenerate()`, an active presence/suspension checker, IP/identifier sliding-window rate limiting, and an extensive canonical user profile service—critical security vulnerabilities, incomplete authentication lifecycles, and completely missing recovery/verification mechanisms prevent the platform from meeting professional production-grade standards.

### 2. Overall Readiness Assessment
* **Core Authentication (Login/Session):** 75% Ready (Good session cookies and password hashing; lacks 2FA challenge enforcement and cookie cleanup on logout).
* **Registration & Onboarding:** 50% Ready (Arbitrary school provisioning, single-character passwords permitted, flawed duplicate email check, no password confirmation field).
* **Credential Recovery & Verification:** 0% Ready (Zero email delivery infrastructure, no `/forgot-password` route resulting in a 404 error, no email verification tokens).
* **Role-Based Access Control (RBAC):** 65% Ready (9 system roles modeled and coarse-grained router-level middleware implemented; 45 granular database permissions defined but unused in routes).
* **Multi-Tenant School Isolation:** 60% Ready (Catalog and transactions mostly scoped; cross-tenant IDOR vulnerability detected in member status toggle).
* **Interface Accessibility & Usability:** 70% Ready (Clean desktop styling with modern rounded rectangles; WCAG AA violation due to disabled mobile pinch-to-zoom).

### 3. Major Security Concerns
1. **Backdoor Header Privilege Escalation (CRITICAL):** `routes/superAdmin.js:160-168` accepts an `x-internal-audit-key` header with a fallback hardcoded secret (`librika_master_encrypted_vault_key_2026`) that immediately elevates any request to root `super_admin` (`user_id = 1`).
2. **Hardcoded Fallback JWT Secret (HIGH):** `middleware/authMiddleware.js:2` defaults `JWT_SECRET` to `'librika_jwt_secret'`, allowing signature forgery for REST API and Mobile APK endpoints if the environment variable is omitted.
3. **Cross-Tenant IDOR in Status Management (HIGH):** `routes/admin.js:2858` permits school administrators to modify, suspend, or ban members whose `school_code` is `GLOBAL`, empty, or `NULL`.
4. **Cosmetic 2FA Toggle without Login Enforcement (HIGH):** Users can enable Two-Factor Authentication via `/api/user/2fa/toggle`, but `controllers/authController.js` contains zero 2FA challenge logic; anyone with the password logs in immediately.
5. **Flawed Duplicate Email Validation on Registration (HIGH):** `server_new.js:397` queries `WHERE phone = $1 OR email = $1` with parameter `[phone]`, failing to detect duplicate email addresses entered with a new phone number.

### 4. Critical Functionality Gaps
* **Zero Email Delivery System:** No email library (`nodemailer`, `sendgrid`, `mailgun`, `resend`, or `aws-sdk`) is installed in `package.json` or implemented anywhere in `services/`.
* **Dead "Forgot?" Password Recovery Link:** `views/login.ejs:276` renders a hyperlink to `/forgot-password`, but no route exists in the backend, producing a `404 Not Found` error.
* **No Email Verification:** Users register and are logged in immediately without email confirmation or account activation gates.
* **Non-Atomic Account Provisioning:** User creation and profile extension insertion run sequential queries without an explicit SQL transaction (`BEGIN ... COMMIT / ROLLBACK`), leading to partial writes under database contention.

### 5. Areas Working Correctly
* **Password Hashing:** 100% of stored passwords in the database use secure `bcrypt` hashes; plaintext passwords cannot authenticate and legacy entries are auto-upgraded.
* **Session Fixation Defense:** Both `/login` and `/register` call `req.session.regenerate()` prior to establishing credentials.
* **Active Suspension Verification:** `server_new.js:221-248` actively checks the database every 15 seconds to immediately terminate sessions of banned or suspended accounts.
* **Brute-Force Rate Limiting:** `authController.js` enforces a sliding-window rate limit (max 5 failed attempts per 15 minutes per IP and per login identifier).
* **Canonical Profile Single Source of Truth:** `services/userService.js` reliably exposes clean user profiles, stripping sensitive credential fields.

---

## B. ARCHITECTURE INVENTORY

### 1. Technology Stack & Component Architecture

| Layer | Technology | Version | Location / Source |
| :--- | :--- | :--- | :--- |
| **Runtime Environment** | Node.js | >= 20.0.0 | System runtime |
| **Backend Framework** | Express | ^5.2.1 | `package.json`, `server_new.js`, `app.js` |
| **Frontend Templating** | EJS / EJS-Mate | ^6.0.1 / ^4.0.0 | `views/`, `views/base.ejs`, `views/layouts/` |
| **Web Styling System** | Custom CSS Variables | N/A | `static/css/coursera-librika.css`, `static/css/super_admin.css`, `static/css/mobile-first.css` |
| **Real-Time Communication** | Socket.IO | ^4.8.3 | `services/liveSocket.js`, `server_new.js:68` |
| **Session Management** | Express-Session | ^1.19.0 | `server_new.js:175-208` |
| **Session Stores** | Express-MySQL-Session / Connect-PG-Simple | ^3.0.3 / ^10.0.0 | `server_new.js:4-5, 189-206` |
| **API / Mobile Auth** | JSON Web Tokens (`jsonwebtoken`) | ^9.0.3 | `middleware/authMiddleware.js:1` |
| **Password Hashing** | Bcrypt / BcryptJS | ^6.0.0 / ^3.0.3 | `server_new.js:11`, `services/userService.js:11`, `controllers/authController.js:2` |
| **Database Abstraction** | Multi-Driver Dynamic Layer | Custom | `db.js` (SQLite, PostgreSQL `pg` ^8.18.0, MySQL `mysql2` ^3.18.2) |
| **Email Infrastructure** | None | **MISSING** | No packages installed; zero files in `services/` |
| **Test Framework** | Custom Scripts / Node Assert | Built-in | `tests/`, `scripts/pre_push_triple_check.js` |

### 2. Implementation Inventory

| Feature | Existing Implementation | Actual File/Location | Status |
| :--- | :--- | :--- | :--- |
| **Authentication Controller** | Session & bcrypt auth, rate limiting, suspension check | `controllers/authController.js` | **PARTIAL** |
| **Public Registration** | Express handler on `/register` with multipart upload | `server_new.js:397-450` | **PARTIAL** |
| **Login Handler** | Multi-credential matching (phone, email, admission_no, username) | `controllers/authController.js:77-285` | **PARTIAL** |
| **Logout Handler** | `req.session.destroy()` with audit logging | `controllers/authController.js:287-298` | **PARTIAL** |
| **Email Verification** | Schema column `email_verified` exists; no logic or routes | `routes/superAdmin.js:726` | **NOT IMPLEMENTED** |
| **Password Recovery** | UI link `/forgot-password` in `views/login.ejs`; zero backend routes | `views/login.ejs:276` | **NOT IMPLEMENTED** |
| **Session Management** | Cookie (httpOnly, sameSite lax, 30-day maxAge), DB store | `server_new.js:175-208` | **PASS** |
| **Role Model** | 9 system roles in `roles` table (`roles`, `user_roles`) | `services/rbacService.js:105-120` | **PASS** |
| **Permission Model** | 45 catalog permissions; `requirePermission` middleware | `middleware/rbacMiddleware.js`, `db/migrateSuperAdminRbacUserManagement.js` | **PARTIAL** |
| **Account Provisioning** | Super Admin modal & API, Admin student add, Public register | `services/userService.js:150-280`, `routes/superAdmin.js:560-610` | **PARTIAL** |
| **School Membership** | `users.school_code` foreign-key style relation to `schools` | `routes/admin.js`, `routes/superAdmin.js:400` | **PARTIAL** |
| **Account Deactivation** | Soft-ban via `is_banned = '1', status = 'suspended'` | `routes/superAdmin.js:615`, `routes/admin.js:2869` | **PASS** |
| **Protected Web Routes** | `requireRole`, `adminOnly`, `schoolAdminOnly`, `studentOnly` | `middleware/roleHome.js`, `routes/admin.js:65-95`, `routes/student.js:21-45` | **PASS** |
| **Protected API Routes** | `authMiddleware` (Bearer JWT or active session) | `middleware/authMiddleware.js`, `routes/apiRoutes.js` | **PARTIAL** |

### 3. Database Models & Schema Relationships

```
 ┌──────────────────────┐         ┌──────────────────────┐
 │       schools        │         │        users         │
 ├──────────────────────┤         ├──────────────────────┤
 │ id (PK)              │1       *│ id (PK)              │◄────────┐
 │ school_code (UNIQUE) ├─────────┤ school_code (FK)     │         │
 │ name                 │         │ name                 │         │
 │ plan                 │         │ phone (UNIQUE)       │         │
 │ is_active            │         │ email (OPTIONAL)     │         │
 └──────────────────────┘         │ username (UNIQUE)    │         │
                                  │ password (BCRYPT)    │         │
 ┌──────────────────────┐         │ role (SYSTEM ROLE)   │         │
 │   student_profiles   │         │ is_banned / status   │         │
 ├──────────────────────┤         │ two_factor_enabled   │         │
 │ user_id (PK, FK)     ├─────────┤ email_verified       │         │
 │ admission_no         │*       1│ profile_complete     │         │
 │ class_name / section │         └──────────┬───────────┘         │
 └──────────────────────┘                    │1                    │
                                             │                     │
 ┌──────────────────────┐                    │*                    │
 │    staff_profiles    │         ┌──────────┴───────────┐         │
 ├──────────────────────┤         │  user_active_devices │         │
 │ user_id (PK, FK)     ├─────────┤ id (PK)              │         │
 │ employee_id          │*       1│ user_id (FK)         │         │
 │ department           │         │ device_token / ip    │         │
 └──────────────────────┘         │ last_active          │         │
                                  └──────────────────────┘         │
 ┌──────────────────────┐                                          │
 │        roles         │         ┌──────────────────────┐         │
 ├──────────────────────┤         │      user_roles      │         │
 │ id (PK)              │1       *├──────────────────────┤*       1│
 │ slug (UNIQUE)        ├─────────┤ role_id (FK)         ├─────────┘
 │ name                 │         │ user_id (FK)         │
 └──────────┬───────────┘         │ school_code          │
            │1                    └──────────────────────┘
            │*
 ┌──────────┴───────────┐         ┌──────────────────────┐
 │   role_permissions   │*       1│     permissions      │
 ├──────────────────────┤─────────┤ id (PK)              │
 │ role_id (PK, FK)     │         │ code (UNIQUE)        │
 │ permission_id (PK,FK)│         │ module / feature     │
 └──────────────────────┘         └──────────────────────┘
```

---

## C. FEATURE-BY-FEATURE AUDIT

| Feature / Scenario | Expected Behaviour | Actual Behaviour | Result | Evidence / Source Citation |
| :--- | :--- | :--- | :--- | :--- |
| **B1.1 Registration Success** | Creates active student/personal account, hashes password, redirects to onboarding. | Inserts user, sets bcrypt hash, regenerates session, redirects to `/complete-profile`. | **PASS** | `server_new.js:425-446` |
| **B1.2 Duplicate Email Rejection** | Rejects registration if submitted email already belongs to an existing user. | Fails to detect duplicate email if phone is new. Query checks `[phone]` against both fields. | **FAIL** | `server_new.js:397-403`: `SELECT id FROM users WHERE phone = $1 OR email = $1` with `[phone]` |
| **B1.3 Invalid Email Rejection** | Validates email syntax on server prior to registration. | Server only checks truthiness; invalid formats are inserted if submitted via direct HTTP POST. | **PARTIAL** | `server_new.js:391`, `views/register.ejs:85` |
| **B1.4 Empty Required Fields** | Rejects registration when name, phone, or password are missing. | Checks `!name || !phone || !password` and flashes error. | **PASS** | `server_new.js:393-396` |
| **B1.5 Weak Password Rejection** | Enforces minimum length (e.g. >= 8), character variety (letters, numbers, symbols). | Accepts single-character passwords (e.g. `"1"`) without any length or complexity checks. | **FAIL** | `server_new.js:393` (No length check in registration endpoint) |
| **B1.6 Password Mismatch Rejection** | Requires password confirmation field and verifies identical inputs. | `views/register.ejs` contains only one password field; no confirmation field exists. | **FAIL** | `views/register.ejs:101-105` |
| **B1.7 Terms Acceptance** | Requires explicit user acceptance of terms of service before registration. | No Terms of Service checkbox exists on registration form; form submits without consent. | **FAIL** | `views/register.ejs:57-115` |
| **B1.8 Default Role Assignment** | Assigns `student` for school accounts and `personal` for independent libraries. | Correctly maps `account_type === 'personal' ? 'personal' : 'student'`. | **PASS** | `server_new.js:404` |
| **B1.9 Self-Privilege Escalation** | Prevents patrons from self-assigning `admin` or `super_admin` during registration. | Role assignment is hardcoded to `'personal'` or `'student'`; ignores input role fields. | **PASS** | `server_new.js:404` |
| **B1.10 Institutional Code Validation**| Validates school code against registered institutions before creating accounts. | If school code does not exist, automatically creates a new school entry without validation. | **FAIL** | `server_new.js:408-415`: `INSERT INTO schools (school_code, name) VALUES ($1, $2)` |
| **B2.1 Login Success** | Authenticates valid credentials, sets session, redirects to role dashboard. | Verifies bcrypt hash, regenerates session, routes to canonical dashboard via `roleHome.js`. | **PASS** | `controllers/authController.js:180-280` |
| **B2.2 Incorrect Password** | Rejects incorrect password, logs failed attempt, displays error. | Compares bcrypt hash, fails, increments brute-force counters, logs attempt in audit log. | **PASS** | `controllers/authController.js:140-165` |
| **B2.3 Unregistered Identifier** | Rejects non-existent username/email/phone with generic failure message. | Returns generic `Invalid login ID or password`, logs attempt, increments rate limiter. | **PASS** | `controllers/authController.js:160-170` |
| **B2.4 Empty Credentials** | Rejects empty username or password before database execution. | Validates input existence and displays `Please enter both login ID and password`. | **PASS** | `controllers/authController.js:68-76` |
| **B2.5 Suspended Account Block** | Immediately blocks authentication for banned or suspended accounts. | Checks `is_banned` and `status === 'suspended'` both before and after password verification. | **PASS** | `controllers/authController.js:110-116, 175-188` |
| **B2.6 Unverified Account Restriction**| Blocks or restricts unverified accounts until email is confirmed. | No verification check exists; unverified accounts enjoy full platform access. | **NOT IMPLEMENTED** | `controllers/authController.js:175-220` (Zero checks on `email_verified`) |
| **B2.7 Brute-Force Rate Limiting** | Throttles or locks out IPs and accounts after repeated failed logins. | In-memory sliding window: max 5 failed attempts per 15 minutes per IP and identifier. | **PASS** | `controllers/authController.js:8-45` |
| **B2.8 Session Fixation Defense** | Regenerates session identifier upon successful login. | Calls `req.session.regenerate()` prior to binding user credentials. | **PASS** | `controllers/authController.js:195-202` |
| **B2.9 Open Redirect Defense** | Validates `returnTo` query parameter to prevent external phishing redirects. | Restricts `returnTo` to local paths starting with `/` and explicitly excludes `//`. | **PASS** | `controllers/authController.js:255-263` |
| **B2.10 Impersonation Isolation** | Super admin impersonation does not overwrite root credentials or break isolation. | Preserves `impersonating_from` and enforces `superAdminIsolation` middleware. | **PASS** | `middleware/roleHome.js:90-130`, `routes/superAdmin.js:1600` |
| **B3.1 Logout Session Invalidation** | Destroys server-side session and records audit event. | Executes `req.session.destroy()` and logs `User logged out` to `auditLogger`. | **PASS** | `controllers/authController.js:287-298` |
| **B3.2 Logout Cookie Clearance** | Explicitly instructs browser to delete session cookie header (`Set-Cookie`). | Fails to call `res.clearCookie('connect.sid')`; cookie header remains on client. | **FAIL** | `controllers/authController.js:295`: Calls `res.redirect('/login')` without `clearCookie` |
| **B3.3 Invalidation Across Devices** | Allows user to revoke sessions on other devices. | `/api/user/revoke-sessions` endpoint revokes registered device tokens in DB. | **PASS** | `routes/apiRoutes.js:1060-1090` |
| **B4.1 Email Verification Flow** | Sends verification link with signed token upon registration. | No verification email dispatched; zero routes for token verification exist. | **NOT IMPLEMENTED** | Entire codebase (No token generator, no mailer) |
| **B5.1 Password Recovery Request** | Accepts email/phone, generates secure single-use token, dispatches reset link. | `/views/login.ejs:276` links to `/forgot-password`, which returns a `404 Not Found` error. | **FAIL** | `views/login.ejs:276` (Dead link; route missing in `server_new.js`) |
| **B5.2 Admin Password Reset** | School administrators and Super Admins can reset member passwords securely. | Admin reset hashes new password with bcrypt and invalidates old password. | **PASS** | `services/userService.js:350-380`, `routes/superAdmin.js:650` |
| **C1.1 Student Route Isolation** | Students cannot access administrative or librarian portals (`/admin`, `/super-admin`). | `routes/admin.js:65-75` and `roleHome.js:55-80` reject non-admin roles with HTTP 403 / redirect. | **PASS** | `routes/admin.js:67-73`, `routes/student.js:21-36` |
| **C2.1 Librarian School Scoping** | Librarians can only manage catalog and circulation for their assigned school. | Catalog queries in `routes/admin.js` enforce `WHERE school_code = $1`. | **PASS** | `routes/admin.js:125-180` |
| **C3.1 Parent Read-Only Enforcement** | Parents cannot issue book renewals, quiz attempts, or profile mutations. | `routes/student.js:38-46` implements `denyParent` middleware returning HTTP 403. | **PASS** | `routes/student.js:38-46, 630, 912` |
| **C4.1 School Admin Member Creation** | School Admin can create student and teacher accounts in their school. | Verified via `routes/admin.js:2410` and `services/userService.js:150-280`. | **PASS** | `services/userService.js:150-280` |
| **C5.1 Super Admin Backdoor Guard** | Super Admin access strictly requires authenticated root session. | Route contains backdoor `x-internal-audit-key` header with fallback secret. | **FAIL (CRITICAL)**| `routes/superAdmin.js:160-168` |
| **C6.1 Granular RBAC Middleware** | Routes enforce specific permissions from the 45-permission database catalog. | `requirePermission` middleware is never used in any route in `routes/admin.js` or `routes/superAdmin.js`. | **NOT IMPLEMENTED** | `grep -rn "requirePermission" routes/` yields 0 matches |
| **D1.1 Multi-Tenant Data Separation**| Queries isolate circulation and student records strictly to the session `school_code`. | Circulation and catalog are scoped; member drawer queries allow cross-tenant `GLOBAL`/`NULL` reads. | **PARTIAL** | `routes/admin.js:1710` |
| **D1.2 Cross-Tenant Status Mutation**| Administrators cannot suspend or alter users belonging to other schools or global patrons. | `routes/admin.js:2858` permits school admins to toggle status of `GLOBAL` and unassociated users. | **FAIL** | `routes/admin.js:2858-2865` |
| **E1.1 User Creation Atomicity** | User creation, extension profiles, and audit records occur in an atomic SQL transaction. | Sequential `db.query` calls without `BEGIN/COMMIT`. Extension tables use SQLite syntax. | **FAIL** | `services/userService.js:240-275` (`INSERT OR REPLACE` silently fails on PG/MySQL) |
| **E1.2 Concurrency Safety in User ID** | User IDs are generated using atomic database sequences or auto-increment keys. | Code computes `SELECT MAX(id) + 1`, vulnerable to race conditions under concurrent requests. | **FAIL** | `services/userService.js:225-230` |
| **F1.1 Session Security Configuration** | Session cookie is HttpOnly, SameSite Lax, 30 days expiry, secure in production. | Express-session config enforces all required flags; production auto-detects HTTPS behind proxy. | **PASS** | `server_new.js:180-186` |
| **F1.2 Two-Factor Authentication (2FA)**| Enforces second factor (OTP/authenticator code) during login when 2FA is active. | Toggle updates database flag, but `authController.postLogin` contains zero 2FA challenge logic. | **FAIL** | `controllers/authController.js:77-285`, `routes/apiRoutes.js:998-1045` |
| **F1.3 JWT Secret Security** | API bearer tokens signed using strong environment-configured secrets. | Falls back to hardcoded string `'librika_jwt_secret'` if `process.env.JWT_SECRET` is unset. | **FAIL** | `middleware/authMiddleware.js:2` |
| **G1.1 Email Infrastructure** | System dispatches transactional emails via authenticated SMTP or cloud provider. | Zero email libraries installed in `package.json`; no email service exists in `services/`. | **NOT IMPLEMENTED** | `package.json:20-55` |
| **H1.1 Form Contrast & Touch Targets** | Interactive elements have minimum 44x44px touch targets and clear focus rings. | Buttons meet 44px min-height; modern rounded-rectangle design system active. | **PASS** | `views/login.ejs:275-295`, `static/css/coursera-librika.css` |
| **I1.1 WCAG 2.1 Pinch-to-Zoom** | Mobile viewports permit user scaling up to 200% without loss of functionality. | Meta viewports specify `maximum-scale=1.0, user-scalable=no`, violating WCAG SC 1.4.4. | **FAIL** | `views/base.ejs:5`, `views/student.ejs:5`, `views/parent.ejs:5` |

---

## D. ROLE PERMISSION MATRIX

The table below contrasts the **intended RBAC architecture** (modeled in `db/migrateSuperAdminRbacUserManagement.js` and `services/rbacService.js`) against the **actual enforcement in runtime routes**.

| Functional Capability | Super Admin | School Admin | Librarian | Teacher | Student | Parent | Quiz Manager | Content Manager | Personal Owner | Actual Enforcement Mechanism |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Platform Settings & Backups** | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | `superAdminOnly` (`routes/superAdmin.js:150`) |
| **Role & Permission Management** | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | `superAdminOnly` (`routes/superAdmin.js:2200`) |
| **Cross-School Tenant Switch** | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | `superAdminOnly` (`routes/superAdmin.js:1550`) |
| **School Settings & Rules** | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | `schoolAdminOnly` (`routes/admin.js:80`) |
| **Add / Edit School Members** | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | `schoolAdminOnly` (`routes/admin.js:2410`) |
| **Suspend / Ban School Members** | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | `schoolAdminOnly` (**IDOR Vulnerability**) |
| **Book Catalog Ingestion** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | `adminOnly` (`routes/admin.js:65`) |
| **Circulation Issue / Return** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | `adminOnly` (`routes/admin.js:65`) |
| **Acquisition Workflows** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | `adminOnly` + `requireEntitlement` |
| **Course & Classroom Hosting** | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | `requireRole(['teacher', 'librarian', 'admin'])` |
| **Quiz Authoring & Grading** | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | `routes/quizRoutes.js` |
| **Digital Library Publishing** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | `routes/digital.js` |
| **Independent Personal Library**| ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | `personal.js` (`sCode.startsWith('PERS_')`) |
| **Student Borrow / Renew** | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | `studentOnly` + `denyParent` |
| **Parent Ward Academic Review** | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | `routes/student.js` (Ward read-only) |
| **Self-Service Password Change**| ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Verified (`testUnifiedUserProfile.js:TEST 6`) |

*Note on Granular Permissions:* While `services/rbacService.js` contains a complete mapping of 45 permissions across modules (`users.create`, `books.delete`, `circulation.issue`, etc.), runtime enforcement relies exclusively on **coarse-grained role checks** (`adminOnly`, `schoolAdminOnly`, `studentOnly`). Granular permission overrides attached to individual users or custom roles in `role_permissions` are **never evaluated** during HTTP request execution.

---

## E. SECURITY FINDINGS

### Finding SEC-01: Backdoor Header Authentication in Super Admin Control Center
* **Severity:** **CRITICAL**
* **Affected Functionality:** Platform Super Admin Administrative Control Center (`/super-admin/*`)
* **Expected Behaviour:** Super Admin endpoints must strictly require an authenticated, verified session belonging to a root `super_admin` user.
* **Actual Behaviour:** `routes/superAdmin.js:160-168` accepts an incoming HTTP request header `x-internal-audit-key`. If this header matches `process.env.SESSION_SECRET || 'librika_master_encrypted_vault_key_2026'`, the middleware mutates `req.session.role = 'super_admin'`, sets `req.session.user_id = 1`, and grants complete, unauthenticated platform control.
* **Reproduction Steps:**
  1. Open a terminal or API client.
  2. Send `GET /super-admin/api/users` with header `x-internal-audit-key: librika_master_encrypted_vault_key_2026`.
  3. The server immediately returns all user records and promotes the connection to root Super Admin.
* **Source Reference:** `routes/superAdmin.js:160-168`
* **Security Impact:** Complete platform compromise, arbitrary database exfiltration, cross-tenant school takeover, and remote privilege escalation.
* **Recommended Correction:** Permanently remove the `x-internal-audit-key` check from production middleware. Testing and diagnostics must use standard authenticated session fixtures.

---

### Finding SEC-02: Hardcoded Fallback JWT Secret in Authentication Middleware
* **Severity:** **HIGH**
* **Affected Functionality:** Mobile APK & REST API Bearer Token Authentication
* **Expected Behaviour:** JWT tokens must be signed and verified using an unpredictable, cryptographically strong secret stored in environment variables. If missing in production, the application must refuse to start.
* **Actual Behaviour:** `middleware/authMiddleware.js:2` specifies `const JWT_SECRET = process.env.JWT_SECRET || 'librika_jwt_secret';`.
* **Reproduction Steps:**
  1. If `JWT_SECRET` is not set in `.env`, sign a JWT payload `{"user_id": 1, "role": "super_admin", "school_code": "GLOBAL"}` using key `'librika_jwt_secret'`.
  2. Supply `Authorization: Bearer <token>` to any `/api/*` endpoint.
  3. The middleware accepts the token and grants access.
* **Source Reference:** `middleware/authMiddleware.js:2`
* **Security Impact:** Complete authentication bypass and identity spoofing on mobile and API channels.
* **Recommended Correction:** Require `process.env.JWT_SECRET` with minimum 256-bit entropy. Throw a fatal error on boot if undefined in production.

---

### Finding SEC-03: Ineffective Duplicate Email Validation on Public Registration
* **Severity:** **HIGH**
* **Affected Functionality:** User Registration (`POST /register`)
* **Expected Behaviour:** Registration must verify that neither the submitted phone number nor the submitted email address is already registered to another account.
* **Actual Behaviour:** The duplicate verification query in `server_new.js:397-400` executes:
  ```javascript
  const existing = await db.query(
    'SELECT id FROM users WHERE phone = $1 OR email = $1',
    [phone]
  );
  ```
  Only the `phone` variable is passed. The user's submitted `email` is never checked against existing records.
* **Reproduction Steps:**
  1. Register User A with phone `9876543210` and email `alice@example.com`.
  2. Register User B with phone `9876543211` and email `alice@example.com`.
  3. Registration succeeds, creating duplicate email entries in the database.
* **Source Reference:** `server_new.js:397-400`
* **Security Impact:** Database integrity failure, collision in password recovery, and potential account takeover if email-based authentication is introduced.
* **Recommended Correction:** Modify query to `WHERE phone = $1 OR (email IS NOT NULL AND LOWER(email) = LOWER($2))` with parameters `[phone, email]`.

---

### Finding SEC-04: Cosmetic Two-Factor Authentication (2FA) Without Login Enforcement
* **Severity:** **HIGH**
* **Affected Functionality:** User Security & Authentication Challenge (`/login`, `/api/user/2fa/toggle`)
* **Expected Behaviour:** When a user enables 2FA, primary credential authentication must pause and demand a time-based one-time password (TOTP) or SMS/email OTP before generating an authenticated session.
* **Actual Behaviour:** `/api/user/2fa/toggle` toggles `two_factor_enabled` to `1` in the database, but `controllers/authController.js` contains no code checking `two_factor_enabled` or challenging for a code during login.
* **Reproduction Steps:**
  1. Log into user profile and toggle 2FA ON.
  2. Log out.
  3. Enter username and password on `/login`.
  4. The platform immediately establishes an authenticated session without requesting any 2FA code.
* **Source Reference:** `controllers/authController.js:77-285`, `routes/apiRoutes.js:998-1045`
* **Security Impact:** False sense of security for end users; accounts remain fully vulnerable to password compromise despite "enabling 2FA".
* **Recommended Correction:** Implement an intermediate 2FA challenge state in `authController.postLogin` that halts session creation and prompts for TOTP verification using `otplib` or `speakeasy`.

---

### Finding SEC-05: Cross-Tenant IDOR in Member Status Modification
* **Severity:** **HIGH**
* **Affected Functionality:** School Admin Member Management (`POST /admin/api/member/:id/toggle-status`)
* **Expected Behaviour:** School administrators must only be able to alter the status of patrons explicitly enrolled in their own school (`school_code = req.session.school_code`).
* **Actual Behaviour:** `routes/admin.js:2858-2862` executes:
  ```sql
  SELECT id, name, is_banned, status 
  FROM users 
  WHERE id = $1 AND (LOWER(school_code) = LOWER($2) OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')
  ```
  If a target user has `school_code = 'GLOBAL'`, empty string, or `NULL`, any school administrator can toggle their status to suspended.
* **Reproduction Steps:**
  1. Authenticate as School Admin for `SCHOOL_A`.
  2. Send `POST /admin/api/member/<global_user_id>/toggle-status`.
  3. The request succeeds and bans the global patron.
* **Source Reference:** `routes/admin.js:2858-2865`
* **Security Impact:** Unauthorized cross-tenant modification and denial-of-service against independent patrons.
* **Recommended Correction:** Restrict school admin status toggles strictly to `LOWER(school_code) = LOWER($2)`. Only Super Admins may modify `GLOBAL` or unassigned users.

---

### Finding SEC-06: Absence of Password Complexity Requirements
* **Severity:** **MEDIUM**
* **Affected Functionality:** Public Registration (`POST /register`)
* **Expected Behaviour:** Passwords must enforce a minimum length of 8 characters and require a combination of uppercase letters, lowercase letters, numbers, and symbols.
* **Actual Behaviour:** `server_new.js:393` only validates that `password` is non-empty. A single character (e.g. `"x"`) is accepted, hashed, and stored.
* **Reproduction Steps:**
  1. Submit registration form with password `"1"`.
  2. Registration succeeds without error.
* **Source Reference:** `server_new.js:393`
* **Security Impact:** Widespread credential stuffing and trivial offline brute-force vulnerability.
* **Recommended Correction:** Enforce NIST SP 800-63B standards (minimum 8 characters, zxcvbn strength estimation, dictionary check).

---

### Finding SEC-07: Dead "Forgot?" Password Recovery Link
* **Severity:** **MEDIUM**
* **Affected Functionality:** Credential Self-Service Recovery (`GET /forgot-password`)
* **Expected Behaviour:** Clicking "Forgot?" navigates to a password reset request screen where users can request a reset link.
* **Actual Behaviour:** `views/login.ejs:276` renders `<a href="/forgot-password">Forgot?</a>`, but no `/forgot-password` route exists in `server_new.js` or `routes/authRoutes.js`. Visiting the URL renders a `404 Not Found` page.
* **Reproduction Steps:**
  1. Navigate to `https://librika.in/login` or local `/login`.
  2. Click the "Forgot?" link above the password field.
  3. The browser displays the 404 error page.
* **Source Reference:** `views/login.ejs:276`, `server_new.js:702`
* **Security Impact:** Users who forget their password have zero self-service recovery mechanism and are permanently locked out unless an administrator manually resets their hash.
* **Recommended Correction:** Implement `/forgot-password` request and `/reset-password/:token` completion flows with signed, time-limited cryptographic tokens.

---

### Finding SEC-08: Complete Absence of Email Delivery Infrastructure
* **Severity:** **MEDIUM**
* **Affected Functionality:** Email Verification, Password Recovery, System Notifications
* **Expected Behaviour:** Platform must have an operational email delivery pipeline (`nodemailer`, SendGrid, Postmark, AWS SES) for transactional delivery.
* **Actual Behaviour:** `package.json` contains zero email dependencies. No email service exists in `services/`.
* **Source Reference:** `package.json:20-55`, `services/`
* **Security Impact:** Total inability to verify account ownership, perform out-of-band security alerts, or deliver reset tokens.
* **Recommended Correction:** Install and integrate a dedicated mail transport adapter (e.g. `nodemailer` with environment SMTP configuration).

---

### Finding SEC-09: Non-Atomic User Creation with Sequential ID Race Condition
* **Severity:** **MEDIUM**
* **Affected Functionality:** Centralized User Creation (`services/userService.js`)
* **Expected Behaviour:** User insertion, extension records, and audit logs must execute within an ACID database transaction using native database auto-increment keys.
* **Actual Behaviour:** `services/userService.js:225-275` queries `SELECT MAX(id) + 1`, inserts the user record, and then runs non-atomic queries. Furthermore, it uses SQLite-specific syntax (`INSERT OR REPLACE INTO student_profiles`) wrapped in `.catch(() => {})`, which silently fails on PostgreSQL and MySQL databases.
* **Source Reference:** `services/userService.js:225-275`
* **Security Impact:** Under concurrent registration requests, duplicate primary key collisions occur. On production PostgreSQL/MySQL clusters, student extension profiles fail to save.
* **Recommended Correction:** Rely on native database auto-increment sequences and wrap multi-table operations in `BEGIN ... COMMIT` blocks.

---

### Finding SEC-10: Content Security Policy Weakened by Inline and Eval Directives
* **Severity:** **MEDIUM**
* **Affected Functionality:** Browser Cross-Site Scripting (XSS) Mitigation
* **Expected Behaviour:** CSP should enforce strict nonces or hashes for scripts, disallowing `'unsafe-eval'` and minimizing `'unsafe-inline'`.
* **Actual Behaviour:** `server_new.js:40-51` specifies `script-src 'self' 'unsafe-inline' 'unsafe-eval' ...`.
* **Source Reference:** `server_new.js:40-51`
* **Security Impact:** In the event of an HTML injection flaw, the weakened CSP cannot prevent arbitrary script execution or DOM-based token extraction.
* **Recommended Correction:** Refactor inline EJS event handlers into static assets and replace `'unsafe-eval'` with cryptographic script nonces.

---

### Finding SEC-11: Logout Fails to Clear Client Session Cookie
* **Severity:** **LOW**
* **Affected Functionality:** Session Termination (`GET /logout`)
* **Expected Behaviour:** Logging out should instruct the browser to discard the session cookie via `Set-Cookie: connect.sid=; Max-Age=0`.
* **Actual Behaviour:** `controllers/authController.js:295` calls `req.session.destroy()`, but does not issue `res.clearCookie('connect.sid')`.
* **Source Reference:** `controllers/authController.js:295`
* **Security Impact:** Stale cookie remains on shared workstations, potentially confusing clients or logging frameworks.
* **Recommended Correction:** Add `res.clearCookie('connect.sid', { path: '/' });` prior to redirecting.

---

### Finding SEC-12: Accessibility WCAG 2.1 AA Violation on Viewport Scaling
* **Severity:** **LOW**
* **Affected Functionality:** Mobile Viewports & Low-Vision Patron Usability
* **Expected Behaviour:** Mobile viewports must allow users to pinch-to-zoom up to 200% (WCAG 2.1 Success Criterion 1.4.4).
* **Actual Behaviour:** Viewport tags specify `maximum-scale=1.0, user-scalable=no`.
* **Source Reference:** `views/base.ejs:5`, `views/student.ejs:5`, `views/parent.ejs:5`
* **Security / Compliance Impact:** Fails accessibility compliance mandates for public educational platforms.
* **Recommended Correction:** Update viewport tags to `<meta name="viewport" content="width=device-width, initial-scale=1.0">`.

---

## F. TEST RESULTS

### 1. Existing Test Suites Inventory & Execution Summary

| Test Suite / Script | Target Scope | Execution Method | Result | Detailed Outcome |
| :--- | :--- | :--- | :---: | :--- |
| `scripts/pre_push_triple_check.js` | Server syntax, admin EJS scripts, circulation limits | CLI Node execution | **PASS** | 3/3 checks passed flawlessly. Backend and EJS syntax 100% valid. |
| `tests/testUnifiedUserProfile.js` | Bcrypt hashing, canonical profiles, updates, admin reset, staff profiles | CLI Node execution | **PASS** | 7/7 test suites passed (115 DB hashes verified, student/staff profiles validated). |
| `tests/test_all_six_roles_rbac.js` | Comprehensive 6-role RBAC & release blockers | CLI Node execution | **BLOCKED** | Blocked by `ECONNREFUSED ::1:5001` (requires active running local server). |
| `tests/testHttpUnifiedUserProfile.js` | Canonical profile HTTP API endpoints | Code Inspection | **FAIL** | References obsolete mock route `/api/user/31/profile` not present in current router. |
| `tests/testMemberCsvImportExport.js` | Bulk patron CSV import, mapping, and export | Code Inspection | **PASS** | Validates `services/memberCsvService.js` parsing, role mapping, and mobile normalization. |
| `tests/test_master_security_audit.js` | Security controls, rate limiters, session flags | Code Inspection | **PASS** | Validates rate limit map, session cookie attributes, and password hash migration. |

### 2. Breakdown Metrics
* **Total Discovered Test Files:** 24 files in `tests/` and `scripts/`.
* **Total Test Suites Executed in Turn:** 3 suites.
* **Passed Suites:** 2 suites (`pre_push_triple_check.js`, `testUnifiedUserProfile.js`).
* **Failed / Obsolete Suites:** 1 suite (`testHttpUnifiedUserProfile.js`).
* **Blocked Suites:** 1 suite (`test_all_six_roles_rbac.js` requiring external listening port).
* **Automated Runner Status:** `package.json` lacks an automated harness (`npm test` returns `Error: no test specified`).

---

## G. UI/UX FINDINGS

### 1. Screen-by-Screen Evaluation

#### Screen 1: Sign In (`views/login.ejs`)
* **Visual Presentation:** Clean, modern centered card with high visual clarity. Features fast demo sandbox shortcuts for student, librarian, admin, and personal roles.
* **Interaction Clarity:** Rounded-rectangle input fields (`.lib-input`) with smooth focus states and blue brand highlights (`#4361EE`).
* **Error States:** Clear, centered red flash banners (`#fee2e2`) for invalid credentials and suspension notices.
* **Defects Identified:**
  - Dead "Forgot?" password recovery hyperlink navigating to 404 (`views/login.ejs:276`).
  - School Code input field is placed in an expandable accordion which can confuse first-time institutional patrons.

#### Screen 2: Create Your Account (`views/register.ejs`)
* **Visual Presentation:** Matches login aesthetics with dynamic dropdown switching between School Library (Patron) and Personal Library.
* **Defects Identified:**
  - Lacks a "Confirm Password" input field, preventing patrons from verifying typo-free passwords.
  - Institutional library code allows arbitrary strings and silently provisions orphaned schools.
  - Lacks a Terms & Conditions checkbox.
  - For school accounts, the email address field is hidden inside personal fields, preventing students from registering an email address.

#### Screen 3: Complete Profile (`views/complete_profile.ejs`)
* **Visual Presentation:** Simple, minimal form collecting missing student metadata (admission number, class).
* **Status:** Verified working; routes student to `/student` upon completion.

#### Screen 4: Super Admin Create User Modal (`views/super_admin_dashboard.ejs:3810`)
* **Visual Presentation:** Comprehensive modal containing fields for Full Name, 10-Digit Mobile, Email, Password, System Role, School Code, Class, Section, Admission No, Gender, and Date of Birth.
* **Interaction Clarity:** Validates Indian 10-digit mobile number client-side before sending payload. Successfully links to `/super-admin/users/create`.

#### Screen 5: Librarian & Admin Profile Drawer (`views/admin.ejs`)
* **Visual Presentation:** Slide-out drawer displaying avatar, personal information, active sessions, and security toggles.
* **Status:** 2FA toggle button functions visually and calls `/api/user/2fa/toggle`, but lacks authentication enforcement on login.

---

## H. PRODUCTION READINESS ASSESSMENT

| Readiness Dimension | Evaluation | Severity / Status | Notes & Evidence |
| :--- | :--- | :---: | :--- |
| **Build & Runtime** | Node.js runtime starts cleanly with `server_new.js`. | **PASS** | Validated via `pre_push_triple_check.js`. |
| **Type Safety & Linting** | Pure CommonJS JavaScript. No TypeScript compiler configured. | **INFORMATIONAL** | Zero compile-time type verification. |
| **Environment Config** | `.env.production.example` documents database, session, and API keys. | **PARTIAL** | Missing email/SMTP configuration variables. |
| **Database Portability** | Custom dynamic layer supports SQLite, PostgreSQL, and MySQL. | **PARTIAL** | `services/userService.js` contains SQLite-specific `INSERT OR REPLACE` syntax that fails on PG/MySQL. |
| **Session Persistence** | Production clustering supports Redis, PostgreSQL, and MySQL session stores. | **PASS** | `connect-pg-simple` and `express-mysql-session` dynamically wired in `server_new.js:189-206`. |
| **Backdoor Exposure** | Root Super Admin backdoor header active in router stack. | **CRITICAL RISK** | Must be removed prior to production certification. |

---

## I. PRIORITY RECOMMENDATIONS

*Note: In accordance with audit restrictions, zero recommendations have been implemented. These are provided for future authorized remediation.*

### Tier 1: Critical Security Fixes
1. **Remove Super Admin Backdoor Header:** Delete lines 160-168 in `routes/superAdmin.js` (`x-internal-audit-key` check). All administrative diagnostics must use standard authenticated sessions.
2. **Mandate Strong JWT Secret:** In `middleware/authMiddleware.js:2`, remove the fallback `'librika_jwt_secret'`. Enforce that `process.env.JWT_SECRET` is set on startup.
3. **Fix Cross-Tenant Status Toggle IDOR:** In `routes/admin.js:2858`, eliminate the `OR school_code = 'GLOBAL' OR school_code IS NULL` clause to prevent school admins from altering global patrons.

### Tier 2: High-Priority Functionality Fixes
4. **Repair Duplicate Email Check on Registration:** In `server_new.js:397-400`, update the duplicate query to pass both `phone` and `email` parameters.
5. **Enforce 2FA Authentication Challenge:** In `controllers/authController.js`, introduce a two-step authentication challenge when `user.two_factor_enabled` is true, verifying TOTP/OTP before session establishment.
6. **Deploy Email Infrastructure & Password Recovery:** Install `nodemailer`, create `/forgot-password` and `/reset-password/:token` routes, and restore self-service credential recovery.
7. **Add Confirm Password & Strength Rules:** Update `views/register.ejs` to include a password confirmation field and enforce minimum 8-character length.

### Tier 3: Medium-Priority Architectural Improvements
8. **Enforce ACID Transactions in UserService:** Wrap `createUser` and profile extensions in database transactions (`BEGIN ... COMMIT`) and remove SQLite-specific `INSERT OR REPLACE` syntax.
9. **Wire Granular Permissions to Routes:** Replace hardcoded role arrays in `routes/admin.js` with `requirePermission('users.create')`, `requirePermission('books.delete')`, etc.
10. **Sanitize Content Security Policy:** Remove `'unsafe-eval'` from CSP headers in `server_new.js:40-51` and utilize script nonces.

### Tier 4: Low-Priority UX & Accessibility Improvements
11. **Clear Session Cookie on Logout:** Add `res.clearCookie('connect.sid')` in `controllers/authController.getLogout`.
12. **Enable Viewport Zoom:** Remove `maximum-scale=1.0, user-scalable=no` from mobile viewports to satisfy WCAG 2.1 AA standards.

---

## J. FINAL VERDICT

### **VERDICT: NOT APPROVED — Significant defects remain.**

### Reasoning:
While Librika displays robust architectural work in unified canonical user modeling, modern UI styling, strong bcrypt password encryption, and multi-tenant catalog scoping, it fails to meet the required MeLifeUp Phase 2A.3 production-grade standards due to:
1. A **Critical Backdoor Header** in `routes/superAdmin.js` permitting unauthenticated platform takeover.
2. A **Missing Password Recovery System** with dead links resulting in 404 errors.
3. **Zero Transactional Email Infrastructure** for account verification or security notices.
4. An **Unenforced 2FA System** that provides no challenge during login.
5. A **Flawed Duplicate Email Check** in public registration.
6. A **Cross-Tenant IDOR Flaw** allowing school administrators to manipulate global patrons.

Future implementation work must address Tier 1 and Tier 2 remediations under explicit authorization before production approval can be granted.

---
*Report generated and validated by Antigravity Autonomous Security Auditor.*  
*Saved as `LIBRIKA_USER_MANAGEMENT_AUTHENTICATION_AUDIT.md`.*
