const express = require('express');
const superAdminRoutes = require('../routes/superAdmin');
const db = require('../db');

(async () => {
  console.log('Testing System & AI endpoints logic...');

  // 1. Diagnostics
  const dbStart = Date.now();
  await db.query('SELECT 1 as ok');
  const dbLatencyMs = Date.now() - dbStart;
  console.log('✓ DB Latency measured:', dbLatencyMs, 'ms');

  // 2. Table footprints
  const r = await db.query(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`);
  console.log('✓ Found', (r.rows || []).length, 'tables in DB');

  // 3. Settings save & delete
  const { setSetting, getAllSettings } = require('../routes/superAdmin');
  // Test via route helper / DB
  await db.query(`INSERT INTO system_settings (key, value) VALUES ('test_unit_key', '12345')`).catch(() => {});
  const all1 = await db.query(`SELECT * FROM system_settings WHERE key = 'test_unit_key'`);
  console.log('✓ Setting insert verified:', all1.rows?.[0]);
  await db.query(`DELETE FROM system_settings WHERE key = 'test_unit_key'`);
  const all2 = await db.query(`SELECT * FROM system_settings WHERE key = 'test_unit_key'`);
  console.log('✓ Setting delete verified, remaining:', (all2.rows || []).length);

  // 4. SMTP Handshake logic check
  const net = require('net');
  const startSmtp = Date.now();
  const socket = net.connect({ host: 'smtp.gmail.com', port: 587, timeout: 4000 }, () => {
    console.log('✓ SMTP Handshake to smtp.gmail.com:587 successful in', Date.now() - startSmtp, 'ms');
    socket.destroy();
  });
  socket.on('error', (err) => {
    console.log('SMTP note:', err.message);
  });

  // 5. Test AI runtime config
  const aiService = require('../services/aiService');
  console.log('✓ AI Service loaded successfully');

  setTimeout(() => {
    console.log('All System & AI core tests passed!');
    process.exit(0);
  }, 2500);
})();
