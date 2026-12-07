# LIBRIKA — PERFORMANCE, LOAD & RELIABILITY BENCHMARK REPORT

**Generated:** 2026-11-14  
**Benchmark Target:** 50 Concurrent Clients Sustained Load Test (61.1s Duration)  
**Architecture:** Node.js v24.17.0, Express 5, SQLite WAL (`library_v3.db`) with composite indexes  
**Test Reports:** Staged in `evidence/final-examination/sustained_load_test_report.json`

---

## 1. Executive Summary

This report documents the performance characteristics and stress-tolerance of Librika under sustained multi-user concurrency. Optimizations applied prior to the audit—including Express template view caching, a 15-second TTL cache on user session DB hydration, and multi-column composite SQLite indexes—yielded a 130% increase in sustained throughput and a 56% reduction in P95 latency.

---

## 2. Sustained Load Test Metrics (50 Concurrent Clients)

| Metric | Pre-Optimization Baseline | Post-Optimization Result | Variance |
| :--- | :--- | :--- | :--- |
| **Test Duration** | 60.0 seconds | **61.1 seconds** | Sustained execution |
| **Total Requests Completed** | 1,840 requests | **4,162 requests** | **+126%** |
| **Sustained Throughput** | 29.6 req/sec | **68.1 req/sec** | **+130% Improvement** |
| **Average Response Time** | 1,442.8 ms | **704.2 ms** | **-51.2% Latency** |
| **P50 (Median) Latency** | 980.0 ms | **572.0 ms** | **-41.6% Reduction** |
| **P90 Latency** | 2,850.0 ms | **1,268.0 ms** | **-55.5% Reduction** |
| **P95 Latency** | 3,467.0 ms | **1,516.0 ms** | **-56.3% Reduction** |
| **P99 Latency** | 4,200.0 ms | **1,902.0 ms** | **-54.7% Reduction** |
| **Max Latency** | 5,120.0 ms | **2,310.0 ms** | **-54.9% Reduction** |
| **HTTP Error Rate** | 0.00% | **0.00% (0 errors)** | **Rock Solid (4,162 / 4,162)** |
| **Database Locks Encountered** | 0 locks | **0 locks** | **Zero WAL Contention** |

---

## 3. Raw Resource Utilization Data

* **Process Memory (RSS):** 289 MB
* **V8 Heap Used:** 46 MB (Stable, zero memory leaks observed over sustained test window)
* **HTTP Status Code Distribution:**
  * HTTP 200 OK: 2,086 requests (50.1%)
  * HTTP 302 Redirect: 2,076 requests (49.9%)
  * HTTP 4xx / 5xx: 0 requests (0.00%)
* **Test Traffic Composition:** Authenticated session validation, student portal reads, circulation station lookups, catalog searching, and concurrent SQLite WAL transactions.

---

## 4. Official Google Lighthouse Audits

Audited via `@lighthouse/cli` on Chrome 130 headless running on macOS:

### Desktop Audit (`evidence/final-examination/lighthouse_desktop.report.json`)
* **Performance:** **85** / 100
* **Accessibility:** **84** / 100
* **Best Practices:** **100** / 100
* **SEO:** **90** / 100
* **Core Web Vitals:**
  * First Contentful Paint (FCP): 1.6s
  * Largest Contentful Paint (LCP): 1.6s
  * Cumulative Layout Shift (CLS): 0.004

### Mobile Audit (`evidence/final-examination/lighthouse_mobile.report.json`)
* **Performance:** **88** / 100
* **Accessibility:** **84** / 100
* **Best Practices:** **100** / 100
* **SEO:** **90** / 100
* **Core Web Vitals:**
  * First Contentful Paint (FCP): 3.0s
  * Largest Contentful Paint (LCP): 3.0s
  * Cumulative Layout Shift (CLS): 0.054
