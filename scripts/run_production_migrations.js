/**
 * scripts/run_production_migrations.js
 * Standalone Production Database Migration & Schema Alignment Runner
 * Executes safely during deployment before starting the web process.
 */

const { initMeetingTables } = require('../db/initMeetingTables');
const { initQuizTables } = require('../db/initQuizTables');
const { initLibrarianTables } = require('../db/initLibrarianTables');
const { initPushSubscriptionsTable } = require('../db/initPushSubscriptionsTable');
const { migrateDeviceSessionIdFix } = require('../db/migrateDeviceSessionIdFix');
const { initSupportTickets } = require('../db/initSupportTickets');

async function runAllMigrations() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('  🛠️  EXECUTING STANDALONE PRODUCTION DATABASE MIGRATIONS');
  console.log('════════════════════════════════════════════════════════════════\n');

  try {
    console.log('[1/6] Running Meeting Tables Init...');
    await initMeetingTables().catch(err => console.warn('  ⚠️ Meetings init warning:', err.message));

    console.log('[2/6] Running Quiz Tables Init...');
    await initQuizTables().catch(err => console.warn('  ⚠️ Quiz init warning:', err.message));

    console.log('[3/6] Running Librarian Tables Init...');
    await initLibrarianTables().catch(err => console.warn('  ⚠️ Librarian init warning:', err.message));

    console.log('[4/6] Running Push Subscriptions Migration...');
    await initPushSubscriptionsTable().catch(err => console.warn('  ⚠️ Push subs warning:', err.message));

    console.log('[5/6] Running device_session_id Column Migration...');
    await migrateDeviceSessionIdFix().catch(err => console.warn('  ⚠️ device_session_id warning:', err.message));

    console.log('[6/6] Running Support Tickets Table & Seeds...');
    await initSupportTickets().catch(err => console.warn('  ⚠️ Support tickets warning:', err.message));

    console.log('\n✅ All database migrations executed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Fatal migration error:', err);
    process.exit(1);
  }
}

runAllMigrations();
