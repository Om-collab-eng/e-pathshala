const express = require('express');
const router = express.Router();
const QRCode = require('qrcode');
const db = require('../db');

let _userColsPromise = null;

async function getUsersTableColumns() {
  if (_userColsPromise) return _userColsPromise;
  _userColsPromise = (async () => {
    try {
      // Ensure digital_pass_token column exists (SQLite / MySQL / Postgres safe)
      await db.query('ALTER TABLE users ADD COLUMN digital_pass_token VARCHAR(120)').catch(() => {});
    } catch (e) {}

    const cols = new Set();
    try {
      // Try SQLite PRAGMA first
      const pRes = await db.query('PRAGMA table_info(users)').catch(() => null);
      if (pRes && Array.isArray(pRes.rows) && pRes.rows.length > 0 && pRes.rows[0].name) {
        pRes.rows.forEach(r => cols.add(String(r.name).toLowerCase()));
        return cols;
      }
    } catch (e) {}

    try {
      // Try MySQL / Postgres information_schema
      const iRes = await db.query(
        "SELECT column_name FROM information_schema.columns WHERE table_name = 'users'"
      ).catch(() => null);
      if (iRes && Array.isArray(iRes.rows) && iRes.rows.length > 0) {
        iRes.rows.forEach(r => cols.add(String(r.column_name || r.COLUMN_NAME).toLowerCase()));
        return cols;
      }
    } catch (e) {}

    try {
      // Fallback: sample one row
      const sRes = await db.query('SELECT * FROM users LIMIT 1').catch(() => null);
      if (sRes && sRes.rows && sRes.rows[0]) {
        Object.keys(sRes.rows[0]).forEach(k => cols.add(String(k).toLowerCase()));
        return cols;
      }
    } catch (e) {}

    // Minimal safe defaults
    ['id', 'name', 'role', 'email', 'phone', 'school_code', 'admission_no', 'digital_pass_token'].forEach(c => cols.add(c));
    return cols;
  })();
  return _userColsPromise;
}

function buildBadgeNumber(user) {
  if (!user) return 'LIB-0000';
  const role = String(user.role || 'member').toLowerCase();
  const prefix =
    role === 'student' || role === 'parent' ? 'STD' :
    role === 'librarian' ? 'LIB' :
    role === 'admin' || role === 'school_admin' ? 'ADM' :
    role === 'personal' || role === 'owner' ? 'PER' :
    role.includes('super') ? 'SA' : 'USR';
  if (user.admission_no) return user.admission_no;
  if (user.employee_id) return user.employee_id;
  return `${prefix}-${String(user.id || 1).padStart(4, '0')}`;
}

function isUserActive(user) {
  if (!user) return false;
  const b = user.is_banned;
  return !(b === true || b === 1 || String(b || '').toLowerCase() === 'true' || String(b || '') === '1');
}

function buildRoleLabel(role) {
  const r = String(role || 'member').toLowerCase();
  if (r === 'student' || r === 'parent') return 'Student / Parent Member';
  if (r === 'librarian') return 'Librarian';
  if (r === 'admin' || r === 'school_admin') return 'School Administrator';
  if (r === 'personal' || r === 'owner') return 'Personal Library Owner';
  if (r.includes('super')) return 'Super Administrator';
  return r.toUpperCase();
}

async function ensurePassToken(user) {
  if (user.digital_pass_token) return user.digital_pass_token;
  const token = `LBR-${buildBadgeNumber(user)}-${String(user.id || 1)}`.replace(/[^A-Za-z0-9_-]/g, '');
  const cols = await getUsersTableColumns();
  if (cols.has('digital_pass_token')) {
    await db.query('UPDATE users SET digital_pass_token = $1 WHERE id = $2', [token, user.id]).catch(() => {});
  }
  return token;
}

function extractTokenValue(rawInput) {
  let s = String(rawInput || '').trim();
  if (!s) return '';
  const idx = s.indexOf('/id-verify/');
  if (idx !== -1) {
    s = s.slice(idx + '/id-verify/'.length);
  }
  s = s.split('?')[0].split('#')[0].replace(/\/+$/, '');
  try {
    s = decodeURIComponent(s);
  } catch (e) {}
  return s.trim();
}

function extractCandidateIdFromSyntheticToken(token) {
  // Matches LBR-PER-0001, LBR-SA-0001, STD-0001, LIB-0001, ADM-0001, PER-0001, SA-0001, USR-0001
  let m = /^(?:LBR-)?(?:STD|LIB|ADM|PER|SA|USR)-0*(\d+)$/i.exec(token);
  if (m) return Number(m[1]);
  // Matches LBR-<BADGE>-<ID>
  m = /^LBR-.+-(\d+)$/i.exec(token);
  if (m) return Number(m[1]);
  return null;
}

