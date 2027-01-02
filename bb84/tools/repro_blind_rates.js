#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * repro_blind_rates.js — yayımlanmış iki QKD deneyinin ölçülen hızlarına karşı KALİBRASYONSUZ tahmin.
 *   LIS  Teixeira ve ark., arXiv:2611.41427, Table 1–2 — Lizbon kampüs fiberi, 15 MHz, 1550 nm, 1-decoy, 3 durum
 *   GEN  Grünenfelder ve ark., arXiv:2007.15447, Table I + metin — 5 GHz, 101 / 151,5 km, 1-decoy, 3 durum
 * Girdi yalnız makalelerin donanım değerleridir (hız, μ, olasılıklar, dedektör verimi, karanlık sayım, kanal kaybı). Hiçbir
 * sabit ölçülen hızlara uydurulmaz. Toleranslar (TOL) ilk koşudan önce sabitlendi. Çekirdek değişmez.
 * Çıktı: bb84/reports/repro_blind_rates.json, docs/REPRODUCTION_BLIND_RATES.md. Çıkış kodu yalnız bütünlük denetimlerine bağlı.
 */
"use strict";
const fs = require("fs"), path = require("path");
const core = require("../photonnet_core.js"), decoy = require("../decoy_state_protocol.js");
const P = core.QKDSecurityProof, ROOT = path.resolve(__dirname, "..", "..");
const TOL = Object.freeze({ formula: 0.05, rate: 0.25, skr: 0.5, fec: 0.05 });
const ED_CORE = core.QKD_MISALIGNMENT_E_D ?? 0.015;

// ── LIS Table 2, aynen: kayıp dB, 1e5'lik blok süresi s, Q_X, Q_Y, s_X1/n, φ_X, f_EC, SKR kbps ± ──
const LIS = [[1.33, 0.2930, 0.348, 0.507, 0.8415, 0.01, 1.1200, 269, 2], [4.76, 0.5890, 0.337, 0.35, 0.7948, 0.33, 1.1120, 117, 1], [10.21, 1.9180, 0.417, 0.465, 0.7811, 0.50, 1.1230, 29.1, 0.4],
  [16.68, 9.320, 0.510, 0.437, 0.7619, 0.70, 1.1210, 6.91, 0.07], [24.82, 41.5, 0.68, 1.3, 0.681, 3.8, 1.136, 1.09, 0.08]]
  .map(([dB, t, qx, qy, s1, phi, fec, skr, se]) => ({ dB, t, qx: qx / 100, qy: qy / 100, s1, phi: phi / 100, fec, skr: skr * 1e3, se: se * 1e3 }));
const EPS = { sec: 1e-9, cor: 1e-15 }; // iki makalede de aynı

// ══ B1 ══ çekirdeğin ℓ formülü, ölçülen ara büyüklüklerle (s_X0 tabloda yok → 0, temkinli yön)
const b1 = LIS.map((r) => { const n = 1e6, L = P.decoyKeyLength({ sZ0: 0, sZ1: r.s1 * n, phiZ: r.phi }, r.fec * n * P.h2(r.qx), EPS.sec, EPS.cor); return { dB: r.dB, ell: L.ell, skr: L.ell / (10 * r.t), meas: r.skr, se: r.se }; });

// ── kör hız zinciri ── p3: çekirdeğin sınırı üç yoğunluk ister, deneyler iki → decoy darbelerinin VAC payı vakuma ayrılır
const VAC = 0.2;
const RUNS = [
  { id: "LIS 16.68 dB", f: 15e6, mu: [0.264, 0.096], pMu: 0.28, pA: 0.49, pB: 0.5, eta: 0.9, dcr: 60, win: 6e-9, dB: 16.68, block: 1e6, leak: (n, q) => P.expectedLeakEC(n, q), meas: { sift: 1e5 / LIS[3].t, q: LIS[3].qx, phi: LIS[3].phi, skr: LIS[3].skr } },
  ...[[101.0, 20.2, 2320.2e3, 3.67, 1.93, 392.7e3], [151.5, 30.3, 330.0e3, 3.50, 1.88, 54.5e3]].map(([km, dB, sift, phi, q, skr]) => ({ id: `GEN ${km} km`, f: 5e9, mu: [0.3, 0.15], pMu: 0.6, pA: 0.9, pB: 0.5, eta: 0.8, dcr: 191, win: 200e-12, dB,
    block: 4192 * 1944, leak: (n) => n / 3, meas: { sift, q: q / 100, phi: phi / 100, skr } })),
];
function predict(r, eD) {
  const Y0 = -Math.expm1(-2 * r.dcr * r.win), eta = r.eta * 10 ** (-r.dB / 10);
  const g = (m) => decoy.theoreticalGainAndQber(m, { Y0, e0: 0.5, eDetector: eD, eta });
  const G = r.mu.map(g), p2 = [r.pMu, 1 - r.pMu];
  const Q = p2.reduce((s, p, i) => s + p * G[i].Q, 0), q = p2.reduce((s, p, i) => s + p * G[i].Q * G[i].E, 0) / Q;
  const sift = r.f * r.pA * r.pB * Q;
  // sonlu-boyut: çekirdeğin üç yoğunluklu sınırı, beklenen sayımlarla
  const mu = [...r.mu, 0], p = [r.pMu, (1 - r.pMu) * (1 - VAC), (1 - r.pMu) * VAC], G3 = mu.map(g);
  const perZ = p.reduce((s, pk, k) => s + pk * G3[k].Q, 0) * r.pA * r.pB, N = r.block / perZ, wX = (1 - r.pA) * (1 - r.pB);
  const nZ = p.map((pk, k) => N * pk * r.pA * r.pB * G3[k].Q), nX = p.map((pk, k) => N * pk * wX * G3[k].Q), mX = nX.map((n, k) => n * G3[k].E);
  const qZ = nZ.reduce((s, n, k) => s + n * G3[k].E, 0) / r.block;
  const db = P.decoyBounds({ mu, p, nZ, nX, mX, epsSec: EPS.sec }), L = P.decoyKeyLength(db, r.leak(r.block, qZ), EPS.sec, EPS.cor);
  return { eD, sift, q, s1: db.sZ1 / r.block, phi: db.phiZ, skr: L.ell / (N / r.f), darkShare: 0.5 * Y0 / Q };
}
const b2 = RUNS.map((r) => ({ id: r.id, meas: r.meas, core: predict(r, ED_CORE), edMeas: predict(r, r.meas.q) }));

