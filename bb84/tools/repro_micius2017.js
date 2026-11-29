#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * repro_micius2017.js — çekirdeğin LEO geçiş geometrisi (LeoPassGeometry) ve uydu aşağı-bağlantı kanalı
 * (SatelliteDownlinkChannel: Gauss ışın kırınımı, hava kütlesi, Hufnagel-Valley sintilasyonu, işaretleme) Micius
 * uydu–yer QKD deneyinin yayımlanmış verisine karşı. Çekirdek değişmez.
 *
 * Kaynak: Liao ve ark., "Satellite-to-ground quantum key distribution", Nature 549, 43 (2017), arXiv:1707.00542.
 * Makaleden (ana metin ve şekil açıklamaları): yükseklik ~500 km; Xinglong yer istasyonu 1 m teleskop; uydu 300 mm
 * verici; 848,6 nm; 100 MHz; ıraksama ~10 µrad, 1200 km'de ışın çapı ~10 m; decoy μ 0,8 / 0,1 / 0, olasılık %50 / %25 /
 * %25; dedektör verimi %50, karanlık < 25 Hz, 2 ns pencere; yer optik verimi (teleskop + fiber bağlama) ~%16;
 * 1200 km'de kırınım kaybı ~22 dB, atmosfer 3–8 dB, işaretleme < 3 dB; izleme doğruluğu ~1,2 µrad.
 * 19 Aralık 2016 geçişi: 645–1200 km, 273 s, 3.551.136 algılama, 1.671.072 elenmiş bit (12 kb/s @ 645 km, ~1 kb/s @
 * 1200 km), QBER ortalama %1,1, son anahtar 300.939 bit (~1,1 kb/s), başarısızlık olasılığı 1e-9.
 * 23 günlük özet: en kısa mesafe 507,0 km (yükselti 85,7°), 1034,7 km'de yükselti 25,0°; en yüksek elenmiş oran
 * 40,2 kb/s @ 530 km; 1,2 kb/s @ 1034,7 km; QBER %1–3.
 * Makalede yazmayan: baz olasılıkları, hata düzeltme verimi, blok boyu, 645 km'deki kayıp. "~" işaretli oranlar
 * makalenin şeklinden okunmuş yaklaşık değerlerdir.
 *
 * Ölçülen oranlardan çıkarılan toplam verim η (darbe başına, verici çıkışından dedektöre): algılama oranı =
 * elenmiş oran / (elenmiş / algılama), elenmiş/algılama oranı geçişin kendi sayılarından (0,471); Σ p_k (1 − e^(−μ_k η))
 * = algılama / darbe − karanlık çözülür. Model η = SatelliteDownlinkChannel.link(...).eta × dedektör verimi.
 * Kör tahmin: modelin varsayılanları (T_zenit 0,8, türbülans 0,4, izleme 0,7) ve Micius donanımı (1 m, 848,6 nm,
 * yer optiği 0,16, dedektör 0,5, θ = 5 µrad yarı açı = ~10 µrad tam açı). Hiçbir parametre veriye uydurulmaz;
 * duyarlılık ayrıca gösterilir.
 * Çıktı: bb84/reports/repro_micius2017.json (checks[]), docs/REPRODUCTION_MICIUS2017.md.
 * Kullanım: node bb84/tools/repro_micius2017.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
require("../detector_profile.js");
const core = require("../photonnet_core.js");
const { LeoPassGeometry, SatelliteDownlinkChannel, QKDSecurityProof: P } = core;

