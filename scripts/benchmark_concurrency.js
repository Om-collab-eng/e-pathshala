/**
 * Empirical Concurrency & Performance Benchmark for Librika SQLite Architecture
 * Simulates 10, 25, 50, and 100 concurrent requests across mixed read & write workloads.
 */

const { query } = require('../db');

async function runBenchmarkForLoad(concurrency) {
  const operations = concurrency * 5; // 5 operations per virtual user
  const latencies = [];
  let errors = 0;
  let lockErrors = 0;

  const startMemory = process.memoryUsage().heapUsed;
  const startTime = Date.now();

  const tasks = [];
  for (let i = 0; i < operations; i++) {
    const isWrite = (i % 4 === 0); // 75% reads, 25% writes (typical library SaaS ratio)
    
    tasks.push((async () => {
      const opStart = Date.now();
      try {
        if (isWrite) {
          // Write task: audit log insert or heartbeat update
          await query(
            `INSERT INTO audit_logs (user_id, action, entity_type, description, school_code, created_at)
             VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
            [99999, `Benchmark Op ${i}`, 'benchmark', JSON.stringify({ concurrency, i }), 'BENCHMARK']
          );
        } else {
          // Read task: catalog search or user lookup
          await query(
            `SELECT id, name, role, school_code FROM users WHERE school_code = 'DPS123' LIMIT 10`
          );
        }
        latencies.push(Date.now() - opStart);
      } catch (err) {
        errors++;
        if (err.message && (err.message.includes('locked') || err.message.includes('busy'))) {
          lockErrors++;
        }
      }
    })());
  }

  await Promise.all(tasks);
  const totalDuration = Date.now() - startTime;
  const endMemory = process.memoryUsage().heapUsed;

  latencies.sort((a, b) => a - b);
  const avgLatency = latencies.length ? (latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(2) : 0;
  const p95Latency = latencies.length ? latencies[Math.floor(latencies.length * 0.95)] : 0;
  const p99Latency = latencies.length ? latencies[Math.floor(latencies.length * 0.99)] : 0;
  const throughput = (operations / (totalDuration / 1000)).toFixed(1);
  const heapDeltaMB = ((endMemory - startMemory) / 1024 / 1024).toFixed(2);

  return {
    concurrency,
    operations,
    durationMs: totalDuration,
    avgLatencyMs: Number(avgLatency),
    p95LatencyMs: p95Latency,
    p99LatencyMs: p99Latency,
    throughputOpsPerSec: Number(throughput),
    errorRate: ((errors / operations) * 100).toFixed(2) + '%',
    lockErrors,
    heapDeltaMB: Number(heapDeltaMB)
  };
}

async function runAllBenchmarks() {
  console.log('═══════════════════════════════════════════════════════════════════');
  console.log('⚡ LIBRIKA CONCURRENT DATABASE & ARCHITECTURE BENCHMARK');
  console.log('═══════════════════════════════════════════════════════════════════\n');

  const concurrencyLevels = [10, 25, 50, 100];
  const results = [];

  for (const c of concurrencyLevels) {
    process.stdout.write(`Testing concurrency level: ${c} users... `);
    const res = await runBenchmarkForLoad(c);
    console.log(`Done in ${res.durationMs}ms (Avg: ${res.avgLatencyMs}ms, P95: ${res.p95LatencyMs}ms, Locks: ${res.lockErrors})`);
    results.push(res);
  }

  // Cleanup benchmark audit logs
  await query(`DELETE FROM audit_logs WHERE school_code = 'BENCHMARK'`).catch(() => {});

  console.log('\n📊 BENCHMARK SUMMARY RESULTS:');
  console.table(results);

  console.log('\n💡 ARCHITECTURAL CONCLUSION FOR LIBRIKA MULTI-SCHOOL SAAS:');
  const maxP95 = Math.max(...results.map(r => r.p95LatencyMs));
  const totalLocks = results.reduce((acc, r) => acc + r.lockErrors, 0);

  if (totalLocks === 0 && maxP95 < 250) {
    console.log('✅ SQLite in WAL Mode with busy_timeout=5000 is HIGHLY CAPABLE for single-server institutional deployments (up to 50-100 concurrent active users).');
    console.log('⚠️ For multi-school hosting across distributed web instances (e.g. Kubernetes, multiple Node processes, horizontal auto-scaling), PostgreSQL/MySQL is required because SQLite locks are host-process bound.');
  } else {
    console.log(`⚠️ Concurrency bottleneck detected: ${totalLocks} lock errors, max P95 = ${maxP95}ms. Migration to MySQL/Postgres recommended for multi-school production.`);
  }

  return results;
}

if (require.main === module) {
  runAllBenchmarks()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Benchmark failed:', err);
      process.exit(1);
    });
}

module.exports = { runAllBenchmarks };
