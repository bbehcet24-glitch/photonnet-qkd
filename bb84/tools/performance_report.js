#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * performance_report.js — bench_kme, bench_postprocessing ve bench_afterpulse_stability sonuçlarının tek raporu.
 * Ölçüm YAPMAZ; yalnız bb84/reports/bench_*.json okur. Çıktı: docs/PERFORMANCE_RELIABILITY.md, bb84/reports/performance_reliability.json.
 */
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto"), ROOT = path.resolve(__dirname, "..", ".."), R = path.join(ROOT, "bb84", "reports");
const rd = (f) => JSON.parse(fs.readFileSync(path.join(R, f + ".json"), "utf8")), K = rd("bench_kme"), P = rd("bench_postprocessing"), A = rd("bench_afterpulse_stability"), k = Object.fromEntries(Object.entries(K.parts).map(([n, v]) => [n, v.data]));
const T = (h, rows) => `| ${h.join(" | ")} |\n|${h.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`;
const ms = (x) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)), D = (d) => [d.p50, d.p95, d.p99].map(ms), pc = (x, d = 1) => `${(100 * x).toFixed(d).replace("-", "−")} %`;
const rng = (a) => { const s = [...new Set([Math.min(...a), Math.max(...a)].map(ms))]; return s.join("–"); }, f0 = (x) => Math.round(x).toLocaleString("en-US");
const hs = (c, m) => k.handshake.rows.find((r) => r.cert === c && r.mode === m), pool = (n, a) => k.pool.find((r) => r.pool === n && r.keyMaxAge === a), sc = Object.fromEntries(k.scenarios.rows.map((r) => [r.id, r]));
const at = k.atomic, ro = k.rotation, cl = ro.client, pairs = k.latency.closed.flatMap((x) => x.runs).concat(k.latency.open), nPairs = pairs.reduce((s, r) => s + r.pairs, 0);
const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, "bb84", "photonnet_core.js"))).digest("hex");
const checks = [
  { name: "P1 Bütün gecikme koşularında hata 0, master ve slave anahtarı aynı", ok: pairs.every((r) => !Object.keys(r.errors).length && r.mismatch === 0), detail: `${nPairs} anahtar çifti` },
  { name: "P2 Stok bitimi: kısmi yanıt yok, mükerrer yok, toplam korunuyor", ok: at.exhaustion.partial === 0 && at.exhaustion.duplicates === 0 && at.exhaustion.delivered === at.exhaustion.imported && at.exhaustion.other === 0, detail: "" },
  { name: "P3 Aynı key_ID'ye 32 eşzamanlı istekten tam biri kazanıyor", ok: at.decRace.exactlyOne === at.decRace.keyIds && at.decRace.wrongKey === 0, detail: "" },
  { name: "P4 Kapasite düşürmesi ve yarıda kesilen isteklerle muhasebe açığı 0", ok: at.capacity.balance === 0 && at.capacity.duplicates === 0 && at.capacity.droppedCapacity > 0 && at.capacity.slaveReceived === at.capacity.destroyed, detail: "" },
  { name: "P5 Emekli küme sınırında eski dosyalar yeniden gelirken mükerrer teslim yok", ok: at.retired.duplicates === 0 && at.retired.evicted > 0 && at.retired.freshNeverDelivered === 0, detail: "" },
  { name: "P6 İstemci sertifikası rotasyonunda anahtar kaybı yok, S1–S6 geçti", ok: cl.accounting.imported === cl.accounting.stored + cl.accounting.destroyed + cl.accounting.expiredHalfOpen && ro.slaveRevoked.recovered === ro.slaveRevoked.halfOpen && k.scenarios.rows.every((r) => r.verdict === "PASS"), detail: "" },
  { name: "P7 Ölçülen çekirdek şimdiki çekirdek", ok: P.coreSha256 === coreSha && A.coreSha256 === coreSha, detail: coreSha.slice(0, 16) + "…" },
];
const EN = { P1: "No error in any latency run; master and slave got the same key", P2: "Pool exhaustion: no partial answer, no duplicate, total conserved", P3: "Of 32 simultaneous requests for one key_ID exactly one wins", P4: "Every key accounted for with capacity drops and aborted requests", P5: "No key delivered twice when old files return at the retired-list limit", P6: "No key lost in client certificate rotation; scenarios S1–S6 as expected", P7: "The measured core is the current core",
  B1: "No remaining error in any block that Cascade reported as converged", B2: "Exact violation probability below ε² for every block size", B3: "Violations on real errors do not exceed ε", B4: "Same input, same decision, key length and key hash in separate processes", B5: "Alice's and Bob's keys never differ",
  S1: "Clicks never exceed pulses; counters match the event list", S2: "Same seed, same SHA-256 in 5 processes", S3: "Same SHA-256 on the other Node versions", S4: "No lasting heap growth over 200 samplings", S5: "A request too large for memory is refused up front" };
