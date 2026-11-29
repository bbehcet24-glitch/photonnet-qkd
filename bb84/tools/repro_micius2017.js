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
 * Değişkenler: (v58) çekirdek v5.8 modeli, θ = 5 µrad ("~10 µrad" tam açı okunuşu), model varsayılanları; (sourced) çekirdek
 * v5.9, yalnız yayımlanmış parametreler: etkin ıraksama 15 µrad tam açı (Lu ve ark. 2022; M4 bunu iki yayımlanmış geometrik
 * kayıpla doğrular) ve açısal izleme σ = 1,2 µrad; atmosfer ve türbülans model varsayılanı; (seeing105) + Xinglong Aralık görüşü
 * (Zhang ve ark. 2016) ve görüş-sınırlı bağlama, fiber çekirdeği 105 µm VARSAYIM (makalede yok), f = 10 m makaleden; (fovfit) aynısı,
 * görüş alanı A1, A2'ye uydurulmuş (tek parametre); (calibrated) sourced + A1, A2'ye uydurulmuş T_zenit ve sabit kayıp (iki
 * parametre). Anahtar hızlarına uydurulanlar yalnız fovfit ve calibrated'dır.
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
// Iraksama: Liao 2017 "~10 µrad" (atmosfersiz, kırınım sınırına yakın) verir; Lu ve ark. 2022 (arXiv:2208.10236, Bölüm V.B ve
// Table I) kırınım ve türbülans sonrası etkin ıraksamayı ~15 µrad verir ve aynı tabloda 1000 km / 1,2 m için η_G = 0,0128.
// 15 µrad TAM açı (θ = 7,5 µrad yarı açı) Gauss formülüyle hem bu η_G'yi hem Liao'nun 1200 km / 1 m için ~22 dB kırınım kaybını
// verir (M4). Bu iki yayımlanmış sayıdan gelir, anahtar hızlarına uydurulmamıştır.
// Sahanın görüşü: Zhang ve ark. 2016 (arXiv:1601.08114), Xinglong DIMM, 2014, Table 5: Aralık medyanı 2,05″, yıllık medyan 1,74″.
// Dalga boyu ve zenit düzeltmesi yazmıyor; 500 nm ve zenit varsayılır. r0 = 0,98 λ / θ. Modelin türbülans kaydırıcısı (Cn²(0))
// bu r0'yu verecek şekilde çözülür; aynı Cn² profili sintilasyonu ve ışın kaymasını da belirler. Micius geçişi 19 Aralık'ta.
const SEEING = { decArcsec: 2.05, yearArcsec: 1.74, cite: "Zhang et al., Astronomical Observing Conditions at Xinglong Observatory from 2007 to 2014, arXiv:1601.08114 (Sec. 3, Table 5)", url: "https://arxiv.org/abs/1601.08114" };
const r0FromSeeing = (arcsec) => 0.98 * 500e-9 / (arcsec / 206265);
const turbFor = (r0) => { let lo = 0, hi = 1; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (core.ScintillationModel.friedParameter(500, 90, Math.pow(10, -17 + 4 * m)) > r0) lo = m; else hi = m; } return (lo + hi) / 2; };
const T_DEC = turbFor(r0FromSeeing(SEEING.decArcsec)), T_YEAR = turbFor(r0FromSeeing(SEEING.yearArcsec));
const ENV_SITE = { ...ENV, turbulenceStrength: T_DEC };
const THETA_SRC = 7.5e-6, LU_REVIEW = { cite: "Lu et al., Micius quantum experiments in space, arXiv:2208.10236 (Sec. V.B, Table I)", url: "https://arxiv.org/abs/2208.10236" };
const variants = [
  { id: "v58", label: "core v5.8 model, blind: θ = 5 µrad (\"~10 µrad\" read as a full angle), model defaults (T_zenith 0.8, turbulence 0.4, tracking slider 0.7)", theta: EXP.divergenceFullRad / 2, env: ENV },
  { id: "sourced", label: "core v5.9, published parameters only: θ = 7.5 µrad (15 µrad effective), angular tracking σ = 1.2 µrad; model defaults for atmosphere and turbulence", theta: THETA_SRC, env: ENV, sigma: EXP.trackingRad },
  { id: "seeing105", label: `sourced + Xinglong December seeing (${SEEING.decArcsec}″, r0 ${(100 * r0FromSeeing(SEEING.decArcsec)).toFixed(1)} cm at 500 nm) + seeing-limited coupling into a 105 µm fiber core at the stated f = 10 m (core size assumed: the paper does not give it)`,
    theta: THETA_SRC, env: ENV_SITE, sigma: EXP.trackingRad, fov: 105e-6 / 10 },
];
const chan = (v) => new SatelliteDownlinkChannel({ rxApertureM: EXP.rxApertureM, beamDivergenceRad: v.theta, wavelengthNm: EXP.wavelengthNm, opticsEfficiency: EXP.rxOptics,
  ...(v.zenith != null ? { zenithTransmittance: v.zenith } : {}), ...(v.sigma != null ? { pointingSigmaRad: v.sigma } : {}), ...(v.fov != null ? { rxFovRad: v.fov } : {}) });
