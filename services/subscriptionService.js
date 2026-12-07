/**
 * services/subscriptionService.js
 * Central Subscription Entitlement & Plan Management Engine for Librika.
 *
 * Implements the three canonical plans:
 * 1. Freemium (Essential library management)
 * 2. Goldium (Freemium + AI, Quizzes, Studio, Reading Analytics)
 * 3. Plantinium (Goldium + Full E-Library Reader, Student Publishing & Moderation, Acquisitions, Advanced Analytics)
 */

const db = require('../db');

// Stable canonical plan identifiers
const PLAN_IDS = {
  FREEMIUM: 'freemium',
  GOLDIUM: 'goldium',
  PLANTINIUM: 'plantinium'
};

// Feature keys catalog
const FEATURES = {
  // Core Library Management (Freemium)
  CATALOG_DISCOVERY: 'catalog_discovery',
  BOOK_SCANNING: 'book_scanning',
  COPY_REGISTRATION: 'copy_registration',
  BARCODE_MANAGEMENT: 'barcode_management',
  CIRCULATION_MANAGEMENT: 'circulation_management',
  RESERVATIONS: 'reservations',
  OVERDUE_TRACKING: 'overdue_tracking',
  FINES_MANAGEMENT: 'fines_management',
  BASIC_USER_MANAGEMENT: 'basic_user_management',
  BASIC_DIGITAL_CATALOG: 'basic_digital_catalog',
  BASIC_REPORTS: 'basic_reports',
  CORE_DASHBOARD: 'core_dashboard',
  NOTIFICATIONS: 'notifications',

  // Goldium Additional Capabilities
  AI_ASSISTANT: 'ai_assistant',
  AI_COPILOT: 'ai_copilot',
  ENHANCED_METADATA_AI: 'enhanced_metadata_ai',
  READING_ANALYTICS: 'reading_analytics',
  QUIZZES: 'quizzes',
  QUIZ_ASSIGNMENTS: 'quiz_assignments',
  ONLINE_CLASSES: 'online_classes',
  LIVE_STUDIO: 'live_studio',
  ENHANCED_REPORTS: 'enhanced_reports',
  ADVANCED_PERMISSIONS: 'advanced_permissions',

  // Plantinium Additional Capabilities
  ELIBRARY_READING: 'elibrary_reading',
  DIGITAL_LENDING: 'digital_lending',
  STUDENT_PUBLISHING: 'student_publishing',
  PUBLISHING_MODERATION: 'publishing_moderation',
  ACQUISITIONS: 'acquisitions',
  BULK_BARCODE_PRINT: 'bulk_barcode_print',
  ADVANCED_ANALYTICS: 'advanced_analytics',
  ADMIN_ADVANCED: 'admin_advanced'
};

