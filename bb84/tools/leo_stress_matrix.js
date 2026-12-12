#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * leo_stress_matrix.js — LEO + fiber hibrit QKD için stres ve doğrulama matrisi (üç katman). Çekirdek değişmez.
 *
 *   Katman 1  Bağlantı bütçesi ve geçiş penceresi
 *     K1  Geçiş boyunca sinyal tıklaması / karanlık + arka plan tabanı, QBER, asimptotik oran; 10–20° yükseltide taban üstünde mi
 *     K2  Sonlu anahtar: geçişin tamamı tek blok (yükselti maskesiyle), 10 s / 30 s bloklar; ℓ > 0 mı; Monte Carlo sağlamlığı
 *     K3  Fiber → LEO devri ve anahtar havuzu: patlamalı uydu arzı + sürekli fiber arzı, sabit talep; açlık, gereken havuz, anahtar yaşı
 *   Katman 2  Doppler (±23 ppm) ve zaman-frekans
 *     D1  Spektral süzgeç kaybı: dalga boyu kayması, süzgeç genişliği taraması (efemeris telafili / telafisiz)
 *     D2  Zaman kapısı: HAL ClockKalman ile bütün geçiş boyunca izleme ve senkronun kesildiği derin sönümde kıyı (hal/leo_timing_stress.py)
 *     D3  Fiber arayüzü: güvenilir düğümde saat alanları ayrık; saydam geçişte dispersiyon ve 850 nm fiber kaybı
 *   Katman 3  Uçtan uca süreklilik
 *     C1  Çekirdeğin GERÇEK oturumu (SecureMessageSession, olay kipi, decoy): uydu atlamasına 0,1–10 s derin sönüm enjekte edilir
 *         (SatelliteDownlinkChannel alt sınıfı; hopChannels[].channel), dinleme ve gürültü durumlarıyla karşılaştırılır
 *     C2  Sönümün QBER'e etkisi (analitik): blok içindeki sönüm kesrine ve SNR'ye göre; sönüm penceresi atılırsa (karartma)
 *
 * Kanal: Micius yeniden üretiminin "seeing105" senaryosu (docs/REPRODUCTION_MICIUS2017.md; 848,6 nm'de dört ölçülmüş noktada
 * ±3 dB): θ 7,5 µrad, açısal izleme 1,2 µrad, Xinglong Aralık görüşü, 105 µm / 10 m görüş alanı, alıcı optiği 0,16, 1 m açıklık.
 * Kaynak Micius'unki: 100 MHz, μ = 0,8 / 0,1 / 0, p = 0,5 / 0,25 / 0,25, Z/X eşit. İrtifa 500 km.
 * Senaryolar: (A) 848,6 nm, Micius dedektörleri (verim 0,5, 4 × 25 Hz, 2 ns); (B) aynı uydu 1550 nm, çekirdeğin SNSPD profili;
 * (C) 1550 nm, InGaAs profili. 1550 nm senaryoları ölçülmüş bir sistem değildir.
 *
 * Her hipotez için hüküm: HOLDS / FAILS / CONDITIONAL (koşul yazılır). Bütünlük denetimleri (checks[]) aracın doğruluğunu sınar;
 * bir hipotezin FAILS çıkması aracın başarısızlığı değil, bulgudur.
 * Kullanım: node bb84/tools/leo_stress_matrix.js   (Python 3 gerekir; npm test'e dahil değil)
 * Çıktı: bb84/reports/leo_stress_matrix.json, docs/LEO_STRESS_MATRIX.md
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
require("../detector_profile.js");
const core = require("../photonnet_core.js");
const { LeoPassGeometry: LPG, SatelliteDownlinkChannel: SDC, QKDSecurityProof: P, SecureMessageSession: S, QuantumKeyDistribution: Q, NoiseGateMiddleware } = core;

const ROOT = path.resolve(__dirname, "..", "..");
const T0 = Date.now();
const db = (x) => -10 * Math.log10(x);
const h2 = (x) => (x <= 0 || x >= 1 ? 0 : -x * Math.log2(x) - (1 - x) * Math.log2(1 - x));

// ── Ortak model ──
const ALT = 500, RATE = 1e8, EPS = 1e-9, FEC = 1.16, E_D = core.QKD_MISALIGNMENT_E_D;
const SRC = { mu: [0.8, 0.1, 0], p: [0.5, 0.25, 0.25], pZ: 0.5 };
const SEEING = { arcsec: 2.05, cite: "Zhang et al. 2016, arXiv:1601.08114, Table 5 (Xinglong, December 2014 median)" };
const r0FromSeeing = (as) => 0.98 * 500e-9 / (as / 206265);
const turbFor = (r0) => { let lo = 0, hi = 1; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (core.ScintillationModel.friedParameter(500, 90, Math.pow(10, -17 + 4 * m)) > r0) lo = m; else hi = m; } return (lo + hi) / 2; };
const ENV = { turbulenceStrength: turbFor(r0FromSeeing(SEEING.arcsec)), pointingPrecision: 0.7 };
const CH_OPTS = { rxApertureM: 1.0, beamDivergenceRad: 7.5e-6, pointingSigmaRad: 1.2e-6, rxFovRad: 105e-6 / 10, opticsEfficiency: 0.16 };
const ngOf = (id) => new NoiseGateMiddleware(core.listDetectorProfiles().find((x) => x.id === id));
const SCEN = [
  { id: "A", label: "848.6 nm, Micius detectors", nm: 848.6, eff: 0.5, y0: 4 * 25 * 2e-9, y0Day: null, prof: null },
  { id: "B", label: "1550 nm, core SNSPD profile", nm: 1550, eff: 0.8, y0: ngOf("snspd").effectivePhantomProbability(true, true), y0Day: ngOf("snspd").effectivePhantomProbability(false, true), prof: "snspd" },
  { id: "C", label: "1550 nm, core InGaAs profile", nm: 1550, eff: 0.1, y0: ngOf("ingaas").effectivePhantomProbability(true, true), y0Day: ngOf("ingaas").effectivePhantomProbability(false, true), prof: "ingaas" },
];
// Katmanlar arası bağ: D2'nin izlemesi 1 ns'lik kapıya izin verir. Profilin 12,5 ns penceresi (config.json notu: "en kötü durum")
// yerine 1 ns kapı: karanlık + gece arka planı oranı aynı, pencere 12,5 kat dar; verim × D2'deki ortalama kapı içi oran.
const D2 = JSON.parse(execFileSync("python3", ["-m", "hal.leo_timing_stress", "--json"], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 }));
{ const w = core.listDetectorProfiles().find((x) => x.id === "snspd").detectionWindowS, inGate = D2.full_pass["kalman-tuned@1000Hz"].gate.snspd["1000"].mean_in_gate;
  SCEN.splice(2, 0, { id: "B1", label: "1550 nm, core SNSPD profile, 1 ns gate (tracked as in D2)", nm: 1550, eff: 0.8 * inGate, y0: SCEN[1].y0 * 1e-9 / w, y0Day: SCEN[1].y0Day * 1e-9 / w, prof: "snspd", inGate, windowS: w }); }
const chanOf = (sc) => new SDC({ ...CH_OPTS, wavelengthNm: sc.nm });
const passOf = (el) => new LPG({ altitudeKm: ALT, maxElevationDeg: el });

