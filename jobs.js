const cron = require('node-cron');
const cloudinary = require('cloudinary').v2;
const path = require('path');
const fs = require('fs-extra');
const https = require('https');
const db = require('./db');

const pool = { query: (text, params) => db.query(text, params) };

const hasCloudinary = !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
if (hasCloudinary) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

const UPLOADS_DIR = path.join(__dirname, 'static', 'uploads');
const DIGITAL_CONTENT_DIR = path.join(__dirname, 'static', 'digital_content');

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, (res) => {
      if (res.statusCode !== 200) {
        file.close();
        fs.removeSync(dest);
        return reject(new Error(`Download failed: ${res.statusCode}`));
      }
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(); });
    }).on('error', (err) => {
      file.close();
      fs.removeSync(dest);
      reject(err);
    });
  });
}

async function markOverdueBooks() {
  console.log('[Jobs] Checking for overdue books...');
  try {
    const result = await pool.query(
      `UPDATE transactions SET status = 'overdue'
       WHERE due_date < NOW() AND return_date IS NULL AND (status IS NULL OR status = 'issued' OR status = '')`
    );
    if (result && result.rowCount > 0) {
      console.log(`[Jobs] Marked ${result.rowCount} transaction(s) as overdue`);
    } else {
      console.log('[Jobs] No overdue transactions found');
    }
  } catch (err) {
    console.error('[Jobs] Overdue books error:', err.message);
  }
}

async function syncCloudinaryFolder(cloudFolder, localDir, label) {
  if (!hasCloudinary) {
    console.log(`[Jobs] Skipping Cloudinary sync for '${cloudFolder}' — Cloudinary not configured`);
    return;
  }
  console.log(`[Jobs] Syncing Cloudinary folder '${cloudFolder}' to ${localDir}...`);
  fs.ensureDirSync(localDir);
  try {
    let resources = [];
    let nextCursor = null;
    do {
      const opts = { type: 'upload', prefix: cloudFolder + '/', max_results: 500 };
      if (nextCursor) opts.next_cursor = nextCursor;
      const res = await cloudinary.api.resources(opts);
      resources = resources.concat(res.resources);
      nextCursor = res.next_cursor;
    } while (nextCursor);

    let downloaded = 0;
    let skipped = 0;
    for (const r of resources) {
      const fileName = r.public_id.replace(cloudFolder + '/', '');
      const ext = r.format ? '.' + r.format : '';
      const destPath = path.join(localDir, fileName + ext);
      if (fs.existsSync(destPath)) {
        skipped++;
        continue;
      }
      try {
        await downloadFile(r.secure_url, destPath);
        downloaded++;
      } catch (err) {
        console.error(`[Jobs] Failed to download ${r.secure_url}: ${err.message}`);
      }
    }
    console.log(`[Jobs] ${label}: downloaded ${downloaded}, skipped ${skipped}, total ${resources.length}`);
  } catch (err) {
    if (err.http_code === 401 || err.message.includes('api_secret')) {
      console.error(`[Jobs] Cloudinary auth failed for '${cloudFolder}' — check CLOUDINARY_API_SECRET`);
    } else {
      console.error(`[Jobs] Cloudinary sync error (${label}):`, err.message);
    }
  }
}

const notifService = require('./services/notificationService');
let appIo = null;

async function sendOverdueReminders() {
  console.log('[Jobs] Checking for overdue reminders...');
  try {
    const result = await pool.query(
      `SELECT t.id as loan_id, t.user_id, t.due_date, t.fine, t.school_code, b.title as book_title
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       WHERE t.due_date < CURRENT_TIMESTAMP AND t.return_date IS NULL`
    );
    if (!result || !result.rows || result.rows.length === 0) {
      console.log('[Jobs] No overdue loans requiring reminders');
      return;
    }

    const now = new Date();
    for (const loan of result.rows) {
      const dueDate = new Date(loan.due_date);
      const diffMs = now - dueDate;
      const daysOverdue = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));

      await notifService.notifyBookOverdue({
        io: appIo,
        borrowerId: loan.user_id,
        schoolCode: loan.school_code || 'GLOBAL',
        bookTitle: loan.book_title || 'Library Book',
        daysOverdue,
        fineAmount: loan.fine || 0,
        loanId: loan.loan_id
      }).catch(err => console.warn(`[Jobs] Failed overdue notify for loan #${loan.loan_id}:`, err.message));
    }
    console.log(`[Jobs] Processed ${result.rows.length} overdue notification(s)`);
  } catch (err) {
    console.error('[Jobs] Overdue reminders error:', err.message);
  }
}

async function sendDueTomorrowReminders() {
  console.log('[Jobs] Checking for due tomorrow reminders...');
  try {
    const now = new Date();
    const tomorrowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
    const tomorrowEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 23, 59, 59);

    const result = await pool.query(
      `SELECT t.id as loan_id, t.user_id, t.due_date, t.school_code, b.title as book_title
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       WHERE t.return_date IS NULL
         AND t.due_date >= $1 AND t.due_date <= $2`,
      [tomorrowStart.toISOString(), tomorrowEnd.toISOString()]
    );

    if (!result || !result.rows || result.rows.length === 0) {
      console.log('[Jobs] No books due tomorrow');
      return;
    }

    for (const loan of result.rows) {
      const dStr = String(loan.due_date).substring(0, 10);
      await notifService.notifyBookDueTomorrow({
        io: appIo,
        borrowerId: loan.user_id,
        schoolCode: loan.school_code || 'GLOBAL',
        bookTitle: loan.book_title || 'Library Book',
        dueDate: dStr,
        loanId: loan.loan_id
      }).catch(err => console.warn(`[Jobs] Failed due tomorrow notify for loan #${loan.loan_id}:`, err.message));
    }
    console.log(`[Jobs] Sent ${result.rows.length} due-tomorrow reminder(s)`);
  } catch (err) {
    console.error('[Jobs] Due tomorrow reminders error:', err.message);
  }
}

