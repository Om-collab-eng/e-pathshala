const { query } = require('../db');
const aiService = require('./aiService');
const eduNotif = require('./eduNotificationService');
const { updateDailyLearningStreak } = require('./studentLearningService');

/**
 * STRICT PRIVACY BOUNDARY:
 * Battleground profiles, invitations, matches, and match history may ONLY expose:
 *   name, school_name, class_name (and match-specific progress/scores).
 * Never expose school_code, phone, email, student_id, admission_no, address, or other private fields.
 */
function sanitizePublicPlayer(row) {
  if (!row) return null;
  return {
    name: row.name || 'Student',
    school_name: row.school_name || 'Librika School',
    class_name: row.class_name || row.class || 'Student'
  };
}

async function getStudentPublicRow(userId) {
  const res = await query(
    `SELECT u.id, u.name, u.class AS class_name, u.friend_code, u.role, u.is_banned,
            COALESCE(s.name, 'Librika School') AS school_name
     FROM users u
     LEFT JOIN schools s ON LOWER(s.school_code) = LOWER(u.school_code)
     WHERE u.id = $1 LIMIT 1`,
    [userId]
  ).catch(async () => {
    return await query(
      `SELECT id, name, class AS class_name, friend_code, role, is_banned, 'Librika School' AS school_name
       FROM users WHERE id = $1 LIMIT 1`,
      [userId]
    ).catch(() => ({ rows: [] }));
  });
  return res.rows && res.rows[0] ? res.rows[0] : null;
}