/** Darbe başına beklenen sayımlar (planlayıcının channel() modeli): sınıf k'da tıklama, Z ve X sayımları, X hataları. */
function perPulse(etaEff, y0, eD = E_D) {
  const click = SRC.mu.map((m) => 1 - Math.exp(-m * etaEff));
  const y = click.map((c) => c + (1 - c) * y0), e = click.map((c) => c * eD + (1 - c) * y0 * 0.5);
  const zz = SRC.pZ ** 2, xx = (1 - SRC.pZ) ** 2;
  return { click, sig: SRC.p.reduce((s, pk, k) => s + pk * click[k], 0), noise: SRC.p.reduce((s, pk, k) => s + pk * (1 - click[k]) * y0, 0),
    nZ: SRC.p.map((pk, k) => pk * zz * y[k]), nX: SRC.p.map((pk, k) => pk * xx * y[k]), mX: SRC.p.map((pk, k) => pk * xx * e[k]) };
}
/** Asimptotik GLLP oranı (sinyal sınıfı, gerçek tek-foton verimiyle), darbe başına. */
function asymRate(etaEff, y0) {
  const mu = SRC.mu[0], Y1 = 1 - (1 - y0) * (1 - etaEff), e1 = (y0 * (1 - etaEff) * 0.5 + etaEff * E_D) / Y1;
  const Qm = 1 - (1 - y0) * Math.exp(-mu * etaEff), Em = ((1 - Math.exp(-mu * etaEff)) * E_D + y0 * Math.exp(-mu * etaEff) * 0.5) / Qm;
  return SRC.pZ ** 2 * SRC.p[0] * (mu * Math.exp(-mu) * Y1 * (1 - h2(e1)) - FEC * Qm * h2(Em));
}
const zero = () => ({ nZ: [0, 0, 0], nX: [0, 0, 0], mX: [0, 0, 0] });
const addTo = (acc, pp, N) => { for (const g of ["nZ", "nX", "mX"]) for (let k = 0; k < 3; k++) acc[g][k] += pp[g][k] * N; return acc; };
/** Sayımlardan sonlu anahtar ℓ (çekirdeğin Lim 2014 sınırları; Micius yeniden üretimiyle aynı çağrı). */
function ellOf(c) {
  const n = c.nZ[0] + c.nZ[1] + c.nZ[2], k = c.nX[0] + c.nX[1] + c.nX[2];
  if (!(k > 0) || !(n > 0)) return { ell: 0, n, q: null };
  const q = (c.mX[0] + c.mX[1] + c.mX[2]) / k;
  if (q >= 0.11) return { ell: 0, n, q };
  const dbb = P.decoyBounds({ mu: SRC.mu, p: SRC.p, nZ: c.nZ, nX: c.nX, mX: c.mX, epsSec: EPS });
  return { ell: Math.max(0, P.decoyKeyLength(dbb, FEC * n * h2(q), EPS, EPS).ell), n, q, phiZ: dbb.phiZ };
}
/** Geçiş zaman serisi (dt adımı): yükselti, kanal, darbe başına sayımlar. */
function series(sc, el, dt = 1) {
  const pass = passOf(el), win = pass.visibleWindowS(), ch = chanOf(sc), out = [];
  for (let t = -win.toS; t <= win.toS; t += dt) {
    const st = pass.state(t); if (!st.visible) continue;
    const ln = ch.link(st, ENV), etaEff = ln.eta * sc.eff;
    out.push({ t, el: st.elevationDeg, rangeKm: st.rangeKm, lossDb: ln.lossDb, etaEff, pp: perPulse(etaEff, sc.y0), asym: asymRate(etaEff, sc.y0) });
  }
  return { pass, win, rows: out };
}

// ══ K1: bağlantı bütçesi ══
const PASSES = [75, 45, 25];
const K1 = SCEN.map((sc) => {
  const s = series(sc, 75, 0.5);
  const at = (deg) => { const r = s.rows.find((x) => x.t < 0 && x.el >= deg); return { el: r.el, lossDb: r.lossDb, sigHz: r.pp.sig * RATE, noiseHz: r.pp.noise * RATE,
    snr: r.pp.sig / r.pp.noise, qber: (r.pp.mX[0] + r.pp.mX[1] + r.pp.mX[2]) / (r.pp.nX[0] + r.pp.nX[1] + r.pp.nX[2]), asymBps: Math.max(0, r.asym) * RATE }; };
  const lowest = (pred) => { const r = s.rows.filter((x) => x.t <= 0).find(pred); return r ? r.el : null; };
  const q = (r) => (r.pp.mX[0] + r.pp.mX[1] + r.pp.mX[2]) / (r.pp.nX[0] + r.pp.nX[1] + r.pp.nX[2]);
  return { id: sc.id, label: sc.label, y0: sc.y0, at10: at(10), at15: at(15), at20: at(20), tca: at(74.9),
    elSnr1: lowest((r) => r.pp.sig >= r.pp.noise), elSnr10: lowest((r) => r.pp.sig >= 10 * r.pp.noise), elQber: lowest((r) => q(r) < 0.11), elAsym: lowest((r) => r.asym > 0) };
});

// ══ K2: sonlu anahtar ══
const MASKS = [10, 15, 20, 25, 30, 40];
function passKey(sc, el) {
  const s = series(sc, el, 1);
  const byMask = MASKS.map((m) => { const c = zero(); let dur = 0; for (const r of s.rows) if (r.el >= m) { addTo(c, r.pp, RATE); dur++; }
    const e = ellOf(c); return { mask: m, durationS: dur, nZ: e.n, qX: e.q, ell: e.ell, rateBps: dur ? e.ell / dur : 0 }; });
  const best = byMask.reduce((a, b) => (b.ell > a.ell ? b : a));
  const blocks = (L) => { let pos = 0, tot = 0, asymPos = 0;
    for (let i = 0; i + L <= s.rows.length; i += L) { const c = zero(); let a = 0; for (const r of s.rows.slice(i, i + L)) { addTo(c, r.pp, RATE); a += r.asym; }
      tot++; if (ellOf(c).ell > 0) pos++; if (a > 0) asymPos++; }
    return { blockS: L, blocks: tot, finitePositive: pos, asymPositive: asymPos }; };
  return { el, windowS: s.win.durationS, byMask, best, blocks: [blocks(10), blocks(30), blocks(60)], asymKeyBits: s.rows.reduce((a, r) => a + Math.max(0, r.asym) * RATE, 0) };
}
const K2 = SCEN.map((sc) => ({ id: sc.id, passes: PASSES.map((el) => passKey(sc, el)) }));
// Monte Carlo: en iyi maskede sayımlar Binom (normal yaklaşım, Σ N p (1 − p) varyans) → P(ℓ > 0), ℓ'nin %1'lik dilimi
function rng32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function mcPass(sc, el, mask, trials = 400) {
  const s = series(sc, el, 1), mean = zero(), varc = zero();
  for (const r of s.rows) if (r.el >= mask) for (const g of ["nZ", "nX", "mX"]) for (let k = 0; k < 3; k++) { const p = r.pp[g][k]; mean[g][k] += p * RATE; varc[g][k] += p * (1 - p) * RATE; }
  const r = rng32(0xC0FFEE ^ el ^ (mask << 8)), ells = [];
  const gauss = () => { const u1 = Math.max(1e-300, r()), u2 = r(); return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); };
  for (let i = 0; i < trials; i++) { const c = zero(); for (const g of ["nZ", "nX", "mX"]) for (let k = 0; k < 3; k++) c[g][k] = Math.max(0, Math.round(mean[g][k] + Math.sqrt(varc[g][k]) * gauss()));
    c.mX = c.mX.map((x, k) => Math.min(x, c.nX[k])); ells.push(ellOf(c).ell); }
  ells.sort((a, b) => a - b);
  return { el, mask, trials, positive: ells.filter((x) => x > 0).length, p01: ells[Math.floor(0.01 * trials)], median: ells[trials >> 1], expected: ellOf(mean).ell };
}
const K2mc = SCEN.map((sc, i) => K2[i].passes.filter((p) => p.best.ell > 0).map((p) => mcPass(sc, p.el, p.best.mask)));

