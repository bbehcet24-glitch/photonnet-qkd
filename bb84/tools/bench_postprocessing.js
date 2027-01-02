#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * bench_postprocessing.js — son işleme ve sızıntı muhasebesi ölçümü:
 *   leak      çekirdeğin sızıntı tahmini (expectedLeakEC) ile koşulan Cascade'in açıkladığı bit: blok boyu × QBER × hata yapısı; gerçek CORA sayımları
 *   coverage  Q + μ kapsaması: çekirdeğin KENDİ ε'unda (1e-10) tam hipergeometrik kuyrukla, en kötü hata sayısı üzerinden; ayrıca ε = %5'te gerçek bloklarla
 *   decisions kabul/ret: aynı girdi ayrı süreçlerde aynı karar ve aynı SHA-256; karar eğrisi (QBER'e göre kabul oranı)
 * Kullanım: node bb84/tools/bench_postprocessing.js   (4 alt süreç). Çıktı: bb84/reports/bench_postprocessing.json
 */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto"), { fork } = require("child_process");
const BB = path.resolve(__dirname, ".."), core = require("../photonnet_core.js"), bridge = require("../hal_pe_bridge.js");
const { QKDSecurityProof: P, CascadeReconciliation: C, SecureMessageSession: S, mulberry32 } = core, D = S.DEFAULTS;
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, sd = (x) => { const m = mean(x); return Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, x.length - 1)); };
const sha = (x) => crypto.createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex");
/** Alice biti düzgün; hata: "iid" bağımsız, "burst" ortalama 8 bitlik kümeler (içinde %50 hata), toplam oran q. */
function block(n, q, kind, seed) {
  const r = mulberry32(seed), A = new Array(n), B = new Array(n); let left = 0;
  for (let i = 0; i < n; i++) { let e; if (kind === "iid") e = r() < q; else { if (left <= 0 && r() < q / 4) left = 1 + Math.floor(-8 * Math.log(1 - r())); e = left > 0 && r() < 0.5; left--; } A[i] = r() < 0.5 ? 1 : 0; B[i] = A[i] ^ (e ? 1 : 0); }
  return [A, B];
}
const load = (f) => fs.readFileSync(path.join(BB, "data", "cora_data190", f + ".txt"), "latin1").split(/\r?\n/).map((l) => /^\s*\d+\s+(\d+)\s+(\d+)\s*$/.exec(l)).filter(Boolean).map((m) => [+m[1], +m[2]]);
/** Gerçek tıklamalar zaman sırasıyla (0,1 s aralıkları); aralık içi sıra kayıtlı değil → tohumla karışır. Doğru dedektör: çok sayan. */
function realBits(f, seed) { const d = load(f), r = mulberry32(seed), good = d.reduce((s, x) => s + x[0] - x[1], 0) > 0 ? 0 : 1, out = []; for (const x of d) { const a = []; for (let i = 0; i < x[0] + x[1]; i++) a.push((i < x[0] ? 0 : 1) === good ? 0 : 1); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } for (const v of a) out.push(v); } return out; } // 1 = hata
const hal = (pairs, tag) => { const s = sha("bench:" + tag), m = bridge.testMask(s, pairs.length, D.testFraction), h = { schema: "photonnet.hal-pe/1", peSeedHex: s, clickCount: pairs.length, testFraction: D.testFraction, unexplainedDiscardTests: 0, keyPairs: [], testPairs: [] }; pairs.forEach(([a, b], j) => h[m[j] ? "testPairs" : "keyPairs"].push([j, a, b])); return h; };

