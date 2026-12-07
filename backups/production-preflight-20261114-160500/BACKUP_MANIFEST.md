# Librika Production Preflight Backup Manifest
**Timestamp:** 2026-11-14T10:35:03.063Z  
**Backup Directory:** `/Users/omgupta/Desktop/librARY/backups/production-preflight-20261114-160500`  
**Source Commit:** `05ccc6868988531c878d2156e5070b45aaa32df0`  
**Patch File:** `release_candidate_v3.patch` (1678.8 KB)  

---

### Database Integrity & Hash
- **Database File:** `library_v3_production_preflight.db`
- **SHA-256 Checksum:** `f7ac217d5510b8bf62ede451ce673df918627a9f665625a54ac23a84f4b9ddc5`
- **File Size:** 1122304 bytes (1.07 MB)
- **PRAGMA integrity_check:** `ok`
- **WAL Consistency:** Verified (Atomic online snapshot via `VACUUM INTO`)

---

### Isolated Restore Verification Result
- **Restore Target:** `/tmp/test_preflight_restore/test_restore.db`
- **Integrity Result:** `ok`
- **Verified Entity Records:**
  - Users: 105
  - Books: 12
  - Active Loans: 1

---

### Git Working Tree Status
```
M controllers/authController.js
 M controllers/meetingController.js
 M controllers/quizController.js
 M db.js
 M db/initQuizTables.js
 M db/migrateSuperAdminRbacUserManagement.js
 M ecosystem.config.js
 M middleware/roleHome.js
 M package-lock.json
 M package.json
 M permissions.js
 M push_to_milesweb.sh
 M routes/admin.js
 M routes/apiRoutes.js
 M routes/digital.js
 M routes/liveRoutes.js
 M routes/notificationRoutes.js
 M routes/student.js
 M routes/superAdmin.js
 M server_new.js
 M services/aiService.js
 M services/bookCrawlerService.js
 M services/liveSocket.js
 M services/memberCsvService.js
 M services/pushNotificationService.js
 M services/rbacService.js
 M static/coursera-librika.css
 M static/librarian-pro.css
 M static/live-studio.css
 M static/personal.css
 M static/student.css
 M static/super_admin.css
 M test_meeting_system.js
 M tests/testUnifiedUserProfile.js
 M views/404.ejs
 M views/500.ejs
 M views/admin.ejs
 M views/base.ejs
 M views/complete_profile.ejs
 M views/digital_library.ejs
 M views/live_classroom.ejs
 M views/login.ejs
 M views/partials/student_sidebar.ejs
 M views/personal_book_form.ejs
 M views/personal_books.ejs
 M views/personal_borrowing.ejs
 M views/personal_dashboard.ejs
 M views/personal_elibrary.ejs
 M views/personal_elibrary_publish.ejs
 M views/personal_favorites.ejs
 M views/personal_libraries.ejs
 M views/personal_reading.ejs
 M views/personal_scanner.ejs
 M views/personal_settings.ejs
 M views/personal_wishlist.ejs
 M views/quiz_lock
```