const TOPIC_QUESTION_BANK = {
  mathematics: [
    { question: 'What is the value of 7² + 3²?', options: ['58', '49', '52', '64'], correct_index: 0, explanation: '49 + 9 = 58.' },
    { question: 'Solve for x: 3x + 6 = 21', options: ['5', '4', '6', '7'], correct_index: 0, explanation: '3x = 15, so x = 5.' },
    { question: 'What is the perimeter of a square with side 9 cm?', options: ['36 cm', '81 cm', '18 cm', '27 cm'], correct_index: 0, explanation: '4 × 9 = 36 cm.' },
    { question: 'Which fraction is equivalent to 0.75?', options: ['3/4', '2/3', '4/5', '5/8'], correct_index: 0, explanation: '3 divided by 4 equals 0.75.' },
    { question: 'What is the sum of interior angles of a triangle?', options: ['180°', '360°', '90°', '270°'], correct_index: 0, explanation: 'A triangle\'s interior angles always total 180°.' }
  ],
  science: [
    { question: 'What is the chemical symbol for Water?', options: ['H2O', 'CO2', 'O2', 'NaCl'], correct_index: 0, explanation: 'Water consists of two hydrogen atoms and one oxygen atom.' },
    { question: 'Which organelle is called the powerhouse of the cell?', options: ['Mitochondria', 'Nucleus', 'Ribosome', 'Golgi body'], correct_index: 0, explanation: 'Mitochondria generate ATP energy for the cell.' },
    { question: 'Which force pulls objects toward the center of the Earth?', options: ['Gravity', 'Friction', 'Magnetism', 'Tension'], correct_index: 0, explanation: 'Gravitational force attracts masses toward Earth.' },
    { question: 'What part of a plant absorbs water and minerals from soil?', options: ['Roots', 'Leaves', 'Petals', 'Stomata'], correct_index: 0, explanation: 'Roots anchor the plant and absorb water/nutrients.' },
    { question: 'Sound travels fastest through which medium?', options: ['Solids', 'Liquids', 'Gases', 'Vacuum'], correct_index: 0, explanation: 'Particles are packed closest together in solids.' }
  ],
  history: [
    { question: 'Who was the first Prime Minister of independent India?', options: ['Jawaharlal Nehru', 'Mahatma Gandhi', 'Sardar Patel', 'B.R. Ambedkar'], correct_index: 0, explanation: 'Jawaharlal Nehru took office on August 15, 1947.' },
    { question: 'Which ancient river valley civilization flourished in Mohenjo-daro and Harappa?', options: ['Indus Valley Civilization', 'Mesopotamia', 'Roman Empire', 'Inca Empire'], correct_index: 0, explanation: 'Harappa and Mohenjo-daro were major Indus Valley cities.' },
    { question: 'In which year did India adopt its Constitution (Republic Day)?', options: ['1950', '1947', '1948', '1952'], correct_index: 0, explanation: 'The Constitution came into effect on 26 January 1950.' },
    { question: 'Who invented the movable-type printing press in Europe around 1440?', options: ['Johannes Gutenberg', 'Galileo Galilei', 'Isaac Newton', 'Leonardo da Vinci'], correct_index: 0, explanation: 'Gutenberg\'s printing press revolutionized book production.' },
    { question: 'The Magna Carta was signed in 1215 in which country?', options: ['England', 'France', 'Spain', 'Italy'], correct_index: 0, explanation: 'King John of England sealed the Magna Carta in 1215.' }
  ],
  geography: [
    { question: 'Which is the largest ocean on Earth?', options: ['Pacific Ocean', 'Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean'], correct_index: 0, explanation: 'The Pacific Ocean covers about one-third of Earth\'s surface.' },
    { question: 'Which line of latitude divides Earth into Northern and Southern Hemispheres?', options: ['Equator', 'Prime Meridian', 'Tropic of Cancer', 'Arctic Circle'], correct_index: 0, explanation: 'The Equator sits at 0° latitude.' },
    { question: 'Which mountain range separates India from the Tibetan Plateau?', options: ['Himalayas', 'Andes', 'Alps', 'Rockies'], correct_index: 0, explanation: 'The Himalayas form India\'s northern mountain barrier.' },
    { question: 'Which is the largest desert in the world (non-polar)?', options: ['Sahara', 'Thar', 'Gobi', 'Kalahari'], correct_index: 0, explanation: 'The Sahara spans roughly 9.2 million sq km across North Africa.' },
    { question: 'What is the capital city of Japan?', options: ['Tokyo', 'Kyoto', 'Osaka', 'Seoul'], correct_index: 0, explanation: 'Tokyo is Japan\'s capital.' }
  ],
  literature: [
    { question: 'Who wrote "The Jungle Book"?', options: ['Rudyard Kipling', 'Charles Dickens', 'Mark Twain', 'Jules Verne'], correct_index: 0, explanation: 'Rudyard Kipling published The Jungle Book in 1894.' },
    { question: 'In Shakespeare\'s plays, what is a 14-line poem with a fixed rhyme scheme called?', options: ['Sonnet', 'Haiku', 'Limerick', 'Ballad'], correct_index: 0, explanation: 'A sonnet has 14 lines.' },
    { question: 'Who authored "Gitanjali", winning the 1913 Nobel Prize in Literature?', options: ['Rabindranath Tagore', 'Premchand', 'Sarojini Naidu', 'Bankim Chandra'], correct_index: 0, explanation: 'Rabindranath Tagore won the 1913 Nobel Prize for Gitanjali.' },
    { question: 'Which detective was created by Sir Arthur Conan Doyle?', options: ['Sherlock Holmes', 'Hercule Poirot', 'Nancy Drew', 'Feluda'], correct_index: 0, explanation: 'Sherlock Holmes debuted in A Study in Scarlet (1887).' },
    { question: 'What is the term for giving human qualities to non-human things in poetry?', options: ['Personification', 'Alliteration', 'Onomatopoeia', 'Hyperbole'], correct_index: 0, explanation: 'Personification attributes human traits to objects or ideas.' }
  ],
  coding: [
    { question: 'In binary, what decimal number does 1010 represent?', options: ['10', '8', '12', '6'], correct_index: 0, explanation: '8 + 0 + 2 + 0 = 10.' },
    { question: 'Which data structure follows Last-In, First-Out (LIFO)?', options: ['Stack', 'Queue', 'Linked List', 'Hash Table'], correct_index: 0, explanation: 'A Stack pushes and pops from the top (LIFO).' },
    { question: 'What does HTML stand for?', options: ['HyperText Markup Language', 'HighText Machine Language', 'Hyperlink Text Mode', 'Home Tool Markup Language'], correct_index: 0, explanation: 'HTML is HyperText Markup Language.' },
    { question: 'What is the time complexity of binary search on a sorted array of n items?', options: ['O(log n)', 'O(n)', 'O(n^2)', 'O(1)'], correct_index: 0, explanation: 'Binary search halves the search space each step.' },
    { question: 'Which keyword declares a constant variable in JavaScript?', options: ['const', 'var', 'let', 'static'], correct_index: 0, explanation: 'const creates a block-scoped constant binding.' }
  ],
  grammar: [
    { question: 'Choose the correct plural of "child":', options: ['children', 'childs', 'childes', 'childrens'], correct_index: 0, explanation: '"children" is the irregular plural of "child".' },
    { question: 'Which sentence uses the correct homophone?', options: ['Their books are on the desk.', 'There books are on the desk.', 'They\'re books are on the desk.', 'Thier books are on the desk.'], correct_index: 0, explanation: '"Their" shows possession.' },
    { question: 'What part of speech is the word "quickly"?', options: ['Adverb', 'Noun', 'Preposition', 'Conjunction'], correct_index: 0, explanation: '"quickly" describes how an action happens.' },
    { question: 'Which punctuation mark ends an interrogative sentence?', options: ['Question mark (?)', 'Period (.)', 'Comma (,)', 'Semicolon (;)'], correct_index: 0, explanation: 'Questions end with a question mark.' },
    { question: 'Identify the synonym of "courageous":', options: ['Brave', 'Timid', 'Careless', 'Quiet'], correct_index: 0, explanation: 'Brave means having or showing courage.' }
  ],
  general_knowledge: [
    { question: 'How many colors are in a standard rainbow?', options: ['7', '5', '6', '8'], correct_index: 0, explanation: 'VIBGYOR has 7 colors.' },
    { question: 'Which organ in the human body pumps blood?', options: ['Heart', 'Lungs', 'Liver', 'Kidneys'], correct_index: 0, explanation: 'The heart circulates blood throughout the body.' },
    { question: 'Which planet is known as the Red Planet?', options: ['Mars', 'Jupiter', 'Venus', 'Neptune'], correct_index: 0, explanation: 'Iron oxide on Mars\'s surface gives it a reddish color.' },
    { question: 'How many continents are there on Earth?', options: ['7', '5', '6', '8'], correct_index: 0, explanation: 'Asia, Africa, North America, South America, Antarctica, Europe, Australia.' },
    { question: 'What is the hardest naturally occurring mineral?', options: ['Diamond', 'Quartz', 'Topaz', 'Iron'], correct_index: 0, explanation: 'Diamond rates 10 on the Mohs hardness scale.' }
  ]
};