const SRCV = variants[1];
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
  const dev = (T, a) => db(modelEta({ ...SRCV, zenith: T }, a.km, a.el).etaTot) - a.inf;
  const cFor = (T) => -dev(T, exact[0]);                    // A1'i tam tutturan c
  const resid = (T) => dev(T, exact[1]) + cFor(T);          // A2'deki kalan sapma
  let lo = 0.05, hi = 0.99; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (resid(m) > 0) lo = m; else hi = m; }
  const T = (lo + hi) / 2; return { zenith: T, extraDb: cFor(T) };
})();
variants.push({ id: "calibrated", label: `sourced, calibrated on A1 and A2 of the 19 Dec 2016 pass (model fit): T_zenith ${calib.zenith.toFixed(3)}, extra loss ${calib.extraDb.toFixed(1)} dB`,
  theta: THETA_SRC, env: ENV, sigma: EXP.trackingRad, zenith: calib.zenith, extraDb: calib.extraDb });
// Tek parametreli uydurma: sahanın görüşüyle, A1 ve A2'nin ortalama sapmasını sıfırlayan görüş alanı (fiber çekirdeği / 10 m)
const fovFit = (() => {
  const two = EXP.anchors.filter((a) => a.id === "A1" || a.id === "A2").map((a) => ({ ...a, el: elevationFor(H, a.km), inf: db(etaFromSifted(a.siftedBps)) }));
  const mean = (fov) => two.reduce((s, a) => s + db(modelEta({ ...variants[2], fov }, a.km, a.el).etaTot) - a.inf, 0) / two.length;
  let lo = 1e-6, hi = 1e-4; for (let i = 0; i < 80; i++) { const m = Math.sqrt(lo * hi); if (mean(m) > 0) lo = m; else hi = m; } return Math.sqrt(lo * hi);
})();
variants.push({ id: "fovfit", label: `sourced + Xinglong December seeing + coupling with the field of view fitted to A1, A2 (one parameter, model fit): ${(fovFit * 1e6).toFixed(1)} µrad ≙ ${(fovFit * 10 * 1e6).toFixed(0)} µm core at 10 m`,
  theta: THETA_SRC, env: ENV_SITE, sigma: EXP.trackingRad, fov: fovFit });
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
const eDfit = (() => { let lo = 0, hi = 0.05; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (integratePass(SRCV, m).qber < EXP.pass.qber) lo = m; else hi = m; } return (lo + hi) / 2; })();
const passFit = integratePass(SRCV, eDfit);
// Son anahtar (gözlem): çekirdeğin Lim 2014 sınırları, Z anahtar / X test, f_EC 1,16 (makalede yok), ε_sec = 1e-9
const keyOf = (r) => { const dbb = P.decoyBounds({ mu: EXP.mu, p: EXP.p, nZ: r.nZ, nX: r.nX, mX: r.mX, epsSec: EXP.pass.eps });
  const n = r.nZ.reduce((a, b) => a + b, 0), q = r.mX.reduce((a, b) => a + b, 0) / r.nX.reduce((a, b) => a + b, 0);
  return { ell: P.decoyKeyLength(dbb, 1.16 * n * P.h2(q), EXP.pass.eps, EXP.pass.eps).ell, phiZ: dbb.phiZ, nZ: n }; };