// ══ B4 ══ çekirdeğin Cascade'i, deneyin QBER'i ve 1e5'lik blok boyuyla. Hata ORANI ölçülmüş, hata YERLERİ benzetim (yayımlanmadı)
const b4 = LIS.map((r, i) => { const n = 1e5, f = [];
  for (let s = 0; s < 3; s++) { const rng = core.mulberry32(9000 + 10 * i + s), A = Array.from({ length: n }, () => (rng() < 0.5 ? 1 : 0)); let e = 0; const B = A.map((b) => { if (rng() < r.qx) { e++; return b ^ 1; } return b; });
    const c = core.CascadeReconciliation.reconcile(A, B, Math.max(r.qx, 0.005), core.mulberry32(77 + s)); f.push(c.converged ? c.leakedBits / (n * P.h2(e / n)) : NaN); }
  return { dB: r.dB, q: r.qx, core: f.reduce((a, b) => a + b, 0) / 3, meas: r.fec }; });

const rel = (a, b) => a / b - 1, sg = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(100 * x).toFixed(1)} %`, pc = (x, d = 2) => (100 * x).toFixed(d) + " %", kb = (x) => (x / 1e3).toPrecision(3);
const V = []; const add = (id, claim, ok, ev) => V.push({ id, claim, verdict: ok ? "HOLDS" : "FAILS", ev });
add("B1", `Core key-length formula with the measured intermediate quantities gives the measured key rate within ${100 * TOL.formula} %`, b1.every((r) => Math.abs(rel(r.skr, r.meas)) <= TOL.formula), b1.map((r) => `${r.dB} dB ${sg(rel(r.skr, r.meas))}`).join(", "));
add("B2", `Sifted rate predicted without calibration within ${100 * TOL.rate} %`, b2.every((r) => Math.abs(rel(r.core.sift, r.meas.sift)) <= TOL.rate), b2.map((r) => `${r.id} ${sg(rel(r.core.sift, r.meas.sift))}`).join(", "));
add("B3", `Secret key rate predicted without calibration (core default e_d = ${pc(ED_CORE, 1)}) within ${100 * TOL.skr} %`, b2.every((r) => Math.abs(rel(r.core.skr, r.meas.skr)) <= TOL.skr), b2.map((r) => `${r.id} ${sg(rel(r.core.skr, r.meas.skr))}`).join(", "));
add("B4", `Core Cascade leaks no more than the experiment's Cascade + ${100 * TOL.fec} %`, b4.every((r) => r.core <= r.meas * (1 + TOL.fec)), b4.map((r) => `${r.dB} dB ${r.core.toFixed(2)} vs ${r.meas.toFixed(2)}`).join(", "));

