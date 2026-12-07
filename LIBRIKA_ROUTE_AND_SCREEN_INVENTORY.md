# LIBRIKA — MASTER ROUTE & SCREEN INVENTORY
**Comprehensive Catalog of Application Endpoints, Roles & Screens**

*Generated: November 14, 2026 · Total Endpoints: 457*

---

## Summary of Application Modules

| Category | Endpoint Count |
| :--- | :--- |
| **1. Authentication, Registration & Public Gateway** | 9 |
| **2. Super Admin Multi-Tenant Operations** | 0 |
| **3. School Admin & Institutional Management** | 0 |
| **4. Librarian Circulation & Physical Asset Lifecycle** | 10 |
| **5. Student Learning, Digital Library & Gamification** | 5 |
| **6. Parent Monitoring & Ward Oversight** | 0 |
| **7. Personal Library & Independent Reader** | 0 |
| **8. Live Classrooms & Video Meetings (JaaS WebRTC)** | 56 |
| **9. Digital Content, E-Books & Publishing Engine** | 12 |
| **10. Book Quizzes & Verifications** | 13 |
| **11. Data Hub (CSV Import/Export)** | 0 |
| **12. Subscriptions, Invoicing & Billing** | 4 |
| **13. Core & Shared System APIs** | 348 |
| **TOTAL DISCOVERED ENDPOINTS** | **457** |

---

## 1. Authentication, Registration & Public Gateway (9 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | UI View Screen | Authentication, |
| `GET` | `/login` | UI View Screen | Authentication, |
| `POST` | `/login` | REST API / Mutation | Authentication, |
| `GET` | `/login-history` | UI View Screen | Authentication, |
| `GET` | `/logout` | UI View Screen | Authentication, |
| `GET` | `/register` | UI View Screen | Authentication, |
| `POST` | `/register` | REST API / Mutation | Authentication, |
| `POST` | `/register-session` | REST API / Mutation | Authentication, |
| `POST` | `/verify-payment` | REST API / Mutation | Authentication, |

---

## 2. Super Admin Multi-Tenant Operations (0 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |

---

## 3. School Admin & Institutional Management (0 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |

---

## 4. Librarian Circulation & Physical Asset Lifecycle (10 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |
| `GET` | `/acquisitions` | UI View Screen | Librarian |
| `POST` | `/acquisitions/complete` | REST API / Mutation | Librarian |
| `POST` | `/acquisitions/delete/:id` | REST API / Mutation | Librarian |
| `GET` | `/acquisitions/get/:id` | UI View Screen | Librarian |
| `GET` | `/acquisitions/isbn-lookup` | UI View Screen | Librarian |
| `POST` | `/acquisitions/ocr` | REST API / Mutation | Librarian |
| `GET` | `/catalog` | UI View Screen | Librarian |
| `POST` | `/catalog/:id/reserve` | REST API / Mutation | Librarian |
| `GET` | `/catalog/search` | UI View Screen | Librarian |
| `GET` | `/circulation` | UI View Screen | Librarian |

---

## 5. Student Learning, Digital Library & Gamification (5 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |
| `GET` | `/student-progress` | UI View Screen | Student |
| `POST` | `/student/add` | REST API / Mutation | Student |
| `GET` | `/student/courses` | UI View Screen | Student |
| `GET` | `/student/live-classes` | UI View Screen | Student |
| `GET` | `/student/studio/meeting/:id` | UI View Screen | Student |

---

## 6. Parent Monitoring & Ward Oversight (0 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |

---

## 7. Personal Library & Independent Reader (0 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |

---

