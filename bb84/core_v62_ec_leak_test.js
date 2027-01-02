#!/usr/bin/env node
"use strict";
/**
 * core_v62_ec_leak_test.js — çekirdek v6.2 kabul testi: hata düzeltme öncesi sızıntı tahmini ölçülmüş Cascade eğrisinden
 * ═══════════════════════════════════════════════════════════════════
 * v6.1'e kadar tahmin sabit f_EC = 1,16 idi; çekirdeğin Cascade'i 1,2–1,4 açıklıyor (docs/MEASURED_DATA_CORA.md).
 *
 *   L1 Eğri düğümleri ARASINDAKİ QBER'lerde tahmin, koşulan Cascade'in sızıntısına ±%4 içinde (eğri yeniden kullanılmış veri değil).
 *   L2 Gerçek dedektör sayımları (CORA data190, 46 ve 49 dB): tahmin ölçülen sızıntıya ±%5 içinde; f_EC = 1,16 değil.
 *   L3 Biçim: QBER → 0'da sızıntı sıfır değil, eğri artan ve sürekli; sayı verilirse eski n · f_EC · h₂(Q).
 *   L4 Bağımsız denetim aracı (production_security_audit.js) aynı tahmini ve ℓ'yi veriyor.
 *   L5 Oturum: teslim edilen ℓ hâlâ ÖLÇÜLEN sızıntıyla hesaplanıyor; 20 gürültülü oturumda (e_d %4) boşa giden Cascade
 *      f_EC = 1,16 ayarındakinden fazla değil, teslim sayısı az değil.
 */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const DP = require("./detector_profile.js");
