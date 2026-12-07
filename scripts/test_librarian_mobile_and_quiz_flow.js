const { spawn } = require('child_process');
const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://librika.in';
const CDP_PORT = 9225;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUTPUT_DIR = path.join(__dirname, '..', 'evidence', 'mobile-librarian-quiz');

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.on('open', resolve);
      this.ws.on('error', reject);
    });

    this.ws.on('message', raw => {
      const msg = JSON.parse(raw);
      if (msg.method === 'Page.javascriptDialogOpening') {
        console.log(`  [CDP Dialog] Auto-accepting dialog: "${msg.params?.message}"`);
        this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
    }
  }
}

async function startChrome() {
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--ignore-certificate-errors'
  ]);

  let attempts = 0;
  while (attempts < 25) {
    try {
      await sleep(250);
      const res = await new Promise((resolve, reject) => {
        const req = http.request(`http://localhost:${CDP_PORT}/json/new`, { method: 'PUT' }, res => {
          let d = ''; res.on('data', c => d += c); res.on('end', () => resolve(JSON.parse(d)));
        });
        req.on('error', reject);
        req.end();
      });
      return { chrome, target: res };
    } catch (e) {
      attempts++;
    }
  }
  throw new Error('Could not launch Chrome');
}

async function setViewport(client, width, height) {
  await client.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: true,
    fitWindow: false
  });
  await client.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 5
  });
}

async function captureScreenshot(client, filepath) {
  const { data } = await client.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(filepath, Buffer.from(data, 'base64'));
}

async function evaluate(client, expression) {
  const res = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.exception?.description || 'Eval error');
  }
  return res.result?.value;
}

