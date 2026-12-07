const { query } = require('../db');

/**
 * Migration & Service for Parent-Student Relationships
 * Supports both SQLite and MySQL seamlessly.
 */
async function ensureParentStudentRelationshipsTable() {
  // MySQL Table Creation
  await query(`
    CREATE TABLE IF NOT EXISTS parent_student_relationships (
      id INT AUTO_INCREMENT PRIMARY KEY,
      parent_user_id INT NOT NULL,
      student_user_id INT NOT NULL,
      school_code VARCHAR(50) NOT NULL,
      relationship_type VARCHAR(50) DEFAULT 'guardian',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_parent_student (parent_user_id, student_user_id)
    )
  `).catch(async () => {
    // SQLite Fallback Table Creation
    await query(`
      CREATE TABLE IF NOT EXISTS parent_student_relationships (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        parent_user_id INTEGER NOT NULL,
        student_user_id INTEGER NOT NULL,
        school_code TEXT NOT NULL,
        relationship_type TEXT DEFAULT 'guardian',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(parent_user_id, student_user_id)
      )
    `).catch(err => {
      console.warn('[PARENT-STUDENT DB] Table creation note:', err.message);
    });
  });

  await seedExistingParentStudentPairs();
}

/**
 * Seed existing pairs and auto-link based on identifiers
 */
async function seedExistingParentStudentPairs() {
  try {
    const knownPairs = [
      { parentId: 65, studentId: 64, school: 'VBPGZ', type: 'father' }, // Sanjay Singhania -> Aarav Singhania
      { parentId: 67, studentId: 66, school: 'VBPGZ', type: 'father' }, // Rakesh Gupta -> Ananya Gupta
      { parentId: 75, studentId: 74, school: 'VBPNO', type: 'father' }, // Naveen Mehta -> Kabir Mehta
      { parentId: 77, studentId: 76, school: 'VBPNO', type: 'father' }  // Girish Nair -> Rhea Nair
    ];

    for (const p of knownPairs) {
      await query(`
        INSERT INTO parent_student_relationships (parent_user_id, student_user_id, school_code, relationship_type)
        VALUES ($1, $2, $3, $4)
      `, [p.parentId, p.studentId, p.school, p.type]).catch(() => {
        // Ignored if already exists
      });
    }

    // Dynamic auto-linker for any parents not yet linked
    const parentsRes = await query(`SELECT id, name, phone, alt_phone, school_code, admission_no FROM users WHERE LOWER(role) = 'parent'`).catch(() => ({ rows: [] }));
    const parents = parentsRes.rows || [];

    for (const pr of parents) {
      const existing = await query(`SELECT id FROM parent_student_relationships WHERE parent_user_id = $1 LIMIT 1`, [pr.id]).catch(() => ({ rows: [] }));
      if (existing.rows && existing.rows.length > 0) continue;

      // 1. Check matching admission_no
      if (pr.admission_no) {
        const byAdm = await query(`SELECT id FROM users WHERE admission_no = $1 AND LOWER(role) = 'student' LIMIT 1`, [pr.admission_no]).catch(() => ({ rows: [] }));
        if (byAdm.rows && byAdm.rows[0]) {
          await query(`INSERT INTO parent_student_relationships (parent_user_id, student_user_id, school_code, relationship_type) VALUES ($1, $2, $3, 'guardian')`, [pr.id, byAdm.rows[0].id, pr.school_code]).catch(() => {});
          continue;
        }
      }

      // 2. Check matching mobile in student alt_phone or phone within same school
      if (pr.phone) {
        const cleanPhone = String(pr.phone).replace(/\D/g, '').slice(-10);
        if (cleanPhone) {
          const byPhone = await query(`
            SELECT id FROM users 
            WHERE (phone LIKE $1 OR alt_phone LIKE $1) 
              AND LOWER(role) = 'student' 
              AND LOWER(school_code) = LOWER($2)
            LIMIT 1
          `, [`%${cleanPhone}%`, pr.school_code || '']).catch(() => ({ rows: [] }));
          if (byPhone.rows && byPhone.rows[0]) {
            await query(`INSERT INTO parent_student_relationships (parent_user_id, student_user_id, school_code, relationship_type) VALUES ($1, $2, $3, 'guardian')`, [pr.id, byPhone.rows[0].id, pr.school_code]).catch(() => {});
          }
        }
      }
    }
  } catch (err) {
    console.warn('[PARENT-STUDENT DB] Seed note:', err.message);
  }
}

/**
 * Fetch all students linked to a specific parent
 */
async function getLinkedStudentsForParent(parentUserId) {
  await ensureParentStudentRelationshipsTable();
  try {
    const res = await query(`
      SELECT u.id, u.name, u.email, u.phone, u.school_code, u.class, u.section,
             u.admission_no, u.student_id, u.avatar_id, u.profile_picture,
             COALESCE(u.overall_reader_score, u.digital_reader_score, 0) as reader_score,
             COALESCE(u.reading_streak, 0) as reading_streak,
             psr.relationship_type, psr.created_at as linked_at,
             COALESCE(s.name, u.school_code, 'Campus') as school_name
      FROM parent_student_relationships psr
      JOIN users u ON psr.student_user_id = u.id
      LEFT JOIN schools s ON LOWER(u.school_code) = LOWER(s.school_code)
      WHERE psr.parent_user_id = $1
      ORDER BY u.name ASC
    `, [parentUserId]);
    return res.rows || [];
  } catch (err) {
    console.error('getLinkedStudentsForParent error:', err.message);
    return [];
  }
}

/**
 * Link a parent to a student
 */
async function linkParentStudent(parentUserId, studentUserId, schoolCode, relationshipType = 'guardian') {
  await ensureParentStudentRelationshipsTable();
  const res = await query(`
    INSERT INTO parent_student_relationships (parent_user_id, student_user_id, school_code, relationship_type)
    VALUES ($1, $2, $3, $4)
  `, [parentUserId, studentUserId, schoolCode, relationshipType]).catch(err => ({ error: err.message }));
  return res;
}

/**
 * Unlink parent from student
 */
async function unlinkParentStudent(parentUserId, studentUserId) {
  await ensureParentStudentRelationshipsTable();
  return await query(`
    DELETE FROM parent_student_relationships
    WHERE parent_user_id = $1 AND student_user_id = $2
  `, [parentUserId, studentUserId]);
}

module.exports = {
  ensureParentStudentRelationshipsTable,
  seedExistingParentStudentPairs,
  getLinkedStudentsForParent,
  linkParentStudent,
  unlinkParentStudent
};

if (require.main === module) {
  ensureParentStudentRelationshipsTable()
    .then(() => {
      console.log('Parent-student migration completed.');
      process.exit(0);
    })
    .catch(err => {
      console.error('Parent-student migration failed:', err);
      process.exit(1);
    });
}