const leak = P.leak, big = leak.filter((r) => r.n >= 10000), iid = (n) => leak.filter((r) => r.n === n), nc = leak.filter((r) => r.notConverged), oc = P.decisions.operatingCurve, c5 = (p, m, x) => A.cost.find((r) => r.path === p && r.model === m && r.P === x), bad = A.big.filter((b) => !/^(ok|refused by a limit)$/.test(b.result));
const pl = ro.server.plain, rs = ro.server.retiredState, open = k.latency.open, o100 = pool(100000, true), n100 = pool(100000, false);

const md = `# Measured performance and reliability

Generated by \`node bb84/tools/performance_report.js\` on ${new Date().toISOString().slice(0, 10)} from \`bench_kme.js\`, \`bench_postprocessing.js\` and \`bench_afterpulse_stability.js\`. Core SHA-256 \`${coreSha.slice(0, 8)}…${coreSha.slice(-6)}\`.

Machine: ${K.env.cores} × ${K.env.cpu}, ${K.env.memGb} GB, Node ${K.env.node}, OpenSSL ${K.env.openssl}, a shared cloud container. KME, clients and certificate authority run on this one machine over 127.0.0.1, so **no network delay is included** and the clients compete with the KME for CPU. Keys in the KME tests are random bytes, not QKD output.

## Problems found and fixed

The first run (commit \`24d760e\`) found six problems. All six are fixed; "now" comes from this run.

${T(["", "Problem", "Before", "Now", "What changed"], [
    ["1", "**A restarted KME handed out used keys again** when started with the same \`--keystore\` file", "20 of 20 delivered keys issued a second time", `${pl.reissuedAlreadyDelivered} of 20 reissued; all ${pl.halfOpenBefore} half-open keys returned to the slave (HTTP ${pl.halfOpenDecStatus})`, "The KME writes each key_ID to a journal on disk before the key leaves (\`--issued-journal\`, always on with \`--keystore\`)"],
    ["2", "Renewing the KME's own certificate needed a restart; with \`--retired-state\` that lost the whole pool", "80 of 80 remaining keys lost", `New certificate served without a restart: ${pl.newCertServedWithoutRestart ? "yes" : "NO"}. After a restart ${rs.storedAfter} of ${rs.unusedBefore} unused keys are still there`, "The KME loads a changed certificate within 2 s, if key and certificate match"],
    ["3", "\`rotate_cert.sh\` moved the old certificate away before the new one existed", "File missing for 1352 ms (median), 2,323 failed connections", `File missing: ${cl.fileMissingMs ? ms(cl.fileMissingMs.p50) + " ms" : "never seen"}; failed connections: ${Object.values(cl.clients.rereads.errors).reduce((a, b) => a + b, 0)}`, "The new pair is created first, then swapped in, then the old one is revoked"],
    ["4", "With \`--key-max-age-s\`, every \`enc_keys\` scanned the whole pool", "100,000 keys: p50 15.6 ms", `p50 ${ms(o100.enc.p50)} ms`, "Keys ordered by age in a heap"],
    ["5", "\`/status\` counted the whole pool on every call", "100,000 keys: p50 11.7 ms", `p50 ${ms(n100.status.p50)} ms`, "Counters kept up to date"],
    ["6", "The event sampler ran out of memory on a request that was too large", "8 of 16 cases crashed or failed after filling the memory", `${bad.length} of ${A.big.length}`, "Refused before any array is built (core v6.5)"],
  ])}
The journal is written with \`fdatasync\` before each answer, so the latency below includes the disk. Requests that wait at the same time share one write. Keys that arrive through \`--keystore-inbox\` are still held in memory only, so unused ones are lost at a restart unless the producer drops the file again; a second journal next to the inbox keeps used ones from being issued twice.

## 1. ETSI GS QKD 014 interface

### Request latency

One key per request, mTLS (RSA-4096), warm connections, 100,000 keys in the pool at the start, load generator in separate processes. Times in ms.

${T(["Load", "enc_keys p50 / p95 / p99", "dec_keys p50 / p95 / p99", "Key pairs per second", "KME CPU"], k.latency.closed.map((x) => [`${x.c} client${x.c > 1 ? "s" : ""}, as fast as possible (range of 3 runs)`, ["p50", "p95", "p99"].map((p) => rng(x.runs.map((r) => r.enc[p]))).join(" / "), ["p50", "p95", "p99"].map((p) => rng(x.runs.map((r) => r.dec[p]))).join(" / "), `${f0(Math.min(...x.runs.map((r) => r.pairsPerS)))}–${f0(Math.max(...x.runs.map((r) => r.pairsPerS)))}`, `${Math.min(...x.runs.map((r) => Math.round(r.kmeCpuPct)))}–${Math.max(...x.runs.map((r) => Math.round(r.kmeCpuPct)))} %`]))}
At a constant arrival rate, the time from the planned start of a pair to its end (enc_keys, then dec_keys). A stalled server cannot hide here, which it can in the table above.

${T(["Load", "Planned rate", "Pair p50 / p95 / p99", "Longest", "KME memory"], open.map((r) => [`${r.name}, ${r.seconds} s`, `${f0(r.rate)} pairs/s`, D(r.pairFromSchedule).join(" / "), ms(r.pairFromSchedule.max), `${f0(r.rssMbStart)} → ${f0(r.rssMbEnd)} MB`]))}
- ${f0(nPairs)} key pairs: no error, and both sides always got the same key.
- The KME is single-threaded; about ${(Math.round(Math.max(...k.latency.closed.flatMap((x) => x.runs.map((r) => r.pairsPerS))) / 100) * 100).toLocaleString("en-US")} pairs per second is its limit on this machine.
- The long tail comes mainly from new mTLS connections opened under load. Clients should keep connections open.

### Cost of mTLS

One \`/status\` request per measurement, one client. Times in ms.

${T(["Certificates", "Connection", "Total p50 / p95 / p99", "KME CPU per request"], [["RSA-4096", "full"], ["RSA-4096", "resumed"], ["RSA-4096", "warm"], ["ECDSA P-256", "full"], ["ECDSA P-256", "resumed"], ["ECDSA P-256", "warm"]].map(([c, m]) => { const r = hs(c, m); return [c, { full: "new, full handshake", resumed: "new, resumed session", warm: "kept open" }[m], D(r.total).join(" / "), `${r.kmeCpuMs.toFixed(2)} ms`]; }).concat(k.handshake.rows.filter((r) => /OCSP/.test(r.cert)).map((r) => [r.cert, `kept open, ${r.mode}`, D(r.total).join(" / "), "—"])))}
- With 32 clients opening new connections at once: ${f0(hs("RSA-4096", "full, 32 concurrent").perS)} per second with RSA-4096 and ${f0(hs("ECDSA P-256", "full, 32 concurrent").perS)} with ECDSA P-256. All clients shared one process, so these are lower bounds.
- The PKI scripts issue RSA-4096. ECDSA P-256 halves the KME's CPU per handshake.

### Pool size

p50 / p99 in ms, one client.

${T(["Pool", "enc_keys", "enc_keys with key lifetime", "/status", "KME memory"], [1000, 10000, 100000].map((n) => { const a = pool(n, false), b = pool(n, true), g = (d) => `${ms(d.p50)} / ${ms(d.p99)}`; return [f0(n), g(a.enc), g(b.enc), g(a.status), `${f0(a.rssMb)} MB`]; }))}
### Certificate rotation

- **Client certificates:** ${cl.rotations} rotations under load lost no key (${f0(cl.accounting.imported)} imported = ${f0(cl.accounting.stored)} stored + ${f0(cl.accounting.destroyed)} delivered + ${cl.accounting.expiredHalfOpen} expired). Clients that re-read the files on every connection: ${f0(cl.clients.rereads.ok)} connections, ${Object.values(cl.clients.rereads.errors).reduce((a, b) => a + b, 0)} errors.
- **Slave certificate revoked while it still had ${ro.slaveRevoked.halfOpen} keys to fetch:** the new certificate fetched all ${ro.slaveRevoked.recovered}. The old one was refused ${((ro.slaveRevoked.oldCertRejectedMs - ro.slaveRevoked.rotateCommandMs) / 1000).toFixed(1)} s after the rotation command ended (the KME checks the revocation list every 2 s), and its saved TLS session could not be resumed.
- **With CRL and OCSP** (\`cert_rotation_revocation_scenarios.js\`, ${k.scenarios.rows.filter((r) => r.verdict === "PASS").length}/${k.scenarios.rows.length} as expected): a new certificate was accepted after ${ms(sc.S2.detail.yeni_sertifika_kabul_suresi_ms / 1000)} s in the revoke-and-replace case. A connection that was already open stayed usable for ${(sc.S5.detail.iptal_sonrasi_reddedilene_kadar_gecen_sure_ms / 1000).toFixed(0)} s after revocation, the OCSP cache time.
- **Server certificate:** replaced while the KME runs; see problem 2. Restart with a used pool: ${ms(pl.outageMs)} ms outage, no key issued twice.

### Atomicity at the limits

${T(["Situation", "Result"], [
    [`Pool runs out: ${at.exhaustion.clients} clients request 1–128 keys each from ${f0(at.exhaustion.imported)}`, `${f0(at.exhaustion.delivered)} delivered, ${at.exhaustion.duplicates} duplicates, ${at.exhaustion.partial} partial answers; ${at.exhaustion.refused503} requests refused whole (503)`],
    [`${at.decRace.parallel} simultaneous \`dec_keys\` for one key_ID, ${at.decRace.keyIds} times`, `exactly one succeeded in ${at.decRace.exactlyOne} of ${at.decRace.keyIds}`],
    ["Batch of 51 key_IDs with one invalid", `refused (${at.batch.invalidStatus}); the ${at.batch.recovered} valid keys were still available afterwards`],
    [`Capacity ${at.capacity.cap} (drop-oldest) during import and delivery, ${f0(at.capacity.abortedRequests)} requests cut off by the client`, `${f0(at.capacity.imported)} imported = ${at.capacity.stored} stored + ${f0(at.capacity.destroyed)} delivered + ${f0(at.capacity.expiredHalfOpen)} expired half-open + ${f0(at.capacity.droppedCapacity)} dropped; difference ${at.capacity.balance}`],
    [`Retired list full (limit ${at.retired.retiredMax}) while old files are imported again`, `${f0(at.retired.replayed)} old keys offered again, ${at.retired.duplicates} delivered twice; all ${f0(at.retired.given)} new keys delivered`],
  ])}