DP.pinDetectorProfile("snspd", "L5 SNSPD ile");
const core = require("./photonnet_core.js"), audit = require("./production_security_audit.js"), bridge = require("./hal_pe_bridge.js");
const { QKDSecurityProof: P, CascadeReconciliation: C, SecureMessageSession: S, mulberry32 } = core;

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => out.checks.push({ name, ok: !!ok, detail });
const pct = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(100 * x).toFixed(1)} %`;

// ══ L1 ══
{
  const n = 1e5, rows = [0.007, 0.0125, 0.025, 0.045, 0.057, 0.072, 0.1].map((q, i) => {
    let leak = 0, errs = 0; const R = 3;
    for (let s = 0; s < R; s++) {
      const r = mulberry32(62000 + 10 * i + s), A = Array.from({ length: n }, () => (r() < 0.5 ? 1 : 0)), B = A.map((b) => { if (r() < q) { errs++; return b ^ 1; } return b; });
      leak += C.reconcile(A, B, q, mulberry32(620 + s)).leakedBits / R;
    }
    return { q, d: P.expectedLeakEC(n, errs / (R * n)) / leak - 1 };
  });
  chk("L1 Tahmin, koşulan Cascade'in sızıntısına ±%4 içinde (düğümler arası QBER'ler)", rows.every((r) => Math.abs(r.d) <= 0.04), rows.map((r) => `%${+(100 * r.q).toFixed(2)}: ${pct(r.d)}`).join(", "));
}

// ══ L2 ══
{
  const f = S.DEFAULTS.testFraction, rows = ["3-PBS_46db", "3-PBS_49db"].map((name, i) => {
    const pr = [], rng = mulberry32(100 + i), sh = crypto.createHash("sha256").update("v62:" + name).digest("hex");
    for (const l of fs.readFileSync(path.join(__dirname, "data", "cora_data190", name + ".txt"), "latin1").split(/\r?\n/)) {
      const m = /^\s*\d+\s+(\d+)\s+(\d+)\s*$/.exec(l); if (!m) continue;
      for (let j = 0; j < +m[1] + +m[2]; j++) pr.push(j < +m[1] ? 0 : 1);
    }
    for (let a = pr.length - 1; a > 0; a--) { const b = Math.floor(rng() * (a + 1)); [pr[a], pr[b]] = [pr[b], pr[a]]; } // aralık içi sıra kayıtlı değil
    pr.length = Math.min(pr.length, 150000);
    const mask = bridge.testMask(sh, pr.length, f), hal = { schema: "photonnet.hal-pe/1", peSeedHex: sh, clickCount: pr.length, testFraction: f, unexplainedDiscardTests: 0, keyPairs: [], testPairs: [] };
    pr.forEach((b, j) => hal[mask[j] ? "testPairs" : "keyPairs"].push([j, 0, b]));
    const r = bridge.runPostProcessing(hal);
    return { name, code: r.code, d: P.expectedLeakEC(r.n, r.qTest) / r.leakEC - 1, old: P.expectedLeakEC(r.n, r.qTest, 1.16) / r.leakEC - 1 };
  });
  chk("L2 Gerçek dedektör sayımlarında tahmin ölçülen sızıntıya ±%5 içinde, eski sabit 1,16 değil", rows.every((r) => r.code === "OK" && Math.abs(r.d) <= 0.05 && Math.abs(r.old) > 0.05),
    rows.map((r) => `${r.name}: ${pct(r.d)} (1,16 ile ${pct(r.old)})`).join("; "));
}

// ══ L3 ══
{
  const qs = Array.from({ length: 501 }, (_, i) => i / 1000), y = qs.map((q) => P.expectedLeakEC(1, q));
  const mono = y.every((v, i) => i === 0 || v > y[i - 1] || qs[i] > 0.49), jump = Math.max(...y.slice(1).map((v, i) => v - y[i]));
  chk("L3 QBER 0'da sızıntı > 0, eğri artan ve sürekli; sayısal fEC eski formülü veriyor", y[0] > 0 && mono && jump < 0.015 && Math.abs(P.expectedLeakEC(1000, 0.03, 1.16) - 1160 * P.h2(0.03)) < 1e-9 && S.DEFAULTS.fEC === null,
    `L(0) = ${y[0]}, en büyük adım ${jump.toFixed(4)}`);
}

// ══ L4 ══
{
  let worst = 0;
  for (const n of [500, 1e4, 1e6]) for (const q of [0, 0.0004, 0.004, 0.012, 0.03, 0.05, 0.09, 0.11, 0.2]) for (const fEC of [undefined, 1.1]) {
    const a = P.secureKeyLengthWithMu(n, q, 0.01, { fEC }), b = audit.finiteKeyBound(n, q, 0.01, { fEC });
    worst = Math.max(worst, Math.abs(a.leakEC - b.leakEC), Math.abs(a.ell - b.ell));
  }
  chk("L4 Bağımsız denetim aracı aynı sızıntı tahminini ve ℓ'yi veriyor", worst === 0, `54 nokta, en büyük fark ${worst}`);
}

// ══ L5 ══
{
  const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
  const T = 20, go = (fEC) => {
    let calls = 0, delivered = 0, bad = 0; const orig = C.reconcile;
    C.reconcile = function (...a) { calls++; return orig.apply(C, a); };
    try {
      for (let i = 0; i < T; i++) {
        const s = new S({ msg: "Merhaba Dünya", totalKm: 60, nHops: 1, evesdrop: false, detectorCtx: { isNight: true, freeSpace: false, detectorProfile: "snspd" }, entropyBits: rb("L5:" + i), publicSeed: i, opts: { misalignmentED: 0.04, fEC } }), r = s.run();
        if (r.status !== "DELIVERED") continue;
        delivered++;
        const h = r.hopChecks[0], he = s.hopEps;
        if (r.proof.ell !== P.secureKeyLengthWithMu(h.n, h.qTest, h.mu, { epsCor: he.epsCor, epsPA: he.epsPA, realLeakEC: r.leakEC }).ell || r.leakEC === P.expectedLeakEC(h.n, h.qTest)) bad++;
      }
    } finally { C.reconcile = orig; }
    return { calls, delivered, bad };
  };
  const a = go(null), b = go(1.16);
  chk("L5 ℓ ölçülen sızıntıyla; Cascade çağrısı f_EC 1,16'dakinden fazla değil, teslim az değil", a.bad === 0 && a.calls <= b.calls && a.delivered >= b.delivered,
    `eğri: ${a.delivered}/${T} teslim, ${a.calls} Cascade; 1,16: ${b.delivered}/${T}, ${b.calls} Cascade`);
}

const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
chk("Çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı", fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8").includes(coreSha), coreSha.slice(0, 16) + "…");
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v62_ec_leak.json"), JSON.stringify(out, null, 2));
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