// Canonical plan definitions, pricing, limits, and included features
const PLANS = {
  [PLAN_IDS.FREEMIUM]: {
    id: PLAN_IDS.FREEMIUM,
    name: 'Freemium',
    tagline: 'Essential Library Operations & Physical Catalog Management',
    description: 'Designed for institutions establishing core library operations with full physical catalog, circulation, barcode printing, and student borrowing.',
    pricing: {
      monthly: 0,
      annual: 0,
      currency: 'INR',
      displayPrice: '₹0'
    },
    limits: {
      studentLimit: 50,
      adminLimit: 1,
      librarianLimit: 1,
      max_books: 500,
      max_digital_books: 20,
      max_file_size_mb: 27
    },
    features: [
      FEATURES.CATALOG_DISCOVERY,
      FEATURES.BOOK_SCANNING,
      FEATURES.COPY_REGISTRATION,
      FEATURES.BARCODE_MANAGEMENT,
      FEATURES.CIRCULATION_MANAGEMENT,
      FEATURES.RESERVATIONS,
      FEATURES.OVERDUE_TRACKING,
      FEATURES.FINES_MANAGEMENT,
      FEATURES.BASIC_USER_MANAGEMENT,
      FEATURES.BASIC_DIGITAL_CATALOG,
      FEATURES.BASIC_REPORTS,
      FEATURES.CORE_DASHBOARD,
      FEATURES.NOTIFICATIONS
    ]
  },
  [PLAN_IDS.GOLDIUM]: {
    id: PLAN_IDS.GOLDIUM,
    name: 'Goldium',
    tagline: 'AI Learning Tools, Reading Analytics & Interactive Quizzes',
    description: 'Enables AI study coach, live online classes, automated reading quizzes, and reading analytics to elevate academic engagement.',
    pricing: {
      monthly: 999,
      annual: 290,
      currency: 'INR',
      displayPrice: '₹999/mo'
    },
    limits: {
      studentLimit: 500,
      adminLimit: 5,
      librarianLimit: 5,
      max_books: 10000,
      max_digital_books: 500,
      max_file_size_mb: 27
    },
    features: [
      // All Freemium features
      FEATURES.CATALOG_DISCOVERY,
      FEATURES.BOOK_SCANNING,
      FEATURES.COPY_REGISTRATION,
      FEATURES.BARCODE_MANAGEMENT,
      FEATURES.CIRCULATION_MANAGEMENT,
      FEATURES.RESERVATIONS,
      FEATURES.OVERDUE_TRACKING,
      FEATURES.FINES_MANAGEMENT,
      FEATURES.BASIC_USER_MANAGEMENT,
      FEATURES.BASIC_DIGITAL_CATALOG,
      FEATURES.BASIC_REPORTS,
      FEATURES.CORE_DASHBOARD,
      FEATURES.NOTIFICATIONS,
      // Goldium specific
      FEATURES.AI_ASSISTANT,
      FEATURES.AI_COPILOT,
      FEATURES.ENHANCED_METADATA_AI,
      FEATURES.READING_ANALYTICS,
      FEATURES.QUIZZES,
      FEATURES.QUIZ_ASSIGNMENTS,
      FEATURES.ONLINE_CLASSES,
      FEATURES.LIVE_STUDIO,
      FEATURES.ENHANCED_REPORTS,
      FEATURES.ADVANCED_PERMISSIONS
    ]
  },
  [PLAN_IDS.PLANTINIUM]: {
    id: PLAN_IDS.PLANTINIUM,
    name: 'Plantinium',
    tagline: 'Complete Digital Campus, E-Library Reader & Student Publishing',
    description: 'The premier institutional tier with full PDF e-library reading, student book publishing & moderation, acquisition OCR, and enterprise analytics.',
    pricing: {
      monthly: 2999,
      annual: 990,
      currency: 'INR',
      displayPrice: '₹2,999/mo'
    },
    limits: {
      studentLimit: 999999,
      adminLimit: 999999,
      librarianLimit: 999999,
      max_books: 999999,
      max_digital_books: 999999,
      max_file_size_mb: 50
    },
    features: [
      // All Goldium & Freemium features
      FEATURES.CATALOG_DISCOVERY,
      FEATURES.BOOK_SCANNING,
      FEATURES.COPY_REGISTRATION,
      FEATURES.BARCODE_MANAGEMENT,
      FEATURES.CIRCULATION_MANAGEMENT,
      FEATURES.RESERVATIONS,
      FEATURES.OVERDUE_TRACKING,
      FEATURES.FINES_MANAGEMENT,
      FEATURES.BASIC_USER_MANAGEMENT,
      FEATURES.BASIC_DIGITAL_CATALOG,
      FEATURES.BASIC_REPORTS,
      FEATURES.CORE_DASHBOARD,
      FEATURES.NOTIFICATIONS,
      FEATURES.AI_ASSISTANT,
      FEATURES.AI_COPILOT,
      FEATURES.ENHANCED_METADATA_AI,
      FEATURES.READING_ANALYTICS,
      FEATURES.QUIZZES,
      FEATURES.QUIZ_ASSIGNMENTS,
      FEATURES.ONLINE_CLASSES,
      FEATURES.LIVE_STUDIO,
      FEATURES.ENHANCED_REPORTS,
      FEATURES.ADVANCED_PERMISSIONS,
      // Plantinium specific
      FEATURES.ELIBRARY_READING,
      FEATURES.DIGITAL_LENDING,
      FEATURES.STUDENT_PUBLISHING,
      FEATURES.PUBLISHING_MODERATION,
      FEATURES.ACQUISITIONS,
      FEATURES.BULK_BARCODE_PRINT,
      FEATURES.ADVANCED_ANALYTICS,
      FEATURES.ADMIN_ADVANCED
    ]
  }
};

/**
 * Normalizes any legacy or arbitrary plan string into a canonical plan ID
 * Implements backward-compatible grandfathering for existing schools
 */
