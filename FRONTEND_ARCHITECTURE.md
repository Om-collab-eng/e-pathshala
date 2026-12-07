# Librika Frontend Architecture & Modernization Report
**Document:** `FRONTEND_ARCHITECTURE.md`  
**Phase:** Phase 4: UI Architecture, Performance & Complete UX Modernization  
**Platform:** Librika EdTech & E-Library (`/Users/omgupta/Desktop/librARY`)  
**Date:** November 13, 2026

---

## 1. Architectural Diagnosis & Layout Engine Resolution

### 1.1 Dual Layout Engine Conflict Resolved
- **Problem Identified:** `server_new.js` previously loaded both `ejsMate` (`app.engine('ejs', ejsMate)`) and `express-ejs-layouts` (`app.use(expressLayouts)`). Both packages attempted to intercept Express template rendering:
  - `ejsMate` natively supports `<%- layout("base") %>`, dynamic `<% block('head') %>`, and `<%- body %>`.
  - `express-ejs-layouts` attempted to wrap the entire rendered output in a secondary layout, causing layout duplication and rendering instability.
- **Architectural Resolution:**
  - Removed `express-ejs-layouts` from `server_new.js`.
  - Unified all views on `ejsMate` as the single authoritative layout engine.
  - Linked `views/404.ejs` and `views/500.ejs` to `views/base.ejs`.
  - Connected the global Express error handlers to render full-fidelity branded HTML for browser requests and structured JSON for `/api/*` endpoints.

---

## 2. Reusable Modular Component Architecture
To transition Librika away from 600KB+ monolithic files, the following modular partials were authored in `views/partials/`:

| Component | Path | Responsibility |
|---|---|---|
| `Unified Topbar` | `views/partials/unified_topbar.ejs` | Global sticky header, universal search bar with `⌘K` shortcut, theme toggle, notification bell with unread badge, role badge, user profile avatar and dropdown. |
| `Unified Sidebar` | `views/partials/unified_sidebar.ejs` | Role-aware responsive drawer supporting Super Admin (9 modules), School Admin & Librarian (Circulation, Catalog, Members, POs, Live Studio), Student (Home, Bookshelf, Quizzes, Goals, Live), Parent (Ward Overview, Attendance, Loans), and Personal User. |
| `Stat Card` | `views/partials/stat_card.ejs` | Modular KPI card supporting icon badge, metric value, uppercase micro-label, percentage trend indicators, and theme-aware colors. |
| `Empty State` | `views/partials/empty_state.ejs` | Standardized empty state illustration, heading, descriptive copy, and primary action button. |
| `Loading Skeleton` | `views/partials/loading_state.ejs` | Smooth pulsing CSS gradient skeleton loaders for asynchronous cards and data tables. |
| `Pagination` | `views/partials/pagination.ejs` | Universal accessible page navigator preserving search query params and active page states. |
| `Accessible Modal` | `views/partials/modal.ejs` | Keyboard-accessible modal dialog shell with backdrop blur, smooth pop animation, header, scrollable body, and footer buttons. |

---

## 3. Unified Design System (`static/librika-design-system.css`)
- **Tokens Established:**
  - Color Tokens: Primary (`#0056D2`), Primary Hover (`#0041A3`), Primary Light (`#E8F0FE`), Accent (`#6366F1`), Surface (`#FFFFFF`), Surface Alt (`#F8FAFC`), Text Primary (`#0F172A`), Text Secondary (`#475569`), Text Muted (`#94A3B8`), Status (`#10B981`, `#F59E0B`, `#EF4444`, `#0284C7`).
  - Spacing & Radius: 4px base scale (`--lib-space-1` to `--lib-space-12`), border radii (`--lib-radius-xs` to `--lib-radius-pill`).
  - Touch Target Standard: `--lib-touch-min: 44px;` across all buttons and inputs.
- **Component Classes:**
  - `.lib-btn`, `.lib-btn-primary`, `.lib-btn-secondary`, `.lib-btn-danger`, `.lib-btn-sm`, `.lib-btn-lg`
  - `.lib-card`, `.lib-card-interactive`, `.lib-card-header`, `.lib-card-body`, `.lib-card-footer`
  - `.lib-stat-card`, `.lib-stat-icon-wrapper`, `.lib-stat-value`, `.lib-stat-label`
  - `.lib-table-container`, `.lib-table` (horizontal scroll wrapper prevents mobile clipping)
  - `.lib-grid`, `.lib-grid-2`, `.lib-grid-3`, `.lib-grid-4` (collapses gracefully on mobile & tablet)

---

## 4. Role-Specific UX Alignments

1. **Super Admin (`views/super_admin_dashboard.ejs`):**
   - High-density enterprise control center.
   - Modules: Overview, User Accounts, Institutions/Schools, Master Catalog, Subscriptions & Tiers, System Health, Global Audit Logs, Security & RBAC, Database Backups.
2. **School Admin & Librarian (`views/admin.ejs`):**
   - Streamlined circulation desk (Checkout, Check-in, Overdue Fines).
   - Rapid Barcode scanner & Avery label printing.
   - Catalog management, physical inventory, member CSV import/export.
   - Live Studio classes, Quizzes, and Circulation Analytics.
3. **Student Portal (`views/student.ejs`):**
   - Educational gamification: reader score, reading streaks, badges.
   - Discovery catalog, personal bookshelf, digital reader.
   - Chapter quizzes with instant grading feedback.
   - Live video classroom integration.
4. **Parent Portal (`views/parent.ejs`):**
   - Single unified screen to track student attendance in live classes.
   - Real-time visibility into borrowed books, due dates, and reading progress.
5. **Personal User (`views/personal_dashboard.ejs`):**
   - Personal bookshelf, private reading goals, wishlist, and digital documents.

---

## 5. Mobile & Capacitor Compatibility
- Tested against Capacitor wrapper constraints:
  - Fixed-position elements observe `safe-area-inset-top` and `safe-area-inset-bottom`.
  - All button and form inputs maintain minimum 44px tap targets.
  - Table containers utilize `-webkit-overflow-scrolling: touch` with horizontal panning to prevent layout distortion.
  - Sidebar automatically converts to a smooth sliding mobile drawer with touch backdrop.

---

## 6. Verification & Test Suite Results
- Created `tests/test_phase4_frontend.js` (6/6 PASS).
- Executed entire 8-suite regression battery: **59/59 tests passing with 0 failures**.
