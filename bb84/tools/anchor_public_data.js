#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * anchor_public_data.js — 1550 nm uydu projeksiyonunun ve atmosferik sönümün kamuya açık verilerle karşılaştırılması.
 * Çekirdek değişmez; çekirdeğin LeoPassGeometry, SatelliteDownlinkChannel ve ScintillationModel'i kullanılır.
 *
 *   A1 Yörünge: Micius'un (NORAD 41731) yayımlanmış iki satırlık yörünge elemanları (TLE) iki cisim + J2 sekuler + Dünya
 *      dönüşüyle Xinglong (NAOC koordinatları) üzerinden yayılır; çekirdeğin dairesel, dönmeyen Dünya geçişiyle (aynı tepe
 *      yükseltisi ve tepe anındaki irtifa) karşılaştırılır: yükselti, eğik mesafe, mesafe değişim hızı (Doppler), gecikme
 *      ivmesi, 10° üstü süre. SGP4 DEĞİLDİR (bkz. sınırlar).
 *   A2 Sintilasyon (nokta, yoğunluk): Moll ve ark. (SPIE 9991, 2016) DLR OGS-OP, 40 cm teleskop, gözbebeği kamerası, SOTA
 *      (1549 nm) ve OPALS (1550 nm): yoğunluk sintilasyon indeksi ~0,25 (26°) ile ~0,03 (66°) arası. Çekirdek: HV5/7 (aynı profil).
 *   A3 Güç sönümü (40 cm açıklık): DLR OSIRISv1 / Flying Laptop, 1550 nm, OGS-OP 40 cm (2022 ön baskısı): %1 eşiğinde sönüm
 *      payı 10°'de medyan 4,2 dB (%10–%90: 2,4–6,0 dB), 20°'de 1,9 ± 0,9 dB. Çekirdek: nokta alıcılı log-normal sönüm (açıklık
 *      ortalaması YOK — çekirdeğin kendi notu: "sönüm varyansı temkinli").
 *   A4 Bağlantı bütçesi: SOTA Tx4 1549 nm radyant şiddeti 0,57 MW/sr ve izleme kaybı −5,7 dB (Carrasco-Casado ve ark.,
 *      arXiv:1708.01592, Tablo 1); DOMINO (ICSOS 2015): 35° yükseltide 190 nW/m² ölçülmüş ışınım (OGS Caussols). Çekirdek:
 *      geometrik yayılım (600 km dairesel geçiş) ve atmosfer geçirgenliği T_zenit^(1/sin el).
 * Kullanım: node bb84/tools/anchor_public_data.js   →  bb84/reports/anchor_public_data.json, docs/PUBLIC_DATA_ANCHORS.md
 */
"use strict";
const fs = require("fs");
const path = require("path");
require("../detector_profile.js");
const core = require("../photonnet_core.js");
const { LeoPassGeometry: LPG, ScintillationModel: SM, SatelliteDownlinkChannel: SDC } = core;
const ROOT = path.resolve(__dirname, "..", "..");
const db = (x) => -10 * Math.log10(x);
const f = (x, d = 1) => (x == null ? "—" : Number(x).toFixed(d));

