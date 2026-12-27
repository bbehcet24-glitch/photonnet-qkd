#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * repro_dead_time.js — çekirdek v6.3 ölü zaman modeli (QuantumKeyDistribution.deadTimeLiveFraction), üç Cenevre deneyinin
 * yayımlanmış ölçümlerine karşı. Ölü zaman hiçbir satırda ölçülen anahtar hızına uydurulmaz; dedektörün kendi değerinden gelir.
 *   ING  Boaron ve ark. 2018 (APL 112, 171108; arXiv:1804.05426) Table I + metin — 2,5 GHz, InGaAs, ölü zaman tabloda
 *   PIX  Grünenfelder ve ark. (arXiv:2210.16126) Table I, Fig. 2 — 2,5 GHz, 14 pikselli SNSPD, ölçülmüş verim–sayım hızı eğrisi
 *   GEN  Grünenfelder ve ark. 2020 (arXiv:2007.15447) Table I — 5 GHz, MoSi SNSPD; toparlanma: Autebert ve ark. (arXiv:2003.06290) Fig. 3b
 * Çıktı: bb84/reports/repro_dead_time.json, docs/REPRODUCTION_DEAD_TIME.md. Çıkış kodu yalnız bütünlük denetimlerine bağlı.
 */
"use strict";
const fs = require("fs"), path = require("path");
const core = require("../photonnet_core.js"), decoy = require("../decoy_state_protocol.js");
const live = core.QuantumKeyDistribution.deadTimeLiveFraction, ROOT = path.resolve(__dirname, "..", "..");
const TOL = Object.freeze({ rate: 0.25, shape: 0.15, curve: 0.05 }); // rate: repro_blind_rates.js ile aynı
const Qavg = (mu, p, eta) => mu.reduce((s, m, i) => s + p[i] * decoy.theoreticalGainAndQber(m, { Y0: 0, e0: 0.5, eDetector: 0, eta }).Q, 0);
const rel = (a, b) => a / b - 1, sg = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(100 * x).toFixed(1)} %`;

// ══ ING ══ Z bazında tek serbest çalışan dedektör; Bob 90:10; pZ,A 0,9; p1 0,6; verim "up to 30 %" (0,30 kullanılır → üst sınır)
const ING = [[101.6, 20.2, 15.7, 0.06, 0.03, 35.3e3], [151.6, 30.2, 19.3, 0.25, 0.11, 22.8e3], [202.1, 40.2, 27.0, 0.39, 0.18, 8.13e3]]
  .map(([km, dB, us, m1, m2, meas]) => { const f = 2.5e9, p = 0.9 * Qavg([m1, m2], [0.6, 0.4], 0.3 * 10 ** (-dB / 10)), L = live(p, us * 1e-6 * f); return { km, us, live: L, none: f * p * 0.9, model: f * p * 0.9 * L, meas }; });
const cI = ING[2].meas / ING[2].model; ING.forEach((r) => { r.scaled = r.model * cI; });
// aynı çarpan dedektörden ÖNCE (düşük verim, optik kayıp) olsaydı: doymuş noktalarda daha az etkili
const ingPre = (i, c) => { const [dB, m1, m2] = [[20.2, 0.06, 0.03], [30.2, 0.25, 0.11], [40.2, 0.39, 0.18]][i], f = 2.5e9, p = 0.9 * Qavg([m1, m2], [0.6, 0.4], c * 0.3 * 10 ** (-dB / 10)); return f * p * 0.9 * live(p, ING[i].us * 1e-6 * f); };
let cIpre = 1; { let lo = 0.01, hi = 1; for (let k = 0; k < 60; k++) { cIpre = (lo + hi) / 2; if (ingPre(2, cIpre) < ING[2].meas) lo = cIpre; else hi = cIpre; } } ING.forEach((r, i) => { r.scaledPre = ingPre(i, cIpre); });

// ══ PIX ══ eğri: metin "64 % at 320 Mcps", düşük hızda 0,82 → etkin ölü zaman; diğer noktalar Fig. 2'den gözle okundu (±0,01)
const PIX = { eta0: 0.82, tau: (1 - 0.64 / 0.82) / 320e6, fig: [[1e8, 0.76], [1.5e8, 0.73], [2.25e8, 0.69], [4.6e8, 0.56], [6.1e8, 0.47], [7.6e8, 0.375], [8.8e8, 0.275]] };
const curve = PIX.fig.map(([m, meas]) => { const n = m / (1 - m * PIX.tau); return { m, meas, model: PIX.eta0 * live(n * 1e-9, PIX.tau / 1e-9) }; });
const pixRun = [[10.0, 1.58, [0.49, 0.22], 0.74, 0.65, 159.4e6], [102.4, 16.34, [0.46, 0.20], 0.79, 0.66, 7.8e6]].map(([km, dB, mu, p0, pA, meas]) => ({ km, dB, mu, p0, pA, meas }));
// c: Bob'daki optik kayıp ve kutu dışına düşen tıklamalar; yalnız 102,4 km'den. İki yerleşimle: dedektörden önce / sonra
const pix = (r, before, after, tau) => { const f = 2.5e9, p = 0.99 * Qavg(r.mu, [r.p0, 1 - r.p0], before * PIX.eta0 * 10 ** (-r.dB / 10)), L = live(p, tau * f); return { sift: f * p * r.pA * L * after, clicks: f * p * L, live: L }; };
const solve = (g) => { let lo = 0.01, hi = 1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (g(m) < pixRun[1].meas) lo = m; else hi = m; } return (lo + hi) / 2; };
const cPre = solve((c) => pix(pixRun[1], c, 1, PIX.tau).sift), cPost = solve((c) => pix(pixRun[1], 1, c, PIX.tau).sift);
const P10 = { pre: pix(pixRun[0], cPre, 1, PIX.tau), post: pix(pixRun[0], 1, cPost, PIX.tau), none: pix(pixRun[0], cPre, 1, 0), blind: pix(pixRun[0], 1, 1, PIX.tau), blind102: pix(pixRun[1], 1, 1, PIX.tau) };

// ══ GEN ══ Bob 50:50, Z'de iki dedektör; Alice'in bütün durumları dedektöre gelir. Etkin ölü zaman ≈ %50 toparlanma süresi (Fig. 3b)
const TAU = [42e-9, 98e-9];
const GEN = [[101.0, 20.2, 2320.2e3], [151.5, 30.3, 330.0e3]].map(([km, dB, meas]) => ({ km, dB, meas }));
const gen = (r, tau, loss = 1) => { const f = 5e9, p = 0.5 * Qavg([0.3, 0.15], [0.6, 0.4], loss * 0.8 * 10 ** (-r.dB / 10)); return { sift: 0.9 * f * p * live(p / 2, tau * f), perDet: f * p / 2 }; };
GEN.forEach((r) => { r.none = gen(r, 0).sift; r.lo = gen(r, TAU[0]).sift; r.hi = gen(r, TAU[1]).sift; r.perDet = gen(r, 0).perDet; });
// İki mesafenin oranı kayıp, verim, μ ve olasılıklardan (hepsi ortak) neredeyse bağımsızdır → doygunluğun tek başına ölçüsü
const ratio = { meas: GEN[0].meas / GEN[1].meas, none: GEN[0].none / GEN[1].none, lo: GEN[0].lo / GEN[1].lo, hi: GEN[0].hi / GEN[1].hi };
const need = (loss) => { let lo = 0, hi = 5e-6; for (let i = 0; i < 60; i++) { const t = (lo + hi) / 2; if (gen(GEN[0], t, loss).sift / gen(GEN[1], t, loss).sift > ratio.meas) lo = t; else hi = t; } return (lo + hi) / 2; };
const tauNeed = need(1);
let lossNeed = 1; for (let i = 0; i < 50; i++) lossNeed *= GEN[1].meas / gen(GEN[1], need(lossNeed), lossNeed).sift;
const tauNeed2 = need(lossNeed);

const V = [], add = (id, claim, ok, ev) => V.push({ id, claim, verdict: ok ? "HOLDS" : "FAILS", ev });
add("D1", `InGaAs at 2.5 GHz: raw key rate from the published dead times, no calibration, within ${100 * TOL.rate} %`, ING.every((r) => Math.abs(rel(r.model, r.meas)) <= TOL.rate), ING.map((r) => `${r.km} km ${sg(rel(r.model, r.meas))} (without dead time ${sg(rel(r.none, r.meas))})`).join(", "));
add("D2", `InGaAs: with one common factor from 202 km, the two saturated distances within ${100 * TOL.shape} %`, ING.slice(0, 2).every((r) => [r.scaled, r.scaledPre].every((x) => Math.abs(rel(x, r.meas)) <= TOL.shape)), ING.slice(0, 2).map((r) => `${r.km} km (live ${(100 * r.live).toFixed(0)} %): factor after the detector ${sg(rel(r.scaled, r.meas))}, before it ${sg(rel(r.scaledPre, r.meas))}`).join("; ") + `; factor ${cI.toFixed(2)} / ${cIpre.toFixed(2)}`);
add("D3", `14-pixel SNSPD: the 1/(1 + n·τ) form follows the measured efficiency curve within ${100 * TOL.curve} % up to 610 Mcps`, curve.filter((c) => c.m <= 6.2e8).every((c) => Math.abs(rel(c.model, c.meas)) <= TOL.curve), `τ = ${(PIX.tau * 1e9).toFixed(2)} ns from the 320 Mcps point; ` + curve.map((c) => `${c.m / 1e6} Mcps ${sg(rel(c.model, c.meas))}`).join(", "));
add("D4", `14-pixel SNSPD: sifted rate at 10 km from the detector's own curve and one loss factor from 102 km, within ${100 * TOL.shape} %`, [P10.pre, P10.post].every((x) => Math.abs(rel(x.sift, pixRun[0].meas)) <= TOL.shape), `loss before the detector ${sg(rel(P10.pre.sift, pixRun[0].meas))}, after it ${sg(rel(P10.post.sift, pixRun[0].meas))}; without dead time ${sg(rel(P10.none.sift, pixRun[0].meas))}`);
add("D5", `5 GHz: the measured recovery time of this group's MoSi detectors (42–98 ns) brings the 101 km rate within ${100 * TOL.rate} %`, Math.abs(rel(GEN[0].hi, GEN[0].meas)) <= TOL.rate || Math.abs(rel(GEN[0].lo, GEN[0].meas)) <= TOL.rate, `${sg(rel(GEN[0].none, GEN[0].meas))} → ${sg(rel(GEN[0].lo, GEN[0].meas))} (42 ns) … ${sg(rel(GEN[0].hi, GEN[0].meas))} (98 ns); 151.5 km ${sg(rel(GEN[1].none, GEN[1].meas))} → ${sg(rel(GEN[1].hi, GEN[1].meas))}`);