// ══ K3: havuz ve devir (senaryo B) ══
const SCHED = { passes: PASSES, startS: 0, note: "assumption: three night passes per day (max elevation 75°, 45°, 25°), one orbit apart, no daytime key (core: daytime free-space QBER exceeds 11 %); Earth rotation not modelled" };
const passPeriod = passOf(75).periodS;
const scB = SCEN[1], k2B = K2[1], k2B1 = K2.find((k) => k.id === "B1");
const fiber = (() => { const km = 60, etaEff = Q.fiberEta(km) * scB.eff, y0 = ngOf("snspd").effectivePhantomProbability(true, false), pp = perPulse(etaEff, y0);
  const blockS = 10, c = addTo(zero(), pp, RATE * blockS), e = ellOf(c); return { km, blockS, ell: e.ell, rateBps: e.ell / blockS, qX: e.q }; })();
const dayKey = k2B.passes.reduce((a, p) => a + p.best.ell, 0), dStar = dayKey / 86400;
// Havuz: geçiş sonunda ℓ yatırılır (PA bütün geçiş bloğundan sonra), her saniye D bit FIFO çekilir. cap: havuz kapasitesi;
// taşan anahtarın EN ESKİSİ atılır (anahtar yaşı politikasıyla uyumlu). İlk gün ısınmadır, ölçüm 2.–7. günler.
function poolSim(D, cap = Infinity, days = 7) {
  const dep = [];
  for (let d = 0; d < days; d++) k2B.passes.forEach((p, i) => { if (p.best.ell > 0) dep.push([d * 86400 + i * passPeriod + p.best.durationS / 2, p.best.ell]); });
  dep.sort((a, b) => a[0] - b[0]);
  const fifo = []; let pool = 0, di = 0, unmet = 0, unmetS = 0, maxPool = 0, maxAge = 0, served = 0, dropped = 0;
  for (let t = 0; t < days * 86400; t++) {
    while (di < dep.length && dep[di][0] <= t) { fifo.push([dep[di][0], dep[di][1]]); pool += dep[di][1]; di++;
      while (pool > cap) { const o = fifo[0], x = Math.min(o[1], pool - cap); o[1] -= x; pool -= x; dropped += x; if (o[1] <= 1e-9) fifo.shift(); } }
    maxPool = Math.max(maxPool, pool);
    let need = D; if (t >= 86400 && pool < need - 1e-9) { unmet += need - pool; unmetS++; }
    while (need > 1e-12 && fifo.length) { const o = fifo[0], take = Math.min(o[1], need); o[1] -= take; need -= take; pool -= take; if (t >= 86400) { maxAge = Math.max(maxAge, t - o[0]); served += take; } if (o[1] <= 1e-9) fifo.shift(); }
  }
  const span = (days - 1) * 86400;
  return { demandBps: D, cap, starvedFraction: unmetS / span, unmetBits: unmet, servedFraction: Math.min(1, served / (D * span)), maxPoolBits: maxPool, maxKeyAgeH: maxAge / 3600, droppedBits: dropped };
}
// En küçük kapasite (açlıksız): ikiye bölme; D > D* ise hiçbir kapasite yetmez (sınırsız havuzla açlık oranı raporlanır)
function minCap(D) {
  if (poolSim(D).starvedFraction > 0) return null;
  let lo = 0, hi = 2 * dayKey; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (poolSim(D, m).starvedFraction > 0) lo = m; else hi = m; } return hi;
}
const depTimes = k2B.passes.map((p, i) => (p.best.ell > 0 ? i * passPeriod + p.best.durationS / 2 : null)).filter((x) => x != null);
const gapS = Math.max(...depTimes.map((t, i) => (i + 1 < depTimes.length ? depTimes[i + 1] - t : 86400 + depTimes[0] - t))); // en uzun yatırma arası
const K3 = { fiber, dayKeyBits: dayKey, dStarBps: dStar, dayKeyBitsB1: k2B1.passes.reduce((a, p) => a + p.best.ell, 0), schedule: SCHED, periodS: passPeriod,
  gapH: gapS / 3600, runs: [0.25, 0.5, 0.9, 1.1, 2].map((m) => { const D = m * dStar, c = minCap(D);
    return { multiple: m, minCapBits: c, analyticCapBits: D * gapS, ...(c != null ? poolSim(D, c) : poolSim(D)) }; }) };

// ══ D1: spektral süzgeç ══
const D1 = (() => {
  const p = passOf(75), w = p.visibleWindowS(); let ppm = 0;
  for (let t = -w.toS; t <= w.toS; t += 0.5) ppm = Math.max(ppm, Math.abs(p.state(t).dopplerPpm));
  const pulsePs = 100, dnu = 0.441 / (pulsePs * 1e-12); // dönüşüm sınırlı Gauss darbe (varsayım)
  const FILTERS_NM = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 3];
  const ephErrMS = 1; // efemeris telafisinden sonra kalan mesafe-hızı hatası (varsayım)
  const rows = [848.6, 1550].map((nm) => { const srcNm = nm * nm * 1e-9 * dnu / 299792458, shiftNm = nm * ppm * 1e-6, residNm = nm * ephErrMS / 299792458;
    const T = (B, d) => B / Math.sqrt(B * B + srcNm * srcNm) * Math.exp(-4 * Math.LN2 * d * d / (B * B + srcNm * srcNm));
    const filt = FILTERS_NM.map((B) => ({ fwhmNm: B, penaltyDb: db(T(B, shiftNm) / T(B, 0)), compensatedPenaltyDb: db(T(B, residNm) / T(B, 0)), passbandDb: db(T(B, 0)) }));
    let lo = 1e-4, hi = 10; for (let i = 0; i < 80; i++) { const m = Math.sqrt(lo * hi); if (db(T(m, shiftNm) / T(m, 0)) > 0.1) lo = m; else hi = m; }
    return { nm, sourceFwhmPm: 1e3 * srcNm, shiftPm: 1e3 * shiftNm, residualPm: 1e3 * residNm, minFilterFor01dBNm: hi, filters: filt }; });
  return { maxDopplerPpm: ppm, pulseFwhmPs: pulsePs, ephemerisRangeRateErrorMS: ephErrMS, rows };
})();


// ══ D3: fiber arayüzü ══
const D3 = (() => { const srcNm = D1.rows[1].sourceFwhmPm / 1e3, Dps = 17, L = 60, broad = Dps * srcNm * L, sig = 100 / 2.3548;
  return { trustedNode: "Trusted node: each segment terminates its own quantum signal; the core evaluates the free-space hop and each fiber hop with separate contexts (_fsContext / _fiberContext), so no clock is shared across the node",
    passthrough1550: { dispersionPsPerNmKm: Dps, fiberKm: L, broadeningPs: broad, sigmaBeforePs: sig, sigmaAfterPs: Math.hypot(sig, broad / 2.3548) },
    passthrough850: { lossDbPerKm: core.WL[850].loss, lossDb60: core.WL[850].loss * L } }; })();