const ROOT = path.resolve(__dirname, "..", "..");
const SOURCE = { cite: "Liao et al., Nature 549, 43 (2017); arXiv:1707.00542", url: "https://arxiv.org/abs/1707.00542" };
const EXP = Object.freeze({
  altitudeKm: 500, rateHz: 1e8, wavelengthNm: 848.6, rxApertureM: 1.0, txApertureM: 0.3, divergenceFullRad: 10e-6, beamDiamAt1200M: 10,
  mu: [0.8, 0.1, 0], p: [0.5, 0.25, 0.25], detEff: 0.5, darkHz: 25, detectors: 4, windowS: 2e-9, rxOptics: 0.16, trackingRad: 1.2e-6,
  loss1200: { diffractionDb: 22, atmosphereDb: [3, 8], pointingDbMax: 3 },
  pass: { minKm: 645, maxKm: 1200, durationS: 273, detections: 3551136, sifted: 1671072, qber: 0.011, finalKey: 300939, eps: 1e-9 },
  anchors: [
    { id: "A1", km: 645, siftedBps: 12e3, approx: true, where: "19 Dec 2016 pass" },
    { id: "A2", km: 1200, siftedBps: 1e3, approx: true, where: "19 Dec 2016 pass" },
    { id: "A3", km: 530, siftedBps: 40.2e3, approx: false, where: "23-day summary (peak)" },
    { id: "A4", km: 1034.7, elevationDeg: 25.0, siftedBps: 1.2e3, approx: false, where: "23-day summary" },
  ],
  geometry: [{ km: 507.0, elevationDeg: 85.7 }, { km: 1034.7, elevationDeg: 25.0 }],
});
const ENV = { turbulenceStrength: 0.4, pointingPrecision: 0.7 }; // arayüz varsayılanları
const db = (x) => -10 * Math.log10(x);
const fsift = EXP.pass.sifted / EXP.pass.detections;
const darkPerPulse = EXP.detectors * EXP.darkHz * EXP.windowS;

// ── Geometri ──
const passFor = (h, el) => new LeoPassGeometry({ altitudeKm: h, maxElevationDeg: el });
const rangeAtTca = (h, el) => passFor(h, el).state(0).rangeKm;
function altitudeFrom(km, el) { let lo = 300, hi = 900; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (rangeAtTca(m, el) < km) lo = m; else hi = m; } return (lo + hi) / 2; }
function elevationFor(h, km) { let lo = 1, hi = 90; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (rangeAtTca(h, m) > km) lo = m; else hi = m; } return (lo + hi) / 2; }
const hFit = EXP.geometry.map((g) => altitudeFrom(g.km, g.elevationDeg));
const H = (hFit[0] + hFit[1]) / 2;
const passEl = elevationFor(H, EXP.pass.minKm), pass = passFor(H, passEl);
function windowWithin(km) { let lo = 0, hi = pass.periodS / 4; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (pass.state(m).rangeKm <= km) lo = m; else hi = m; } return lo; }
const halfWin = windowWithin(EXP.pass.maxKm);

// ── Kanal ──
const variants = [
  { id: "blind", label: "blind: model defaults (T_zenith 0.8, turbulence 0.4, tracking 0.7), θ = 5 µrad half-angle", theta: EXP.divergenceFullRad / 2, env: ENV },
  { id: "theta10", label: "θ = 10 µrad half-angle (if the paper's ~10 µrad were a half-angle)", theta: EXP.divergenceFullRad, env: ENV },
  { id: "tracking", label: "tracking from the paper: σ = 1.2 µrad on a 5 µrad beam → precision 0.31", theta: EXP.divergenceFullRad / 2,
    env: { ...ENV, pointingPrecision: 1 - (EXP.trackingRad / (EXP.divergenceFullRad / 2)) / 0.35 } },
];
const chan = (v) => new SatelliteDownlinkChannel({ rxApertureM: EXP.rxApertureM, beamDivergenceRad: v.theta, wavelengthNm: EXP.wavelengthNm, opticsEfficiency: EXP.rxOptics,
  ...(v.zenith != null ? { zenithTransmittance: v.zenith } : {}) });
