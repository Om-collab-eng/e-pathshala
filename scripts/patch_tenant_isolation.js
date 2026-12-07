const fs = require('fs');
const path = require('path');

function replaceInFile(filePath, search, replacement) {
  const fullPath = path.resolve(filePath);
  if (!fs.existsSync(fullPath)) {
    console.error(`File not found: ${filePath}`);
    return false;
  }
  let content = fs.readFileSync(fullPath, 'utf8');
  if (!content.includes(search)) {
    console.warn(`[WARN] Pattern not found in ${filePath}:`, search.slice(0, 80));
    return false;
  }
  content = content.replace(search, replacement);
  fs.writeFileSync(fullPath, content, 'utf8');
  console.log(`[OK] Successfully updated ${filePath}`);
  return true;
}

console.log('--- Starting Tenant Isolation Leak Fixes ---');

// 1. controllers/authController.js
replaceInFile(
  'controllers/authController.js',
  "AND (LOWER(school_code) = LOWER($2) OR role = 'super_admin' OR role = 'superadmin' OR school_code = 'GLOBAL' OR school_code IS NULL)",
  "AND (LOWER(school_code) = LOWER($2) OR role = 'super_admin' OR role = 'superadmin' OR school_code = 'GLOBAL')"
);

replaceInFile(
  'controllers/authController.js',
  `          // Also match demo passwords for demo/master admin accounts
          if (!match) {`,
  `          // Also match demo passwords for demo/master admin accounts (active in non-production only)
          const allowDemoLogins = (process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_LOGINS === 'true');
          if (!match && allowDemoLogins) {`
);

replaceInFile(
  'controllers/authController.js',
  `    // 2. Demo fallback if user not yet matched and not a suspended user
    if (!user) {`,
  `    // 2. Demo fallback if user not yet matched and demo logins are allowed
    const allowDemoLogins = (process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_LOGINS === 'true');
    if (!user && allowDemoLogins) {`
);

// 2. routes/student.js
replaceInFile(
  'routes/student.js',
  "WHERE (LOWER(b.school_code) = LOWER($2) OR b.school_code = 'GLOBAL' OR b.school_code = 'DPS123' OR b.school_code IS NULL OR b.school_code = '')",
  "WHERE (LOWER(b.school_code) = LOWER($2) OR b.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/student.js',
  "WHERE (LOWER(dc.school_code) = LOWER($2) OR dc.school_code = 'GLOBAL' OR dc.school_code = 'DPS123' OR dc.student_id = $1 OR dc.school_code IS NULL OR dc.school_code = '')",
  "WHERE (LOWER(dc.school_code) = LOWER($2) OR dc.school_code = 'GLOBAL' OR dc.student_id = $1)"
);

replaceInFile(
  'routes/student.js',
  "WHERE (LOWER(m.school_code) = LOWER($1) OR m.school_code = 'GLOBAL' OR m.school_code = 'DPS123' OR m.school_code IS NULL OR m.school_code = '')",
  "WHERE (LOWER(m.school_code) = LOWER($1) OR m.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/student.js',
  "WHERE (LOWER(ss.school_code) = LOWER($1) OR ss.school_code = 'GLOBAL' OR ss.school_code = 'DPS123' OR ss.school_code IS NULL OR ss.school_code = '')",
  "WHERE (LOWER(ss.school_code) = LOWER($1) OR ss.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/student.js',
  "WHERE (LOWER(ls.school_code) = LOWER($1) OR ls.school_code = 'GLOBAL' OR ls.school_code = 'DPS123' OR ls.school_code IS NULL OR ls.school_code = '')",
  "WHERE (LOWER(ls.school_code) = LOWER($1) OR ls.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/student.js',
  "return await pool.query(`SELECT *, '' as uid FROM studio_sessions ORDER BY id DESC LIMIT 30`).catch(() => ({ rows: [] }));",
  "return await pool.query(`SELECT *, '' as uid FROM studio_sessions WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL') ORDER BY id DESC LIMIT 30`, [sCode]).catch(() => ({ rows: [] }));"
);

replaceInFile(
  'routes/student.js',
  "WHERE (LOWER(a.school_code) = LOWER($2) OR a.school_code = 'GLOBAL' OR a.school_code = 'DPS123' OR a.school_code IS NULL OR a.school_code = '')",
  "WHERE (LOWER(a.school_code) = LOWER($2) OR a.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/student.js',
  `     WHERE (u.school_code = $1 OR u.school_code = 'DPS123' OR u.school_code = 'GLOBAL')
       AND u.role = 'student'`,
  `     WHERE LOWER(u.school_code) = LOWER($1)
       AND u.role = 'student'`
);