// ══ C1: çekirdek oturumu, derin sönüm enjeksiyonu ══
class FadedChannel extends SDC {
  constructor(o, fade) { super(o); this.fade = fade; this.fadedCalls = 0; }
  link(st, env) { const r = super.link(st, env); if (this.fade && st.tS >= this.fade[0] && st.tS < this.fade[1]) { this.fadedCalls++; const e = r.eta * 1e-6; return { ...r, eta: e, lossDb: db(e) }; } return r; }
}
const rbFor = (tag) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(tag + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const tAtEl = (pass, el) => { let lo = -pass.visibleWindowS().toS, hi = 0; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (pass.state(m).elevationDeg < el) lo = m; else hi = m; } return hi; };
function runSession(c) {
  const pass = passOf(75), t0 = c.t0 != null ? c.t0 : tAtEl(pass, c.startEl);
  core.setActiveDetectorProfile(c.prof);
  const ch = new FadedChannel({ ...CH_OPTS, wavelengthNm: 1550 }, c.fadeS ? [t0 + 5, t0 + 5 + c.fadeS] : null);
  const hops = [{ kind: "free-space", pass, passTimeS: t0, env: ENV, channel: ch, ...(c.gate ? { gate: c.gate } : {}), ...(c.blackout ? { blackout: c.blackout } : {}) }, ...(c.fiberHops ? Array.from({ length: c.fiberHops }, () => ({ kind: "fiber", km: 60 })) : [])];
  const t = Date.now();
  const r = new S({ msg: "Merhaba Dünya", totalKm: 60 * (c.fiberHops || 0), nHops: hops.length, evesdrop: c.eve ? [0] : false,
    detectorCtx: { isNight: !c.day, freeSpace: false, detectorProfile: c.prof }, entropyBits: rbFor("c1-" + c.id), publicSeed: 17,
    hopChannels: hops, opts: { channelMode: "event", roundPulses: 1e6, maxPulses: c.maxPulses || 1e10, source: { kind: "decoy", ...SRC } } }).run();
  const h = r.hopChecks[0];
  return { ...c, t0, elStart: pass.state(t0).elevationDeg, status: r.status, code: r.code || null, reason: r.reason ? r.reason.slice(0, 220) : null, acqS: r.acquisitionTimeS,
    qTest: h.qTest != null ? h.qTest : null, sifted: h.sifted, dark: h.dark, ell: h.ell != null ? h.ell : null, fadedRounds: ch.fadedCalls, blackoutRounds: h.blackoutRounds != null ? h.blackoutRounds : null,
    wallS: (Date.now() - t) / 1000 };
}
const C1cases = [
  { id: "base", label: "no fade", prof: "snspd", startEl: 40 },
  { id: "f0.1", label: "fade 0.1 s", prof: "snspd", startEl: 40, fadeS: 0.1 },
  { id: "f0.5", label: "fade 0.5 s", prof: "snspd", startEl: 40, fadeS: 0.5 },
  { id: "f2", label: "fade 2 s", prof: "snspd", startEl: 40, fadeS: 2 },
  { id: "cloud10", label: "cloud 10 s", prof: "snspd", startEl: 40, fadeS: 10 },
  { id: "eve", label: "intercept-resend on the satellite hop", prof: "snspd", startEl: 40, eve: true },
  { id: "low", label: "start at 20° elevation, no fade", prof: "snspd", startEl: 20 },
  { id: "low-f2", label: "start at 20° elevation, fade 2 s", prof: "snspd", startEl: 20, fadeS: 2 },
  { id: "hybrid-f2", label: "satellite + 2 × 60 km fiber, fade 2 s", prof: "snspd", startEl: 40, fadeS: 2, fiberHops: 2 },
  { id: "day", label: "daylight (core background), no fade", prof: "snspd", startEl: 40, day: true },
  { id: "ingaas", label: "InGaAs profile, no fade", prof: "ingaas", startEl: 40 },
  // Çekirdek v6.0: düşük yükseltide uzun bulut — seçeneksiz (v5.9 davranışı), karartma, 1 ns kapı
  { id: "c60", label: "start at 15°, cloud 60 s (core ≤ v5.9 behaviour)", prof: "snspd", startEl: 15, fadeS: 60, maxPulses: 2e10 },
  { id: "c60-bo", label: "start at 15°, cloud 60 s, blackout (v6.0)", prof: "snspd", startEl: 15, fadeS: 60, maxPulses: 2e10, blackout: { minChannelEta: 1e-7 } },
  { id: "c60-gate", label: "start at 15°, cloud 60 s, 1 ns gate (v6.0)", prof: "snspd", startEl: 15, fadeS: 60, maxPulses: 2e10, gate: { windowS: 1e-9 } },
];
const C1 = C1cases.map((c) => { const r = runSession(c); console.log(`  C1 ${r.id}: ${r.status} ${r.code || ""} acq ${r.acqS.toFixed(2)} s q ${r.qTest != null ? (100 * r.qTest).toFixed(2) + " %" : "—"} (${r.wallS.toFixed(1)} s)`); return r; });
core.setActiveDetectorProfile("snspd");

// ══ C2: sönümün QBER'e etkisi (analitik) ══
const C2 = (() => { const sc = SCEN[1], pass = passOf(75), ch = chanOf(sc);
  return [40, 20, 10].map((el) => { const st = pass.state(tAtEl(pass, el)), etaEff = ch.link(st, ENV).eta * sc.eff, pp = perPulse(etaEff, sc.y0);
    const qOf = (frac) => (pp.sig * (1 - frac) * E_D + pp.noise * 0.5) / (pp.sig * (1 - frac) + pp.noise);
    let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (qOf(m) < 0.11) lo = m; else hi = m; }
    return { el, snr: pp.sig / pp.noise, qNoFade: qOf(0), qFade10: qOf(0.1), qFade50: qOf(0.5), fadeFractionFor11: hi, qWithBlackout: qOf(0) }; }); })();