A request cut off by the client costs its keys: they expire as half-open. ETSI 014 has no acknowledgement that would prevent this. \`/status\` reports the number of half-open keys (\`half_open_count\`).

## 2. Post-processing and leakage accounting

### Leakage: estimate against the Cascade that ran

Deviation of \`expectedLeakEC\` from the disclosed bits, QBER 0.5–10.5 %. Negative: the estimate is too low.

${T(["Key block", "Blocks", "Mean, independent errors", "Mean, errors in bursts", "Single block, 1σ (worst QBER)", "Not converged"], [1000, 3000, 10000, 30000, 100000].map((n) => { const a = iid(n), i = a.filter((r) => r.kind === "iid"), b = a.filter((r) => r.kind === "burst"), m = (x) => `${pc(Math.min(...x.map((r) => r.bias)))} … ${pc(Math.max(...x.map((r) => r.bias)))}`; return [f0(n), f0(a.reduce((s, r) => s + r.reps, 0)), m(i), m(b), pc(Math.max(...a.map((r) => r.sd))), `${a.reduce((s, r) => s + r.notConverged, 0)}`]; }))}
Real detector clicks (CORA data190), blocks of 40,000 bits:

${T(["Run", "Blocks", "QBER", "Mean deviation", "Range"], P.real.map((r) => [r.f, r.blocks, pc(r.q), pc(r.bias), `${pc(r.min)} … ${pc(r.max)}`]))}
- The estimate only decides whether to continue. The final key length uses the bits that Cascade really disclosed.
- From 10,000 bits up the mean is within ${pc(Math.max(...big.map((r) => Math.abs(r.bias))))}. Below that a single block can deviate by tens of per cent, but the finite-key terms leave no key there anyway.
- Cascade did not converge in ${nc.reduce((s, r) => s + r.notConverged, 0)} of ${f0(leak.reduce((s, r) => s + r.reps, 0))} blocks, all of ${f0(Math.max(...nc.map((r) => r.n)))} bits or fewer. Such a block is refused. No converged block had a remaining error.

### Coverage of Q + μ

The exact probability that the key error exceeds the tested rate plus μ, from the hypergeometric distribution and for the worst possible number of errors. Because this probability enters the security proof as a square root (Tomamichel et al. 2012), it must stay below ε², not ε.

${T(["Key / test bits", "μ at ε = 10⁻¹⁰", "Exact probability", "Required"], P.exact.filter((r) => r.eps < 1e-3).map((r) => [`${f0(r.n)} / ${f0(r.k)}`, pc(r.mu, 2), `10^${r.worstLog10.toFixed(1).replace("-", "−")}`, "10^−20"]))}
On real, drifting errors at ε = 5 %: ${P.cover.reduce((s, r) => s + r.violations, 0)} violations in ${f0(P.cover.reduce((s, r) => s + r.draws, 0))} draws. This holds for a random test sample; it says nothing about a sample an attacker can influence.

### Repeatability of decisions

- ${P.decisions.inputs} inputs, each run in ${P.decisions.digest.length} separate processes: the same decision, key length and key hash every time (SHA-256 \`${P.decisions.digest[0].slice(0, 16)}…\`).
- Share of blocks accepted, 40 random blocks per point:

${T(["QBER", ...[...new Set(oc.map((r) => r.q))].map((q) => pc(q))], [20000, 60000].map((n) => [`${f0(n)} clicks`, ...oc.filter((r) => r.n === n).map((r) => `${Math.round(100 * r.accept)} %`)]))}
The switch from accept to refuse is about one percentage point wide, because the tested error rate fluctuates from block to block.

## 3. Chained afterpulses

${T(["Path", "Model", "P", "Clicks", "CPU per click", "Memory per click"], A.cost.map((r) => [r.path, r.model, r.P || "—", f0(r.events), `${r.usPerEvent.toFixed(2)} µs`, `${r.bytesPerEvent.toFixed(0)} B`]))}
- CPU per click stays within ${pc(Math.max(...["single-photon", "decoy"].flatMap((p) => [0.05, 0.25, 0.5].map((x) => c5(p, "chain", x).usPerEvent / c5(p, "off", 0).usPerEvent - 1))), 0)} of the model being off. Total cost grows with the number of clicks, at most 1/(1 − P) = 2 times at the largest allowed P of 0.5.
- **Bounds:** the total never exceeded the number of pulses, also in a saturated channel at P = 0.5 (${A.bound.reduce((s, b) => s + b.seeds, 0)} runs). P above 0.5, a missing P and NaN are refused (\`core_v64_afterpulse_chain_test.js\`).
- **Memory:** no growth over 200 samplings (heap ${A.soak.heapMb[0].toFixed(1)} → ${A.soak.heapMb[A.soak.heapMb.length - 1].toFixed(1)} MB). More than 2²⁴ expected clicks per call are refused (core v6.5); with a 2 GB heap, 1.5 × 10⁷ clicks worked.
- **Same seed, same result:** identical SHA-256 \`${A.digest[0].digest.slice(0, 16)}…\` in 5 processes and on Node ${[...new Set(A.digest.map((d) => d.node))].join(", ")}, all on this x86-64 machine. Other processor types were not tested.

## Limits of these measurements

- One machine, loopback only, a shared container. Expect other absolute numbers elsewhere; the ratios carry over better.
- p99 of ${f0(Math.min(...k.latency.closed.flatMap((x) => x.runs.map((r) => r.pairs))))} or more pairs per run. The longest values are single events.
- The longest load was 60 seconds. This is not an endurance test.
- One KME serves both sides here. In a real deployment there are two, and synchronising them is not covered by ETSI 014 or by this test.
- No hardware, no QRNG, no independent security audit, no certification.

## Integrity checks

${[...checks, ...P.checks, ...A.checks].map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name.slice(0, 2)} ${EN[c.name.slice(0, 2)]}`).join("\n")}
`;
const all = [...checks, ...P.checks, ...A.checks], passed = checks.filter((c) => c.ok).length;
fs.writeFileSync(path.join(ROOT, "docs", "PERFORMANCE_RELIABILITY.md"), md);
fs.writeFileSync(path.join(R, "performance_reliability.json"), JSON.stringify({ generatedAt: new Date().toISOString(), coreSha256: coreSha, checks, passed, total: checks.length }, null, 1));
console.log(`${all.filter((c) => c.ok).length}/${all.length} denetim; tutmayan: ${all.filter((c) => !c.ok).map((c) => c.name.slice(0, 60)).join(" | ") || "yok"}`);
process.exit(passed === checks.length ? 0 : 1);
