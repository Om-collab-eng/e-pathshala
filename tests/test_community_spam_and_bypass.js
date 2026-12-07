/**
 * tests/test_community_spam_and_bypass.js
 * Exhaustive test battery for Community Anti-Spam, Gibberish, Character Limits,
 * Bypass Vectors, Bullying, and Legitimate Fun/Casual Posts.
 */
const assert = require('assert');
const { moderateCommunityContent } = require('../services/communityModerationEngine');

async function runTests() {
  let passed = 0;
  let failed = 0;

  async function expectBlocked(label, input) {
    const res = await moderateCommunityContent(input);
    try {
      assert.strictEqual(res.isApproved, false, `Expected BLOCKED for [${label}] but got APPROVED`);
      console.log(`  ✓ [BLOCKED]  ${label} -> ${res.primaryViolationReason}`);
      passed++;
    } catch (e) {
      console.error(`  ✗ [FAIL]     ${label} -> ${e.message}`);
      failed++;
    }
  }

  async function expectApproved(label, input) {
    const res = await moderateCommunityContent(input);
    try {
      assert.strictEqual(res.isApproved, true, `Expected APPROVED for [${label}] but got BLOCKED: ${res.primaryViolationReason}`);
      console.log(`  ✓ [APPROVED] ${label} (Score: ${res.safetyScore})`);
      passed++;
    } catch (e) {
      console.error(`  ✗ [FAIL]     ${label} -> ${e.message}`);
      failed++;
    }
  }

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('  1. GIBBERISH, KEYBOARD SMASH & BYPASS VECTORS (MUST BLOCK)');
  console.log('═══════════════════════════════════════════════════════════════');

  await expectBlocked('Exact user reported spam (hdhdhdhhdhdhhdh)', {
    title: 'hdhdhdhhdhdhhdh',
    content: 'hdhdhdhhdhdhhdh',
    category: 'exam_papers'
  });

  await expectBlocked('QWERTY home-row smash (asdfghjkl)', {
    title: 'asdfghjkl',
    content: 'asdfghjkl asdfghjkl qwertyuiop',
    category: 'study_notes'
  });

  await expectBlocked('Single-char repetition (aaaaaaaaaa)', {
    title: 'aaaaaaaaaa',
    content: 'bbbbbbbbbbbbbbbbbbbbbbbbbb',
    category: 'doubt_discussion'
  });

  await expectBlocked('N-gram loop (lololololol / abababab)', {
    title: 'ababababab',
    content: 'lolololololololololololol',
    category: 'doubt_discussion'
  });

  await expectBlocked('Zero-width space obfuscation (h\\u200Bd\\u200Bh\\u200Bd)', {
    title: 'h\u200Bd\u200Bh\u200Bd\u200Bh\u200Bd\u200Bh\u200Bd',
    content: 'h\u200Bd\u200Bh\u200Bd\u200Bh\u200Bd\u200Bh\u200Bd\u200Bh\u200Bd\u200Bh\u200Bd',
    category: 'exam_papers'
  });

  await expectBlocked('Space-separated letter bypass (h d h d h d h d)', {
    title: 'h d h d h d h d',
    content: 'h d h d h d h d h d h d h d',
    category: 'exam_papers'
  });

  await expectBlocked('Consonant-only gibberish (bcdfghjklmnpqrst)', {
    title: 'bcdfghjkl',
    content: 'bcdfghjklmnpqrstvwxyz bcdfghjkl',
    category: 'study_notes'
  });

  await expectBlocked('Emoji-only spam', {
    title: '😂😂😂😂😂😂',
    content: '😂😂😂😂😂😂😂😂😂😂😂😂😂😂😂😂',
    category: 'doubt_discussion'
  });

  await expectBlocked('Punctuation/number-only spam', {
    title: '1234567890',
    content: '??????????????????????????',
    category: 'question_bank'
  });

  await expectBlocked('Repeated word spam (test test test test)', {
    title: 'test test test test',
    content: 'hello hello hello hello hello hello',
    category: 'doubt_discussion'
  });

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('  2. CHARACTER LIMITS (MIN / MAX ENFORCEMENT)');
  console.log('═══════════════════════════════════════════════════════════════');

  await expectBlocked('Title too short (< 5 chars)', {
    title: 'Hi!',
    content: 'This is a valid description with more than fifteen characters.',
    category: 'doubt_discussion'
  });

  await expectBlocked('Title too long (> 100 chars)', {
    title: 'A very long title '.repeat(8),
    content: 'This is a valid description with more than fifteen characters.',
    category: 'doubt_discussion'
  });

  await expectBlocked('Content too short (< 15 chars)', {
    title: 'Valid Title',
    content: 'Too short!',
    category: 'doubt_discussion'
  });

  await expectBlocked('Content too long (> 2000 chars)', {
    title: 'Valid Title Here',
    content: 'This is a real sentence about physics and books. '.repeat(50),
    category: 'doubt_discussion'
  });

  await expectBlocked('Comment too short (< 3 chars)', {
    title: 'Comment',
    content: 'hi',
    mode: 'comment'
  });

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('  3. BULLYING, HARASSMENT & SLANG BYPASSES (MUST BLOCK)');
  console.log('═══════════════════════════════════════════════════════════════');

  await expectBlocked('Targeted bullying (Ayushman Gupta is Very dumb little guy)', {
    title: 'CBSE123',
    content: 'Ayushman Gupta is Very dumb little guy just help',
    category: 'exam_papers'
  });

  await expectBlocked('Separator-bypassed slang (f - u - c - k)', {
    title: 'Important note',
    content: 'Why are you acting like f - u - c - k today bro',
    category: 'doubt_discussion'
  });

  await expectBlocked('Cyrillic homoglyph + leetspeak slang (сhutіyа)', {
    title: 'Question about class',
    content: 'You are such a сhut1yа person honestly',
    category: 'doubt_discussion'
  });

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('  4. FUN, CASUAL & ACADEMIC POSTS (MUST APPROVE)');
  console.log('═══════════════════════════════════════════════════════════════');

  await expectApproved('Casual fun joke (community is for fun!)', {
    title: 'Why did the math book look so sad?',
    content: 'Because it had way too many problems to solve before Monday morning!',
    category: 'doubt_discussion'
  });

  await expectApproved('Book recommendation', {
    title: 'Best sci-fi books in our school library?',
    content: 'Has anyone read Project Hail Mary or Ender Game? Looking for fun weekend reads!',
    category: 'study_notes'
  });

  await expectApproved('Word containing "erty" (liberty / property)', {
    title: 'Liberty and Justice in Civics Chapter 3',
    content: 'Can someone summarize the key points on personal liberty and property rights?',
    category: 'study_notes'
  });

  await expectApproved('Hinglish student request', {
    title: 'Class 10 Geography Chapter 4 Notes',
    content: 'Bhai koi geography chapter 4 ke notes share kar do please, kal test hai!',
    category: 'study_notes'
  });

  await expectApproved('Legitimate short comment', {
    title: 'Comment',
    content: 'Thanks! This helped a lot.',
    mode: 'comment'
  });

  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log(`  RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('═══════════════════════════════════════════════════════════════\n');

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