// ══ Hüküm tablosu ══
const pct = (x, d = 1) => (x == null ? "—" : `${(100 * x).toFixed(d)} %`);
const f = (x, d = 1) => (x == null ? "—" : Number(x).toFixed(d));
const byId = (id) => C1.find((x) => x.id === id);
const matrix = [];
const V = (id, layer, claim, verdict, evidence) => matrix.push({ id, layer, claim, verdict, evidence });
{ const r = K1.map((k) => `${k.id}: at 10° signal/noise ${f(k.at10.snr, 1)}, QBER ${pct(k.at10.qber)}; at 20° ${f(k.at20.snr, 1)}, ${pct(k.at20.qber)}; QBER < 11 % from ${f(k.elQber)}°`);
  const ok10 = K1.filter((k) => k.at10.snr > 1 && k.at10.qber < 0.11).map((k) => k.id), ok20 = K1.filter((k) => k.at20.snr > 1 && k.at20.qber < 0.11).map((k) => k.id);
  V("K1", 1, "At 10–20° elevation the detection rate stays above the dark-count (+ night background) floor", ok10.length === SCEN.length ? "HOLDS" : ok20.length ? "CONDITIONAL" : "FAILS",
    `holds at 10° for [${ok10.join(", ")}], at 20° for [${ok20.join(", ")}] · ${r.join(" · ")}`); }
{ const rows = K2.map((k) => `${k.id}: ` + k.passes.map((p) => `${p.el}° pass ℓ = ${p.best.ell.toLocaleString("en-US")} (mask ${p.best.mask}°)`).join(", "));
  const allPos = K2.filter((k) => k.passes.every((p) => p.best.ell > 0)).map((k) => k.id), somePos = K2.filter((k) => k.passes.some((p) => p.best.ell > 0)).map((k) => k.id);
  V("K2", 1, "Finite-size effects on one pass do not drive the secret key to zero", allPos.length === SCEN.length ? "HOLDS" : somePos.length ? "CONDITIONAL" : "FAILS",
    `every pass positive for [${allPos.join(", ")}], some pass for [${somePos.join(", ")}] · ${rows.join(" · ")}`); }
{ const ok = K3.runs.filter((r) => r.minCapBits != null), bad = K3.runs.filter((r) => r.minCapBits == null), top = ok[ok.length - 1];
  V("K3", 1, "Handing the application over from continuous fiber supply to bursty LEO supply causes no key-pool starvation", "CONDITIONAL",
    `no starvation for demand ≤ ${top.multiple} × D* (D* = daily satellite key / 86400 s = ${f(K3.dStarBps, 2)} b/s) if the pool holds ${Math.round(top.minCapBits).toLocaleString("en-US")} bits (≈ D × ${f(K3.gapH)} h longest gap; keys wait up to ${f(top.maxKeyAgeH)} h); starvation ${bad.map((r) => `${pct(r.starvedFraction)} of the time at ${r.multiple} × D*`).join(", ")}; fiber hop supplies ${f(K3.fiber.rateBps / 1e3, 1)} kb/s, so the satellite segment is the bottleneck; with the 1 ns gate (B1) D* = ${f(K3.dayKeyBitsB1 / 86400, 2)} b/s`); }
{ const r = D1.rows.map((x) => `${x.nm} nm: shift ±${f(x.shiftPm)} pm, penalty ≤ 0.1 dB for filters ≥ ${f(x.minFilterFor01dBNm * 1e3, 0)} pm FWHM without compensation`);
  V("D1", 2, "A ±23 ppm Doppler shift stays inside narrow background filters", "CONDITIONAL", `${r.join(" · ")}; with ephemeris compensation (±${D1.ephemerisRangeRateErrorMS} m/s) the penalty is below 0.01 dB for every filter tested`); }
{ const fp = D2.full_pass, ta = D2.fades.filter((x) => x.t_fade_s === 0);
  const coast = (m, d) => ta.find((x) => x.method === m && x.duration_s === d).coast_error_ps;
  V("D2a", 2, "Gate tracking holds the Doppler-driven arrival-time drift over a whole pass", "CONDITIONAL",
    `with a 1 kHz sync channel: HAL default q rms ${f(fp["hal-default@1000Hz"].rms_ps)} ps (max ${f(fp["hal-default@1000Hz"].max_ps, 0)}), dynamics-tuned rms ${f(fp["kalman-tuned@1000Hz"].rms_ps)} ps, ephemeris-aided rms ${f(fp["ephemeris@1000Hz"].rms_ps)} ps; without tracking a 1 ns gate is left after ${f(D2.geometry.untracked_exit_us["1000"], 0)} µs`);
  V("D2b", 2, "Through a 100 ms – 2 s deep fade the gate stays locked (holdover)", "CONDITIONAL",
    `at closest approach (largest delay acceleration ${f(D2.geometry.max_delay_accel_ps_per_s2 / 1e3, 0)} ns/s²) a constant-drift Kalman coasting 0.1 / 0.5 / 2 s is off by ${f(Math.abs(coast("kalman-tuned", 0.1)) / 1e3, 1)} / ${f(Math.abs(coast("kalman-tuned", 0.5)) / 1e3, 1)} / ${f(Math.abs(coast("kalman-tuned", 2)) / 1e3, 0)} ns (gate lost); ephemeris-aided ${f(Math.abs(coast("ephemeris", 0.1)), 0)} / ${f(Math.abs(coast("ephemeris", 0.5)), 0)} / ${f(Math.abs(coast("ephemeris", 2)), 0)} ps; both re-lock on the first sync pulse after the fade`); }
V("D3", 2, "The satellite timing domain does not collide with fiber-side synchronisation", "HOLDS",
  `trusted node: separate timing domains. Transparent pass-through (not modelled in the core) would add ${f(D3.passthrough1550.broadeningPs, 0)} ps dispersion over ${D3.passthrough1550.fiberKm} km at 1550 nm and is impossible at 850 nm (${f(D3.passthrough850.lossDb60, 0)} dB over 60 km)`);
{ const base = byId("base"), fades = ["f0.1", "f0.5", "f2", "cloud10"].map(byId), eve = byId("eve");
  const noFalse = fades.every((r) => r.status === "DELIVERED"), eveCaught = eve.status === "ABORTED";
  V("C1", 3, "A deep fade is not mistaken for eavesdropping: the session rides through it instead of aborting, while an intercept-resend attack is still caught",
    noFalse && eveCaught ? "HOLDS" : "FAILS",
    `night SNSPD from 40°: base ${base.status} (QBER ${pct(base.qTest, 2)}, ${f(base.acqS)} s); ${fades.map((r) => `${r.label} → ${r.status} (QBER ${pct(r.qTest, 2)}, ${f(r.acqS)} s)`).join("; ")}; Eve → ${eve.status} ${eve.code} (QBER ${pct(eve.qTest, 1)} after ${f(eve.acqS, 2)} s)`); }
{ const hy = byId("hybrid-f2"), day = byId("day"), ing = byId("ingaas");
  V("C1b", 3, "Hybrid route (satellite + fiber hops) delivers through a fade", hy.status === "DELIVERED" ? "HOLDS" : "FAILS",
    `${hy.label} → ${hy.status} in ${f(hy.acqS)} s; for contrast, noise is not distinguishable from Eve and aborts fail-closed: daylight → ${day.status} ${day.code || ""} (QBER ${pct(day.qTest, 1)}), InGaAs → ${ing.status} ${ing.code || ""} (QBER ${pct(ing.qTest, 1)})`); }
{ const a = byId("c60"), b = byId("c60-bo"), g = byId("c60-gate");
  V("C2", 3, "A fade cannot push QBER over 11 % by itself", b.status === "DELIVERED" && g.status === "DELIVERED" ? "HOLDS with core v6.0 options" : "FAILS",
    `fades add only noise clicks; at 40° / 20° / 10° (SNR ${C2.map((x) => f(x.snr, 0)).join(" / ")}) QBER reaches 11 % only if ${C2.map((x) => x.qNoFade >= 0.11 ? `— (already ${pct(x.qNoFade)} without a fade)` : pct(x.fadeFractionFor11, 0)).join(" / ")} of the block is faded. ` +
    `In the core: a 60 s cloud on a pass starting at 15° → ${a.status} ${a.code || ""} (QBER ${pct(a.qTest, 1)}) without options (false alarm); with blackout → ${b.status} (QBER ${pct(b.qTest, 2)}, ${b.blackoutRounds} rounds dropped); with the 1 ns gate → ${g.status} (QBER ${pct(g.qTest, 2)})`); }