const stateAt = (km, el) => ({ rangeKm: km, elevationDeg: el });
const modelEta = (v, km, el) => { const ln = chan(v).link(stateAt(km, el), v.env); return { ...ln, etaTot: ln.eta * EXP.detEff * Math.pow(10, -(v.extraDb || 0) / 10) }; };
const detPerPulse = (eta) => EXP.p.reduce((s, pk, k) => s + pk * (1 - Math.exp(-EXP.mu[k] * eta)), 0);
function etaFromSifted(siftedBps) {
  const D = siftedBps / fsift / EXP.rateHz - darkPerPulse;
  let lo = 0, hi = 1; for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (detPerPulse(m) < D) lo = m; else hi = m; } return (lo + hi) / 2;
}
// Parametre kalibrasyonu (model uydurma): T_zenit ve sabit ek kayıp c, YALNIZ 19 Aralık 2016 geçişinin iki noktasından (A1, A2; aynı gece).
// Geçişin toplam algılama sayısı (3.551.136, kesin) ve diğer gecelerin noktaları (A3, A4) tahmindir.
const calib = (() => {
  const exact = EXP.anchors.filter((a) => a.id === "A1" || a.id === "A2").map((a) => ({ ...a, el: a.elevationDeg != null ? a.elevationDeg : elevationFor(H, a.km), inf: db(etaFromSifted(a.siftedBps)) }));
  const dev = (T, a) => db(modelEta({ ...variants[0], zenith: T }, a.km, a.el).etaTot) - a.inf;
  const cFor = (T) => -dev(T, exact[0]);                    // A1'i tam tutturan c
  const resid = (T) => dev(T, exact[1]) + cFor(T);          // A2'deki kalan sapma
  let lo = 0.05, hi = 0.99; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (resid(m) > 0) lo = m; else hi = m; }
  const T = (lo + hi) / 2; return { zenith: T, extraDb: cFor(T) };
})();
variants.push({ id: "calibrated", label: `calibrated on A1 and A2 of the 19 Dec 2016 pass (model fit): T_zenith ${calib.zenith.toFixed(3)}, extra loss ${calib.extraDb.toFixed(1)} dB`,
  theta: EXP.divergenceFullRad / 2, env: ENV, zenith: calib.zenith, extraDb: calib.extraDb });
const anchors = EXP.anchors.map((a) => {
  const el = a.elevationDeg != null ? a.elevationDeg : elevationFor(H, a.km);
  const inferred = etaFromSifted(a.siftedBps);
  const per = Object.fromEntries(variants.map((v) => { const m = modelEta(v, a.km, el); return [v.id, { etaTot: m.etaTot, devDb: db(m.etaTot) - db(inferred), siftedBps: (detPerPulse(m.etaTot) + darkPerPulse) * EXP.rateHz * fsift }]; }));
  return { ...a, elevationDeg: el, inferredEta: inferred, inferredDb: db(inferred), per };
});

// ── Geçiş boyunca toplam (19 Aralık 2016) ──
function integratePass(v, eD) {
  let det = 0, err = 0; const nZ = [0, 0, 0], nX = [0, 0, 0], mX = [0, 0, 0], dt = 0.25;
  for (let t = -halfWin; t <= halfWin; t += dt) {
    const st = pass.state(t), eta = modelEta(v, st.rangeKm, st.elevationDeg).etaTot, N = EXP.rateHz * dt;
    EXP.p.forEach((pk, k) => {
      const sig = 1 - Math.exp(-EXP.mu[k] * eta), y = sig + (1 - sig) * darkPerPulse, e = sig * eD + (1 - sig) * darkPerPulse * 0.5;
      det += N * pk * y; err += N * pk * e;
      nZ[k] += N * pk * 0.25 * y; nX[k] += N * pk * 0.25 * y; mX[k] += N * pk * 0.25 * e;
    });
  }
  return { detections: det, sifted: det / 2, qber: err / det, nZ, nX, mX };
}
const passRes = Object.fromEntries(variants.map((v) => [v.id, integratePass(v, core.QKD_MISALIGNMENT_E_D)]));
// QBER: modelin e_d'si ile ve ölçülen QBER'i veren e_d ile (parametre kalibrasyonu)
const blind = passRes.blind;
const eDfit = (() => { let lo = 0, hi = 0.05; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (integratePass(variants[0], m).qber < EXP.pass.qber) lo = m; else hi = m; } return (lo + hi) / 2; })();
const passFit = integratePass(variants[0], eDfit);
// Son anahtar (gözlem): çekirdeğin Lim 2014 sınırları, Z anahtar / X test, f_EC 1,16 (makalede yok), ε_sec = 1e-9
const keyOf = (r) => { const dbb = P.decoyBounds({ mu: EXP.mu, p: EXP.p, nZ: r.nZ, nX: r.nX, mX: r.mX, epsSec: EXP.pass.eps });
  const n = r.nZ.reduce((a, b) => a + b, 0), q = r.mX.reduce((a, b) => a + b, 0) / r.nX.reduce((a, b) => a + b, 0);
  return { ell: P.decoyKeyLength(dbb, 1.16 * n * P.h2(q), EXP.pass.eps, EXP.pass.eps).ell, phiZ: dbb.phiZ, nZ: n }; };