## 8. Live Classrooms & Video Meetings (JaaS WebRTC) (56 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/live-stats` | REST API / Mutation | Live |
| `POST` | `/api/meetings` | REST API / Mutation | Live |
| `GET` | `/api/meetings` | REST API / Mutation | Live |
| `GET` | `/api/meetings/:uid` | REST API / Mutation | Live |
| `PATCH` | `/api/meetings/:uid` | REST API / Mutation | Live |
| `PUT` | `/api/meetings/:uid` | REST API / Mutation | Live |
| `DELETE` | `/api/meetings/:uid` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/approve/:userId` | REST API / Mutation | Live |
| `GET` | `/api/meetings/:uid/attendance` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/cancel` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/end` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/heartbeat` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/invite` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/join` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/join-request` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/leave` | REST API / Mutation | Live |
| `GET` | `/api/meetings/:uid/recordings` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/recordings` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/reject/:userId` | REST API / Mutation | Live |
| `POST` | `/api/meetings/:uid/start` | REST API / Mutation | Live |
| `GET` | `/api/meetings/calendar` | REST API / Mutation | Live |
| `GET` | `/api/meetings/student/:studentId/attendance` | REST API / Mutation | Live |
| `GET` | `/api/studio/meetings` | REST API / Mutation | Live |
| `POST` | `/api/studio/meetings` | REST API / Mutation | Live |
| `GET` | `/api/studio/meetings/:id` | REST API / Mutation | Live |
| `DELETE` | `/api/studio/meetings/:id` | REST API / Mutation | Live |
| `POST` | `/api/studio/meetings/:id/attendance/join` | REST API / Mutation | Live |
| `POST` | `/api/studio/meetings/:id/attendance/leave` | REST API / Mutation | Live |
| `POST` | `/api/studio/meetings/:id/end` | REST API / Mutation | Live |
| `POST` | `/api/studio/meetings/:id/start` | REST API / Mutation | Live |
| `GET` | `/api/studio/sessions` | REST API / Mutation | Live |
| `POST` | `/api/studio/sessions` | REST API / Mutation | Live |
| `GET` | `/api/studio/sessions/:id` | REST API / Mutation | Live |
| `PATCH` | `/api/studio/sessions/:id` | REST API / Mutation | Live |
| `DELETE` | `/api/studio/sessions/:id` | REST API / Mutation | Live |
| `POST` | `/api/studio/sessions/:id/cancel` | REST API / Mutation | Live |
| `POST` | `/api/studio/sessions/:id/end` | REST API / Mutation | Live |
| `POST` | `/api/studio/sessions/:id/heartbeat` | REST API / Mutation | Live |
| `POST` | `/api/studio/sessions/:id/join` | REST API / Mutation | Live |
| `POST` | `/api/studio/sessions/:id/leave` | REST API / Mutation | Live |
| `POST` | `/api/studio/sessions/:id/start` | REST API / Mutation | Live |
| `POST` | `/api/studio/sessions/:id/update` | REST API / Mutation | Live |
| `GET` | `/live-classes` | UI View Screen | Live |
| `GET` | `/live/:meetingId` | UI View Screen | Live |
| `GET` | `/studio` | UI View Screen | Live |
| `GET` | `/studio/calendar` | UI View Screen | Live |
| `POST` | `/studio/courses` | REST API / Mutation | Live |
| `GET` | `/studio/courses/:id` | UI View Screen | Live |
| `POST` | `/studio/courses/:id` | REST API / Mutation | Live |
| `POST` | `/studio/courses/:id/lessons` | REST API / Mutation | Live |
| `POST` | `/studio/courses/:id/modules` | REST API / Mutation | Live |
| `GET` | `/studio/courses/new` | UI View Screen | Live |
| `GET` | `/studio/live/:meetingId` | UI View Screen | Live |
| `GET` | `/studio/meeting/:id` | UI View Screen | Live |
| `POST` | `/studio/sessions/schedule` | REST API / Mutation | Live |
| `GET` | `/teacher/studio/meeting/:id` | UI View Screen | Live |

---

## 9. Digital Content, E-Books & Publishing Engine (12 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |
| `GET` | `/author/:authorId` | UI View Screen | Digital |
| `GET` | `/digital-content` | UI View Screen | Digital |
| `GET` | `/digital-content-list` | UI View Screen | Digital |
| `POST` | `/digital-content/:id/approve` | REST API / Mutation | Digital |
| `POST` | `/digital-content/:id/delete` | REST API / Mutation | Digital |
| `POST` | `/digital-content/:id/edit` | REST API / Mutation | Digital |
| `POST` | `/digital-content/:id/feature` | REST API / Mutation | Digital |
| `POST` | `/digital-content/:id/reject` | REST API / Mutation | Digital |
| `POST` | `/digital-content/create` | REST API / Mutation | Digital |
| `GET` | `/e-library` | UI View Screen | Digital |
| `GET` | `/e-library/read/:id` | UI View Screen | Digital |
| `GET` | `/e-library/read/:id,/digital/read/:id` | UI View Screen | Digital |

---

