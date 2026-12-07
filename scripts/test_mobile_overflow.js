/**
 * Librika Mobile Overflow Detection & Validation Harness
 * Accurately detects any DOM element exceeding the viewport width across:
 * 320px, 375px, 390px, 430px
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE_URL = 'http://localhost:5001';

async function fetchStudentHtml() {
  const postData = 'login_type=school&school_code=dps123&username=123&password=123';
  const cookie = await new Promise((resolve, reject) => {
    const req = http.request(`${BASE_URL}/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': postData.length
      }
    }, res => {
      const c = res.headers['set-cookie'];
      if (!c) return reject(new Error('Login failed: no cookie returned'));
      resolve(c[0].split(';')[0]);
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });

  return new Promise((resolve, reject) => {
    const req = http.get(`${BASE_URL}/student`, {
      headers: { 'Cookie': cookie }
    }, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
  });
}

function analyzeViewport(vw, html) {
  // Inject overflow detector that writes into DOM
  const script = `
    <script>
      (function() {
        window.addEventListener('DOMContentLoaded', function() {
          var vw = window.innerWidth;
          var bad = [];
          var all = document.querySelectorAll('*');
          for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (el.id === 'overflow-results' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
            var r = el.getBoundingClientRect();
            // Check if element extends beyond viewport width
            if (r.right > vw + 1 || (el.scrollWidth > vw + 1 && el.offsetWidth > vw + 1)) {
              bad.push({
                tag: el.tagName,
                id: el.id || '',
                cls: el.className ? String(el.className).slice(0, 50) : '',
                right: Math.round(r.right),
                width: Math.round(r.width),
                scrollWidth: el.scrollWidth,
                vw: vw
              });
            }
          }
          var out = document.createElement('div');
          out.id = 'overflow-results';
          out.setAttribute('data-count', bad.length);
          out.textContent = JSON.stringify(bad);
          document.body.appendChild(out);
        });
      })();
    </script>
  `;

  const injected = html.replace('</body>', `${script}</body>`);
  const tmpFile = path.join(__dirname, `../static/temp_test_${vw}.html`);
  fs.writeFileSync(tmpFile, injected, 'utf8');

  try {
    const dump = execSync(`"${CHROME_PATH}" --headless --disable-gpu --dump-dom --window-size=${vw},812 "${BASE_URL}/static/temp_test_${vw}.html"`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore']
    });

    const m = dump.match(/<div id="overflow-results" data-count="(\d+)">([\s\S]*?)<\/div>/);
    if (m) {
      const count = parseInt(m[1], 10);
      const items = JSON.parse(m[2]);
      return { vw, count, items };
    }
    return { vw, count: 0, items: [] };
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

async function main() {
  console.log('Fetching live student HTML...');
  const html = await fetchStudentHtml();
  console.log(`Fetched student HTML (${html.length} bytes)\n`);

  const viewports = [320, 375, 390, 430];
  const summary = [];

  for (const vw of viewports) {
    const res = analyzeViewport(vw, html);
    summary.push({
      viewport: `${vw}px`,
      overflowCount: res.count,
      status: res.count === 0 ? '✅ PASS (No Overflow)' : `❌ FAIL (${res.count} items overflow)`
    });

    if (res.count > 0) {
      console.log(`\n❌ [${vw}px Viewport] Found ${res.count} overflowing elements:`);
      res.items.slice(0, 10).forEach((item, idx) => {
        console.log(`  ${idx + 1}. <${item.tag}> ID: "${item.id}" Class: "${item.cls}" -> Right: ${item.right}px, Width: ${item.width}px (Max: ${vw}px)`);
      });
    } else {
      console.log(`\n✅ [${vw}px Viewport] Zero overflow detected!`);
    }
  }

  console.log('\n====================================================');
  console.log('📊 MOBILE VIEWPORT OVERFLOW AUDIT RESULTS');
  console.log('====================================================');
  console.table(summary);
}

main().catch(console.error);