async function buildQuestionsForTopic(topicSlug, topicName) {
  const bank = TOPIC_QUESTION_BANK[topicSlug] || TOPIC_QUESTION_BANK.general_knowledge;
  try {
    const prompt = `Create 5 fair, clear, age-appropriate school competition questions for topic "${topicName}".
Return ONLY a valid JSON array of 5 objects:
[{"question":"...","options":["A","B","C","D"],"correct_index":0,"explanation":"..."}]`;
    const raw = await aiService.callAI(prompt, { temperature: 0.4 }).catch(() => '');
    const m = String(raw || '').match(/\[[\s\S]*\]/);
    if (m) {
      const parsed = JSON.parse(m[0]);
      if (Array.isArray(parsed) && parsed.length === 5) {
        return parsed.map(q => ({
          question: String(q.question || '').trim(),
          options: Array.isArray(q.options) ? q.options.slice(0, 4).map(String) : ['A', 'B', 'C', 'D'],
          correct_index: Math.min(3, Math.max(0, parseInt(q.correct_index, 10) || 0)),
          explanation: String(q.explanation || '').trim()
        }));
      }
    }
  } catch (_) {}
  return bank;
}

async function getTopicsAndVotes(userId) {
  const prefs = await eduNotif.getNotificationPreferences(userId);
  const today = eduNotif.getLocalDateKey(prefs.timezone);
  const topics = (await query('SELECT id, slug, name, description, is_featured, vote_count FROM battleground_topics ORDER BY is_featured DESC, vote_count DESC, id ASC').catch(() => ({ rows: [] }))).rows || [];
  const voteRow = (await query('SELECT topic_id FROM battleground_topic_votes WHERE user_id = $1 AND vote_date = $2 LIMIT 1', [userId, today]).catch(() => ({ rows: [] }))).rows?.[0];
  return {
    topics,
    featured_topic: topics.find(t => Number(t.is_featured) === 1) || topics[0] || null,
    user_voted_topic_id: voteRow ? voteRow.topic_id : null
  };
}

async function voteForTopic(userId, topicId) {
  const prefs = await eduNotif.getNotificationPreferences(userId);
  const today = eduNotif.getLocalDateKey(prefs.timezone);
  const existing = (await query('SELECT id, topic_id FROM battleground_topic_votes WHERE user_id = $1 AND vote_date = $2 LIMIT 1', [userId, today]).catch(() => ({ rows: [] }))).rows?.[0];
  if (existing) {
    return { already_voted: true, ...(await getTopicsAndVotes(userId)) };
  }
  await query('INSERT INTO battleground_topic_votes (user_id, topic_id, vote_date) VALUES ($1, $2, $3)', [userId, topicId, today]);
  await query('UPDATE battleground_topics SET vote_count = COALESCE(vote_count, 0) + 1 WHERE id = $1', [topicId]);

  // Update featured topic to highest-voted topic
  const topRes = await query('SELECT id FROM battleground_topics ORDER BY vote_count DESC, id ASC LIMIT 1').catch(() => ({ rows: [] }));
  if (topRes.rows && topRes.rows[0]) {
    await query('UPDATE battleground_topics SET is_featured = 0').catch(() => {});
    await query('UPDATE battleground_topics SET is_featured = 1 WHERE id = $1', [topRes.rows[0].id]).catch(() => {});
  }
  return { already_voted: false, ...(await getTopicsAndVotes(userId)) };
}

/**
 * Safe in-app player search (NO phone, email, school_code, or student_id exposed)
 */