const checks = [
  { name: "C1 Ölü zaman 0 iken canlı oran 1; ölü zaman hızı yalnız düşürür", ok: live(0.1, 0) === 1 && [...ING.map((r) => r.model < r.none), ...GEN.map((r) => r.hi < r.lo && r.lo < r.none)].every(Boolean), detail: "" },
  { name: "C2 ING hızı ölü zamanın izin verdiği üst sınırı (1/τ) aşmıyor", ok: ING.every((r) => r.meas / 0.9 < 1 / (r.us * 1e-6)), detail: ING.map((r) => `${(r.meas / 0.9 / 1e3).toFixed(1)} < ${(1e3 / r.us).toFixed(1)} kcps`).join(", ") },
  { name: "C3 Kalibrasyon noktaları aynen geri geliyor", ok: Math.abs(rel(pix(pixRun[1], cPre, 1, PIX.tau).sift, 7.8e6)) < 1e-6 && Math.abs(rel(gen(GEN[1], tauNeed2, lossNeed).sift, GEN[1].meas)) < 1e-6, detail: "" },
];
const T = (h, rows) => `| ${h.join(" | ")} |\n|${h.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`, k3 = (x) => (x / 1e3).toPrecision(3), ns = (x) => (x * 1e9).toFixed(0);
const md = `# Detector dead time against published measurements

Generated by \`node bb84/tools/repro_dead_time.js\` on ${new Date().toISOString().slice(0, 10)}. Model: core v6.3 \`deadTimeLiveFraction\`, a non-paralyzable dead time; a detector that clicks with probability p per gate while live and is then blind for d gates is live for a fraction 1/(1 + p·d).

No dead time is fitted to a key rate. Sources (all University of Geneva): [Boaron et al. 2018, arXiv:1804.05426](https://arxiv.org/abs/1804.05426); [Grünenfelder et al., arXiv:2210.16126](https://arxiv.org/abs/2210.16126); [Grünenfelder et al. 2020, arXiv:2007.15447](https://arxiv.org/abs/2007.15447); [recovery time of MoSi SNSPDs, arXiv:2003.06290](https://arxiv.org/abs/2003.06290).

## Verdicts

${T(["ID", "Claim", "Verdict", "Deviation (model vs measurement)"], V.map((v) => [v.id, v.claim, `**${v.verdict}**`, v.ev]))}
The ${100 * TOL.rate} % tolerance is the one fixed earlier for \`repro_blind_rates.js\`. The others were chosen after a hand estimate of the InGaAs rates.

## InGaAs, 2.5 GHz (dead time published per distance)

${T(["Distance", "Dead time", "Live", "Without dead time (kbps)", "Model (kbps)", "Measured (kbps)", "Model × common factor"], ING.map((r) => [`${r.km} km`, `${r.us} µs`, `${(100 * r.live).toFixed(0)} %`, k3(r.none), k3(r.model), k3(r.meas), `${k3(r.scaled)}${r.km > 202 ? " (calibration)" : ""}`]))}
The efficiency is only given as "up to 30 %", and detections outside the sampled 100 ps bins are lost, so the uncalibrated model is an upper bound. Lost bins act after the detector, a lower efficiency before it; the two placements of the common factor bracket the unknown mix.

## 14-pixel SNSPD, 2.5 GHz

Effective dead time of the whole array ${(PIX.tau * 1e9).toFixed(2)} ns (${(PIX.tau * 14e9).toFixed(1)} ns per pixel; the paper gives "< 10 ns to be back at full efficiency"). Points other than 320 Mcps were read from Fig. 2 by eye. Above 700 Mcps the real detector falls faster than the model.

At 10 km the model has ${(P10.pre.clicks / 1e6).toFixed(0)}–${(P10.post.clicks / 1e6).toFixed(0)} Mcps on the detector, which is live ${(100 * P10.pre.live).toFixed(0)}–${(100 * P10.post.live).toFixed(0)} % of the time. The loss factor is ${cPre.toFixed(2)} (${(-10 * Math.log10(cPre)).toFixed(1)} dB). Without it the model is ${sg(rel(P10.blind102.sift, 7.8e6))} at 102 km.

## 5 GHz: how much of the +78 % is saturation?

${T(["Distance", "Clicks per detector", "Without dead time", "42 ns", "98 ns", "Measured (kbps)"], GEN.map((r) => [`${r.km} km`, `${(r.perDet / 1e6).toFixed(2)} Mcps`, k3(r.none), k3(r.lo), k3(r.hi), k3(r.meas)]))}
- Everything except saturation is common to both distances, so the ratio of the two rates isolates it. Measured ${ratio.meas.toFixed(2)}; model without dead time ${ratio.none.toFixed(2)}, with 42 ns ${ratio.lo.toFixed(2)}, with 98 ns ${ratio.hi.toFixed(2)}. Something does saturate, as the paper says.
- To explain the ratio alone, a dead time of ${ns(tauNeed)} ns would be needed (${ns(tauNeed2)} ns with the ${(-10 * Math.log10(lossNeed)).toFixed(1)} dB receiver loss that fits 151.5 km). That is ${(tauNeed2 / TAU[1]).toFixed(1)}–${(tauNeed2 / TAU[0]).toFixed(1)} times the published recovery time. These are fits to two numbers with two parameters: a diagnosis, not a prediction, and not adopted in the core.
- Candidates that the papers do not let us separate: readout electronics slower than the nanowire, a lower bias current at high rate, polarisation- or bin-dependent losses, or a slower detector than the one characterised.

## Afterpulsing

- SNSPD: arXiv:2003.06290 reports no afterpulsing in this detector type, so afterpulses are not the reason for the 5 GHz deviation; they would also raise the rate, not lower it.
- InGaAs: these experiments publish no afterpulse probability at their operating points, and the papers' error budget lumps it with detector noise (0.5 % of the 3 % QBER at 200 km). **The core's afterpulse term is therefore not validated here.**

## What this does not show

- The model treats dead time as independent thinning. Correlations between clicks, and the bit bias (a side channel) when only one of two detectors is blind, are not modelled.
- Agreement in rate says nothing about security under detector-blinding attacks.

## Integrity checks

${checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`).join("\n")}
`;
const passed = checks.filter((c) => c.ok).length;
fs.writeFileSync(path.join(ROOT, "docs", "REPRODUCTION_DEAD_TIME.md"), md);
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "repro_dead_time.json"), JSON.stringify({ generatedAt: new Date().toISOString(), sources: ["arXiv:1804.05426", "arXiv:2210.16126", "arXiv:2007.15447", "arXiv:2003.06290"], tolerances: TOL, checks, passed, total: checks.length, verdicts: V, ING, PIX: { ...PIX, curve, cPre, cPost, P10 }, GEN, ratio, diagnosis: { tauNeed, lossNeed, tauNeed2 } }, null, 2));
for (const v of V) console.log(`${v.verdict === "HOLDS" ? "✓" : "✗"} ${v.id} ${v.claim}\n    ${v.ev}`);
for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
process.exit(passed === checks.length ? 0 : 1);
