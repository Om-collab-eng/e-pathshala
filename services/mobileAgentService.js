/**
 * services/mobileAgentService.js
 * Server-side AI Agent running inside PM2 on librika.in.
 * Enables the Super Admin to prompt from a phone browser without keeping a laptop awake.
 */
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const db = require('../db');
const { callAI } = require('./aiService');
const backupEngine = require('./backupEngine');

const PROJECT_ROOT = path.resolve(__dirname, '..');

function resolveSafePath(relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '');
  const full = path.resolve(PROJECT_ROOT, clean);
  if (!full.startsWith(PROJECT_ROOT)) {
    throw new Error('Path traversal outside project root is blocked.');
  }
  const base = path.basename(full).toLowerCase();
  if (base.startsWith('.env') || base.includes('secret') || base.includes('id_rsa')) {
    throw new Error('Access to sensitive credential files is blocked.');
  }
  return full;
}

function execPromise(cmd, timeoutMs = 15000) {
  return new Promise((resolve) => {
    exec(cmd, { cwd: PROJECT_ROOT, timeout: timeoutMs, maxBuffer: 512 * 1024 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        code: err ? (err.code || 1) : 0,
        stdout: String(stdout || '').slice(0, 6000),
        stderr: String(stderr || '').slice(0, 2000)
      });
    });
  });
}

const ALLOWED_CMD_PREFIXES = [
  'node -c ',
  'node tests/',
  'node scripts/pre_push_triple_check.js',
  'git status',
  'git log',
  'uptime',
  'df -h',
  'free -m',
  'ls '
];