async function checkLiveClassesStartingSoon() {
  try {
    const result = await pool.query(
      `SELECT uid, title, scheduled_start, class_name, school_code, host_name
       FROM meetings
       WHERE (status = 'SCHEDULED' OR status = 'scheduled')`
    );

    if (!result || !result.rows || result.rows.length === 0) {
      return;
    }

    const now = Date.now();
    for (const mtg of result.rows) {
      if (!mtg.scheduled_start) continue;
      const startTime = new Date(mtg.scheduled_start).getTime();
      const diffMinutes = Math.round((startTime - now) / (1000 * 60));

      if (diffMinutes >= 11 && diffMinutes <= 16) {
        // 15-Minute Alert
        await notifService.notifyLiveClassStartingSoon({
          io: appIo,
          meetingUid: mtg.uid,
          meetingTitle: mtg.title,
          schoolCode: mtg.school_code,
          targetClass: mtg.class_name,
          minutesUntil: 15
        }).catch(() => {});
      } else if (diffMinutes >= 1 && diffMinutes <= 5) {
        // 5-Minute Alert
        await notifService.notifyLiveClassStartingSoon({
          io: appIo,
          meetingUid: mtg.uid,
          meetingTitle: mtg.title,
          schoolCode: mtg.school_code,
          targetClass: mtg.class_name,
          minutesUntil: 5
        }).catch(() => {});
      }
    }
  } catch (err) {
    // Silent in background check
  }
}

async function cleanupExpiredReservations() {
  console.log('[Jobs] Cleaning up expired reservations...');
  try {
    const result = await pool.query(
      `DELETE FROM reservations
       WHERE (status = 'Pending' OR status = 'pending') AND created_at < DATE_SUB(NOW(), INTERVAL 7 DAY)`
    );
    if (result && result.rowCount > 0) {
      console.log(`[Jobs] Deleted ${result.rowCount} expired reservation(s)`);
    } else {
      console.log('[Jobs] No expired reservations to delete');
    }
  } catch (err) {
    console.error('[Jobs] Reservation cleanup error:', err.message);
  }
}

function startJobs(ioInstance = null) {
  if (ioInstance) {
    appIo = ioInstance;
  }

  cron.schedule('0 0 * * *', () => {
    markOverdueBooks();
  });

  setTimeout(() => {
    syncCloudinaryFolder('uploads', UPLOADS_DIR, 'Book covers');
    syncCloudinaryFolder('digital_content', DIGITAL_CONTENT_DIR, 'Digital content');
  }, 2000);

  // Daily 08:30 AM — Due tomorrow notifications
  cron.schedule('30 8 * * *', () => {
    sendDueTomorrowReminders();
  });

  // Daily 09:00 AM — Overdue book reminders
  cron.schedule('0 9 * * *', () => {
    sendOverdueReminders();
  });

  // Every 5 minutes — Live class upcoming alerts (15m & 5m before start)
  cron.schedule('*/5 * * * *', () => {
    checkLiveClassesStartingSoon();
  });

  cron.schedule('0 0 * * 0', () => {
    cleanupExpiredReservations();
  });

  // Automated Encrypted Backup Scheduler (Daily 02:00 UTC)
  cron.schedule('0 2 * * *', () => {
    runScheduledBackups();
  });

  console.log('[Jobs] Scheduled background jobs initialized');
}

const backupEngine = require('./services/backupEngine');

async function runScheduledBackups() {
  try {
    const res = await pool.query(`SELECT * FROM backup_schedules WHERE enabled = 1`);
    const schedules = res.rows || [];
    for (const sched of schedules) {
      try {
        console.log(`[Jobs] Executing scheduled backup: ${sched.name} (Scope=${sched.scope || 'all_schools'}, Target=${sched.target || 'database_only'})`);
        const backupRes = await backupEngine.createEncryptedBackup({
          scope: sched.scope || 'all_schools',
          schoolCode: sched.school_code,
          target: sched.target || 'database_only',
          createdBy: `schedule:${sched.name}`
        });

        // Retention policy enforcement
        const retentionDays = sched.retention_days || 30;
        const cutoff = Date.now() - (retentionDays * 24 * 60 * 60 * 1000);
        const existing = backupEngine.listBackups();
        for (const b of existing) {
          if (new Date(b.created_at).getTime() < cutoff && b.filePath) {
            try {
              fs.unlinkSync(b.filePath);
              console.log(`[Jobs] Pruned expired backup: ${b.filename}`);
            } catch (e) {}
          }
        }

        await pool.query(
          `UPDATE backup_schedules SET last_run = NOW(), last_status = 'success', last_error = NULL WHERE id = $1`,
          [sched.id]
        ).catch(() => {});
      } catch (err) {
        console.error(`[Jobs] Backup schedule error for ${sched.name}:`, err.message);
        await pool.query(
          `UPDATE backup_schedules SET last_run = NOW(), last_status = 'error', last_error = $1 WHERE id = $2`,
          [err.message, sched.id]
        ).catch(() => {});
      }
    }
  } catch (e) {
    // Schedule query handled gracefully
  }
}

module.exports = {
  startJobs,
  runScheduledBackups,
  sendOverdueReminders,
  sendDueTomorrowReminders,
  checkLiveClassesStartingSoon,
  markOverdueBooks
};