async function searchSafePlayers(userId, queryText) {
  const q = String(queryText || '').trim();
  if (q.length < 2) return [];
  const like = `%${q.toLowerCase()}%`;
  const res = await query(
    `SELECT u.id, u.name, u.class AS class_name, u.friend_code,
            COALESCE(s.name, 'Librika School') AS school_name
     FROM users u
     LEFT JOIN schools s ON LOWER(s.school_code) = LOWER(u.school_code)
     WHERE u.id != $1
       AND COALESCE(u.is_banned, 0) = 0
       AND u.role IN ('student', 'parent')
       AND (LOWER(u.name) LIKE $2 OR LOWER(COALESCE(u.friend_code, '')) LIKE $2)
     ORDER BY u.name ASC
     LIMIT 15`,
    [userId, like]
  ).catch(async () => {
    return await query(
      `SELECT id, name, class AS class_name, friend_code, 'Librika School' AS school_name
       FROM users
       WHERE id != $1 AND COALESCE(is_banned, 0) = 0 AND role IN ('student', 'parent')
         AND (LOWER(name) LIKE $2 OR LOWER(COALESCE(friend_code, '')) LIKE $2)
       ORDER BY name ASC LIMIT 15`,
      [userId, like]
    ).catch(() => ({ rows: [] }));
  });

  return (res.rows || []).map(r => ({
    player_ref: r.friend_code || `PL-${r.id}`,
    name: r.name || 'Student',
    school_name: r.school_name || 'Librika School',
    class_name: r.class_name || 'Student'
  }));
}

async function resolveUserIdByFriendRef(ref) {
  const raw = String(ref || '').trim();
  if (!raw) return null;
  if (/^PL-\d+$/i.test(raw)) {
    return parseInt(raw.slice(3), 10);
  }
  const res = await query('SELECT id FROM users WHERE LOWER(friend_code) = LOWER($1) LIMIT 1', [raw]).catch(() => ({ rows: [] }));
  return res.rows?.[0]?.id || null;
}

async function sendFriendRequest(userId, targetRef) {
  const targetId = await resolveUserIdByFriendRef(targetRef);
  if (!targetId || Number(targetId) === Number(userId)) {
    return { success: false, error: 'Could not find that student.' };
  }
  const existing = await query(
    `SELECT * FROM battleground_friends
     WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)
     LIMIT 1`,
    [userId, targetId]
  ).catch(() => ({ rows: [] }));
  if (existing.rows && existing.rows[0]) {
    if (existing.rows[0].status === 'accepted') return { success: true, status: 'accepted', message: 'Already friends!' };
    if (existing.rows[0].status === 'pending') return { success: true, status: 'pending', message: 'Friend request already pending.' };
    await query('UPDATE battleground_friends SET requester_id = $1, addressee_id = $2, status = \'pending\', updated_at = CURRENT_TIMESTAMP WHERE id = $3', [userId, targetId, existing.rows[0].id]);
    return { success: true, status: 'pending', message: 'Friend request sent!' };
  }
  await query('INSERT INTO battleground_friends (requester_id, addressee_id, status) VALUES ($1, $2, \'pending\')', [userId, targetId]);
  return { success: true, status: 'pending', message: 'Friend request sent!' };
}