const keyFit = keyOf(passFit);

// ── 1200 km kayıp dökümü (model) ──
const st1200 = stateAt(1200, elevationFor(H, 1200));
const budgetOf = (v) => { const ln = chan(v).link(st1200, v.env); return { diffractionDb: db(ln.etaGeo), atmosphereDb: db(ln.etaAtm), pointingDb: db(ln.etaPoint),
  couplingDb: ln.etaCoupling != null ? db(ln.etaCoupling) : 0, r0Cm: ln.r0 != null ? 100 * ln.r0 : null, elevationDeg: st1200.elevationDeg }; };
const budget = budgetOf(SRCV), budget58 = budgetOf(variants[0]), budgetS = budgetOf(variants[2]);
// M4: kaynak ıraksamasının iki yayımlanmış geometrik kayıpla tutarlılığı
const gauss = (thetaHalf, km, D) => { const w = thetaHalf * km * 1000, a = D / 2; return 1 - Math.exp(-2 * a * a / (w * w)); };
const etaG1000 = gauss(THETA_SRC, 1000, 1.2), diff1200 = db(gauss(THETA_SRC, 1200, 1.0));

// ── Bütünlük denetimleri (doğruluk kapısı değil; sapma sonuçtur) ──
const out = { generatedAt: new Date().toISOString(), source: SOURCE, review: LU_REVIEW, experiment: EXP, env: ENV, variants: variants.map(({ id, label, theta, env, sigma, fov, zenith, extraDb }) => ({ id, label, theta, env, sigma, fov, zenith, extraDb })),
  geometry: { altitudeFits: hFit, altitude: H, passMaxElevation: passEl, windowS: 2 * halfWin }, siftedPerDetection: fsift, anchors, pass: passRes,
  eDfit, passFit, keyFit, budget1200: { sourced: budget, v58: budget58, seeing105: budgetS }, seeing: { ...SEEING, r0Dec: r0FromSeeing(SEEING.decArcsec), turbulenceDec: T_DEC, turbulenceYear: T_YEAR }, fovFit, divergenceConsistency: { etaG1000, diff1200 }, checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); };
chk("M1 The paper's numbers are internally consistent: final key / 273 s ≈ 1.1 kb/s; sifted / detections ≈ 1/2",
  Math.abs(EXP.pass.finalKey / EXP.pass.durationS - 1100) / 1100 < 0.05 && Math.abs(fsift - 0.5) < 0.05,
  `${(EXP.pass.finalKey / EXP.pass.durationS).toFixed(0)} b/s; sifted / detections ${fsift.toFixed(3)}`);
chk("M2 LeoPassGeometry reproduces the stated range/elevation pairs with one altitude: the two fits agree within 10 km and with ~500 km",
  Math.abs(hFit[0] - hFit[1]) < 10 && Math.abs(H - 500) < 15, `507.0 km @ 85.7° → ${hFit[0].toFixed(1)} km; 1034.7 km @ 25.0° → ${hFit[1].toFixed(1)} km`);
chk("M4 The sourced divergence (15 µrad effective, full angle) reproduces both published geometric losses: η_G = 0.0128 at 1000 km / 1.2 m (Lu et al.) and ~22 dB at 1200 km / 1 m (Liao et al.), within 0.5 dB",
  Math.abs(db(etaG1000) - db(0.0128)) < 0.5 && Math.abs(diff1200 - EXP.loss1200.diffractionDb) < 0.5, `η_G(1000 km) ${etaG1000.toFixed(4)}; 1200 km: ${diff1200.toFixed(1)} dB`);