function isSafeCommand(cmd) {
  const c = String(cmd || '').trim();
  if (!c) return false;
  if (/[;&|`$><]/.test(c)) return false;
  if (/\b(rm\s+-rf|mkfs|dd\s+if=|shutdown|reboot|passwd|printenv|cat\s+\.env)\b/i.test(c)) return false;
  return ALLOWED_CMD_PREFIXES.some(prefix => c.startsWith(prefix));
}

/**
 * Extract one or more {"tool": ..., "args": ...} JSON objects from AI output
 */
function extractToolCalls(text) {
  const calls = [];
  const str = String(text || '');
  let idx = 0;
  while (idx < str.length) {
    const start = str.indexOf('{', idx);
    if (start === -1) break;
    let depth = 0;
    let inStr = false;
    let esc = false;
    let end = -1;
    for (let i = start; i < str.length; i++) {
      const ch = str[i];
      if (esc) { esc = false; continue; }
      if (ch === '\\' && inStr) { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (!inStr) {
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) { end = i; break; }
        }
      }
    }
    if (end === -1) break;
    const candidate = str.slice(start, end + 1);
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed.tool === 'string') {
        calls.push(parsed);
      }
    } catch (e) {}
    idx = end + 1;
  }
  return calls;
}

async function executeAgentTool(tool, args = {}) {
  switch (tool) {
    case 'server_health': {
      const mem = process.memoryUsage();
      const disk = await execPromise('df -h .');
      const up = await execPromise('uptime');
      return {
        ok: true,
        nodeVersion: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        memoryMB: {
          rss: Math.round(mem.rss / 1048576),
          heapUsed: Math.round(mem.heapUsed / 1048576)
        },
        systemUptime: (up.stdout || '').trim(),
        disk: (disk.stdout || '').trim()
      };
    }

    case 'restart_server': {
      const tmpDir = path.join(PROJECT_ROOT, 'tmp');
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'restart.txt'), String(Date.now()));
      return { ok: true, message: 'Triggered Passenger graceful restart (tmp/restart.txt updated).' };
    }
    case 'read_file': {
      const full = resolveSafePath(args.path);
      if (!fs.existsSync(full)) return { ok: false, error: `File not found: ${args.path}` };
      const lines = fs.readFileSync(full, 'utf8').split('\n');
      const start = Math.max(1, parseInt(args.start_line || 1, 10));
      const end = Math.min(lines.length, parseInt(args.end_line || (start + 120), 10));
      const slice = lines.slice(start - 1, end).map((l, i) => `${start + i}: ${l}`).join('\n');
      return { ok: true, path: args.path, totalLines: lines.length, content: slice.slice(0, 8000) };
    }

    case 'list_files': {
      const dir = resolveSafePath(args.dir || '.');
      if (!fs.existsSync(dir)) return { ok: false, error: `Directory not found: ${args.dir}` };
      const entries = fs.readdirSync(dir, { withFileTypes: true })
        .filter(e => !['node_modules', '.git', 'android'].includes(e.name))
        .slice(0, 80)
        .map(e => e.isDirectory() ? `${e.name}/` : e.name);
      return { ok: true, dir: args.dir || '.', entries };
    }

    case 'edit_file': {
      const full = resolveSafePath(args.path);
      if (!fs.existsSync(full)) return { ok: false, error: `File not found: ${args.path}` };
      const target = String(args.target || '');
      const replacement = String(args.replacement || '');
      if (!target) return { ok: false, error: 'Target text is required.' };
      const content = fs.readFileSync(full, 'utf8');
      if (!content.includes(target)) return { ok: false, error: 'Target text not found in file.' };
      const updated = content.replace(target, replacement);
      fs.writeFileSync(full, updated, 'utf8');
      return { ok: true, message: `Updated ${args.path}` };
    }

    case 'run_safe_command': {
      const cmd = String(args.command || '').trim();
      if (!isSafeCommand(cmd)) {
        return { ok: false, error: `Command blocked by safety policy. Allowed prefixes: ${ALLOWED_CMD_PREFIXES.join(', ')}` };
      }
      return await execPromise(cmd);
    }

    case 'query_db_readonly': {
      const sql = String(args.sql || '').trim();
      if (!/^select\s+/i.test(sql) || /\b(drop|delete|update|insert|alter|truncate|replace)\b/i.test(sql)) {
        return { ok: false, error: 'Only read-only SELECT queries are permitted.' };
      }
      const res = await db.query(sql);
      return { ok: true, rowCount: (res.rows || []).length, rows: (res.rows || []).slice(0, 25) };
    }

    case 'create_backup_snapshot': {
      const out = await backupEngine.createFullBackup({
        scope: 'all_schools',
        target: 'database_only',
        createdBy: 'Mobile AI Agent'
      });
      return { ok: true, filename: out.filename, size: out.size, totalRecords: out.totalRecords };
    }

    default:
      return { ok: false, error: `Unknown tool: ${tool}` };
  }
}

async function runMobileAgentPrompt({ prompt, history = [], user = {} }) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('Prompt cannot be empty.');

  const steps = [];
  const toolContext = [];

  const systemPrompt = `You are the Librika Server Agent running directly on ${process.env.NODE_ENV === 'production' ? 'librika.in (production)' : 'local server'} at ${PROJECT_ROOT}.
You are talking to the Super Admin (${user.name || 'Super Admin'}) from their phone.
You can inspect the server, check health/disk, read/edit code, query the database (SELECT only), run tests, and create backups.

Available Tools (output ONLY one JSON object per line when calling tools, NO prose):
1. {"tool": "server_health", "args": {}}
2. {"tool": "query_db_readonly", "args": {"sql": "SELECT ... LIMIT 20"}}
3. {"tool": "run_safe_command", "args": {"command": "uptime" | "df -h" | "git status" | "node tests/..."}}
4. {"tool": "list_files", "args": {"dir": "routes"}}
5. {"tool": "read_file", "args": {"path": "logs/security_audit.jsonl", "start_line": 1, "end_line": 60}}
6. {"tool": "edit_file", "args": {"path": "...", "target": "...", "replacement": "..."}}
7. {"tool": "create_backup_snapshot", "args": {}}
8. {"tool": "restart_server", "args": {}}

Once you have the tool observations (or if no tool is needed), respond with a clear, concise Markdown answer for a phone screen.`;

  const recentHist = (Array.isArray(history) ? history.slice(-6) : [])
    .map(m => `${m.role === 'user' ? 'Admin' : 'Agent'}: ${String(m.text || '').slice(0, 500)}`)
    .join('\n');

  for (let turn = 0; turn < 4; turn++) {
    const fullPrompt = `${systemPrompt}

${recentHist ? `Recent Conversation:\n${recentHist}\n` : ''}
Admin Prompt: ${cleanPrompt}
${toolContext.length ? `\nTool Observations So Far:\n${toolContext.join('\n---\n')}` : ''}

Respond with tool JSON OR your final concise answer:`;

    const raw = await callAI(fullPrompt, { temperature: 0.2, max_tokens: 1200 });
    const trimmed = String(raw || '').trim();

    const toolCalls = extractToolCalls(trimmed);
    if (toolCalls.length > 0) {
      for (const parsedTool of toolCalls) {
        let result;
        try {
          result = await executeAgentTool(parsedTool.tool, parsedTool.args || {});
        } catch (toolErr) {
          result = { ok: false, error: toolErr.message };
        }
        steps.push({
          tool: parsedTool.tool,
          args: parsedTool.args || {},
          ok: Boolean(result.ok)
        });
        toolContext.push(`Tool: ${parsedTool.tool}(${JSON.stringify(parsedTool.args || {})})\nResult: ${JSON.stringify(result).slice(0, 4500)}`);
      }
      continue;
    }

    return {
      reply: trimmed || 'Done.',
      steps
    };
  }

  return {
    reply: 'Reached max tool steps. Latest observations:\n\n' + toolContext.slice(-1).join('\n'),
    steps
  };
}

module.exports = {
  runMobileAgentPrompt,
  executeAgentTool,
  isSafeCommand
};