## 10. Book Quizzes & Verifications (13 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |
| `GET` | `/admin/api/quiz-settings` | REST API / Mutation | Book |
| `POST` | `/admin/api/quiz-settings` | REST API / Mutation | Book |
| `POST` | `/admin/api/quizzes/:id/override` | REST API / Mutation | Book |
| `POST` | `/admin/api/quizzes/generate-ai` | REST API / Mutation | Book |
| `GET` | `/admin/api/quizzes/list` | REST API / Mutation | Book |
| `POST` | `/admin/api/quizzes/save` | REST API / Mutation | Book |
| `POST` | `/api/quizzes/:id/submit` | REST API / Mutation | Book |
| `GET` | `/api/quizzes/student` | REST API / Mutation | Book |
| `GET` | `/chapter/:chapterId/quiz` | UI View Screen | Book |
| `POST` | `/chapter/:chapterId/quiz` | REST API / Mutation | Book |
| `POST` | `/learn/quiz/:id/attempt` | REST API / Mutation | Book |
| `GET` | `/quizzes/:id/results/:attemptId` | UI View Screen | Book |
| `GET` | `/quizzes/:id/take` | UI View Screen | Book |

---

## 11. Data Hub (CSV Import/Export) (0 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |

---

## 12. Subscriptions, Invoicing & Billing (4 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/schools/:code/change-plan` | REST API / Mutation | Subscriptions, |
| `GET` | `/api/subscriptions/matrix` | REST API / Mutation | Subscriptions, |
| `GET` | `/invoice/:id` | UI View Screen | Subscriptions, |
| `POST` | `/settings/update_plan` | REST API / Mutation | Subscriptions, |

---

## 13. Core & Shared System APIs (348 Endpoints)