const keyFit = keyOf(passFit);

// ── 1200 km kayıp dökümü (model) ──
const st1200 = stateAt(1200, elevationFor(H, 1200)), ln1200 = chan(variants[0]).link(st1200, ENV);
const budget = { diffractionDb: db(ln1200.etaGeo), atmosphereDb: db(ln1200.etaAtm), pointingDb: db(ln1200.etaPoint), elevationDeg: st1200.elevationDeg };

// ── Bütünlük denetimleri (doğruluk kapısı değil; sapma sonuçtur) ──
const out = { generatedAt: new Date().toISOString(), source: SOURCE, experiment: EXP, env: ENV, variants: variants.map(({ id, label, theta, env }) => ({ id, label, theta, env })),
  geometry: { altitudeFits: hFit, altitude: H, passMaxElevation: passEl, windowS: 2 * halfWin }, siftedPerDetection: fsift, anchors, pass: passRes,
  eDfit, passFit, keyFit, budget1200: budget, checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); };
chk("M1 The paper's numbers are internally consistent: final key / 273 s ≈ 1.1 kb/s; sifted / detections ≈ 1/2",
  Math.abs(EXP.pass.finalKey / EXP.pass.durationS - 1100) / 1100 < 0.05 && Math.abs(fsift - 0.5) < 0.05,
  `${(EXP.pass.finalKey / EXP.pass.durationS).toFixed(0)} b/s; sifted / detections ${fsift.toFixed(3)}`);
chk("M2 LeoPassGeometry reproduces the stated range/elevation pairs with one altitude: the two fits agree within 10 km and with ~500 km",
  Math.abs(hFit[0] - hFit[1]) < 10 && Math.abs(H - 500) < 15, `507.0 km @ 85.7° → ${hFit[0].toFixed(1)} km; 1034.7 km @ 25.0° → ${hFit[1].toFixed(1)} km`);
chk("M3 Every prediction is finite and positive", anchors.every((a) => Object.values(a.per).every((x) => Number.isFinite(x.devDb) && x.etaTot > 0)) &&
  Object.values(passRes).every((r) => r.detections > 0), "");
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "repro_micius2017.json"), JSON.stringify(out, null, 2));

