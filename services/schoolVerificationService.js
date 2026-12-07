/**
 * services/schoolVerificationService.js
 * Phase 5: Strict School Database Verification with Mandatory Exact School Code + Admission No
 * and Fuzzy Student Name Matching (never overriding mandatory exact checks).
 */
const db = require('../db');

function normalizeName(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

/**
 * Compute normalized similarity score [0..1] combining full-string Levenshtein & token overlap
 */
function computeNameSimilarity(inputName, dbName) {
  const a = normalizeName(inputName);
  const b = normalizeName(dbName);
  if (!a || !b) return 0;
  if (a === b) return 1.0;

  const maxLen = Math.max(a.length, b.length);
  const levSim = 1 - levenshtein(a, b) / maxLen;

  const tokensA = a.split(' ').filter(Boolean);
  const tokensB = b.split(' ').filter(Boolean);
  let tokenMatches = 0;
  for (const ta of tokensA) {
    if (tokensB.some(tb => tb === ta || (ta.length >= 3 && tb.length >= 3 && (1 - levenshtein(ta, tb) / Math.max(ta.length, tb.length)) >= 0.78))) {
      tokenMatches++;
    }
  }
  const tokenSim = tokensA.length > 0 ? tokenMatches / Math.max(tokensA.length, tokensB.length) : 0;

  return Math.max(levSim, (levSim * 0.55) + (tokenSim * 0.45));
}

const GENERIC_FAIL_MSG = "Your details could not be found in the school's registered student database. Please verify your School Code and Admission Number or contact your school administrator to register your details.";

/**
 * Verify a student against the school database.
 * Rules:
 *  - School Code must exist and match exactly (case-insensitive)
 *  - Admission Number (or Student ID) must match exactly within that school
 *  - Student Name is matched with fuzzy similarity (>= 0.72)
 *  - Never matches across schools, never selects ambiguous duplicates
 */
async function verifySchoolStudent({ school_name = '', school_code = '', admission_no = '', student_name = '' }) {
  const cleanCode = String(school_code || '').trim().toUpperCase();
  const cleanAdm = String(admission_no || '').trim();
  const cleanName = String(student_name || '').trim();

  if (!cleanCode || !cleanAdm || !cleanName) {
    return {
      verified: false,
      reason: 'MISSING_FIELDS',
      message: 'School Code, Admission Number, and Student Name are all required.'
    };
  }

  // Never allow Demo school codes to be used as real school registration
  if (['DEMO', 'DPS123', 'DEMO01', 'PERS_DEMO'].includes(cleanCode)) {
    return {
      verified: false,
      reason: 'DEMO_CODE_NOT_ALLOWED',
      message: 'Demo school codes are reserved for Demo Mode. Please use Demo Login to test Librika, or enter your real School Code.'
    };
  }

  // 1. Mandatory Exact School Code match
  const schoolRes = await db.query(
    'SELECT id, name, school_code FROM schools WHERE UPPER(TRIM(school_code)) = $1 LIMIT 1',
    [cleanCode]
  );
  if (!schoolRes.rows || schoolRes.rows.length === 0) {
    return { verified: false, reason: 'SCHOOL_NOT_FOUND', message: GENERIC_FAIL_MSG };
  }
  const school = schoolRes.rows[0];

  // Optional fuzzy sanity check if school_name was provided
  if (school_name && String(school_name).trim().length >= 3) {
    const sSim = computeNameSimilarity(school_name, school.name);
    if (sSim < 0.35 && !normalizeName(school.name).includes(normalizeName(school_name))) {
      // Allow abbreviation/partial match, only reject completely unrelated school names if mismatch is total
      // Still keep generic message to prevent enumeration
      return { verified: false, reason: 'SCHOOL_NAME_MISMATCH', message: GENERIC_FAIL_MSG };
    }
  }

  // 2. Mandatory Exact Admission Number match WITHIN that exact school
  const studentsRes = await db.query(
    `SELECT id, name, email, phone, role, school_code, admission_no, student_id, class, section, password, status, is_banned
     FROM users
     WHERE UPPER(TRIM(school_code)) = $1
       AND (UPPER(TRIM(COALESCE(admission_no, ''))) = $2 OR UPPER(TRIM(COALESCE(student_id, ''))) = $2)
       AND deleted_at IS NULL`,
    [cleanCode, cleanAdm.toUpperCase()]
  );

  const candidates = studentsRes.rows || [];
  if (candidates.length === 0) {
    return { verified: false, reason: 'ADMISSION_NOT_FOUND', message: GENERIC_FAIL_MSG };
  }

  // 3. Fuzzy Student Name Matching (threshold >= 0.72)
  const scored = candidates.map(c => ({
    user: c,
    similarity: computeNameSimilarity(cleanName, c.name)
  })).filter(x => x.similarity >= 0.72);

  if (scored.length === 0) {
    return { verified: false, reason: 'NAME_MISMATCH', message: GENERIC_FAIL_MSG };
  }

  if (scored.length > 1) {
    // Ambiguous duplicate records — do NOT auto-select
    return {
      verified: false,
      reason: 'AMBIGUOUS_MATCH',
      message: 'Multiple matching records were found for these details. Please contact your school administrator to verify your admission record.'
    };
  }

  const matched = scored[0].user;
  const sim = scored[0].similarity;

  // Check if account is already fully activated (has real email + password + profile_complete)
  const hasRealPassword = Boolean(matched.password && (String(matched.password).startsWith('$2a$') || String(matched.password).startsWith('$2b$')));
  const alreadyClaimed = Boolean(hasRealPassword && matched.email && matched.phone && matched.onboarding_completed);

  return {
    verified: true,
    similarity: Number(sim.toFixed(2)),
    alreadyClaimed,
    school: {
      id: school.id,
      name: school.name,
      school_code: school.school_code
    },
    student: {
      id: matched.id,
      name: matched.name,
      admission_no: matched.admission_no || matched.student_id || cleanAdm,
      class: matched.class || '',
      section: matched.section || '',
      role: matched.role || 'student',
      has_email: Boolean(matched.email),
      has_phone: Boolean(matched.phone)
    }
  };
}

module.exports = {
  normalizeName,
  computeNameSimilarity,
  verifySchoolStudent,
  GENERIC_FAIL_MSG
};