function userMatchesSyntheticToken(user, token) {
  if (!user || !token) return false;
  const upper = token.toUpperCase();
  const idStr = String(user.id || 1);
  const paddedId = idStr.padStart(4, '0');
  const badge = buildBadgeNumber(user).toUpperCase();
  const generatedToken = `LBR-${badge}-${idStr}`.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
  const role = String(user.role || '').toLowerCase();

  if (upper === badge || upper === generatedToken) return true;
  if ((role === 'personal' || role === 'owner') && (upper === `PER-${paddedId}` || upper === `LBR-PER-${paddedId}`)) return true;
  if (role.includes('super') && (upper === `SA-${paddedId}` || upper === `LBR-SA-${paddedId}`)) return true;
  if ((role === 'admin' || role === 'school_admin') && (upper === `ADM-${paddedId}` || upper === `LBR-ADM-${paddedId}`)) return true;
  if (role === 'librarian' && (upper === `LIB-${paddedId}` || upper === `LBR-LIB-${paddedId}`)) return true;
  if ((role === 'student' || role === 'parent') && (upper === `STD-${paddedId}` || upper === `LBR-STD-${paddedId}`)) return true;
  return false;
}

async function findUserByPassTokenOrBadge(rawQuery, options = {}) {
  const q = extractTokenValue(rawQuery);
  if (!q) return null;

  const cols = await getUsersTableColumns();
  const desiredCols = [
    'id', 'name', 'role', 'email', 'phone', 'school_code',
    'admission_no', 'employee_id', 'student_id', 'username',
    'class', 'section', 'profile_picture', 'avatar_id',
    'digital_pass_token', 'is_banned', 'status', 'profile_complete'
  ];
  const selectCols = desiredCols.filter(c => cols.has(c));
  if (!selectCols.includes('id')) selectCols.unshift('id');
  const selectSql = selectCols.join(', ');

  const matchCols = ['digital_pass_token', 'admission_no', 'employee_id', 'student_id', 'username']
    .filter(c => cols.has(c));

  const whereParts = matchCols.map(c => `LOWER(${c}) = LOWER($1)`);
  const params = [q];

  if (options.allowNumericId && /^\d+$/.test(q)) {
    whereParts.push(`id = $2`);
    params.push(Number(q));
  }

  if (whereParts.length > 0) {
    const uRes = await db.query(
      `SELECT ${selectSql} FROM users WHERE ${whereParts.join(' OR ')} LIMIT 1`,
      params
    ).catch(() => ({ rows: [] }));
    if (uRes && uRes.rows && uRes.rows[0]) {
      return uRes.rows[0];
    }
  }

  // Fallback: resolve synthetic badge/token formats (e.g. LBR-PER-0001, STD-0001, LBR-STD-0001-1)
  const candidateId = extractCandidateIdFromSyntheticToken(q);
  if (candidateId && Number.isFinite(candidateId) && candidateId > 0) {
    const cRes = await db.query(
      `SELECT ${selectSql} FROM users WHERE id = $1 LIMIT 1`,
      [candidateId]
    ).catch(() => ({ rows: [] }));
    const candidate = cRes && cRes.rows && cRes.rows[0];
    if (candidate && userMatchesSyntheticToken(candidate, q)) {
      return candidate;
    }
  }

  return null;
}

async function generateQrSvg(text) {
  return QRCode.toString(String(text || 'https://librika.in').slice(0, 500), {
    type: 'svg',
    margin: 1,
    width: 180,
    color: { dark: '#0B2545', light: '#FFFFFF' }
  });
}

// Public QR SVG endpoint (no auth required so any card/verify view can fetch it)
router.get('/api/id-card/qr', async (req, res) => {
  try {
    const text = String(req.query.text || 'https://librika.in').slice(0, 500);
    const svg = await generateQrSvg(text);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(svg);
  } catch (err) {
    return res.status(500).type('image/svg+xml').send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>');
  }
});

// Logged-in user's ID Card data
router.get('/api/id-card/me', async (req, res) => {
  if (!req.session || !req.session.user_id) {
    return res.status(401).json({ status: 'error', message: 'Not authenticated' });
  }
  try {
    const cols = await getUsersTableColumns();
    const desired = ['id', 'name', 'role', 'email', 'phone', 'school_code', 'admission_no', 'employee_id', 'class', 'section', 'profile_picture', 'avatar_id', 'digital_pass_token', 'is_banned'];
    const selectSql = desired.filter(c => cols.has(c)).join(', ');
    const uRes = await db.query(`SELECT ${selectSql} FROM users WHERE id = $1`, [req.session.user_id]);
    const user = uRes.rows && uRes.rows[0];
    if (!user) return res.status(404).json({ status: 'error', message: 'User not found' });

    const token = await ensurePassToken(user);
    const badge = buildBadgeNumber(user);
    let orgName = 'Librika Digital Library';
    if (user.school_code) {
      const sRes = await db.query('SELECT name FROM schools WHERE school_code = $1', [user.school_code]).catch(() => ({ rows: [] }));
      if (sRes.rows && sRes.rows[0] && sRes.rows[0].name) orgName = sRes.rows[0].name;
    }
    const origin = `${req.protocol}://${req.get('host')}`;
    const verifyUrl = `${origin}/id-verify/${encodeURIComponent(token)}`;
    const qrSvg = await generateQrSvg(verifyUrl).catch(() => '');

    return res.json({
      status: 'success',
      card: {
        id: user.id,
        name: user.name,
        role: user.role,
        role_label: buildRoleLabel(user.role),
        badge_number: badge,
        pass_token: token,
        org_name: orgName,
        school_code: user.school_code || 'GLOBAL',
        avatar_url: user.profile_picture || `/static/avatars/${user.avatar_id || 'avatar_01'}.svg`,
        active: isUserActive(user),
        verify_url: verifyUrl,
        qr_svg: qrSvg
      }
    });
  } catch (err) {
    console.error('ID Card /me error:', err);
    return res.status(500).json({ status: 'error', message: 'Failed to load ID card' });
  }
});

