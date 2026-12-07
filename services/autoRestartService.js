/**
 * services/autoRestartService.js
 * Safely restarts node app.js when backend JS files change and no AI agent run is active.
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const WATCH_DIRS = ['routes', 'services', 'middleware', 'controllers', 'jobs'];
const WATCH_FILES = ['app.js', 'server_new.js', 'db.js'];

let _serverRef = null;
let _isIdleFn = () => true;
let _pollTimer = null;
let _pendingTimer = null;
let _restarting = false;
let _baselineMtimes = new Map();
const _dirtyFiles = new Map();

function collectWatchedJsFiles() {
  const out = [];
  for (const rel of WATCH_FILES) {
    const full = path.join(PROJECT_ROOT, rel);
    if (fs.existsSync(full)) out.push(full);
  }
  for (const dir of WATCH_DIRS) {
    const dirPath = path.join(PROJECT_ROOT, dir);
    if (!fs.existsSync(dirPath)) continue;
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const e of entries) {
        if (e.isFile() && e.name.endsWith('.js')) {
          out.push(path.join(dirPath, e.name));
        }
      }
    } catch (e) {}
  }
  return out;
}

function snapshotMtimes() {
  const snap = new Map();
  for (const f of collectWatchedJsFiles()) {
    try {
      snap.set(f, fs.statSync(f).mtimeMs);
    } catch (e) {}
  }
  return snap;
}

function checkSyntax(filePath) {
  return new Promise((resolve) => {
    execFile(process.execPath, ['-c', filePath], { timeout: 5000 }, (err) => {
      resolve(!err);
    });
  });
}

async function allDirtyFilesValid() {
  for (const f of _dirtyFiles.keys()) {
    if (!fs.existsSync(f)) continue;
    const ok = await checkSyntax(f);
    if (!ok) return path.relative(PROJECT_ROOT, f);
  }
  return null;
}

function triggerGracefulExit(reason = 'auto_reload') {
  if (_restarting) return;
  _restarting = true;
  console.log(`[AutoRestart] Restarting server (${reason})...`);
  try {
    const tmpDir = path.join(PROJECT_ROOT, 'tmp');
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'restart.txt'), String(Date.now()));
  } catch (e) {}

  if (_pollTimer) { clearInterval(_pollTimer); _pollTimer = null; }
  if (_pendingTimer) { clearTimeout(_pendingTimer); _pendingTimer = null; }

  const forceTimer = setTimeout(() => process.exit(0), 2000);
  if (forceTimer.unref) forceTimer.unref();

  if (_serverRef && typeof _serverRef.close === 'function') {
    try {
      _serverRef.close(() => process.exit(0));
    } catch (e) {
      process.exit(0);
    }
  } else {
    process.exit(0);
  }
}

function scheduleRestartAttempt(reason = 'backend_file_change', delayMs = 3000) {
  if (_restarting) return;
  if (_pendingTimer) clearTimeout(_pendingTimer);
  _pendingTimer = setTimeout(async () => {
    _pendingTimer = null;
    if (_restarting) return;

    let idle = true;
    try { idle = Boolean(_isIdleFn()); } catch (e) { idle = true; }
    if (!idle) {
      // Wait until active agent stream finishes flushing before restarting
      return scheduleRestartAttempt(reason, 2500);
    }

    const badFile = await allDirtyFilesValid();
    if (badFile) {
      console.warn(`[AutoRestart] Deferred — syntax error in ${badFile}`);
      return scheduleRestartAttempt(reason, 4000);
    }

    triggerGracefulExit(reason);
  }, delayMs);
  if (_pendingTimer.unref) _pendingTimer.unref();
}

function startAutoRestartWatcher({ server, isIdle } = {}) {
  _serverRef = server || _serverRef;
  if (typeof isIdle === 'function') _isIdleFn = isIdle;
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_AUTO_RESTART === '1') {
    return;
  }
  if (_pollTimer) return;

  _baselineMtimes = snapshotMtimes();
  _pollTimer = setInterval(() => {
    if (_restarting) return;
    const current = snapshotMtimes();
    let changed = false;
    for (const [file, mtime] of current.entries()) {
      const prev = _baselineMtimes.get(file);
      if (prev === undefined || mtime > prev + 1) {
        _baselineMtimes.set(file, mtime);
        _dirtyFiles.set(file, mtime);
        changed = true;
      }
    }
    if (changed) {
      const names = Array.from(_dirtyFiles.keys()).map(f => path.basename(f)).join(', ');
      console.log(`[AutoRestart] Detected backend change (${names}); scheduling safe restart once idle...`);
      scheduleRestartAttempt(`changed: ${names}`, 3000);
    }
  }, 3000);
  if (_pollTimer.unref) _pollTimer.unref();
  console.log(`[AutoRestart] Watching ${_baselineMtimes.size} backend JS files for safe auto-restart.`);
}

function requestManualRestart({ delayMs = 1200, reason = 'manual_restart' } = {}) {
  scheduleRestartAttempt(reason, delayMs);
  return { ok: true, scheduled: true, delayMs };
}

module.exports = {
  startAutoRestartWatcher,
  requestManualRestart,
  collectWatchedJsFiles
};
