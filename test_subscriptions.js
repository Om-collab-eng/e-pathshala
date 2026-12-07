/**
 * Librika Subscription & RBAC Verification Suite
 */
const assert = require('assert');
const subscriptionService = require('./services/subscriptionService');
const { PLANS, PLAN_IDS, FEATURES } = subscriptionService;
const db = require('./db');

async function runTests() {
  console.log('====================================================');
  console.log('🧪 RUNNING LIBRIKA SUBSCRIPTION & RBAC VERIFICATION');
  console.log('====================================================\n');

  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}: ${err.message}`);
      throw err;
    }
  }

  async function testAsync(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✅ [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ❌ [FAIL] ${name}: ${err.message}`);
      throw err;
    }
  }

  // --- 1. Plan Definitions & Feature Entitlements ---
  test('Freemium has core features and excludes premium features', () => {
    const freemium = PLANS[PLAN_IDS.FREEMIUM];
    assert(freemium, 'Freemium plan exists');
    assert(freemium.features.includes(FEATURES.CATALOG_DISCOVERY), 'Freemium has catalog discovery');
    assert(freemium.features.includes(FEATURES.BOOK_SCANNING), 'Freemium has book scanning');
    assert(freemium.features.includes(FEATURES.CIRCULATION_MANAGEMENT), 'Freemium has circulation');
    assert(freemium.features.includes(FEATURES.BARCODE_MANAGEMENT), 'Freemium has barcode generation');
    assert(!freemium.features.includes(FEATURES.AI_ASSISTANT), 'Freemium must NOT have AI assistant');
    assert(!freemium.features.includes(FEATURES.AI_COPILOT), 'Freemium must NOT have AI copilot');
    assert(!freemium.features.includes(FEATURES.QUIZZES), 'Freemium must NOT have quizzes');
    assert(!freemium.features.includes(FEATURES.ELIBRARY_READING), 'Freemium must NOT have full elibrary reading');
    assert(!freemium.features.includes(FEATURES.STUDENT_PUBLISHING), 'Freemium must NOT have student publishing');
    assert(!freemium.features.includes(FEATURES.ACQUISITIONS), 'Freemium must NOT have acquisitions');
  });

  test('Goldium includes Freemium features + AI & Quizzes, excludes Plantinium features', () => {
    const goldium = PLANS[PLAN_IDS.GOLDIUM];
    assert(goldium, 'Goldium plan exists');
    assert(goldium.features.includes(FEATURES.CATALOG_DISCOVERY), 'Goldium has catalog');
    assert(goldium.features.includes(FEATURES.AI_ASSISTANT), 'Goldium has AI assistant');
    assert(goldium.features.includes(FEATURES.AI_COPILOT), 'Goldium has AI copilot');
    assert(goldium.features.includes(FEATURES.QUIZZES), 'Goldium has quizzes');
    assert(goldium.features.includes(FEATURES.LIVE_STUDIO), 'Goldium has live studio');
    assert(goldium.features.includes(FEATURES.READING_ANALYTICS), 'Goldium has reading analytics');
    assert(!goldium.features.includes(FEATURES.ELIBRARY_READING), 'Goldium must NOT have full elibrary reader');
    assert(!goldium.features.includes(FEATURES.STUDENT_PUBLISHING), 'Goldium must NOT have student publishing');
    assert(!goldium.features.includes(FEATURES.ACQUISITIONS), 'Goldium must NOT have acquisitions');
  });

  test('Plantinium includes all features', () => {
    const plant = PLANS[PLAN_IDS.PLANTINIUM];
    assert(plant, 'Plantinium plan exists');
    assert(plant.features.includes(FEATURES.CATALOG_DISCOVERY), 'Plantinium has catalog');
    assert(plant.features.includes(FEATURES.AI_ASSISTANT), 'Plantinium has AI assistant');
    assert(plant.features.includes(FEATURES.QUIZZES), 'Plantinium has quizzes');
    assert(plant.features.includes(FEATURES.ELIBRARY_READING), 'Plantinium has elibrary reader');
    assert(plant.features.includes(FEATURES.STUDENT_PUBLISHING), 'Plantinium has student publishing');
    assert(plant.features.includes(FEATURES.PUBLISHING_MODERATION), 'Plantinium has publishing moderation');
    assert(plant.features.includes(FEATURES.ACQUISITIONS), 'Plantinium has acquisitions');
    assert(plant.features.includes(FEATURES.BULK_BARCODE_PRINT), 'Plantinium has bulk barcodes');
  });

  test('Plan Normalization preserves legacy values safely', () => {
    assert.strictEqual(subscriptionService.normalizePlanId('FREE'), PLAN_IDS.FREEMIUM);
    assert.strictEqual(subscriptionService.normalizePlanId('BASIC'), PLAN_IDS.GOLDIUM);
    assert.strictEqual(subscriptionService.normalizePlanId('PROFESSIONAL'), PLAN_IDS.PLANTINIUM);
    assert.strictEqual(subscriptionService.normalizePlanId('freemium'), PLAN_IDS.FREEMIUM);
    assert.strictEqual(subscriptionService.normalizePlanId('goldium'), PLAN_IDS.GOLDIUM);
    assert.strictEqual(subscriptionService.normalizePlanId('plantinium'), PLAN_IDS.PLANTINIUM);
    assert.strictEqual(subscriptionService.normalizePlanId('UNKNOWN'), PLAN_IDS.FREEMIUM);
  });

  // --- 2. Middleware Enforcement Simulation ---
  await testAsync('Middleware blocks unentitled features and passes entitled ones', async () => {
    const { requireEntitlement } = require('./middleware/entitlementMiddleware');

    // Case A: Freemium tenant accessing acquisitions
    const freemiumReq = {
      session: { school_code: 'TEST_FREE', role: 'librarian' },
      xhr: true,
      headers: {}
    };
    // Mock subscription for TEST_FREE
    const origGetSub = subscriptionService.getSchoolSubscription;
    subscriptionService.getSchoolSubscription = async (code) => {
      if (code === 'TEST_FREE') {
        return {
          plan_id: PLAN_IDS.FREEMIUM,
          features: PLANS[PLAN_IDS.FREEMIUM].features
        };
      }
      if (code === 'TEST_GOLD') {
        return {
          plan_id: PLAN_IDS.GOLDIUM,
          features: PLANS[PLAN_IDS.GOLDIUM].features
        };
      }
      if (code === 'TEST_PLANT') {
        return {
          plan_id: PLAN_IDS.PLANTINIUM,
          features: PLANS[PLAN_IDS.PLANTINIUM].features
        };
      }
      return origGetSub(code);
    };

    let renderedView = null;
    let renderData = null;
    const resMock = {
      status(code) { blockedStatus = code; return this; },
      json(data) { blockedJson = data; },
      render(view, data) { renderedView = view; renderData = data; }
    };

    // Freemium tries to access acquisitions
    const acqMiddleware = requireEntitlement('acquisitions');
    let nextCalled = false;
    await acqMiddleware(freemiumReq, resMock, () => { nextCalled = true; });
    assert.strictEqual(nextCalled, false, 'Freemium must be blocked from acquisitions');
    assert.strictEqual(blockedStatus, 403, 'Must return HTTP 403');
    assert.strictEqual(blockedJson.code, 'PLAN_UPGRADE_REQUIRED');
    assert.strictEqual(blockedJson.required_tier, 'plantinium');

    // Goldium tries to access AI Copilot
    const goldReq = { session: { school_code: 'TEST_GOLD', role: 'librarian' } };
    let goldNext = false;
    const aiMiddleware = requireEntitlement('ai_copilot');
    await aiMiddleware(goldReq, resMock, () => { goldNext = true; });
    assert.strictEqual(goldNext, true, 'Goldium must be allowed to access ai_copilot');

    // Plantinium tries to access acquisitions
    const plantReq = { session: { school_code: 'TEST_PLANT', role: 'admin' } };
    let plantNext = false;
    await acqMiddleware(plantReq, resMock, () => { plantNext = true; });
    assert.strictEqual(plantNext, true, 'Plantinium must be allowed to access acquisitions');

    // Super Admin bypasses any plan restriction
    const superAdminReq = { session: { school_code: 'TEST_FREE', role: 'super_admin' } };
    let superAdminNext = false;
    await acqMiddleware(superAdminReq, resMock, () => { superAdminNext = true; });
    assert.strictEqual(superAdminNext, true, 'Super Admin must bypass all plan restrictions');

    // Restore
    subscriptionService.getSchoolSubscription = origGetSub;
  });

  // --- 3. Database & School Plan Assignment ---
  await testAsync('Plan assignment & audit logging update schools safely', async () => {
    // Create or check a test school in SQLite
    const testCode = 'TEST_SCH_01';
    await db.query(`
      INSERT OR REPLACE INTO schools (school_code, name, activePlan, status, due_days)
      VALUES ($1, 'Test Academy', 'FREE', 'active', 14)
    `, [testCode]);

    // Update to Goldium
    const updatedSub = await subscriptionService.updateSchoolPlan(testCode, 'goldium', {
      notes: 'Automated test suite upgrade'
    });
    assert.strictEqual(updatedSub.plan_id, 'goldium', 'Updated plan must be goldium');
    assert(updatedSub.features.includes('quizzes'), 'Goldium school has quizzes');
    assert(!updatedSub.features.includes('acquisitions'), 'Goldium school does not have acquisitions');

    // Verify school row in DB
    const schDb = await db.query('SELECT activePlan, studentLimit FROM schools WHERE school_code = $1', [testCode]);
    assert.strictEqual(schDb.rows[0].activePlan, 'GOLDIUM');

    // Verify subscription history
    const histRes = await db.query('SELECT * FROM subscription_history WHERE school_code = $1 ORDER BY id DESC LIMIT 1', [testCode]);
    assert(histRes.rows.length > 0, 'Subscription history record created');
    assert.strictEqual(histRes.rows[0].plan_id, 'goldium');

    // Clean up test school
    await db.query('DELETE FROM schools WHERE school_code = $1', [testCode]);
    await db.query('DELETE FROM subscription_history WHERE school_code = $1', [testCode]);
  });

  console.log(`\n🎉 ALL ${passed}/${total} TESTS PASSED SUCCESSFULLY!`);
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