replaceInFile(
  'routes/student.js',
  "WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')",
  "WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/student.js',
  "WHERE (LOWER(b.school_code) = LOWER($2) OR b.school_code = 'GLOBAL' OR b.school_code = 'DPS123' OR b.school_code IS NULL OR b.school_code = '')",
  "WHERE (LOWER(b.school_code) = LOWER($2) OR b.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/student.js',
  "WHERE (LOWER(a.school_code) = LOWER($2) OR a.school_code = 'GLOBAL' OR a.school_code = 'DPS123' OR a.school_code IS NULL OR a.school_code = '')",
  "WHERE (LOWER(a.school_code) = LOWER($2) OR a.school_code = 'GLOBAL')"
);

// 3. routes/admin.js
replaceInFile(
  'routes/admin.js',
  "WHERE (LOWER(t.school_code) = LOWER($1) OR t.school_code = 'GLOBAL' OR t.school_code IS NULL OR t.school_code = '')",
  "WHERE LOWER(t.school_code) = LOWER($1)"
);

replaceInFile(
  'routes/admin.js',
  "WHERE (LOWER(dbr.school_code) = LOWER($1) OR dbr.school_code = 'GLOBAL' OR dbr.school_code IS NULL OR dbr.school_code = '')",
  "WHERE LOWER(dbr.school_code) = LOWER($1)"
);

replaceInFile(
  'routes/admin.js',
  "WHERE (LOWER(u.school_code) = LOWER($1) OR u.school_code = 'GLOBAL' OR u.school_code IS NULL OR u.school_code = '')",
  "WHERE LOWER(u.school_code) = LOWER($1)"
);

replaceInFile(
  'routes/admin.js',
  "WHERE (LOWER(c.school_code) = LOWER($1) OR c.school_code = 'GLOBAL' OR c.school_code IS NULL OR c.school_code = '')",
  "WHERE (LOWER(c.school_code) = LOWER($1) OR c.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/admin.js',
  `      SELECT * FROM books 
      WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')`,
  `      SELECT * FROM books 
      WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL')`
);

replaceInFile(
  'routes/admin.js',
  "WHERE (LOWER(bc.school_code) = LOWER($1) OR LOWER(b.school_code) = LOWER($1) OR bc.school_code = 'GLOBAL' OR b.school_code = 'GLOBAL' OR bc.school_code IS NULL OR bc.school_code = '')",
  "WHERE (LOWER(bc.school_code) = LOWER($1) OR (bc.school_code IS NULL AND LOWER(b.school_code) = LOWER($1)))"
);

replaceInFile(
  'routes/admin.js',
  "WHERE (LOWER(m.school_code) = LOWER($1) OR m.school_code = 'DPS123' OR m.school_code = 'GLOBAL' OR m.school_code IS NULL OR m.school_code = '')",
  "WHERE (LOWER(m.school_code) = LOWER($1) OR m.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/admin.js',
  "WHERE (LOWER(ss.school_code) = LOWER($1) OR ss.school_code = 'DPS123' OR ss.school_code = 'GLOBAL' OR ss.school_code IS NULL OR ss.school_code = '')",
  "WHERE (LOWER(ss.school_code) = LOWER($1) OR ss.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/admin.js',
  "WHERE (LOWER(ls.school_code) = LOWER($1) OR ls.school_code = 'DPS123' OR ls.school_code = 'GLOBAL' OR ls.school_code IS NULL OR ls.school_code = '')",
  "WHERE (LOWER(ls.school_code) = LOWER($1) OR ls.school_code = 'GLOBAL')"
);

replaceInFile(
  'routes/admin.js',
  "return await db.query(`SELECT *, '' as uid FROM studio_sessions ORDER BY id DESC LIMIT 30`).catch(() => ({ rows: [] }));",
  "return await db.query(`SELECT *, '' as uid FROM studio_sessions WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL') ORDER BY id DESC LIMIT 30`, [sCode]).catch(() => ({ rows: [] }));"
);

replaceInFile(
  'routes/admin.js',
  `    const loansRes = await db.query(\`
      SELECT t.*, b.title as book_title, b.barcode_id as book_barcode
      FROM transactions t
      JOIN books b ON t.book_id = b.id
      WHERE t.user_id = $1 AND t.return_date IS NULL
    \`, [member.id]);`,
  `    const loansRes = await db.query(\`
      SELECT t.*, b.title as book_title, b.barcode_id as book_barcode
      FROM transactions t
      JOIN books b ON t.book_id = b.id
      WHERE t.user_id = $1 AND t.return_date IS NULL
        AND (LOWER(t.school_code) = LOWER($2) OR t.school_code IS NULL)
    \`, [member.id, sCode]);`
);

