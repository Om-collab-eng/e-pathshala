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

console.log('--- Cleaning Up Variable Fallbacks ---');

// routes/student.js
replaceInFile('routes/student.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");
replaceInFile('routes/student.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");
replaceInFile('routes/student.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");
replaceInFile('routes/student.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");
replaceInFile('routes/student.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");

// routes/admin.js
replaceInFile('routes/admin.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");
replaceInFile('routes/admin.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");
replaceInFile('routes/admin.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");

// controllers/liveController.js
replaceInFile('controllers/liveController.js', "const schoolCode = (req.session && req.session.school_code) || 'DPS123';", "const schoolCode = (req.session && req.session.school_code) || '';");
replaceInFile('controllers/liveController.js', "const schoolCode = req.session.school_code || 'DPS123';", "const schoolCode = (req.session && req.session.school_code) || '';");
replaceInFile('controllers/liveController.js', "const schoolCode = req.session.school_code || 'DPS123';", "const schoolCode = (req.session && req.session.school_code) || '';");
replaceInFile('controllers/liveController.js', "const schoolCode = req.session.school_code || 'DPS123';", "const schoolCode = (req.session && req.session.school_code) || '';");
replaceInFile('controllers/liveController.js', "const schoolCode = req.session ? (req.session.school_code || 'DPS123') : 'DPS123';", "const schoolCode = (req.session && req.session.school_code) || '';");
replaceInFile('controllers/liveController.js', "const schoolCode = req.session ? (req.session.school_code || 'DPS123') : 'DPS123';", "const schoolCode = (req.session && req.session.school_code) || '';");
replaceInFile('controllers/liveController.js', "const schoolCode = (req.session && req.session.school_code) || 'DPS123';", "const schoolCode = (req.session && req.session.school_code) || '';");

// controllers/meetingController.js
replaceInFile('controllers/meetingController.js', "const schoolCode = req.body.schoolCode || (req.session.role === 'super_admin' ? 'GLOBAL' : (req.session.school_code || 'DPS123'));", "const schoolCode = req.body.schoolCode || (req.session && req.session.role === 'super_admin' ? 'GLOBAL' : ((req.session && req.session.school_code) || ''));");
replaceInFile('controllers/meetingController.js', "const schoolCode = (req.session && req.session.school_code) || 'DPS123';", "const schoolCode = (req.session && req.session.school_code) || '';");
replaceInFile('controllers/meetingController.js', "const schoolCode = (req.session && req.session.school_code) || 'DPS123';", "const schoolCode = (req.session && req.session.school_code) || '';");

// controllers/quizController.js
replaceInFile('controllers/quizController.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");
replaceInFile('controllers/quizController.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");
replaceInFile('controllers/quizController.js', "const sCode = req.session.school_code || 'DPS123';", "const sCode = (req.session && req.session.school_code) || '';");

// services/bookMetadataService.js
replaceInFile('services/bookMetadataService.js', "const sCode = schoolCode || 'DPS123';", "const sCode = schoolCode || '';");

console.log('--- Finished Cleaning Up Variable Fallbacks ---');