// ══ Bütünlük denetimleri ══
const checks = [];
const chk = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });
{ const sc = SCEN[1], eta = 1e-3, Np = 1 << 24;
  core.setActiveDetectorProfile("snspd");
  const e = new Q(3).deriveSiftedKeyEvents(Np, 0, false, core.mulberry32(4), { isNight: true, freeSpace: true, detectorProfile: "snspd", channelEta: eta }, rbFor("i1"), { kind: "decoy", ...SRC });
  const pp = perPulse(eta * sc.eff, sc.y0), rows = []; let ok = Math.abs(e.events.etaEff - eta * sc.eff) < 1e-12;
  e.events.perClass.forEach((c, k) => { const exp = c.pulses * (pp.click[k] + (1 - pp.click[k]) * sc.y0), z = (c.nSig + c.nDark - exp) / Math.sqrt(exp); ok = ok && Math.abs(z) < 5; rows.push(`class ${k + 1}: ${c.nSig + c.nDark} vs ${exp.toFixed(0)} (z ${z.toFixed(1)})`); });
  chk("I1 The counting model matches the core's free-space decoy sampler (same η_eff, night background; clicks per class within |z| < 5)", ok, rows.join(" · ")); }
{ const g = D2.geometry, ok = Math.abs(g.max_doppler_ppm - D1.maxDopplerPpm) < 1e-3;
  chk("I2 Doppler from the core's LeoPassGeometry equals the Python timing module's (same pass)", ok, `${D1.maxDopplerPpm.toFixed(4)} vs ${g.max_doppler_ppm.toFixed(4)} ppm`); }
{ const base = byId("base"), cl = byId("cloud10"), f2 = byId("f2");
  // Beklenen sönümlü tur sayısı = süre · hız / tur darbesi. Edinim sönüm süresi kadar UZAMAZ: sönüm geçişin düşük hızlı başındadır,
  // kaybedilen bitler sonradan daha yüksek hızda toplanır; yalnız 0 < artış ≤ sönüm süresi beklenir.
  const want = (r) => Math.round(r.fadeS * RATE / 1e6);
  chk("I3 Fade injection reaches the session: faded rounds equal duration × rate / round size, and the 10 s cloud lengthens acquisition by more than 0 and at most 10 s",
    cl.fadedRounds === want(cl) && f2.fadedRounds === want(f2) && cl.acqS > base.acqS && cl.acqS - base.acqS <= 10,
    `faded rounds: 2 s ${f2.fadedRounds} (expected ${want(f2)}), 10 s ${cl.fadedRounds} (expected ${want(cl)}); acquisition ${f(base.acqS, 2)} → ${f(cl.acqS, 2)} s`); }
{ const a = K2[0].passes[0], ok = a.byMask.every((m) => m.ell >= 0) && K2.every((k) => k.passes.every((p) => p.byMask.every((m, i) => i === 0 || m.durationS <= p.byMask[i - 1].durationS)));
  chk("I4 Finite-key evaluation is well-formed (ℓ ≥ 0; a higher mask never lengthens the block)", ok, `A, 75° pass: ${a.byMask.map((m) => `${m.mask}° ${m.durationS} s ℓ ${m.ell}`).join(", ")}`); }
{ const z = K3.runs.find((r) => r.multiple === 0.9), o = K3.runs.find((r) => r.multiple === 1.1);
  const capOk = K3.runs.filter((r) => r.minCapBits != null).every((r) => Math.abs(r.minCapBits / r.analyticCapBits - 1) < 0.01);
  chk("I5 Pool simulation conserves keys (served ≤ supplied), switches to starvation across D*, and its smallest starvation-free pool equals D × longest gap (±1 %)",
    z.starvedFraction === 0 && o.starvedFraction > 0 && o.servedFraction <= 1 / 1.1 + 1e-3 && capOk,
    `0.9 D*: pool ${Math.round(z.minCapBits)} vs D × gap ${Math.round(z.analyticCapBits)}; 1.1 D*: starved ${pct(o.starvedFraction, 2)}, served ${pct(o.servedFraction, 1)} (≤ ${pct(1 / 1.1, 1)})`); }

const out = { generatedAt: new Date().toISOString(), seconds: 0, model: { altitudeKm: ALT, rateHz: RATE, source: SRC, eps: EPS, fEC: FEC, eD: E_D, env: ENV, seeing: SEEING, channel: CH_OPTS, scenarios: SCEN },
  K1, K2, K2mc, K3, D1, D2, D3, C1, C2, matrix, checks };