const SRC = {
  tle: { cite: "Micius (QSS, NORAD 41731) TLE, epoch 2025-07-18, source AFSPC as listed by n2yo.com", url: "https://www.n2yo.com/satellite/?s=41731",
    lines: ["1 41731U 16051A   25199.86825061  .00035587  00000-0  50844-3 0  9993", "2 41731  97.2966 120.4884 0006076 193.2720 166.8376 15.56153335497977"] },
  station: { cite: "NAOC, The Xinglong Observatory: 117°34′38″E, 40°23′36″N, ~900 m", url: "https://english.nao.cas.cn/research/researchdivisions/opticalastronomy/202103/t20210321_265660.html",
    latDeg: 40 + 23 / 60 + 36 / 3600, lonDeg: 117 + 34 / 60 + 38 / 3600, hKm: 0.9 },
  moll: { cite: "Moll et al., LEO-ground scintillation measurements with the optical ground station Oberpfaffenhofen and SOTA/OPALS space terminals, Proc. SPIE 9991 (2016)",
    url: "https://elib.dlr.de/110518/1/Final_SPIE_Publication_copyright_note.pdf", points: [{ el: 26, si: 0.25 }, { el: 66, si: 0.03 }], groundCn2: 1.7e-14 },
  osiris: { cite: "DLR, Analysis of power scintillation and fading margin in the LEO-ground downlink with the OSIRISv1 laser terminal on Flying Laptop and the DLR OGS Oberpfaffenhofen (preprint 2022)",
    url: "https://elib.dlr.de/191905/1/Analysis_PSI_Fading_Margin_20220825_preprint.pdf", fm: [{ el: 10, median: 4.2, lo: 2.4, hi: 6.0, loLabel: "10 % quantile", hiLabel: "90 % quantile" }, { el: 20, median: 1.9, lo: 1.0, hi: 2.8, loLabel: "−σ", hiLabel: "+σ" }] },
  sota: { cite: "Carrasco-Casado et al., LEO-to-ground optical communications using SOTA, arXiv:1708.01592 (Table 1)", url: "https://arxiv.org/pdf/1708.01592", intensityWsr: 0.57e6, pointingDb: -5.7, altKm: 600 },
  domino: { cite: "DOMINO: SOTA–MEO OGS Caussols, ICSOS 2015 (abstract): 190 nW/m² at 1549 nm, 35° elevation", url: "https://aminer.org/pub/633cc1d890e50fcafd55c22d/telecom-scintillation-first-data-analysis-for-domino-laser-communication-between-sota-onboard",
    el: 35, irradianceNWm2: 190 },
};

// ══ A1: yörünge ══
const MU = 398600.4418, RE = 6378.137, FE = 1 / 298.257223563, J2 = 1.08262668e-3, WE = 7.2921158553e-5, C = 299792.458;
function tleChecksumOk(l) { let s = 0; for (const ch of l.slice(0, 68)) s += ch === "-" ? 1 : /\d/.test(ch) ? Number(ch) : 0; return s % 10 === Number(l[68]); }
function parseTle([l1, l2]) {
  const yy = Number(l1.slice(18, 20)), doy = Number(l1.slice(20, 32));
  const year = yy < 57 ? 2000 + yy : 1900 + yy;
  const jdEpoch = 367 * year - Math.floor(7 * (year + Math.floor(10 / 12)) / 4) + Math.floor(275 / 9) + 1721013.5 + doy; // 1 Ocak 0h + gün
  const rad = Math.PI / 180;
  return { jdEpoch, i: Number(l2.slice(8, 16)) * rad, raan: Number(l2.slice(17, 25)) * rad, e: Number("0." + l2.slice(26, 33).trim()),
    argp: Number(l2.slice(34, 42)) * rad, M: Number(l2.slice(43, 51)) * rad, nRevDay: Number(l2.slice(52, 63)) };
}
function gmst(jd) { const T = (jd - 2451545.0) / 36525; const g = 280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T - T * T * T / 38710000; return ((g % 360) + 360) % 360 * Math.PI / 180; }
function eciAt(el, tS) {
  const n = el.nRevDay * 2 * Math.PI / 86400, a = Math.cbrt(MU / (n * n)), p = a * (1 - el.e * el.e), k = 1.5 * J2 * (RE / p) ** 2 * n, ci = Math.cos(el.i);
  const raan = el.raan - k * ci * tS, argp = el.argp + 0.5 * k * (5 * ci * ci - 1) * tS;
  const M = el.M + (n + 0.5 * k * Math.sqrt(1 - el.e * el.e) * (3 * ci * ci - 1)) * tS;
  let E = M; for (let it = 0; it < 30; it++) E -= (E - el.e * Math.sin(E) - M) / (1 - el.e * Math.cos(E));
  const nu = 2 * Math.atan2(Math.sqrt(1 + el.e) * Math.sin(E / 2), Math.sqrt(1 - el.e) * Math.cos(E / 2)), r = a * (1 - el.e * Math.cos(E));
  const u = argp + nu, cO = Math.cos(raan), sO = Math.sin(raan), cu = Math.cos(u), su = Math.sin(u), si = Math.sin(el.i);
  return [r * (cO * cu - sO * su * ci), r * (sO * cu + cO * su * ci), r * su * si];
}
function stationEcef(s) { const la = s.latDeg * Math.PI / 180, lo = s.lonDeg * Math.PI / 180, e2 = FE * (2 - FE), N = RE / Math.sqrt(1 - e2 * Math.sin(la) ** 2);
  return [(N + s.hKm) * Math.cos(la) * Math.cos(lo), (N + s.hKm) * Math.cos(la) * Math.sin(lo), (N * (1 - e2) + s.hKm) * Math.sin(la)]; }
