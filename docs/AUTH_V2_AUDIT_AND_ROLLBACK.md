# Librika Auth v2 — Phase 1 System Audit & Rollback Plan

## 1. Rollback Baseline
- **Git Branch:** `feat/auth-v2-redefinition`
- **Base Stable Commit:** `05ccc68` (`main`)
- **Preserved Legacy Routes (100% intact):**
  - `GET/POST /login` (`controllers/authController.js`)
  - `GET/POST /register` (`server_new.js`)
  - `GET /demo-login/:role` (`controllers/authController.js`)
  - `GET/POST /complete-profile` (`server_new.js`)
  - `GET/POST /forgot-password`, `/reset-password` (`controllers/authController.js`)
  - `GET/POST /login/2fa`, `/api/2fa/*` (`controllers/authController.js`)
- **Rollback Procedure:**
  1. `git checkout main` (or `git reset --hard 05ccc68` on a clean branch)
  2. Unmount `app.use('/', require('./routes/authV2Routes'))` in `server_new.js`
  3. Existing `/login`, `/register`, and `/demo-login/:role` remain untouched and continue serving all users.

## 2. Functionality Inventory
| Feature | Current Implementation | DB Dependencies | Roles Affected | Notes / Gaps Found |
|---|---|---|---|---|
| Login | `authController.postLogin` | `users`, `schools`, `login_history`, `user_devices` | All | Supports phone/email/username/admission_no + bcrypt + banHelper + 2FA |
| Legacy Register | `server_new.js` `/register` | `users`, `schools` | `student`, `personal` | Single-page form; silently falls back unknown school_code to `DEMO01` |
| Demo Login | `authController.demoLogin` | `users` (`DEMO`/`DPS123`/`PERS_DEMO`) | `student`, `librarian`, `admin`, `teacher`, `parent`, `personal` | Works with `demo_mode = true` + `demo_banner.ejs` + Community sandbox |
| Password Reset | `authController.postForgotPassword` / `postResetPassword` | `users`, `password_resets` | All | Uses `services/mailService.js` (Gmail SMTP) |
| Subscriptions (School) | `services/subscriptionService.js` | `subscriptions`, `schools` | `student`, `librarian`, `admin` | Canonical plans: `freemium`, `goldium`, `plantinium` |
| Subscriptions (Personal) | `routes/personal.js` | `personal_libraries` | `personal` | Canonical plans: `FREE`, `BASIC`, `PRO` |
| Google OAuth | Not yet wired in `.env` | `users.google_id` | `personal` | Implemented in `authV2Routes.js` gated on `GOOGLE_CLIENT_ID`/`SECRET` |
| Biometrics (WebAuthn) | Not yet wired | `user_passkeys` (new additive table) | `student`, `personal` | Implemented via WebAuthn public-key credentials only |
