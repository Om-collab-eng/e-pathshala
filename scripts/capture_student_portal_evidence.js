const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

const CDP_PORT = 9255;
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
let chromeProc;
let client;

const artifactDir = '/Users/omgupta/.gemini/antigravity/brain/74f9d448-c435-4231-9323-8937c4eb085d';
const dashEvidence = path.join(artifactDir, 'student_erp_dashboard.png');
const catalogEvidence = path.join(artifactDir, 'student_library_catalog.png');
const examsEvidence = path.join(artifactDir, 'student_online_exams.png');
const aiEvidence = path.join(artifactDir, 'student_dark_ai_assistant.png');

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function sendCDP(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1000000);
    const msg = JSON.stringify({ id, method, params });
    const handler = (data) => {
      const res = JSON.parse(data);
      if (res.id === id) {
        client.off('message', handler);
        if (res.error) reject(res.error);
        else resolve(res.result);
      }
    };
    client.on('message', handler);
    client.send(msg);
  });
}

async function run() {
  console.log('🚀 Launching headless Chrome to capture Student ERP evidence...');
  chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${CDP_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1440,1080',
    'about:blank'
  ]);

  await sleep(2500);

  const tabs = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${CDP_PORT}/json`, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });

  const page = tabs.find(t => t.type === 'page') || tabs[0];
  client = new WebSocket(page.webSocketDebuggerUrl);

  await new Promise((res, rej) => {
    client.on('open', res);
    client.on('error', rej);
  });

  await sendCDP('Page.enable');
  await sendCDP('Runtime.enable');
  await sendCDP('DOM.enable');

  console.log('🌐 Navigating to https://librika.in/login ...');
  await sendCDP('Page.navigate', { url: 'https://librika.in/login' });
  await sleep(3500);

  console.log('🔑 Authenticating as Student (VBPGZ / 9810100007)...');
  await sendCDP('Runtime.evaluate', {
    expression: `
      (() => {
        const sc = document.getElementById('school_code');
        const un = document.getElementById('username');
        const pw = document.getElementById('password');
        
        if (sc) sc.value = 'VBPGZ';
        if (un) un.value = '9810100007';
        if (pw) pw.value = 'TestPassword123!';
        
        const form = document.querySelector('form');
        if (form) form.submit();
      })()
    `
  });

  await sleep(4500);

  console.log('📸 Capturing Student ERP Dashboard...');
  const dashSnap = await sendCDP('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(dashEvidence, Buffer.from(dashSnap.data, 'base64'));
  console.log('✅ Dashboard saved to:', dashEvidence);

  console.log('📚 Switching to School Library Catalog module...');
  await sendCDP('Runtime.evaluate', {
    expression: `switchStudentModule('catalog');`
  });
  await sleep(2000);
  const catSnap = await sendCDP('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(catalogEvidence, Buffer.from(catSnap.data, 'base64'));
  console.log('✅ Catalog saved to:', catalogEvidence);

  console.log('🎓 Switching to Online Exams & Quizzes module...');
  await sendCDP('Runtime.evaluate', {
    expression: `switchStudentModule('learn');`
  });
  await sleep(2000);
  const examSnap = await sendCDP('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(examsEvidence, Buffer.from(examSnap.data, 'base64'));
  console.log('✅ Online Exams saved to:', examsEvidence);

  console.log('🤖 Switching to AI Assistant dark module...');
  await sendCDP('Runtime.evaluate', {
    expression: `switchStudentModule('ai');`
  });
  await sleep(2000);
  const aiSnap = await sendCDP('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(aiEvidence, Buffer.from(aiSnap.data, 'base64'));
  console.log('✅ AI Assistant saved to:', aiEvidence);

  chromeProc.kill();
  console.log('🎉 Verification complete!');
}

run().catch(e => {
  console.error('Error:', e);
  if (chromeProc) chromeProc.kill();
});