const JOBS = {
  leak({ n, q, kind, reps, seed }) {
    const ratio = [], fec = []; let fail = 0, wrong = 0, ms = 0;
    for (let i = 0; i < reps; i++) {
      const [A, B] = block(n, q, kind, seed + i), e = A.reduce((s, a, j) => s + (a ^ B[j]), 0) / n, t = process.hrtime.bigint(), c = C.reconcile(A, B, Math.max(q, 0.005), mulberry32(seed + 5000 + i)); ms += Number(process.hrtime.bigint() - t) / 1e6;
      if (!c.converged) fail++; else if (c.correctedBobBits.some((b, j) => b !== A[j])) wrong++;
      ratio.push(P.expectedLeakEC(n, e) / c.leakedBits - 1); if (e > 0) fec.push(c.leakedBits / (n * P.h2(e)));
    }
    return { n, q, kind, reps, bias: mean(ratio), sd: sd(ratio), min: Math.min(...ratio), max: Math.max(...ratio), fEC: fec.length ? mean(fec) : null, notConverged: fail, undetectedErrors: wrong, msPerBlock: ms / reps };
  },
  real({ f }) {
    const e = realBits(f, 7), n = 40000, rows = []; for (let k = 0; (k + 1) * n <= e.length && k < 12; k++) { const r = mulberry32(900 + k), pr = e.slice(k * n, (k + 1) * n).map((x) => { const a = r() < 0.5 ? 1 : 0; return [a, a ^ x]; }), A = pr.map((p) => p[0]), B = pr.map((p) => p[1]), qb = mean(e.slice(k * n, (k + 1) * n)), c = C.reconcile(A, B, Math.max(qb, 0.005), mulberry32(33 + k)); rows.push({ q: qb, d: P.expectedLeakEC(n, qb) / c.leakedBits - 1, ok: c.converged && c.correctedBobBits.every((b, j) => b === A[j]) }); }
    return { f, blocks: rows.length, n, q: mean(rows.map((r) => r.q)), bias: mean(rows.map((r) => r.d)), sd: sd(rows.map((r) => r.d)), min: Math.min(...rows.map((r) => r.d)), max: Math.max(...rows.map((r) => r.d)), corrected: rows.filter((r) => r.ok).length };
  },
  /** max_K P[ anahtar hata oranı > test hata oranı + μ ], N = n + k içinde K hata, k'lik test örneklemi yerine koymadan (tam hipergeometrik). */
  exact({ n, k, eps }) {
    const N = n + k, mu = P.statisticalFluctuation2(n, k, eps), lf = new Float64Array(N + 2); for (let i = 1; i <= N; i++) lf[i] = lf[i - 1] + Math.log(i); const lc = (a, b) => (b < 0 || b > a ? -Infinity : lf[a] - lf[b] - lf[a - b]);
    let worst = -Infinity, wK = 0; const step = Math.max(1, Math.floor(N / 4000));
    for (let K = 1; K <= N; K += step) { // ihlal: (K − t)/n > t/k + μ ⇔ t < (K/n − μ)·nk/N
      const T = Math.ceil((K / n - mu) * n * k / N - 1e-9) - 1; if (T < Math.max(0, K - n)) continue; let s = -Infinity; for (let t = Math.min(T, K, k); t >= Math.max(0, K - n); t--) { const v = lc(K, t) + lc(N - K, k - t) - lc(N, k); s = s === -Infinity ? v : s + Math.log1p(Math.exp(v - s)); if (v < s - 40) break; } if (s > worst) { worst = s; wK = K; } }
    return { n, k, eps, mu, worstLog10: worst / Math.LN10, atQber: wK / N };
  },
  /** Gerçek (kayan, kümeli) hatalarda ε = %5 kapsaması: rastgele test alt kümesi. */
  realCover({ f, eps, draws }) {
    const e = realBits(f, 11), n0 = 20000, r = mulberry32(4242); let v = 0, m = 0, tight = -1;
    for (let b = 0; (b + 1) * n0 <= e.length && b < 10; b++) { const x = e.slice(b * n0, (b + 1) * n0), K = x.reduce((a, c) => a + c, 0); for (let i = 0; i < draws; i++) { let k = 0, t = 0; for (let j = 0; j < n0; j++) if (r() < D.testFraction) { k++; t += x[j]; } const n = n0 - k, mu = P.statisticalFluctuation2(n, k, eps), diff = (K - t) / n - t / k; m++; if (diff > mu) v++; tight = Math.max(tight, diff / mu); } }
    return { f, eps, draws: m, violations: v, closest: tight };
  },
  decide({ cases }) { return cases.map(({ n, q, kind, seed }) => { const [A, B] = block(n, q, kind, seed), r = bridge.runPostProcessing(hal(A.map((a, i) => [a, B[i]]), `${n}:${q}:${kind}:${seed}`), { returnKey: true }); return { code: r.code, ell: r.ell || 0, h: sha({ ...r, keyBits: r.keyBits ? sha(r.keyBits.join("")) : null }) }; }); },
};
if (process.argv[2] === "--job") { process.on("message", (m) => process.send({ id: m.id, r: JOBS[m.job](m.a) })); return; }

