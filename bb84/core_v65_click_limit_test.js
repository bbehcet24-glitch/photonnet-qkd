#!/usr/bin/env node
"use strict";
/**
 * core_v65_click_limit_test.js — çekirdek v6.5 kabul testi: olay kipinde tıklama üst sınırı
 * ═══════════════════════════════════════════════════════════════════
 *   C1 Sınırın altındaki her örnekleme v6.4 ile bit bit aynı (özetler v6.4 çekirdeğinde, 84c4c04; ölü zaman ve ard-darbeli yollar dahil).
 *   C2 Sınırı aşan istek iki yolda da diziler kurulmadan reddediliyor: RangeError, < 100 ms, bellek artışı < 20 MB (ayrı süreç, 256 MB yığın).
 *   C3 Sınır MAX_RECONCILE_BITS; zincirleme ard-darbede beklenen büyüme 1/(1 − P) hesaba katılıyor.
 *   C4 Çok büyük roundPulses'lı oturum süreci çökertmeden RangeError veriyor.
 */
const fs = require("fs"), path = require("path"), crypto = require("crypto"), { spawnSync } = require("child_process");
if (!process.env.CORE_UNDER_TEST) require("./detector_profile.js").pinDetectorProfile("snspd", "C1–C4 SNSPD ile");
const core = require(process.env.CORE_UNDER_TEST || "./photonnet_core.js"), { QuantumKeyDistribution: Q, SecureMessageSession: S, mulberry32 } = core;
const SRC = { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.8 }, sha = (x) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
const bits = (seed) => { const r = mulberry32(seed); return (n) => Array.from({ length: n }, () => (r() < 0.5 ? 1 : 0)); };
const sample = (n, extra, src, seed = 65) => new Q(seed).deriveSiftedKeyEvents(n, 0, false, mulberry32(seed + 1), { isNight: true, freeSpace: false, detectorProfile: "snspd", channelEta: 0.05, ...extra }, bits(seed + 2), src);
if (process.argv[2] === "--big") {
  const [n, decoy, P] = JSON.parse(process.argv[3]), r0 = process.memoryUsage().rss, t = process.hrtime.bigint(); let e = null;
  try { sample(n, P ? { afterpulseProb: P, afterpulseModel: "chain" } : {}, decoy ? SRC : undefined); } catch (x) { e = x; }
  console.log(JSON.stringify({ name: e && e.name, msg: e && e.message, ms: Number(process.hrtime.bigint() - t) / 1e6, mb: (process.memoryUsage().rss - r0) / 2 ** 20 })); process.exit(0);
}
const out = { generatedAt: new Date().toISOString(), checks: [] }, chk = (name, ok, detail) => out.checks.push({ name, ok: !!ok, detail });
{ // C1
  const V = [{}, { afterpulseProb: 0.05 }, { afterpulseProb: 0.2, afterpulseModel: "chain" }, { deadTimeGates: 200, afterpulseProb: 0.1, afterpulseModel: "chain" }];
  const got = [undefined, SRC].flatMap((s) => V.map((v) => { const r = sample(4e5, v, s); return sha([r.siftedKeyBits, r.bobKeyBits, r.recon.bobBases, r.siftedClass || 0, r.events]).slice(0, 24); }));
  if (process.env.CORE_UNDER_TEST) { console.log(JSON.stringify(got)); process.exit(0); } // referans: CORE_UNDER_TEST=<v6.4 çekirdeği>
  const REF = ["8d8e29a5ce066ef3bc941e9c","f823953373ba2ad4e3b10f3c","e51ea123ece0bd4c45c598a5","83181b5c76219a817e3b69ca","c546a2aa4a8e85a91a332fd8","204cb3435e6bdadbd2191ecf","7cd1964f70864448ad2f88c5","4097a972de6efb021a7ba67f"];
  chk("C1 Sınırın altında v6.4 ile bit bit aynı (tek-foton ve decoy; ard-darbe, ölü zaman)", got.every((g, i) => g === REF[i]), `${got.filter((g, i) => g === REF[i]).length}/${REF.length} eşleşti`);
}
{ // C2
  const rows = [[1e9, false, 0], [1e10, false, 0.25], [1e12, false, 0], [1e10, true, 0], [1e10, true, 0.25], [1e12, true, 0]].map((a) => { const r = spawnSync(process.execPath, ["--max-old-space-size=256", __filename, "--big", JSON.stringify(a)], { encoding: "utf8" }); let j = null; try { j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{"name"'))); } catch (_) { /* çöktü */ } return { a, code: r.status, ...(j || {}) }; });
  chk("C2 Sınırı aşan istek diziler kurulmadan reddediliyor (RangeError, < 100 ms, < 20 MB)", rows.every((r) => r.code === 0 && r.name === "RangeError" && /üst sınır/.test(r.msg) && r.ms < 100 && r.mb < 20), rows.map((r) => `${r.a[1] ? "decoy" : "tek-foton"} ${r.a[0].toExponential(0)}${r.a[2] ? " zincir" : ""}: ${r.name || "ÇÖKTÜ"} ${r.ms != null ? r.ms.toFixed(1) + " ms, " + r.mb.toFixed(1) + " MB" : ""}`).join("; "));
}
{ // C3
  const M = core.MAX_RECONCILE_BITS, thr = (f) => { try { f(); return null; } catch (e) { return e.name; } }, edge = [thr(() => Q.requireClickBudget(M)), thr(() => Q.requireClickBudget(M + 1))];
  // birincil tıklama sınırın %60'ı: zincirsiz sığar, P = 0,5'te (2 kat) sığmaz
  const base = sample(1e6, {}, undefined).recon.matched.length / 1e6, n = Math.round(0.6 * M / base), chain = thr(() => sample(n, { afterpulseProb: 0.5, afterpulseModel: "chain" }, undefined));
  chk("C3 Sınır MAX_RECONCILE_BITS; zincirleme büyüme hesaba katılıyor", edge[0] === null && edge[1] === "RangeError" && chain === "RangeError", `${M}: kabul, ${M + 1}: ${edge[1]}; birincil %60, P 0,5: ${chain}`);
}
{ // C4
  const r = spawnSync(process.execPath, ["--max-old-space-size=256", "-e", `const c=require(${JSON.stringify(path.join(__dirname, "photonnet_core.js"))});try{new c.SecureMessageSession({msg:"a",totalKm:1,nHops:1,evesdrop:false,detectorCtx:{isNight:true,freeSpace:false,detectorProfile:"snspd"},publicSeed:1,entropyBits:(n)=>Array.from({length:n},()=>Math.random()<0.5?1:0),opts:{channelMode:"event",roundPulses:1e12,maxPulses:1e13,source:${JSON.stringify(SRC)}}}).run();console.log("OK")}catch(e){console.log(e.name+": "+e.message)}`], { encoding: "utf8" });
  chk("C4 Çok büyük turlu oturum süreci çökertmiyor", r.status === 0 && /RangeError: .*üst sınır/.test(r.stdout), r.stdout.trim().slice(-160) || r.stderr.slice(-160));
}
const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
chk("Çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı", fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8").includes(coreSha), coreSha.slice(0, 16) + "…");
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length; fs.writeFileSync(path.join(__dirname, "reports", "core_v65_click_limit.json"), JSON.stringify(out, null, 2));
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`); console.log(`\n${out.passed}/${out.total} geçti`); process.exit(out.passed === out.total ? 0 : 1);
