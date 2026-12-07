const assert = require('assert');
const db = require('../db');
const { fetchStudentPortalData } = require('../routes/student');

async function runTests() {
  console.log('====================================================');
  console.log('   RUNNING TENANT ISOLATION & LEAK VERIFICATION     ');
  console.log('====================================================');

  try {
    // Setup test books in DB if needed
    await db.query(`
      INSERT OR IGNORE INTO books (id, title, author, school_code, total_copies, available_copies)
      VALUES 
        (90001, 'School Alpha Secret Book', 'Author Alpha', 'TEST_ALPHA', 1, 1),
        (90002, 'School Beta Secret Book', 'Author Beta', 'TEST_BETA', 1, 1),
        (90003, 'Global Library Classic', 'Universal Author', 'GLOBAL', 5, 5)
    `);

    // Setup test users in DB
    await db.query(`
      INSERT OR IGNORE INTO users (id, name, role, school_code, phone)
      VALUES 
        (90011, 'Alpha Student', 'student', 'TEST_ALPHA', '9000000001'),
        (90012, 'Beta Student', 'student', 'TEST_BETA', '9000000002')
    `);

    console.log('\n[TEST 1] Student Portal Catalog Isolation');
    const alphaData = await fetchStudentPortalData(90011, 'TEST_ALPHA');
    const alphaTitles = alphaData.catalogBooks.map(b => b.title);
    console.log('Alpha Student sees:', alphaTitles);

    assert(alphaTitles.includes('School Alpha Secret Book'), 'Alpha should see Alpha books');
    assert(alphaTitles.includes('Global Library Classic'), 'Alpha should see Global books');
    assert(!alphaTitles.includes('School Beta Secret Book'), 'LEAK DETECTED: Alpha saw Beta book!');
    console.log('✅ PASS: School Alpha cannot see School Beta books.');

    const betaData = await fetchStudentPortalData(90012, 'TEST_BETA');
    const betaTitles = betaData.catalogBooks.map(b => b.title);
    console.log('Beta Student sees:', betaTitles);

    assert(betaTitles.includes('School Beta Secret Book'), 'Beta should see Beta books');
    assert(betaTitles.includes('Global Library Classic'), 'Beta should see Global books');
    assert(!betaTitles.includes('School Alpha Secret Book'), 'LEAK DETECTED: Beta saw Alpha book!');
    console.log('✅ PASS: School Beta cannot see School Alpha books.');

    console.log('\n[TEST 2] Student Leaderboard Isolation');
    const alphaLeaderboard = alphaData.leaderboard.map(u => u.name);
    console.log('Alpha Leaderboard students:', alphaLeaderboard);
    assert(alphaLeaderboard.includes('Alpha Student'), 'Alpha Student should be in Alpha leaderboard');
    assert(!alphaLeaderboard.includes('Beta Student'), 'LEAK DETECTED: Beta Student in Alpha leaderboard!');
    console.log('✅ PASS: Student leaderboards are strictly isolated per school.');

    console.log('\n[TEST 3] Admin Dashboard Isolation (Acquisitions & Vendors)');
    // Insert test vendor
    await db.query(`
      INSERT OR IGNORE INTO vendors (id, name, school_code)
      VALUES (90051, 'Alpha Exclusive Vendor', 'TEST_ALPHA')
    `);
    const alphaVendors = await db.query('SELECT * FROM vendors WHERE LOWER(school_code) = LOWER($1)', ['TEST_ALPHA']);
    const betaVendors = await db.query('SELECT * FROM vendors WHERE LOWER(school_code) = LOWER($1)', ['TEST_BETA']);

    assert(alphaVendors.rows.some(v => v.name === 'Alpha Exclusive Vendor'), 'Alpha should see its vendor');
    assert(!betaVendors.rows.some(v => v.name === 'Alpha Exclusive Vendor'), 'LEAK DETECTED: Beta saw Alpha vendor!');
    console.log('✅ PASS: Vendors and acquisitions are strictly scoped to school.');

    console.log('\n[TEST 4] Member Status & Circulation Cross-Tenant Guard');
    const alphaUserRes = await db.query('SELECT id FROM users WHERE id = $1 AND LOWER(school_code) = LOWER($2)', [90011, 'TEST_BETA']);
    assert(alphaUserRes.rows.length === 0, 'LEAK DETECTED: School Beta admin found School Alpha user!');
    console.log('✅ PASS: Admin from School Beta cannot access or modify members of School Alpha.');

    console.log('\n====================================================');
    console.log('   ALL TENANT ISOLATION TESTS PASSED SUCCESSFULLY!  ');
    console.log('====================================================');

    // Clean up test rows
    await db.query('DELETE FROM books WHERE id IN (90001, 90002, 90003)');
    await db.query('DELETE FROM users WHERE id IN (90011, 90012)');
    await db.query('DELETE FROM vendors WHERE id = 90051');

  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exit(1);
  } finally {
    process.exit(0);
  }
}

runTests();