replaceInFile(
  'routes/admin.js',
  "const bRes = await db.query('SELECT * FROM books WHERE id = $1 AND (LOWER(school_code) = LOWER($2) OR school_code = \\'GLOBAL\\' OR school_code IS NULL OR school_code = \\'\\')', [book_id, sCode]);",
  "const bRes = await db.query('SELECT * FROM books WHERE id = $1 AND (LOWER(school_code) = LOWER($2) OR school_code = \\'GLOBAL\\')', [book_id, sCode]);"
);

replaceInFile(
  'routes/admin.js',
  "const bRes = await db.query('SELECT * FROM books WHERE (barcode_id = $1 OR isbn = $1) AND (LOWER(school_code) = LOWER($2) OR school_code = \\'GLOBAL\\' OR school_code IS NULL OR school_code = \\'\\')', [barcode.trim(), sCode]);",
  "const bRes = await db.query('SELECT * FROM books WHERE (barcode_id = $1 OR isbn = $1) AND (LOWER(school_code) = LOWER($2) OR school_code = \\'GLOBAL\\')', [barcode.trim(), sCode]);"
);

replaceInFile(
  'routes/admin.js',
  "const countRes = await db.query('SELECT COUNT(*) as total FROM books WHERE (LOWER(school_code) = LOWER($1) OR school_code = \\'GLOBAL\\' OR school_code IS NULL OR school_code = \\'\\') AND (is_banned IS NULL OR is_banned != 1)', [sCode]);",
  "const countRes = await db.query('SELECT COUNT(*) as total FROM books WHERE (LOWER(school_code) = LOWER($1) OR school_code = \\'GLOBAL\\') AND (is_banned IS NULL OR is_banned != 1)', [sCode]);"
);

replaceInFile(
  'routes/admin.js',
  `      SELECT * FROM books 
      WHERE (id = $1 OR book_id = $1)
        AND (LOWER(school_code) = LOWER($2) OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')`,
  `      SELECT * FROM books 
      WHERE (id = $1 OR book_id = $1)
        AND (LOWER(school_code) = LOWER($2) OR school_code = 'GLOBAL')`
);

replaceInFile(
  'routes/admin.js',
  "const userRes = await db.query('SELECT id, name, is_banned, status FROM users WHERE id = $1 AND (school_code = $2 OR $2 = \"DEMO01\" OR $2 = \"DPS123\")', [id, sCode]);",
  "const userRes = await db.query('SELECT id, name, is_banned, status FROM users WHERE id = $1 AND LOWER(school_code) = LOWER($2)', [id, sCode]);"
);

replaceInFile(
  'routes/admin.js',
  "WHERE school_code = $1 OR school_code = 'DPS123'",
  "WHERE LOWER(school_code) = LOWER($1)"
);

replaceInFile(
  'routes/admin.js',
  "WHERE a.school_code = $1 OR a.school_code = 'DPS123'",
  "WHERE LOWER(a.school_code) = LOWER($1)"
);

replaceInFile(
  'routes/admin.js',
  "SELECT * FROM vendors WHERE school_code = $1 OR school_code = 'DPS123' ORDER BY name ASC",
  "SELECT * FROM vendors WHERE LOWER(school_code) = LOWER($1) ORDER BY name ASC"
);

replaceInFile(
  'routes/admin.js',
  `      WHERE id = $15 
        AND (LOWER(school_code) = LOWER($16) OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '' OR $16 = 'DEMO01' OR $16 = 'DPS123' OR $16 = 'GLOBAL')`,
  `      WHERE id = $15 
        AND (LOWER(school_code) = LOWER($16) OR $17 = 1)`
);

replaceInFile(
  'routes/admin.js',
  `      id, sCode
    ]);`,
  `      id, sCode, (req.session && req.session.role === 'super_admin' ? 1 : 0)
    ]);`
);

// 4. controllers/liveController.js
replaceInFile(
  'controllers/liveController.js',
  "WHERE (LOWER(ss.school_code) = LOWER($1) OR ss.school_code = 'DPS123' OR ss.school_code = 'GLOBAL' OR ss.school_code IS NULL OR ss.school_code = '')",
  "WHERE (LOWER(ss.school_code) = LOWER($1) OR ss.school_code = 'GLOBAL')"
);

replaceInFile(
  'controllers/liveController.js',
  "WHERE (LOWER(ls.school_code) = LOWER($1) OR ls.school_code = 'DPS123' OR ls.school_code = 'GLOBAL' OR ls.school_code IS NULL OR ls.school_code = '')",
  "WHERE (LOWER(ls.school_code) = LOWER($1) OR ls.school_code = 'GLOBAL')"
);