/** İşleri sırayla boşalan alt sürece verir; `fresh`: her iş yeni süreçte. */
async function pool(jobs, width = os.cpus().length, fresh = false) {
  const out = new Array(jobs.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(width, jobs.length) }, async () => { let c = null; while (next < jobs.length) { const id = next++; if (!c || fresh) { if (c) c.kill(); c = fork(__filename, ["--job"]); } out[id] = await new Promise((ok, no) => { c.once("message", (m) => ok(m.r)); c.once("exit", (x) => no(new Error(`alt süreç çıktı: ${x}, iş ${JSON.stringify(jobs[id]).slice(0, 200)}`))); c.send({ id, ...jobs[id] }); }); c.removeAllListeners("exit"); } if (c) c.kill(); }));
  return out;
}
(async () => {
  const t0 = Date.now(), QS = [0.005, 0.01, 0.02, 0.03, 0.05, 0.07, 0.09, 0.105], NS = [[1000, 200], [3000, 100], [10000, 40], [30000, 16], [100000, 8]];
  const leakJobs = NS.flatMap(([n, reps], a) => QS.flatMap((q, b) => ["iid", "burst"].map((kind, c) => ({ job: "leak", a: { n, q, kind, reps, seed: 1e6 * (a + 1) + 1e4 * b + 5e5 * c } }))));
  const runs = ["2-SPE_46db", "3-PBS_46db", "3-PBS_49db", "3-PBS_52db", "4-MPC_h", "4-MPC_v", "5-SMF_15km", "5-SMF_20km", "5-SMF_25km"], leak = await pool(leakJobs), real = await pool(runs.map((f) => ({ job: "real", a: { f } })));
  const ex = await pool([[400, 100], [1600, 400], [4000, 1000], [8000, 2000], [16000, 4000], [40000, 10000], [80000, 20000], [160000, 40000]].flatMap(([n, k]) => [D.epsPE, 0.05].map((eps) => ({ job: "exact", a: { n, k, eps } }))));
  const cover = await pool(runs.slice(1, 6).map((f) => ({ job: "realCover", a: { f, eps: 0.05, draws: 200 } })));
  // karar tekrarlanabilirliği: 96 girdi × 3 ayrı süreç; karar eğrisi: QBER başına 40 tohum
  const mix = []; for (const n of [5000, 20000, 50000]) for (const q of [0.01, 0.04, 0.06, 0.08, 0.1, 0.12, 0.2, 0.45]) for (const kind of ["iid", "burst"]) for (let s = 0; s < 2; s++) mix.push({ n, q, kind, seed: 77000 + mix.length });
  const parts = Array.from({ length: 4 }, (_, i) => mix.filter((_, j) => j % 4 === i)), rep = []; for (let r = 0; r < 3; r++) rep.push(sha((await pool(parts.map((cases) => ({ job: "decide", a: { cases } })), 4, true)).flat())); const last = (await pool(parts.map((cases) => ({ job: "decide", a: { cases } })), 4, true)).flat(), codes = {}; for (const x of last) codes[x.code] = (codes[x.code] || 0) + 1; rep.push(sha(last));
  const grid = [0.03, 0.04, 0.05, 0.055, 0.06, 0.065, 0.07, 0.08, 0.1, 0.12], oc = (await pool(grid.flatMap((q, i) => [20000, 60000].map((n) => ({ job: "decide", a: { cases: Array.from({ length: 40 }, (_, s) => ({ n, q, kind: "iid", seed: 5e6 + 1e4 * i + s })) } }))))).map((r, i) => { const c = {}; for (const x of r) c[x.code] = (c[x.code] || 0) + 1; return { q: grid[i >> 1], n: [20000, 60000][i % 2], accept: r.filter((x) => x.code === "OK").length / r.length, codes: c }; });
  const checks = [
    { name: "B1 Cascade'in 'yakınsadı' dediği hiçbir blokta hata kalmadı", ok: leak.every((r) => r.undetectedErrors === 0) && real.every((r) => r.corrected === r.blocks), detail: `${leak.reduce((s, r) => s + r.reps, 0)} sentetik, ${real.reduce((s, r) => s + r.blocks, 0)} gerçek blok; yakınsamayan ${leak.reduce((s, r) => s + r.notConverged, 0)}` },
    { name: "B2 Tam ihlal olasılığı her (n, k)'de ε²'nin altında (en kötü hata sayısı; ispatta √olasılık girer, Tomamichel 2012)", ok: ex.every((r) => r.worstLog10 <= 2 * Math.log10(r.eps)), detail: ex.map((r) => `${r.n}/${r.k} ε ${r.eps}: 10^${r.worstLog10.toFixed(1)}`).join("; ") },
    { name: "B3 Gerçek hatalarda ihlal oranı ε'u aşmıyor", ok: cover.every((r) => r.violations / r.draws <= r.eps), detail: cover.map((r) => `${r.f} ${r.violations}/${r.draws}`).join(", ") },
    { name: "B4 Aynı girdi 4 ayrı koşuda (16 süreç) aynı karar, ℓ ve anahtar özeti", ok: new Set(rep).size === 1, detail: `${mix.length} girdi, ${rep[0].slice(0, 16)}…` },
    { name: "B5 Hiçbir koşuda Alice ve Bob'un anahtarı farklı değil", ok: !codes.KEY_MISMATCH && oc.every((r) => !r.codes.KEY_MISMATCH), detail: JSON.stringify(codes) },
  ];
  const passed = checks.filter((c) => c.ok).length;
  fs.writeFileSync(path.join(BB, "reports", "bench_postprocessing.json"), JSON.stringify({ generatedAt: new Date().toISOString(), coreSha256: sha(fs.readFileSync(path.join(BB, "photonnet_core.js"), "utf8")), seconds: (Date.now() - t0) / 1000, checks, passed, total: checks.length, leak, real, exact: ex, cover, decisions: { inputs: mix.length, digest: rep, codes, operatingCurve: oc } }, null, 1));
  for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(passed === checks.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