const checks = [
  { name: "C1 LIS tablosu iç tutarlı: SKR ≤ 1e5 / blok süresi", ok: LIS.every((r) => r.skr <= 1e5 / r.t), detail: `${LIS.length} satır` },
  { name: "C2 GEN tablosu iç tutarlı: SKR < elenmiş hız, kayıp 0,2 dB/km", ok: RUNS.slice(1).every((r) => r.meas.skr < r.meas.sift) && Math.abs(20.2 / 101 - 0.2) < 1e-9 && Math.abs(30.3 / 151.5 - 0.2) < 1e-9, detail: "2 satır" },
  { name: "C3 Bütün tahminler sonlu; Cascade her koşuda yakınsadı", ok: b2.every((r) => [r.core.sift, r.core.skr, r.edMeas.skr].every(Number.isFinite)) && b4.every((r) => Number.isFinite(r.core)), detail: `${3 * LIS.length} Cascade koşusu` },
];
const T = (h, rows) => `| ${h.join(" | ")} |\n|${h.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`;
const md = `# Uncalibrated prediction of two published QKD experiments

Generated by \`node bb84/tools/repro_blind_rates.js\` on ${new Date().toISOString().slice(0, 10)}. Measured values: [Teixeira et al., arXiv:2611.41427](https://arxiv.org/abs/2611.41427), Tables 1 and 2 (LIS: deployed campus fiber in Lisbon, 15 MHz); [Grünenfelder et al., arXiv:2007.15447](https://arxiv.org/abs/2007.15447), Table I and text (GEN: 5 GHz, 101 and 151.5 km of spooled fiber).

Inputs are the hardware values in the papers. No constant is fitted to a measured rate, and the tolerances were fixed before the first run. The core is not changed.

## Verdicts

${T(["ID", "Claim", "Verdict", "Deviation (prediction vs measurement)"], V.map((v) => [v.id, v.claim, `**${v.verdict}**`, v.ev]))}
## B1 Key-length formula (LIS, all five losses)

Inputs measured: block time, Q_X, s_X1/n, φ_X, f_EC. The vacuum term s_X0 is not published and is set to 0.

${T(["Loss", "Core formula (kbps)", "Measured (kbps)", "Deviation"], b1.map((r) => [`${r.dB} dB`, kb(r.skr), `${kb(r.meas)} ± ${kb(r.se)}`, sg(rel(r.skr, r.meas))]))}
Added after the run: the 10.21 dB deviation is in the published row, not in the core. The paper's own Eq. (5), computed without the core, gives the same 36.6 kbps from that row, and the secret fraction implied by the published rate (0.56) is lower than at the next higher loss (0.64), although s_X1/n and φ_X are both better. The cause is not stated in the paper.

## B2, B3 Rates from hardware values only

${T(["Run", "Sifted kbps: model / measured", "QBER: core default / measured", "Phase error bound: core / paper", "SKR kbps: core default", "SKR kbps: e_d = measured QBER", "SKR kbps: measured"], b2.map((r) => [r.id, `${kb(r.core.sift)} / ${kb(r.meas.sift)}`, `${pc(r.core.q)} / ${pc(r.meas.q)}`, `${pc(r.core.phi)} / ${pc(r.meas.phi)}`, `${kb(r.core.skr)} (${sg(rel(r.core.skr, r.meas.skr))})`, `${kb(r.edMeas.skr)} (${sg(rel(r.edMeas.skr, r.meas.skr))})`, kb(r.meas.skr)]))}
- Only the 16.68 dB point of LIS is predicted: the paper re-optimises intensities and probabilities at each loss and publishes them for this one.
- Bob's optical loss is not published for either system and is taken as 0, and GEN states only that efficiency is "higher than 80 %" (80 % used). The paper says the detectors are at the edge of saturation at 101 km; this model has no dead time there.
- Added after the run: a receiver loss of about 0.9 dB would explain the 151.5 km sifted rate; the same loss leaves the model about 45 % high at 101 km. Detector saturation was tested later (docs/REPRODUCTION_DEAD_TIME.md): the recovery time published for this detector type explains only part of it.
- The GEN detection window is not published; one clock period (200 ps) is used. Dark counts are negligible at these losses either way.
- Both experiments use one decoy intensity. The core's bound needs three intensities, so ${100 * VAC} % of the decoy pulses are treated as vacuum. The key rates therefore compare similar, not identical, protocols.
- GEN leakage is the paper's fixed code rate (one third of the sifted key); LIS uses the core's leakage estimate (measured Cascade curve, core v6.6; the LIS key rate was −35.2 % with the less efficient Cascade up to v6.5 and −33.9 % in the first run, on v6.1 with f_EC 1.16).

## B4 Error correction

The error rate and block size (10⁵) are the experiment's; the error positions are simulated, because they are not published. Mean of three runs.

${T(["Loss", "Q_X", "Core Cascade f_EC", "Experiment's Cascade f_EC"], b4.map((r) => [`${r.dB} dB`, pc(r.q, 3), r.core.toFixed(3), r.meas.toFixed(3)]))}
## What this does not show

- Agreement on three points does not validate the model over all distances or hardware.
- No raw detection events of these experiments are public here; the comparison is with their published averages.
- It says nothing about side channels or device imperfections.

## Integrity checks

${checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`).join("\n")}
`;
const passed = checks.filter((c) => c.ok).length;
fs.writeFileSync(path.join(ROOT, "docs", "REPRODUCTION_BLIND_RATES.md"), md);
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "repro_blind_rates.json"), JSON.stringify({ generatedAt: new Date().toISOString(), sources: ["arXiv:2611.41427", "arXiv:2007.15447"], tolerances: TOL, checks, passed, total: checks.length, verdicts: V, b1, b2, b4 }, null, 2));
for (const v of V) console.log(`${v.verdict === "HOLDS" ? "✓" : "✗"} ${v.id} ${v.claim}\n    ${v.ev}`);
for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
process.exit(passed === checks.length ? 0 : 1);