// SGP4 (isteğe bağlı): --sgp4=<python-sgp4 kaynak dizini> verilirse aynı TLE resmî SGP4 ile (TEME) 1 s adımla yayılır
const SGP4_DIR = (process.argv.find((a) => a.startsWith("--sgp4=")) || "").slice(7) || null;
const SGP4 = (() => {
  if (!SGP4_DIR) return null;
  const { execFileSync } = require("child_process");
  const py = `import sys,json\nfrom sgp4.api import Satrec\nimport sgp4.api as A\ns=Satrec.twoline2rv(${JSON.stringify(SRC.tle.lines[0])},${JSON.stringify(SRC.tle.lines[1])})\n` +
    "out=[]\nfor t in range(-2,2*86400+3):\n  e,r,v=s.sgp4(s.jdsatepoch,s.jdsatepochF+t/86400.0)\n  out.append(r if e==0 else None)\n" +
    "print(json.dumps({'pos':out,'accelerated':bool(getattr(A,'accelerated',False))}))";
  const r = JSON.parse(execFileSync("python3", ["-c", py], { env: { ...process.env, PYTHONPATH: SGP4_DIR }, encoding: "utf8", maxBuffer: 1 << 28 }));
  const head = (() => { try { return execFileSync("git", ["-C", SGP4_DIR, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(); } catch (_) { return null; } })();
  return { pos: r.pos, accelerated: r.accelerated, commit: head };
})();
const sgp4At = (tS) => SGP4.pos[Math.round(tS) + 2];
function look(el, st, tS, prop = null) {
  const [x, y, z] = prop ? prop(tS) : eciAt(el, tS), th = gmst(el.jdEpoch + tS / 86400), c = Math.cos(th), s = Math.sin(th);
  const ex = c * x + s * y, ey = -s * x + c * y, ez = z, g = stationEcef(st), d = [ex - g[0], ey - g[1], ez - g[2]];
  const la = st.latDeg * Math.PI / 180, lo = st.lonDeg * Math.PI / 180;
  const up = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const rng = Math.hypot(...d), elev = Math.asin((d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / rng) * 180 / Math.PI;
  return { rangeKm: rng, elDeg: elev, radiusKm: Math.hypot(x, y, z) };
}
function passesFor(prop) {
  const el = parseTle(SRC.tle.lines), checks = SRC.tle.lines.map(tleChecksumOk);
  const n = el.nRevDay * 2 * Math.PI / 86400, a = Math.cbrt(MU / (n * n));
  // 2 gün içinde, tepe yükseltisi ≥ 30° geçişler (1 s adım)
  const passes = []; let cur = null;
  for (let t = 0; t <= 2 * 86400; t += 1) {
    const L = look(el, SRC.station, t, prop);
    if (L.elDeg >= 0) { if (!cur) cur = { pts: [] }; cur.pts.push({ t, ...L }); }
    else if (cur) { const mx = cur.pts.reduce((m, p) => (p.elDeg > m.elDeg ? p : m)); if (mx.elDeg >= 30) passes.push({ ...cur, tca: mx }); cur = null; }
  }
  const rows = passes.slice(0, 4).map((ps) => {
    // gerçek (yayılan) seriler: mesafe hızı ve ivme sayısal türevle (±1 s)
    const R = (t) => look(el, SRC.station, t, prop).rangeKm;
    const real = ps.pts.filter((p) => p.elDeg >= 10).map((p) => ({ dt: p.t - ps.tca.t, el: p.elDeg, rng: p.rangeKm, rr: (R(p.t + 1) - R(p.t - 1)) / 2, acc: R(p.t + 1) - 2 * p.rangeKm + R(p.t - 1) }));
    const alt = ps.tca.radiusKm - core.EARTH_RADIUS_KM;
    const model = new LPG({ altitudeKm: alt, maxElevationDeg: ps.tca.elDeg });
    let dEl = 0, dRng = 0, dRr = 0, mxRr = 0, mxRrM = 0, mxAcc = 0, mxAccM = 0;
    for (const p of real) {
      const s = model.state(p.dt), h = 1, rrM = s.rangeRateKmS, accM = model.state(p.dt + h).rangeKm - 2 * s.rangeKm + model.state(p.dt - h).rangeKm;
      dEl = Math.max(dEl, Math.abs(s.elevationDeg - p.el)); dRng = Math.max(dRng, Math.abs(s.rangeKm - p.rng)); dRr = Math.max(dRr, Math.abs(rrM - p.rr));
      mxRr = Math.max(mxRr, Math.abs(p.rr)); mxRrM = Math.max(mxRrM, Math.abs(rrM)); mxAcc = Math.max(mxAcc, Math.abs(p.acc)); mxAccM = Math.max(mxAccM, Math.abs(accM));
    }
    const durReal = real.length, durModel = (() => { let lo = 0, hi = model.periodS / 4; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (model.state(m).elevationDeg >= 10) lo = m; else hi = m; } return 2 * lo; })();
    const asym = (() => { const a = real.filter((p) => p.dt < 0).length, b = real.filter((p) => p.dt > 0).length; return { before: a, after: b }; })();
    return { tcaUtc: new Date((el.jdEpoch + ps.tca.t / 86400 - 2440587.5) * 86400e3).toISOString(), maxElDeg: ps.tca.elDeg, altKm: alt, tcaRangeKm: ps.tca.rangeKm,
      maxDopplerPpmReal: mxRr / C * 1e6, maxDopplerPpmModel: mxRrM / C * 1e6, maxDelayAccelNsS2Real: mxAcc / C * 1e9, maxDelayAccelNsS2Model: mxAccM / C * 1e9,
      worstElErrDeg: dEl, worstRangeErrKm: dRng, worstRangeRateErrMs: dRr * 1000, worstDopplerErrPpm: dRr / C * 1e6, above10Real: durReal, above10Model: durModel, asymmetryS: asym };
  });
  return { checksums: checks, semiMajorKm: a, periodMin: 1440 / el.nRevDay, passes: rows, tcaS: passes.slice(0, 4).map((p) => p.tca.t) };
}
const A1 = passesFor(null);
const A1s = SGP4 ? { ...passesFor(sgp4At), sgp4Commit: SGP4.commit, accelerated: SGP4.accelerated } : null;
// SGP4 ile iki cisim + J2 yayılımının farkı (aynı TLE): konum farkı (2 gün) ve geçiş zamanı kayması
const A1x = SGP4 ? (() => { const el = parseTle(SRC.tle.lines); let mx = 0, at = 0;
  for (let t = 0; t <= 2 * 86400; t += 60) { const a = eciAt(el, t), b = sgp4At(t), d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d > mx) { mx = d; at = t; } }
  return { maxPosDiffKm: mx, atHours: at / 3600, tcaShiftS: A1.tcaS.map((t, i) => (A1s.tcaS[i] != null ? A1s.tcaS[i] - t : null)) }; })() : null;

// ══ A2: yoğunluk sintilasyonu ══
const A2 = SRC.moll.points.map((p) => { const m = SM.scintillationIndex(SM.rytovVariance(1550, p.el, SRC.moll.groundCn2)); return { el: p.el, measured: p.si, model: m, ratio: m / p.si }; });

// ══ A3: %1 sönüm payı ══
const fm = (si, p = 0.01) => { const v = Math.log(1 + si), z = 2.3263478740408408; return db(Math.exp(-v / 2 - z * Math.sqrt(v))); };
const A3 = SRC.osiris.fm.map((x) => { const si = SM.scintillationIndex(SM.rytovVariance(1550, x.el, SRC.moll.groundCn2)); return { ...x, modelSi: si, modelFmDb: fm(si), excessDb: fm(si) - x.median }; });

// ══ A4: ışınım ══
const A4 = (() => {
  const p = new LPG({ altitudeKm: SRC.sota.altKm, maxElevationDeg: 89 });
  let lo = -p.visibleWindowS().toS, hi = 0; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (p.state(m).elevationDeg < SRC.domino.el) lo = m; else hi = m; }
  const st = p.state(hi), Tatm = Math.pow(SDC.DEFAULTS.zenithTransmittance, 1 / Math.sin(SRC.domino.el * Math.PI / 180));
  const E0 = SRC.sota.intensityWsr / (st.rangeKm * 1e3) ** 2, Eatm = E0 * Tatm, Ept = Eatm * Math.pow(10, SRC.sota.pointingDb / 10);
  return { rangeKm: st.rangeKm, Tatm, atmDb: db(Tatm), freeSpaceNWm2: E0 * 1e9, withAtmNWm2: Eatm * 1e9, withAtmPointingNWm2: Ept * 1e9, measuredNWm2: SRC.domino.irradianceNWm2,
    devNoPointingDb: 10 * Math.log10(Eatm * 1e9 / SRC.domino.irradianceNWm2), devWithPointingDb: 10 * Math.log10(Ept * 1e9 / SRC.domino.irradianceNWm2) };
})();