out.seconds = (Date.now() - T0) / 1000;
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "leo_stress_matrix.json"), JSON.stringify(out, null, 2));
// ══ Rapor (Markdown) ══
{
  const L = [], n0 = (x) => (x == null ? "—" : Math.round(x).toLocaleString("en-US")), sci = (x) => (x == null ? "—" : x.toExponential(1));
  const tbl = (head, rows) => { L.push(`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`); for (const r of rows) L.push(`| ${r.join(" | ")} |`); L.push(""); };
  L.push("# LEO + fiber stress and validation matrix", "",
    `Generated by \`bb84/tools/leo_stress_matrix.js\` (with \`hal/leo_timing_stress.py\`) on ${out.generatedAt.slice(0, 10)} in ${f(out.seconds, 0)} s. The core is not changed. ` +
    "Each claim gets a verdict: **HOLDS**, **FAILS** or **CONDITIONAL** (the condition is stated). A FAILS or CONDITIONAL verdict is a finding, not a failure of the tool; " +
    "the tool's own correctness is covered by the integrity checks at the end.", "",
    `**Model.** Pass geometry from the core's \`LeoPassGeometry\` (circular orbit, ${ALT} km, spherical Earth, no Earth rotation). Channel: the "seeing105" scenario of the Micius reproduction ` +
    "(docs/REPRODUCTION_MICIUS2017.md; within ±3 dB of the four measured points at 848.6 nm): effective divergence 15 µrad full angle, angular tracking 1.2 µrad, " +
    `Xinglong December seeing ${SEEING.arcsec}″ (${SEEING.cite}), seeing-limited coupling into a 105 µm core at f = 10 m (assumed), receiver optics 0.16, 1 m aperture. ` +
    "Source as Micius: 100 MHz, decoy μ = 0.8 / 0.1 / 0 with p = 0.5 / 0.25 / 0.25, Z and X equally likely; misalignment e_d = 1.5 % (core). " +
    `Finite key: the core's Lim 2014 bounds (\`decoyBounds\` / \`decoyKeyLength\`), ε_sec = ε_cor = 10⁻⁹, f_EC = ${FEC}.`, "",
    "**Scenarios.** " + SCEN.map((x) => `(${x.id}) ${x.label}: efficiency ${f(x.eff, 2)}, noise ${sci(x.y0)} per pulse at night`).join("; ") +
    ". Only (A) is tied to a measured system; the 1550 nm scenarios put the core's detector profiles behind the same satellite and are not measurements.", "");
  L.push("## Verdicts", "");
  tbl(["ID", "Layer", "Claim", "Verdict", "Evidence"], matrix.map((m) => [m.id, m.layer, m.claim, `**${m.verdict}**`, m.evidence]));

  L.push("## Layer 1 — link budget and pass window", "", "### K1 Signal against the noise floor (75° pass, approaching side)", "",
    "Signal and noise are clicks per second (all decoy classes); noise is dark count plus night sky background in the detection window. QBER is the X-basis error rate. " +
    "The asymptotic rate is GLLP with the true single-photon yield (signal class).", "");
  tbl(["Scenario", "Elevation", "Loss (dB)", "Signal (Hz)", "Noise (Hz)", "Signal / noise", "QBER", "Asymptotic key (b/s)"],
    K1.flatMap((k) => [["10°", k.at10], ["15°", k.at15], ["20°", k.at20], ["≈75° (TCA)", k.tca]].map(([lab, a]) => [k.id, lab, f(a.lossDb), n0(a.sigHz), n0(a.noiseHz), f(a.snr), pct(a.qber), n0(a.asymBps)])));
  tbl(["Scenario", "Signal ≥ noise from", "Signal ≥ 10 × noise from", "QBER < 11 % from", "Asymptotic key > 0 from"], K1.map((k) => [k.id, `${f(k.elSnr1)}°`, `${f(k.elSnr10)}°`, `${f(k.elQber)}°`, `${f(k.elAsym)}°`]));
  L.push("The core's SNSPD profile uses the source's full 12.5 ns period as its window (config.json: \"worst case\"). Scenario B1 is the same detector with a 1 ns gate, which needs the timing of D2: " +
    `with the dynamics-tuned Kalman at 1 kHz sync the mean in-gate fraction for 1 ns is ${f(SCEN.find((x) => x.id === "B1").inGate, 4)}. The narrower gate moves the elevation where QBER falls below 11 % from ${f(K1.find((k) => k.id === "B").elQber)}° to ${f(K1.find((k) => k.id === "B1").elQber)}°: ` +
    `layer 2 is what makes the low-elevation part of layer 1 work. Core v6.0 takes this gate on the free-space hop (\`hopChannels[i].gate\`, with the in-gate fraction from the timing layer). ` +
    `InGaAs (C) reaches QBER < 11 % only above ${f(K1.find((k) => k.id === "C").elQber)}°.`, "");
  L.push("### K2 Finite key on one pass", "", "The whole pass is one block above an elevation mask (the mask with the largest ℓ is chosen per pass from the model before the pass). " +
    "Monte Carlo: 400 draws of the nine counts (normal approximation of the binomials) at that mask.", "");
  tbl(["Scenario", "Pass max el.", "Best mask", "Block (s)", "n_Z", "QBER_X", "ℓ (bits)", "Mean rate (b/s)", "Asymptotic bits", "MC: ℓ > 0 / 1 % quantile"],
    K2.flatMap((k, i) => k.passes.map((p) => { const mc = K2mc[i].find((x) => x.el === p.el);
      return [k.id, `${p.el}°`, `${p.best.mask}°`, p.best.durationS, n0(p.best.nZ), pct(p.best.qX, 2), n0(p.best.ell), f(p.best.rateBps, 0), n0(p.asymKeyBits), mc ? `${mc.positive}/${mc.trials} · ${n0(mc.p01)}` : "—"]; })));
  L.push("Short blocks inside a pass: number of blocks with ℓ > 0 against blocks whose asymptotic rate is positive.", "");
  tbl(["Scenario", "Pass", "10 s blocks", "30 s blocks", "60 s blocks"], K2.flatMap((k) => k.passes.map((p) => [k.id, `${p.el}°`, ...p.blocks.map((b) => `${b.finitePositive} of ${b.asymPositive} (of ${b.blocks})`)])));
  L.push("Splitting a pass into 10 s blocks loses almost all of the key even where the asymptotic rate is positive: on a LEO pass the block has to be the pass (or most of it).", "");
  L.push("### K3 Handover from fiber to the satellite segment: key pool", "",
    `${SCHED.note}. Orbital period ${f(passPeriod / 60)} min. Scenario B. A trusted-node chain fiber → satellite → fiber delivers end to end at the rate of its slowest segment; ` +
    `a 60 km fiber hop with the same detector supplies ${f(K3.fiber.rateBps / 1e3, 1)} kb/s (10 s blocks), the satellite ${n0(K3.dayKeyBits)} bits per day, so D* = ${f(K3.dStarBps, 2)} b/s ` +
    `(B1: ${f(K3.dayKeyBitsB1 / 86400, 2)} b/s). Key appears at the end of each pass (privacy amplification over the whole pass); the application draws a constant D every second. ` +
    "Smallest pool: bisection over the capacity, oldest keys dropped on overflow; days 2–7 measured.", "");
  tbl(["Demand", "b/s", "Smallest pool without starvation (bits)", "D × longest gap (bits)", "Oldest key served (h)", "Time starved", "Demand served"],
    K3.runs.map((r) => [`${r.multiple} × D*`, f(r.demandBps, 2), r.minCapBits == null ? "none (supply < demand)" : n0(r.minCapBits), n0(r.analyticCapBits), f(r.maxKeyAgeH), pct(r.starvedFraction, 1), pct(r.servedFraction, 1)]));
  L.push(`Continuity across the handover is an inventory problem: below D* a pool of D × ${f(K3.gapH)} h (the night-to-night gap) removes starvation, and the keys then wait about that long, ` +
    "which a key-age policy has to allow. Above D* no pool helps. The ETSI 014 server takes keys while running (`--keystore-inbox`) and can expire unused keys (`--key-max-age-s`, " +
    "age counted from `producedAtMs`); `bb84/kme_key_age_test.js` feeds the real `KMEKeyStore` with these passes for 7 days: at 0.9 × D* no request is refused with a 24 h lifetime, but 43 % are refused " +
    "with 12 h, because keys expire before the night-to-night gap ends. `--max-key-count` caps the pool (oldest dropped), and `bb84/session_kme_bridge.js` hands a delivered pass's spare key to the inbox " +
    "(`bb84/kme_live_feed_test.js`: an empty KME answering 503 serves the pass's real key with 200 right after the session). What the server does when its pool is empty and while keys arrive under " +
    "concurrent requests (HTTP 503, no empty or duplicate keys) is tested in `bb84/buffer_starvation_test.js`.", "");

  L.push("## Layer 2 — Doppler and time-frequency synchronisation", "", "### D1 Spectral filter", "",
    `Largest Doppler on the 75° pass: ±${f(D1.maxDopplerPpm, 2)} ppm. Source: transform-limited Gaussian pulse of ${D1.pulseFwhmPs} ps FWHM (assumed). ` +
    `Filter: Gaussian passband; penalty = loss at the largest shift relative to the centred filter. Compensated: residual range-rate error ±${D1.ephemerisRangeRateErrorMS} m/s after ephemeris pre-tuning (assumed).`, "");
  tbl(["Filter FWHM", ...D1.rows.flatMap((r) => [`${r.nm} nm: penalty (dB)`, `${r.nm} nm: compensated (dB)`])],
    D1.rows[0].filters.map((x, i) => [`${f(x.fwhmNm * 1e3, 0)} pm`, ...D1.rows.flatMap((r) => [f(r.filters[i].penaltyDb, 3), f(r.filters[i].compensatedPenaltyDb, 4)])]));
  L.push(D1.rows.map((r) => `${r.nm} nm: source ${f(r.sourceFwhmPm)} pm, shift ±${f(r.shiftPm)} pm, ≤ 0.1 dB without compensation for filters ≥ ${f(r.minFilterFor01dBNm * 1e3, 0)} pm.`).join(" ") +
    " Daytime filters narrower than this need the filter (or the source) tuned along the pass from the ephemeris; the shift is predictable, so this is a solved engineering step, not a physical limit.", "");
  const g = D2.geometry;
  L.push("### D2 Time gate", "", `Arrival time drifts at up to ${f(g.max_delay_rate_ps_per_s / 1e6, 2)} µs/s (${f(g.max_doppler_ppm, 2)} ppm) and accelerates at up to ${f(g.max_delay_accel_ps_per_s2 / 1e3, 0)} ns/s² at closest approach. ` +
    `Without tracking a gate of 0.2 / 0.5 / 1 / 2 ns is left after ${["200", "500", "1000", "2000"].map((w) => f(g.untracked_exit_us[w], 0)).join(" / ")} µs; a constant-drift model alone drifts out of a 1 ns gate after ${f(g.linear_hold_ms["1000"], 0)} ms. ` +
    `Trackers: HAL ClockKalman with its default q (${sci(g.q_per_ps["hal-default"])} /ps, tuned for millisecond acquisitions), the same filter with q from the pass dynamics (${sci(g.q_per_ps["kalman-tuned"])} /ps), ` +
    `and ephemeris-aided (orbit prediction with a +${D2.assumptions.ephemeris_error.altitude_m} m / +${D2.assumptions.ephemeris_error.max_elevation_deg}° error, Kalman on the residual). Sync channel jitter ${D2.assumptions.sync_sigma_ps} ps; ` +
    `error is the prediction just before each sync pulse (worst point between updates). In-gate fraction for SNSPD (${D2.assumptions.jitter_ps.snspd} ps jitter, assumed) and a 100 ps pulse.`, "");
  tbl(["Tracker", "Sync", "RMS error (ps)", "Max error (ps)", "In gate 200 ps", "In gate 500 ps", "In gate 1 ns"],
    Object.entries(D2.full_pass).map(([k, v]) => [v.method, k.includes("TCA") ? "10 kHz (TCA ± 30 s)" : `${v.sync_hz} Hz`, f(v.rms_ps), f(v.max_ps, 0), ...["200", "500", "1000"].map((w) => pct(v.gate.snspd[w].mean_in_gate, 2))]));
  L.push("Deep fade: the sync channel is lost for the fade duration and the tracker coasts on its prediction (1 kHz sync).", "");
  tbl(["Fade at", "Duration", "Tracker", "Error at fade end", "In 1 ns gate at fade end", "Error after first sync"],
    D2.fades.map((x) => [x.t_fade_s === 0 ? "TCA" : `${x.t_fade_s} s`, `${x.duration_s} s`, x.method, Math.abs(x.coast_error_ps) >= 1000 ? `${f(x.coast_error_ps / 1e3, 1)} ns` : `${f(x.coast_error_ps, 0)} ps`,
      pct(x.in_gate_at_end.snspd["1000"], 1), `${f(x.error_after_first_sync_ps, 1)} ps`]));
  L.push("Holdover through a fade needs the orbit's prediction: a Kalman filter that only knows offset and drift is already outside a 1 ns gate after a 0.1 s fade, at closest approach and at −200 s alike. All trackers re-lock on the first sync pulse after the fade (the frame-marked sync has no integer ambiguity). " +
    "In the HAL, `correlate_tracked` already discards clicks in sync gaps (`max_sync_gap_ps`, blackout), so photons that arrive while the tracker is coasting do not enter the key. The ephemeris-aided tracker is the HAL's production path: `ClockKalman(..., feedforward=…)` / " +
    "`correlate_tracked(..., ephemeris=…)` with `q_for_delay_accel()` (`hal/test_leo_holdover.py`).", "");
  L.push("### D3 Fiber interface", "", `${D3.trustedNode}. A transparent optical hand-off (not modelled in the core) would carry the satellite's Doppler-shifted timing into the fiber receiver, ` +
    `which then needs the satellite's sync; dispersion adds ${f(D3.passthrough1550.broadeningPs, 0)} ps over ${D3.passthrough1550.fiberKm} km at 1550 nm (pulse σ ${f(D3.passthrough1550.sigmaBeforePs)} → ${f(D3.passthrough1550.sigmaAfterPs)} ps). ` +
    `At 850 nm a fiber hand-off is not possible (${f(D3.passthrough850.lossDbPerKm, 1)} dB/km in the core's table, ${f(D3.passthrough850.lossDb60, 0)} dB over 60 km).`, "");

  L.push("## Layer 3 — end-to-end continuity", "", "### C1 Deep fade in the core's own session", "",
    "`SecureMessageSession` (event mode, decoy source above, 1550 nm, night unless stated, 75° pass). The fade is injected by a `SatelliteDownlinkChannel` subclass passed as `hopChannels[0].channel`: " +
    "for its duration the transmittance is multiplied by 10⁻⁶, starting 5 s after the session starts. The session aborts only on its normal rules (QBER ≥ 11 %, budgets).", "");
  tbl(["Case", "Start el.", "Status", "Code", "QBER_test", "Acquisition (s)", "Sifted", "Faded rounds", "Rounds dropped (blackout)"],
    C1.map((r) => [r.label, `${f(r.elStart)}°`, r.status, r.code || "", pct(r.qTest, 2), f(r.acqS, 2), n0(r.sifted), r.fadedRounds, r.blackoutRounds == null ? "—" : r.blackoutRounds]));
  L.push("The session keeps accumulating through a fade: the fade costs time, not security. QBER is estimated over clicks, and a fade removes signal clicks while adding only the few dark clicks of its own duration, " +
    "so at night with SNSPDs the QBER does not move. An intercept-resend attack is caught within the first parameter estimation. Noise that is high everywhere (daylight, InGaAs) aborts exactly like an attack: " +
    "by QBER alone noise and eavesdropping cannot be told apart, and the threshold is not relaxed for noise (fail-closed). The 20° start reaches the key only at the 100 s pulse budget. " +
    "A long cloud at low elevation is different: up to core v5.9 its dark clicks filled the block and the session aborted as if eavesdropped; core v6.0's blackout drops those rounds, and a 1 ns gate cuts the noise they add.", "");
  L.push("### C2 When could a fade alone push QBER over 11 %?", "", "Block-average QBER when a fraction of the block is faded (signal lost, noise kept), scenario B:", "");
  tbl(["Elevation", "Signal / noise", "QBER, no fade", "10 % faded", "50 % faded", "Faded fraction for 11 %"],
    C2.map((x) => [`${x.el}°`, f(x.snr), pct(x.qNoFade, 2), pct(x.qFade10, 2), pct(x.qFade50, 2), x.qNoFade >= 0.11 ? "already above" : pct(x.fadeFractionFor11, 0)]));
  L.push("Only where the link is already marginal does a long fade push QBER over the threshold, and then the abort is the correct outcome. Discarding faded windows before parameter estimation " +
    "(as the HAL does for sync gaps) keeps the unfaded QBER; dropping time slots on a criterion independent of bit and basis values is equivalent to loss, which the security proof already allows. " +
    "Core v6.0 does this when asked (`hopChannels[i].blackout`); the C1 table shows the 60 s cloud with and without it.", "");

  L.push("## What this does not show", "",
    "1. Only scenario A is anchored to a measured system, and through one assumed receiver parameter (fiber core). The 1550 nm satellite downlink is a scenario.",
    "2. The pass schedule (three night passes, no daytime key) is an assumption; Earth rotation, weather statistics and station visibility are not modelled.",
    "3. Timing (D2) is a measurement model, not a pulse-level simulation: photon arrival is Gaussian around the true delay; the sync channel is assumed to fade together with the quantum channel.",
    "4. The core's gate option takes the in-gate fraction as an input; the HAL measures it for a model of the timing, not on hardware. The blackout indicator is the model's channel transmittance; a real system derives it from beacon power.",
    "5. The key pool (K3) is an inventory model; the KME test replays its passes through the real key store with a simulated clock, not a live QKD link.",
    "6. Trusted nodes are assumed honest; the end-to-end key is only as secret as every node.", "");
  L.push("## Integrity checks", "");
  for (const c of checks) L.push(`- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
  L.push("", "## Follow-up of the findings", "",
    "1. Done — HAL: ephemeris feed-forward in `ClockKalman` and process noise from the pass dynamics (D2a, D2b; `hal/test_leo_holdover.py`).",
    "2. Done — core v6.0: blackout of free-space rounds below a channel-indicator threshold, before basis reconciliation, and a configurable detection gate for the free-space hop (C2, K1/B1; `bb84/core_v60_freespace_gate_test.js`).",
    "3. Done — KME: unused-key lifetime (`--key-max-age-s`), run-time feeding already existed (`--keystore-inbox`); `bb84/kme_key_age_test.js` drives it with K3's passes.",
    "4. Open — InGaAs remains unsuitable for this downlink (K1, K2: no key on any pass).", "");
  fs.writeFileSync(path.join(ROOT, "docs", "LEO_STRESS_MATRIX.md"), L.join("\n"));
}
module.exports = out;
if (require.main === module) {
  for (const m of matrix) console.log(`[${m.verdict}] ${m.id} ${m.claim}\n    ${m.evidence}`);
  for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
  console.log(`\n${checks.filter((c) => c.ok).length}/${checks.length} denetim geçti (${out.seconds.toFixed(0)} s)`);
  process.exit(checks.every((c) => c.ok) ? 0 : 1);
}
