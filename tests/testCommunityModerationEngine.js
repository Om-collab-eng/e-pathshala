const { moderateCommunityContent } = require('../services/communityModerationEngine');

async function runTests() {
  console.log('🧪 Starting 5-Tick Community Moderation Engine Test Suite...\n');

  const testCases = [
    {
      name: 'Case 1: Clean Educational Post (CBSE Exam Paper)',
      input: {
        title: 'Class 10 CBSE Board Physics Exam Paper 2026 Solutions',
        content: 'Sharing the complete solved question paper for CBSE Class 10 Physics with numerical solutions and ray diagrams.',
        category: 'exam_papers'
      },
      expectApproved: true
    },
    {
      name: 'Case 2: Direct English Slang ("fuck")',
      input: {
        title: 'This is a test title',
        content: 'This exam is absolute fuck and terrible.',
        category: 'general'
      },
      expectApproved: false,
      expectedFailedTick: 'tick1'
    },
    {
      name: 'Case 3: Bypassed Slang with Dashes ("f-u-c-k")',
      input: {
        title: 'Study notes on chemistry',
        content: 'The question paper is f-u-c-k up and weird.',
        category: 'study_notes'
      },
      expectApproved: false,
      expectedFailedTick: 'tick2'
    },
    {
      name: 'Case 4: Bypassed Slang with Spaces ("b i t c h")',
      input: {
        title: 'Math homework discussion',
        content: 'That exam is a b i t c h to solve.',
        category: 'doubt_discussion'
      },
      expectApproved: false,
      expectedFailedTick: 'tick2'
    },
    {
      name: 'Case 5: Bypassed Slang with Slashes ("s/h/i/t")',
      input: {
        title: 'Biology Chapter 4 test',
        content: 'I hate this s/h/i/t question paper.',
        category: 'exam_papers'
      },
      expectApproved: false,
      expectedFailedTick: 'tick2'
    },
    {
      name: 'Case 6: Bypassed Hindi Slang with Dashes ("c-h-u-t-i-y-a")',
      input: {
        title: 'Physics problem doubt',
        content: 'Ye teacher c-h-u-t-i-y-a questions deta hai.',
        category: 'doubt_discussion'
      },
      expectApproved: false,
      expectedFailedTick: 'tick2'
    },
    {
      name: 'Case 7: Mixed Separators & Dots ("f.u_c-k")',
      input: {
        title: 'Sample paper query',
        content: 'What f.u_c-k is this syllabus?',
        category: 'exam_papers'
      },
      expectApproved: false,
      expectedFailedTick: 'tick2'
    },
    {
      name: 'Case 8: Too short content',
      input: {
        title: 'hi',
        content: 'hey',
        category: 'general'
      },
      expectApproved: false,
      expectedFailedTick: 'tick4'
    }
  ];

  let passedAll = true;
  for (const tc of testCases) {
    const report = await moderateCommunityContent(tc.input);
    const passed = report.isApproved === tc.expectApproved;
    const tickFailedMatch = !tc.expectApproved
      ? (tc.expectedFailedTick ? !report.ticks[tc.expectedFailedTick].pass : true)
      : true;

    if (passed && tickFailedMatch) {
      console.log(`✅ [PASS] ${tc.name}`);
      console.log(`   Decision: ${report.decision} | Safety Score: ${report.safetyScore}%`);
      if (!report.isApproved) {
        console.log(`   Caught Violation: "${report.primaryViolationReason}"`);
      }
    } else {
      passedAll = false;
      console.error(`❌ [FAIL] ${tc.name}`);
      console.error('   Expected Approved:', tc.expectApproved, 'Got:', report.isApproved);
      console.error('   Full Report:', JSON.stringify(report, null, 2));
    }
    console.log('   Ticks status:', {
      tick1: report.ticks.tick1.pass,
      tick2: report.ticks.tick2.pass,
      tick3: report.ticks.tick3.pass,
      tick4: report.ticks.tick4.pass,
      tick5: report.ticks.tick5.pass
    });
    console.log('----------------------------------------------------');
  }

  if (passedAll) {
    console.log('\n🎉 ALL 8 MODERATION ENGINE CASES PASSED 100%!');
  } else {
    console.error('\n⚠️ Some test cases failed!');
    process.exit(1);
  }
}

runTests().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
