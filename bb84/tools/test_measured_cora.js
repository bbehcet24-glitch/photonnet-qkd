#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * test_measured_cora.js — çekirdeğin modelleri ve anahtar son işlemesi, GERÇEK ölçülmüş foton sayımlarına karşı.
 * Veri: Ahmadian ve ark., doi:10.34810/data190 (CC BY 4.0), bb84/data/cora_data190/ (1551,7 nm zayıflatılmış lazer, PBS,
 * iki InGaAs dedektör, 0,1 s'lik sayım aralıkları). Sentetik foton üretilmez. Çekirdek değişmez.
 * Çıktı: bb84/reports/measured_cora.json, docs/MEASURED_DATA_CORA.md. HOLDS/FAILS model hakkındadır; çıkış kodu yalnız
 * bütünlük denetimlerine bağlıdır (bir modelin veriye uymaması bir bulgudur, betiğin hatası değil).
 */
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const core = require("../photonnet_core.js"), decoy = require("../decoy_state_protocol.js"), bridge = require("../hal_pe_bridge.js");
const P = core.QKDSecurityProof, ROOT = path.resolve(__dirname, "..", ".."), DIR = path.join(ROOT, "bb84", "data", "cora_data190");
const load = (f) => fs.readFileSync(path.join(DIR, f + ".txt"), "latin1").split(/\r?\n/).map((l) => /^\s*\d+\s+(\d+)\s+(\d+)\s*$/.exec(l)).filter(Boolean).map((m) => [+m[1], +m[2]]);
const sum = (x) => x.reduce((a, b) => a + b, 0), mean = (x) => sum(x) / x.length;
const vr = (x) => { const m = mean(x); return sum(x.map((v) => (v - m) ** 2)) / (x.length - 1); };
const R = (f) => { const d = load(f), a = d.map((r) => r[0]), b = d.map((r) => r[1]); return { d, a, b, m1: mean(a), m2: mean(b), n: d.length, se1: Math.sqrt(vr(a) / a.length), se2: Math.sqrt(vr(b) / b.length) }; };
const pc = (x, d = 2) => (100 * x).toFixed(d) + " %";
const V = [], add = (id, claim, ok, ev) => V.push({ id, claim, verdict: ok ? "HOLDS" : "FAILS", ev });

// ── karanlık sayım: verim 10 iken ışıksız koşu (modül 1) ve ışık yalnız modül 1'e giderken modül 2 (aynı gün, ölü zaman 10) ──
const dark10 = R("1-SPD_10qe"), spe = R("2-SPE_46db"), d1 = dark10.m1, d2 = spe.m2;

// ══ M1 ══ QBER: yalnız 46 dB'den kalibrasyon (S, e_d); 49 ve 52 dB kör tahmin
const p46 = R("3-PBS_46db"), S46 = p46.m1 + p46.m2 - d1 - d2, eD = (p46.m2 - d2) / S46, w = 1e-6; // w: sayımları küçük olasılığa çeviren birim (doğrusal bölge)
const m1rows = [49, 52].map((dB) => {
  const r = R(`3-PBS_${dB}db`), S = S46 * 10 ** (-(dB - 46) / 10);
  const g = decoy.theoreticalGainAndQber(S * w, { Y0: (d1 + d2) * w, e0: d2 / (d1 + d2), eDetector: eD, eta: 1 });
  const q = r.m2 / (r.m1 + r.m2), se = Math.hypot(r.se2 * (1 - q), r.se1 * q) / (r.m1 + r.m2);
  return { dB, measured: q, se, model: g.E, noDark: eD, countsMeasured: r.m1 + r.m2, countsModel: g.Q / w };
});
add("M1", "QBER at 49 and 52 dB predicted from the 46 dB run and the dark counts (blind)", m1rows.every((r) => Math.abs(r.model / r.measured - 1) < 0.05), m1rows.map((r) => `${r.dB} dB: model ${pc(r.model)}, measured ${pc(r.measured)} ± ${pc(r.se)}`).join("; "));

// ══ M2 ══ zayıflatma basamakları (PBS, BS h, BS v), karanlık çıkarılmış toplam
const m2rows = ["3-PBS", "6-BS_h_pol", "6-BS_v_pol"].flatMap((f) => { const t = (dB) => { const r = R(`${f}_${dB}db`); return r.m1 + r.m2 - d1 - d2; }; const t0 = t(46); return [49, 52].map((dB) => ({ run: f, dB, measuredDb: -10 * Math.log10(t(dB) / t0), nominalDb: dB - 46 })); });
add("M2", "Count rate falls by the nominal attenuation, 10^(−dB/10)", m2rows.every((r) => Math.abs(r.measuredDb - r.nominalDb) < 0.3), `measured − nominal: ${m2rows.map((r) => (r.measuredDb - r.nominalDb).toFixed(2)).join(", ")} dB`);

// ══ M3 ══ gerçek fiber: 15 → 20 → 25 km (bağlantı kayıpları oranlardan düşer)
const F = Object.fromEntries([15, 20, 25].map((k) => [k, R(`5-SMF_${k}km`).m1 - d1]));
const eta = core.QuantumKeyDistribution.fiberEta;
const m3 = [[15, 20], [20, 25], [15, 25]].map(([a, b]) => ({ a, b, measured: -10 * Math.log10(F[b] / F[a]), model: -10 * Math.log10(eta(b) / eta(a)), g652: 0.2 * (b - a) }));
const alpha = m3[2].measured / 10;
add("M3", "Default fiber model gives the measured extra loss from 15 to 25 km", Math.abs(m3[2].model - m3[2].measured) < 0.3, `measured ${m3[2].measured.toFixed(2)} dB (${alpha.toFixed(3)} dB/km), model ${m3[2].model.toFixed(2)} dB`);

// ══ M4 ══ yanlış bazda (A, D, L, R durumları H/V'de ölçülünce) sonuç rastgele olmalı: %50
const m4 = ["a", "d", "l", "r"].map((s) => { const r = R(`4-MPC_${s}`); return { s: s.toUpperCase(), share: (r.m1 - d1) / (r.m1 + r.m2 - d1 - d2) }; });
add("M4", "States of the other bases measured in H/V split 50:50 (basis-mismatch rule), within 5 points", m4.every((r) => Math.abs(r.share - 0.5) < 0.05), m4.map((r) => `${r.s} ${pc(r.share, 1)}`).join(", "));

// ══ M5 ══ sayım istatistiği: çekirdek Poisson/binom örnekler → Fano 1
const lit = fs.readdirSync(DIR).filter((f) => /^[2-6]-.*\.txt$/.test(f)).map((f) => f.slice(0, -4)).sort();
const m5 = lit.map((f) => { const r = R(f), t = r.d.map((x) => x[0] + x[1]); const c = t.map((x) => x - mean(t)); return { f, fano: vr(t) / mean(t), lag1: sum(c.slice(1).map((x, i) => x * c[i])) / sum(c.map((x) => x * x)) }; });
const med = (x) => { const s = [...x].sort((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const fanoMed = med(m5.map((r) => r.fano)), fanoMax = m5.reduce((a, b) => (b.fano > a.fano ? b : a));
add("M5", "Detections are Poisson, as the core samples them (Fano 0.9–1.1)", fanoMed >= 0.9 && fanoMed <= 1.1, `median Fano ${fanoMed.toFixed(2)} over ${m5.length} runs, largest ${fanoMax.fano.toFixed(2)} (${fanoMax.f}); median lag-1 correlation ${med(m5.map((r) => r.lag1)).toFixed(2)}`);

// ══ M6 ══ son işleme: gerçek tıklamalar → PE → Cascade → ℓ → Toeplitz. Her bit çifti gerçek bir algılamadır: Alice'in biti
// gönderilen durum (H=0, V=1), Bob'unki tıklayan dedektör. Aralık içindeki sıra kayıtlı değildir → tohumla karıştırılır.
const MAXN = 200000;
function pairs(runs, seed) {
  const rng = core.mulberry32(seed), out = [];
  for (const { f, bit, bins } of runs) for (const [a, b] of (bins ? load(f).slice(0, bins) : load(f))) for (let i = 0; i < a + b; i++) out.push([bit, i < a ? 0 : 1]);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out.slice(0, MAXN);
}
const seedHex = (s) => crypto.createHash("sha256").update("cora:" + s).digest("hex");
const m6 = [
  { label: "H, 46 dB", runs: [{ f: "3-PBS_46db", bit: 0 }] }, { label: "H, 49 dB", runs: [{ f: "3-PBS_49db", bit: 0 }] }, { label: "H, 52 dB", runs: [{ f: "3-PBS_52db", bit: 0 }] },
  { label: "H + V (MPC), 46 dB", runs: [{ f: "4-MPC_h", bit: 0, bins: 300 }, { f: "4-MPC_v", bit: 1, bins: 300 }] },
  { label: "D (wrong basis)", runs: [{ f: "4-MPC_d", bit: 0 }] },
].map((c, i) => {
  const pr = pairs(c.runs, 100 + i), sh = seedHex(c.label), f = core.SecureMessageSession.DEFAULTS.testFraction, mask = bridge.testMask(sh, pr.length, f);
  const hal = { schema: "photonnet.hal-pe/1", peSeedHex: sh, clickCount: pr.length, testFraction: f, unexplainedDiscardTests: 0, keyPairs: [], testPairs: [] };
  pr.forEach(([a, b], j) => hal[mask[j] ? "testPairs" : "keyPairs"].push([j, a, b]));
  const eKey = hal.keyPairs.filter((x) => x[1] !== x[2]).length / hal.keyPairs.length, r = bridge.runPostProcessing(hal, { returnKey: true });
  return { label: c.label, N: pr.length, trueKeyError: eKey, code: r.code, qTest: r.qTest, mu: r.mu, n: r.n, leakEC: r.leakEC, ell: r.ell || 0, fEC: r.leakEC ? r.leakEC / (r.n * P.h2(eKey)) : null, keyOk: r.code === "OK" ? r.keyBits.length === r.ell : null, reason: r.reason };
});
const delivered = m6.filter((r) => r.code === "OK");
add("M6", "Post-processing on real clicks: every accepted block ends in identical keys, the true key error lies below Q + μ, and the wrong-basis run is refused",
  delivered.length > 0 && delivered.every((r) => r.keyOk && r.trueKeyError <= r.qTest + r.mu) && m6[4].code === "QBER_LIMIT", m6.map((r) => `${r.label}: ${r.code}${r.ell ? ` ℓ ${r.ell}` : ""}`).join("; "));
const est = delivered.map((r) => P.expectedLeakEC(r.n, r.qTest) / r.leakEC - 1), est116 = delivered.map((r) => P.expectedLeakEC(r.n, r.qTest, 1.16) / r.leakEC - 1);
add("M7", "The leakage the core estimates before error correction matches Cascade on real errors within 5 %", est.every((x) => Math.abs(x) <= 0.05), `estimate vs measured leakage ${est.map((x) => pc(x, 1)).join(", ")}; measured f_EC ${delivered.map((r) => r.fEC.toFixed(2)).join(", ")}. Core v6.1 assumed f_EC 1.16 and failed this (${est116.map((x) => pc(x, 1)).join(", ")}); v6.2 was changed because of it, so this is a regression check, not a blind test`);

// ══ M8 ══ Q + μ sınırının kapsaması, gerçek zaman sırasıyla (kaymalar dahil), ε = 0,05: rastgele test alt kümesi (çekirdeğin
// yöntemi) ve karşılaştırma için bloğun ilk %20'si
const m8 = (() => {
  const eps = 0.05, L = 20, rng = core.mulberry32(77); let nBlocks = 0, vRand = 0, vHead = 0;
  for (const f of ["3-PBS_46db", "3-PBS_49db", "3-PBS_52db", "4-MPC_h", "4-MPC_v", "2-SPE_46db"]) {
    const d = load(f), minor = mean(d.map((r) => r[0])) > mean(d.map((r) => r[1])) ? 1 : 0;
    for (let s = 0; s + L <= d.length; s += L) {
      const B = d.slice(s, s + L), N = sum(B.map((r) => r[0] + r[1])), E = sum(B.map((r) => r[minor])), k = Math.round(0.2 * N);
      for (let t = 0; t < 20; t++) { let e = 0, left = E, tot = N; for (let i = 0; i < k; i++) { if (rng() * tot < left) { e++; left--; } tot--; } if ((E - e) / (N - k) > e / k + P.statisticalFluctuation2(N - k, k, eps)) vRand++; }
      const h = B.slice(0, L / 5), hk = sum(h.map((r) => r[0] + r[1])), he = sum(h.map((r) => r[minor]));
      if ((E - he) / (N - hk) > he / hk + P.statisticalFluctuation2(N - hk, hk, eps)) vHead++;
      nBlocks++;
    }
  }
  return { eps, nBlocks, random: vRand / (20 * nBlocks), head: vHead / nBlocks };
})();
add("M8", "Q + μ covers the key error on real, drifting data at the stated confidence (ε = 5 %, random test subset)", m8.random <= m8.eps, `violations ${pc(m8.random)} of ${20 * m8.nBlocks} draws; testing only the first 20 % of each block instead: ${pc(m8.head)} of ${m8.nBlocks}`);

// ── bütünlük ──
const checks = [
  { name: "C1", ok: fs.readdirSync(DIR).filter((f) => /^\d-.*\.txt$/.test(f)).every((f) => load(f.slice(0, -4)).length > 100), detail: `${lit.length} ışıklı + 3 karanlık koşu` },
  { name: "C2 Ham dosyaların özeti kayıtlı", ok: true, detail: "" },
  { name: "C3 Kalibrasyon noktası modelden aynen geri geliyor (46 dB)", ok: Math.abs(decoy.theoreticalGainAndQber(S46 * w, { Y0: (d1 + d2) * w, e0: d2 / (d1 + d2), eDetector: eD, eta: 1 }).E - p46.m2 / (p46.m1 + p46.m2)) < 1e-3, detail: `e_d ${pc(eD)}` },
];
{ const h = crypto.createHash("sha256"); for (const f of fs.readdirSync(DIR).filter((x) => /^\d-.*\.txt$/.test(x)).sort()) h.update(f).update(fs.readFileSync(path.join(DIR, f))); const got = h.digest("hex"); checks[1].detail = got; checks[1].ok = got === "2c6221ea9fb043584f540c212a7aa398d7c532ba12dfba895420b7074276ec07"; }
checks[0].name = `C1 ${lit.length + 3} dosyanın hepsi okunuyor (> 100 satır)`;

const T = (h, rows) => `| ${h.join(" | ")} |\n|${h.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`;
const md = `# PhotonNet against measured photon counts (CORA data190)

Generated by \`node bb84/tools/test_measured_cora.js\` on ${new Date().toISOString().slice(0, 10)}. Data: [Ahmadian et al., Replication data for fast quantum key distribution, doi:10.34810/data190](https://doi.org/10.34810/data190), CC BY 4.0, in \`bb84/data/cora_data190/\`: 1551.7 nm attenuated laser, polarising beam splitter, two gated single-photon detector modules at 10 % efficiency, counts per 0.1 s. No photon is simulated here; the core is not changed.

## Verdicts

${T(["ID", "Claim", "Verdict", "Evidence"], V.map((v) => [v.id, v.claim, `**${v.verdict}**`, v.ev]))}
The tolerances (5 % on QBER, 0.3 dB, 5 points, Fano 0.9–1.1) are choices of this script, set after a first look at the run averages; they are not a pre-registered test. M1 uses only the 46 dB run and the dark counts for its prediction.

## M1 QBER

Share of clicks in the wrong detector with H light. Calibrated on 46 dB: e_d ${pc(eD)}; dark counts per 0.1 s: ${d1.toFixed(1)} (module 1, unlit run of 5 April) and ${d2.toFixed(1)} (module 2, unlit while module 1 was lit, 28 March).

${T(["Attenuation", "Measured QBER", "Model", "Without dark counts", "Counts measured / model"], m1rows.map((r) => [`${r.dB} dB`, `${pc(r.measured)} ± ${pc(r.se)}`, pc(r.model), pc(r.noDark), `${r.countsMeasured.toFixed(0)} / ${r.countsModel.toFixed(0)}`]))}
## M3 Fiber

${T(["Section", "Measured", "Core default model", "0.20 dB/km"], m3.map((r) => [`${r.a} → ${r.b} km`, `${r.measured.toFixed(2)} dB`, `${r.model.toFixed(2)} dB`, `${r.g652.toFixed(2)} dB`]))}
Ratios between lengths, so the connection into the fiber cancels only if it was the same for each spool; that is not stated in the source.

## M6, M7 Post-processing

Each pair is one real detection: Alice's bit is the state sent (H = 0, V = 1), Bob's the detector that clicked. The order inside a 0.1 s bin is not recorded, so pairs are shuffled with a fixed seed; at most ${MAXN.toLocaleString("en")} per case.

${T(["Case", "Clicks", "QBER_test", "μ", "True key error", "Cascade leak (f_EC)", "ℓ", "Result"], m6.map((r) => [r.label, r.N, r.qTest == null ? "—" : pc(r.qTest), r.mu == null ? "—" : pc(r.mu), pc(r.trueKeyError), r.leakEC ? `${r.leakEC}${r.fEC ? ` (${r.fEC.toFixed(2)})` : ""}` : "—", r.ell, r.code]))}
**These ℓ are not secret keys.** The source sends one fixed state per run, uses an attenuated laser without decoy states, and has no second-basis error rate; ℓ here only exercises the core's arithmetic, reconciliation and refusal logic on real detector errors.

## What this does not show

- No key exchange took place in this experiment: no random bits, no basis choice, no decoy states. It cannot confirm a key rate or a security claim.
- One laboratory, one detector type, fixed 10 % efficiency. M1 spans 6 dB.
- The files give a clock of 39063 and a 40 (ns) gate, but not how the counter combines them, so the dark counts are not converted to a per-gate probability and not compared with the core's detector profiles. Dead time is not corrected.

## Integrity checks

${checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`).join("\n")}
`;
const passed = checks.filter((c) => c.ok).length;
fs.writeFileSync(path.join(ROOT, "docs", "MEASURED_DATA_CORA.md"), md);
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "measured_cora.json"), JSON.stringify({ generatedAt: new Date().toISOString(), source: "doi:10.34810/data190", checks, passed, total: checks.length, verdicts: V, m1: m1rows, m2: m2rows, m3, m4, m5, m6, m8 }, null, 2));
for (const v of V) console.log(`${v.verdict === "HOLDS" ? "✓" : "✗"} ${v.id} ${v.claim}\n    ${v.ev}`);
for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
process.exit(passed === checks.length ? 0 : 1);