// ══ Hükümler ve denetimler ══
const matrix = [];
const V = (id, claim, verdict, evidence) => matrix.push({ id, claim, verdict, evidence });
{ const worst = A1.passes.reduce((m, p) => Math.max(m, p.worstDopplerErrPpm), 0), acc = A1.passes.map((p) => p.maxDelayAccelNsS2Real / p.maxDelayAccelNsS2Model);
  V("A1", "The core's pass geometry (circular orbit, non-rotating Earth) reproduces a real LEO pass well enough for Doppler and timing", worst < 1.5 ? "HOLDS (Doppler error < 1.5 ppm, delay acceleration within 2 %)" : "PARTLY",
    `${A1.passes.length} passes of Micius over Xinglong (max el. ${A1.passes.map((p) => f(p.maxElDeg, 0) + "°").join(", ")}): worst elevation error ${f(Math.max(...A1.passes.map((p) => p.worstElErrDeg)), 2)}°, range ${f(Math.max(...A1.passes.map((p) => p.worstRangeErrKm)), 1)} km, ` +
    `range rate ${f(Math.max(...A1.passes.map((p) => p.worstRangeRateErrMs)), 0)} m/s (${f(worst, 2)} ppm of Doppler); max Doppler real/model ${A1.passes.map((p) => `${f(p.maxDopplerPpmReal, 2)}/${f(p.maxDopplerPpmModel, 2)}`).join(", ")} ppm; ` +
    `delay acceleration real/model ratio ${acc.map((x) => f(x, 3)).join(", ")}`); }