replaceInFile(
  'controllers/liveController.js',
  "WHERE (LOWER(ss.school_code) = LOWER($1) OR ss.school_code = 'DPS123' OR ss.school_code = 'GLOBAL' OR ss.school_code IS NULL OR ss.school_code = '')",
  "WHERE (LOWER(ss.school_code) = LOWER($1) OR ss.school_code = 'GLOBAL')"
);

replaceInFile(
  'controllers/liveController.js',
  "WHERE (LOWER(ls.school_code) = LOWER($1) OR ls.school_code = 'DPS123' OR ls.school_code = 'GLOBAL' OR ls.school_code IS NULL OR ls.school_code = '')",
  "WHERE (LOWER(ls.school_code) = LOWER($1) OR ls.school_code = 'GLOBAL')"
);

// 5. controllers/meetingController.js
replaceInFile(
  'controllers/meetingController.js',
  "WHERE (LOWER(m.school_code) = LOWER($1) OR m.school_code = 'DPS123' OR m.school_code = 'GLOBAL' OR m.school_code IS NULL OR m.school_code = '')",
  "WHERE (LOWER(m.school_code) = LOWER($1) OR m.school_code = 'GLOBAL')"
);

replaceInFile(
  'controllers/meetingController.js',
  "WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'DPS123' OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')",
  "WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL')"
);

// 6. controllers/quizController.js
replaceInFile(
  'controllers/quizController.js',
  "AND (LOWER(q.school_code) = LOWER($1) OR q.school_code = 'GLOBAL' OR q.school_code = 'DPS123' OR q.school_code IS NULL OR q.school_code = '')",
  "AND (LOWER(q.school_code) = LOWER($1) OR q.school_code = 'GLOBAL')"
);

replaceInFile(
  'controllers/quizController.js',
  "AND (LOWER(q.school_code) = LOWER($2) OR q.school_code = 'GLOBAL' OR q.school_code = 'DPS123' OR q.school_code IS NULL OR q.school_code = '')",
  "AND (LOWER(q.school_code) = LOWER($2) OR q.school_code = 'GLOBAL')"
);

// 7. services/bookMetadataService.js
replaceInFile(
  'services/bookMetadataService.js',
  ") AND (school_code = $4 OR school_code = 'DPS123' OR school_code = 'GLOBAL')",
  ") AND (LOWER(school_code) = LOWER($4) OR school_code = 'GLOBAL')"
);

replaceInFile(
  'services/bookMetadataService.js',
  ") AND (a.school_code = $3 OR a.school_code = 'DPS123')",
  ") AND LOWER(a.school_code) = LOWER($3)"
);

// 8. services/bookCopyService.js
replaceInFile(
  'services/bookCopyService.js',
  "AND (LOWER(school_code) = LOWER($2) OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')",
  "AND LOWER(school_code) = LOWER($2)"
);

replaceInFile(
  'services/bookCopyService.js',
  "AND (LOWER(school_code) = LOWER($3) OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')",
  "AND LOWER(school_code) = LOWER($3)"
);

replaceInFile(
  'services/bookCopyService.js',
  "copyQuery += ` AND (LOWER(bc.school_code) = LOWER($2) OR bc.school_code = 'GLOBAL' OR bc.school_code IS NULL OR bc.school_code = '')`;",
  "copyQuery += ` AND LOWER(bc.school_code) = LOWER($2)`;"
);

replaceInFile(
  'services/bookCopyService.js',
  "copiesQuery += ` WHERE (LOWER(bc.school_code) = LOWER($1) OR bc.school_code = 'GLOBAL' OR bc.school_code IS NULL OR bc.school_code = '')`;",
  "copiesQuery += ` WHERE LOWER(bc.school_code) = LOWER($1)`;"
);

// 9. routes/student_portal.js
replaceInFile(
  'routes/student_portal.js',
  "WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL' OR school_code IS NULL OR school_code = '')",
  "WHERE (LOWER(school_code) = LOWER($1) OR school_code = 'GLOBAL')"
);

// 10. routes/digital.js
replaceInFile(
  'routes/digital.js',
  "const sCode = req.session.school_code || 'DPS123';",
  "const sCode = (req.session && req.session.school_code) || null;"
);

// 11. routes/apiRoutes.js
replaceInFile(
  'routes/apiRoutes.js',
  "const sCode = (req.session && req.session.school_code) || req.query.school_code || 'DPS123';",
  "const sCode = (req.session && req.session.school_code) || null;"
);

replaceInFile(
  'routes/apiRoutes.js',
  "WHERE school_code = $1 OR school_code = 'GLOBAL'",
  "WHERE LOWER(school_code) = LOWER($1)"
);

console.log('--- Finished Applying Tenant Isolation Leak Fixes ---');
