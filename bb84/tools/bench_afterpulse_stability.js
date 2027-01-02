#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * bench_afterpulse_stability.js — çekirdek v6.4 zincirleme ard-darbe açıkken kararlılık: CPU/bellek, üst sınırlar, belirlenimcilik.
 * Her ölçüm kendi sürecinde koşar (tepe RSS süreç başınadır). Kullanım: node bb84/tools/bench_afterpulse_stability.js [--nodes=/yol/node20,/yol/node24]
 * Çıktı: bb84/reports/bench_afterpulse_stability.json
 */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto"), { spawn } = require("child_process");
const BB = path.resolve(__dirname, ".."), sha = (x) => crypto.createHash("sha256").update(x).digest("hex");
const SRC = { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.8 };

if (process.argv[2] === "--job") {
  require("../detector_profile.js").pinDetectorProfile("snspd", "ölçüm"); const core = require("../photonnet_core.js"), { QuantumKeyDistribution: Q, SecureMessageSession: S, mulberry32 } = core, a = JSON.parse(process.argv[3]);
  const bits = (seed) => { const r = mulberry32(seed); return (n) => { const o = new Array(n); for (let i = 0; i < n; i++) o[i] = r() < 0.5 ? 1 : 0; return o; }; };
  const sample = (n, eta, P, model, decoy, seed) => new Q(seed).deriveSiftedKeyEvents(n, 0, false, mulberry32(seed + 1), { isNight: true, freeSpace: false, detectorProfile: "snspd", channelEta: eta, ...(P ? { afterpulseProb: P } : {}), ...(model ? { afterpulseModel: model } : {}) }, bits(seed + 2), decoy ? SRC : undefined);
  const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
  const out = (x) => { process.stdout.write(JSON.stringify(x)); process.exit(0); }, rss = () => process.resourceUsage().maxRSS / 1024;
  if (a.job === "cost") { const base = rss(), t = process.hrtime.bigint(), c0 = process.cpuUsage(), r = sample(a.n, a.eta, a.P, a.model, a.decoy, 5), ms = Number(process.hrtime.bigint() - t) / 1e6, c = process.cpuUsage(c0); out({ events: r.recon.matched.length, ms, cpuMs: (c.user + c.system) / 1e3, rssMb: rss(), baseMb: base }); }
  if (a.job === "bound") { let worst = 0, over = 0, longest = 0, clicks = 0; for (let s = 0; s < a.seeds; s++) { const r = sample(a.n, a.eta, a.P, "chain", a.decoy, 100 + s), m = r.recon.matched.length, e = r.events, ap = a.decoy ? e.perClass.reduce((x, k) => x + k.nAp, 0) : e.nAp, prim = a.decoy ? e.perClass.reduce((x, k) => x + k.nSig + k.nDark, 0) : e.nSig + e.nDark; worst = Math.max(worst, m / a.n); if (m > a.n || prim + ap !== m) over++; clicks += m; } out({ worst, over, clicks }); }
  if (a.job === "big") { try { const t = Date.now(), r = sample(a.n, a.eta, a.P, a.model, a.decoy, 9); out({ result: "ok", events: r.recon.matched.length, ms: Date.now() - t, rssMb: rss() }); } catch (e) { out({ result: /üst sınır/.test(e.message) ? "refused by a limit" : "failed after allocating", error: e.name, message: String(e.message).slice(0, 160), rssMb: rss() }); } }
  if (a.job === "digest") { const h = crypto.createHash("sha256"); for (const decoy of [false, true]) for (const P of [0.02, 0.2, 0.5]) { const r = sample(3e6, 0.05, P, "chain", decoy, 31); h.update(JSON.stringify([r.siftedKeyBits.join(""), r.bobKeyBits.join(""), r.recon.bobBases.join(), r.siftedClass || [], r.events, r.qber])); }
    for (const src of [null, { ...SRC, pZ: 0.7 }]) { const r = new S({ msg: "Merhaba Dünya", totalKm: 40, nHops: 1, evesdrop: false, detectorCtx: { isNight: true, freeSpace: false, detectorProfile: "snspd" }, entropyBits: rb("det"), publicSeed: 9, opts: { channelMode: "event", roundPulses: src ? 2 ** 22 : 2 ** 14, maxPulses: src ? 2 ** 34 : 2 ** 26, ...(src ? { source: src } : {}), afterpulseProb: 0.02, afterpulseModel: "chain" } }).run(); h.update(JSON.stringify([r.status, r.pulses, (r.otpKeyBits || []).join(""), r.hopChecks.map((x) => [x.n, x.ell, x.qTest, x.leakEC])])); }
    out({ node: process.version, digest: h.digest("hex") }); }
  if (a.job === "soak") { const heap = []; for (let i = 0; i < a.reps; i++) { sample(4e6, 0.05, 0.3, "chain", i % 2 === 0, 1000 + i); if (i % 25 === 24) { global.gc(); heap.push(process.memoryUsage().heapUsed / 2 ** 20); } } out({ heapMb: heap, rssMb: rss() }); }
}
if (process.argv[2] === "--job") return;