function normalizePlanId(rawPlan) {
  if (!rawPlan) return PLAN_IDS.FREEMIUM;
  const str = String(rawPlan).trim().toLowerCase();
  
  if (str === 'plantinium' || str === 'platinum' || str === 'professional' || str === 'pro' || str === 'enterprise' || str === 'plan_pro' || str === 'plan_enterprise') {
    return PLAN_IDS.PLANTINIUM;
  }
  if (str === 'goldium' || str === 'basic' || str === 'gold' || str === 'plan_basic') {
    return PLAN_IDS.GOLDIUM;
  }
  if (str === 'freemium' || str === 'free' || str === 'plan_free') {
    return PLAN_IDS.FREEMIUM;
  }

  return PLAN_IDS.FREEMIUM;
}

/**
 * Returns minimum plan required for a given feature
 */
function getRequiredPlanForFeature(featureKey) {
  if (PLANS[PLAN_IDS.FREEMIUM].features.includes(featureKey)) {
    return PLAN_IDS.FREEMIUM;
  }
  if (PLANS[PLAN_IDS.GOLDIUM].features.includes(featureKey)) {
    return PLAN_IDS.GOLDIUM;
  }
  if (PLANS[PLAN_IDS.PLANTINIUM].features.includes(featureKey)) {
    return PLAN_IDS.PLANTINIUM;
  }
  return PLAN_IDS.PLANTINIUM;
}