// Staff lookup by Badge #, Pass Token, Admission No, Employee ID, or User ID
router.get('/api/id-card/lookup/:query', async (req, res) => {
  if (!req.session || !req.session.user_id) {
    return res.status(401).json({ status: 'error', message: 'Authentication required' });
  }
  const role = String(req.session.role || '').toLowerCase();
  if (!['admin', 'librarian', 'school_admin', 'super_admin', 'superadmin', 'super_super_admin'].includes(role)) {
    return res.status(403).json({ status: 'error', message: 'Staff access required' });
  }
  try {
    const user = await findUserByPassTokenOrBadge(req.params.query, { allowNumericId: true });
    if (!user) {
      return res.status(404).json({ status: 'error', message: 'No member found matching that Badge # or QR token.' });
    }
    const loansRes = await db.query(
      'SELECT COUNT(*) as c FROM transactions WHERE user_id = $1 AND return_date IS NULL',
      [user.id]
    ).catch(() => ({ rows: [{ c: 0 }] }));

    const passToken = await ensurePassToken(user);
    return res.json({
      status: 'success',
      member: {
        id: user.id,
        name: user.name,
        role: user.role,
        role_label: buildRoleLabel(user.role),
        badge_number: buildBadgeNumber(user),
        pass_token: passToken,
        school_code: user.school_code || 'GLOBAL',
        avatar_url: user.profile_picture || `/static/avatars/${user.avatar_id || 'avatar_01'}.svg`,
        active: isUserActive(user),
        active_loans: Number((loansRes.rows && loansRes.rows[0] && loansRes.rows[0].c) || 0)
      }
    });
  } catch (err) {
    console.error('ID Card lookup error:', err);
    return res.status(500).json({ status: 'error', message: 'Lookup failed' });
  }
});

// Authenticated Staff / Owner QR Verification Page
router.get('/id-verify/:token', async (req, res) => {
  if (!req.session || !req.session.user_id) {
    return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl || '/'));
  }
  try {
    const rawToken = String(req.params.token || '').trim();
    const user = await findUserByPassTokenOrBadge(rawToken, { allowNumericId: false });
    if (!user) {
      return res.status(404).render('id_verify', { found: false, token: rawToken, card: null });
    }

    const viewerRole = String(req.session.role || '').toLowerCase().trim();
    const isSelf = String(req.session.user_id) === String(user.id);
    const isSuper = viewerRole === 'super_admin' || viewerRole === 'superadmin';
    const isSchoolStaff = ['admin', 'librarian', 'school_admin'].includes(viewerRole) &&
      (!user.school_code || user.school_code === 'GLOBAL' || String(req.session.school_code || '').toLowerCase() === String(user.school_code || '').toLowerCase());
    if (!isSelf && !isSuper && !isSchoolStaff) {
      return res.status(403).render('id_verify', { found: false, token: 'Access Denied (Staff or Card Owner Login Required)', card: null });
    }

    const passToken = await ensurePassToken(user);
    let orgName = 'Librika Digital Library';
    if (user.school_code) {
      const sRes = await db.query('SELECT name FROM schools WHERE school_code = $1', [user.school_code]).catch(() => ({ rows: [] }));
      if (sRes.rows && sRes.rows[0] && sRes.rows[0].name) orgName = sRes.rows[0].name;
    }

    const verifyPath = `/id-verify/${encodeURIComponent(passToken)}`;
    const qrSvg = await generateQrSvg(verifyPath).catch(() => '');

    return res.render('id_verify', {
      found: true,
      token: rawToken,
      card: {
        id: user.id,
        name: user.name,
        role_label: buildRoleLabel(user.role),
        badge_number: buildBadgeNumber(user),
        pass_token: passToken,
        org_name: orgName,
        avatar_url: user.profile_picture || `/static/avatars/${user.avatar_id || 'avatar_01'}.svg`,
        active: isUserActive(user),
        qr_svg: qrSvg
      }
    });
  } catch (err) {
    console.error('ID verify error:', err);
    return res.status(500).render('id_verify', { found: false, token: req.params.token, card: null });
  }
});

module.exports = router;
module.exports.findUserByPassTokenOrBadge = findUserByPassTokenOrBadge;
module.exports.extractTokenValue = extractTokenValue;
module.exports.ensurePassToken = ensurePassToken;
module.exports.buildBadgeNumber = buildBadgeNumber;