const nodes = (process.argv.find((a) => a.startsWith("--nodes=")) || "--nodes=").slice(8).split(",").filter(Boolean);
const job = (a, o = {}) => new Promise((ok) => { const p = spawn(o.node || process.execPath, [...(o.flags || []), __filename, "--job", JSON.stringify(a)], { stdio: ["ignore", "pipe", "pipe"] }); let b = "", e = ""; p.stdout.on("data", (d) => (b += d)); p.stderr.on("data", (d) => (e += d)); const T = setTimeout(() => p.kill("SIGKILL"), o.timeout || 90000); p.on("exit", (code, sig) => { clearTimeout(T); let r = null; try { r = JSON.parse(b.slice(b.indexOf("{"))); } catch (_) { /* çöktü */ } ok(r || { result: /heap out of memory|Allocation failed/i.test(e) ? "crash: out of memory" : `crash: ${sig || code}`, stderr: e.slice(-200) }); }); });
async function limited(list, w) { const out = new Array(list.length); let i = 0; await Promise.all(Array.from({ length: w }, async () => { while (i < list.length) { const k = i++; out[k] = await job(...list[k]); } })); return out; }

(async () => {
  const t0 = Date.now(), med = (x) => [...x].sort((a, b) => a - b)[x.length >> 1];
  // maliyet: ~10^6 olay; zamanlama birbirini bozmasın diye SIRAYLA, 3 tekrar
  const cost = []; for (const decoy of [false, true]) for (const [model, P] of [[null, 0], ["mean", 0.05], ["chain", 0.05], ["chain", 0.25], ["chain", 0.5]]) { const eta = 0.05, r = []; for (let i = 0; i < 3; i++) r.push(await job({ job: "cost", n: decoy ? 8e7 : 2.2e7, eta, P, model, decoy })); cost.push({ path: decoy ? "decoy" : "single-photon", model: model || "off", P, events: r[0].events, usPerEvent: med(r.map((x) => x.cpuMs)) * 1000 / r[0].events, bytesPerEvent: (med(r.map((x) => x.rssMb)) - med(r.map((x) => x.baseMb))) * 2 ** 20 / r[0].events, rssMb: med(r.map((x) => x.rssMb)) }); }
  const bound = []; for (const decoy of [false, true]) for (const eta of [0.05, 1]) bound.push({ path: decoy ? "decoy" : "single-photon", eta, P: 0.5, n: 20000, seeds: 100, ...(await job({ job: "bound", n: 20000, eta, P: 0.5, decoy, seeds: 100 })) });
  // taşma: tıklama sayısı büyürken temiz ret mi, çökme mi (yığın 2 GB)
  const bigL = []; for (const decoy of [false, true]) for (const model of [null, "chain"]) for (const n of [1e8, 1e9, 1e10, 1e12]) bigL.push([{ job: "big", n, eta: 0.05, P: model ? 0.25 : 0, model, decoy }, { flags: ["--max-old-space-size=2048"], timeout: 60000 }]);
  const big = (await limited(bigL, 3)).map((r, i) => ({ path: bigL[i][0].decoy ? "decoy" : "single-photon", model: bigL[i][0].model || "off", nPulses: bigL[i][0].n, ...r }));
  const dig = await limited([...Array.from({ length: 5 }, () => [{ job: "digest" }]), ...nodes.map((node) => [{ job: "digest" }, { node }])], 3), soak = await job({ job: "soak", reps: 200 }, { flags: ["--expose-gc"] });
  const checks = [
    { name: "S1 Toplam olay sayısı darbe sayısını hiç aşmıyor; sayaçlar olay listesiyle aynı (P = 0,5, doygun kanal dahil)", ok: bound.every((b) => b.over === 0 && b.worst <= 1), detail: bound.map((b) => `${b.path} η ${b.eta}: en çok ${(100 * b.worst).toFixed(1)} %`).join("; ") },
    { name: "S2 Aynı tohum 5 ayrı süreçte aynı SHA-256", ok: new Set(dig.slice(0, 5).map((d) => d.digest)).size === 1 && !!dig[0].digest, detail: dig[0].digest },
    { name: "S3 Aynı SHA-256 öteki Node sürümlerinde", ok: nodes.length > 0 && dig.every((d) => d.digest === dig[0].digest), detail: dig.slice(5).map((d) => `${d.node || d.result}: ${d.digest === dig[0].digest ? "aynı" : "FARKLI"}`).join(", ") || "sınanmadı (--nodes verilmedi)" },
    { name: "S4 200 örneklemede kalıcı yığın büyümesi yok (< 2 MB)", ok: soak.heapMb && soak.heapMb[soak.heapMb.length - 1] - soak.heapMb[0] < 2, detail: soak.heapMb ? `${soak.heapMb.map((x) => x.toFixed(1)).join(" → ")} MB` : JSON.stringify(soak) },
    { name: "S5 Belleğe sığmayacak istek baştan, bir sınırla reddediliyor (çökme ya da bellek tükendikten sonra hata yok)", ok: big.every((b) => /^(ok|refused by a limit)$/.test(b.result)), detail: big.map((b) => `${b.path}/${b.model} ${b.nPulses.toExponential(0)}: ${b.result}`).join("; ") },
  ];
  const passed = checks.filter((c) => c.ok).length;
  fs.writeFileSync(path.join(BB, "reports", "bench_afterpulse_stability.json"), JSON.stringify({ generatedAt: new Date().toISOString(), coreSha256: sha(fs.readFileSync(path.join(BB, "photonnet_core.js"))), cpu: os.cpus()[0].model, seconds: (Date.now() - t0) / 1000, checks, passed, total: checks.length, cost, bound, big, digest: dig, soak }, null, 1));
  for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`); for (const c of cost) console.log(c.path, c.model, c.P, c.events, c.usPerEvent.toFixed(2) + " µs/olay", c.bytesPerEvent.toFixed(0) + " B/olay", c.rssMb.toFixed(0) + " MB"); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(0);
})();