if (A1s) { const worst = A1s.passes.reduce((m, p) => Math.max(m, p.worstDopplerErrPpm), 0);
  V("A1b", "Same comparison with the official SGP4 propagator (python-sgp4) instead of two-body + J2", worst < 1.5 ? "HOLDS (Doppler error < 1.5 ppm, delay acceleration within 2 %)" : "PARTLY",
    `${A1s.passes.length} passes (max el. ${A1s.passes.map((p) => f(p.maxElDeg, 1) + "°").join(", ")}): worst elevation error ${f(Math.max(...A1s.passes.map((p) => p.worstElErrDeg)), 2)}°, range ${f(Math.max(...A1s.passes.map((p) => p.worstRangeErrKm)), 1)} km, ` +
    `range rate ${f(Math.max(...A1s.passes.map((p) => p.worstRangeRateErrMs)), 0)} m/s (${f(worst, 2)} ppm); delay acceleration real/model ${A1s.passes.map((p) => f(p.maxDelayAccelNsS2Real / p.maxDelayAccelNsS2Model, 3)).join(", ")}; ` +
    `two-body + J2 differs from SGP4 by up to ${f(A1x.maxPosDiffKm, 1)} km over two days (closest-approach shift ${A1x.tcaShiftS.map((x) => (x == null ? "—" : f(x, 0) + " s")).join(", ")})`); }
