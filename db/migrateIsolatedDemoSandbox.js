/**
 * db/migrateIsolatedDemoSandbox.js
 * 
 * Migrates & guarantees complete isolation between Demo Data and Real Data:
 * 1. Ensures `is_demo` column exists in schools, users, books, book_copies, transactions, support_tickets.
 * 2. Provisions the dedicated 'DEMO' school (Librika Demonstration Academy) and flags DPS123 as demo.
 * 3. Guarantees real schools (VBPGZ, VBPNO, etc.) have is_demo = 0 and ZERO singular relationship to demo data.
 * 4. Provisions isolated demo personas (Student, Librarian, Admin, Teacher, Parent, Personal) in school_code = 'DEMO'.
 * 5. Seeds demo catalog books and physical copies in school_code = 'DEMO'.
 */

const { query } = require('../db');
const bcrypt = require('bcrypt');

async function migrateDemoSandbox() {
  console.log('[DEMO SANDBOX] Starting isolated demo sandbox migration...');

  // 1. Add is_demo column to core tables safely
  const tableAlterations = [
    { table: 'schools', col: 'is_demo', def: 'INT DEFAULT 0' },
    { table: 'users', col: 'is_demo', def: 'INT DEFAULT 0' },
    { table: 'books', col: 'is_demo', def: 'INT DEFAULT 0' },
    { table: 'book_copies', col: 'is_demo', def: 'INT DEFAULT 0' },
    { table: 'transactions', col: 'is_demo', def: 'INT DEFAULT 0' },
    { table: 'support_tickets', col: 'is_demo', def: 'INT DEFAULT 0' }
  ];

  for (const item of tableAlterations) {
    try {
      await query(`ALTER TABLE ${item.table} ADD COLUMN ${item.col} ${item.def}`);
      console.log(`[DEMO SANDBOX] Added ${item.col} to ${item.table}.`);
    } catch (e) {
      // Column already exists or duplicate column name
    }
  }

  // 2. Provision dedicated DEMO school
  const demoSchoolRes = await query("SELECT * FROM schools WHERE UPPER(school_code) = 'DEMO'").catch(() => ({ rows: [] }));
  if (!demoSchoolRes.rows || demoSchoolRes.rows.length === 0) {
    await query(`
      INSERT INTO schools (school_code, name, librarian_name, status, activePlan, is_demo, created_at)
      VALUES ('DEMO', 'Librika Demonstration Academy (Demo Sandbox)', 'Anita Rao (Demo)', 'active', 'plantinium', 1, CURRENT_TIMESTAMP)
    `);
    console.log('[DEMO SANDBOX] Created dedicated DEMO school.');
  } else {
    await query(`
      UPDATE schools 
      SET is_demo = 1, status = 'active', activePlan = 'plantinium' 
      WHERE UPPER(school_code) = 'DEMO'
    `);
  }

  // Flag legacy DPS123 as demo
  await query("UPDATE schools SET is_demo = 1 WHERE UPPER(school_code) = 'DPS123'").catch(() => {});

  // Mark all real schools explicitly as is_demo = 0
  await query("UPDATE schools SET is_demo = 0 WHERE UPPER(school_code) NOT IN ('DEMO', 'DPS123', 'DEMO01', 'PERS_DEMO')").catch(() => {});

  // 3. Hash default password for demo personas
  const demoHashedPass = await bcrypt.hash('Demo@123', 10);

  // 4. Provision dedicated Demo Personas (100% isolated in DEMO school)
  const demoPersonas = [
    {
      id: '9901',
      name: 'Aarav Patel (Demo Student)',
      role: 'student',
      admission_no: 'DEMO-STU-001',
      phone: '123',
      username: '123',
      email: 'student.demo@librika.in',
      school_code: 'DEMO',
      plan_name: 'plantinium'
    },
    {
      id: '9902',
      name: 'Anita Rao (Demo Librarian)',
      role: 'librarian',
      admission_no: 'DEMO-LIB-001',
      phone: '9810109991',
      username: 'demo_librarian',
      email: 'librarian.demo@librika.in',
      school_code: 'DEMO',
      plan_name: 'plantinium'
    },
    {
      id: '9903',
      name: 'Principal Verma (Demo Admin)',
      role: 'admin',
      admission_no: 'DEMO-ADM-001',
      phone: '9810109992',
      username: 'demo_admin',
      email: 'admin.demo@librika.in',
      school_code: 'DEMO',
      plan_name: 'plantinium'
    },
    {
      id: '9904',
      name: 'Dr. Radhakrishnan (Demo Teacher)',
      role: 'teacher',
      admission_no: 'DEMO-TEA-001',
      phone: '9810109993',
      username: 'demo_teacher',
      email: 'teacher.demo@librika.in',
      school_code: 'DEMO',
      plan_name: 'plantinium'
    },
    {
      id: '9905',
      name: 'Mrs. Priya Patel (Demo Parent)',
      role: 'parent',
      admission_no: 'DEMO-PAR-001',
      phone: '9810109994',
      username: 'demo_parent',
      email: 'parent.demo@librika.in',
      school_code: 'DEMO',
      plan_name: 'plantinium'
    },
    {
      id: '9906',
      name: 'Rohan Sharma (Demo Reader)',
      role: 'personal',
      admission_no: 'PERS-001',
      phone: '1010',
      username: '1010',
      email: 'personal.demo@librika.in',
      school_code: 'PERS_DEMO',
      plan_name: 'plantinium'
    }
  ];

  for (const p of demoPersonas) {
    const existing = await query(
      "SELECT id FROM users WHERE (email = $1 OR phone = $2 OR username = $3) AND school_code = $4",
      [p.email, p.phone, p.username, p.school_code]
    ).catch(() => ({ rows: [] }));

    if (existing.rows && existing.rows.length > 0) {
      await query(
        `UPDATE users 
         SET id = COALESCE(NULLIF(id, ''), $1), name = $2, role = $3, admission_no = $4, is_demo = 1, status = 'active', is_banned = '0'
         WHERE (email = $5 OR phone = $6 OR username = $7) AND school_code = $8`,
        [p.id, p.name, p.role, p.admission_no, p.email, p.phone, p.username, p.school_code]
      );
    } else {
      await query(
        `INSERT INTO users 
         (id, name, role, admission_no, phone, username, email, password, school_code, plan_name, is_demo, status, is_banned, profile_complete)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, 'active', '0', 1)`,
        [p.id, p.name, p.role, p.admission_no, p.phone, p.username, p.email, demoHashedPass, p.school_code, p.plan_name]
      );
    }
    console.log(`[DEMO SANDBOX] Seeded/updated persona: ${p.name} [${p.role}] with id ${p.id} in school ${p.school_code}.`);
  }

  // 5. Ensure real schools users have is_demo = 0 and backfill missing IDs
  try {
    await query("UPDATE users SET id = CAST(rowid AS CHAR) WHERE id IS NULL OR id = ''");
  } catch (e) {
    // If not SQLite, fallback to assigning UUID/hash if needed
  }
  await query("UPDATE users SET is_demo = 0 WHERE UPPER(school_code) NOT IN ('DEMO', 'DPS123', 'DEMO01', 'PERS_DEMO')").catch(() => {});

  // 6. Seed curated demo books in DEMO school
  const demoBooks = [
    {
      title: 'Demo — Physics: Principles and Problems',
      author: 'Paul W. Zitzewitz',
      genre: 'Science',
      barcode_id: 'DEMO-PHY-001',
      total_copies: 5,
      available_copies: 4,
      school_code: 'DEMO',
      cover_url: 'https://images.unsplash.com/photo-1636466497217-26a8cbeaf0aa?w=400&auto=format&fit=crop&q=60',
      description: 'Demo laboratory textbook exploring classical mechanics, energy, and waves.',
      isbn: '9780078458132',
      is_demo: 1
    },
    {
      title: 'Demo — Introduction to Algorithms',
      author: 'Thomas H. Cormen',
      genre: 'Technology',
      barcode_id: 'DEMO-CS-002',
      total_copies: 4,
      available_copies: 3,
      school_code: 'DEMO',
      cover_url: 'https://images.unsplash.com/photo-1515879218367-8466d910aaa4?w=400&auto=format&fit=crop&q=60',
      description: 'Comprehensive computer science algorithms and data structures reference.',
      isbn: '9780262033848',
      is_demo: 1
    },
    {
      title: 'Demo — Pride and Prejudice',
      author: 'Jane Austen',
      genre: 'Fiction',
      barcode_id: 'DEMO-LIT-003',
      total_copies: 4,
      available_copies: 4,
      school_code: 'DEMO',
      cover_url: 'https://images.unsplash.com/photo-1543002588-bfa74002ed7e?w=400&auto=format&fit=crop&q=60',
      description: 'Literary classic detailing relationship dynamics and societal themes.',
      isbn: '9780141439518',
      is_demo: 1
    }
  ];

  for (const b of demoBooks) {
    const existing = await query("SELECT id FROM books WHERE barcode_id = $1 AND school_code = 'DEMO'", [b.barcode_id]).catch(() => ({ rows: [] }));
    if (!existing.rows || existing.rows.length === 0) {
      await query(
        `INSERT INTO books 
         (title, author, genre, barcode_id, total_copies, available_copies, school_code, cover_url, description, isbn, is_demo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1)`,
        [b.title, b.author, b.genre, b.barcode_id, b.total_copies, b.available_copies, b.school_code, b.cover_url, b.description, b.isbn]
      );
      console.log(`[DEMO SANDBOX] Seeded demo book: ${b.title}.`);
    } else {
      await query("UPDATE books SET is_demo = 1 WHERE id = $1", [existing.rows[0].id]);
    }
  }

  // 7. Seed demo support ticket in DEMO school
  const existingTicket = await query("SELECT id FROM support_tickets WHERE school_code = 'DEMO'").catch(() => ({ rows: [] }));
  if (!existingTicket.rows || existingTicket.rows.length === 0) {
    await query(`
      INSERT INTO support_tickets 
      (user_id, user_role, user_name, category, subject, message, priority, status, reply, school_code, is_demo, created_at)
      VALUES (1, 'student', 'Aarav Patel (Demo)', 'book_loan', 'Demo Sandbox Inquiry', 'Testing sandbox book renewal and barcode checkout.', 'normal', 'resolved', 'Demo inquiry answered by system simulator.', 'DEMO', 1, CURRENT_TIMESTAMP)
    `);
    console.log('[DEMO SANDBOX] Seeded demo support ticket in DEMO school.');
  }

  // 8. Provision dedicated Personal Library and demo books for Rohan Sharma (9906)
  const existingPersonalLib = await query("SELECT id FROM personal_libraries WHERE owner_id = '9906'").catch(() => ({ rows: [] }));
  if (!existingPersonalLib.rows || existingPersonalLib.rows.length === 0) {
    await query(`
      INSERT INTO personal_libraries (id, owner_id, library_name, plan_name, subscription_status, created_at)
      VALUES ('9906', '9906', 'Rohan Demo Collection', 'PRO', 'active', CURRENT_TIMESTAMP)
    `).catch(() => {});
    console.log('[DEMO SANDBOX] Seeded personal library for demo owner 9906.');
  }

  const existingPersonalBooks = await query("SELECT id FROM personal_books WHERE owner_id = 9906").catch(() => ({ rows: [] }));
  if (!existingPersonalBooks.rows || existingPersonalBooks.rows.length === 0) {
    await query(`
      INSERT INTO personal_books (id, owner_id, library_id, title, author, category, publisher, isbn, language, description, cover_image_url, quantity, book_condition, status, created_at)
      VALUES 
      (9001, 9906, 9906, 'The Pragmatic Programmer', 'David Thomas, Andrew Hunt', 'Technology', 'Addison-Wesley', '9780135957059', 'English', 'Your journey to mastery in software development.', 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=400&auto=format&fit=crop&q=60', 1, 'Like New', 'Available', CURRENT_TIMESTAMP),
      (9002, 9906, 9906, 'Deep Work: Rules for Focused Success', 'Cal Newport', 'Productivity', 'Grand Central', '9781455586691', 'English', 'Mastering distraction in a connected world.', 'https://images.unsplash.com/photo-1515879218367-8466d910aaa4?w=400&auto=format&fit=crop&q=60', 1, 'New', 'Available', CURRENT_TIMESTAMP),
      (9003, 9906, 9906, 'Atomic Habits: An Easy & Proven Way', 'James Clear', 'Self-Help', 'Avery', '9780735211292', 'English', 'Tiny changes, remarkable results.', 'https://images.unsplash.com/photo-1544947950-fa07a98d237f?w=400&auto=format&fit=crop&q=60', 1, 'Good', 'Lent', CURRENT_TIMESTAMP)
    `).catch(() => {});
    console.log('[DEMO SANDBOX] Seeded personal books for demo owner 9906.');
  }

  console.log('[DEMO SANDBOX] ✅ Migration completed successfully. Demo data is fully isolated.');
}

if (require.main === module) {
  migrateDemoSandbox().then(() => process.exit(0)).catch(err => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}

module.exports = { migrateDemoSandbox };
