/**
 * Librika System Health & Security Telemetry Audit Tool
 * 
 * Used by Antigravity (and administrators) to continuously inspect:
 * 1. Security Incidents (Brute force, rate limits, SQLi/XSS, path traversal).
 * 2. System Failures (500 runtime errors, unhandled rejections).
 * 3. Database Disaster Recovery Freshness (latest backup age and integrity).
 * 4. Actionable Remediation Plans for Detected Anomalies.
 */

const fs = require('fs');
const path = require('path');
const { getRecentLogs, SECURITY_LOG_FILE, SYSTEM_ERROR_LOG_FILE } = require('../services/securityIncidentLogger');
const { query } = require('../db');

async function auditSystemHealth() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('🩺 LIBRIKA SYSTEM HEALTH & SECURITY INCIDENT AUDIT');
  console.log('   Timestamp:', new Date().toISOString());
  console.log('════════════════════════════════════════════════════════════════\n');

  const report = {
    status: 'HEALTHY',
    timestamp: new Date().toISOString(),
    security_summary: {
      total_incidents_recorded: 0,
      incident_types: {},
      top_offending_ips: {},
      critical_or_high_alerts: []
    },
    system_error_summary: {
      total_errors_recorded: 0,
      recent_500_exceptions: []
    },
    database_backup_freshness: {
      has_backup_under_24h: false,
      latest_backup_file: null,
      latest_backup_age_hours: null,
      latest_backup_size_kb: null
    },
    proposed_remediations: []
  };

  // 1. Audit Security Incidents
  const logs = getRecentLogs({ limit: 500 });
  report.security_summary.total_incidents_recorded = logs.stats.total_incidents;
  report.security_summary.incident_types = logs.stats.incident_types;

  const ipCounts = {};
  for (const incident of logs.security_incidents) {
    const ip = incident.ip_address || 'unknown';
    ipCounts[ip] = (ipCounts[ip] || 0) + 1;
    if (incident.severity === 'HIGH' || incident.severity === 'CRITICAL') {
      report.security_summary.critical_or_high_alerts.push({
        timestamp: incident.timestamp,
        type: incident.event_type,
        ip: incident.ip_address,
        endpoint: incident.endpoint,
        details: incident.details
      });
    }
  }

  // Identify top offending IPs
  const sortedIps = Object.entries(ipCounts).sort((a, b) => b[1] - a[1]);
  for (const [ip, count] of sortedIps.slice(0, 5)) {
    report.security_summary.top_offending_ips[ip] = count;
  }

  // 2. Audit System Errors
  report.system_error_summary.total_errors_recorded = logs.stats.total_errors;
  for (const err of logs.system_errors.slice(-10)) {
    report.system_error_summary.recent_500_exceptions.push({
      timestamp: err.timestamp,
      message: err.error_message,
      endpoint: err.endpoint,
      context: err.context
    });
  }

  // 3. Audit Backup Freshness
  const backupDirs = [
    path.join(__dirname, '../backups/production'),
    path.join(__dirname, '../backups')
  ];

  let latestBackupStats = null;
  for (const bDir of backupDirs) {
    if (fs.existsSync(bDir)) {
      const files = fs.readdirSync(bDir)
        .filter(f => f.endsWith('.sql.gz') || f.endsWith('.db') || f.endsWith('.sql'))
        .map(f => {
          const fullPath = path.join(bDir, f);
          return { name: f, fullPath, ...fs.statSync(fullPath) };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs);

      if (files.length > 0 && (!latestBackupStats || files[0].mtimeMs > latestBackupStats.mtimeMs)) {
        latestBackupStats = files[0];
      }
    }
  }

  if (latestBackupStats) {
    const ageHours = (Date.now() - latestBackupStats.mtimeMs) / (1000 * 60 * 60);
    report.database_backup_freshness.latest_backup_file = latestBackupStats.name;
    report.database_backup_freshness.latest_backup_age_hours = parseFloat(ageHours.toFixed(1));
    report.database_backup_freshness.latest_backup_size_kb = parseFloat((latestBackupStats.size / 1024).toFixed(1));
    report.database_backup_freshness.has_backup_under_24h = ageHours < 24;
  }

  // 4. Determine Health Status & Remediation Recommendations
  if (report.system_error_summary.total_errors_recorded > 10) {
    report.status = 'ACTION_REQUIRED';
    report.proposed_remediations.push({
      category: 'SYSTEM_STABILITY',
      finding: `${report.system_error_summary.total_errors_recorded} runtime server errors detected in recent log records.`,
      recommendation: 'Inspect system_errors.jsonl stack traces, patch null/undefined handler references, and ask user permission to apply patch.'
    });
  }

  if (report.security_summary.critical_or_high_alerts.length > 5) {
    report.status = 'ACTION_REQUIRED';
    const badIps = Object.keys(report.security_summary.top_offending_ips).slice(0, 3);
    report.proposed_remediations.push({
      category: 'INTRUSION_DEFENSE',
      finding: `Repeated HIGH severity attacks detected from suspicious IP(s): ${badIps.join(', ')}.`,
      recommendation: 'Propose adding offending IP(s) to IP allowlist / firewall block rules. Request user permission before updating rules.'
    });
  }

  if (!report.database_backup_freshness.has_backup_under_24h) {
    if (report.status === 'HEALTHY') report.status = 'NEEDS_ATTENTION';
    report.proposed_remediations.push({
      category: 'DISASTER_RECOVERY',
      finding: 'No local/offsite database backup under 24 hours old detected.',
      recommendation: 'Execute `bash scripts/pull_production_backup.sh` to pull fresh MySQL snapshot from MilesWeb production.'
    });
  }

  // Print Formatted Report
  console.log(`📊 OVERALL HEALTH STATUS: [${report.status}]`);
  console.log('----------------------------------------------------------------');
  console.log(`🛡️ Security Incidents:  ${report.security_summary.total_incidents_recorded} events`);
  if (Object.keys(report.security_summary.incident_types).length > 0) {
    console.log('   Breakdown:', JSON.stringify(report.security_summary.incident_types));
  }
  if (Object.keys(report.security_summary.top_offending_ips).length > 0) {
    console.log('   Top Offending IPs:', JSON.stringify(report.security_summary.top_offending_ips));
  }

  console.log(`⚠️ System Failures:     ${report.system_error_summary.total_errors_recorded} runtime errors`);
  
  console.log(`💾 Backup Freshness:    ${report.database_backup_freshness.has_backup_under_24h ? '✅ Fresh (<24h)' : '⚠️ Stale or Missing'}`);
  if (report.database_backup_freshness.latest_backup_file) {
    console.log(`   Latest Archive:      ${report.database_backup_freshness.latest_backup_file}`);
    console.log(`   Age:                 ${report.database_backup_freshness.latest_backup_age_hours} hours ago`);
    console.log(`   Size:                ${report.database_backup_freshness.latest_backup_size_kb} KB`);
  }

  if (report.proposed_remediations.length > 0) {
    console.log('\n🔧 PROPOSED REMEDIATION ACTIONS (Subject to User Confirmation):');
    report.proposed_remediations.forEach((item, idx) => {
      console.log(`   [${idx + 1}] Category: ${item.category}`);
      console.log(`       Finding:        ${item.finding}`);
      console.log(`       Recommendation: ${item.recommendation}`);
    });
  } else {
    console.log('\n✨ All systems nominal. No urgent remediations required.');
  }

  console.log('\n================================================================');
  return report;
}

if (require.main === module) {
  auditSystemHealth()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Audit failed:', err);
      process.exit(1);
    });
}

module.exports = { auditSystemHealth };
