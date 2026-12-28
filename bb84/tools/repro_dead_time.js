#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * repro_dead_time.js — çekirdek v6.3 ölü zaman modeli (QuantumKeyDistribution.deadTimeLiveFraction), üç Cenevre deneyinin
 * yayımlanmış ölçümlerine karşı. Ölü zaman hiçbir satırda ölçülen anahtar hızına uydurulmaz; dedektörün kendi değerinden gelir.
 *   ING  Boaron ve ark. 2018 (APL 112, 171108; arXiv:1804.05426) Table I + metin — 2,5 GHz, InGaAs, ölü zaman tabloda
 *   PIX  Grünenfelder ve ark. (arXiv:2210.16126) Table I, Fig. 2 — 2,5 GHz, 14 pikselli SNSPD, ölçülmüş verim–sayım hızı eğrisi
 *   GEN  Grünenfelder ve ark. 2020 (arXiv:2007.15447) Table I — 5 GHz, MoSi SNSPD; toparlanma ve sayım hızı: Autebert ve ark.
 *        (arXiv:2003.06290) Fig. 3b, 8; aynı ölçüm, başka verim ekseniyle: arXiv:2109.03126 Fig. 5
 * Grafik noktaları bb84/data/snspd_curves/curves.json (makale PDF'lerinin vektör koordinatları; gözle okunan değer yok).
 * Çıktı: bb84/reports/repro_dead_time.json, docs/REPRODUCTION_DEAD_TIME.md. Çıkış kodu yalnız bütünlük denetimlerine bağlı.
 */
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const core = require("../photonnet_core.js"), decoy = require("../decoy_state_protocol.js");
const live = core.QuantumKeyDistribution.deadTimeLiveFraction, ROOT = path.resolve(__dirname, "..", "..");
const TOL = Object.freeze({ rate: 0.25, shape: 0.15, curve: 0.05 }); // rate: repro_blind_rates.js ile aynı
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "snspd_curves", "curves.json"), "utf8"));
const Qavg = (mu, p, eta) => mu.reduce((s, m, i) => s + p[i] * decoy.theoreticalGainAndQber(m, { Y0: 0, e0: 0.5, eDetector: 0, eta }).Q, 0);
const rel = (a, b) => a / b - 1, sg = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(100 * x).toFixed(1)} %`;

// ══ ING ══ Z bazında tek serbest çalışan dedektör; Bob 90:10; pZ,A 0,9; p1 0,6; verim "up to 30 %" (0,30 kullanılır → üst sınır)
const ING = [[101.6, 20.2, 15.7, 0.06, 0.03, 35.3e3], [151.6, 30.2, 19.3, 0.25, 0.11, 22.8e3], [202.1, 40.2, 27.0, 0.39, 0.18, 8.13e3]]
  .map(([km, dB, us, m1, m2, meas]) => { const f = 2.5e9, p = 0.9 * Qavg([m1, m2], [0.6, 0.4], 0.3 * 10 ** (-dB / 10)), L = live(p, us * 1e-6 * f); return { km, us, live: L, none: f * p * 0.9, model: f * p * 0.9 * L, meas }; });
const cI = ING[2].meas / ING[2].model; ING.forEach((r) => { r.scaled = r.model * cI; });
// aynı çarpan dedektörden ÖNCE (düşük verim, optik kayıp) olsaydı: doymuş noktalarda daha az etkili
const ingPre = (i, c) => { const [dB, m1, m2] = [[20.2, 0.06, 0.03], [30.2, 0.25, 0.11], [40.2, 0.39, 0.18]][i], f = 2.5e9, p = 0.9 * Qavg([m1, m2], [0.6, 0.4], c * 0.3 * 10 ** (-dB / 10)); return f * p * 0.9 * live(p, ING[i].us * 1e-6 * f); };
let cIpre = 1; { let lo = 0.01, hi = 1; for (let k = 0; k < 60; k++) { cIpre = (lo + hi) / 2; if (ingPre(2, cIpre) < ING[2].meas) lo = cIpre; else hi = cIpre; } } ING.forEach((r, i) => { r.scaledPre = ingPre(i, cIpre); });

// ══ PIX ══ eğri: metin "64 % at 320 Mcps", düşük hızda 0,82 → etkin ölü zaman; noktalar Fig. 2'nin vektör koordinatları
const PIX = { eta0: 0.82, tau: (1 - 0.64 / 0.82) / 320e6, fig: DATA.pixel14.points };
const curve = PIX.fig.map(([m, meas]) => { const n = m / (1 - m * PIX.tau); return { m, meas, model: PIX.eta0 * live(n * 1e-9, PIX.tau / 1e-9) }; });
const pixRun = [[10.0, 1.58, [0.49, 0.22], 0.74, 0.65, 159.4e6], [102.4, 16.34, [0.46, 0.20], 0.79, 0.66, 7.8e6]].map(([km, dB, mu, p0, pA, meas]) => ({ km, dB, mu, p0, pA, meas }));
// c: Bob'daki optik kayıp ve kutu dışına düşen tıklamalar; yalnız 102,4 km'den. İki yerleşimle: dedektörden önce / sonra
const pix = (r, before, after, tau) => { const f = 2.5e9, p = 0.99 * Qavg(r.mu, [r.p0, 1 - r.p0], before * PIX.eta0 * 10 ** (-r.dB / 10)), L = live(p, tau * f); return { sift: f * p * r.pA * L * after, clicks: f * p * L, live: L }; };
const solve = (g) => { let lo = 0.01, hi = 1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (g(m) < pixRun[1].meas) lo = m; else hi = m; } return (lo + hi) / 2; };
const cPre = solve((c) => pix(pixRun[1], c, 1, PIX.tau).sift), cPost = solve((c) => pix(pixRun[1], 1, c, PIX.tau).sift);
const P10 = { pre: pix(pixRun[0], cPre, 1, PIX.tau), post: pix(pixRun[0], 1, cPost, PIX.tau), none: pix(pixRun[0], cPre, 1, 0), blind: pix(pixRun[0], 1, 1, PIX.tau), blind102: pix(pixRun[1], 1, 1, PIX.tau) };

// ══ GEN ══ Bob 50:50, Z'de iki dedektör; Alice'in bütün durumları dedektöre gelir. Etkin ölü zaman ≈ %50 toparlanma süresi (Fig. 3b)
const t50 = DATA.mosiRecovery.t50.map((x) => x[1] * 1e-9), TAU = [Math.min(...t50), Math.max(...t50)];
const GEN = [[101.0, 20.2, 2320.2e3], [151.5, 30.3, 330.0e3]].map(([km, dB, meas]) => ({ km, dB, meas }));
const gen = (r, tau, loss = 1) => { const f = 5e9, p = 0.5 * Qavg([0.3, 0.15], [0.6, 0.4], loss * 0.8 * 10 ** (-r.dB / 10)); return { sift: 0.9 * f * p * live(p / 2, tau * f), perDet: f * p / 2 }; };
GEN.forEach((r) => { r.none = gen(r, 0).sift; r.lo = gen(r, TAU[0]).sift; r.hi = gen(r, TAU[1]).sift; r.perDet = gen(r, 0).perDet; });
// İki mesafenin oranı kayıp, verim, μ ve olasılıklardan (hepsi ortak) neredeyse bağımsızdır → doygunluğun tek başına ölçüsü
const ratio = { meas: GEN[0].meas / GEN[1].meas, none: GEN[0].none / GEN[1].none, lo: GEN[0].lo / GEN[1].lo, hi: GEN[0].hi / GEN[1].hi };
const need = (loss) => { let lo = 0, hi = 5e-6; for (let i = 0; i < 60; i++) { const t = (lo + hi) / 2; if (gen(GEN[0], t, loss).sift / gen(GEN[1], t, loss).sift > ratio.meas) lo = t; else hi = t; } return (lo + hi) / 2; };
const tauNeed = need(1);
let lossNeed = 1; for (let i = 0; i < 50; i++) lossNeed *= GEN[1].meas / gen(GEN[1], need(lossNeed), lossNeed).sift;
const tauNeed2 = need(lossNeed);

// ══ Ölçülmüş eğriler ══ [algılama hızı, canlı oranı = verim / düşük hızdaki verim]; düşük hız = 0,2 Mcps altındaki ölçümlerin ortalaması
const LOW = 2e5, norm = (pts) => { const l = pts.filter(([m]) => m < LOW).map(([, e]) => e), e0 = l.reduce((a, b) => a + b, 0) / l.length; return { e0, spread: Math.max(...l.map((e) => Math.abs(e / e0 - 1))), pts: pts.map(([m, e]) => [m, e / e0]) }; };
const DET = [["arXiv:2003.06290 Fig. 8", norm(DATA.mosiCountRate.points.map(([i, m]) => [m, m / i]))], ["arXiv:2109.03126 Fig. 5", norm(DATA.conventional.points)]].map(([name, n]) => ({ name, ...n }));
const at = (pts, m) => { for (let i = 1; i < pts.length; i++) if (pts[i][0] >= m) { const [a, la] = pts[i - 1], [b, lb] = pts[i]; return la + (lb - la) * Math.log(m / a) / Math.log(b / a); } return NaN; };
const rateAt = (pts, L) => { for (let i = 1; i < pts.length; i++) if (pts[i][0] > LOW && pts[i][1] <= L) { const [a, la] = pts[i - 1], [b, lb] = pts[i]; return a * (b / a) ** ((la - L) / (la - lb)); } return NaN; };
// Deneyin kendi sayım hızı: Table I elenmiş hızı / P(Alice Z) = 0,9 / iki Z dedektörü. Verim, optik kayıp ya da ölü zaman varsayımı içermez.
GEN.forEach((r) => { r.counts = r.meas / 0.9 / 2; });
const deficit = 1 - ratio.meas / ratio.none, dB = (x) => 10 * Math.log10(x);
for (const d of DET) {
  // çekirdek formülü: tek τ, verimin yarıya indiği yerdeki ölçümden; ötekiler öngörü. 1/(1 + n·τ), n = m/L ⇒ L = 1 − m·τ
  const h = d.pts.reduce((a, b) => (Math.abs(b[1] - 0.5) < Math.abs(a[1] - 0.5) ? b : a)); d.tau = (1 - h[1]) / h[0];
  d.model = d.pts.filter(([m]) => m >= LOW && m <= h[0]).map(([m, L]) => ({ m, meas: L, core: live(m / L * 1e-9, d.tau / 1e-9) }));
  d.worst = d.model.reduce((a, b) => (Math.abs(rel(b.core, b.meas)) > Math.abs(rel(a.core, a.meas)) ? b : a));
  d.live = GEN.map((r) => at(d.pts, r.counts)); d.deficit = 1 - d.live[0] / d.live[1]; d.leftDb = dB(ratio.none * d.live[0] / d.live[1] / ratio.meas);
  d.needRate = rateAt(d.pts, d.live[1] * (1 - deficit)); d.dev = GEN.map((r) => gen(r, d.tau).sift);
}
// Çekirdeğin olay örnekleyicisi aynı noktada. Çekirdekte baz olasılığı tektir: pZ = 0,9 ve kanal × 0,5/0,9 aynı Z dedektör yükünü ve aynı elenmiş hızı verir
const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const N = 1e8, simCore = (r, tau) => {
  const channelEta = 0.8 / core.activeDetectorProfile("snspd").efficiency * 10 ** (-r.dB / 10) * 0.5 / 0.9;
  const ctx = { isNight: true, freeSpace: false, detectorProfile: "snspd", channelEta, misalignmentED: 0.0188, ...(tau ? { deadTimeGates: tau * 5e9 } : {}) };
  const x = new core.QuantumKeyDistribution(20).deriveSiftedKeyEvents(N, 0, false, core.mulberry32(20), ctx, rb("GEN" + r.km), { kind: "decoy", mu: [0.3, 0.15, 0], p: [0.6, 0.4, 0], pZ: 0.9 });
  const n = x.siftedBasis.filter((v) => v === 0).length; return { n, sift: n / N * 5e9, sd: 1 / Math.sqrt(n) };
};
GEN.forEach((r) => { r.core0 = simCore(r, 0); r.core1 = DET.map((d) => simCore(r, d.tau)); });
// İki yayımlanmış eğri aynı ölçüm mü? (algılama hızları nokta nokta aynıysa bağımsız iki dedektör sayılamaz)
const same = DATA.conventional.points.filter(([m]) => DATA.mosiCountRate.points.some(([, k]) => Math.abs(k / m - 1) < 1e-3)).length;

const V = [], add = (id, claim, ok, ev) => V.push({ id, claim, verdict: ok ? "HOLDS" : "FAILS", ev });
add("D1", `InGaAs at 2.5 GHz: raw key rate from the published dead times, no calibration, within ${100 * TOL.rate} %`, ING.every((r) => Math.abs(rel(r.model, r.meas)) <= TOL.rate), ING.map((r) => `${r.km} km ${sg(rel(r.model, r.meas))} (without dead time ${sg(rel(r.none, r.meas))})`).join(", "));
add("D2", `InGaAs: with one common factor from 202 km, the two saturated distances within ${100 * TOL.shape} %`, ING.slice(0, 2).every((r) => [r.scaled, r.scaledPre].every((x) => Math.abs(rel(x, r.meas)) <= TOL.shape)), ING.slice(0, 2).map((r) => `${r.km} km (live ${(100 * r.live).toFixed(0)} %): factor after the detector ${sg(rel(r.scaled, r.meas))}, before it ${sg(rel(r.scaledPre, r.meas))}`).join("; ") + `; factor ${cI.toFixed(2)} / ${cIpre.toFixed(2)}`);
add("D3", `14-pixel SNSPD: the 1/(1 + n·τ) form follows the measured efficiency curve within ${100 * TOL.curve} % up to 610 Mcps`, curve.filter((c) => c.m <= 6.2e8).every((c) => Math.abs(rel(c.model, c.meas)) <= TOL.curve), `τ = ${(PIX.tau * 1e9).toFixed(2)} ns from the 320 Mcps point; ` + curve.filter((c) => c.m > 9e7).map((c) => `${(c.m / 1e6).toFixed(0)} Mcps ${sg(rel(c.model, c.meas))}`).join(", "));
add("D4", `14-pixel SNSPD: sifted rate at 10 km from the detector's own curve and one loss factor from 102 km, within ${100 * TOL.shape} %`, [P10.pre, P10.post].every((x) => Math.abs(rel(x.sift, pixRun[0].meas)) <= TOL.shape), `loss before the detector ${sg(rel(P10.pre.sift, pixRun[0].meas))}, after it ${sg(rel(P10.post.sift, pixRun[0].meas))}; without dead time ${sg(rel(P10.none.sift, pixRun[0].meas))}`);
add("D5", `5 GHz: the measured recovery time of this group's MoSi detectors (42–98 ns) brings the 101 km rate within ${100 * TOL.rate} %`, Math.abs(rel(GEN[0].hi, GEN[0].meas)) <= TOL.rate || Math.abs(rel(GEN[0].lo, GEN[0].meas)) <= TOL.rate, `${sg(rel(GEN[0].none, GEN[0].meas))} → ${sg(rel(GEN[0].lo, GEN[0].meas))} (42 ns) … ${sg(rel(GEN[0].hi, GEN[0].meas))} (98 ns); 151.5 km ${sg(rel(GEN[1].none, GEN[1].meas))} → ${sg(rel(GEN[1].hi, GEN[1].meas))}`);
add("D6", `Single-wire SNSPD: the core formula with one τ, taken where the efficiency has halved, predicts the measured efficiency at every lower count rate within ${100 * TOL.curve} %`, DET.every((d) => Math.abs(rel(d.worst.core, d.worst.meas)) <= TOL.curve), DET.map((d) => `${d.name}: τ = ${(d.tau * 1e9).toFixed(1)} ns, ${d.model.length} points, worst ${sg(rel(d.worst.core, d.worst.meas))} at ${(d.worst.m / 1e6).toFixed(2)} Mcps`).join("; "));
add("D7", `5 GHz: the measured efficiency loss at the experiment's own count rate explains the missing rate at 101 km (within ${100 * TOL.shape} %)`, DET.some((d) => Math.abs(rel(1 - deficit, 1 - d.deficit)) <= TOL.shape), `missing ${(100 * deficit).toFixed(1)} %; the published detector loses ${DET.map((d) => (100 * d.deficit).toFixed(1)).join(" or ")} % between the same two count rates`);

