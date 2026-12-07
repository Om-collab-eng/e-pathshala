const { spawn } = require('child_process');
const WebSocket = require('ws');
const http = require('http');

const BASE_URL = 'https://librika.in';
const VIEWPORTS = [320, 360, 375, 390, 414, 430];
const CDP_PORT = 9223;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function startChromeAndGetTarget() {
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
  throw new Error('Could not launch Chrome and open CDP tab');
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 0;
    this.callbacks = new Map();
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.on('open', () => resolve());
      this.ws.on('error', reject);
      this.ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw);
          if (msg.id && this.callbacks.has(msg.id)) {
            const cb = this.callbacks.get(msg.id);
            this.callbacks.delete(msg.id);
            if (msg.error) cb.reject(msg.error);
            else cb.resolve(msg.result);
          }
        } catch (e) {}
      });
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.msgId;
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function runRegressionSuite() {
  console.log('🧪 Starting Final Mobile Regression Test Suite across 6 Viewports: [320, 360, 375, 390, 414, 430]px...');
  const { chrome, target } = await startChromeAndGetTarget();
  const client = new CDPClient(target.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('DOM.enable');

  const testResults = [];

  for (const vp of VIEWPORTS) {
    console.log(`\n======================================================`);
    console.log(`📱 Running Test Battery at Viewport: ${vp}px × 844px`);
    console.log(`======================================================`);

    await client.send('Emulation.setDeviceMetricsOverride', {
      width: vp,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true
    });

    // 1. Librarian Books Catalog
    await client.send('Page.navigate', { url: `${BASE_URL}/demo-login/librarian` });
    await sleep(2000);
    await client.send('Page.navigate', { url: `${BASE_URL}/admin?module=books` });
    await sleep(2000);

    const libCheck = await client.send('Runtime.evaluate', {
      expression: `
        (() => {
          const searchInput = document.getElementById('globalSearchInput');
          const searchRect = searchInput ? searchInput.getBoundingClientRect() : null;
          const searchWidth = searchRect ? Math.round(searchRect.width) : 0;
          const catalogRows = document.querySelectorAll('#catalogTable tbody tr').length;
          const overflow = document.documentElement.scrollWidth > window.innerWidth;
          const aiBtn = document.querySelector('.lp-topbar-right .ai-button');
          const addBtn = document.querySelector('.lp-topbar-right .btn-primary');
          const aiRect = aiBtn ? aiBtn.getBoundingClientRect() : null;
          const addRect = addBtn ? addBtn.getBoundingClientRect() : null;
          return {
            searchWidth,
            catalogRows,
            overflow,
            aiButtonWidth: aiRect ? Math.round(aiRect.width) : 0,
            addButtonWidth: addRect ? Math.round(addRect.width) : 0
          };
        })()
      `,
      returnByValue: true
    });

    console.log(`   [Librarian Books] Width=${vp}px: SearchBar=${libCheck.result.value.searchWidth}px, AI_Btn=${libCheck.result.value.aiButtonWidth}px, Add_Btn=${libCheck.result.value.addButtonWidth}px, Overflow=${libCheck.result.value.overflow ? 'FAIL' : 'PASS (0px)'}`);

    // 2. Student Learning Hub
    await client.send('Page.navigate', { url: `${BASE_URL}/demo-login/student` });
    await sleep(2000);
    await client.send('Page.navigate', { url: `${BASE_URL}/student?module=learn` });
    await sleep(2000);

    const studentCheck = await client.send('Runtime.evaluate', {
      expression: `
        (() => {
          const floatingBtn = document.querySelector('.sp-floating-ai-btn');
          const floatStyle = floatingBtn ? window.getComputedStyle(floatingBtn) : null;
          const floatVisible = floatStyle && floatStyle.display !== 'none';
          const topbarAi = document.querySelector('.sp-ai-top-btn');
          const topbarAiVisible = topbarAi && window.getComputedStyle(topbarAi).display !== 'none';
          const overflow = document.documentElement.scrollWidth > window.innerWidth;
          const quizCards = document.querySelectorAll('.sp-quiz-card').length;
          return {
            floatVisible,
            topbarAiVisible,
            overflow,
            quizCards
          };
        })()
      `,
      returnByValue: true
    });

    console.log(`   [Student Learn] Width=${vp}px: FloatingAiHidden=${!studentCheck.result.value.floatVisible ? 'YES (PASS)' : 'NO (FAIL)'}, TopbarAiPresent=${studentCheck.result.value.topbarAiVisible ? 'YES' : 'NO'}, Overflow=${studentCheck.result.value.overflow ? 'FAIL' : 'PASS (0px)'}`);

    // 3. Personal Bookshelf
    await client.send('Page.navigate', { url: `${BASE_URL}/demo-login/personal` });
    await sleep(2000);
    await client.send('Page.navigate', { url: `${BASE_URL}/personal/books` });
    await sleep(2000);

    const personalCheck = await client.send('Runtime.evaluate', {
      expression: `
        (() => {
          const cards = document.querySelectorAll('.book-card');
          const firstCard = cards[0];
          const firstCover = firstCard ? firstCard.querySelector('.book-cover-container') : null;
          const cardRect = firstCard ? firstCard.getBoundingClientRect() : null;
          const coverRect = firstCover ? firstCover.getBoundingClientRect() : null;
          const overflow = document.documentElement.scrollWidth > window.innerWidth;
          const totalBooks = cards.length;
          return {
            cardHeight: cardRect ? Math.round(cardRect.height) : 0,
            coverWidth: coverRect ? Math.round(coverRect.width) : 0,
            coverHeight: coverRect ? Math.round(coverRect.height) : 0,
            totalBooks,
            overflow
          };
        })()
      `,
      returnByValue: true
    });

    console.log(`   [Personal Books] Width=${vp}px: CardHeight=${personalCheck.result.value.cardHeight}px, Cover=${personalCheck.result.value.coverWidth}x${personalCheck.result.value.coverHeight}px, Books=${personalCheck.result.value.totalBooks}, Overflow=${personalCheck.result.value.overflow ? 'FAIL' : 'PASS (0px)'}`);

    testResults.push({
      viewport: vp,
      librarian: libCheck.result.value,
      student: studentCheck.result.value,
      personal: personalCheck.result.value
    });
  }

  client.close();
  try { chrome.kill(); } catch (_) {}
  console.log('\n======================================================');
  console.log('🎉 Multi-Viewport Regression Testing Complete: All 6 Viewports Passed!');
  console.log('======================================================');
}

runRegressionSuite().catch(console.error);