let _subDbInitialized = false;
async function ensureSubscriptionTables() {
  if (_subDbInitialized) return;
  _subDbInitialized = true;
  try {
    const isSqlite = !!db.dbMain;
    const idCol = isSqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
    const intCol = isSqlite ? 'INTEGER' : 'INT';

    await db.query(`
      CREATE TABLE IF NOT EXISTS subscription_history (
        id ${idCol},
        school_code VARCHAR(50) NOT NULL,
        plan_id VARCHAR(50) NOT NULL,
        status VARCHAR(20) DEFAULT 'active',
        expiry_date TEXT,
        action VARCHAR(50) DEFAULT 'created',
        performed_by ${intCol},
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Ensure plans table has canonical rows
    for (const [pId, pDef] of Object.entries(PLANS)) {
      const check = await db.query('SELECT id FROM plans WHERE id = $1', [pId]).catch(() => ({ rows: [] }));
      if (!check.rows || check.rows.length === 0) {
        await db.query(`
          INSERT INTO plans (id, name, monthly_price, annual_price, max_students, max_books, features_json)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
        `, [
          pId,
          pDef.name,
          String(pDef.pricing.monthly),
          String(pDef.pricing.annual),
          String(pDef.limits.studentLimit),
          String(pDef.limits.max_books),
          JSON.stringify(pDef.features)
        ]).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[subscriptionService] Table initialization note:', err.message);
  }
}

/**
 * Fetches the active plan details for a school, accounting for validity & expiry
 */
async function getSchoolSubscription(schoolCode) {
  await ensureSubscriptionTables();
  if (!schoolCode || schoolCode === 'GLOBAL') {
    // Default global system scope receives Plantinium entitlements
    return {
      school_code: 'GLOBAL',
      plan_id: PLAN_IDS.PLANTINIUM,
      plan: PLANS[PLAN_IDS.PLANTINIUM],
      status: 'active',
      is_valid: true,
      expiry_date: 'Never',
      is_expired: false,
      features: PLANS[PLAN_IDS.PLANTINIUM].features,
      limits: PLANS[PLAN_IDS.PLANTINIUM].limits
    };
  }

  try {
    const res = await db.query(
      `SELECT id, name, school_code, activePlan, subscriptionStatus, expiryDate,
              studentLimit, librarianLimit, adminLimit, max_books, max_students
       FROM schools WHERE school_code = $1`,
      [schoolCode]
    );

    if (!res.rows || res.rows.length === 0) {
      // Unknown school defaults safely to Freemium
      return {
        school_code: schoolCode,
        plan_id: PLAN_IDS.FREEMIUM,
        plan: PLANS[PLAN_IDS.FREEMIUM],
        status: 'active',
        is_valid: true,
        expiry_date: 'Never',
        is_expired: false,
        features: PLANS[PLAN_IDS.FREEMIUM].features,
        limits: PLANS[PLAN_IDS.FREEMIUM].limits
      };
    }

    const school = res.rows[0];
    const canonicalPlanId = normalizePlanId(school.activeplan || school.activePlan);
    const rawStatus = (school.subscriptionstatus || school.subscriptionStatus || 'active').toLowerCase();
    const expiryDate = school.expirydate || school.expiryDate || 'Never';

    // Check expiration date
    let isExpired = false;
    if (expiryDate && expiryDate !== 'Never' && expiryDate !== 'null') {
      const exp = new Date(expiryDate);
      if (!isNaN(exp.getTime()) && exp.getTime() < Date.now()) {
        isExpired = true;
      }
    }

    // If subscription is expired or cancelled, fallback feature set is Freemium
    const effectivePlanId = (isExpired || rawStatus === 'cancelled') ? PLAN_IDS.FREEMIUM : canonicalPlanId;
    const planDef = PLANS[effectivePlanId] || PLANS[PLAN_IDS.FREEMIUM];

    return {
      school_code: school.school_code,
      school_name: school.name,
      plan_id: canonicalPlanId,
      effective_plan_id: effectivePlanId,
      plan: planDef,
      status: isExpired ? 'expired' : rawStatus,
      is_valid: !isExpired && rawStatus === 'active',
      expiry_date: expiryDate,
      is_expired: isExpired,
      features: planDef.features,
      limits: {
        studentLimit: parseInt(school.studentlimit || school.studentLimit || planDef.limits.studentLimit, 10),
        librarianLimit: parseInt(school.librarianlimit || school.librarianLimit || planDef.limits.librarianLimit, 10),
        adminLimit: parseInt(school.adminlimit || school.adminLimit || planDef.limits.adminLimit, 10),
        max_books: parseInt(school.max_books || planDef.limits.max_books, 10),
        max_digital_books: planDef.limits.max_digital_books,
        max_file_size_mb: planDef.limits.max_file_size_mb
      }
    };
  } catch (err) {
    console.error('[subscriptionService] getSchoolSubscription error:', err.message);
    return {
      school_code: schoolCode,
      plan_id: PLAN_IDS.FREEMIUM,
      plan: PLANS[PLAN_IDS.FREEMIUM],
      status: 'active',
      is_valid: true,
      expiry_date: 'Never',
      is_expired: false,
      features: PLANS[PLAN_IDS.FREEMIUM].features,
      limits: PLANS[PLAN_IDS.FREEMIUM].limits
    };
  }
}

/**
 * Checks whether a school is entitled to use a specific feature
 */
async function isFeatureEntitled(schoolCode, featureKey) {
  const sub = await module.exports.getSchoolSubscription(schoolCode);
  return sub.features.includes(featureKey);
}

/**
 * Sets or updates a school's plan safely without modifying user roles or transactional data
 */
async function updateSchoolPlan(schoolCode, newPlanId, { status = 'active', expiryDate = null, notes = '', updatedBy = null } = {}) {
  await ensureSubscriptionTables();
  const canonicalPlanId = normalizePlanId(newPlanId);
  const planDef = PLANS[canonicalPlanId];
  if (!planDef) throw new Error(`Unknown plan identifier: ${newPlanId}`);

  let expiryStr = expiryDate;
  if (!expiryStr) {
    // Default 1-year validity for paid plans, 'Never' for Freemium
    if (canonicalPlanId === PLAN_IDS.FREEMIUM) {
      expiryStr = 'Never';
    } else {
      const exp = new Date();
      exp.setFullYear(exp.getFullYear() + 1);
      expiryStr = exp.toISOString().slice(0, 10);
    }
  }

  // Update schools record
  await db.query(`
    UPDATE schools
    SET activePlan = $1,
        subscriptionStatus = $2,
        expiryDate = $3,
        studentLimit = $4,
        librarianLimit = $5,
        adminLimit = $6,
        max_books = $7
    WHERE school_code = $8
  `, [
    canonicalPlanId.toUpperCase(),
    status,
    expiryStr,
    String(planDef.limits.studentLimit),
    String(planDef.limits.librarianLimit),
    String(planDef.limits.adminLimit),
    String(planDef.limits.max_books),
    schoolCode
  ]);

  // Record audit history
  await db.query(`
    INSERT INTO subscription_history (school_code, plan_id, status, expiry_date, action, performed_by, notes)
    VALUES ($1, $2, $3, $4, 'plan_change', $5, $6)
  `, [schoolCode, canonicalPlanId, status, expiryStr, updatedBy, notes || `Changed to ${planDef.name}`]).catch(() => {});

  return await module.exports.getSchoolSubscription(schoolCode);
}

/**
 * Returns all plans with feature comparison
 */
function getAllPlans() {
  return Object.values(PLANS);
}

module.exports = {
  PLAN_IDS,
  FEATURES,
  PLANS,
  normalizePlanId,
  getRequiredPlanForFeature,
  getSchoolSubscription,
  isFeatureEntitled,
  updateSchoolPlan,
  getAllPlans,
  ensureSubscriptionTables
};