const checks = [
  { name: "C1 Ölü zaman 0 iken canlı oran 1; ölü zaman hızı yalnız düşürür", ok: live(0.1, 0) === 1 && [...ING.map((r) => r.model < r.none), ...GEN.map((r) => r.hi < r.lo && r.lo < r.none)].every(Boolean), detail: "" },
  { name: "C2 ING hızı ölü zamanın izin verdiği üst sınırı (1/τ) aşmıyor", ok: ING.every((r) => r.meas / 0.9 < 1 / (r.us * 1e-6)), detail: ING.map((r) => `${(r.meas / 0.9 / 1e3).toFixed(1)} < ${(1e3 / r.us).toFixed(1)} kcps`).join(", ") },
  { name: "C4 Çekirdeğin olay örnekleyicisi analitik GEN hızıyla uyuşuyor (|z| < 5), ölü zamansız ve ölü zamanlı", ok: GEN.every((r, i) => [[r.core0, r.none], ...r.core1.map((x, k) => [x, DET[k].dev[i]])].every(([x, a]) => Math.abs(rel(x.sift, a)) < 5 * x.sd)), detail: GEN.map((r, i) => `${r.km} km: ` + [[r.core0, r.none], ...r.core1.map((x, k) => [x, DET[k].dev[i]])].map(([x, a]) => `z ${(rel(x.sift, a) / x.sd).toFixed(2)}`).join(", ")).join("; ") },
  { name: "C5 Dedektör eğrileri tam: 30 + 27 + 18 ölçüm, hızlar artan, düşük hızdaki verim saçılımı < %3", ok: DATA.mosiCountRate.points.length === 30 && DATA.conventional.points.length === 27 && DATA.pixel14.points.length === 18 && DET.every((d) => d.spread < 0.03 && d.pts.every((x, i, a) => !i || x[0] > a[i - 1][0])), detail: DET.map((d) => `±${(100 * d.spread).toFixed(1)} %`).join(", ") },
  { name: "C3 Kalibrasyon noktaları aynen geri geliyor", ok: Math.abs(rel(pix(pixRun[1], cPre, 1, PIX.tau).sift, 7.8e6)) < 1e-6 && Math.abs(rel(gen(GEN[1], tauNeed2, lossNeed).sift, GEN[1].meas)) < 1e-6, detail: "" },
];
const T = (h, rows) => `| ${h.join(" | ")} |\n|${h.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`, k3 = (x) => (x / 1e3).toPrecision(3), ns = (x) => (x * 1e9).toFixed(0);
const md = `# Detector dead time against published measurements

Generated by \`node bb84/tools/repro_dead_time.js\` on ${new Date().toISOString().slice(0, 10)}. Model: core v6.3 \`deadTimeLiveFraction\`, a non-paralyzable dead time; a detector that clicks with probability p per gate while live and is then blind for d gates is live for a fraction 1/(1 + p·d).

No dead time is fitted to a key rate. Sources (all University of Geneva): [Boaron et al. 2018, arXiv:1804.05426](https://arxiv.org/abs/1804.05426); [Grünenfelder et al., arXiv:2210.16126](https://arxiv.org/abs/2210.16126); [Grünenfelder et al. 2020, arXiv:2007.15447](https://arxiv.org/abs/2007.15447); [recovery time of MoSi SNSPDs, arXiv:2003.06290](https://arxiv.org/abs/2003.06290); [parallel SNSPDs, arXiv:2109.03126](https://arxiv.org/abs/2109.03126). Points taken from figures are in \`bb84/data/snspd_curves/\`, extracted from the vector drawings; none is read by eye.

## Verdicts

${T(["ID", "Claim", "Verdict", "Deviation (model vs measurement)"], V.map((v) => [v.id, v.claim, `**${v.verdict}**`, v.ev]))}
The ${100 * TOL.rate} % tolerance is the one fixed earlier for \`repro_blind_rates.js\`. The others were chosen after a hand estimate of the InGaAs rates. D6 and D7 were added after the size of the effect was known; they reuse the existing tolerances.

## InGaAs, 2.5 GHz (dead time published per distance)

${T(["Distance", "Dead time", "Live", "Without dead time (kbps)", "Model (kbps)", "Measured (kbps)", "Model × common factor"], ING.map((r) => [`${r.km} km`, `${r.us} µs`, `${(100 * r.live).toFixed(0)} %`, k3(r.none), k3(r.model), k3(r.meas), `${k3(r.scaled)}${r.km > 202 ? " (calibration)" : ""}`]))}
The efficiency is only given as "up to 30 %", and detections outside the sampled 100 ps bins are lost, so the uncalibrated model is an upper bound. Lost bins act after the detector, a lower efficiency before it; the two placements of the common factor bracket the unknown mix.

## 14-pixel SNSPD, 2.5 GHz

Effective dead time of the whole array ${(PIX.tau * 1e9).toFixed(2)} ns (${(PIX.tau * 14e9).toFixed(1)} ns per pixel; the paper gives "< 10 ns to be back at full efficiency"). The points are the 18 markers of Fig. 2, read from the vector coordinates in the PDF. Above 700 Mcps the real detector falls faster than the model.

At 10 km the model has ${(P10.pre.clicks / 1e6).toFixed(0)}–${(P10.post.clicks / 1e6).toFixed(0)} Mcps on the detector, which is live ${(100 * P10.pre.live).toFixed(0)}–${(100 * P10.post.live).toFixed(0)} % of the time. The loss factor is ${cPre.toFixed(2)} (${(-10 * Math.log10(cPre)).toFixed(1)} dB). Without it the model is ${sg(rel(P10.blind102.sift, 7.8e6))} at 102 km.

## 5 GHz: measured data only

This comparison uses no efficiency, no receiver loss and no dead time. The count rate per detector follows from the published sifted rate and the published basis probability (rate / 0.9 / 2); the efficiency at that count rate is read from a measured curve.

- The paper gives the same source and receiver settings for both distances, so without saturation the rates should differ by the 10.1 dB of published attenuation, a factor ${ratio.none.toFixed(2)}. They differ by ${ratio.meas.toFixed(2)}: **${(100 * deficit).toFixed(1)} % of the rate is missing at 101 km.**

${T(["Published curve", "Efficiency kept at " + GEN.map((r) => `${(r.counts / 1e6).toFixed(2)} Mcps (${r.km} km)`).join(" / "), "Loss it explains", "Left unexplained", "Count rate it would take"], DET.map((d) => [d.name, d.live.map((x) => `${(100 * x).toFixed(1)} %`).join(" / "), `${(100 * d.deficit).toFixed(1)} %`, `${d.leftDb.toFixed(2)} dB`, `${(d.needRate / 1e6).toFixed(1)} Mcps, ${(d.needRate / GEN[0].counts).toFixed(1)} × the published`]))}
- **These two curves are one detector, not two.** ${same} of the 27 detection rates in arXiv:2109.03126 Fig. 5 equal those in arXiv:2003.06290 Fig. 8 within 0.1 %; only the efficiency axis differs, and increasingly so with count rate (78 % against 69 % of full efficiency at 5.4 Mcps). The papers do not say why. Both are shown as a spread.
- It is a detector of the same group, not necessarily one used in the 5 GHz experiment, which published no curve. So the result is: **a detector like the published one is not nearly saturated at 1.3 Mcps.** Either the detectors used were about ${(tauNeed / Math.max(...DET.map((d) => d.tau))).toFixed(0)}–${(tauNeed / Math.min(...DET.map((d) => d.tau))).toFixed(0)} times slower, or the remaining ${Math.min(...DET.map((d) => d.leftDb)).toFixed(2)}–${Math.max(...DET.map((d) => d.leftDb)).toFixed(2)} dB is not detector saturation (for example extra loss in the 101 km run only). The published numbers cannot decide between the two.

PhotonNet against the measurement, with the τ of those curves (kbps; core event sampler, ${N.toExponential(0)} pulses, in brackets):

${T(["Distance", "Measured", "No dead time", ...DET.map((d) => `τ = ${(d.tau * 1e9).toFixed(0)} ns`)], GEN.map((r, i) => [`${r.km} km`, k3(r.meas), `${k3(r.none)} (${k3(r.core0.sift)}), ${sg(rel(r.none, r.meas))}`, ...DET.map((d, k) => `${k3(d.dev[i])} (${k3(r.core1[k].sift)}), ${sg(rel(d.dev[i], r.meas))}`)]))}
## 5 GHz: how much of the +78 % is saturation?

${T(["Distance", "Clicks per detector", "Without dead time", "42 ns", "98 ns", "Measured (kbps)"], GEN.map((r) => [`${r.km} km`, `${(r.perDet / 1e6).toFixed(2)} Mcps`, k3(r.none), k3(r.lo), k3(r.hi), k3(r.meas)]))}
- If everything except saturation is common to both distances, the ratio of the two rates isolates it. Measured ${ratio.meas.toFixed(2)}; model without dead time ${ratio.none.toFixed(2)}, with 42 ns ${ratio.lo.toFixed(2)}, with 98 ns ${ratio.hi.toFixed(2)}. The paper attributes it to detectors "at the edge of saturation".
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
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "repro_dead_time.json"), JSON.stringify({ generatedAt: new Date().toISOString(), sources: ["arXiv:1804.05426", "arXiv:2210.16126", "arXiv:2007.15447", "arXiv:2003.06290", "arXiv:2109.03126"], tolerances: TOL, checks, passed, total: checks.length, verdicts: V, ING, PIX: { ...PIX, curve, cPre, cPost, P10 }, GEN, DET, deficit, sameRates: same, ratio, diagnosis: { tauNeed, lossNeed, tauNeed2 } }, null, 2));
for (const v of V) console.log(`${v.verdict === "HOLDS" ? "✓" : "✗"} ${v.id} ${v.claim}\n    ${v.ev}`);
for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
process.exit(passed === checks.length ? 0 : 1);