// ── Rapor ──
const f1 = (x) => x.toFixed(1), sgn = (x) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}`, pct = (a, b) => `${a >= b ? "+" : ""}${(100 * (a / b - 1)).toFixed(0)} %`;
const fk = (x) => x >= 1e3 ? `${(x / 1e3).toFixed(1)} kb/s` : `${x.toFixed(0)} b/s`;
const A = (id) => anchors.find((a) => a.id === id);
function reading() {
  const dv = (id) => anchors.map((a) => a.per[id].devDb), rng = (xs) => `${sgn(Math.min(...xs))} … ${sgn(Math.max(...xs))} dB`;
  const cal = variants.find((v) => v.id === "calibrated"), atm1200 = -10 * Math.log10(cal.zenith) / Math.sin(budget.elevationDeg * Math.PI / 180);
  const pc = passRes.calibrated;
  return `**Reading.** (1) *Geometry holds.* One altitude (${f1(hFit[0])} / ${f1(hFit[1])} km) reproduces both stated range/elevation pairs, and the ` +
    `19 Dec 2016 pass stays within 1200 km for ${f1(2 * halfWin)} s against ${EXP.pass.durationS} s of data. (2) *The channel is too optimistic.* The blind ` +
    `model's loss is ${f1(-Math.max(...dv("blind")))}–${f1(-Math.min(...dv("blind")))} dB below what the paper's rates imply, and the gap grows toward low elevation: near zenith (A3, ${f1(A("A3").elevationDeg)}°) ` +
    `${sgn(A("A3").per.blind.devDb)} dB, at 1200 km (${f1(A("A2").elevationDeg)}°) ${sgn(A("A2").per.blind.devDb)} dB. Over the pass it predicts ` +
    `${(blind.detections / EXP.pass.detections).toFixed(1)}× the measured detections. At 1200 km its diffraction loss is ${f1(budget.diffractionDb)} dB against the ` +
    `paper's ~${EXP.loss1200.diffractionDb} dB, and its atmosphere and pointing (${f1(budget.atmosphereDb)} and ${f1(budget.pointingDb)} dB) sit at the low end of the ` +
    `paper's ranges. (3) *Reading the divergence as a 10 µrad half-angle* narrows the gap (${rng(dv("theta10"))}; detections ` +
    `${pct(passRes.theta10.detections, EXP.pass.detections)}) but contradicts the paper's ~10 m beam at 1200 km, and the low-elevation points stay ` +
    `optimistic. The paper's tracking accuracy changes little (${rng(dv("tracking"))}). (4) *A two-parameter fit to one night* (A1, A2 of the same pass, rates read from the paper's figure) ` +
    `needs T_zenith ${cal.zenith.toFixed(2)} and ${f1(cal.extraDb)} dB of extra constant loss; it then predicts the pass total within ` +
    `${pct(pc.detections, EXP.pass.detections)} (${Math.round(pc.detections).toLocaleString("en-US")} detections) and the other nights' points within ` +
    `${rng([A("A3").per.calibrated.devDb, A("A4").per.calibrated.devDb])}. But that fit puts the atmosphere at 1200 km at ${f1(atm1200)} dB, above the ` +
    `paper's 3–8 dB: the air mass is the model's only loss that grows toward the horizon, so it has to absorb a dependence that in the experiment ` +
    `also comes from somewhere else (the paper does not split it further). (5) *QBER*: the core's e_d of ${(100 * core.QKD_MISALIGNMENT_E_D).toFixed(1)} % gives ` +
    `${(100 * blind.qber).toFixed(2)} % against the measured ${(100 * EXP.pass.qber).toFixed(1)} % (e_d ${(100 * eDfit).toFixed(2)} % fits). ` +
    `**Verdict:** the pass geometry is validated against Micius; the downlink channel is not. Its blind prediction is 3–11 dB too optimistic, ` +
    `worst toward the horizon, and the core's own header states the model assumes 1550 nm and a fixed divergence. A claim about the satellite ` +
    `wing can rest on the geometry and on the fitted model, labelled as a fit, but not on a blind prediction.`;
}
let md = `# Reproduction: Micius satellite-to-ground QKD (Liao et al. 2017)\n\n` +
  `Generated by \`node bb84/tools/repro_micius2017.js\` on ${out.generatedAt}. Source: [${SOURCE.cite}](${SOURCE.url}).\n\n` +
  `**What is tested.** The core's LEO pass geometry (\`LeoPassGeometry\`) and downlink channel (\`SatelliteDownlinkChannel\`: Gaussian-beam ` +
  `diffraction, air mass, Hufnagel–Valley scintillation, pointing) against the published Micius data. The core is not changed. Simulation ` +
  `software against published measurements; no hardware is involved.\n\n` +
  `**Inputs from the paper** (main text and figure captions): altitude ~${EXP.altitudeKm} km; 1 m ground telescope; 300 mm satellite telescope; ` +
  `${EXP.wavelengthNm} nm; ${EXP.rateHz / 1e6} MHz; divergence ~10 µrad and a ~10 m beam at 1200 km; decoy μ ${EXP.mu.join(" / ")} with probabilities ` +
  `${EXP.p.map((x) => x * 100 + " %").join(" / ")}; detector efficiency ${EXP.detEff * 100} %, dark counts < ${EXP.darkHz} Hz, ${EXP.windowS * 1e9} ns window; ground ` +
  `optical efficiency (telescope + fiber coupling) ~${EXP.rxOptics * 100} %; tracking ~1.2 µrad. Not stated: basis probabilities, error-correction ` +
  `efficiency, block size, the loss at 645 km. Rates marked "~" are read from the paper's figure.\n\n` +
  `**Method.** The measured sifted rates give the total efficiency η per pulse (satellite telescope output to detector): detection rate = sifted ` +
  `rate / ${fsift.toFixed(3)} (sifted / detections of the 19 Dec 2016 pass), then Σ p_k (1 − e^(−μ_k η)) = detections per pulse − dark. The model's η is ` +
  `\`SatelliteDownlinkChannel.link(...).eta\` (ground optics ${EXP.rxOptics}) × detector efficiency ${EXP.detEff}. The blind prediction uses the model's ` +
  `own defaults for everything the paper does not give as a channel parameter (zenith transmittance 0.8, turbulence 0.4, tracking 0.7) and reads ` +
  `the paper's "~10 µrad" as the full angle (θ = 5 µrad half-angle, 6 m beam radius at 1200 km, consistent with "~10 m" diameter). Nothing is fitted ` +
  `to the rates.\n\n` +
  `## Geometry\n\nThe paper gives two range/elevation pairs. Solving the core's pass geometry for the altitude: 507.0 km at 85.7° → ` +
  `${f1(hFit[0])} km; 1034.7 km at 25.0° → ${f1(hFit[1])} km (paper: ~500 km). With ${f1(H)} km, the 19 Dec 2016 pass (closest 645 km) peaks at ` +
  `${f1(passEl)}° elevation and stays within 1200 km for ${f1(2 * halfWin)} s (paper: ${EXP.pass.durationS} s of QKD data; the paper does not say whether ` +
  `data were taken over the whole window).\n\n` +
  `## Link efficiency at four points\n\n| Point | Range (km) | Elevation | Sifted rate (paper) | η from the paper | Model, blind | Deviation | θ = 10 µrad | Tracking from paper |\n|---|---|---|---|---|---|---|---|---|\n` +
  anchors.map((a) => `| ${a.id} ${a.where} | ${a.km} | ${f1(a.elevationDeg)}°${a.elevationDeg === EXP.anchors.find((x) => x.id === a.id).elevationDeg ? " (paper)" : ""} | ${a.approx ? "~" : ""}${fk(a.siftedBps)} | ${f1(a.inferredDb)} dB | ` +
    `${f1(db(a.per.blind.etaTot))} dB | ${sgn(a.per.blind.devDb)} dB | ${sgn(a.per.theta10.devDb)} dB | ${sgn(a.per.tracking.devDb)} dB |`).join("\n") +
  `\n\nDeviation = model loss − loss implied by the paper (positive: the model is more pessimistic). Model sifted rates (blind): ` +
  anchors.map((a) => `${a.id} ${fk(a.per.blind.siftedBps)}`).join(", ") + `.\n\n` +
  `**Loss budget at 1200 km** (model, blind, elevation ${f1(budget.elevationDeg)}°): diffraction ${f1(budget.diffractionDb)} dB (paper ~${EXP.loss1200.diffractionDb} dB), ` +
  `atmosphere ${f1(budget.atmosphereDb)} dB (paper ${EXP.loss1200.atmosphereDb.join("–")} dB, absorption and turbulence), pointing ${f1(budget.pointingDb)} dB ` +
  `(paper < ${EXP.loss1200.pointingDbMax} dB).\n\n` +
  `## The 19 Dec 2016 pass\n\nModel integrated over the window within 1200 km (${f1(2 * halfWin)} s), core misalignment e_d = ${core.QKD_MISALIGNMENT_E_D}:\n\n` +
  `| | Paper | Model, blind | θ = 10 µrad | Tracking from paper |\n|---|---|---|---|---|\n` +
  `| Detections | ${EXP.pass.detections.toLocaleString("en-US")} | ${Math.round(blind.detections).toLocaleString("en-US")} (${pct(blind.detections, EXP.pass.detections)}) | ` +
  `${Math.round(passRes.theta10.detections).toLocaleString("en-US")} (${pct(passRes.theta10.detections, EXP.pass.detections)}) | ${Math.round(passRes.tracking.detections).toLocaleString("en-US")} (${pct(passRes.tracking.detections, EXP.pass.detections)}) |\n` +
  `| QBER | ${(100 * EXP.pass.qber).toFixed(1)} % | ${(100 * blind.qber).toFixed(2)} % | ${(100 * passRes.theta10.qber).toFixed(2)} % | ${(100 * passRes.tracking.qber).toFixed(2)} % |\n\n` +
  `The measured QBER of ${(100 * EXP.pass.qber).toFixed(1)} % corresponds to e_d = ${(100 * eDfit).toFixed(2)} % in this model (a parameter calibration, model fit; ` +
  `the core's default is ${(100 * core.QKD_MISALIGNMENT_E_D).toFixed(1)} %).\n\n` +
  `**Final key (observation only).** With that e_d, the core's Lim 2014 decoy bounds (Z basis for the key, X for the test, ε_sec = 1e-9, ` +
  `f_EC = 1.16 assumed) give ℓ = ${keyFit.ell.toLocaleString("en-US")} bits for the blind pass against ${EXP.pass.finalKey.toLocaleString("en-US")} reported. ` +
  `The protocols differ: the paper does not give its basis probabilities, used a Hamming code for error correction and its own decoy analysis, ` +
  `and the core's evaluation draws the key from the Z basis only (a quarter of all detections with 50/50 bases), so this is not a like-for-like comparison.\n\n` +
  reading() + `\n\n## Integrity checks\n\n` + out.checks.map((c) => `- ${c.ok ? "pass" : "**fail**"}: ${c.name}${c.detail ? ` — ${c.detail}` : ""}`).join("\n") + `\n`;
fs.writeFileSync(path.join(ROOT, "docs", "REPRODUCTION_MICIUS2017.md"), md);
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
console.log("H", H.toFixed(1), "passEl", passEl.toFixed(1), "window", (2 * halfWin).toFixed(1));
for (const a of anchors) console.log(a.id, a.km, a.elevationDeg.toFixed(1), "inferred", a.inferredDb.toFixed(1), JSON.stringify(Object.fromEntries(Object.entries(a.per).map(([k, x]) => [k, +x.devDb.toFixed(1)]))));
console.log("budget1200", JSON.stringify(budget));
for (const [k, r] of Object.entries(passRes)) console.log(k, Math.round(r.detections), (100 * r.qber).toFixed(2));
console.log("eDfit", eDfit, "key", JSON.stringify(keyFit));
console.log(`\n${out.passed}/${out.total} denetim geçti → bb84/reports/repro_micius2017.json, docs/REPRODUCTION_MICIUS2017.md`);
process.exit(out.passed === out.total ? 0 : 1);
