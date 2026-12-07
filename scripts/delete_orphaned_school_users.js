const db = require('../db');

async function deleteOrphanedSchoolUsers() {
  console.log('====================================================');
  console.log('   DELETING ORPHANED SCHOOL USERS FROM DATABASE    ');
  console.log('====================================================');

  try {
    // 1. Fetch orphaned school users
    const query = `
      SELECT u.id, u.name, u.role, u.phone, u.school_code
      FROM users u
      WHERE (u.school_code IS NULL 
         OR u.school_code = '' 
         OR u.school_code NOT IN (SELECT school_code FROM schools WHERE school_code IS NOT NULL))
        AND (u.role IS NULL OR (u.role != 'super_admin' AND u.role != 'superadmin'))
        AND (u.role != 'owner' AND u.role != 'personal')
        AND (u.school_code != 'GLOBAL' OR u.school_code IS NULL)
      ORDER BY u.role, u.id
    `;

    const res = await db.query(query);
    const usersToDelete = res.rows || [];
    console.log(`Found ${usersToDelete.length} orphaned school users to delete:\n`);

    usersToDelete.forEach((u, i) => {
      console.log(`[${i + 1}] ID: ${u.id || 'N/A'} | Name: ${u.name} | Role: ${u.role} | Phone: ${u.phone} | School: ${u.school_code}`);
    });

    if (usersToDelete.length === 0) {
      console.log('\nNo orphaned school users found. Nothing to delete.');
      return;
    }

    console.log('\nDeleting users and cascading related records...');

    let deletedCount = 0;
    for (const u of usersToDelete) {
      // If user has a valid ID, clean up related tables first
      if (u.id) {
        await db.query('DELETE FROM user_roles WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM notifications WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM reservations WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM reading_progress WHERE student_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM digital_book_readings WHERE student_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM student_saved_books WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM student_wishlist WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM student_saved_documents WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM quiz_attempts WHERE user_id = $1 OR student_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM transactions WHERE user_id = $1', [u.id]).catch(() => {});
        await db.query('DELETE FROM users WHERE id = $1', [u.id]);
      } else {
        // ID is null (e.g. legacy dirty entries matching phone and school)
        await db.query('DELETE FROM users WHERE phone = $1 AND school_code = $2', [u.phone, u.school_code]);
      }
      deletedCount++;
    }

    console.log(`\n✅ Successfully deleted ${deletedCount} orphaned school user(s).`);

    // Verify remaining users breakdown
    const remainingRes = await db.query(`
      SELECT 
        COUNT(*) as total_users,
        SUM(CASE WHEN school_code IN ('VBPGZ', 'VBPNO') THEN 1 ELSE 0 END) as active_school_users,
        SUM(CASE WHEN role IN ('super_admin', 'superadmin') THEN 1 ELSE 0 END) as super_admin_users,
        SUM(CASE WHEN role IN ('owner', 'personal') THEN 1 ELSE 0 END) as personal_library_users,
        SUM(CASE WHEN school_code NOT IN ('VBPGZ', 'VBPNO') AND role NOT IN ('super_admin', 'superadmin', 'owner', 'personal') THEN 1 ELSE 0 END) as remaining_orphans
      FROM users
    `);

    console.log('\n--- Database State After Deletion ---');
    console.log('Total remaining users:', remainingRes.rows[0].total_users);
    console.log('Active school users (VBPGZ & VBPNO):', remainingRes.rows[0].active_school_users);
    console.log('Super Admin accounts:', remainingRes.rows[0].super_admin_users);
    console.log('Personal library accounts:', remainingRes.rows[0].personal_library_users);
    console.log('Remaining orphaned school users:', remainingRes.rows[0].remaining_orphans || 0);

  } catch (err) {
    console.error('❌ Deletion failed:', err);
    process.exit(1);
  } finally {
    process.exit(0);
  }
}

deleteOrphanedSchoolUsers();