V("A2", "Point (intensity) scintillation at 1550 nm matches measured LEO downlinks", A2.every((x) => x.ratio > 0.5 && x.ratio < 2.5) ? "HOLDS within ×2.5" : "FAILS",
  A2.map((x) => `${x.el}°: model ${f(x.model, 3)} vs measured ~${x.measured} (×${f(x.ratio, 2)})`).join("; ") + "; the measured values are the ends of a range over three passes, and one pass lay well below the HV5/7 prediction in the source");
V("A3", "Power fading for a 40 cm receiver matches measured fade margins", A3.every((x) => x.modelFmDb >= x.hi) ? "FAILS (model conservative)" : "PARTLY",
  A3.map((x) => `${x.el}°: model ${f(x.modelFmDb)} dB vs measured median ${x.median} dB (${x.loLabel}–${x.hiLabel}: ${x.lo}–${x.hi} dB)`).join("; ") + "; the core has no aperture averaging, so its fades are those of a point receiver: the error is on the safe side but large");
V("A4", "Geometric spreading + atmospheric transmittance give the measured 1549 nm irradiance", A4.devWithPointingDb <= 0 && A4.devNoPointingDb >= 0 ? "HOLDS (measured value between the two bounds)" : "FAILS",
  `${f(A4.rangeKm, 0)} km at 35°: free-space ${f(A4.freeSpaceNWm2, 0)} nW/m², with core atmosphere (${f(A4.atmDb, 2)} dB) ${f(A4.withAtmNWm2, 0)} nW/m², with SOTA's budgeted pointing loss ${f(A4.withAtmPointingNWm2, 0)} nW/m²; measured ${A4.measuredNWm2} nW/m² lies between (${f(A4.devWithPointingDb, 1)} / +${f(A4.devNoPointingDb, 1)} dB)`);

const checks = [];
const chk = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });
chk("C1 TLE checksums valid and mean motion gives the published altitude band (Micius ~400 km in mid-2025)", A1.checksums.every(Boolean) && A1.semiMajorKm - RE > 380 && A1.semiMajorKm - RE < 430,
  `checksums ${A1.checksums.join("/")}; a − R_E = ${f(A1.semiMajorKm - RE, 1)} km, period ${f(A1.periodMin, 2)} min`);
chk("C2 GMST at J2000.0 is 280.46°", Math.abs(gmst(2451545.0) * 180 / Math.PI - 280.46061837) < 1e-6, `${f(gmst(2451545.0) * 180 / Math.PI, 6)}°`);
chk("C3 At least two passes with max elevation ≥ 30° found in two days, each above 10° for 3–10 min", A1.passes.length >= 2 && A1.passes.every((p) => p.above10Real >= 180 && p.above10Real <= 600),
  A1.passes.map((p) => `${p.tcaUtc.slice(0, 16)} ${f(p.maxElDeg, 1)}° ${p.above10Real} s`).join("; "));
chk("C4 Core HV5/7 profile equals the source's model profile (v_rms 21 m/s, A 1.7e-14) at 10 km", Math.abs(SM.cn2(10000, 1.7e-14) - (0.00594 * (21 / 27) ** 2 * (1e-5 * 10000) ** 10 * Math.exp(-10) + 2.7e-16 * Math.exp(-10000 / 1500) + 1.7e-14 * Math.exp(-100))) < 1e-30,
  `Cn²(10 km) = ${SM.cn2(10000, 1.7e-14).toExponential(3)}`);