async function respondFriendRequest(userId, requestId, action) {
  const reqRow = (await query('SELECT * FROM battleground_friends WHERE id = $1 AND addressee_id = $2 LIMIT 1', [requestId, userId]).catch(() => ({ rows: [] }))).rows?.[0];
  if (!reqRow) return { success: false, error: 'Friend request not found.' };
  const nextStatus = action === 'accept' ? 'accepted' : 'declined';
  await query('UPDATE battleground_friends SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [nextStatus, requestId]);
  return { success: true, status: nextStatus };
}

async function listFriendsAndRequests(userId) {
  const me = await getStudentPublicRow(userId);
  const rows = (await query(
    `SELECT bf.id AS request_id, bf.requester_id, bf.addressee_id, bf.status,
            u.id AS other_id, u.name, u.class AS class_name, u.friend_code,
            COALESCE(s.name, 'Librika School') AS school_name
     FROM battleground_friends bf
     JOIN users u ON u.id = CASE WHEN bf.requester_id = $1 THEN bf.addressee_id ELSE bf.requester_id END
     LEFT JOIN schools s ON LOWER(s.school_code) = LOWER(u.school_code)
     WHERE (bf.requester_id = $1 OR bf.addressee_id = $1)
       AND bf.status IN ('accepted', 'pending')
     ORDER BY bf.updated_at DESC`,
    [userId]
  ).catch(async () => {
    return await query(
      `SELECT bf.id AS request_id, bf.requester_id, bf.addressee_id, bf.status,
              u.id AS other_id, u.name, u.class AS class_name, u.friend_code,
              'Librika School' AS school_name
       FROM battleground_friends bf
       JOIN users u ON u.id = CASE WHEN bf.requester_id = $1 THEN bf.addressee_id ELSE bf.requester_id END
       WHERE (bf.requester_id = $1 OR bf.addressee_id = $1)
         AND bf.status IN ('accepted', 'pending')
       ORDER BY bf.updated_at DESC`,
      [userId]
    ).catch(() => ({ rows: [] }));
  })).rows || [];

  const friends = [];
  const incoming_requests = [];
  const outgoing_requests = [];

  for (const r of rows) {
    const safe = {
      request_id: r.request_id,
      player_ref: r.friend_code || `PL-${r.other_id}`,
      name: r.name || 'Student',
      school_name: r.school_name || 'Librika School',
      class_name: r.class_name || 'Student'
    };
    if (r.status === 'accepted') friends.push(safe);
    else if (Number(r.addressee_id) === Number(userId)) incoming_requests.push(safe);
    else outgoing_requests.push(safe);
  }

  return {
    my_friend_code: me?.friend_code || `PL-${userId}`,
    friends,
    incoming_requests,
    outgoing_requests
  };
}

async function sendMatchInvite(senderId, receiverRef, topicSlug = 'mathematics') {
  const receiverId = await resolveUserIdByFriendRef(receiverRef);
  if (!receiverId || Number(receiverId) === Number(senderId)) {
    return { success: false, error: 'Friend not found.' };
  }
  const friendCheck = await query(
    `SELECT id FROM battleground_friends
     WHERE status = 'accepted'
       AND ((requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1))
     LIMIT 1`,
    [senderId, receiverId]
  ).catch(() => ({ rows: [] }));
  if (!friendCheck.rows || friendCheck.rows.length === 0) {
    return { success: false, error: 'You can only invite accepted Librika friends.' };
  }

  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const ins = await query(
    `INSERT INTO battleground_invitations (sender_id, receiver_id, topic_slug, status, expires_at)
     VALUES ($1, $2, $3, 'pending', $4)`,
    [senderId, receiverId, topicSlug, expiresAt]
  );
  return { success: true, invite_id: ins.lastId, status: 'pending' };
}

async function getInvitations(userId) {
  const nowIso = new Date().toISOString();
  await query("UPDATE battleground_invitations SET status = 'expired' WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at < $1", [nowIso]).catch(() => {});

  const rows = (await query(
    `SELECT bi.id, bi.sender_id, bi.receiver_id, bi.topic_slug, bi.status, bi.match_id, bi.created_at, bi.expires_at,
            su.name AS sender_name, su.class AS sender_class, COALESCE(ss.name, 'Librika School') AS sender_school,
            ru.name AS receiver_name, ru.class AS receiver_class, COALESCE(rs.name, 'Librika School') AS receiver_school
     FROM battleground_invitations bi
     JOIN users su ON su.id = bi.sender_id
     LEFT JOIN schools ss ON LOWER(ss.school_code) = LOWER(su.school_code)
     JOIN users ru ON ru.id = bi.receiver_id
     LEFT JOIN schools rs ON LOWER(rs.school_code) = LOWER(ru.school_code)
     WHERE bi.receiver_id = $1 OR bi.sender_id = $1
     ORDER BY bi.id DESC LIMIT 20`,
    [userId]
  ).catch(async () => {
    return await query(
      `SELECT bi.id, bi.sender_id, bi.receiver_id, bi.topic_slug, bi.status, bi.match_id, bi.created_at, bi.expires_at,
              su.name AS sender_name, su.class AS sender_class, 'Librika School' AS sender_school,
              ru.name AS receiver_name, ru.class AS receiver_class, 'Librika School' AS receiver_school
       FROM battleground_invitations bi
       JOIN users su ON su.id = bi.sender_id
       JOIN users ru ON ru.id = bi.receiver_id
       WHERE bi.receiver_id = $1 OR bi.sender_id = $1
       ORDER BY bi.id DESC LIMIT 20`,
      [userId]
    ).catch(() => ({ rows: [] }));
  })).rows || [];

  return rows.map(r => ({
    id: r.id,
    direction: Number(r.receiver_id) === Number(userId) ? 'incoming' : 'outgoing',
    topic_slug: r.topic_slug,
    status: r.status,
    match_id: r.match_id || null,
    created_at: r.created_at,
    sender: { name: r.sender_name || 'Student', school_name: r.sender_school || 'Librika School', class_name: r.sender_class || 'Student' },
    receiver: { name: r.receiver_name || 'Student', school_name: r.receiver_school || 'Librika School', class_name: r.receiver_class || 'Student' }
  }));
}

async function respondToInvite(userId, inviteId, action) {
  const inv = (await query('SELECT * FROM battleground_invitations WHERE id = $1 AND receiver_id = $2 LIMIT 1', [inviteId, userId]).catch(() => ({ rows: [] }))).rows?.[0];
  if (!inv) return { success: false, error: 'Invitation not found.' };
  if (inv.status !== 'pending') return { success: false, error: `Invitation is already ${inv.status}.` };

  if (action !== 'accept') {
    await query("UPDATE battleground_invitations SET status = 'declined', updated_at = CURRENT_TIMESTAMP WHERE id = $1", [inviteId]);
    return { success: true, status: 'declined' };
  }

  const topicRow = (await query('SELECT slug, name FROM battleground_topics WHERE slug = $1 LIMIT 1', [inv.topic_slug]).catch(() => ({ rows: [] }))).rows?.[0] || { slug: 'mathematics', name: 'Mathematics' };
  const questions = await buildQuestionsForTopic(topicRow.slug, topicRow.name);
  const p1 = await getStudentPublicRow(inv.sender_id);

  const mRes = await query(
    `INSERT INTO battleground_matches
     (match_type, topic_slug, topic_name, status, player1_id, player2_id, player1_class, is_bot_opponent, questions_json, time_limit_sec, started_at)
     VALUES ('friend', $1, $2, 'active', $3, $4, $5, 0, $6, 90, CURRENT_TIMESTAMP)`,
    [topicRow.slug, topicRow.name, inv.sender_id, userId, p1?.class_name || '', JSON.stringify(questions)]
  );

  await query("UPDATE battleground_invitations SET status = 'accepted', match_id = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [mRes.lastId, inviteId]);
  return { success: true, status: 'accepted', match_id: mRes.lastId };
}

/**
 * Random 1v1 Librika-wide Matchmaking (across all schools; prefers same class first)
 */
async function enterRandomMatchmaking(userId, topicSlug = 'mathematics') {
  const me = await getStudentPublicRow(userId);
  if (!me || Number(me.is_banned) === 1 || !['student', 'parent'].includes(String(me.role || '').toLowerCase())) {
    return { success: false, error: 'You are not eligible to enter Battleground matchmaking.' };
  }

  const topicRow = (await query('SELECT slug, name FROM battleground_topics WHERE slug = $1 LIMIT 1', [topicSlug]).catch(() => ({ rows: [] }))).rows?.[0] || { slug: 'mathematics', name: 'Mathematics' };

  // Look for an open 'waiting' random match from another student (prefer same class first)
  const waitingRows = (await query(
    `SELECT * FROM battleground_matches
     WHERE status = 'waiting' AND match_type = 'random' AND player1_id != $1
     ORDER BY CASE WHEN LOWER(COALESCE(player1_class, '')) = LOWER($2) THEN 0 ELSE 1 END, id ASC
     LIMIT 1`,
    [userId, me.class_name || '']
  ).catch(() => ({ rows: [] }))).rows || [];

  if (waitingRows.length > 0) {
    const m = waitingRows[0];
    await query(
      `UPDATE battleground_matches
       SET player2_id = $1, status = 'active', started_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND status = 'waiting'`,
      [userId, m.id]
    );
    return { success: true, status: 'active', match_id: m.id };
  }

  // Cancel any stale waiting room owned by this student
  await query("UPDATE battleground_matches SET status = 'cancelled' WHERE player1_id = $1 AND status = 'waiting'", [userId]).catch(() => {});

  const questions = await buildQuestionsForTopic(topicRow.slug, topicRow.name);
  const ins = await query(
    `INSERT INTO battleground_matches
     (match_type, topic_slug, topic_name, status, player1_id, player1_class, is_bot_opponent, questions_json, time_limit_sec)
     VALUES ('random', $1, $2, 'waiting', $3, $4, 0, $5, 90)`,
    [topicRow.slug, topicRow.name, userId, me.class_name || '', JSON.stringify(questions)]
  );

  return { success: true, status: 'waiting', match_id: ins.lastId };
}

async function cancelMatchmaking(userId, matchId) {
  await query("UPDATE battleground_matches SET status = 'cancelled' WHERE id = $1 AND player1_id = $2 AND status = 'waiting'", [matchId, userId]).catch(() => {});
  return { success: true, status: 'cancelled' };
}

/**
 * Clearly labeled Practice Bot fallback when no human opponent is currently available
 */
async function startPracticeBotMatch(userId, matchId = null, topicSlug = 'mathematics') {
  if (matchId) {
    await query("UPDATE battleground_matches SET status = 'cancelled' WHERE id = $1 AND player1_id = $2 AND status = 'waiting'", [matchId, userId]).catch(() => {});
  }
  const me = await getStudentPublicRow(userId);
  const topicRow = (await query('SELECT slug, name FROM battleground_topics WHERE slug = $1 LIMIT 1', [topicSlug]).catch(() => ({ rows: [] }))).rows?.[0] || { slug: 'mathematics', name: 'Mathematics' };
  const questions = await buildQuestionsForTopic(topicRow.slug, topicRow.name);

  const ins = await query(
    `INSERT INTO battleground_matches
     (match_type, topic_slug, topic_name, status, player1_id, player1_class, is_bot_opponent, bot_name, questions_json, time_limit_sec, started_at)
     VALUES ('bot', $1, $2, 'active', $3, $4, 1, 'LibraBot (Practice AI)', $5, 90, CURRENT_TIMESTAMP)`,
    [topicRow.slug, topicRow.name, userId, me?.class_name || '', JSON.stringify(questions)]
  );

  return { success: true, status: 'active', match_id: ins.lastId, is_bot_opponent: true, bot_name: 'LibraBot (Practice AI)' };
}

async function getMatchState(userId, matchId) {
  const m = (await query('SELECT * FROM battleground_matches WHERE id = $1 AND (player1_id = $2 OR player2_id = $2) LIMIT 1', [matchId, userId]).catch(() => ({ rows: [] }))).rows?.[0];
  if (!m) return null;

  const isP1 = Number(m.player1_id) === Number(userId);
  const p1 = sanitizePublicPlayer(await getStudentPublicRow(m.player1_id));
  const p2 = Number(m.is_bot_opponent) === 1
    ? { name: m.bot_name || 'LibraBot (Practice AI)', school_name: 'Practice Bot', class_name: 'AI Bot', is_bot: true }
    : (m.player2_id ? sanitizePublicPlayer(await getStudentPublicRow(m.player2_id)) : null);

  const questionsRaw = JSON.parse(m.questions_json || '[]');
  const myFinished = isP1 ? Number(m.p1_finished) === 1 : Number(m.p2_finished) === 1;
  const revealAnswers = m.status === 'completed' || myFinished;

  return {
    id: m.id,
    match_type: m.match_type,
    topic_slug: m.topic_slug,
    topic_name: m.topic_name,
    status: m.status,
    time_limit_sec: m.time_limit_sec,
    is_bot_opponent: Number(m.is_bot_opponent) === 1,
    you_are: isP1 ? 'p1' : 'p2',
    player1: p1,
    player2: p2,
    progress: {
      p1: { answered: m.p1_answered, correct: m.p1_correct, score: m.p1_score, finished: Number(m.p1_finished) === 1 },
      p2: { answered: m.p2_answered, correct: m.p2_correct, score: m.p2_score, finished: Number(m.p2_finished) === 1 }
    },
    winner_side: m.status === 'completed'
      ? (m.winner_id === null ? 'draw' : (Number(m.winner_id) === Number(m.player1_id) ? 'p1' : 'p2'))
      : null,
    questions: questionsRaw.map((q, idx) => ({
      index: idx,
      question: q.question,
      options: q.options,
      ...(revealAnswers ? { correct_index: q.correct_index, explanation: q.explanation } : {})
    }))
  };
}

async function updateMatchProgress(userId, matchId, answeredCount, partialAnswers = []) {
  const m = (await query('SELECT * FROM battleground_matches WHERE id = $1 AND (player1_id = $2 OR player2_id = $2) LIMIT 1', [matchId, userId]).catch(() => ({ rows: [] }))).rows?.[0];
  if (!m || m.status !== 'active') return null;

  const questions = JSON.parse(m.questions_json || '[]');
  let correct = 0;
  for (let i = 0; i < Math.min(partialAnswers.length, questions.length); i++) {
    if (partialAnswers[i] !== null && partialAnswers[i] !== undefined && parseInt(partialAnswers[i], 10) === questions[i].correct_index) {
      correct++;
    }
  }
  const score = correct * 10;
  const isP1 = Number(m.player1_id) === Number(userId);
  if (isP1) {
    await query('UPDATE battleground_matches SET p1_answered = $1, p1_correct = $2, p1_score = $3 WHERE id = $4', [answeredCount, correct, score, matchId]);
  } else {
    await query('UPDATE battleground_matches SET p2_answered = $1, p2_correct = $2, p2_score = $3 WHERE id = $4', [answeredCount, correct, score, matchId]);
  }
  return await getMatchState(userId, matchId);
}

async function submitMatchAnswers(userId, matchId, answers = [], timezone = 'Asia/Kolkata') {
  const m = (await query('SELECT * FROM battleground_matches WHERE id = $1 AND (player1_id = $2 OR player2_id = $2) LIMIT 1', [matchId, userId]).catch(() => ({ rows: [] }))).rows?.[0];
  if (!m) return { success: false, error: 'Match not found.' };

  const questions = JSON.parse(m.questions_json || '[]');
  let correct = 0;
  for (let i = 0; i < questions.length; i++) {
    if (answers[i] !== null && answers[i] !== undefined && parseInt(answers[i], 10) === questions[i].correct_index) {
      correct++;
    }
  }
  const score = correct * 10;
  const isP1 = Number(m.player1_id) === Number(userId);

  if (isP1) {
    await query(
      'UPDATE battleground_matches SET p1_answered = $1, p1_correct = $2, p1_score = $3, p1_answers_json = $4, p1_finished = 1 WHERE id = $5',
      [questions.length, correct, score, JSON.stringify(answers), matchId]
    );
  } else {
    await query(
      'UPDATE battleground_matches SET p2_answered = $1, p2_correct = $2, p2_score = $3, p2_answers_json = $4, p2_finished = 1 WHERE id = $5',
      [questions.length, correct, score, JSON.stringify(answers), matchId]
    );
  }

  // If Practice Bot match, auto-complete bot score fairly (e.g. 3/5 or 4/5)
  if (Number(m.is_bot_opponent) === 1) {
    const botCorrect = Math.min(questions.length, Math.max(2, Math.floor(Math.random() * 3) + 2));
    await query(
      'UPDATE battleground_matches SET p2_answered = $1, p2_correct = $2, p2_score = $3, p2_finished = 1 WHERE id = $4',
      [questions.length, botCorrect, botCorrect * 10, matchId]
    );
  }

  const refreshed = (await query('SELECT * FROM battleground_matches WHERE id = $1 LIMIT 1', [matchId])).rows[0];
  let streakInfo = null;

  if (Number(refreshed.p1_finished) === 1 && Number(refreshed.p2_finished) === 1 && refreshed.status !== 'completed') {
    let winnerId = null;
    if (refreshed.p1_score > refreshed.p2_score) winnerId = refreshed.player1_id;
    else if (refreshed.p2_score > refreshed.p1_score) winnerId = refreshed.player2_id || -1;

    await query(
      "UPDATE battleground_matches SET status = 'completed', winner_id = $1, completed_at = CURRENT_TIMESTAMP WHERE id = $2",
      [winnerId, matchId]
    );

    // Update streaks for human player(s)
    const p1Won = winnerId !== null && Number(winnerId) === Number(refreshed.player1_id);
    const isDraw = winnerId === null;
    const s1 = await updateDailyLearningStreak(refreshed.player1_id, { won: p1Won, draw: isDraw, isMatch: true, timezone });
    let s2 = null;
    if (refreshed.player2_id && Number(refreshed.is_bot_opponent) === 0) {
      const p2Won = winnerId !== null && Number(winnerId) === Number(refreshed.player2_id);
      s2 = await updateDailyLearningStreak(refreshed.player2_id, { won: p2Won, draw: isDraw, isMatch: true, timezone });
    }
    streakInfo = isP1 ? s1 : s2;
  } else {
    // Even if waiting for friend to finish, record today's attempt streak cleanly
    streakInfo = await updateDailyLearningStreak(userId, { won: true, draw: true, isMatch: false, timezone });
  }

  return {
    success: true,
    match: await getMatchState(userId, matchId),
    streak: streakInfo
  };
}

async function getMatchHistory(userId) {
  const rows = (await query(
    `SELECT bm.*,
            u1.name AS p1_name, u1.class AS p1_class, COALESCE(s1.name, 'Librika School') AS p1_school,
            u2.name AS p2_name, u2.class AS p2_class, COALESCE(s2.name, 'Librika School') AS p2_school
     FROM battleground_matches bm
     LEFT JOIN users u1 ON u1.id = bm.player1_id
     LEFT JOIN schools s1 ON LOWER(s1.school_code) = LOWER(u1.school_code)
     LEFT JOIN users u2 ON u2.id = bm.player2_id
     LEFT JOIN schools s2 ON LOWER(s2.school_code) = LOWER(u2.school_code)
     WHERE (bm.player1_id = $1 OR bm.player2_id = $1)
       AND bm.status = 'completed'
     ORDER BY bm.completed_at DESC
     LIMIT 25`,
    [userId]
  ).catch(async () => {
    return await query(
      `SELECT bm.*,
              u1.name AS p1_name, u1.class AS p1_class, 'Librika School' AS p1_school,
              u2.name AS p2_name, u2.class AS p2_class, 'Librika School' AS p2_school
       FROM battleground_matches bm
       LEFT JOIN users u1 ON u1.id = bm.player1_id
       LEFT JOIN users u2 ON u2.id = bm.player2_id
       WHERE (bm.player1_id = $1 OR bm.player2_id = $1)
         AND bm.status = 'completed'
       ORDER BY bm.completed_at DESC
       LIMIT 25`,
      [userId]
    ).catch(() => ({ rows: [] }));
  })).rows || [];

  return rows.map(r => {
    const isP1 = Number(r.player1_id) === Number(userId);
    const opponent = isP1
      ? (Number(r.is_bot_opponent) === 1
        ? { name: r.bot_name || 'LibraBot (Practice AI)', school_name: 'Practice Bot', class_name: 'AI Bot', is_bot: true }
        : { name: r.p2_name || 'Student', school_name: r.p2_school || 'Librika School', class_name: r.p2_class || 'Student' })
      : { name: r.p1_name || 'Student', school_name: r.p1_school || 'Librika School', class_name: r.p1_class || 'Student' };

    const myScore = isP1 ? r.p1_score : r.p2_score;
    const oppScore = isP1 ? r.p2_score : r.p1_score;
    const result = r.winner_id === null ? 'draw' : (Number(r.winner_id) === Number(userId) ? 'win' : 'loss');

    return {
      id: r.id,
      date: r.completed_at || r.created_at,
      topic: r.topic_name,
      match_type: r.match_type,
      opponent,
      my_score: myScore,
      opponent_score: oppScore,
      result
    };
  });
}

async function getStudentStreak(userId) {
  const row = (await query('SELECT * FROM student_streaks WHERE user_id = $1 LIMIT 1', [userId]).catch(() => ({ rows: [] }))).rows?.[0];
  return row || {
    current_streak: 0,
    longest_streak: 0,
    last_attempt_date: null,
    loss_streak: 0,
    total_wins: 0,
    total_losses: 0,
    total_draws: 0,
    total_matches: 0
  };
}

module.exports = {
  sanitizePublicPlayer,
  getTopicsAndVotes,
  voteForTopic,
  searchSafePlayers,
  sendFriendRequest,
  respondFriendRequest,
  listFriendsAndRequests,
  sendMatchInvite,
  getInvitations,
  respondToInvite,
  enterRandomMatchmaking,
  cancelMatchmaking,
  startPracticeBotMatch,
  getMatchState,
  updateMatchProgress,
  submitMatchAnswers,
  getMatchHistory,
  getStudentStreak
};
