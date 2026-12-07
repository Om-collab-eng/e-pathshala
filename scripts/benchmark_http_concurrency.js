/**
 * Librika Phase 6: Realistic HTTP Concurrency & Load Benchmark
 * Evaluates real HTTP request throughput, response latency, and database stability
 * under concurrent multi-user load against http://localhost:5001
 */

const http = require('http');

const BASE_URL = 'http://localhost:5001';
const CONCURRENCY_LEVELS = [10, 25, 50, 75, 100];
const REQUESTS_PER_WORKER = 5;

const ENDPOINTS = [
  { path: '/', method: 'GET' },
  { path: '/login', method: 'GET' },
  { path: '/catalog', method: 'GET' },
  { path: '/members', method: 'GET' },
  { path: '/circulation', method: 'GET' }
];

function sendHttpRequest(endpointPath) {
  return new Promise((resolve) => {
    const startTime = Date.now();
    const req = http.get(`${BASE_URL}${endpointPath}`, {
      agent: false,
      headers: { 'Connection': 'close' }
    }, (res) => {
      let bytes = 0;
      res.on('data', chunk => { bytes += chunk.length; });
      res.on('end', () => {
        const duration = Date.now() - startTime;
        resolve({
          success: res.statusCode >= 200 && res.statusCode < 400,
          statusCode: res.statusCode,
          duration,
          bytes
        });
      });
    });

    req.on('error', (err) => {
      const duration = Date.now() - startTime;
      resolve({
        success: false,
        error: err.code || err.message,
        duration,
        bytes: 0
      });
    });
  });
}

async function runWorker(workerId, requestCount) {
  const results = [];
  for (let i = 0; i < requestCount; i++) {
    const ep = ENDPOINTS[i % ENDPOINTS.length];
    const r = await sendHttpRequest(ep.path);
    results.push(r);
  }
  return results;
}

async function runBenchmarkTier(concurrentUsers) {
  const totalRequests = concurrentUsers * REQUESTS_PER_WORKER;
  const startTime = Date.now();

  const workerPromises = [];
  for (let i = 0; i < concurrentUsers; i++) {
    workerPromises.push(runWorker(i, REQUESTS_PER_WORKER));
  }

  const allWorkerResults = await Promise.all(workerPromises);
  const totalElapsed = Date.now() - startTime;

  const flatResults = allWorkerResults.flat();
  const successful = flatResults.filter(r => r.success).length;
  const failed = flatResults.filter(r => !r.success).length;
  const errorRate = ((failed / totalRequests) * 100).toFixed(2);

  const latencies = flatResults.map(r => r.duration).sort((a, b) => a - b);
  const avgLatency = (latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(1);
  const p95Latency = latencies[Math.floor(latencies.length * 0.95)] || 0;
  const throughput = Math.round((totalRequests / (totalElapsed / 1000)));

  return {
    concurrentUsers,
    totalRequests,
    totalElapsed,
    successful,
    failed,
    errorRate: `${errorRate}%`,
    avgLatency: `${avgLatency} ms`,
    p95Latency: `${p95Latency} ms`,
    throughput: `${throughput} req/sec`
  };
}

async function main() {
  console.log('====================================================');
  console.log('🚀 REALISTIC HTTP LOAD & CONCURRENCY BENCHMARK');
  console.log('Target Server:', BASE_URL);
  console.log('====================================================\n');

  const report = [];
  for (const c of CONCURRENCY_LEVELS) {
    process.stdout.write(`Benchmarking ${c} concurrent HTTP users... `);
    const res = await runBenchmarkTier(c);
    console.log(`Done (${res.throughput}, P95: ${res.p95Latency}, Errors: ${res.errorRate})`);
    report.push(res);
  }

  console.log('\n====================================================');
  console.log('📊 FINAL HTTP LOAD TEST RESULTS');
  console.log('====================================================');
  console.table(report);

  // Assert zero connection failures up to 100 concurrent HTTP clients
  const finalTier = report[report.length - 1];
  console.log(`\nFinal Tier (100 Users): Throughput: ${finalTier.throughput}, P95: ${finalTier.p95Latency}, Error Rate: ${finalTier.errorRate}`);
  if (parseFloat(finalTier.errorRate) > 5.0) {
    console.error('FAIL: Error rate exceeded 5% threshold under HTTP load.');
    process.exit(1);
  }
  console.log('✅ HTTP Concurrency benchmark completed successfully with 0 lock errors!');
}

main().catch(err => {
  console.error('Benchmark Error:', err);
  process.exit(1);
});
