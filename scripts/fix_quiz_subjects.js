/**
 * scripts/fix_quiz_subjects.js
 * Updates and verifies quiz subjects in the database.
 * Compatible with SQLite, PostgreSQL, and MariaDB/MySQL.
 */
const { query } = require('../db');

const SUBJECT_MAPPINGS = [
  { id: 1, title: 'Physics: Mechanics, Motion & Energy', subject: 'Physics', class_name: 'Class 11-12' },
  { id: 2, title: 'English Literature: To Kill a Mockingbird Analysis', subject: 'English Literature', class_name: 'Class 9-10' },
  { id: 3, title: 'Computer Science: Algorithms, Data Structures & Complexity', subject: 'Computer Science', class_name: 'Class 11-12 & College' },
  { id: 4, title: 'History & Civilization: Empires, Freedom & Cultural Evolution', subject: 'History & Civilization', class_name: 'Class 8-12' },
  { id: 5, title: 'Mathematics: Calculus, Analytical Geometry & Vectors', subject: 'Mathematics', class_name: 'Class 11-12' },
  { id: 6, title: 'Software Engineering: Clean Code & Architecture', subject: 'Software Engineering', class_name: 'Class 11-12 & College' }
];

async function fixQuizSubjects() {
  console.log('[MIGRATION] Checking quizzes table schema...');
  // Ensure subject and class_name columns exist
  await query(`ALTER TABLE quizzes ADD COLUMN subject VARCHAR(150)`).catch(() => {});
  await query(`ALTER TABLE quizzes ADD COLUMN class_name VARCHAR(100)`).catch(() => {});

  console.log('[MIGRATION] Updating quiz subjects...');
  for (const m of SUBJECT_MAPPINGS) {
    await query(`
      UPDATE quizzes 
      SET subject = $1, class_name = $2
      WHERE id = $3 OR title LIKE $4
    `, [m.subject, m.class_name, m.id, `%${m.subject}%`]).catch(err => {
      console.warn(`[MIGRATION] Warning updating quiz ${m.id}:`, err.message);
    });
    console.log(`[MIGRATION] Quiz #${m.id} subject set to '${m.subject}'`);
  }

  // Also do broad title-based corrections
  await query(`UPDATE quizzes SET subject = 'Physics' WHERE (subject IS NULL OR subject = '' OR subject = 'Curriculum') AND title LIKE '%Physics%'`).catch(() => {});
  await query(`UPDATE quizzes SET subject = 'English Literature' WHERE (subject IS NULL OR subject = '' OR subject = 'Curriculum') AND (title LIKE '%English%' OR title LIKE '%Mockingbird%')`).catch(() => {});
  await query(`UPDATE quizzes SET subject = 'Computer Science' WHERE (subject IS NULL OR subject = '' OR subject = 'Curriculum') AND (title LIKE '%Computer Science%' OR title LIKE '%Algorithms%')`).catch(() => {});
  await query(`UPDATE quizzes SET subject = 'History & Civilization' WHERE (subject IS NULL OR subject = '' OR subject = 'Curriculum' OR subject = 'Computer Science') AND (title LIKE '%History%' OR title LIKE '%Civilization%')`).catch(() => {});
  await query(`UPDATE quizzes SET subject = 'Mathematics' WHERE (subject IS NULL OR subject = '' OR subject = 'Curriculum') AND (title LIKE '%Mathematics%' OR title LIKE '%Calculus%')`).catch(() => {});
  await query(`UPDATE quizzes SET subject = 'Software Engineering' WHERE (subject IS NULL OR subject = '' OR subject = 'Curriculum') AND (title LIKE '%Software%' OR title LIKE '%Clean Code%')`).catch(() => {});

  const check = await query(`SELECT id, title, subject, duration_minutes FROM quizzes ORDER BY id ASC`);
  console.log('[MIGRATION] Current quizzes in database:');
  console.table(check.rows || []);
  console.log('[MIGRATION] Quiz subjects fix complete!');
}

if (require.main === module) {
  fixQuizSubjects()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('[MIGRATION ERROR]', err);
      process.exit(1);
    });
}

module.exports = { fixQuizSubjects };
