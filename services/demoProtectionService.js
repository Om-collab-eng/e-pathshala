/**
 * Librika — Demo Data Isolation & Protection Service
 *
 * Guarantees:
 * 1. Demo data is fully isolated in dedicated demo sandbox schemas (DEMO, PERS_DEMO, DPS123).
 * 2. Zero singular relation or cross-pollination with real institutional data (e.g. VBPGZ, VBPNO, or onboarded schools).
 * 3. Permanent deletion protection: Demo schools, personas, books, and seeds can NEVER be deleted.
 */

const DEMO_SCHOOL_CODES = Object.freeze(['DEMO', 'DPS123', 'DEMO01', 'PERS_DEMO']);
const DEMO_EMAILS = Object.freeze([
  'student.demo@librika.in',
  'librarian.demo@librika.in',
  'admin.demo@librika.in',
  'teacher.demo@librika.in',
  'parent.demo@librika.in',
  'personal.demo@librika.in',
  'librarian_demo@librika.in'
]);

/**
 * Checks whether a school code belongs to the demo sandbox.
 */
function isDemoSchool(schoolCode) {
  if (!schoolCode) return false;
  const clean = String(schoolCode).trim().toUpperCase();
  return DEMO_SCHOOL_CODES.includes(clean);
}

/**
 * Checks whether a user record is a protected demo persona.
 */
function isDemoUser(user) {
  if (!user) return false;
  if (user.is_demo === 1 || user.is_demo === '1' || user.is_demo === true) return true;
  if (isDemoSchool(user.school_code)) return true;

  const email = String(user.email || '').toLowerCase().trim();
  if (DEMO_EMAILS.includes(email) || email.endsWith('@demo.librika.in')) return true;

  const phone = String(user.phone || '').trim();
  if (phone === '123' || phone === '1010' || phone === '9810109991' || phone === '9810109992' || phone === '9810109993' || phone === '9810109994') {
    return true;
  }

  const name = String(user.name || '').toLowerCase();
  if (name.includes('(demo') || name.includes('demo persona') || name.includes('demo student') || name.includes('demo librarian')) {
    return true;
  }

  return false;
}

/**
 * Checks whether a book belongs to the demo sandbox.
 */
function isDemoBook(book) {
  if (!book) return false;
  if (book.is_demo === 1 || book.is_demo === '1' || book.is_demo === true) return true;
  if (isDemoSchool(book.school_code)) return true;
  const barcode = String(book.barcode_id || book.barcode || '').toUpperCase();
  if (barcode.startsWith('DEMO-') || barcode.startsWith('DPS123-')) return true;
  return false;
}

/**
 * Rejection helper for school deletion.
 */
function assertCanDeleteSchool(schoolCode) {
  if (isDemoSchool(schoolCode)) {
    const err = new Error('Protected Demo Resource: The Demo Sandbox institution is permanent and cannot be deleted.');
    err.status = 403;
    err.code = 'DEMO_RESOURCE_PROTECTED';
    throw err;
  }
}

/**
 * Rejection helper for user deletion.
 */
function assertCanDeleteUser(user) {
  if (isDemoUser(user)) {
    const err = new Error('Protected Demo Resource: Demo sandbox personas are protected against deletion.');
    err.status = 403;
    err.code = 'DEMO_RESOURCE_PROTECTED';
    throw err;
  }
}

/**
 * Rejection helper for book deletion.
 */
function assertCanDeleteBook(book) {
  if (isDemoBook(book)) {
    const err = new Error('Protected Demo Resource: Core demo catalog books are permanent and cannot be deleted.');
    err.status = 403;
    err.code = 'DEMO_RESOURCE_PROTECTED';
    throw err;
  }
}

/**
 * Checks whether a ticket belongs to the demo sandbox.
 */
function isDemoTicket(ticket) {
  if (!ticket) return false;
  if (ticket.is_demo === 1 || ticket.is_demo === '1' || ticket.is_demo === true) return true;
  if (isDemoSchool(ticket.school_code)) return true;
  return false;
}

/**
 * Rejection helper for ticket deletion.
 */
function assertCanDeleteTicket(ticket) {
  if (isDemoTicket(ticket)) {
    const err = new Error('Protected Demo Resource: Demo support tickets are permanent and cannot be deleted.');
    err.status = 403;
    err.code = 'DEMO_RESOURCE_PROTECTED';
    throw err;
  }
}

module.exports = {
  DEMO_SCHOOL_CODES,
  DEMO_EMAILS,
  isDemoSchool,
  isDemoUser,
  isDemoBook,
  isDemoTicket,
  assertCanDeleteSchool,
  assertCanDeleteUser,
  assertCanDeleteBook,
  assertCanDeleteTicket
};