| Method | Route Path | Type | Target Scope |
| :--- | :--- | :--- | :--- |
| `GET` | `/achievements` | UI View Screen | Core |
| `POST` | `/add-school` | REST API / Mutation | Core |
| `GET` | `/ads-data` | UI View Screen | Core |
| `POST` | `/ads/create` | REST API / Mutation | Core |
| `POST` | `/ads/delete/:id` | REST API / Mutation | Core |
| `POST` | `/ads/edit/:id` | REST API / Mutation | Core |
| `POST` | `/ads/toggle/:id` | REST API / Mutation | Core |
| `GET` | `/ai` | UI View Screen | Core |
| `GET` | `/ai,/ai-chat` | UI View Screen | Core |
| `POST` | `/ai/chat` | REST API / Mutation | Core |
| `GET` | `/analytics` | UI View Screen | Core |
| `GET` | `/api/ads` | REST API / Mutation | Core |
| `POST` | `/api/ads/:id/click,/api/elibrary/advertisements/:id/click` | REST API / Mutation | Core |
| `POST` | `/api/ai/chat` | REST API / Mutation | Core |
| `POST` | `/api/approval/acquisition/:id/:action` | REST API / Mutation | Core |
| `POST` | `/api/approval/activity/:id/:action` | REST API / Mutation | Core |
| `POST` | `/api/approval/report-card/:id/:action` | REST API / Mutation | Core |
| `POST` | `/api/approval/request/:id/:action` | REST API / Mutation | Core |
| `GET` | `/api/assignments` | REST API / Mutation | Core |
| `GET` | `/api/audit/recent-users` | REST API / Mutation | Core |
| `GET` | `/api/barcode/:code` | REST API / Mutation | Core |
| `GET` | `/api/barcodes/pdf` | REST API / Mutation | Core |
| `POST` | `/api/book-ai-chat` | REST API / Mutation | Core |
| `POST` | `/api/book-analyzer-test/run` | REST API / Mutation | Core |
| `GET` | `/api/book/:id` | REST API / Mutation | Core |
| `GET` | `/api/books/:id` | REST API / Mutation | Core |
| `POST` | `/api/books/:id/edit` | REST API / Mutation | Core |
| `POST` | `/api/books/:id/quick-copies` | REST API / Mutation | Core |
| `POST` | `/api/books/batch-register` | REST API / Mutation | Core |
| `GET` | `/api/books/lookup` | REST API / Mutation | Core |
| `GET` | `/api/books/next-id` | REST API / Mutation | Core |
| `POST` | `/api/books/ocr-text` | REST API / Mutation | Core |
| `_ALL` | `/api/books/search-online` | REST API / Mutation | Core |
| `POST` | `/api/books/smart-scan` | REST API / Mutation | Core |
| `GET` | `/api/catalog` | REST API / Mutation | Core |
| `POST` | `/api/chapter/save-progress` | REST API / Mutation | Core |
| `POST` | `/api/circulation/issue` | REST API / Mutation | Core |
| `_ALL` | `/api/circulation/lookup-book` | REST API / Mutation | Core |
| `_ALL` | `/api/circulation/lookup-member` | REST API / Mutation | Core |
| `POST` | `/api/circulation/renew` | REST API / Mutation | Core |
| `POST` | `/api/circulation/return` | REST API / Mutation | Core |
| `_ALL` | `/api/circulation/search-books` | REST API / Mutation | Core |
| `_ALL` | `/api/circulation/search-students` | REST API / Mutation | Core |
| `GET` | `/api/circulation/settings` | REST API / Mutation | Core |
| `POST` | `/api/circulation/settings` | REST API / Mutation | Core |
| `_ALL` | `/api/circulation/student-active-loans` | REST API / Mutation | Core |
| `GET` | `/api/copy/lookup/:barcode` | REST API / Mutation | Core |
| `POST` | `/api/copy/update` | REST API / Mutation | Core |
| `POST` | `/api/devices/revoke/:id` | REST API / Mutation | Core |
| `POST` | `/api/downloads/remove/:id` | REST API / Mutation | Core |
| `GET` | `/api/elibrary/advertisements` | REST API / Mutation | Core |
| `POST` | `/api/events` | REST API / Mutation | Core |
| `POST` | `/api/events/remove/:id` | REST API / Mutation | Core |
| `POST` | `/api/favorite/:type/:id` | REST API / Mutation | Core |
| `POST` | `/api/goal` | REST API / Mutation | Core |
| `POST` | `/api/log-error,/log-error` | REST API / Mutation | Core |
| `GET` | `/api/member/:id` | REST API / Mutation | Core |
| `POST` | `/api/member/:id/toggle-status` | REST API / Mutation | Core |
| `POST` | `/api/member/:id/update` | REST API / Mutation | Core |
| `GET` | `/api/members/export` | REST API / Mutation | Core |
| `GET` | `/api/members/import/:batchId/error-report` | REST API / Mutation | Core |
| `POST` | `/api/members/import/commit` | REST API / Mutation | Core |
| `POST` | `/api/members/import/preview` | REST API / Mutation | Core |
| `GET` | `/api/members/template` | REST API / Mutation | Core |
| `GET` | `/api/non-acquisition-books` | REST API / Mutation | Core |
| `GET` | `/api/notifications/poll` | REST API / Mutation | Core |
| `POST` | `/api/notifications/read` | REST API / Mutation | Core |
| `GET` | `/api/permissions` | REST API / Mutation | Core |
| `POST` | `/api/profile/update` | REST API / Mutation | Core |
| `GET` | `/api/progress-preview/:id` | REST API / Mutation | Core |
| `POST` | `/api/publication-delete/:pubId` | REST API / Mutation | Core |
| `POST` | `/api/publish-finalize/:pubId` | REST API / Mutation | Core |
| `GET` | `/api/quotes/random` | REST API / Mutation | Core |
| `POST` | `/api/report` | REST API / Mutation | Core |
| `POST` | `/api/reservation/:id/approve` | REST API / Mutation | Core |
| `POST` | `/api/reservation/:id/reject` | REST API / Mutation | Core |
| `POST` | `/api/review/:id/approve` | REST API / Mutation | Core |
| `POST` | `/api/review/:id/reject` | REST API / Mutation | Core |
| `GET` | `/api/roles` | REST API / Mutation | Core |
| `GET` | `/api/roles/:id` | REST API / Mutation | Core |
| `POST` | `/api/roles/:id/clone` | REST API / Mutation | Core |
| `POST` | `/api/roles/:id/delete` | REST API / Mutation | Core |
| `POST` | `/api/roles/:id/edit` | REST API / Mutation | Core |
| `POST` | `/api/roles/:id/toggle-status` | REST API / Mutation | Core |
| `POST` | `/api/roles/create` | REST API / Mutation | Core |
| `POST` | `/api/save-progress` | REST API / Mutation | Core |
| `POST` | `/api/school/class/create` | REST API / Mutation | Core |
| `POST` | `/api/school/event/create` | REST API / Mutation | Core |
| `POST` | `/api/settings` | REST API / Mutation | Core |
| `GET` | `/api/settings/barcode` | REST API / Mutation | Core |
| `POST` | `/api/settings/barcode` | REST API / Mutation | Core |
| `GET` | `/api/student-progress` | REST API / Mutation | Core |
| `GET` | `/api/students/search` | REST API / Mutation | Core |
| `POST` | `/api/submit-review` | REST API / Mutation | Core |
| `POST` | `/api/toggle-bookmark` | REST API / Mutation | Core |
| `POST` | `/api/track-download` | REST API / Mutation | Core |
| `POST` | `/api/webhooks/jaas` | REST API / Mutation | Core |
| `POST` | `/api/wishlist/:bookId` | REST API / Mutation | Core |
| `GET` | `/assignments` | UI View Screen | Core |
| `GET` | `/assignments/:id` | UI View Screen | Core |
| `POST` | `/assignments/:id/submit` | REST API / Mutation | Core |
| `GET` | `/audit-logs` | UI View Screen | Core |
| `GET` | `/audit-logs/:id` | UI View Screen | Core |
| `GET` | `/audit-logs/advanced` | UI View Screen | Core |
| `GET` | `/backup-schedules` | UI View Screen | Core |
| `POST` | `/backup-schedules/:id/delete` | REST API / Mutation | Core |
| `POST` | `/backup-schedules/:id/edit` | REST API / Mutation | Core |
| `POST` | `/backup-schedules/create` | REST API / Mutation | Core |
| `GET` | `/backups` | UI View Screen | Core |
| `GET` | `/backups/export` | UI View Screen | Core |
| `GET` | `/book-analyzer-test` | UI View Screen | Core |
| `GET` | `/book-requests` | UI View Screen | Core |
| `POST` | `/book-requests/:id/delete` | REST API / Mutation | Core |
| `POST` | `/book-requests/:id/edit` | REST API / Mutation | Core |
| `POST` | `/book/add,/books/add` | REST API / Mutation | Core |
| `GET` | `/bookmarks` | UI View Screen | Core |
| `GET` | `/books` | UI View Screen | Core |
| `POST` | `/books/:id/archive` | REST API / Mutation | Core |
| `POST` | `/books/:id/delete` | REST API / Mutation | Core |
| `POST` | `/books/:id/edit` | REST API / Mutation | Core |
| `POST` | `/books/:id/restore` | REST API / Mutation | Core |
| `POST` | `/books/:id/toggle-ban` | REST API / Mutation | Core |
| `GET` | `/books/add` | UI View Screen | Core |
| `POST` | `/books/add` | REST API / Mutation | Core |
| `POST` | `/books/archive/:id` | REST API / Mutation | Core |
| `POST` | `/books/bulk-upload` | REST API / Mutation | Core |
| `POST` | `/books/create` | REST API / Mutation | Core |
| `POST` | `/books/delete/:id` | REST API / Mutation | Core |
| `GET` | `/books/edit/:id` | UI View Screen | Core |
| `POST` | `/books/edit/:id` | REST API / Mutation | Core |
| `POST` | `/books/restore/:id` | REST API / Mutation | Core |
| `GET` | `/borrowing` | UI View Screen | Core |
| `POST` | `/borrowing/lend` | REST API / Mutation | Core |
| `POST` | `/borrowing/return/:id` | REST API / Mutation | Core |
| `GET` | `/borrowings` | UI View Screen | Core |
| `POST` | `/borrowings/:id/renew` | REST API / Mutation | Core |
| `GET` | `/browse` | UI View Screen | Core |
| `GET` | `/calendar` | UI View Screen | Core |
| `POST` | `/cancel` | REST API / Mutation | Core |
| `GET` | `/categories` | UI View Screen | Core |
| `POST` | `/categories/create` | REST API / Mutation | Core |
| `POST` | `/categories/delete` | REST API / Mutation | Core |
| `POST` | `/categories/rename` | REST API / Mutation | Core |
| `GET` | `/chapter/:chapterId` | UI View Screen | Core |
| `POST` | `/chat` | REST API / Mutation | Core |
| `POST` | `/chat-action` | REST API / Mutation | Core |
| `GET` | `/complete-profile` | UI View Screen | Core |
| `POST` | `/complete-profile` | REST API / Mutation | Core |
| `GET` | `/content/:id` | UI View Screen | Core |
| `POST` | `/courses/:id/enroll` | REST API / Mutation | Core |
| `GET` | `/courses/:id/learn` | UI View Screen | Core |
| `POST` | `/create-order` | REST API / Mutation | Core |
| `GET` | `/dashboard` | UI View Screen | Core |
| `POST` | `/delete-school/:code` | REST API / Mutation | Core |
| `GET` | `/demo-mode` | UI View Screen | Core |
| `GET` | `/devices` | UI View Screen | Core |
| `POST` | `/devices/:sid/revoke` | REST API / Mutation | Core |
| `GET` | `/downloads` | UI View Screen | Core |
| `GET` | `/edit-school/:code` | UI View Screen | Core |
| `POST` | `/edit-school/:code` | REST API / Mutation | Core |
| `GET` | `/elibrary` | UI View Screen | Core |
| `POST` | `/elibrary/delete/:id` | REST API / Mutation | Core |
| `GET` | `/elibrary/publish` | UI View Screen | Core |
| `POST` | `/elibrary/publish` | REST API / Mutation | Core |
| `GET` | `/exit-demo` | UI View Screen | Core |
| `GET` | `/export-report` | UI View Screen | Core |
| `GET` | `/export/:module` | UI View Screen | Core |
| `GET` | `/export/advertisements` | UI View Screen | Core |
| `GET` | `/export/ai-search-usage` | UI View Screen | Core |
| `GET` | `/export/books` | UI View Screen | Core |
| `GET` | `/export/books,/export-books` | UI View Screen | Core |
| `GET` | `/export/community-uploads` | UI View Screen | Core |
| `GET` | `/export/digital-usage` | UI View Screen | Core |
| `GET` | `/export/fines` | UI View Screen | Core |
| `GET` | `/export/global-usage` | UI View Screen | Core |
| `GET` | `/export/librarians` | UI View Screen | Core |
| `GET` | `/export/librarians,/export-librarians` | UI View Screen | Core |
| `GET` | `/export/reading-stats` | UI View Screen | Core |
| `GET` | `/export/schools` | UI View Screen | Core |
| `GET` | `/export/schools,/export-schools` | UI View Screen | Core |
| `GET` | `/export/students` | UI View Screen | Core |
| `GET` | `/export/students,/export-students` | UI View Screen | Core |
| `GET` | `/export/teachers` | UI View Screen | Core |
| `GET` | `/export/transactions` | UI View Screen | Core |
| `GET` | `/export/transactions,/export-transactions,/export-circulation` | UI View Screen | Core |
| `GET` | `/export/users` | UI View Screen | Core |
| `GET` | `/favorites` | UI View Screen | Core |
| `POST` | `/favorites/add` | REST API / Mutation | Core |
| `POST` | `/favorites/delete/:id` | REST API / Mutation | Core |
| `POST` | `/favorites/toggle` | REST API / Mutation | Core |
| `GET` | `/global-content` | UI View Screen | Core |
| `POST` | `/global-content/add` | REST API / Mutation | Core |
| `POST` | `/global-content/remove/:id` | REST API / Mutation | Core |
| `GET` | `/goals` | UI View Screen | Core |
| `GET` | `/history` | UI View Screen | Core |
| `GET` | `/home` | UI View Screen | Core |
| `POST` | `/impersonate/exit` | REST API / Mutation | Core |
| `POST` | `/import/:module` | REST API / Mutation | Core |
| `GET` | `/ip-allowlist` | UI View Screen | Core |
| `POST` | `/ip-allowlist/:id/delete` | REST API / Mutation | Core |
| `POST` | `/ip-allowlist/:id/edit` | REST API / Mutation | Core |
| `POST` | `/ip-allowlist/:id/toggle` | REST API / Mutation | Core |
| `POST` | `/ip-allowlist/create` | REST API / Mutation | Core |
| `GET` | `/issued-books` | UI View Screen | Core |
| `POST` | `/issued-books/:id/delete` | REST API / Mutation | Core |
| `POST` | `/issued-books/:id/edit` | REST API / Mutation | Core |
| `GET` | `/join/:token` | UI View Screen | Core |
| `GET` | `/leaderboard` | UI View Screen | Core |
| `GET` | `/learn` | UI View Screen | Core |
| `POST` | `/learn/assignment/:id/submit` | REST API / Mutation | Core |
| `POST` | `/libra/chat` | REST API / Mutation | Core |
| `GET` | `/libra/suggestions` | UI View Screen | Core |
| `GET` | `/libraries` | UI View Screen | Core |
| `POST` | `/libraries/create` | REST API / Mutation | Core |
| `POST` | `/libraries/delete/:id` | REST API / Mutation | Core |
| `POST` | `/libraries/rename/:id` | REST API / Mutation | Core |
| `POST` | `/libraries/revoke/:id` | REST API / Mutation | Core |
| `POST` | `/libraries/share` | REST API / Mutation | Core |
| `GET` | `/libraries/switch/:id` | UI View Screen | Core |
| `POST` | `/maintenance/backup` | REST API / Mutation | Core |
| `GET` | `/maintenance/backups` | UI View Screen | Core |
| `POST` | `/maintenance/cache/clear` | REST API / Mutation | Core |
| `GET` | `/maintenance/diagnostics` | UI View Screen | Core |
| `GET` | `/maintenance/export/:entity` | UI View Screen | Core |
| `POST` | `/maintenance/storage/cleanup` | REST API / Mutation | Core |
| `POST` | `/maintenance/storage/cleanup-purge` | REST API / Mutation | Core |
| `POST` | `/master-login` | REST API / Mutation | Core |
| `GET` | `/meet/:uid` | UI View Screen | Core |
| `GET` | `/meet/:uid/classroom` | UI View Screen | Core |
| `GET` | `/members` | UI View Screen | Core |
| `GET` | `/mobile/books` | UI View Screen | Core |
| `GET` | `/mobile/borrowings` | UI View Screen | Core |
| `GET` | `/mobile/dashboard` | UI View Screen | Core |
| `POST` | `/mobile/reserve` | REST API / Mutation | Core |
| `GET` | `/my-library` | UI View Screen | Core |
| `GET` | `/my-publications` | UI View Screen | Core |
| `GET` | `/notifications` | UI View Screen | Core |
| `GET` | `/notifications/poll` | UI View Screen | Core |
| `POST` | `/notifications/read-all` | REST API / Mutation | Core |
| `POST` | `/notifications/read-all,/api/notifications/read-all` | REST API / Mutation | Core |
| `POST` | `/notifications/schedule` | REST API / Mutation | Core |
| `GET` | `/notifications/scheduled` | UI View Screen | Core |
| `POST` | `/notifications/scheduled/:id/cancel` | REST API / Mutation | Core |
| `POST` | `/notifications/scheduled/:id/delete` | REST API / Mutation | Core |
| `GET` | `/notifications/status` | UI View Screen | Core |
| `POST` | `/notify` | REST API / Mutation | Core |
| `POST` | `/ocr-extract` | REST API / Mutation | Core |
| `GET` | `/pdf-proxy/:contentId` | UI View Screen | Core |
| `POST` | `/presence/heartbeat` | REST API / Mutation | Core |
| `POST` | `/presence/offline` | REST API / Mutation | Core |
| `GET` | `/presence/online-users` | UI View Screen | Core |
| `GET` | `/profile` | UI View Screen | Core |
| `POST` | `/profile/update` | REST API / Mutation | Core |
| `GET` | `/publish` | UI View Screen | Core |
| `POST` | `/publish` | REST API / Mutation | Core |
| `POST` | `/push-subscribe` | REST API / Mutation | Core |
| `POST` | `/push-unsubscribe` | REST API / Mutation | Core |
| `GET` | `/read/:id,/digital-library/read/:id,/e-library/read/:id` | UI View Screen | Core |
| `GET` | `/reading` | UI View Screen | Core |
| `GET` | `/reading-goals` | UI View Screen | Core |
| `POST` | `/reading-goals/:id/delete` | REST API / Mutation | Core |
| `POST` | `/reading-goals/:id/edit` | REST API / Mutation | Core |
| `POST` | `/reading-goals/create` | REST API / Mutation | Core |
| `POST` | `/reading/add` | REST API / Mutation | Core |
| `POST` | `/reading/update` | REST API / Mutation | Core |
| `GET` | `/requests` | UI View Screen | Core |
| `POST` | `/requests` | REST API / Mutation | Core |
| `POST` | `/requests/:id/cancel` | REST API / Mutation | Core |
| `GET` | `/rfid` | UI View Screen | Core |
| `POST` | `/rfid/:id/delete` | REST API / Mutation | Core |
| `POST` | `/rfid/:id/edit` | REST API / Mutation | Core |
| `POST` | `/rfid/create` | REST API / Mutation | Core |
| `POST` | `/rfid/scan/:tag` | REST API / Mutation | Core |
| `GET` | `/role-permissions` | UI View Screen | Core |
| `POST` | `/role-permissions` | REST API / Mutation | Core |
| `GET` | `/saved` | UI View Screen | Core |
| `POST` | `/saved/books/:id/toggle` | REST API / Mutation | Core |
| `POST` | `/saved/documents/:id/toggle` | REST API / Mutation | Core |
| `POST` | `/saved/requests` | REST API / Mutation | Core |
| `POST` | `/saved/wishlist/:id/toggle` | REST API / Mutation | Core |
| `GET` | `/saves` | UI View Screen | Core |
| `GET` | `/saves,/wishlist` | UI View Screen | Core |
| `GET` | `/scan` | UI View Screen | Core |
| `POST` | `/scan-ocr-text` | REST API / Mutation | Core |
| `GET` | `/schools` | UI View Screen | Core |
| `POST` | `/schools/:code/toggle-status` | REST API / Mutation | Core |
| `POST` | `/schools/create` | REST API / Mutation | Core |
| `GET` | `/security` | UI View Screen | Core |
| `POST` | `/security/2fa` | REST API / Mutation | Core |
| `POST` | `/security/logout-all` | REST API / Mutation | Core |
| `POST` | `/security/password` | REST API / Mutation | Core |
| `GET` | `/settings` | UI View Screen | Core |
| `POST` | `/settings` | REST API / Mutation | Core |
| `GET` | `/settings/grouped` | UI View Screen | Core |
| `POST` | `/settings/grouped` | REST API / Mutation | Core |
| `POST` | `/settings/update` | REST API / Mutation | Core |
| `GET` | `/static/avatars/:file,/avatars/:file` | UI View Screen | Core |
| `POST` | `/stripe-checkout` | REST API / Mutation | Core |
| `POST` | `/stripe-webhook` | REST API / Mutation | Core |
| `GET` | `/support` | UI View Screen | Core |
| `POST` | `/support/ticket` | REST API / Mutation | Core |
| `GET` | `/sw.js` | UI View Screen | Core |
| `GET` | `/system-health` | UI View Screen | Core |
| `GET` | `/template/:module` | UI View Screen | Core |
| `POST` | `/test` | REST API / Mutation | Core |
| `POST` | `/toggle-maintenance` | REST API / Mutation | Core |
| `GET` | `/transactions` | UI View Screen | Core |
| `GET` | `/two-factor/list` | UI View Screen | Core |
| `POST` | `/upload-zip/:bookId` | REST API / Mutation | Core |
| `GET` | `/user/:id/profile,/users/:id/profile` | UI View Screen | Core |
| `POST` | `/user/avatar` | REST API / Mutation | Core |
| `POST` | `/user/upload-picture` | REST API / Mutation | Core |
| `GET` | `/users` | UI View Screen | Core |
| `GET` | `/users-by-role/:role` | UI View Screen | Core |
| `GET` | `/users/:id/2fa` | UI View Screen | Core |
| `POST` | `/users/:id/2fa/disable` | REST API / Mutation | Core |
| `POST` | `/users/:id/avatar` | REST API / Mutation | Core |
| `POST` | `/users/:id/change-role` | REST API / Mutation | Core |
| `POST` | `/users/:id/delete` | REST API / Mutation | Core |
| `POST` | `/users/:id/force-logout` | REST API / Mutation | Core |
| `POST` | `/users/:id/impersonate` | REST API / Mutation | Core |
| `GET` | `/users/:id/profile` | UI View Screen | Core |
| `POST` | `/users/:id/profile` | REST API / Mutation | Core |
| `POST` | `/users/:id/reset-password` | REST API / Mutation | Core |
| `POST` | `/users/:id/restore` | REST API / Mutation | Core |
| `POST` | `/users/:id/status` | REST API / Mutation | Core |
| `POST` | `/users/:id/toggle-ban` | REST API / Mutation | Core |
| `POST` | `/users/:id/transfer-school` | REST API / Mutation | Core |
| `POST` | `/users/:id/upload-picture` | REST API / Mutation | Core |
| `POST` | `/users/bulk-action` | REST API / Mutation | Core |
| `POST` | `/users/bulk-assign-role` | REST API / Mutation | Core |
| `POST` | `/users/bulk-school` | REST API / Mutation | Core |
| `POST` | `/users/bulk-status` | REST API / Mutation | Core |
| `POST` | `/users/create` | REST API / Mutation | Core |
| `POST` | `/users/delete-by-school` | REST API / Mutation | Core |
| `GET` | `/users/export-csv` | UI View Screen | Core |
| `POST` | `/users/import` | REST API / Mutation | Core |
| `POST` | `/users/import-csv-confirm` | REST API / Mutation | Core |
| `POST` | `/users/import-csv-validate` | REST API / Mutation | Core |
| `POST` | `/v1/auth/login` | REST API / Mutation | Core |
| `POST` | `/v1/devices/register` | REST API / Mutation | Core |
| `POST` | `/v1/devices/unregister` | REST API / Mutation | Core |
| `POST` | `/v1/notifications/send-test` | REST API / Mutation | Core |
| `GET` | `/vapid-public-key` | UI View Screen | Core |
| `GET` | `/wishlist` | UI View Screen | Core |
| `POST` | `/wishlist/add` | REST API / Mutation | Core |
| `POST` | `/wishlist/buy/:id` | REST API / Mutation | Core |
| `POST` | `/wishlist/delete/:id` | REST API / Mutation | Core |

---