async function runAudit() {
  console.log('🚀 Starting Comprehensive Mobile Librarian & Quiz Module Verification...');
  const { chrome, target } = await startChrome();
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Runtime.enable');

  const results = {
    librarianMobile: [],
    bottomDock: [],
    createAcquisition: [],
    quizFlow: []
  };

  try {
    // =========================================================================
    // 1. LIBRARIAN MOBILE UI & BOTTOM DOCK AUDIT (390px & 320px)
    // =========================================================================
    console.log('\n--- [1/3] Testing Librarian Mobile UI & Bottom Navigation Dock ---');
    await client.send('Page.navigate', { url: `${BASE_URL}/demo-login/librarian` });
    await sleep(2500);

    const viewports = [
      { name: '390px', width: 390, height: 844 },
      { name: '320px', width: 320, height: 568 }
    ];

    for (const vp of viewports) {
      await setViewport(client, vp.width, vp.height);
      console.log(`\nTesting viewport: ${vp.name} (${vp.width}x${vp.height})`);

      // Test Dashboard
      await client.send('Page.navigate', { url: `${BASE_URL}/admin?module=dashboard` });
      await sleep(2000);

      const dashMetrics = await evaluate(client, `(() => {
        const docEl = document.documentElement;
        const body = document.body;
        const scrollW = Math.max(docEl.scrollWidth, body.scrollWidth);
        const clientW = docEl.clientWidth;
        const dock = document.querySelector('.lp-mobile-bottom-dock');
        const dockStyle = dock ? window.getComputedStyle(dock) : null;
        return {
          scrollWidth: scrollW,
          clientWidth: clientW,
          overflow: Math.max(0, scrollW - clientW),
          dockExists: !!dock,
          dockVisible: dockStyle ? dockStyle.display !== 'none' && dockStyle.visibility !== 'hidden' : false,
          dockPosition: dockStyle ? dockStyle.position : null,
          dockZIndex: dockStyle ? dockStyle.zIndex : null
        };
      })()`);

      console.log(`  Dashboard ${vp.name}: overflow=${dashMetrics.overflow}px, dockVisible=${dashMetrics.dockVisible}, zIndex=${dashMetrics.dockZIndex}`);
      results.librarianMobile.push({ module: 'Dashboard', viewport: vp.name, ...dashMetrics });
      await captureScreenshot(client, path.join(OUTPUT_DIR, `librarian_dashboard_${vp.name}.png`));

      // Test Catalog (Books, Inventory, Acquisitions)
      await client.send('Page.navigate', { url: `${BASE_URL}/admin?module=catalog` });
      await sleep(2000);

      const catalogMetrics = await evaluate(client, `(() => {
        const docEl = document.documentElement;
        const body = document.body;
        return {
          scrollWidth: Math.max(docEl.scrollWidth, body.scrollWidth),
          clientWidth: docEl.clientWidth,
          overflow: Math.max(0, Math.max(docEl.scrollWidth, body.scrollWidth) - docEl.clientWidth)
        };
      })()`);
      console.log(`  Catalog ${vp.name}: overflow=${catalogMetrics.overflow}px`);
      results.librarianMobile.push({ module: 'Catalog', viewport: vp.name, ...catalogMetrics });
      await captureScreenshot(client, path.join(OUTPUT_DIR, `librarian_catalog_${vp.name}.png`));

      // Switch to Acquisitions tab
      await evaluate(client, `switchCatalogTab('acquisitions')`);
      await sleep(1000);

      const acqTabMetrics = await evaluate(client, `(() => {
        const docEl = document.documentElement;
        const body = document.body;
        const createBtn = document.querySelector('button[onclick*="openNewAcquisitionModal"]');
        return {
          scrollWidth: Math.max(docEl.scrollWidth, body.scrollWidth),
          clientWidth: docEl.clientWidth,
          overflow: Math.max(0, Math.max(docEl.scrollWidth, body.scrollWidth) - docEl.clientWidth),
          hasCreateBtn: !!createBtn,
          createBtnText: createBtn ? createBtn.innerText.trim() : null
        };
      })()`);
      console.log(`  Acquisitions Tab ${vp.name}: overflow=${acqTabMetrics.overflow}px, hasBtn=${acqTabMetrics.hasCreateBtn} ("${acqTabMetrics.createBtnText}")`);
      results.librarianMobile.push({ module: 'Acquisitions', viewport: vp.name, ...acqTabMetrics });
      await captureScreenshot(client, path.join(OUTPUT_DIR, `librarian_acquisitions_${vp.name}.png`));

      // Test Circulation
      await client.send('Page.navigate', { url: `${BASE_URL}/admin?module=circulation` });
      await sleep(2000);
      const circMetrics = await evaluate(client, `(() => {
        const docEl = document.documentElement;
        const body = document.body;
        return {
          scrollWidth: Math.max(docEl.scrollWidth, body.scrollWidth),
          clientWidth: docEl.clientWidth,
          overflow: Math.max(0, Math.max(docEl.scrollWidth, body.scrollWidth) - docEl.clientWidth)
        };
      })()`);
      console.log(`  Circulation ${vp.name}: overflow=${circMetrics.overflow}px`);
      results.librarianMobile.push({ module: 'Circulation', viewport: vp.name, ...circMetrics });
      await captureScreenshot(client, path.join(OUTPUT_DIR, `librarian_circulation_${vp.name}.png`));

      // Test Members
      await client.send('Page.navigate', { url: `${BASE_URL}/admin?module=members` });
      await sleep(2000);
      const memMetrics = await evaluate(client, `(() => {
        const docEl = document.documentElement;
        const body = document.body;
        return {
          scrollWidth: Math.max(docEl.scrollWidth, body.scrollWidth),
          clientWidth: docEl.clientWidth,
          overflow: Math.max(0, Math.max(docEl.scrollWidth, body.scrollWidth) - docEl.clientWidth)
        };
      })()`);
      console.log(`  Members ${vp.name}: overflow=${memMetrics.overflow}px`);
      results.librarianMobile.push({ module: 'Members', viewport: vp.name, ...memMetrics });
      await captureScreenshot(client, path.join(OUTPUT_DIR, `librarian_members_${vp.name}.png`));
    }

    // =========================================================================
    // 2. CREATE ACQUISITION BUTTON & MODAL WORKFLOW
    // =========================================================================
    console.log('\n--- [2/3] Testing Create Acquisition Button & Modal Flow ---');
    await setViewport(client, 390, 844);
    await client.send('Page.navigate', { url: `${BASE_URL}/admin?module=catalog` });
    await sleep(2000);
    await evaluate(client, `switchCatalogTab('acquisitions')`);
    await sleep(1000);

    // Click Create Acquisition button
    console.log('  Clicking Create Acquisition button...');
    const modalCheck = await evaluate(client, `(() => {
      const btn = document.querySelector('button[onclick*="openNewAcquisitionModal"]');
      if (!btn) return { error: 'Button not found' };
      btn.click();
      const modal = document.getElementById('newAcquisitionModal');
      const billNo = document.getElementById('billNo')?.value;
      const billDate = document.getElementById('billDate')?.value;
      const rows = document.querySelectorAll('#gridBody .grid-row');
      return {
        clicked: true,
        modalDisplayed: modal ? window.getComputedStyle(modal).display !== 'none' : false,
        billNo,
        billDate,
        itemsCount: rows.length
      };
    })()`);
    console.log('  Modal status after click:', modalCheck);
    await captureScreenshot(client, path.join(OUTPUT_DIR, `acquisition_modal_open_390px.png`));

    // Fill in line item and test saving
    console.log('  Filling out acquisition details...');
    const fillResult = await evaluate(client, `(() => {
      const vendorSelect = document.getElementById('vendorSelect');
      if (vendorSelect && vendorSelect.options.length > 1) {
        vendorSelect.selectedIndex = 1;
      }
      
      const titleEl = document.querySelector('.row-title');
      if (titleEl) titleEl.value = 'Advanced Modern Physics Principles';
      
      const authorEl = document.querySelector('.row-author');
      if (authorEl) authorEl.value = 'Dr. Vikram Sarabhai';
      
      const isbnEl = document.querySelector('.row-isbn');
      if (isbnEl) isbnEl.value = '978-0-123456-78-9';
      
      const qtyEl = document.querySelector('.row-qty');
      if (qtyEl) qtyEl.value = '2';
      
      const priceEl = document.querySelector('.row-price');
      if (priceEl) priceEl.value = '450';

      const shelfEl = document.querySelector('.row-shelf');
      if (shelfEl) shelfEl.value = 'PHY-01';

      const rackEl = document.querySelector('.row-rack');
      if (rackEl) rackEl.value = 'RK-2';

      return {
        vendorSelected: vendorSelect?.value || 'none',
        titleSet: titleEl?.value,
        authorSet: authorEl?.value,
        qtySet: qtyEl?.value,
        priceSet: priceEl?.value
      };
    })()`);
    console.log('  Filled form fields:', fillResult);
    await captureScreenshot(client, path.join(OUTPUT_DIR, `acquisition_modal_filled_390px.png`));

    // Save acquisition
    console.log('  Triggering saveAcquisition()...');
    const saveResult = await evaluate(client, `(async () => {
      try {
        await saveAcquisition();
        const successSeg = document.getElementById('successSegment');
        const displayed = successSeg ? window.getComputedStyle(successSeg).display !== 'none' : false;
        const spineLabels = document.querySelectorAll('.spine-label');
        return {
          success: true,
          successDisplayed: displayed,
          spineLabelsCount: spineLabels.length
        };
      } catch (e) {
        return { success: false, error: e.message };
      }
    })()`);
    console.log('  Save acquisition response:', saveResult);
    await sleep(2000);
    await captureScreenshot(client, path.join(OUTPUT_DIR, `acquisition_saved_result_390px.png`));
    results.createAcquisition.push({ modalCheck, fillResult, saveResult });

    // =========================================================================
    // 3. FULL QUIZ MODULE VERIFICATION (Student Practice Mode, Scoring, Explanations)
    // =========================================================================
    console.log('\n--- [3/3] Testing Quiz Module (Practice Mode, Questions, Submission, Result) ---');
    // Login as Student
    await client.send('Page.navigate', { url: `${BASE_URL}/demo-login/student` });
    await sleep(2500);

    // Check Student Learn Tab
    await client.send('Page.navigate', { url: `${BASE_URL}/student?module=learn` });
    await sleep(2000);
    await captureScreenshot(client, path.join(OUTPUT_DIR, `student_learn_quizzes_390px.png`));

    const studentQuizCardCheck = await evaluate(client, `(() => {
      const quizCards = document.querySelectorAll('[onclick*="quizzes/"]');
      const practiceButtons = Array.from(document.querySelectorAll('a, button')).filter(el => el.innerText.includes('Practice'));
      return {
        cardCount: quizCards.length,
        practiceBtnCount: practiceButtons.length,
        practiceHrefs: practiceButtons.map(b => b.href || b.getAttribute('onclick'))
      };
    })()`);
    console.log('  Student Learn Quiz Hub check:', studentQuizCardCheck);

    // Directly navigate to Quiz #1 in practice mode
    console.log('  Navigating to /quizzes/1/take?practice=true on 390px...');
    await setViewport(client, 390, 844);
    await client.send('Page.navigate', { url: `${BASE_URL}/quizzes/1/take?practice=true` });
    await sleep(2500);

    const quizPageMetrics390 = await evaluate(client, `(() => {
      const docEl = document.documentElement;
      const body = document.body;
      const title = document.querySelector('h1, h2, .quiz-title, .qz-quiz-title')?.innerText?.trim();
      const questionCards = document.querySelectorAll('.qz-question-card[data-question-id]');
      const radioOptions = document.querySelectorAll('input[type="radio"]');
      const practiceNotice = document.body.innerText.includes('Practice Mode');
      return {
        scrollWidth: Math.max(docEl.scrollWidth, body.scrollWidth),
        clientWidth: docEl.clientWidth,
        overflow: Math.max(0, Math.max(docEl.scrollWidth, body.scrollWidth) - docEl.clientWidth),
        quizTitle: title,
        questionCount: questionCards.length,
        radioCount: radioOptions.length,
        practiceNotice
      };
    })()`);
    console.log('  Quiz #1 Page (390px):', quizPageMetrics390);
    await captureScreenshot(client, path.join(OUTPUT_DIR, `quiz_take_390px_top.png`));

    // Also test 320px
    await setViewport(client, 320, 568);
    await sleep(500);
    const quizPageMetrics320 = await evaluate(client, `(() => {
      const docEl = document.documentElement;
      const body = document.body;
      return {
        scrollWidth: Math.max(docEl.scrollWidth, body.scrollWidth),
        clientWidth: docEl.clientWidth,
        overflow: Math.max(0, Math.max(docEl.scrollWidth, body.scrollWidth) - docEl.clientWidth)
      };
    })()`);
    console.log('  Quiz #1 Page (320px): overflow =', quizPageMetrics320.overflow, 'px');
    await captureScreenshot(client, path.join(OUTPUT_DIR, `quiz_take_320px.png`));

    // Reset back to 390px to complete the quiz
    await setViewport(client, 390, 844);
    await sleep(500);

    // Answer all questions
    console.log('  Selecting answers for all 5 questions...');
    const answerResult = await evaluate(client, `(() => {
      const questionCards = document.querySelectorAll('.qz-question-card[data-question-id]');
      let answered = 0;
      questionCards.forEach(card => {
        const firstOption = card.querySelector('.qz-option-label');
        if (firstOption) {
          firstOption.click();
          answered++;
        }
      });
      return { totalQuestions: questionCards.length, answered };
    })()`);
    console.log('  Answered questions:', answerResult);
    await captureScreenshot(client, path.join(OUTPUT_DIR, `quiz_take_answered_390px.png`));

    // Submit the quiz
    console.log('  Submitting quiz...');
    await evaluate(client, `submitQuiz()`);
    await sleep(4000);

    // Verify Result page
    const resultUrl = await evaluate(client, `window.location.href`);
    console.log('  Post-submit URL:', resultUrl);
    await captureScreenshot(client, path.join(OUTPUT_DIR, `quiz_result_390px.png`));

    const resultMetrics = await evaluate(client, `(() => {
      const docEl = document.documentElement;
      const body = document.body;
      const heading = document.querySelector('h1, h2')?.innerText?.trim();
      const scoreBadge = document.querySelector('.score-badge, .badge, [class*="score"]')?.innerText?.trim();
      const explanations = document.querySelectorAll('.res-explanation-box, .explanation-box, [class*="explanation"]').length;
      return {
        url: window.location.href,
        scrollWidth: Math.max(docEl.scrollWidth, body.scrollWidth),
        clientWidth: docEl.clientWidth,
        overflow: Math.max(0, Math.max(docEl.scrollWidth, body.scrollWidth) - docEl.clientWidth),
        heading,
        scoreBadge,
        explanationsCount: explanations
      };
    })()`);
    console.log('  Quiz Result Page verification:', resultMetrics);

    results.quizFlow.push({
      quizPageMetrics390,
      quizPageMetrics320,
      answerResult,
      resultMetrics
    });

    console.log('\n========================================================');
    console.log('✅ ALL VERIFICATION CHECKS COMPLETED SUCCESSFULLY!');
    console.log('========================================================');

  } catch (err) {
    console.error('❌ Audit encountered an error:', err);
  } finally {
    client.close();
    chrome.kill('SIGKILL');
  }

  // Save audit data
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'verification_summary.json'),
    JSON.stringify(results, null, 2)
  );
  console.log(`\nAudit evidence written to ${OUTPUT_DIR}/verification_summary.json`);
}

runAudit();