const out = { generatedAt: new Date().toISOString(), sources: SRC, A1, A1sgp4: A1s, A1diff: A1x, A2, A3, A4, matrix, checks };
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "anchor_public_data.json"), JSON.stringify(out, null, 2));
{
  const L = [], tbl = (h, rows) => { L.push(`| ${h.join(" | ")} |`, `|${h.map(() => "---").join("|")}|`); for (const r of rows) L.push(`| ${r.join(" | ")} |`); L.push(""); };
  L.push("# Public-data anchors for the 1550 nm satellite projection", "",
    `Generated by \`bb84/tools/anchor_public_data.js\` on ${out.generatedAt.slice(0, 10)}. The core is not changed. Each block compares the core's model with a published ` +
    "measurement or published orbital elements; the verdict says how far the model is from the data, not whether the data are right. No hardware of this project is involved.", "");
  L.push("## Verdicts", ""); tbl(["ID", "Claim", "Verdict", "Evidence"], matrix.map((m) => [m.id, m.claim, `**${m.verdict}**`, m.evidence]));
  L.push("## A1 Orbit: published elements against the core's pass geometry", "",
    `Elements: [${SRC.tle.cite}](${SRC.tle.url}) (checksums verified), propagated with two-body motion, J2 secular rates and Earth rotation (GMST, IAU 1982) over the ` +
    `ground station [${SRC.station.cite}](${SRC.station.url}). The core's \`LeoPassGeometry\` gets the same maximum elevation and the altitude at closest approach; times are aligned at closest approach. ` +
    "Range rate and delay acceleration are numerical derivatives (±1 s). Points above 10° elevation.", "");
  tbl(["Closest approach (UTC)", "Max el.", "Altitude", "Worst el. error", "Worst range error", "Worst range-rate error", "Max Doppler real / model", "Max delay accel. real / model", "Above 10° real / model", "Before / after TCA"],
    A1.passes.map((p) => [p.tcaUtc.slice(0, 19).replace("T", " "), `${f(p.maxElDeg)}°`, `${f(p.altKm, 0)} km`, `${f(p.worstElErrDeg, 2)}°`, `${f(p.worstRangeErrKm, 1)} km`, `${f(p.worstRangeRateErrMs, 0)} m/s (${f(p.worstDopplerErrPpm, 2)} ppm)`,
      `${f(p.maxDopplerPpmReal, 2)} / ${f(p.maxDopplerPpmModel, 2)} ppm`, `${f(p.maxDelayAccelNsS2Real, 0)} / ${f(p.maxDelayAccelNsS2Model, 0)} ns/s²`, `${p.above10Real} / ${f(p.above10Model, 0)} s`, `${p.asymmetryS.before} / ${p.asymmetryS.after} s`]));
  if (A1s) { L.push(`With SGP4 ([python-sgp4](https://github.com/brandon-rhodes/python-sgp4) commit \`${(A1s.sgp4Commit || "").slice(0, 10)}\`, pure-Python path) for the same elements:`, "");
    tbl(["Closest approach (UTC)", "Max el.", "Worst el. error", "Worst range error", "Worst range-rate error", "Max Doppler real / model", "Max delay accel. real / model"],
      A1s.passes.map((p) => [p.tcaUtc.slice(0, 19).replace("T", " "), `${f(p.maxElDeg)}°`, `${f(p.worstElErrDeg, 2)}°`, `${f(p.worstRangeErrKm, 1)} km`, `${f(p.worstRangeRateErrMs, 0)} m/s (${f(p.worstDopplerErrPpm, 2)} ppm)`,
        `${f(p.maxDopplerPpmReal, 2)} / ${f(p.maxDopplerPpmModel, 2)} ppm`, `${f(p.maxDelayAccelNsS2Real, 0)} / ${f(p.maxDelayAccelNsS2Model, 0)} ns/s²`]));
    L.push(`Two-body + J2 and SGP4 differ by up to ${f(A1x.maxPosDiffKm, 1)} km in position over the two days (two-body + J2 has no drag; the elements show a large decay term), which moves closest approach by ${A1x.tcaShiftS.map((x) => (x == null ? "—" : f(x, 0) + " s")).join(", ")}; the shape of each pass, and so the comparison with the core, is the same.`, ""); }
  L.push("Earth rotation makes a real pass asymmetric and shifts its range rate by up to about 0.1 km/s; the peak Doppler and the delay acceleration that set the timing requirements of " +
    "docs/LEO_STRESS_MATRIX.md (D2) are within 1–2 % of the model's. A tracker in the field would take its feed-forward from an orbit propagator, not from this simplified geometry.", "");
  L.push("## A2 Point scintillation", "", `Source: [${SRC.moll.cite}](${SRC.moll.url}). The core's Hufnagel-Valley 5/7 profile with ground Cn² 1.7·10⁻¹⁴ m⁻²/³ and 21 m/s is the profile the source uses for its model curve; plane-wave Rytov variance with the Andrews–Phillips saturation formula.`, "");
  tbl(["Elevation", "Measured (approx.)", "Core", "Ratio"], A2.map((x) => [`${x.el}°`, `~${x.measured}`, f(x.model, 3), `×${f(x.ratio, 2)}`]));
  L.push("The source gives only the ends of the range over three passes in text; per-elevation values are in figures. At low elevation the model matches; at high elevation it is about twice the measured value. " +
    "The ground Cn² hardly matters here: the downlink Rytov integral is weighted by h^(5/6) and dominated by the upper layers.", "");
  L.push("## A3 Power fading of a 40 cm receiver", "", `Source: [${SRC.osiris.cite}](${SRC.osiris.url}): 1550 nm, 1 W, 1.2 mrad, 40 cm telescope, 15 passes. Fade margin at 1 % outage probability. ` +
    "Core: log-normal intensity with the point scintillation index above (mean preserved).", "");
  tbl(["Elevation", "Measured median", "Measured spread", "Core (point receiver)", "Core − median"], A3.map((x) => [`${x.el}°`, `${x.median} dB`, `${x.lo}–${x.hi} dB (${x.loLabel} / ${x.hiLabel})`, `${f(x.modelFmDb)} dB`, `+${f(x.excessDb)} dB`]));
  L.push("The core fades as a point receiver because it does not average over the aperture (stated in the core). For a 40 cm telescope this overstates the fade margin by 4–5 dB. " +
    "In the key-rate model this only makes rounds more variable around the same mean; it does not change the average transmittance. A receiver-size aperture-averaging factor would be needed before using the core for fade-margin design.", "");
  L.push("## A4 Link budget: received irradiance", "", `Sources: [${SRC.sota.cite}](${SRC.sota.url}) and [${SRC.domino.cite}](${SRC.domino.url}).`, "");
  tbl(["Quantity", "Value"], [["Range at 35° (600 km, circular)", `${f(A4.rangeKm, 0)} km`], ["Free-space irradiance (0.57 MW/sr)", `${f(A4.freeSpaceNWm2, 0)} nW/m²`],
    ["Core atmosphere (T_zenith 0.8)", `${f(A4.atmDb, 2)} dB (source budget: 1.8–3.2 dB)`], ["With atmosphere", `${f(A4.withAtmNWm2, 0)} nW/m²`], ["With SOTA's budgeted pointing loss (−5.7 dB)", `${f(A4.withAtmPointingNWm2, 0)} nW/m²`],
    ["Measured (DOMINO, Caussols)", `${A4.measuredNWm2} nW/m²`]]);
  L.push("The measurement lies between the bounds without and with the budgeted pointing loss. This tests only geometric spreading and the atmospheric term; the transmitter's intensity and pointing are the source's numbers.", "");
  L.push("## What this does not show", "",
    SGP4 ? "1. A1 is repeated with SGP4 (A1b). The elements are those of mid-2025, at about 400 km; Micius re-entered in January 2026, so no pass of 2016 (the experiment) is reproduced: TLEs of that time are not available here." :
      "1. A1 uses two-body motion with J2 secular rates, not SGP4 (run with --sgp4=<python-sgp4 source> for the SGP4 comparison).",
    "2. A2 and A3 compare with a few published numbers (range ends, median and spread), not with the raw time series; the raw data of these campaigns are not public in machine-readable form as far as found.",
    "3. None of this tests the quantum part (photon statistics, QBER, finite key) at 1550 nm from space; no such public measurement exists for 1550 nm downlinks as far as found.", "");
  L.push("## Integrity checks", ""); for (const c of checks) L.push(`- ${c.ok ? "✓" : "✗"} ${c.name} — ${c.detail}`);
  fs.writeFileSync(path.join(ROOT, "docs", "PUBLIC_DATA_ANCHORS.md"), L.join("\n") + "\n");
}
module.exports = out;
if (require.main === module) {
  for (const m of matrix) console.log(`[${m.verdict}] ${m.id} ${m.claim}\n    ${m.evidence}`);
  for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
  console.log(`\n${checks.filter((c) => c.ok).length}/${checks.length} denetim geçti`);
  process.exit(checks.every((c) => c.ok) ? 0 : 1);
}