chk("M3 Every prediction is finite and positive", anchors.every((a) => Object.values(a.per).every((x) => Number.isFinite(x.devDb) && x.etaTot > 0)) &&
  Object.values(passRes).every((r) => r.detections > 0), "");
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "repro_micius2017.json"), JSON.stringify(out, null, 2));

// ── Rapor ──
const f1 = (x) => x.toFixed(1), sgn = (x) => `${x >= 0 ? "+" : ""}${x.toFixed(1)}`, pct = (a, b) => `${a >= b ? "+" : ""}${(100 * (a / b - 1)).toFixed(0)} %`;
const fk = (x) => x >= 1e3 ? `${(x / 1e3).toFixed(1)} kb/s` : `${x.toFixed(0)} b/s`;
const A = (id) => anchors.find((a) => a.id === id);
const COLS = ["v58", "sourced", "seeing105", "fovfit", "calibrated"], HEAD = ["v5.8 blind", "Sourced (v5.9)", "Scenario: + site seeing, 105 µm core assumed", "Site seeing, FOV fitted (1 parameter)", "Sourced, T and constant fitted (2 parameters)"];
const dv = (id) => anchors.map((a) => a.per[id].devDb), rng = (xs) => `${sgn(Math.min(...xs))} … ${sgn(Math.max(...xs))} dB`;
function reading() {
  const cal = variants.find((v) => v.id === "calibrated"), atm1200 = -10 * Math.log10(cal.zenith) / Math.sin(budget.elevationDeg * Math.PI / 180);
  const ps = passRes.sourced, pc = passRes.calibrated, pS = passRes.seeing105, pF = passRes.fovfit;
  const same = (id) => [A("A1").per[id].devDb, A("A2").per[id].devDb], other = (id) => [A("A3").per[id].devDb, A("A4").per[id].devDb];
  return `**Reading.** (1) *Geometry holds.* One altitude (${f1(hFit[0])} / ${f1(hFit[1])} km) reproduces both stated range/elevation pairs, and the ` +
    `19 Dec 2016 pass stays within 1200 km for ${f1(2 * halfWin)} s against ${EXP.pass.durationS} s of data.\n\n` +
    `(2) *Published parameters only* (effective divergence, tracking; nothing fitted to the rates): ${rng(dv("sourced"))}. Close near zenith ` +
    `(A3 ${sgn(A("A3").per.sourced.devDb)} dB), too optimistic toward the horizon (A2 ${sgn(A("A2").per.sourced.devDb)} dB, A4 ${sgn(A("A4").per.sourced.devDb)} dB); ` +
    `pass detections ${pct(ps.detections, EXP.pass.detections)}. The effective divergence reproduces the paper's ~${EXP.loss1200.diffractionDb} dB diffraction loss ` +
    `(${f1(budget.diffractionDb)} dB); the core v5.8 reading was ${rng(dv("v58"))}.\n\n` +
    `(3) *Horizon: the site's seeing is now sourced, one receiver parameter is not.* The loss that grows toward the horizon in this model is ` +
    `seeing-limited coupling (core v5.9). The Xinglong site survey gives a December 2014 median seeing of ${SEEING.decArcsec}″ (DIMM; r0 ` +
    `${(100 * r0FromSeeing(SEEING.decArcsec)).toFixed(1)} cm at 500 nm), which the model's turbulence setting is solved to reproduce. What the paper does ` +
    `not give is the receiver's field of view (fiber core at the stated 10 m focal length). With a 105 µm core, the most common multimode fiber for ` +
    `this wavelength but still an assumption, the 19 Dec pass's points are ${rng(same("seeing105"))} and the pass ${pct(pS.detections, EXP.pass.detections)}; ` +
    `the other nights' points ${rng(other("seeing105"))}. At 1200 km atmosphere plus coupling is then ${f1(budgetS.atmosphereDb + budgetS.couplingDb)} dB ` +
    `(paper 3–8 dB). Fitting only the field of view to A1 and A2 gives ${(fovFit * 1e6).toFixed(1)} µrad (${(fovFit * 10 * 1e6).toFixed(0)} µm at 10 m), the ` +
    `pass ${pct(pF.detections, EXP.pass.detections)} and the other nights ${rng(other("fovfit"))}. So with the published seeing the horizon gap closes with a ` +
    `standard receiver; it stays a scenario until the receiver's field of view is known.\n\n` +
    `(4) *Two-parameter fit to one night* (T_zenith, constant; A1, A2): T ${cal.zenith.toFixed(2)}, ${sgn(cal.extraDb)} dB; pass ${pct(pc.detections, EXP.pass.detections)}, ` +
    `other nights ${rng(other("calibrated"))}, with the 1200 km atmosphere at ${f1(atm1200)} dB. Both this fit and the seeing scenario put the ` +
    `turbulence-and-atmosphere loss at 1200 km about 1 dB above the paper's 3–8 dB; the scenario gets there from published seeing and one ` +
    `assumed fiber, the fit from a zenith transmittance well below clear-sky values.\n\n` +
    `(5) *QBER*: the core's e_d of ${(100 * core.QKD_MISALIGNMENT_E_D).toFixed(1)} % gives ${(100 * ps.qber).toFixed(2)} % against the measured ` +
    `${(100 * EXP.pass.qber).toFixed(1)} % (e_d ${(100 * eDfit).toFixed(2)} % fits).\n\n` +
    `(6) *How firm the anchors are.* A1 and A2 are given as "~12" and "~1 kbit/s". Read as 11.5–12.5 kb/s, A1's implied loss moves by ` +
    `${sgn(db(etaFromSifted(12.5e3)) - db(etaFromSifted(12e3)))} / ${sgn(db(etaFromSifted(11.5e3)) - db(etaFromSifted(12e3)))} dB; read as 0.5–1.5 kb/s (one significant ` +
    `figure), A2's by ${sgn(db(etaFromSifted(1.5e3)) - db(etaFromSifted(1e3)))} / ${sgn(db(etaFromSifted(0.5e3)) - db(etaFromSifted(1e3)))} dB; both fits inherit this. ` +
    `A3 is the best of 23 nights (40.2 kb/s at 530 km): positive deviations there mean the model loses more than that night did, consistent with a ` +
    `better night than 19 Dec, but the paper gives no per-night conditions. December seeing is used for the 19 Dec pass; the annual median ` +
    `(${SEEING.yearArcsec}″) would give less coupling loss. The DIMM wavelength and zenith correction are not stated in the survey (500 nm, zenith assumed).\n\n` +
    `**Verdict:** the pass geometry is validated. With published parameters only, the downlink is within ${f1(Math.abs(A("A3").per.sourced.devDb))} dB near ` +
    `zenith and up to ${f1(Math.abs(Math.min(...dv("sourced"))))} dB optimistic toward the horizon. Adding the site's published seeing reduces the open ` +
    `inputs to one receiver parameter; with a standard 105 µm core the same-night points agree within ${f1(Math.max(...same("seeing105").map(Math.abs)))} dB. ` +
    `That last result is a scenario, not a blind prediction, until the receiver's field of view is sourced.`;
}
let md = `# Reproduction: Micius satellite-to-ground QKD (Liao et al. 2017)\n\n` +
  `Generated by \`node bb84/tools/repro_micius2017.js\` on ${out.generatedAt}. Source: [${SOURCE.cite}](${SOURCE.url}); effective divergence from ` +
  `[${LU_REVIEW.cite}](${LU_REVIEW.url}); site seeing from [${SEEING.cite}](${SEEING.url}).\n\n` +
  `**What is tested.** The core's LEO pass geometry (\`LeoPassGeometry\`) and downlink channel (\`SatelliteDownlinkChannel\`: Gaussian-beam ` +
  `diffraction, air mass, Hufnagel–Valley scintillation, pointing, and since core v5.9 optional angular pointing and seeing-limited receiver ` +
  `coupling) against the published Micius data. Simulation software against published measurements; no hardware is involved.\n\n` +
  `**Inputs from the paper** (main text and figure captions): altitude ~${EXP.altitudeKm} km; 1 m ground telescope (focal length 10 m); 300 mm satellite ` +
  `telescope; ${EXP.wavelengthNm} nm; ${EXP.rateHz / 1e6} MHz; near-diffraction-limited divergence ~10 µrad, ~10 m beam at 1200 km; decoy μ ` +
  `${EXP.mu.join(" / ")} with probabilities ${EXP.p.map((x) => x * 100 + " %").join(" / ")}; detector efficiency ${EXP.detEff * 100} %, dark counts < ` +
  `${EXP.darkHz} Hz, ${EXP.windowS * 1e9} ns window; ground optical efficiency (telescope + fiber coupling) ~${EXP.rxOptics * 100} %; tracking ~1.2 µrad; ` +
  `at 1200 km diffraction ~22 dB, atmosphere 3–8 dB, pointing < 3 dB. From the review: effective divergence after diffraction and turbulence ~15 µrad, ` +
  `with η_G = 0.0128 at 1000 km for a 1.2 m receiver. Not stated: basis probabilities, error-correction efficiency, block size, fiber core, site seeing. ` +
  `Rates marked "~" are read from the paper's figure.\n\n` +
  `**Method.** The measured sifted rates give the total efficiency η per pulse (satellite telescope output to detector): detection rate = sifted ` +
  `rate / ${fsift.toFixed(3)} (sifted / detections of the 19 Dec 2016 pass), then Σ p_k (1 − e^(−μ_k η)) = detections per pulse − dark. The model's η is ` +
  `\`SatelliteDownlinkChannel.link(...).eta\` (ground optics ${EXP.rxOptics}) × detector efficiency ${EXP.detEff}.\n\n` +
  variants.map((v) => `- **${HEAD[COLS.indexOf(v.id)]}**: ${v.label}`).join("\n") + `\n\n` +
  `## Geometry\n\nThe paper gives two range/elevation pairs. Solving the core's pass geometry for the altitude: 507.0 km at 85.7° → ` +
  `${f1(hFit[0])} km; 1034.7 km at 25.0° → ${f1(hFit[1])} km (paper: ~500 km). With ${f1(H)} km, the 19 Dec 2016 pass (closest 645 km) peaks at ` +
  `${f1(passEl)}° elevation and stays within 1200 km for ${f1(2 * halfWin)} s (paper: ${EXP.pass.durationS} s of QKD data).\n\n` +
  `## Link efficiency at four points\n\nDeviation = model loss − loss implied by the paper's sifted rate (negative: the model is too optimistic).\n\n` +
  `| Point | Range (km) | Elevation | Sifted rate (paper) | Loss from the paper | ` + HEAD.join(" | ") + ` |\n|---|---|---|---|---|` + COLS.map(() => "---|").join("") + `\n` +
  anchors.map((a) => `| ${a.id} ${a.where} | ${a.km} | ${f1(a.elevationDeg)}°${EXP.anchors.find((x) => x.id === a.id).elevationDeg != null ? " (paper)" : ""} | ${a.approx ? "~" : ""}${fk(a.siftedBps)} | ` +
    `${f1(a.inferredDb)} dB | ` + COLS.map((c) => `${sgn(a.per[c].devDb)} dB`).join(" | ") + ` |`).join("\n") +
  `\n\n**Loss budget at 1200 km** (elevation ${f1(budget.elevationDeg)}°):\n\n| | Paper | v5.8 blind | Sourced | + site seeing, 105 µm core |\n|---|---|---|---|---|\n` +
  `| Diffraction | ~${EXP.loss1200.diffractionDb} dB | ${f1(budget58.diffractionDb)} dB | ${f1(budget.diffractionDb)} dB | ${f1(budgetS.diffractionDb)} dB |\n` +
  `| Atmosphere (absorption, turbulence) | ${EXP.loss1200.atmosphereDb.join("–")} dB | ${f1(budget58.atmosphereDb)} dB | ${f1(budget.atmosphereDb)} dB | ${f1(budgetS.atmosphereDb)} + coupling ${f1(budgetS.couplingDb)} dB |\n` +
  `| Pointing | < ${EXP.loss1200.pointingDbMax} dB | ${f1(budget58.pointingDb)} dB | ${f1(budget.pointingDb)} dB | ${f1(budgetS.pointingDb)} dB |\n\n` +
  `## The 19 Dec 2016 pass\n\nModel integrated over the window within 1200 km (${f1(2 * halfWin)} s), core misalignment e_d = ${core.QKD_MISALIGNMENT_E_D}:\n\n` +
  `| | Paper | ` + HEAD.join(" | ") + ` |\n|---|---|` + COLS.map(() => "---|").join("") + `\n` +
  `| Detections | ${EXP.pass.detections.toLocaleString("en-US")} | ` + COLS.map((c) => `${Math.round(passRes[c].detections).toLocaleString("en-US")} (${pct(passRes[c].detections, EXP.pass.detections)})`).join(" | ") + ` |\n` +
  `| QBER | ${(100 * EXP.pass.qber).toFixed(1)} % | ` + COLS.map((c) => `${(100 * passRes[c].qber).toFixed(2)} %`).join(" | ") + ` |\n\n` +
  `The measured QBER of ${(100 * EXP.pass.qber).toFixed(1)} % corresponds to e_d = ${(100 * eDfit).toFixed(2)} % in this model (a parameter calibration, model fit; ` +
  `the core's default is ${(100 * core.QKD_MISALIGNMENT_E_D).toFixed(1)} %).\n\n` +
  `## Observation, not a validation: final key\n\nWith that e_d and the sourced channel, the core's Lim 2014 decoy bounds (Z basis for the key, X for the test, ` +
  `ε_sec = 1e-9, f_EC = 1.16 assumed) give ℓ = ${keyFit.ell.toLocaleString("en-US")} bits for the pass against ${EXP.pass.finalKey.toLocaleString("en-US")} reported. ` +
  `The protocols differ (basis probabilities not given, Hamming error correction, the paper's own decoy analysis; the core's evaluation draws the key ` +
  `from the Z basis only), so this is not a like-for-like comparison.\n\n` +
  reading() + `\n\n## Integrity checks\n\n` + out.checks.map((c) => `- ${c.ok ? "pass" : "**fail**"}: ${c.name}${c.detail ? ` — ${c.detail}` : ""}`).join("\n") + `\n`;
fs.writeFileSync(path.join(ROOT, "docs", "REPRODUCTION_MICIUS2017.md"), md);
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
for (const a of anchors) console.log(a.id, a.km, a.elevationDeg.toFixed(1), "inferred", a.inferredDb.toFixed(1), JSON.stringify(Object.fromEntries(Object.entries(a.per).map(([k, x]) => [k, +x.devDb.toFixed(1)]))));
for (const [k, r] of Object.entries(passRes)) console.log(k, Math.round(r.detections), (100 * r.qber).toFixed(2));
console.log("budget", JSON.stringify(budget), JSON.stringify(budgetS), "fovFit", fovFit, "T_DEC", T_DEC);
console.log(`\n${out.passed}/${out.total} denetim geçti → bb84/reports/repro_micius2017.json, docs/REPRODUCTION_MICIUS2017.md`);
process.exit(out.passed === out.total ? 0 : 1);
