# LIBRIKA — COMPLETE UI/UX DISCOVERY & SCREEN INVENTORY
**Comprehensive Technical Inventory of All Roles, Pages, Tabs, Modals, Forms & Interaction States**

*Document ID: LIBRIKA_COMPLETE_UI_INVENTORY.md*  
*Date: November 14, 2026*  
*Total Discovered UI Screens: 92 Dedicated Interface Scopes*  
*Design System Target: Linear / Notion / Stripe minimal SaaS (Palette: Primary #4361EE, Surface #FFFFFF, Text #0F172A, Background #F8FAFC, Typography: Inter)*

---

## Executive Summary of Discovered UI Scopes

| Role / Domain | Screen ID Prefix | Total Interface Scopes Discovered | Core Modules & Interactions |
| :--- | :--- | :--- | :--- |
| **1. Super Administrator** | `SA-01` – `SA-18` | **18 Screens** | Platform Overview, User Directory, RBAC Matrix, Tenant Schools, Catalog Oversight, Digital Vault, Transactions, RFID Records, Categories, Book Requests, Reading Goals, Advertisements, Broadcast Messaging, Scheduled Alerts, Platform Analytics, System Config, Security Audit Logs, Database Backups |
| **2. School Administrator** | `ADM-01` – `ADM-12`| **12 Screens** | Institutional Hub, Staff Directory, Student Directory, Parent Linking, Subscription & Quota Management, Institutional Settings, Lending Policy Customization, RFID Gateway, CSV Import/Export, Plan Upgrades |
| **3. Librarian Operations** | `LIB-01` – `LIB-18` | **18 Screens** | Circulation Operations Center, Rapid Book Issue Desk, Book Check-in & Return Station, Master Catalog Management, Add/Edit Bibliographic Record, Smart OCR Scanner, Physical Copy & Inventory Tracking, Barcode Generation & Avery Printing, Acquisitions & Purchase Orders, Vendor Registry, Holds & Reservations Queue, Book Purchase Suggestions, Student Reading Progress Tracker, Digital Library Moderation, Live Studio Classroom Management, Circulation Audit Trail, Relational Statistics |
| **4. Student Learning Hub** | `STU-01` – `STU-20` | **20 Screens** | Student Home & Streak Telemetry, Book Discovery & Search, Active Borrowings & Fines, Digital Pass (Barcode / ID Card), My Library Bookshelf, E-Library Reader, Chapter E-Reader, Book Comprehension Quizzes, Quiz Results & Explanation, Live Classrooms & Video Meetings, Bookmarks & Saved Docs, Reading History & Logs, My Publications, Reading Goals & Streak Milestones, Badges & Achievements, Academic AI Study Copilot, Course Player, Student Support Tickets, Notification Center, Account & Security Settings |
| **5. Parent Oversight Portal** | `PAR-01` – `PAR-11` | **11 Screens** | Parent Home & Ward Overview, Linked Child Switcher, Academic & Reading Progress Pulse, Active Ward Loans & Due Dates, Overdue Fine Payment Gateway, Book Holds & Requests Queue, Quiz & Assessment Results, Live Class Attendance & Schedule, Learning Resources Vault, School Announcements & Circulars, Parent Profile & Notifications |
| **6. Personal User Workspace**| `PER-01` – `PER-10` | **10 Screens** | Personal Library Dashboard, My Books Shelf, Add / Edit Book Form, Reading Session Tracker & Timers, Peer Lending & Borrowing System, Personal Wishlist, Favorite Books & Authors, Multi-Library Collections & Sharing, AI Book Cover Scanner, Personal Subscription & Settings |
| **7. Digital, Live & Shared** | `COM-01` – `COM-11` | **11 Screens** | Public Landing & Directory, Unified Login & Multi-Tenant Gateway, Registration & Account Type Selection, Multi-Step Profile Completion & Onboarding, Digital Library Repository, Public Author Profile, Global Reading Leaderboard, Live Video Classroom Lobby, WebRTC Live Classroom Session, Custom 404 Error View, Custom 500 Error View |
| **TOTAL INVENTORIED SCREENS**| — | **92 Interface Scopes** | **100% Application Surface Covered** |

---

## SECTION 1: SUPER ADMINISTRATOR INTERFACES (`SA-01` to `SA-18`)

### `SA-01`: Super Admin Overview Dashboard
- **Role:** Super Admin (`role: 'superadmin'`)
- **Navigation Category:** Overview
- **Sidebar Item:** Overview (`#nav-dashboard`)
- **Page Name:** Super Admin Control Center (`/super-admin`)
- **Tabs / Subtabs:** Single unified dashboard view with real-time KPI tiles.
- **Available Actions:** Filter metrics by time range (7d, 30d, all-time), view server telemetry, trigger quick actions (Add School, Export System Audit).
- **Modals & Drawers:** Server resource modal, quick tenant onboarding modal.
- **Forms & Fields:** Time-range selector dropdown, metric refresh trigger.
- **Data Displayed:** Total registered schools, active student accounts, total books catalogued, storage consumed (MB), active Socket.IO connections, monthly subscription revenue, recent system alerts.
- **API / Backend Dependencies:** `GET /super-admin`, `GET /super-admin/api/stats`, `db.query('SELECT COUNT(*) FROM schools')`.
- **Permission Requirements:** Server-side `superAdminOnly` middleware.
- **Responsive Behaviour:** Reflows from 4-column KPI grid on desktop to 2-column on tablet and 1-column stack on mobile.
- **Current UI Problems:** Cluttered metric cards, heavy text shadow, saturated gradients conflicting with minimal aesthetic.

### `SA-02`: Global User Directory
- **Role:** Super Admin
- **Navigation Category:** User Management
- **Sidebar Item:** Directory (`#nav-users`)
- **Page Name:** Platform User Management (`/super-admin?tab=users`)
- **Tabs / Subtabs:** All Users, Super Admins, School Admins, Librarians, Teachers, Students, Parents, Personal Users.
- **Available Actions:** Search users, filter by school code/role, sort by joined date, view user detail, toggle active/suspended status, trigger password reset link, delete user.
- **Modals & Drawers:** User Edit Modal, User Detail Drawer, Password Reset Dialog.
- **Forms & Fields:** Search input, role filter, school filter, user edit form (Name, Email, Phone, Role, School Code, Suspension status).
- **Data Displayed:** User avatar, Name, UID, Email, Phone, Role badge, School Name, Created At, Last Active, Status (Active/Suspended).
- **API / Backend Dependencies:** `GET /super-admin/users`, `POST /super-admin/users/update`, `POST /super-admin/users/toggle-status`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Table horizontal scroll with sticky primary user column on mobile.
- **Current UI Problems:** Table padding is too tight, status toggle buttons have inconsistent colors, pagination controls wrap awkwardly on mobile.

### `SA-03`: RBAC Roles & Permissions Matrix
- **Role:** Super Admin
- **Navigation Category:** User Management
- **Sidebar Item:** Roles & Permissions (`#nav-roles`)
- **Page Name:** System Roles & Permissions Matrix (`/super-admin?tab=roles`)
- **Tabs / Subtabs:** Role Definitions, Module Permissions Grid, Custom Role Builder.
- **Available Actions:** Create custom role, edit permission flags per module (Read, Write, Delete, Export, Admin), save role matrix.
- **Modals & Drawers:** Create Custom Role Modal, Clone Role Dialog.
- **Forms & Fields:** Permission checkboxes grouped by module (Catalog, Circulation, Users, Reports, Settings, Live Classroom).
- **Data Displayed:** Role hierarchy (Super Admin > School Admin > Librarian > Faculty > Student > Parent > Personal), permission count summary, assigned user counts.
- **API / Backend Dependencies:** `GET /super-admin/roles`, `POST /super-admin/roles/permissions`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** 2D matrix overflows on mobile; requires tabbed role selector on small screens.
- **Current UI Problems:** Overwhelming checkbox grid without visual group separation, lacks search/filter for permissions.

### `SA-04`: Tenant School Management
- **Role:** Super Admin
- **Navigation Category:** Schools
- **Sidebar Item:** Schools (`#nav-schools`)
- **Page Name:** Tenant School Management Desk (`/super-admin?tab=schools`)
- **Tabs / Subtabs:** Active Schools, Trial Schools, Expired / Suspended Schools, Add School.
- **Available Actions:** Add new institutional tenant, edit school profile, change subscription plan, assign custom domain, deactivate school, export tenant data.
- **Modals & Drawers:** Add School Modal (`saAddSchoolModal`), Edit School Drawer, Quota Override Dialog.
- **Forms & Fields:** School Name, School Code (unique uppercase alphanumeric), Domain, Contact Email, Phone, Address, Active Plan (`FREE`, `STANDARD`, `PREMIUM`), Max Students Quota, Max Books Quota.
- **Data Displayed:** School Code badge, School Name, Admin Name, Active Plan tag, Student Count vs Quota, Book Count vs Quota, Subscription Expiry Date, Status pill.
- **API / Backend Dependencies:** `GET /super-admin/schools`, `POST /super-admin/schools/create`, `POST /super-admin/schools/update`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Mobile cards stack vertically; desktop displays high-density table.
- **Current UI Problems:** Add School form modal lacks client-side code format validation, plan badges use loud gradients.

### `SA-05`: Global Books Catalog Oversight
- **Role:** Super Admin
- **Navigation Category:** Library & Content
- **Sidebar Item:** Books Catalog (`#nav-books`)
- **Page Name:** Platform Global Catalog Oversight (`/super-admin?tab=books`)
- **Tabs / Subtabs:** All Catalog Titles, Flagged Content, Duplicate Clean-up, Global ISBN Database.
- **Available Actions:** Search by title/ISBN/barcode/school, view book details, remove prohibited records, merge duplicates.
- **Modals & Drawers:** Book Inspector Modal, Global Metadata Editor.
- **Forms & Fields:** Search input, school filter dropdown, genre filter, status filter.
- **Data Displayed:** Cover thumbnail, Title, Author, ISBN, Barcode, School Code, Total Copies across platform, Availability, Created At.
- **API / Backend Dependencies:** `GET /super-admin/books`, `POST /super-admin/books/moderate`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Grid card view on mobile; table on desktop.
- **Current UI Problems:** Missing cover placeholders look broken, text overflows long titles.

### `SA-06`: Digital Content Vault
- **Role:** Super Admin
- **Navigation Category:** Library & Content
- **Sidebar Item:** Digital Vault (`#nav-digital`)
- **Page Name:** Digital Assets & E-Books Repository (`/super-admin?tab=digital`)
- **Tabs / Subtabs:** E-Books, Curricular PDFs, Video Courses, User Submissions.
- **Available Actions:** Preview e-book in reader, approve student/teacher publication, review copyright compliance, delete asset.
- **Modals & Drawers:** Digital Content Viewer Modal, Content Moderation Dialog.
- **Forms & Fields:** Search bar, file type filter, school code filter, approval decision notes.
- **Data Displayed:** File type icon, Title, Uploader Name, School, File Size (MB), Downloads/Views count, Moderation Status (Approved/Pending/Rejected).
- **API / Backend Dependencies:** `GET /super-admin/digital`, `POST /super-admin/digital/approve`, `POST /super-admin/digital/reject`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Cards stack vertically with full-width preview action buttons.
- **Current UI Problems:** No progress indicator during large document rendering, clumsy preview drawer.

### `SA-07`: Platform Circulation Transactions
- **Role:** Super Admin
- **Navigation Category:** Library & Content
- **Sidebar Item:** Transactions (`#nav-transactions`)
- **Page Name:** Global Circulation Log & Audit Stream (`/super-admin?tab=transactions`)
- **Tabs / Subtabs:** All Transactions, Active Loans, Overdue Items, Returned Records.
- **Available Actions:** Search transactions, filter by date range, export transaction logs as CSV/Excel.
- **Modals & Drawers:** Transaction Receipt Inspector Modal.
- **Forms & Fields:** Search input, date-range picker, transaction type filter.
- **Data Displayed:** Transaction ID, Book Title, Borrower Name, Borrower Role, School Code, Issued At, Due Date, Returned At, Fine Incurred (₹), Fine Paid.
- **API / Backend Dependencies:** `GET /super-admin/transactions`, `GET /super-admin/transactions/export`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Table with horizontal swipe on mobile; columns collapse gracefully.
- **Current UI Problems:** Overdue items look identical to active loans without high-contrast indicators.

### `SA-08`: RFID & Barcode Registry
- **Role:** Super Admin
- **Navigation Category:** Library & Content
- **Sidebar Item:** RFID Records (`#nav-rfid`)
- **Page Name:** RFID Tag & Hardware Device Registry (`/super-admin?tab=rfid`)
- **Tabs / Subtabs:** Registered Tags, Gate Antennas, Unassigned Tags.
- **Available Actions:** Register batch RFID tags, inspect antenna heartbeat, unbind lost tag.
- **Modals & Drawers:** Add RFID Batch Modal, Antenna Configuration Drawer.
- **Forms & Fields:** Tag EPC hex, Barcode binding, School code, Reader ID.
- **Data Displayed:** EPC Code, Associated Book Title, School, Antenna Gate, Last Scanned Timestamp, Status (Bound/Available/Lost).
- **API / Backend Dependencies:** `GET /super-admin/rfid`, `POST /super-admin/rfid/register`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Responsive data list with copy-to-clipboard buttons.
- **Current UI Problems:** Monospace hex strings overflow narrow screens without wrapping.

### `SA-09`: Global Taxonomies & Categories
- **Role:** Super Admin
- **Navigation Category:** Library & Content
- **Sidebar Item:** Categories (`#nav-categories`)
- **Page Name:** Bibliographic Category & Genre Hierarchy (`/super-admin?tab=categories`)
- **Tabs / Subtabs:** Primary Genres, Academic Subjects, Dewey Decimal Mappings.
- **Available Actions:** Add genre, edit category icon/color, merge genres, delete unused category.
- **Modals & Drawers:** Add/Edit Category Modal.
- **Forms & Fields:** Category Name, Slug, Icon, Accent Color, Description, Parent Category.
- **Data Displayed:** Category Name, Associated Titles count, Active Borrowers count, Display Order.
- **API / Backend Dependencies:** `GET /super-admin/categories`, `POST /super-admin/categories/save`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Tree-view collapses to flat selectable list on mobile.
- **Current UI Problems:** Drag-and-drop ordering is buggy on touch screens.

### `SA-10`: System-Wide Book Requests Queue
- **Role:** Super Admin
- **Navigation Category:** Library & Content
- **Sidebar Item:** Book Requests (`#nav-requests`)
- **Page Name:** Global Purchase Suggestions & Patron Demands (`/super-admin?tab=requests`)
- **Tabs / Subtabs:** Pending Suggestions, Approved by Schools, Catalogued.
- **Available Actions:** Review demand patterns, aggregate popular books across schools, export requisition list.
- **Modals & Drawers:** Request Detail Modal.
- **Forms & Fields:** Search input, status filter.
- **Data Displayed:** Book Title, Author, Request Count across all schools, Requesting Schools list, Status.
- **API / Backend Dependencies:** `GET /super-admin/requests`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Standard card stack on mobile.
- **Current UI Problems:** Lack of bulk aggregation view for multi-school demand.

### `SA-11`: Gamification & Reading Goals Management
- **Role:** Super Admin
- **Navigation Category:** Library & Content
- **Sidebar Item:** Reading Goals (`#nav-goals`)
- **Page Name:** Reading Milestone & Achievement Configuration (`/super-admin?tab=goals`)
- **Tabs / Subtabs:** Active Badges, Challenge Templates, Streak Rules.
- **Available Actions:** Create new badge, set reading streak thresholds (e.g., 7-day, 30-day, 100-page), upload badge vector icon.
- **Modals & Drawers:** Badge Designer Modal (`saCreateBadgeModal`).
- **Forms & Fields:** Badge Title, Description, Icon upload, Requirement Type (Books Read, Pages Read, Quizzes Passed, Streak Days), Target Value.
- **Data Displayed:** Badge Icon, Title, Criteria description, Awarded Students count across platform.
- **API / Backend Dependencies:** `GET /super-admin/goals`, `POST /super-admin/goals/badge/create`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Visual badge grid (4 columns desktop, 2 columns mobile).
- **Current UI Problems:** SVG badge preview fails on some upload formats, forms lack inline validation.

### `SA-12`: Public Advertisements & Campus Banners
- **Role:** Super Admin
- **Navigation Category:** Library & Content
- **Sidebar Item:** Advertisements (`#nav-ads`)
- **Page Name:** Campus Banners, Notice Tickers & Promotions (`/super-admin?tab=ads`)
- **Tabs / Subtabs:** Active Banners, Ticker Notices, Scheduled Promos.
- **Available Actions:** Create advertisement banner, set targeting (All Schools vs Specific School), upload banner image, set CTA link, pause/resume banner.
- **Modals & Drawers:** Create Advertisement Modal (`saCreateAdModal`).
- **Forms & Fields:** Title, Subtitle, CTA Text, Destination URL, Banner Media upload, Start Date, End Date, Target Section (Student Dashboard, E-Library, Login).
- **Data Displayed:** Banner Preview thumbnail, Title, Target Scope, Impressions count, Clicks count, CTR (%), Status toggle.
- **API / Backend Dependencies:** `GET /api/ads`, `POST /super-admin/ads/create`, `POST /super-admin/ads/:id/status`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Responsive banner card grid with action footer.
- **Current UI Problems:** CTR calculation divides by zero if impressions = 0; banner image preview overflows on mobile.

### `SA-13`: System Broadcast & Push Alerts
- **Role:** Super Admin
- **Navigation Category:** Communications
- **Sidebar Item:** Broadcast (`#nav-notifications`)
- **Page Name:** Platform-Wide Notification Dispatcher (`/super-admin?tab=notifications`)
- **Tabs / Subtabs:** Compose Broadcast, Delivery History, Push Subscriber Analytics.
- **Available Actions:** Dispatch instant push notification / in-app alert, select recipient roles, schedule message.
- **Modals & Drawers:** Notification Preview Modal.
- **Forms & Fields:** Notification Title, Message Body, Action URL, Target Roles checkboxes (All, School Admins, Librarians, Students, Parents), Priority (Normal, High, Urgent).
- **Data Displayed:** Sent Date, Title, Recipient Audience, Delivered Count, Open Rate (%).
- **API / Backend Dependencies:** `POST /api/notifications/broadcast`, `GET /super-admin/notifications/history`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Split-pane editor reflows to single-column stack on mobile.
- **Current UI Problems:** Message preview doesn't accurately reflect mobile push notification notification tray limits.

### `SA-14`: Scheduled Messages & Recurring Notices
- **Role:** Super Admin
- **Navigation Category:** Communications
- **Sidebar Item:** Scheduled Messages (`#nav-scheduled`)
- **Page Name:** Scheduled Communications & Cron Jobs (`/super-admin?tab=scheduled`)
- **Tabs / Subtabs:** Pending Dispatch, Recurring Schedules, Archive.
- **Available Actions:** Cancel scheduled broadcast, edit dispatch time, clone schedule.
- **Modals & Drawers:** Edit Schedule Modal.
- **Forms & Fields:** Title, Content, Dispatch Timestamp, Cron recurrence expression.
- **Data Displayed:** Message Title, Scheduled Time, Target Roles, Recurring Interval, Actions.
- **API / Backend Dependencies:** `GET /super-admin/scheduled`, `POST /super-admin/scheduled/cancel`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Table collapses into card list on mobile.
- **Current UI Problems:** Timezone discrepancies between client browser and server UTC time.

### `SA-15`: Global Platform Analytics
- **Role:** Super Admin
- **Navigation Category:** Analytics
- **Sidebar Item:** Analytics (`#nav-analytics`)
- **Page Name:** Platform Performance & Usage Telemetry (`/super-admin?tab=analytics`)
- **Tabs / Subtabs:** Usage Trends, Institutional Adoption, Educational Metrics, Network Health.
- **Available Actions:** Select date range, toggle metric series, export analytical charts as PDF/CSV.
- **Modals & Drawers:** Export Report Modal.
- **Forms & Fields:** Date picker, school comparison selector, metric filter.
- **Data Displayed:** Active Daily Users (DAU/MAU), Book Circulation Velocity, Live Class Hours Streamed, Reading Pages Read, Quiz Pass Rates.
- **API / Backend Dependencies:** `GET /super-admin/analytics/data`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Chart canvases resize responsively; metric tables stack cleanly.
- **Current UI Problems:** Charts lack touch tooltips on mobile screens; chart legends take too much vertical height.

### `SA-16`: System Configuration & AI Engine Settings
- **Role:** Super Admin
- **Navigation Category:** System & AI
- **Sidebar Item:** Settings & AI Config (`#nav-settings`, `#nav-aiconfig`)
- **Page Name:** Platform System Variables & AI Service Configuration (`/super-admin?tab=settings`)
- **Tabs / Subtabs:** General Config, AI Search & OCR Keys, Mail & SMS Gateways, Storage Providers.
- **Available Actions:** Update AI provider priorities (OpenRouter, NVIDIA, Gemini), test AI search latency, save system configuration.
- **Modals & Drawers:** Test Connection Modal.
- **Forms & Fields:** AI Engine enabled toggle, AI Provider selection, Embedding Model name, Rate Limits per school, Session Timeout minutes, Cloudinary Cloud Name, Storage Quota default.
- **Data Displayed:** Active AI Provider status pill, Current Server Memory RSS, Node Version, Uptime.
- **API / Backend Dependencies:** `GET /super-admin/settings`, `POST /super-admin/settings/save`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Multi-tab vertical sidebar on desktop; horizontal scrollable pill bar on mobile.
- **Current UI Problems:** Secrets displayed in plaintext in some forms; lacks confirmation prompt before updating global configs.

### `SA-17`: Security Audit Logs & Login History
- **Role:** Super Admin
- **Navigation Category:** Security & Logs
- **Sidebar Item:** Audit Logs & Login History (`#nav-audit`, `#nav-login-history`)
- **Page Name:** Security Incident & Authentication Audit Log (`/super-admin?tab=audit`)
- **Tabs / Subtabs:** Admin Activity Audit, Failed Login Attempts, Session Fixation Events, IP Restrictions (`#nav-ip-allowlist`).
- **Available Actions:** Filter logs by severity (INFO, WARN, SECURITY_ALERT), search IP address, ban IP, export security audit logs.
- **Modals & Drawers:** IP Ban Confirmation Modal, Log Entry Inspector Drawer.
- **Forms & Fields:** Search input, severity filter, action filter, date range.
- **Data Displayed:** Timestamp, Actor UID, Actor Name, Action Type, Target Resource, Client IP, User Agent, Result (SUCCESS/FAIL), Severity badge.
- **API / Backend Dependencies:** `GET /super-admin/audit-logs`, `POST /super-admin/security/ban-ip`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Monospace logs wrap on mobile; table scrolls horizontally.
- **Current UI Problems:** Dense text makes scanning critical security events difficult.

### `SA-18`: Database Backup & Disaster Recovery Control
- **Role:** Super Admin
- **Navigation Category:** Security & Logs
- **Sidebar Item:** Database Backups (`#nav-backups`)
- **Page Name:** Database Snapshot, Integrity & Disaster Recovery (`/super-admin?tab=backups`)
- **Tabs / Subtabs:** Automated Daily Snapshots, Manual Backup Trigger, Restoration History.
- **Available Actions:** Trigger immediate online atomic snapshot (SQLite `VACUUM INTO`), verify database integrity (`PRAGMA integrity_check`), download backup file, initiate controlled restore drill.
- **Modals & Drawers:** Create Snapshot Modal, Restore Warning Modal with double-confirmation phrase.
- **Forms & Fields:** Backup label note, confirmation text input ("RESTORE").
- **Data Displayed:** Backup filename, Timestamp, File Size (MB), Integrity Status (`ok`), Duration (ms), Download action.
- **API / Backend Dependencies:** `GET /super-admin/backups`, `POST /super-admin/backups/create`, `POST /super-admin/backups/restore`.
- **Permission Requirements:** `superAdminOnly`.
- **Responsive Behaviour:** Clean responsive table with action buttons.
- **Current UI Problems:** Restore action button lacks visual hierarchy differentiation from harmless actions.

---

## SECTION 2: SCHOOL ADMINISTRATOR INTERFACES (`ADM-01` to `ADM-12`)

### `ADM-01`: Institutional Operations Dashboard
- **Role:** School Admin (`role: 'admin'`, `schoolAdminOnly`)
- **Navigation Category:** Overview
- **Sidebar Item:** Dashboard (`data-module="dashboard"`)
- **Page Name:** School Administrator Management Center (`/admin?module=dashboard`)
- **Tabs / Subtabs:** Today's Pulse, Quick Actions, Overdue Watchlist, Campus Telemetry.
- **Available Actions:** View daily patron visits, review pending staff approvals, check inventory quota, inspect subscription status.
- **Modals & Drawers:** Upgrade Subscription Modal (`planComparisonModal`), Quick Staff Invite Modal.
- **Forms & Fields:** Date filter, class filter.
- **Data Displayed:** Total enrolled students, Active staff members, Catalog books count, Active borrowings, Overdue fines pending (₹), Subscription tier badge.
- **API / Backend Dependencies:** `GET /admin?module=dashboard`.
- **Permission Requirements:** `adminOnly` or `schoolAdminOnly` with institutional school code matching.
- **Responsive Behaviour:** Reflows from 4-card metric row to 2-column grid and single card stack.
- **Current UI Problems:** Banner card has loud purple gradients; metric numbers lack compact abbreviations.

### `ADM-02`: Staff & Teacher Directory
- **Role:** School Admin
- **Navigation Category:** Members
- **Sidebar Item:** Staff (`data-module="members"`, `tab="teachers"`)
- **Page Name:** Faculty & Library Staff Management (`/admin?module=members&tab=teachers`)
- **Tabs / Subtabs:** Teachers & Faculty, Librarians, Admin Staff.
- **Available Actions:** Add staff member, edit staff profile, assign department, reset staff credentials, revoke access.
- **Modals & Drawers:** Add Staff Modal (`addMemberModal`), Edit Staff Drawer.
- **Forms & Fields:** Name, Employee ID / UID, Email, Phone, Role (`teacher`, `librarian`), Department, Password.
- **Data Displayed:** Staff Avatar, Name, Employee ID, Department, Active Borrowings count, Contact details, Status badge.
- **API / Backend Dependencies:** `GET /admin/members?type=staff`, `POST /admin/members/create`.
- **Permission Requirements:** `schoolAdminOnly`.
- **Responsive Behaviour:** Mobile cards with tap-to-call / tap-to-email actions.
- **Current UI Problems:** No bulk departmental assignment action.

### `ADM-03`: Student Roster & Academic Classes
- **Role:** School Admin
- **Navigation Category:** Members
- **Sidebar Item:** Students (`data-module="members"`, `tab="students"`)
- **Page Name:** Student Enrollment & Class Roster (`/admin?module=members&tab=students`)
- **Tabs / Subtabs:** All Students, By Grade / Class, Pending Approval, Suspended Accounts.
- **Available Actions:** Add student, edit student record, assign roll number / admission number, view student pass barcode, import students from CSV, export student roster.
- **Modals & Drawers:** Add Student Modal, Import Members CSV Modal (`importMembersModal`), Export CSV Modal (`exportMembersModal`).
- **Forms & Fields:** Name, Admission No, Class / Grade, Section, Roll No, Phone / Parent Phone, Password.
- **Data Displayed:** Student Name, Admission No, Class-Section, Active Books count, Overdue Fines (₹), Digital Pass icon, Action menu.
- **API / Backend Dependencies:** `GET /admin/members?type=students`, `POST /admin/members/create`, `POST /data/import/members`.
- **Permission Requirements:** `schoolAdminOnly`.
- **Responsive Behaviour:** Responsive table with sticky left column on mobile devices.
- **Current UI Problems:** CSV import error display is raw JSON text rather than formatted validation table.

### `ADM-04`: Parent-Student Ward Linking Desk
- **Role:** School Admin
- **Navigation Category:** Members
- **Sidebar Item:** Parents (`data-module="members"`, `tab="parents"`)
- **Page Name:** Parent Registry & Ward Association (`/admin?module=members&tab=parents`)
- **Tabs / Subtabs:** Registered Parents, Unlinked Parents, Multi-Ward Families.
- **Available Actions:** Register parent, link parent account to student admission number, verify relationship type (`father`, `mother`, `guardian`), unlink student.
- **Modals & Drawers:** Link Ward Modal, Edit Parent Modal.
- **Forms & Fields:** Parent Phone, Parent Name, Student Admission No, Relationship Type dropdown.
- **Data Displayed:** Parent Name, Phone, Linked Children tags, Total Outstanding Fines across wards, Actions.
- **API / Backend Dependencies:** `GET /admin/members?type=parents`, `POST /admin/api/parents/link-student`.
- **Permission Requirements:** `schoolAdminOnly`.
- **Responsive Behaviour:** Stacked card view on mobile showing linked child pills.
- **Current UI Problems:** Search input doesn't search by child name, only parent phone.

### `ADM-05`: Institutional Library Lending Policies
- **Role:** School Admin
- **Navigation Category:** Settings
- **Sidebar Item:** Library Policies (`data-module="settings"`, `tab="policies"`)
- **Page Name:** Lending Policies & Circulation Rules (`/admin?module=settings&tab=policies`)
- **Tabs / Subtabs:** Student Lending Rules, Faculty Lending Rules, Overdue Fine Calculator.
- **Available Actions:** Configure borrowing limits, set standard loan duration, define daily fine rates, set maximum allowed fine before account suspension.
- **Modals & Drawers:** Policy Override Warning Modal.
- **Forms & Fields:** Student Max Books (e.g., 3), Student Loan Duration Days (e.g., 14), Faculty Max Books (e.g., 10), Faculty Loan Duration Days (e.g., 30), Fine per Day (₹ e.g., 5.00), Grace Period Days (e.g., 2), Max Accumulated Fine Threshold (₹ e.g., 100.00).
- **Data Displayed:** Current active policies card grid, summary calculation simulator.
- **API / Backend Dependencies:** `GET /admin/settings/policies`, `POST /admin/settings/policies/save`.
- **Permission Requirements:** `schoolAdminOnly`.
- **Responsive Behaviour:** Clean 2-column form on desktop; single-column on mobile.
- **Current UI Problems:** Number inputs allow negative values if not validated; lack currency symbol alignment.

### `ADM-06`: Barcode & Avery Label Configuration
- **Role:** School Admin
- **Navigation Category:** Settings
- **Sidebar Item:** Barcode Settings (`data-module="settings"`, `tab="barcodes"`)
- **Page Name:** Barcode Symbology & Sheet Printing Setup (`/admin?module=settings&tab=barcodes`)
- **Tabs / Subtabs:** Label Dimensions, Barcode Format, Printer Calibration.
- **Available Actions:** Choose barcode symbology (Code128, EAN13), configure label sheet grid (Avery 5160, 24-up, 30-up), test print alignment.
- **Modals & Drawers:** Barcode Config Modal (`barcodeConfigModal`), Print Calibration Modal.
- **Forms & Fields:** School Barcode Prefix (e.g., `DPS-`), Starting Sequence Number, Label Width (mm), Label Height (mm), Columns per page, Rows per page, Include School Name checkbox.
- **Data Displayed:** Live SVG Barcode Preview with real-time dimension updates.
- **API / Backend Dependencies:** `GET /admin/settings/barcodes`, `POST /admin/settings/barcodes/save`.
- **Permission Requirements:** `schoolAdminOnly`.
- **Responsive Behaviour:** Side-by-side preview stacks below settings on mobile.
- **Current UI Problems:** Live preview re-renders slowly; print CSS margins vary across browser engines.

### `ADM-07`: School Subscription & Quota Management
- **Role:** School Admin
- **Navigation Category:** Settings
- **Sidebar Item:** Subscription (`data-module="settings"`, `tab="subscription"`)
- **Page Name:** Campus Plan, Quotas & Invoicing (`/admin?module=settings&tab=subscription`)
- **Tabs / Subtabs:** Current Plan Overview, Feature Entitlements, Invoices & Payment Receipts.
- **Available Actions:** View student/book quota usage, open plan comparison matrix, initiate plan upgrade, download invoice PDF.
- **Modals & Drawers:** Plan Comparison Modal (`planComparisonModal`), Checkout Modal.
- **Forms & Fields:** Billing cycle toggle (Monthly / Annual), coupon code input.
- **Data Displayed:** Current Plan name (`FREE`, `STANDARD`, `PREMIUM`), Students used / quota, Books catalogued / quota, Renewal date, Invoices table.
- **API / Backend Dependencies:** `GET /billing`, `GET /admin/subscription`.
- **Permission Requirements:** `schoolAdminOnly`.
- **Responsive Behaviour:** 3-column pricing tier cards stack vertically on tablet and mobile.
- **Current UI Problems:** Quota usage bars clip percentage text on mobile.

### `ADM-08`: Data Hub & CSV Import / Export Desk
- **Role:** School Admin
- **Navigation Category:** Collection Management
- **Sidebar Item:** Import / Export (`openModal('importMembersModal')`)
- **Page Name:** Data Hub & Bulk Migration Station (`/data`)
- **Tabs / Subtabs:** Import Members, Export Members, Import Catalog, Export Circulation.
- **Available Actions:** Download sample CSV template, upload student/staff CSV, preview schema mappings, validate column headers, trigger bulk import, export filtered CSV.
- **Modals & Drawers:** Import Members Modal (`importMembersModal`), Export Modal (`exportMembersModal`).
- **Forms & Fields:** File dropzone, duplicate handling radio buttons (Skip, Update, Overwrite), delimiter selector.
- **Data Displayed:** Parsed row count, valid rows count, invalid rows list with row number and error description, column mapping preview table.
- **API / Backend Dependencies:** `POST /data/import/members`, `GET /data/export/members`, `services/memberCsvService.js`.
- **Permission Requirements:** `schoolAdminOnly`.
- **Responsive Behaviour:** Modal adapts to full-screen drawer on mobile with scrolling preview table.
- **Current UI Problems:** Upload dropzone has small target area; error modal overflows on long CSV error lists.

### `ADM-09`: Institutional Classrooms & Studio Admin
- **Role:** School Admin
- **Navigation Category:** Learning
- **Sidebar Item:** Live Studio (`data-module="studio"`)
- **Page Name:** Campus Virtual Classrooms & Faculty Timetable (`/admin?module=studio`)
- **Tabs / Subtabs:** Upcoming Classes, Live Now, Class Attendance Archives, Classroom Rooms.
- **Available Actions:** Schedule classroom on behalf of faculty, assign host teacher, inspect active WebRTC meeting, end live session.
- **Modals & Drawers:** Schedule Studio Modal (`scheduleStudioModal`), Class Details Drawer.
- **Forms & Fields:** Class Title, Description, Subject, Grade/Class, Host Teacher dropdown, Date, Start Time, Duration minutes.
- **Data Displayed:** Session Title, Host Teacher, Grade, Scheduled Time, Status (`SCHEDULED`, `LIVE`, `COMPLETED`), Attendance count, Join button.
- **API / Backend Dependencies:** `GET /admin?module=studio`, `POST /studio/meeting/create`.
- **Permission Requirements:** `adminOnly`.
- **Responsive Behaviour:** Grid of scheduled session cards reflows to 1 column on mobile.
- **Current UI Problems:** Live pulsating red badge triggers layout shift during DOM polling.

### `ADM-10`: Campus Analytical Intelligence
- **Role:** School Admin
- **Navigation Category:** Reports
- **Sidebar Item:** Analytics (`data-module="analytics"`)
- **Page Name:** School Circulation & Reading Intelligence (`/admin?module=analytics`)
- **Tabs / Subtabs:** Circulation Trends, Most Popular Books, Top Reader Students, Class-by-Class Reading Index.
- **Available Actions:** Filter by term / month, export PDF executive summary report, print analytics.
- **Modals & Drawers:** Export Report Modal.
- **Forms & Fields:** Date range dropdown, grade filter.
- **Data Displayed:** Total issues this month, Return rate (%), Total overdue fines collected (₹), Top 5 borrowed titles, Leaderboard of top 10 reading students.
- **API / Backend Dependencies:** `GET /admin?module=analytics`.
- **Permission Requirements:** `adminOnly`.
- **Responsive Behaviour:** Multi-chart dashboard stacks responsively; data tables scroll smoothly.
- **Current UI Problems:** Charts lack accessible tabular fallbacks for screen readers.

### `ADM-11`: Institutional Audit Trail & Activity Logs
- **Role:** School Admin
- **Navigation Category:** Settings
- **Sidebar Item:** Audit Trail (`data-module="settings"`, `tab="audit"`)
- **Page Name:** School System Security & Transaction Logs (`/admin?module=settings&tab=audit`)
- **Tabs / Subtabs:** Staff Activity, Member Mutations, System Errors.
- **Available Actions:** Search audit trail by staff name, filter by date, export audit logs.
- **Modals & Drawers:** Log Details Modal.
- **Forms & Fields:** Search input, event type filter, date picker.
- **Data Displayed:** Timestamp, Staff Actor, Action (e.g., Book Created, Fine Waived, User Deleted), Target ID, Client IP.
- **API / Backend Dependencies:** `GET /admin/api/audit`.
- **Permission Requirements:** `schoolAdminOnly`.
- **Responsive Behaviour:** Responsive data table with timestamps formatted locally.
- **Current UI Problems:** Timestamps take up too much horizontal space on mobile screens.

### `ADM-12`: School Profile & Branding Customizer
- **Role:** School Admin
- **Navigation Category:** Settings
- **Sidebar Item:** General Settings (`data-module="settings"`, `tab="general"`)
- **Page Name:** Campus Identity, Logo & Contact Information (`/admin?module=settings&tab=general`)
- **Tabs / Subtabs:** Campus Profile, Logo & Crest, Digital Pass Header.
- **Available Actions:** Upload school crest / logo, update institutional name, set campus address, save settings.
- **Modals & Drawers:** Logo Crop / Upload Modal.
- **Forms & Fields:** School Name, Principal / Library Head Name, Official Email, Phone, Campus Address, Logo file upload.
- **Data Displayed:** Current Logo preview, School Code (read-only), Active Plan badge.
- **API / Backend Dependencies:** `POST /admin/settings/general/save`.
- **Permission Requirements:** `schoolAdminOnly`.
- **Responsive Behaviour:** Two-column profile form stacks on mobile.
- **Current UI Problems:** Logo upload lacks preview before save; save button is placed too far down the form.

---

## SECTION 3: LIBRARIAN OPERATIONS INTERFACES (`LIB-01` to `LIB-18`)

### `LIB-01`: Circulation Operations Center
- **Role:** Librarian (`role: 'librarian'` or `role: 'admin'`)
- **Navigation Category:** Library Operations
- **Sidebar Item:** Issue Books (`data-module="circulation"`, `tab="issue"`)
- **Page Name:** Rapid Book Checkout & Issue Station (`/admin?module=circulation&tab=issue`)
- **Tabs / Subtabs:** Rapid Issue, Return Desk (`tab="return"`), Active Loans Registry (`tab="loans"`).
- **Available Actions:** Auto-focused patron search, auto-focused book barcode search, validate borrowing eligibility, issue book with custom due date, clear station.
- **Modals & Drawers:** Issue Confirmation Toast, Eligibility Warning Modal.
- **Forms & Fields:** Student Search Input (Name, Roll, Admission No), Book Barcode / Title Search Input, Due Date picker (defaults to policy duration), Issue Submit button.
- **Data Displayed:** Patron Profile Card (Name, Admission No, Class, Current Active Loans count, Overdue Fines total), Book Preview Card (Title, Barcode, Available Copies, Shelf Location), Circulation Queue Table.
- **API / Backend Dependencies:** `POST /admin/api/circulation/issue`, `GET /admin/api/circulation/search-patron`, `GET /admin/api/circulation/search-book`.
- **Permission Requirements:** `hasPerm('circulation')` or `adminOnly`.
- **Responsive Behaviour:** Dual search panels stack vertically on screens $< 1024\text{px}$; bottom queue table maintains touch scrolling.
- **Current UI Problems:** Patron card and book card have uneven vertical heights when one has longer text.

### `LIB-02`: Check-in & Return Desk
- **Role:** Librarian
- **Navigation Category:** Library Operations
- **Sidebar Item:** Return Books (`data-module="circulation"`, `tab="return"`)
- **Page Name:** Book Check-in, Fine Assessment & Stock Restoration Desk (`/admin?module=circulation&tab=return`)
- **Tabs / Subtabs:** Rapid Return, Overdue Return Watchlist, Fine Collection Drawer.
- **Available Actions:** Scan book barcode to instantly identify loan, calculate overdue fine (₹), accept return, collect fine, waive fine with reason note, mark book condition (Good, Damaged, Lost).
- **Modals & Drawers:** Fine Waiver Modal, Book Condition Assessment Modal.
- **Forms & Fields:** Barcode Scan Input, Fine Collection Amount input, Fine Waiver Reason dropdown / text, Book Condition selector.
- **Data Displayed:** Return confirmation banner, Borrower Name, Book Title, Days Overdue counter, Calculated Fine (₹), Total Fines Collected today.
- **API / Backend Dependencies:** `POST /admin/api/circulation/return`, `POST /admin/api/circulation/waive-fine`.
- **Permission Requirements:** `hasPerm('circulation')`.
- **Responsive Behaviour:** Return desk stacks cleanly; floating scanner trigger maintains $>300\text{px}$ clearance on mobile.
- **Current UI Problems:** Fine waiver reason is optional, which can create audit trail ambiguities.

### `LIB-03`: Master Bibliographic Book Catalogue
- **Role:** Librarian
- **Navigation Category:** Collection Management
- **Sidebar Item:** Book Catalogue (`data-module="catalog"`, `tab="books"`)
- **Page Name:** Bibliographic Book Catalogue Desk (`/admin?module=catalog&tab=books`)
- **Tabs / Subtabs:** All Titles, By Category, Low Stock / Missing Copies, E-Books.
- **Available Actions:** Search by title/author/ISBN/barcode, filter by genre, quick-edit record, open book inspector, delete title, export catalog as CSV.
- **Modals & Drawers:** Edit Book Modal (`editBookModal`), Unified Book Detail Modal (`unifiedBookDetailModal`), Delete Confirmation Dialog.
- **Forms & Fields:** Search input, Category dropdown, Availability filter dropdown, Sort by selector.
- **Data Displayed:** Cover thumbnail, Title, Author, ISBN, Category badge, Total Copies, Available Copies, Shelf Location tag, Action buttons (Edit, Barcode, Copies, Delete).
- **API / Backend Dependencies:** `GET /admin/catalog`, `GET /admin/api/books/search`, `POST /admin/api/books/delete`.
- **Permission Requirements:** `hasPerm('catalog')`.
- **Responsive Behaviour:** High-density table on desktop reflows into rich catalog cards on mobile screens.
- **Current UI Problems:** Action buttons in table cell cause line wrapping on mid-size screens ($768\text{px} - 1024\text{px}$).

### `LIB-04`: Add Book & Smart AI Ingestion Workflow
- **Role:** Librarian
- **Navigation Category:** Collection Management
- **Sidebar Item:** Add Book (`openModal('addBookModal')`)
- **Page Name:** Add New Bibliographic Record & Multi-Source Ingestion Modal
- **Tabs / Subtabs:** Manual Entry, Smart ISBN Auto-Fill, AI Camera Scan, CSV Batch Import.
- **Available Actions:** Input ISBN to fetch Google Books / OpenLibrary metadata, upload book cover, auto-generate barcode sequence, specify copy count and shelf location, save record.
- **Modals & Drawers:** Add Book Modal (`#addBookModal`), Camera OCR Stream Overlay.
- **Forms & Fields:** Title, Author, ISBN, Barcode Prefix, Number of Copies, Publisher, Publish Year, Category dropdown, Book Description, Shelf / Rack Location, Book Size (SMALL, MEDIUM, LARGE), Offline Borrowing Days (default 14), Cover Image upload.
- **Data Displayed:** Auto-filled preview card, cover thumbnail preview, validation checklist.
- **API / Backend Dependencies:** `POST /admin/books/add`, `GET /admin/api/lookup-isbn`.
- **Permission Requirements:** `hasPerm('catalog')`.
- **Responsive Behaviour:** Multi-step wizard layout on desktop reflows into single scrollable vertical column on mobile.
- **Current UI Problems:** Modal content is overly tall, requiring inner scrolling on small laptop screens ($< 800\text{px}$ height).

### `LIB-05`: Smart Camera & Barcode Scanner Engine
- **Role:** Librarian
- **Navigation Category:** Collection Management
- **Sidebar Item:** Scan Books (`/views/scanner_v2.ejs`)
- **Page Name:** Mobile & Webcam Barcode / OCR Ingestion Scanner (`/admin/scanner`)
- **Tabs / Subtabs:** Barcode Scanner (ZXing / Quagga), OCR Book Title Extraction (Tesseract.js).
- **Available Actions:** Switch camera (Front / Back / USB Scanner), freeze video frame, auto-detect barcode, trigger ISBN lookup, add directly to circulation queue.
- **Modals & Drawers:** Camera Permission Request Dialog, Scanned Result Action Drawer.
- **Forms & Fields:** Camera selector dropdown, torch/flashlight toggle, manual barcode fallback input.
- **Data Displayed:** Live video viewfinder with animated scan targeting reticle, real-time FPS counter, detected barcode value, matched book card preview.
- **API / Backend Dependencies:** `POST /admin/api/circulation/scan-barcode`, `services/bookCrawlerService.js`.
- **Permission Requirements:** `hasPerm('circulation')` or `hasPerm('catalog')`.
- **Responsive Behaviour:** Full-viewport viewfinder on mobile with floating bottom control pill.
- **Current UI Problems:** Viewfinder aspect ratio distorts on some Android Chrome browser viewports.

### `LIB-06`: Physical Copies & Inventory Tracking
- **Role:** Librarian
- **Navigation Category:** Collection Management
- **Sidebar Item:** Copy Management (`data-module="catalog"`, `tab="inventory"`)
- **Page Name:** Physical Asset & Copy Inventory Tracking (`/admin?module=catalog&tab=inventory`)
- **Tabs / Subtabs:** All Copies, Available on Shelf, Currently Checked Out, Damaged / In Repair, Lost.
- **Available Actions:** Search copy by unique barcode, edit copy condition, change shelf location, mark copy lost/retired, print single barcode label.
- **Modals & Drawers:** Book Copy Detail Modal (`bookCopyDetailModal`).
- **Forms & Fields:** Barcode search, condition dropdown (Brand New, Good, Fair, Worn, Damaged), shelf location input, notes.
- **Data Displayed:** Barcode ID, Book Title, Copy Number (e.g., Copy 2 of 5), Shelf Location, Status pill (`AVAILABLE`, `ISSUED`, `REPAIR`, `LOST`), Current Borrower Name (if checked out), Due Date.
- **API / Backend Dependencies:** `GET /admin/catalog/inventory`, `POST /admin/api/copies/update`.
- **Permission Requirements:** `hasPerm('catalog')`.
- **Responsive Behaviour:** High-density inventory table with touch-friendly status badges.
- **Current UI Problems:** Filter dropdowns lack multi-select capabilities.

### `LIB-07`: Advanced Barcode Generation & Avery Printing
- **Role:** Librarian
- **Navigation Category:** Collection Management
- **Sidebar Item:** Barcode Management (`openModal('advancedBarcodePrintModal')`)
- **Page Name:** Sheet Barcode Label Printing Station (`/admin/barcodes/print`)
- **Tabs / Subtabs:** Batch Selection, Label Sheet Template, Print Preview.
- **Available Actions:** Select multiple books / copies, select Avery template (30-up, 24-up, 80-up), toggle school logo / price on label, print sheet directly to physical printer.
- **Modals & Drawers:** Advanced Barcode Print Modal (`#advancedBarcodePrintModal`).
- **Forms & Fields:** Avery Sheet Preset dropdown, Label Margin adjustments, Skip used labels offset counter, Barcode Font Size.
- **Data Displayed:** Real-time WYSIWYG Print Preview showing exactly how the physical A4 / Letter sheet will print.
- **API / Backend Dependencies:** `GET /admin/api/barcodes/batch-preview`.
- **Permission Requirements:** `hasPerm('catalog')`.
- **Responsive Behaviour:** Print preview modal stretches to full screen; hides non-essential controls on mobile.
- **Current UI Problems:** Webkit print dialog sometimes clips rightmost column if margins are set to custom values.

### `LIB-08`: Acquisitions & Purchase Orders Workflow
- **Role:** Librarian
- **Navigation Category:** Collection Management
- **Sidebar Item:** Acquisitions (`/views/admin_acquisitions.ejs`)
- **Page Name:** Book Acquisitions, Vendor Orders & Budget Desk (`/admin/acquisitions`)
- **Tabs / Subtabs:** Purchase Orders, Active Requisitions, Received Invoices, Supplier Registry (`tab="vendors"`).
- **Available Actions:** Create purchase order, add line items (Title, ISBN, Estimated Cost, Quantity), assign vendor, upload invoice scan, mark PO received, auto-create book copies and barcodes from received order.
- **Modals & Drawers:** New Acquisition Modal (`newAcquisitionModal`), View Acquisition Modal (`viewAcquisitionModal`), Add Vendor Modal (`addVendorModal`).
- **Forms & Fields:** PO Number, Vendor dropdown, Order Date, Expected Delivery Date, Total Budget (₹), Item Title, Quantity, Unit Price, Invoice upload.
- **Data Displayed:** PO Number, Vendor Name, Items Count, Total Amount (₹), Status (`DRAFT`, `ORDERED`, `PARTIALLY_RECEIVED`, `COMPLETED`), Action buttons.
- **API / Backend Dependencies:** `GET /admin/acquisitions`, `POST /admin/acquisitions/create`, `POST /admin/acquisitions/complete`.
- **Permission Requirements:** `hasPerm('acquisitions')` or `adminOnly`.
- **Responsive Behaviour:** Multi-column PO table with collapsible line item drawer.
- **Current UI Problems:** Creating book copies from received PO requires manual re-entry if ISBN metadata is missing.

### `LIB-09`: Vendor & Supplier Management Registry
- **Role:** Librarian
- **Navigation Category:** Collection Management
- **Sidebar Item:** Vendors (`/admin/acquisitions?tab=vendors`)
- **Page Name:** Book Suppliers, Distributors & Publishers Registry (`/admin/acquisitions/vendors`)
- **Tabs / Subtabs:** Active Suppliers, Historical Vendors.
- **Available Actions:** Register new book supplier, edit vendor contact information, view purchase order history with vendor, delete vendor.
- **Modals & Drawers:** Add Vendor Modal (`#addVendorModal`).
- **Forms & Fields:** Vendor / Company Name, Contact Person, Email, Phone, Address, GST / Tax ID, Payment Terms (Net 30, COD, Pre-paid).
- **Data Displayed:** Vendor Name, Contact Details, Completed Orders count, Total Spend (₹), Status badge.
- **API / Backend Dependencies:** `GET /admin/acquisitions/vendors`, `POST /admin/acquisitions/vendors/create`.
- **Permission Requirements:** `hasPerm('acquisitions')`.
- **Responsive Behaviour:** Contact card grid on mobile; table on desktop.
- **Current UI Problems:** Missing direct email action button for sending POs.

### `LIB-10`: Holds & Reservations Queue
- **Role:** Librarian
- **Navigation Category:** Library Operations
- **Sidebar Item:** Reservations & Holds (`data-module="requests"`, `tab="reservations"`)
- **Page Name:** Patron Book Holds & Priority Queue (`/admin?module=requests&tab=reservations`)
- **Tabs / Subtabs:** Active Holds Queue, Ready for Pickup, Expired Holds, Cancelled.
- **Available Actions:** Search holds, prioritize queue position, notify patron when returned copy arrives, cancel reservation, convert hold into instant issue.
- **Modals & Drawers:** Notify Patron Modal, Hold Details Drawer.
- **Forms & Fields:** Search input, status filter dropdown.
- **Data Displayed:** Reservation ID, Book Title, Borrower Name, Borrower Class, Request Date, Queue Position (`#1`, `#2`), Hold Status (`WAITING`, `READY_FOR_PICKUP`, `EXPIRED`), Expiry Date.
- **API / Backend Dependencies:** `GET /admin/requests/reservations`, `POST /admin/api/reservations/notify`.
- **Permission Requirements:** `hasPerm('circulation')`.
- **Responsive Behaviour:** Queue items format as timeline list on mobile.
- **Current UI Problems:** Expired holds require manual cancellation rather than automated release to next patron in queue.

### `LIB-11`: Student & Staff Purchase Suggestions
- **Role:** Librarian
- **Navigation Category:** Library Operations
- **Sidebar Item:** Book Requests (`data-module="requests"`, `tab="book-requests"`)
- **Page Name:** Patron Book Purchase Requests & Feedback (`/admin?module=requests&tab=book-requests`)
- **Tabs / Subtabs:** New Requests, Approved for Acquisition, Rejected, Sourced.
- **Available Actions:** Review patron request, approve request (pushes to Acquisitions PO), reject request with explanatory note, link request to newly catalogued book.
- **Modals & Drawers:** Request Decision Modal.
- **Forms & Fields:** Rejection reason dropdown / text field, link to PO dropdown.
- **Data Displayed:** Requested Book Title, Author, Requesting Patron Name, Patron Role, Reason for Request, Urgency level, Status pill.
- **API / Backend Dependencies:** `GET /admin/requests/suggestions`, `POST /admin/api/requests/moderate`.
- **Permission Requirements:** `hasPerm('acquisitions')` or `adminOnly`.
- **Responsive Behaviour:** Card view with quick Approve / Reject actions.
- **Current UI Problems:** No quick ISBN search to verify if the requested book is already in the school catalog.

### `LIB-12`: Student Reading Telemetry & Class Progress
- **Role:** Librarian
- **Navigation Category:** Learning & Progress
- **Sidebar Item:** Reading Progress (`data-module="student-progress"`)
- **Page Name:** Student Reading Telemetry, Class Aggregates & Streak Index (`/admin?module=student-progress`)
- **Tabs / Subtabs:** Class Leaderboard, Individual Student Drilldown, Reading Streaks, Overdue Risk Radar.
- **Available Actions:** Filter by grade/class, inspect student reading profile, award custom reading badge, print reading certificates.
- **Modals & Drawers:** Student Progress Preview Modal (`studentProgressPreviewModal`), Award Badge Modal.
- **Forms & Fields:** Grade / Class selector, Date range selector.
- **Data Displayed:** Total books read by class, Average reading streak (days), Quiz comprehension average (%), Top student readers list with avatars, Risk radar showing inactive readers.
- **API / Backend Dependencies:** `GET /admin?module=student-progress`, `GET /admin/api/student-progress/class/:id`.
- **Permission Requirements:** `hasPerm('reports')` or `adminOnly`.
- **Responsive Behaviour:** Responsive class summary cards with interactive bar indicators.
- **Current UI Problems:** Printing individual reading certificates opens a raw unstyled window.

### `LIB-13`: Digital Library & Document Publishing
- **Role:** Librarian
- **Navigation Category:** Digital Content
- **Sidebar Item:** Digital Library (`data-module="e-library"`, `tab="books"`)
- **Page Name:** Institutional E-Book & Digital Document Repository (`/admin?module=e-library&tab=books`)
- **Tabs / Subtabs:** Published E-Books, Curricular Materials, Free Domain Repositories, Upload New Digital Resource.
- **Available Actions:** Upload PDF/ePub, define chapter boundaries, preview in reader, assign reading level / grade, toggle public / private visibility.
- **Modals & Drawers:** Upload Digital Content Modal, Chapter Hierarchy Editor.
- **Forms & Fields:** Title, Author, Description, Category, Grade Level, Access Level (Free, Institutional Only, Premium), File upload, Cover image.
- **Data Displayed:** Digital Document Title, Author, Format (PDF / EPUB), File Size, Total Chapters, Total Student Reads count, Status badge.
- **API / Backend Dependencies:** `GET /admin/e-library`, `POST /digital/upload`, `routes/digital.js`.
- **Permission Requirements:** `hasPerm('digital')`.
- **Responsive Behaviour:** Responsive grid of digital document tiles with reader trigger.
- **Current UI Problems:** Uploading multi-megabyte PDFs lacks chunked upload progress feedback.

### `LIB-14`: Student & Faculty Content Moderation Desk
- **Role:** Librarian
- **Navigation Category:** Digital Content
- **Sidebar Item:** Moderation Queue (`data-module="e-library"`, `tab="moderation"`)
- **Page Name:** Patron Content Moderation & Peer Review Desk (`/admin?module=e-library&tab=moderation`)
- **Tabs / Subtabs:** Pending Submissions, Approved Publications, Revision Requested, Flagged Reports.
- **Available Actions:** Preview student/teacher manuscript, approve for campus publication, request editorial revisions, reject submission with feedback notes.
- **Modals & Drawers:** Manuscript Review Modal (`views/admin_review.ejs`).
- **Forms & Fields:** Editorial Review Comments, Content Rating (G, PG, Teen), Plagiarism / Appropriateness verification checkboxes.
- **Data Displayed:** Manuscript Title, Author Name, Author Grade/Class, Submission Date, Word Count / Page Count, Chapter Count, Actions.
- **API / Backend Dependencies:** `GET /admin/e-library/moderation`, `POST /admin/api/moderation/decide`.
- **Permission Requirements:** `hasPerm('digital')` or `adminOnly`.
- **Responsive Behaviour:** Side-by-side manuscript preview collapses to tabbed layout on mobile.
- **Current UI Problems:** Rejection feedback textarea lacks canned rejection templates.

### `LIB-15`: Live Virtual Classroom Scheduler & Studio
- **Role:** Librarian / Teacher
- **Navigation Category:** Teaching & Studio
- **Sidebar Item:** Live Studio (`data-module="studio"`)
- **Page Name:** Virtual Classroom Scheduler & Live Broadcast Station (`/admin?module=studio`)
- **Tabs / Subtabs:** Today's Live Sessions, Scheduled Timetable, Course Recordings Library.
- **Available Actions:** Launch immediate live classroom meeting, schedule recurring class, invite grades/sections, copy meeting invitation link, inspect student attendance.
- **Modals & Drawers:** Schedule Studio Modal (`#scheduleStudioModal`), Class Attendance Drawer.
- **Forms & Fields:** Class Title, Description, Subject, Target Class / Grade, Date, Time, Duration, Enable Chat toggle, Enable Whiteboard toggle.
- **Data Displayed:** Meeting Room Name, Host Name, Time, Live Indicator pill, Student Participants count, Join Meeting button.
- **API / Backend Dependencies:** `GET /admin?module=studio`, `POST /studio/meeting/create`, `controllers/meetingController.js`.
- **Permission Requirements:** `hasPerm('studio')` or `adminOnly`.
- **Responsive Behaviour:** Calendar and session card view reflows cleanly.
- **Current UI Problems:** Scheduled date picker doesn't block past date selection in UI.

### `LIB-16`: Book Comprehension Quiz Builder
- **Role:** Librarian / Teacher
- **Navigation Category:** Learning
- **Sidebar Item:** Quizzes (`openModal('createQuizModal')`)
- **Page Name:** Book Reading Comprehension Quiz Builder (`/admin/quizzes`)
- **Tabs / Subtabs:** Active Quizzes, Create Quiz, Student Quiz Attempts.
- **Available Actions:** Link quiz to physical or digital book, add multiple-choice questions (MCQ), define correct answer, set passing score threshold (e.g. 70%), configure retry rules.
- **Modals & Drawers:** Create Quiz Modal (`#createQuizModal`), Question Editor Drawer.
- **Forms & Fields:** Book Title dropdown, Quiz Title, Time Limit minutes, Question Prompt, Option A, Option B, Option C, Option D, Correct Option radio, Explanation text.
- **Data Displayed:** Quiz Title, Associated Book, Questions count, Attempts count, Average Score (%), Passing Rate (%).
- **API / Backend Dependencies:** `GET /admin/quizzes`, `POST /quiz/create`, `controllers/quizController.js`.
- **Permission Requirements:** `hasPerm('quiz')` or `adminOnly`.
- **Responsive Behaviour:** Question builder form reflows to single-column card stack on mobile.
- **Current UI Problems:** Adding questions requires re-scrolling to bottom of long modal.

### `LIB-17`: Circulation Audit Trail & Transaction Logs
- **Role:** Librarian
- **Navigation Category:** Reports
- **Sidebar Item:** Circulation Logs (`data-module="circulation"`, `tab="loans"`)
- **Page Name:** Comprehensive Circulation Transaction & Fines Ledger (`/admin?module=circulation&tab=loans`)
- **Tabs / Subtabs:** Active Loans, Completed Returns, Overdue Items, Waived Fines.
- **Available Actions:** Search transaction by borrower name / admission no / barcode, filter by date range, export filtered records as CSV.
- **Modals & Drawers:** Transaction Receipt Inspector Modal.
- **Forms & Fields:** Search input, Date range picker, Status filter dropdown.
- **Data Displayed:** Loan ID, Book Title, Barcode ID, Borrower Name, Role, Issued Date, Due Date, Returned Date, Fine Amount (₹), Status pill.
- **API / Backend Dependencies:** `GET /admin/circulation/loans`, `GET /admin/circulation/export`.
- **Permission Requirements:** `hasPerm('reports')` or `hasPerm('circulation')`.
- **Responsive Behaviour:** Horizontally scrolling responsive table with sticky action column.
- **Current UI Problems:** Export button triggers full page download without progress feedback.

### `LIB-18`: Librarian Operational Help & Shortcut Reference
- **Role:** Librarian
- **Navigation Category:** System / Support
- **Sidebar Item:** Help (`openModal('librarianHelpModal')`)
- **Page Name:** Librarian Keyboard Shortcuts & Operational Reference Modal
- **Tabs / Subtabs:** Keyboard Shortcuts, Quick Workflows, Barcode Printing Guide.
- **Available Actions:** View shortcut keys (`⌘K` Global search, `⌘B` Toggle sidebar, `⌘I` Quick Issue, `⌘R` Quick Return), search operational guide.
- **Modals & Drawers:** Librarian Help Modal (`#librarianHelpModal`).
- **Forms & Fields:** Search help input.
- **Data Displayed:** List of shortcut key badges, step-by-step workflow illustrations.
- **API / Backend Dependencies:** Static client-side documentation.
- **Permission Requirements:** Available to all authenticated staff members.
- **Responsive Behaviour:** Modal adapts to full screen on mobile devices.
- **Current UI Problems:** Shortcut keys only show Mac (`⌘`) symbols, omitting Windows/Linux (`Ctrl`) keys.

---

## SECTION 4: STUDENT LEARNING HUB INTERFACES (`STU-01` to `STU-20`)

### `STU-01`: Student Learning Hub Dashboard
- **Role:** Student (`role: 'student'`)
- **Navigation Category:** Main
- **Sidebar Item:** Home (`#spnav-dashboard`)
- **Page Name:** Student Learning & Reading Dashboard (`/student?module=dashboard`)
- **Tabs / Subtabs:** Today's Reading Pulse, Continue Reading, Quick Actions, Recommended for You.
- **Available Actions:** Open Digital Pass, view reading streak counter, jump into currently borrowed books, resume e-book reader, explore trending catalog.
- **Modals & Drawers:** Digital Pass Drawer, Book Details Modal (`studentBookDetailsModal`).
- **Forms & Fields:** Global catalog search bar (`#studentGlobalSearchInput`).
- **Data Displayed:** Greeting with student name, Reading Streak Days badge, Active Borrowings counter, Overdue Books warning banner, Reading Goals progress bar, Continue Reading carousel, New Campus Arrivals.
- **API / Backend Dependencies:** `GET /student?module=dashboard`, `routes/student.js`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Two-tier navigation reflows into single topbar; 4-card metric row reflows to 2x2 grid and 1-column stack; floating pass button maintains 0px collision.
- **Current UI Problems:** Streak animation is distracting; hero cards have high color saturation.

### `STU-02`: Campus Book Discovery & Exploration
- **Role:** Student
- **Navigation Category:** Main
- **Sidebar Item:** Discover Books (`#spnav-catalog`)
- **Page Name:** Campus Library Catalog & Book Search (`/student?module=catalog`)
- **Tabs / Subtabs:** All Books, Fiction, Non-Fiction, STEM, Graphic Novels, New Arrivals.
- **Available Actions:** Search by title/author/genre, filter by availability, sort by rating / popularity, click book card to view details, reserve physical copy, add to wishlist.
- **Modals & Drawers:** Student Book Details Modal (`#studentBookDetailsModal`), Reserve Confirmation Toast.
- **Forms & Fields:** Keyword search bar, Category filter pills, Availability toggle (Available Now only).
- **Data Displayed:** Book cover image, Title, Author, Category badge, Rating stars, Total Available Copies on shelf, Shelf Location code, Reserve button.
- **API / Backend Dependencies:** `GET /student/catalog`, `POST /student/catalog/:id/reserve`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Responsive book card grid (4 columns desktop, 3 columns tablet, 2 columns mobile, 1 column small mobile $< 360\text{px}$).
- **Current UI Problems:** Book covers without images show blank gray rectangles.

### `STU-03`: Active Borrowings & Fines Ledger
- **Role:** Student
- **Navigation Category:** Main
- **Sidebar Item:** My Library (`#spnav-borrowings`)
- **Page Name:** Active Loans, Due Dates & Fine Status (`/student?module=borrowings`)
- **Tabs / Subtabs:** Currently Borrowed, Overdue Alerts, Return History.
- **Available Actions:** View remaining borrowing days, request loan renewal (if permitted), view overdue fine breakdown, show return barcode to librarian desk.
- **Modals & Drawers:** Renewal Request Modal, Barcode Pass Modal.
- **Forms & Fields:** Filter dropdown (All, Overdue, Returned).
- **Data Displayed:** Book cover, Title, Author, Barcode ID, Issued Date, Due Date, Days Remaining counter, Overdue Fine (₹), Renewal count.
- **API / Backend Dependencies:** `GET /student/borrowings`, `POST /student/borrowings/:id/renew`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Cards stack vertically with high-contrast due date badge.
- **Current UI Problems:** Days remaining counter doesn't highlight yellow when 1-2 days remain before overdue.

### `STU-04`: Digital Identity Pass & Barcode ID
- **Role:** Student
- **Navigation Category:** Main / Header
- **Sidebar Item:** Profile & Pass (`#spnav-profile` or Topbar Pass Button)
- **Page Name:** Student Digital Library Pass Overlay (`/student?module=profile&tab=pass`)
- **Tabs / Subtabs:** Digital ID Card, Barcode Pass, RFID Status.
- **Available Actions:** Enlarge barcode for scanner gun reading, switch between dark and light pass theme, download pass image.
- **Modals & Drawers:** Digital Pass Modal.
- **Forms & Fields:** Screen brightness boost toggle.
- **Data Displayed:** School Crest, School Name, Student Photo avatar, Full Name, Admission Number, Grade & Section, Roll Number, Scannable Code128 Barcode, Issue Term.
- **API / Backend Dependencies:** `GET /student/pass`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Centered credential card maintaining standard credit-card aspect ratio (`85.6mm × 53.98mm` ratio) on all screens.
- **Current UI Problems:** Barcode on low-brightness mobile screens sometimes fails to scan with older laser barcode guns.

### `STU-05`: Study Zone & Course LMS
- **Role:** Student
- **Navigation Category:** Main
- **Sidebar Item:** Study Zone (`#spnav-learn`)
- **Page Name:** Integrated Study Zone & Curriculum Courses (`/student?module=learn`)
- **Tabs / Subtabs:** My Courses, Pending Assignments, Upcoming Quizzes.
- **Available Actions:** Resume video lecture, open chapter notes, submit homework assignment, launch quiz.
- **Modals & Drawers:** Assignment Submission Drawer (`assignmentModal`).
- **Forms & Fields:** Search courses, assignment file upload dropzone, submission text input.
- **Data Displayed:** Course Title, Instructor Name, Progress Bar (%), Next Lesson title, Pending Assignment due dates.
- **API / Backend Dependencies:** `GET /student/courses`, `GET /student/assignments`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Course cards stack into responsive grid with completion progress rings.
- **Current UI Problems:** Assignment submission modal lacks confirmation of uploaded file size.

### `STU-06`: Book Comprehension Quizzes
- **Role:** Student
- **Navigation Category:** Learning
- **Sidebar Item:** My Quizzes (`#spnav-quizzes`)
- **Page Name:** Reading Comprehension Quizzes (`/student?module=quizzes`)
- **Tabs / Subtabs:** Available Quizzes, Completed Quizzes, Quiz Leaderboard.
- **Available Actions:** Check quiz eligibility (requires 80%+ reading completion), start quiz session, review past quiz score.
- **Modals & Drawers:** Quiz Attempt Modal (`quizAttemptModal`), Quiz Locked Explanation View (`views/quiz_locked.ejs`).
- **Forms & Fields:** Search quizzes, filter by book title.
- **Data Displayed:** Book Title, Quiz Title, Question Count (e.g. 10 questions), Time Limit (e.g. 15 mins), Minimum Passing Score (70%), Status (`AVAILABLE`, `LOCKED`, `COMPLETED`), Last Score (%).
- **API / Backend Dependencies:** `GET /quiz/:book_id`, `POST /quiz/submit`, `routes/quizRoutes.js`.
- **Permission Requirements:** `studentOnly` with minimum reading progress threshold.
- **Responsive Behaviour:** Card grid with lock/unlock indicator icons.
- **Current UI Problems:** Locked quiz message doesn't directly link to the e-reader chapter to finish reading.

### `STU-07`: Active Quiz Session & Test Runner
- **Role:** Student
- **Navigation Category:** Learning
- **Sidebar Item:** Active Quiz (`/take-quiz/:id`)
- **Page Name:** Timed Comprehension Quiz Runner (`views/take_quiz.ejs`)
- **Tabs / Subtabs:** Single-question or paginated test runner.
- **Available Actions:** Select option radio, navigate between questions (Next, Previous, Review), flag question for review, submit quiz.
- **Modals & Drawers:** Submit Confirmation Dialog with unanswered question alert.
- **Forms & Fields:** Question options radio buttons, question flag toggle.
- **Data Displayed:** Countdown timer clock, Progress indicator (e.g., Question 4 of 10), Question Prompt, Options A/B/C/D, Navigation palette.
- **API / Backend Dependencies:** `POST /quiz/:id/submit`, `controllers/quizController.js`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Sticky countdown header on mobile; full-width touch options (min 44px height).
- **Current UI Problems:** Timer continues running even if student accidentally navigates back without confirmation.

### `STU-08`: Quiz Result & Answer Key Explanation
- **Role:** Student
- **Navigation Category:** Learning
- **Sidebar Item:** Quiz Results (`/quiz-result/:id`)
- **Page Name:** Quiz Performance Breakdown & Review (`views/quiz_result.ejs`)
- **Tabs / Subtabs:** Score Summary, Question-by-Question Breakdown, Recommended Reading.
- **Available Actions:** Review correct vs incorrect answers, read pedagogical explanations, retake quiz (if attempts remain), share achievement badge.
- **Modals & Drawers:** Retake Confirmation Dialog.
- **Forms & Fields:** None (read-only evaluation view).
- **Data Displayed:** Final Score (e.g. 80%), Pass/Fail banner, Points earned, Reading Streak bonus, Correct answer keys, In-depth explanation for each question.
- **API / Backend Dependencies:** `GET /quiz/result/:attempt_id`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Score summary card on top; collapsible question accordion cards below.
- **Current UI Problems:** Incorrect answers don't clearly distinguish student's wrong pick from the correct answer key.

### `STU-09`: Virtual Online Classes & Live Meetings
- **Role:** Student
- **Navigation Category:** Learning
- **Sidebar Item:** Online Classes (`#spnav-studio`)
- **Page Name:** Live Virtual Classrooms & Broadcast Timetable (`/student?module=studio`)
- **Tabs / Subtabs:** Live Now, Upcoming Schedule, Class Recordings Archive.
- **Available Actions:** Join live classroom (JaaS WebRTC), view scheduled class details, add class to device calendar, play past recorded lecture.
- **Modals & Drawers:** Meeting Lobby Preview (`views/meeting_lobby.ejs`).
- **Forms & Fields:** Search classes, subject filter.
- **Data Displayed:** Class Title, Teacher Name, Subject badge, Scheduled Date & Time, Live indicator (pulsing red pill), Join Class button.
- **API / Backend Dependencies:** `GET /student/live-classes`, `GET /classroom/:roomId`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Responsive session cards with primary action button spanning full card width on mobile.
- **Current UI Problems:** Join button remains enabled even after class duration has ended if not refreshed.

### `STU-10`: Digital E-Library & Document Browser
- **Role:** Student
- **Navigation Category:** Learning
- **Sidebar Item:** Digital Library (`#spnav-e-library`)
- **Page Name:** Campus Digital Library & Free E-Books (`/student?module=e-library`)
- **Tabs / Subtabs:** All Digital Books, School Textbooks, Literature, STEM Resources, Audiobooks.
- **Available Actions:** Search digital catalog, filter by grade / reading level, preview e-book, open E-Reader, save to bookmarks, download for offline reading.
- **Modals & Drawers:** Digital Content Quick View Modal.
- **Forms & Fields:** Keyword search, file type filter (PDF, EPUB).
- **Data Displayed:** Document thumbnail, Title, Author, Total Chapters / Pages, Reading Level, Reader views count, Read Now button.
- **API / Backend Dependencies:** `GET /digital-library`, `GET /student/elibrary`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Responsive grid adapting from 4 columns desktop to 2 columns mobile.
- **Current UI Problems:** Cover thumbnails load without lazy-loading placeholders.

### `STU-11`: Interactive E-Reader & Chapter Navigator
- **Role:** Student
- **Navigation Category:** Learning
- **Sidebar Item:** E-Reader (`/reader/:id`, `/chapter-reader/:id`)
- **Page Name:** Minimalist Distraction-Free Digital Reader (`views/reader.ejs`, `views/chapter_reader.ejs`)
- **Tabs / Subtabs:** Reader Workspace, Table of Contents drawer, Display Settings drawer, Bookmark drawer.
- **Available Actions:** Navigate Next/Previous page/chapter, adjust font size (A- / A+), switch reading themes (Light, Sepia, Dark), toggle full-screen reading mode, add bookmark, track page reading progress.
- **Modals & Drawers:** Table of Contents Drawer, Reader Font & Theme Drawer.
- **Forms & Fields:** Font size slider, line-spacing selector, theme toggle buttons.
- **Data Displayed:** Chapter Title, Book Title, Reading Progress percentage (%), Formatted text body, Chapter navigation arrows.
- **API / Backend Dependencies:** `GET /reader/:id`, `POST /api/reading-progress/update`.
- **Permission Requirements:** `studentOnly` or authenticated reader.
- **Responsive Behaviour:** Full-screen responsive viewport with tap-left / tap-right page turning on mobile screens.
- **Current UI Problems:** Reader toolbar overlays top lines of chapter text on small mobile screens.

### `STU-12`: Learning Resources & Notes Vault
- **Role:** Student
- **Navigation Category:** Learning
- **Sidebar Item:** Learning Resources (`#spnav-resources`)
- **Page Name:** Curricular Notes, Question Banks & Study Materials (`/student?module=resources`)
- **Tabs / Subtabs:** Subject Notes, Previous Year Question Papers, Formula Sheets, Teacher Handouts.
- **Available Actions:** Download PDF handout, search by subject / topic, bookmark resource.
- **Modals & Drawers:** Resource Viewer Modal.
- **Forms & Fields:** Subject filter dropdown, search input.
- **Data Displayed:** Document Title, Subject, Authoring Teacher Name, File Size, Download count, Download button.
- **API / Backend Dependencies:** `GET /student/resources`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** List view with clear file-type icons.
- **Current UI Problems:** Downloads lack immediate visual confirmation toast.

### `STU-13`: Bookmarks, Saved Reads & Wishlist
- **Role:** Student
- **Navigation Category:** Personal
- **Sidebar Item:** Bookmarks (`#spnav-saved`)
- **Page Name:** Personal Reading Bookmarks, Saved Docs & Wishlist (`/student?module=saved`)
- **Tabs / Subtabs:** Saved Books, Saved Digital Documents, Purchase Wishlist (`tab="wishlist"`).
- **Available Actions:** Open book details, remove bookmark, move wishlist item to hold reservation, export reading list.
- **Modals & Drawers:** Book Request Modal (`#bookRequestModal`).
- **Forms & Fields:** Filter tabs.
- **Data Displayed:** Book/Doc Cover, Title, Author, Date Saved, Availability status, Quick Action button.
- **API / Backend Dependencies:** `GET /student/saved`, `POST /student/wishlist/remove`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** 3-column card grid reflows to 1 column on mobile.
- **Current UI Problems:** Tab counts don't update dynamically when an item is removed.

### `STU-14`: Complete Reading History & Activity Logs
- **Role:** Student
- **Navigation Category:** Personal
- **Sidebar Item:** Reading History (`#spnav-history`)
- **Page Name:** Student Reading History & Completed Books (`/student?module=history`)
- **Tabs / Subtabs:** Physical Borrowing History, Digital Books Read, Monthly Reading Summary.
- **Available Actions:** Search past read books, rate and review completed book, re-borrow physical book.
- **Modals & Drawers:** Submit Book Review Modal (`views/submit_review.ejs`).
- **Forms & Fields:** Search input, Rating stars selector, Review text field.
- **Data Displayed:** Book Cover, Title, Author, Borrowed Date, Returned Date, Rating given, Review status.
- **API / Backend Dependencies:** `GET /student/history`, `POST /submit-review`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Timeline list view with milestone date dividers.
- **Current UI Problems:** Reviews lack edit/delete capability once submitted.

### `STU-15`: Student Publications & Creative Writing
- **Role:** Student
- **Navigation Category:** Personal
- **Sidebar Item:** My Publications (`#spnav-my-publications`)
- **Page Name:** Student Author Studio & Published Works (`/student?module=my-publications`)
- **Tabs / Subtabs:** Published Works, Drafts in Progress, Under Librarian Review.
- **Available Actions:** Write new creative story / essay / poem, edit chapter drafts, upload cover artwork, submit to librarian for campus publication.
- **Modals & Drawers:** Create Publication Modal (`views/student_publish.ejs`).
- **Forms & Fields:** Publication Title, Category, Summary, Chapter Title, Chapter Body markdown editor, Cover image upload.
- **Data Displayed:** Story Cover, Title, Status badge (`DRAFT`, `PENDING_REVIEW`, `PUBLISHED`), Views count, Reader Likes count, Editorial Comments from librarian.
- **API / Backend Dependencies:** `GET /student/my-publications`, `POST /student/publish/save`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Split-pane editor (Markdown on left, preview on right) collapses to tabbed view on mobile.
- **Current UI Problems:** Markdown editor lacks toolbar shortcuts for bold/italics/headings.

### `STU-16`: Reading Streaks, Milestones & Badges
- **Role:** Student
- **Navigation Category:** Personal
- **Sidebar Item:** Achievements (`#spnav-achievements`)
- **Page Name:** Gamified Achievements, Badges & Reading Streaks (`/student?module=achievements`)
- **Tabs / Subtabs:** Earned Badges, Available Challenges, Campus Leaderboard.
- **Available Actions:** View badge criteria, inspect reading streak progress, share achievement card.
- **Modals & Drawers:** Badge Detail Popover.
- **Forms & Fields:** None.
- **Data Displayed:** Active Reading Streak counter, Total Badges Unlocked, Badge Icons with locked/unlocked styling, Progress toward next badge (e.g. 8/10 books read).
- **API / Backend Dependencies:** `GET /student/achievements`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Responsive badge grid (5 columns desktop, 3 columns tablet, 2 columns mobile).
- **Current UI Problems:** Locked badges use harsh dark gray filters that look disabled rather than aspirational.

### `STU-17`: Academic AI Study Copilot & Tutor
- **Role:** Student
- **Navigation Category:** Account / AI
- **Sidebar Item:** AI Study Assistant (`#spnav-ai`)
- **Page Name:** Academic AI Research & Study Assistant (`views/student_ai.ejs`)
- **Tabs / Subtabs:** Book Summary Generator, Flashcard Creator, Essay Writing Feedback, Ask Catalog AI.
- **Available Actions:** Ask questions about catalog books, generate chapter summaries, quiz oneself on key concepts, clear conversation history.
- **Modals & Drawers:** None.
- **Forms & Fields:** AI Prompt textarea, Subject selector dropdown, Tone selector (Beginner, Intermediate, Advanced).
- **Data Displayed:** AI Chat messages stream, Formatted Markdown explanations, Suggested follow-up prompt pills, Token usage notice.
- **API / Backend Dependencies:** `POST /api/ai/chat`, `services/aiService.js`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Mobile chat layout with sticky bottom prompt bar.
- **Current UI Problems:** Chat input overlaps bottom mobile dock if viewport height calculation is inaccurate.

### `STU-18`: Student Notification Center
- **Role:** Student
- **Navigation Category:** Account
- **Sidebar Item:** Notifications (`#spnav-notifications`)
- **Page Name:** Campus Notices, Overdue Alerts & Hold Updates (`views/student_notifications.ejs`)
- **Tabs / Subtabs:** All Notifications, Overdue Warnings, Book Holds, Announcements.
- **Available Actions:** Mark all as read, click notification to navigate to relevant book/class, clear notification.
- **Modals & Drawers:** Student Notifications Modal (`#studentNotificationsModal`).
- **Forms & Fields:** Filter tabs.
- **Data Displayed:** Notification Icon, Title, Message body, Timestamp, Read/Unread state dot, Action link.
- **API / Backend Dependencies:** `GET /api/notifications`, `POST /api/notifications/mark-read`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** Clean list view with left status border indicator.
- **Current UI Problems:** No bulk delete action for old notifications.

### `STU-19`: Student Profile, Digital Pass & Bio
- **Role:** Student
- **Navigation Category:** Account
- **Sidebar Item:** Profile & Pass (`#spnav-profile`)
- **Page Name:** Student Profile, Account Credentials & Avatar (`views/student_profile.ejs`)
- **Tabs / Subtabs:** Profile Overview, Digital Library Card, Linked Guardian Info.
- **Available Actions:** Select SVG avatar from 36 customizable avatars, update bio, copy student UID, change password.
- **Modals & Drawers:** Change Password Modal (`#changePasswordModal`), Avatar Picker Grid Drawer.
- **Forms & Fields:** Name (read-only for students), Class & Section, Admission No, Phone, Bio textarea, Avatar selector.
- **Data Displayed:** Student Avatar, Full Name, Admission No, Class-Section, School Name, Total Books Borrowed all-time, Current Active Loans, Badges count.
- **API / Backend Dependencies:** `GET /student/profile`, `POST /student/profile/update`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** 2-column profile layout collapses to single column on mobile.
- **Current UI Problems:** Avatar selector modal has 36 SVGs that cause small render pauses on slower mobile devices.

### `STU-20`: Student Help, FAQs & Support Tickets
- **Role:** Student
- **Navigation Category:** Account
- **Sidebar Item:** Help & Support (`#spnav-help`)
- **Page Name:** Student Knowledge Base & Librarian Support (`views/student_support.ejs`)
- **Tabs / Subtabs:** Library FAQs, Submit Support Ticket, My Open Tickets.
- **Available Actions:** Search frequently asked questions, submit inquiry to librarian, check status of open ticket.
- **Modals & Drawers:** Student Help Modal (`#studentHelpModal`), Submit Ticket Modal.
- **Forms & Fields:** Ticket Subject, Category (Lost Book, Fine Dispute, App Bug, Book Request), Message textarea, Attachment upload.
- **Data Displayed:** FAQ Accordions, Ticket ID, Subject, Submitted Date, Status (`OPEN`, `RESOLVED`), Librarian Reply text.
- **API / Backend Dependencies:** `GET /student/support`, `POST /student/support/ticket/create`.
- **Permission Requirements:** `studentOnly`.
- **Responsive Behaviour:** FAQ accordions expand smoothly; tickets format as card list.
- **Current UI Problems:** Accordion arrows don't animate on expand/collapse.

---

## SECTION 5: PARENT OVERSIGHT PORTAL (`PAR-01` to `PAR-11`)

### `PAR-01`: Parent Daily Operations Dashboard
- **Role:** Parent (`role: 'parent'`)
- **Navigation Category:** Home
- **Sidebar Item:** Parent Dashboard (`data-module="dashboard"`)
- **Page Name:** Parent Ward Monitoring Hub (`/parent?module=dashboard`)
- **Tabs / Subtabs:** Daily Ward Overview, Current Borrowings, Overdue Fine Alert, Class Schedule.
- **Available Actions:** Switch between linked children, inspect child's active books, click to pay fines, review reading minutes.
- **Modals & Drawers:** Child Switcher Dropdown, Fine Payment Modal.
- **Forms & Fields:** Child selector dropdown.
- **Data Displayed:** Active Child Name, Grade & Section, Admission No, Current Books Borrowed, Total Overdue Fines (₹), Reading Minutes this week, Upcoming live class reminder.
- **API / Backend Dependencies:** `GET /parent?module=dashboard`, `views/parent.ejs`.
- **Permission Requirements:** `parentOnly` verified through `parent_student_relationships`.
- **Responsive Behaviour:** Reflows from multi-card desktop layout to single-column card stack on mobile viewports.
- **Current UI Problems:** Child selector dropdown is small on mobile touch interfaces.

### `PAR-02`: Multi-Ward Switcher & Family Profiles
- **Role:** Parent
- **Navigation Category:** My Children
- **Sidebar Item:** Child Overview (`data-module="child-overview"`)
- **Page Name:** Linked Student Wards Directory (`/parent?module=child-overview`)
- **Tabs / Subtabs:** Ward List, Add Another Child, Family Emergency Contacts.
- **Available Actions:** Switch active ward context, view individual ward credentials, request new ward linkage by entering admission number.
- **Modals & Drawers:** Link New Ward Modal.
- **Forms & Fields:** Child Admission No, Child Date of Birth verification, Relationship selector.
- **Data Displayed:** List of linked children with photo avatars, Name, Grade, School, Total Borrowed books, Pending fines.
- **API / Backend Dependencies:** `GET /parent/children`, `POST /parent/link-child`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** Card grid of child profiles with clear active indicator tag.
- **Current UI Problems:** Unlinked children prompt lacks clear instructions for contacting school admin.

### `PAR-03`: Academic & Reading Progress Pulse
- **Role:** Parent
- **Navigation Category:** My Children
- **Sidebar Item:** Progress (`data-module="academics"`)
- **Page Name:** Ward Reading Progress, Pages Read & Habit Analytics (`/parent?module=academics`)
- **Tabs / Subtabs:** Weekly Reading Log, Subject Reading Distribution, Streak Calendar.
- **Available Actions:** Filter by date range, export monthly reading progress card.
- **Modals & Drawers:** Progress Report Modal.
- **Forms & Fields:** Date range selector.
- **Data Displayed:** Pages read this month, Reading consistency streak (days), Completed books count, Comprehension score average (%).
- **API / Backend Dependencies:** `GET /parent/academics`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** Progress bars and charts scale dynamically with clean typography.
- **Current UI Problems:** Bar charts overflow horizontally on screens $< 390\text{px}$.

### `PAR-04`: Currently Borrowed Books & Due Date Radar
- **Role:** Parent
- **Navigation Category:** Library
- **Sidebar Item:** Borrowed Books & Due Dates (`data-module="borrowed"`, `data-module="due-dates"`)
- **Page Name:** Child's Physical Library Books & Overdue Tracker (`/parent?module=borrowed`)
- **Tabs / Subtabs:** Currently Issued, Overdue Fines Alert, Loan History.
- **Available Actions:** View days remaining before due date, inspect return barcode for librarian desk scan, review overdue fine calculations.
- **Modals & Drawers:** Pay Fine Online Modal.
- **Forms & Fields:** Search borrowed books.
- **Data Displayed:** Book Title, Author, Cover image, Issued Date, Due Date, Days Remaining pill (Green: $>3$ days, Yellow: $1-3$ days, Red: Overdue), Accrued Fine (₹).
- **API / Backend Dependencies:** `GET /parent/loans`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** High-contrast card list with clear due date badges.
- **Current UI Problems:** Accrued fine calculation does not explain per-day late fee policy clearly.

### `PAR-05`: Overdue Fine Payment Gateway
- **Role:** Parent
- **Navigation Category:** Library
- **Sidebar Item:** Fines & Payments (`/parent/fines`)
- **Page Name:** Institutional Library Fine Settlement Gateway (`/parent/fines`)
- **Tabs / Subtabs:** Unpaid Fines, Payment History, Receipts.
- **Available Actions:** Select unpaid fines, initiate digital payment (UPI / NetBanking / Card), download tax-compliant payment receipt.
- **Modals & Drawers:** Payment Gateway Modal (`razorpayModal` / payment iframe).
- **Forms & Fields:** Fine checkboxes, payment method radio buttons.
- **Data Displayed:** Fine ID, Book Title, Days Overdue, Rate per Day (₹5.00), Total Amount Due (₹), Paid Date, Transaction Reference ID.
- **API / Backend Dependencies:** `POST /parent/fines/pay`, `GET /parent/fines/receipt/:id`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** Mobile checkout drawer with large payment confirmation button.
- **Current UI Problems:** Receipt download button lacks visible loading spinner during PDF generation.

### `PAR-06`: Book Reservations & Requests Queue
- **Role:** Parent
- **Navigation Category:** Library
- **Sidebar Item:** Reservations (`data-module="reservations"`)
- **Page Name:** Ward Book Holds & Requisitions Queue (`/parent?module=reservations`)
- **Tabs / Subtabs:** Active Holds, Ready for Pickup, Purchase Requests.
- **Available Actions:** Track reservation queue position, cancel hold, review book suggestions made by child.
- **Modals & Drawers:** Cancel Reservation Dialog.
- **Forms & Fields:** None.
- **Data Displayed:** Book Title, Author, Request Date, Current Queue Position, Status pill, Expiry Date.
- **API / Backend Dependencies:** `GET /parent/reservations`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** Card list with clean timeline tags.
- **Current UI Problems:** Pickup instructions are not prominent when status changes to `READY_FOR_PICKUP`.

### `PAR-07`: Quizzes & Reading Assessment Scores
- **Role:** Parent
- **Navigation Category:** Learning
- **Sidebar Item:** Quizzes & Assessments (`data-module="quizzes"`)
- **Page Name:** Ward Comprehension Quizzes & Academic Scores (`/parent?module=quizzes`)
- **Tabs / Subtabs:** Recent Quiz Attempts, Mastery by Genre, Certificate Badges.
- **Available Actions:** Inspect detailed question-by-question performance, see child's comprehension accuracy, praise achievement.
- **Modals & Drawers:** Quiz Attempt Breakdown Modal.
- **Forms & Fields:** Subject filter.
- **Data Displayed:** Book Title, Quiz Score (e.g. 9/10, 90%), Pass/Fail badge, Date Attempted, Areas of Strength, Improvement Suggestions.
- **API / Backend Dependencies:** `GET /parent/quizzes`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** Score cards format as clean progress meters.
- **Current UI Problems:** Areas of improvement section uses generic placeholder copy.

### `PAR-08`: Virtual Classroom Attendance & Schedule
- **Role:** Parent
- **Navigation Category:** Learning
- **Sidebar Item:** Online Classes (`data-module="classes"`)
- **Page Name:** Live Classroom Attendance & Faculty Schedule (`/parent?module=classes`)
- **Tabs / Subtabs:** Upcoming Timetable, Attendance Record (Present / Absent), Past Class Recordings.
- **Available Actions:** View class timetable, verify whether child attended live session, play recorded class.
- **Modals & Drawers:** Class Details Drawer.
- **Forms & Fields:** Date filter.
- **Data Displayed:** Class Title, Teacher Name, Subject, Scheduled Time, Child Attendance Status (`ATTENDED`, `MISSED`, `UPCOMING`), Duration.
- **API / Backend Dependencies:** `GET /parent/classes`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** Daily agenda card view on mobile.
- **Current UI Problems:** Missed classes don't highlight in high-contrast red.

### `PAR-09`: Curricular Learning Resources Vault
- **Role:** Parent
- **Navigation Category:** Learning
- **Sidebar Item:** Learning Resources (`data-module="resources"`)
- **Page Name:** Parent-Accessible Study Materials & Handouts (`/parent?module=resources`)
- **Tabs / Subtabs:** Recommended Reading, Syllabus Guides, Study Planners.
- **Available Actions:** Download study guide PDF, recommend book to child.
- **Modals & Drawers:** Document Preview Drawer.
- **Forms & Fields:** Search input.
- **Data Displayed:** Resource Title, Grade Level, Subject, File Size, Download button.
- **API / Backend Dependencies:** `GET /parent/resources`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** Clean responsive list.
- **Current UI Problems:** Missing preview before download.

### `PAR-10`: School Circulars, Notices & Announcements
- **Role:** Parent
- **Navigation Category:** Notices & Dates
- **Sidebar Item:** School Announcements (`data-module="announcements"`)
- **Page Name:** Official Institutional Circulars & Campus Notices (`/parent?module=announcements`)
- **Tabs / Subtabs:** Academic Notices, Library Events, Holiday Schedules.
- **Available Actions:** Read official notice, download circular attachment, acknowledge reading notice.
- **Modals & Drawers:** Announcement Viewer Modal.
- **Forms & Fields:** Category filter.
- **Data Displayed:** Circular Title, Dispatch Date, Author (Principal / Head Librarian), Full text announcement, PDF attachment link.
- **API / Backend Dependencies:** `GET /parent/announcements`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** Card view with unread blue badge.
- **Current UI Problems:** Long announcements require nested scrolling inside card.

### `PAR-11`: Parent Profile & Notification Preferences
- **Role:** Parent
- **Navigation Category:** Account
- **Sidebar Item:** Parent Profile & Settings (`data-module="profile"`, `data-module="settings"`)
- **Page Name:** Parent Profile, Contact Details & SMS/Push Preferences (`/parent?module=profile`)
- **Tabs / Subtabs:** Profile Information, Alert Preferences (SMS, Push, Email), Security.
- **Available Actions:** Update phone number, toggle Overdue Alerts on/off, change password.
- **Modals & Drawers:** Change Password Dialog.
- **Forms & Fields:** Parent Name, Phone, Email, SMS Alert toggle, Overdue Fine Email toggle, Weekly Digest toggle.
- **Data Displayed:** Parent Name, Registered Phone, Linked Wards count, Notification channels status.
- **API / Backend Dependencies:** `POST /parent/settings/save`.
- **Permission Requirements:** `parentOnly`.
- **Responsive Behaviour:** Two-column settings view reflows to single column.
- **Current UI Problems:** Save button lacks dirty-state detection (always active).

---

## SECTION 6: PERSONAL USER WORKSPACE (`PER-01` to `PER-10`)

### `PER-01`: Personal Library Dashboard
- **Role:** Personal User (`role: 'personal'` or `role: 'owner'`)
- **Navigation Category:** Home
- **Sidebar Item:** Dashboard (`/personal/dashboard`)
- **Page Name:** Personal Library Operations & Reading Tracker (`views/personal_dashboard.ejs`)
- **Tabs / Subtabs:** Active Library Summary, Reading Streak Counter, Overdue Lent Books Banner, Recent Additions.
- **Available Actions:** Switch between personal library collections, add book to personal shelf, start reading timer, record friend loan.
- **Modals & Drawers:** Quick Add Book Modal, Collection Switcher Dropdown.
- **Forms & Fields:** Active collection dropdown (`locals.personal_my_libraries`).
- **Data Displayed:** Library Name, Total Personal Books, Books Read this year, Reading Streak Days counter, Overdue Lent Books count, Recent books grid.
- **API / Backend Dependencies:** `GET /personal/dashboard`, `routes/personal.js`.
- **Permission Requirements:** `personalOnly` (`school_code LIKE 'PERS_%'`).
- **Responsive Behaviour:** Dark-mode layout with responsive 4-column metric cards stacking to single column on mobile.
- **Current UI Problems:** Inconsistent dark-mode palette conflicting with Librika's light minimal SaaS design system.

### `PER-02`: Personal Books Shelf & Catalog
- **Role:** Personal User
- **Navigation Category:** Collection
- **Sidebar Item:** My Books (`/personal/books`)
- **Page Name:** Personal Bookshelf & Private Catalog (`views/personal_books.ejs`)
- **Tabs / Subtabs:** All Books, Currently Reading, Completed, To Read, Lent to Friends.
- **Available Actions:** Search personal collection, filter by reading status, edit book details, delete book, record loan to friend.
- **Modals & Drawers:** Lend Book Modal, Book Detail Modal.
- **Forms & Fields:** Search input, reading status filter dropdown, genre filter.
- **Data Displayed:** Book Cover, Title, Author, Rating, Reading Status badge (`TO_READ`, `READING`, `COMPLETED`), Lent Status badge (`LENT_OUT`).
- **API / Backend Dependencies:** `GET /personal/books`, `POST /personal/books/delete/:id`.
- **Permission Requirements:** `personalOnly`.
- **Responsive Behaviour:** Responsive visual bookshelf grid.
- **Current UI Problems:** Visual cards have thick glassmorphism borders that look outdated.

### `PER-03`: Personal Add & Edit Book Form
- **Role:** Personal User
- **Navigation Category:** Collection
- **Sidebar Item:** Add Book (`/personal/books/add`)
- **Page Name:** Personal Book Ingestion & Metadata Editor (`views/personal_book_form.ejs`)
- **Tabs / Subtabs:** Single page form with ISBN auto-fill.
- **Available Actions:** Fetch book details by ISBN, upload custom cover photo, set personal notes, assign tags/collections, rate book.
- **Modals & Drawers:** Cover Image Cropper.
- **Forms & Fields:** Title, Author, ISBN, Total Pages, Publisher, Year, Genre, Personal Rating (1-5 stars), Reading Status, Personal Notes / Review, Cover file upload.
- **Data Displayed:** Cover image preview, auto-filled fields.
- **API / Backend Dependencies:** `POST /personal/books/add`, `POST /personal/books/edit/:id`.
- **Permission Requirements:** `personalOnly`.
- **Responsive Behaviour:** Two-column editor (Cover on left, fields on right) stacks vertically on mobile.
- **Current UI Problems:** Form inputs use dark background `#0f0f15` conflicting with light theme.

### `PER-04`: Reading Session Tracker & Goal Timers
- **Role:** Personal User
- **Navigation Category:** Reading
- **Sidebar Item:** Reading Tracker (`/personal/reading`)
- **Page Name:** Reading Stopwatch, Session Logger & Page Tracker (`views/personal_reading.ejs`)
- **Tabs / Subtabs:** Active Timer Stopwatch, Session History, Annual Reading Goal.
- **Available Actions:** Select book and start live reading timer (Play / Pause / Stop), record pages read, save session with notes, update annual reading goal.
- **Modals & Drawers:** Log Manual Session Modal.
- **Forms & Fields:** Book selector dropdown, Start Page, End Page, Duration minutes, Session notes.
- **Data Displayed:** Live stopwatch clock (HH:MM:SS), Current Book cover, Pages read in session, Reading velocity (pages/hour), Total time logged this week.
- **API / Backend Dependencies:** `GET /personal/reading`, `POST /personal/reading/session/save`.
- **Permission Requirements:** `personalOnly`.
- **Responsive Behaviour:** Large stopwatch display resizes responsively on mobile.
- **Current UI Problems:** Stopping the timer doesn't automatically calculate pages read per hour.

### `PER-05`: Peer Lending & Borrowing System
- **Role:** Personal User
- **Navigation Category:** Lending
- **Sidebar Item:** Lending System (`/personal/borrowing`)
- **Page Name:** Friend Loans, Borrowed Books & Return Reminders (`views/personal_borrowing.ejs`)
- **Tabs / Subtabs:** Lent to Friends, Borrowed from Others, Loan History.
- **Available Actions:** Record new book loan to friend (Friend Name, Contact, Loan Date, Expected Return Date), send WhatsApp / SMS return reminder, mark returned.
- **Modals & Drawers:** Record Loan Modal, Return Confirmation Dialog.
- **Forms & Fields:** Book selector, Friend Name, Friend Phone / Email, Loan Date, Expected Return Date, Notes.
- **Data Displayed:** Book Title, Friend Name, Lent Date, Due Date, Overdue indicator, Return button, Remind button.
- **API / Backend Dependencies:** `GET /personal/borrowing`, `POST /personal/borrowing/lend`, `POST /personal/borrowing/return/:id`.
- **Permission Requirements:** `personalOnly`.
- **Responsive Behaviour:** Card list with prominent contact action buttons.
- **Current UI Problems:** Remind button generates raw mailto links without pre-filled message templates.

### `PER-06`: Personal Wishlist & Sourcing Radar
- **Role:** Personal User
- **Navigation Category:** Collection
- **Sidebar Item:** Wishlist (`/personal/wishlist`)
- **Page Name:** Personal Reading Wishlist & Purchase Radar (`views/personal_wishlist.ejs`)
- **Tabs / Subtabs:** Wishlist Items, Price Radar, Sourced.
- **Available Actions:** Add book to wishlist, record expected price / retailer link, mark purchased (converts to My Books).
- **Modals & Drawers:** Add to Wishlist Modal.
- **Forms & Fields:** Title, Author, ISBN, Priority (Low, Medium, High), Target Retailer URL, Notes.
- **Data Displayed:** Book Title, Author, Priority badge, External link button, Move to Bookshelf button.
- **API / Backend Dependencies:** `GET /personal/wishlist`, `POST /personal/wishlist/add`.
- **Permission Requirements:** `personalOnly`.
- **Responsive Behaviour:** Clean responsive card grid.
- **Current UI Problems:** Card actions lack tooltip labels.

### `PER-07`: Favorite Books & Curated Shelves
- **Role:** Personal User
- **Navigation Category:** Collection
- **Sidebar Item:** Favorites (`/personal/favorites`)
- **Page Name:** Curated Favorites, Top Authors & Hall of Fame (`views/personal_favorites.ejs`)
- **Tabs / Subtabs:** Favorite Titles, Favorite Authors, Favorite Genres.
- **Available Actions:** Add book to favorites, add custom shelf tag, re-order favorites.
- **Modals & Drawers:** None.
- **Forms & Fields:** None.
- **Data Displayed:** 5-star rated books grid, Favorite author cards, Top genres breakdown.
- **API / Backend Dependencies:** `GET /personal/favorites`.
- **Permission Requirements:** `personalOnly`.
- **Responsive Behaviour:** Responsive grid with gold star emblems.
- **Current UI Problems:** No export option for favorite book lists.

### `PER-08`: Multi-Library Collections & Sharing
- **Role:** Personal User
- **Navigation Category:** Collection
- **Sidebar Item:** Collections (`/personal/libraries`)
- **Page Name:** Multiple Library Collections & Family Sharing (`views/personal_libraries.ejs`)
- **Tabs / Subtabs:** My Libraries, Shared with Me, Create New Collection.
- **Available Actions:** Create additional library (e.g. "Home Study", "Office Bookshelf"), invite friend / family member to view library, manage collaborator permissions.
- **Modals & Drawers:** Create Collection Modal, Share Library Modal.
- **Forms & Fields:** Collection Name, Description, Collaborator Email, Permission level (Viewer, Editor).
- **Data Displayed:** Collection Name, Books Count, Owner Name, Collaborators list, Share status.
- **API / Backend Dependencies:** `GET /personal/libraries`, `POST /personal/libraries/create`, `POST /personal/libraries/share`.
- **Permission Requirements:** `personalOnly`.
- **Responsive Behaviour:** Collection cards with collaborator pill avatars.
- **Current UI Problems:** Revoking shared access lacks confirmation dialog.

### `PER-09`: AI Book Cover Scanner (Personal)
- **Role:** Personal User
- **Navigation Category:** Collection
- **Sidebar Item:** AI Scanner (`/personal/scan`)
- **Page Name:** Mobile Camera Book Cover & Spine Scanner (`views/personal_scanner.ejs`)
- **Tabs / Subtabs:** Camera Scanner, Image Upload.
- **Available Actions:** Capture photo of book cover or spine, trigger AI OCR extraction, review extracted metadata, add directly to personal shelf.
- **Modals & Drawers:** Scanned Review Drawer.
- **Forms & Fields:** File upload dropzone / camera feed trigger, metadata confirmation form.
- **Data Displayed:** Camera viewfinder, OCR confidence score, Extracted Title, Author, ISBN.
- **API / Backend Dependencies:** `POST /personal/scan/ocr`, `services/aiService.js`.
- **Permission Requirements:** `personalOnly`.
- **Responsive Behaviour:** Full-width camera viewfinder on mobile viewports.
- **Current UI Problems:** OCR processing on low-contrast book covers returns unhandled null fields.

### `PER-10`: Personal Settings, Plan & Quota Management
- **Role:** Personal User
- **Navigation Category:** Account
- **Sidebar Item:** Settings & Plan (`/personal/settings`)
- **Page Name:** Personal Account Settings, Backup & Plan Management (`views/personal_settings.ejs`)
- **Tabs / Subtabs:** Profile & Avatar, Active Plan & Quotas, Export Personal Data, Danger Zone.
- **Available Actions:** Update display name, upgrade personal plan (Free vs Pro Personal), export personal collection as JSON / CSV, delete account.
- **Modals & Drawers:** Upgrade Plan Modal, Delete Account Confirmation Dialog.
- **Forms & Fields:** Name, Email, Password, Notification toggles.
- **Data Displayed:** Plan badge, Books count vs plan limit (e.g., 50 books on Free), Export collection button.
- **API / Backend Dependencies:** `POST /personal/settings/update`, `GET /personal/export`.
- **Permission Requirements:** `personalOnly`.
- **Responsive Behaviour:** Stacked forms with responsive danger zone card.
- **Current UI Problems:** Export JSON button doesn't format timestamps into human-readable ISO dates.

---

## SECTION 7: DIGITAL, LIVE, AUTHENTICATION & SHARED INTERFACES (`COM-01` to `COM-11`)

### `COM-01`: Public Platform Homepage & Catalog Portal
- **Role:** Public / Unauthenticated (`/`)
- **Navigation Category:** Public Gateway
- **Sidebar Item:** N/A (Top Navigation Bar)
- **Page Name:** Librika Platform Homepage (`views/index.ejs`)
- **Tabs / Subtabs:** Hero Discovery, Featured Books, Curricular E-Libraries, Partner Institutions, Pricing Tiers.
- **Available Actions:** Search public catalog, browse featured books, filter by genre, click to register, click to login.
- **Modals & Drawers:** None.
- **Forms & Fields:** Hero search input.
- **Data Displayed:** Public platform stats (45,000+ learners, 12,500+ books, 520+ institutions), Featured books carousel, Partner school crests.
- **API / Backend Dependencies:** `GET /`, `routes/digital.js`.
- **Permission Requirements:** Publicly accessible.
- **Responsive Behaviour:** Mobile menu drawer toggles on screens $< 768\text{px}$; hero grid stacks vertically.
- **Current UI Problems:** Hero section uses dark navy gradients that don't match the `#F8FAFC` light SaaS direction.

### `COM-02`: Unified Authentication & Multi-Tenant Login Gateway
- **Role:** Public / All Roles (`/login`)
- **Navigation Category:** Authentication
- **Sidebar Item:** Login
- **Page Name:** Unified Authentication Gateway (`views/login.ejs`)
- **Tabs / Subtabs:** Institutional School Login, Personal Reader Login, Demo Access Mode.
- **Available Actions:** Select login type, enter school code, enter username/email/phone, enter password, submit login, toggle demo mode.
- **Modals & Drawers:** Forgot Password Dialog.
- **Forms & Fields:** `login_type` radio/tab (`school` vs `personal`), `school_code` input (uppercase, 5 chars), `username` input, `password` input, ReturnTo hidden field.
- **Data Displayed:** Librika brand logo, Security badge, Rate-limiting notice banner, Demo credentials helper cards.
- **API / Backend Dependencies:** `POST /login`, `controllers/authController.js`.
- **Permission Requirements:** Publicly accessible.
- **Responsive Behaviour:** Centered card elevation on desktop; full-width clean form with 44px touch targets on mobile.
- **Current UI Problems:** Tab switching between School and Personal causes a subtle layout jump.

### `COM-03`: New Account Registration Gateway
- **Role:** Public / New Users (`/register`)
- **Navigation Category:** Authentication
- **Sidebar Item:** Register
- **Page Name:** New Patron & School Enrollment Gateway (`views/register.ejs`)
- **Tabs / Subtabs:** Student / Institutional Account, Personal Reader Account.
- **Available Actions:** Select account type, enter profile details, submit registration.
- **Modals & Drawers:** Terms of Service Modal.
- **Forms & Fields:** Full Name, Phone number, Email (optional), School Code (required for institutional), Password, Confirm Password, Profile photo upload.
- **Data Displayed:** Account type selector cards, password strength meter.
- **API / Backend Dependencies:** `POST /register`, `server_new.js`.
- **Permission Requirements:** Publicly accessible.
- **Responsive Behaviour:** Responsive 2-column registration form stacks on mobile.
- **Current UI Problems:** Password strength meter lacks real-time feedback until blur event.

### `COM-04`: Multi-Step Profile Completion & Onboarding
- **Role:** Newly Registered User (`/complete-profile`)
- **Navigation Category:** Onboarding
- **Sidebar Item:** Onboarding
- **Page Name:** Student / Member Profile Completion (`views/complete_profile.ejs`)
- **Tabs / Subtabs:** Step 1: Academic Identity, Step 2: Reading Interests.
- **Available Actions:** Input admission number, select class/grade, pick 3 favorite genres, complete onboarding.
- **Modals & Drawers:** None.
- **Forms & Fields:** Name, Admission Number, Class / Grade dropdown, Section, Favorite Genres multi-select pills.
- **Data Displayed:** Onboarding step progress indicator (Step 1 of 2), Welcome message.
- **API / Backend Dependencies:** `POST /complete-profile`, `server_new.js`.
- **Permission Requirements:** Authenticated user with `profile_complete === 0`.
- **Responsive Behaviour:** Centered card layout.
- **Current UI Problems:** Back button is missing in multi-step wizard.

### `COM-05`: Digital Library Repository & Viewer
- **Role:** All Roles (`/digital-library`, `/e-library`)
- **Navigation Category:** Digital
- **Sidebar Item:** Digital Library
- **Page Name:** Campus Digital Library & PDF Repository (`views/digital_library.ejs`)
- **Tabs / Subtabs:** Featured Publications, School Textbooks, Fiction, Research Papers.
- **Available Actions:** Search digital library, filter by format (PDF, EPUB, Video), read online, download resource.
- **Modals & Drawers:** Quick View Drawer (`views/content_view.ejs`).
- **Forms & Fields:** Keyword search, Category pills.
- **Data Displayed:** Publication Cover, Title, Author, Views, Likes, Chapter count, Format badge.
- **API / Backend Dependencies:** `GET /digital-library`, `routes/digital.js`.
- **Permission Requirements:** Authenticated user.
- **Responsive Behaviour:** Responsive grid adapting across breakpoints.
- **Current UI Problems:** Category pills wrap onto 4 lines on mobile viewports.

### `COM-06`: Public Author Profile & Works
- **Role:** All Roles (`/author/:id`)
- **Navigation Category:** Digital
- **Sidebar Item:** N/A (Linked from Book Detail)
- **Page Name:** Author Bio, Published Works & Statistics (`views/author_profile.ejs`)
- **Tabs / Subtabs:** Published Titles, Author Bio, Reader Reviews.
- **Available Actions:** Browse author's books, follow author, filter by published year.
- **Modals & Drawers:** None.
- **Forms & Fields:** None.
- **Data Displayed:** Author Avatar / Photo, Full Name, Institutional Affiliation, Total Works Catalogued, Total Readers, List of book cards.
- **API / Backend Dependencies:** `GET /author/:id`, `routes/digital.js`.
- **Permission Requirements:** Public / Authenticated.
- **Responsive Behaviour:** Author header stacks avatar and bio on mobile.
- **Current UI Problems:** Banner background lacks contrast with white author name text.

### `COM-07`: Global Campus Reading Leaderboard
- **Role:** All Roles (`/leaderboard`)
- **Navigation Category:** Gamification
- **Sidebar Item:** Leaderboard
- **Page Name:** Campus Reading Champions & Streak Rankings (`views/leaderboard.ejs`)
- **Tabs / Subtabs:** All-Time Champions, This Month, Grade Rankings, Top Streaks.
- **Available Actions:** Filter by grade/class, inspect student profile card.
- **Modals & Drawers:** Student Profile Popover.
- **Forms & Fields:** Timeframe filter dropdown (Weekly, Monthly, Term, All-Time).
- **Data Displayed:** Podium top-3 cards (Gold, Silver, Bronze badges), Ranked table (Rank, Avatar, Student Name, Grade, Books Read, Streak Days, Total Score).
- **API / Backend Dependencies:** `GET /leaderboard`, `routes/digital.js`.
- **Permission Requirements:** Authenticated user.
- **Responsive Behaviour:** Podium layout stacks vertically on screens $< 640\text{px}$.
- **Current UI Problems:** Table rank numbers misalign with student avatar on narrow viewports.

### `COM-08`: Virtual Classroom Meeting Lobby
- **Role:** All Roles (`/meeting-lobby/:meetingId`)
- **Navigation Category:** Live Studio
- **Sidebar Item:** Meeting Lobby
- **Page Name:** Camera / Mic Pre-Flight Lobby (`views/meeting_lobby.ejs`)
- **Tabs / Subtabs:** Device Setup, Host Waiting Room.
- **Available Actions:** Test microphone, test webcam video feed, toggle audio/video mute before entering, enter meeting room.
- **Modals & Drawers:** Device Settings Popover.
- **Forms & Fields:** Microphone selector, Camera selector, Display Name input.
- **Data Displayed:** Live video preview mirror, Audio volume VU meter, Meeting Room Name, Host Teacher Name, Join Meeting button.
- **API / Backend Dependencies:** `GET /meeting-lobby/:meetingId`, `controllers/meetingController.js`.
- **Permission Requirements:** Authenticated student / faculty.
- **Responsive Behaviour:** Video preview resizes to fit viewport without black bars.
- **Current UI Problems:** Device permission denial doesn't display actionable browser settings instructions.

### `COM-09`: Active Live Classroom & WebRTC Session
- **Role:** All Roles (`/classroom/:roomId`)
- **Navigation Category:** Live Studio
- **Sidebar Item:** Live Session
- **Page Name:** Interactive Video Classroom & Digital Whiteboard (`views/live_classroom.ejs`)
- **Tabs / Subtabs:** Video Grid, Shared Whiteboard, Public Chat Drawer, Participants Drawer.
- **Available Actions:** Mute/unmute microphone, start/stop video, share screen, raise hand, participate in public classroom chat, leave meeting.
- **Modals & Drawers:** Chat Drawer, Participants Drawer, Whiteboard Drawer.
- **Forms & Fields:** Chat message input field.
- **Data Displayed:** Speaker video feed, Participant thumbnails, Real-time chat messages, Screen share canvas, In-meeting controls bar.
- **API / Backend Dependencies:** Socket.IO signaling on port `5001`/`5002`, JaaS WebRTC integration.
- **Permission Requirements:** Authenticated participant.
- **Responsive Behaviour:** Control bar pins to bottom safe-area; video grid dynamically scales 1x1, 2x2, or 3x3.
- **Current UI Problems:** Chat drawer completely covers video feed on mobile instead of split view.

### `COM-10`: Custom 404 Page Not Found View
- **Role:** Public / All Roles
- **Navigation Category:** Error
- **Sidebar Item:** N/A
- **Page Name:** 404 Resource Not Found (`views/404.ejs`)
- **Tabs / Subtabs:** Single error screen.
- **Available Actions:** Click "Return to Dashboard", click "Search Catalog", contact library helpdesk.
- **Modals & Drawers:** None.
- **Forms & Fields:** None.
- **Data Displayed:** Minimal 404 illustration, Error message ("The requested library resource or page could not be found"), Requested path, Helpful navigation links.
- **API / Backend Dependencies:** Express 404 catch-all middleware in `server_new.js`.
- **Permission Requirements:** Public.
- **Responsive Behaviour:** Centered layout adapting to all mobile and desktop viewports.
- **Current UI Problems:** Uses outdated color scheme; lacks back button.

### `COM-11`: Custom 500 Internal Server Error View
- **Role:** Public / All Roles
- **Navigation Category:** Error
- **Sidebar Item:** N/A
- **Page Name:** 500 Safe Error Shield (`views/500.ejs`)
- **Tabs / Subtabs:** Single error screen.
- **Available Actions:** Click "Reload Page", click "Return Home", copy Incident Reference ID.
- **Modals & Drawers:** None.
- **Forms & Fields:** None.
- **Data Displayed:** Safe error message (Zero stack trace exposure in production mode), Incident Reference ID, Support contact email.
- **API / Backend Dependencies:** Express global error handler middleware in `server_new.js`.
- **Permission Requirements:** Public.
- **Responsive Behaviour:** Centered layout.
- **Current UI Problems:** Lacks a friendly retry button that preserves query parameters.

---

## Complete Screen ID Summary Table

| Screen ID | Role | Page / Scope | Primary Navigation | Modals / Workflows |
| :--- | :--- | :--- | :--- | :--- |
| `SA-01` | Super Admin | Overview Dashboard | Overview | Server telemetry |
| `SA-02` | Super Admin | User Directory | User Management > Directory | User Edit Modal, Reset Password |
| `SA-03` | Super Admin | Roles & Permissions Matrix | User Management > Roles | Role Builder Modal |
| `SA-04` | Super Admin | Tenant Schools Management | Schools | Add School Modal, Quota Override |
| `SA-05` | Super Admin | Global Catalog Oversight | Library & Content > Books | Book Inspector, Content Moderation |
| `SA-06` | Super Admin | Digital Vault | Library & Content > Digital | Digital Content Viewer, Moderation |
| `SA-07` | Super Admin | Transactions Ledger | Library & Content > Transactions | Receipt Inspector |
| `SA-08` | Super Admin | RFID & Barcode Registry | Library & Content > RFID | Batch Tag Register Modal |
| `SA-09` | Super Admin | Categories Hierarchy | Library & Content > Categories | Add/Edit Category Modal |
| `SA-10` | Super Admin | Book Requests Queue | Library & Content > Requests | Multi-School Demand Modal |
| `SA-11` | Super Admin | Reading Goals & Badges | Library & Content > Goals | Badge Designer Modal |
| `SA-12` | Super Admin | Campus Banners & Ads | Library & Content > Ads | Create Banner Modal |
| `SA-13` | Super Admin | Broadcast Communications | Communications > Broadcast | Notification Preview Modal |
| `SA-14` | Super Admin | Scheduled Alerts | Communications > Scheduled | Edit Schedule Modal |
| `SA-15` | Super Admin | Platform Analytics | Analytics | Export Report Modal |
| `SA-16` | Super Admin | System & AI Configuration | System & AI > Settings | Test Connection Modal |
| `SA-17` | Super Admin | Security & Audit Logs | Security & Logs > Audit | IP Ban Confirmation, Log Inspector |
| `SA-18` | Super Admin | Database Backup & Rollback | Security & Logs > Backups | Trigger Snapshot, Restore Drill |
| `ADM-01` | School Admin | Operations Dashboard | Dashboard | Plan Upgrade Modal |
| `ADM-02` | School Admin | Staff Directory | Members > Staff | Add Staff Modal |
| `ADM-03` | School Admin | Student Roster & Classes | Members > Students | Add Student, CSV Import/Export |
| `ADM-04` | School Admin | Parent-Student Ward Links | Members > Parents | Link Ward Modal |
| `ADM-05` | School Admin | Lending Policies | Settings > Policies | Policy Calculator |
| `ADM-06` | School Admin | Barcode & Label Setup | Settings > Barcodes | Barcode Config Modal, Calibration |
| `ADM-07` | School Admin | Subscription & Quotas | Settings > Subscription | Plan Comparison Modal |
| `ADM-08` | School Admin | Data Hub CSV Station | Collection > Import/Export | Import Members, Export Members |
| `ADM-09` | School Admin | Classrooms & Studio Admin | Learning > Studio | Schedule Studio Modal |
| `ADM-10` | School Admin | Campus Analytics | Reports > Analytics | Export Report Modal |
| `ADM-11` | School Admin | School Audit Trail | Settings > Audit | Log Inspector |
| `ADM-12` | School Admin | School Branding & Logo | Settings > General | Logo Upload Modal |
| `LIB-01` | Librarian | Circulation Operations | Circulation > Issue | Quick Issue, Patron Lookup |
| `LIB-02` | Librarian | Return & Check-in Desk | Circulation > Return | Fine Waiver Modal, Condition Modal |
| `LIB-03` | Librarian | Master Book Catalog | Catalog > Books | Edit Book Modal, Book Inspector |
| `LIB-04` | Librarian | Add Book & AI Ingestion | Catalog > Add Book | Add Book Modal, Camera Scan |
| `LIB-05` | Librarian | Smart Barcode Scanner | Catalog > Scan Books | Live Viewfinder, Reticle HUD |
| `LIB-06` | Librarian | Copies & Inventory | Catalog > Inventory | Copy Detail Modal |
| `LIB-07` | Librarian | Advanced Barcode Printing | Catalog > Barcode Printing | Avery Layout Preset Modal |
| `LIB-08` | Librarian | Acquisitions & Purchase Orders | Catalog > Acquisitions | New PO Modal, View PO Modal |
| `LIB-09` | Librarian | Vendor Registry | Catalog > Vendors | Add Vendor Modal |
| `LIB-10` | Librarian | Reservations Queue | Requests > Reservations | Notify Patron Modal |
| `LIB-11` | Librarian | Purchase Suggestions | Requests > Book Requests | Request Decision Modal |
| `LIB-12` | Librarian | Reading Progress Telemetry | Learning > Student Progress | Progress Preview Modal, Certificate |
| `LIB-13` | Librarian | Digital Library Repo | Digital > E-Library | Upload Digital Content Modal |
| `LIB-14` | Librarian | Content Moderation Desk | Digital > Moderation | Manuscript Review Modal |
| `LIB-15` | Librarian | Virtual Studio Scheduler | Teaching > Live Studio | Schedule Class Modal |
| `LIB-16` | Librarian | Book Quiz Builder | Learning > Quizzes | Create Quiz Modal, Question Editor |
| `LIB-17` | Librarian | Circulation Audit Ledger | Reports > Circulation Logs | Receipt Inspector |
| `LIB-18` | Librarian | Help & Keyboard Shortcuts | Support > Help | Keyboard Shortcuts Modal |
| `STU-01` | Student | Student Learning Hub | Main > Home | Digital Pass Drawer, Book Details |
| `STU-02` | Student | Book Discovery Catalog | Main > Discover Books | Reserve Book Toast |
| `STU-03` | Student | Active Borrowings & Fines | Main > My Library | Renewal Request Modal |
| `STU-04` | Student | Digital Identity Pass | Topbar / Profile > Pass | Digital Pass ID Overlay |
| `STU-05` | Student | Study Zone & LMS | Main > Study Zone | Assignment Submission Drawer |
| `STU-06` | Student | Comprehension Quizzes | Learning > My Quizzes | Quiz Locked View, Quiz Attempt |
| `STU-07` | Student | Active Quiz Runner | Test Runner | Submit Confirmation Dialog |
| `STU-08` | Student | Quiz Result & Review | Test Results | Explanation Breakdown |
| `STU-09` | Student | Virtual Online Classes | Learning > Online Classes | Meeting Lobby Preview |
| `STU-10` | Student | Digital E-Library | Learning > Digital Library | Digital Content Viewer |
| `STU-11` | Student | Interactive E-Reader | Digital Reader | Table of Contents, Theme Drawer |
| `STU-12` | Student | Learning Resources Vault | Learning > Resources | Resource Viewer Modal |
| `STU-13` | Student | Bookmarks & Wishlist | Personal > Bookmarks | Book Request Modal |
| `STU-14` | Student | Reading History | Personal > History | Submit Review Modal |
| `STU-15` | Student | Student Author Studio | Personal > My Publications | Create Publication Modal |
| `STU-16` | Student | Badges & Streaks | Personal > Achievements | Badge Detail Popover |
| `STU-17` | Student | Academic AI Study Copilot | Account > AI Assistant | Streamed Chat Layout |
| `STU-18` | Student | Notification Center | Account > Notifications | Notifications Modal |
| `STU-19` | Student | Profile & Avatar Picker | Account > Profile | Change Password Modal, Avatar Drawer |
| `STU-20` | Student | Student Help & Tickets | Account > Support | Submit Ticket Modal |
| `PAR-01` | Parent | Parent Operations Hub | Home > Dashboard | Child Switcher, Pay Fine Modal |
| `PAR-02` | Parent | Multi-Ward Profiles | My Children > Overview | Link New Ward Modal |
| `PAR-03` | Parent | Ward Reading Progress | My Children > Progress | Progress Report Modal |
| `PAR-04` | Parent | Borrowed Books & Due Radar | Library > Borrowed | Pay Fine Online Modal |
| `PAR-05` | Parent | Overdue Fine Payment | Library > Fines | Payment Gateway Modal |
| `PAR-06` | Parent | Ward Book Holds Queue | Library > Reservations | Cancel Hold Dialog |
| `PAR-07` | Parent | Quizzes & Scores | Learning > Quizzes | Quiz Breakdown Modal |
| `PAR-08` | Parent | Class Attendance Schedule | Learning > Classes | Class Details Drawer |
| `PAR-09` | Parent | Study Materials Vault | Learning > Resources | Document Preview Drawer |
| `PAR-10` | Parent | School Circulars & Notices | Notices > Announcements | Announcement Viewer Modal |
| `PAR-11` | Parent | Parent Profile & Alerts | Account > Settings | Change Password Dialog |
| `PER-01` | Personal User | Personal Library Hub | Home > Dashboard | Collection Switcher Dropdown |
| `PER-02` | Personal User | Personal Bookshelf | Collection > My Books | Lend Book Modal, Book Detail |
| `PER-03` | Personal User | Add / Edit Book Form | Collection > Add Book | Cover Image Cropper |
| `PER-04` | Personal User | Reading Stopwatch & Tracker| Reading > Tracker | Log Manual Session Modal |
| `PER-05` | Personal User | Peer Lending System | Lending > Borrowing | Record Loan Modal, Return Dialog |
| `PER-06` | Personal User | Personal Wishlist | Collection > Wishlist | Add to Wishlist Modal |
| `PER-07` | Personal User | Favorite Books | Collection > Favorites | Custom Shelf Tagging |
| `PER-08` | Personal User | Collections & Sharing | Collection > Libraries | Create Collection, Share Modal |
| `PER-09` | Personal User | AI Cover Scanner | Collection > AI Scanner | Scanned Review Drawer |
| `PER-10` | Personal User | Personal Settings & Plan | Account > Settings | Upgrade Plan Modal, Delete Dialog |
| `COM-01` | Public | Platform Homepage | Public Portal | Hero Discovery |
| `COM-02` | Public / All | Unified Login Gateway | Authentication | Forgot Password Dialog |
| `COM-03` | Public / All | Registration Gateway | Authentication | Terms of Service Modal |
| `COM-04` | Public / All | Profile Onboarding | Onboarding | Multi-Step Wizard |
| `COM-05` | Public / All | Digital Library Browser | Digital Content | Quick View Drawer |
| `COM-06` | Public / All | Author Profile | Digital Content | Author Works List |
| `COM-07` | Public / All | Reading Leaderboard | Gamification | Podium & Rankings Table |
| `COM-08` | Public / All | Meeting Lobby | Live Classroom | Camera/Mic Pre-Flight Mirror |
| `COM-09` | Public / All | Active WebRTC Classroom | Live Classroom | Video Grid, Whiteboard, Chat Drawer |
| `COM-10` | Public / All | 404 Error View | System Error | Helpful Navigation Links |
| `COM-11` | Public / All | 500 Safe Error Shield | System Error | Incident Reference ID |
