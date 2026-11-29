#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * repro_boaron2018.js — yayımlanmış bir QKD deneyinin anahtar hızı–mesafe eğrisini PhotonNet'in modelleriyle
 * yeniden üretir ve sapmayı raporlar.
 *
 * Deney: Boaron ve ark., "Secure quantum key distribution over 421 km of optical fiber", PRL 121, 190502 (2018),
 * arXiv:1807.03222 — Cenevre Üniversitesi + ID Quantique. Girdiler makalenin Table I'inden ve metninden
 * (2,5 GHz, SNSPD verimi %40–60, karanlık sayım 0,1 Hz, 100 ps zaman kutusu, ε_sec = ε_cor = 1e-9).
 *
 * Kullanılan PhotonNet parçaları (çekirdeğe dokunulmaz):
 *   • decoy_state_protocol.js — GYS kanal modeli (kazanç, QBER), Y1 alt / e1 üst sınırı (vakum + zayıf decoy)
 *   • çekirdek QKDSecurityProof.secureKeyLengthWithMu / h2 — sonlu anahtar uzunluğu
 *   • çekirdek SecureMessageSession — darbe darbe simülasyonun bu mesafelerde ne yaptığı
 *
 * Kalibrasyon (açıkça, yalnız 251,7 km noktasından, iki sabit):
 *   K   = RKR / (f · Q_μ1)   — sinyal olasılığı × baz seçimi × sayılmayan kayıplar (makalede sayısal değer yok)
 *   e_d = 251,7 km'deki QBER_Z'yi veren hizalama hatası
 * Diğer dört mesafe tahmindir; sapma bunlar üzerinden okunur.
 *
 * Çıktı: bb84/reports/repro_boaron2018.json (checks[]) ve docs/REPRODUCTION_BOARON2018.md.
 * Kullanım: node bb84/tools/repro_boaron2018.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DP = require("../detector_profile.js");
DP.pinDetectorProfile("snspd", "Boaron 2018: SNSPD");
const core = require("../photonnet_core.js");
const decoy = require("../decoy_state_protocol.js");
const P = core.QKDSecurityProof;

const ROOT = path.resolve(__dirname, "..", "..");
const SOURCE = { cite: "Boaron et al., Phys. Rev. Lett. 121, 190502 (2018); arXiv:1807.03222, Table I", url: "https://arxiv.org/abs/1807.03222" };

// ── Deney parametreleri (makale metni) ──
const EXP = Object.freeze({
  f: 2.5e9,             // kaynak tekrar hızı (Hz)
  etaDet: 0.5,          // "40 to 60%" — orta değer; duyarlılık 0,4 / 0,6
  etaDetRange: [0.4, 0.6],
  dcrHz: 0.1,           // dedektör karanlık sayımı
  binS: 100e-12,        // zaman kutusu
  epsSec: 1e-9, epsCor: 1e-9,
});
// ── Table I, aynen (QBER ve φ_Z kesir olarak) ── *: yalnız iletim süresi (421,1 km)
const TABLE = Object.freeze([
  { km: 251.7, dB: 42.7, mu1: 0.49, mu2: 0.18, block: 8.2e6, hours: 0.20, qberZ: 0.005, phiZ: 0.022, rkr: 12e3, skr: 4.9e3 },
  { km: 302.1, dB: 51.3, mu1: 0.48, mu2: 0.18, block: 8.2e6, hours: 1.17, qberZ: 0.004, phiZ: 0.037, rkr: 1.9e3, skr: 0.79e3 },
  { km: 354.5, dB: 60.6, mu1: 0.35, mu2: 0.15, block: 6.2e6, hours: 14.8, qberZ: 0.007, phiZ: 0.018, rkr: 117, skr: 62 },
  { km: 404.9, dB: 69.3, mu1: 0.35, mu2: 0.15, block: 4.1e5, hours: 6.67, qberZ: 0.010, phiZ: 0.043, rkr: 17, skr: 6.5 },
  { km: 421.1, dB: 71.9, mu1: 0.30, mu2: 0.13, block: 2.0e5, hours: 24.2, qberZ: 0.021, phiZ: 0.128, rkr: 2.3, skr: 0.25, txOnly: { hours: 12.7, rkr: 4.5, skr: 0.49 } },
]);

const FEC = 1.16;         // çekirdeğin varsayılanı; makale yalnız λ_EC'yi (EC'de açıklanan bit) tanımlıyor, sayı vermiyor
const FEC_RANGE = [1.0, 1.3];
const E0 = 0.5;
const BOB_Z = 0.5;        // Bob Z/X seçimi 1/2 (makale): sinyal Z dedektörüne yarı olasılıkla gider, karanlık sayım her zaman
// Z ölçümünde karanlık sayım iki zaman kutusundan birine düşer
const Y0 = -Math.expm1(-2 * EXP.dcrHz * EXP.binS);

const params = (row, etaDet, eD) => ({ Y0, e0: E0, eDetector: eD, eta: Math.pow(10, -row.dB / 10) * etaDet * BOB_Z });
const gain = (mu, prm) => decoy.theoreticalGainAndQber(mu, prm);

/** Bir η_det için tüm eğri. K ve e_d yalnız ilk satırdan (251,7 km) kalibre edilir. */
function curve(etaDet) {
  const r0 = TABLE[0];
  const sig0 = 1 - Math.exp(-r0.mu1 * params(r0, etaDet, 0).eta);            // sinyal kaynaklı tıklama olasılığı
  const Q0 = gain(r0.mu1, params(r0, etaDet, 0)).Q;                          // Q, e_d'den bağımsız
  const eD = (r0.qberZ * Q0 - E0 * Y0) / sig0;                                // E·Q = e0·Y0 + e_d·(1 − e^(−μη))
  const K = r0.rkr / (EXP.f * gain(r0.mu1, params(r0, etaDet, eD)).Q);
  const rows = TABLE.map((r) => {
    const prm = params(r, etaDet, eD);
    const g1 = gain(r.mu1, prm), g2 = gain(r.mu2, prm);
    const rkrPred = K * EXP.f * g1.Q;
    // Asimptotik decoy (vakum + zayıf decoy; Y0 bilinen kabul edilir — tek-decoy protokolüne göre iyimser)
    const Y1L = decoy.estimateY1Lower({ Qmu: g1.Q, Qnu: g2.Q, mu: r.mu1, nu: r.mu2, Y0 });
    const e1U = decoy.estimateE1Upper({ Enu: g2.E, Qnu: g2.Q, nu: r.mu2, Y0, e0: E0, Y1Lower: Y1L });
    const frac1 = (r.mu1 * Math.exp(-r.mu1) * Y1L) / g1.Q;                  // Z bloğundaki tek-foton payı
    const secretFracAsym = Math.max(0, frac1 * (1 - P.h2(e1U)) - FEC * P.h2(g1.E));
    const skrAsymPred = rkrPred * secretFracAsym;
    // Aynı tahmin, modelin e1 üst sınırı yerine makalenin sonlu-boyut faz hatası φ_Z ile
    const skrPhiPred = rkrPred * Math.max(0, frac1 * (1 - P.h2(r.phiZ)) - FEC * P.h2(g1.E));
    // Formül denetimi: ölçülen RKR, QBER_Z, φ_Z, blok boyu + modelin tek-foton payı (frac1) + varsayılan f_EC → çekirdeğin formülü.
    // 421,1 km'de RKR ve SKR ikisi de yalnız-iletim süresinden (aynı taban).
    const n1 = Math.floor(r.block * frac1);
    const rkrBase = r.txOnly ? r.txOnly.rkr : r.rkr;
    const formulaFor = (fec) => P.secureKeyLengthWithMu(n1, r.phiZ, 0, { epsCor: EXP.epsCor, epsPA: EXP.epsSec, realLeakEC: fec * r.block * P.h2(r.qberZ) });
    const proof = formulaFor(FEC);
    const skrFormula = rkrBase * proof.ell / r.block;
    const skrFormulaRange = FEC_RANGE.map((fec) => rkrBase * formulaFor(fec).ell / r.block);
    // Ölçülen QBER'i yalnız karanlık sayımla açıklamak için gereken Y0 ve etkin karanlık sayım oranı (E = (e0·Y0 + e_d·s)/(s + Y0))
    const s = 1 - Math.exp(-r.mu1 * prm.eta);
    const y0Implied = r.qberZ > eD ? s * (r.qberZ - eD) / (E0 - r.qberZ) : null;
    const dcrImpliedHz = y0Implied == null ? null : -Math.log1p(-y0Implied) / (2 * EXP.binS);
    return { km: r.km, dcrImpliedHz, dB: r.dB, eta: prm.eta, Qmu1: g1.Q, qberPred: g1.E, Y1L, e1U, frac1, rkrPred, secretFracAsym, skrAsymPred, skrPhiPred,
      formula: { n1, ell: proof.ell, leakEC: Math.round(proof.leakEC), skr: skrFormula, skrRange: skrFormulaRange } };
  });
  return { etaDet, K, eD, rows };
}

const nominal = curve(EXP.etaDet);
const sens = EXP.etaDetRange.map(curve);

// ── Çekirdek oturumu bu mesafelerde: kendi fiber modeli (WL[1550].loss) ve darbe bütçesi ──
const coreLoss = core.WL[1550].loss;
const maxPulses = core.SecureMessageSession.DEFAULTS.maxPulses;
const rb = (() => { let ctr = 0; return (n) => { const out = []; while (out.length < n) { const b = crypto.createHash("sha256").update(`boaron2018:${ctr++}`).digest(); for (const x of b) for (let i = 7; i >= 0 && out.length < n; i--) out.push((x >> i) & 1); } return out; }; })();
const t0 = Date.now();
const sess = new core.SecureMessageSession({ msg: "Merhaba Dünya", totalKm: TABLE[0].km, nHops: 1, evesdrop: false,
  detectorCtx: { isNight: true, freeSpace: false, detectorProfile: "snspd" }, entropyBits: rb, publicSeed: 1 }).run();
const coreSession = { km: TABLE[0].km, status: sess.status, code: sess.code || null, ms: Date.now() - t0,
  coreDb: coreLoss * TABLE[0].km, expectedDetections: maxPulses * Math.pow(10, -coreLoss * TABLE[0].km / 10) * core.activeDetectorProfile("snspd").efficiency };

// ── v5.6 oturum katmanı: zayıf koherent kaynak + decoy, Lim 2014 sonlu-boyut sınırları (çekirdeğin kendi fonksiyonları) ──
// Her satırda Z bloğu Table I'deki blok boyuna eşit olacak kadar darbe; sayımlar çekirdeğin binom örnekleyicisiyle (olay modu
// ile aynı dağılım). Bilinmeyenler: Alice'in pZ'si (Bob'unki 1/2, burada iki taraf 1/2), sınıf olasılıkları (0,5/0,3/0,2),
// μ3 = 0 (deney tek decoy kullanıyor; Lim sınırı üç yoğunluk ister). e_d = 251,7 km kalibrasyonu.
const V56 = { pZ: 0.5, p: [0.5, 0.3, 0.2], epsSec: EXP.epsSec, epsCor: EXP.epsCor };
const v56Row = (t, i, eT) => {
  const Bn = core.QuantumKeyDistribution._binomial, rng = core.mulberry32(0xb0a5 + i), P2 = core.QKDSecurityProof;
  const etaEff = Math.pow(10, -t.dB / 10) * EXP.etaDet, mu = [t.mu1, t.mu2, 0], eD = nominal.eD;
  const flip = eD + eT - 2 * eD * eT;
  const cls = mu.map((m) => { const sig = 1 - Math.exp(-m * etaEff), Q = sig + Y0 * (1 - sig); return { sig, Q, E: (flip * sig + E0 * Y0 * (1 - sig)) / Q }; });
  const zPerPulse = V56.p.reduce((s, pk, k) => s + pk * V56.pZ * V56.pZ * cls[k].Q, 0);
  const N = Math.round(t.block / zPerPulse);
  const nZ = [], nX = [], mX = [];
  let left = N, pLeft = 1, zErr = 0;
  for (let k = 0; k < 3; k++) {
    const Nk = k === 2 ? left : Bn(left, V56.p[k] / pLeft, rng); left -= Nk; pLeft -= V56.p[k];
    const z = Bn(Nk, V56.pZ * V56.pZ * cls[k].Q, rng), x = Bn(Nk - z, (1 - V56.pZ) ** 2 * cls[k].Q / (1 - V56.pZ * V56.pZ * cls[k].Q), rng);
    nZ.push(z); nX.push(x); mX.push(Bn(x, cls[k].E, rng)); zErr += Bn(z, cls[k].E, rng);
  }
  const nZt = nZ[0] + nZ[1] + nZ[2], qZ = zErr / nZt;
  const db = P2.decoyBounds({ mu, p: V56.p, nZ, nX, mX, epsSec: V56.epsSec });
  const L = P2.decoyKeyLength(db, FEC * nZt * P2.h2(qZ), V56.epsSec, V56.epsCor);
  const T = N / EXP.f;
  return { pulses: N, blockTimeH: T / 3600, nZ: nZt, qZ, phiZ: db.phiZ, sZ1: db.sZ1, ell: L.ell, skr: L.ell / T };
};
// QBER eşlemeli varyant: zaman takibi hatası e_t, μ1 sınıfında ölçülen QBER_Z'yi verecek şekilde satır başına seçilir (parametre kalibrasyonu, kör tahmin değil)
const eTfit = (t) => { const etaEff = Math.pow(10, -t.dB / 10) * EXP.etaDet, sig = 1 - Math.exp(-t.mu1 * etaEff), Q = sig + Y0 * (1 - sig);
  const f = (t.qberZ * Q - E0 * Y0 * (1 - sig)) / sig, eD = nominal.eD; return Math.max(0, (f - eD) / (1 - 2 * eD)); };
const v56Rows = TABLE.map((t, i) => { const e = eTfit(t); return { km: t.km, base: v56Row(t, i, 0), eT: e, matched: v56Row(t, i, e) }; });

// ── Sapma ──
const dev = (pred, meas) => ({ ratio: pred / meas, pct: 100 * (pred / meas - 1), log10: Math.log10(pred / meas) });
const rowsOut = TABLE.map((t, i) => {
  const m = nominal.rows[i];
  const meas = t.txOnly ? { rkr: t.txOnly.rkr, skr: t.txOnly.skr } : { rkr: t.rkr, skr: t.skr };
  return { ...m, measured: { rkr: t.rkr, skr: t.skr, qberZ: t.qberZ, phiZ: t.phiZ, txOnly: t.txOnly || null },
    calibration: i === 0, dev: { rkr: dev(m.rkrPred, meas.rkr), skrAsym: dev(m.skrAsymPred, meas.skr), skrFormula: dev(m.formula.skr, meas.skr), skrPhi: dev(m.skrPhiPred, meas.skr),
      qber: dev(m.qberPred, t.qberZ) },
    coreDbAtKm: coreLoss * t.km,
    sens: sens.map((s) => ({ etaDet: s.etaDet, rkrPred: s.rows[i].rkrPred, qberPred: s.rows[i].qberPred, skrAsymPred: s.rows[i].skrAsymPred })) };
});

// ── Bütünlük denetimleri (doğruluk kapısı değil; sapma sonuçtur) ──
const out = { generatedAt: new Date().toISOString(), source: SOURCE, experiment: EXP, table: TABLE, model: { Y0, e0: E0, fEC: FEC, K: nominal.K, eD: nominal.eD },
  rows: rowsOut, coreSession, coreFiberLossDbPerKm: coreLoss, v56: { settings: V56, rows: v56Rows }, checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); };
const rkrFromBlock = (t) => t.block / (t.hours * 3600);
chk("R1 Table I aktarımı iç tutarlı: SKR < RKR, kayıp 0,16–0,18 dB/km, RKR ≈ blok / blok süresi (±%15; 421,1 km yalnız-iletim değerleri dahil)",
  TABLE.length === 5 && TABLE.every((t) => t.skr < t.rkr && t.dB / t.km >= 0.16 && t.dB / t.km <= 0.18 && Math.abs(rkrFromBlock(t) / t.rkr - 1) < 0.15)
    && Math.abs(TABLE[4].block / (TABLE[4].txOnly.hours * 3600) / TABLE[4].txOnly.rkr - 1) < 0.15,
  TABLE.map((t) => `${t.km} km: ${(t.dB / t.km).toFixed(3)} dB/km, blok/süre ${rkrFromBlock(t).toPrecision(3)} bps (tablo ${t.rkr})`).join(" · "));
chk("R2 Kalibrasyon tutarlılığı: 251,7 km noktası RKR ve QBER_Z'yi aynen veriyor (tanım gereği)",
  Math.abs(rowsOut[0].dev.rkr.pct) < 1e-9 && Math.abs(rowsOut[0].dev.qber.pct) < 1e-6,
  `K = ${nominal.K.toFixed(4)}, e_d = ${(100 * nominal.eD).toFixed(3)} %`);
chk("R3 Bütün tahminler sonlu ve pozitif; RKR tahmini mesafeyle monoton azalıyor",
  rowsOut.every((r) => r.rkrPred > 0 && Number.isFinite(r.skrAsymPred) && r.formula.ell >= 0) && rowsOut.every((r, i) => i === 0 || r.rkrPred < rowsOut[i - 1].rkrPred),
  rowsOut.map((r) => `${r.km}: ${r.rkrPred.toPrecision(3)} bps`).join(" · "));
chk("R4 Çekirdek oturumu 251,7 km'de anahtar üretmeden duruyor (darbe bütçesi; fail-closed)",
  coreSession.status === "ABORTED" && coreSession.code === "KEY_BUDGET",
  `${coreSession.status} ${coreSession.code}; çekirdek fiber kaybı ${coreSession.coreDb.toFixed(1)} dB (deney ${TABLE[0].dB} dB); ${maxPulses.toLocaleString("en-US")} darbede beklenen algılama ≈ ${coreSession.expectedDetections.toFixed(1)}`);
chk("R5 v5.6 oturum katmanı (decoy + Lim 2014) her satırda sonlu bir φ_Z (0 < φ_Z ≤ 0,5) ve ℓ ≥ 0 veriyor",
  v56Rows.every((r) => [r.base, r.matched].every((x) => Number.isFinite(x.phiZ) && x.phiZ > 0 && x.phiZ <= 0.5 && x.ell >= 0)),
  v56Rows.map((r) => `${r.km}: φ_Z ${(100 * r.base.phiZ).toFixed(1)} % / ${(100 * r.matched.phiZ).toFixed(1)} %`).join(" · "));
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "repro_boaron2018.json"), JSON.stringify(out, null, 2));

// ── Markdown ──
const n = (x, p = 3) => (x >= 1e4 ? x.toExponential(2) : Number(x.toPrecision(p)).toString());
const pc = (d) => `${d.pct >= 0 ? "+" : ""}${d.pct.toFixed(0)} %`;
const pct = (x) => `${(100 * x).toFixed(2)} %`;
const imp = rowsOut.filter((r) => r.dcrImpliedHz != null && !r.calibration);
const impLo = Math.min(...imp.map((r) => r.dcrImpliedHz)), impHi = Math.max(...imp.map((r) => r.dcrImpliedHz));
const r421 = rowsOut[4];
let md = `# Reproduction: Boaron et al. 2018 (421 km, University of Geneva + ID Quantique)\n\n` +
  `Generated by \`node bb84/tools/repro_boaron2018.js\` on ${out.generatedAt}. Source: [${SOURCE.cite}](${SOURCE.url}).\n\n` +
  `**What is compared.** The experiment's key rate–distance data (Table I) against PhotonNet's models fed with the experiment's ` +
  `parameters: 2.5 GHz, measured channel loss per distance, SNSPD efficiency ${EXP.etaDet} (paper: 40–60 %), Bob's Z/X choice 1/2, ` +
  `dark count ${EXP.dcrHz} Hz in a ${EXP.binS * 1e12} ps bin (Y0 = ${Y0.toExponential(2)} per pulse), the experiment's μ1/μ2 per distance, ` +
  `ε_sec = ε_cor = 1e-9. The paper defines λ_EC as the bits revealed in error correction but gives no efficiency, so f_EC = ${FEC} ` +
  `is assumed (range ${FEC_RANGE.join("–")} shown where it matters). Simulation software against published measurements; this is not a hardware test.\n\n` +
  `**Calibration.** Two constants come from the 251.7 km row only: K = RKR / (f·Q_μ1) = ${nominal.K.toFixed(4)} (Alice's signal and ` +
  `basis probabilities and losses the model does not include) and the misalignment error e_d = ${pct(nominal.eD)} that reproduces QBER_Z there. ` +
  `The other four rows are extrapolations that hold these two constant. The paper says Alice's basis and intensity probabilities were ` +
  `optimised per distance and does not report them, so the raw-key deviations mix model error with those setting changes.\n\n` +
  `**Protocol gap.** The experiment runs a three-state time-bin protocol with one decoy and its own finite-key proof (Rusca et al.). ` +
  `PhotonNet's decoy layer (\`decoy_state_protocol.js\`) is four-state BB84 with vacuum + weak decoy and takes Y0 as known, which is ` +
  `optimistic. The core session (\`SecureMessageSession\`) has no decoy states at all.\n\n` +
  `**421.1 km.** The paper reports 24.2 h of acquisition in three periods; real-time temporal tracking and phase stabilisation worked only ` +
  `up to about 400 km, so acquisition was interrupted after each error-correction block. Of 39 blocks the 25 "with the best performance" ` +
  `were kept (12.7 h, marked *). Deviations at 421.1 km use the transmission-only values for both RKR and SKR.\n\n` +
  `## Raw key rate and QBER (Z basis)\n\n| Distance (km) | Loss (dB) | RKR measured (bps) | RKR extrapolated | Deviation | QBER_Z measured | QBER_Z predicted |\n|---|---|---|---|---|---|---|\n` +
  rowsOut.map((r) => `| ${r.km}${r.calibration ? " (cal.)" : ""} | ${r.dB} | ${n(r.measured.rkr)}${r.measured.txOnly ? ` (${r.measured.txOnly.rkr}*)` : ""} | ${n(r.rkrPred)} | ${r.calibration ? "—" : pc(r.dev.rkr)} | ${pct(r.measured.qberZ)} | ${pct(r.qberPred)} |`).join("\n") +
  `\n\n**QBER.** With the stated 0.1 Hz dark count the model's QBER barely rises with distance (${pct(rowsOut[0].qberPred)} → ${pct(r421.qberPred)}); ` +
  `the measured QBER rises to ${pct(r421.measured.qberZ)}. If dark counts alone had to close the gap, the effective rate would be ` +
  imp.map((r) => `${r.dcrImpliedHz.toFixed(2)} Hz at ${r.km} km`).join(", ") +
  `, i.e. ${(impLo / EXP.dcrHz).toFixed(0)}–${(impHi / EXP.dcrHz).toFixed(0)} times the stated rate. These values are not monotonic and e_d itself varies between rows ` +
  `(302.1 km measures less than the calibrated e_d), so they are an order of magnitude, not a fitted noise source. The paper names the cause ` +
  `qualitatively: dark counts become significant only above 350 km, and imperfect temporal tracking starts to contribute at long distance; it ` +
  `gives no numbers splitting the QBER into these sources. PhotonNet's model has no tracking-error term.\n\n` +
  `## Secret key rate\n\n` +
  `Three numbers per distance: (A) the full model, asymptotic decoy bound with the model's own phase error e1 (≈ ${pct(rowsOut[0].e1U)}); ` +
  `(B) the same with the paper's finite-size phase error φ_Z in place of e1; (C) the core's finite-key formula (\`secureKeyLengthWithMu\`) fed with the ` +
  `measured RKR, QBER_Z, φ_Z and block size, plus two modelled inputs: the single-photon share of the block (asymptotic decoy estimate) and f_EC. ` +
  `(C) checks the key-length arithmetic, not the physics.\n\n` +
  `| Distance (km) | SKR measured (bps) | (A) full model | Dev. | (B) with paper's φ_Z | Dev. | (C) core formula, f_EC ${FEC} (${FEC_RANGE.join("–")}) | Dev. |\n|---|---|---|---|---|---|---|---|\n` +
  rowsOut.map((r) => `| ${r.km} | ${n(r.measured.skr)}${r.measured.txOnly ? ` (${r.measured.txOnly.skr}*)` : ""} | ${n(r.skrAsymPred)} | ${pc(r.dev.skrAsym)} | ${n(r.skrPhiPred)} | ${pc(r.dev.skrPhi)} | ${n(r.formula.skr)} (${r.formula.skrRange.map((x) => n(x)).join("–")}) | ${pc(r.dev.skrFormula)} |`).join("\n") +
  `\n\n(A) overshoots more with distance because the model's phase error stays near e_d while the experiment's finite-size φ_Z grows to ` +
  `${pct(r421.measured.phiZ)} at 421.1 km, and because the model's QBER is too low there. With φ_Z in place of e1 (B) the four distances up to 404.9 km ` +
  `fall within ${pc(rowsOut[1].dev.skrPhi)} … ${pc(rowsOut[3].dev.skrPhi)}; at 421.1 km (B) still overshoots ${r421.dev.skrPhi.ratio.toFixed(1)}×, because the model's QBER ` +
  `(${pct(r421.qberPred)} against ${pct(r421.measured.qberZ)}) makes the error-correction cost too small. ` +
  `The core formula (C) differs from the paper's Eq. (1) in two small ways: its fixed cost is 2·log2(1/2ε) + log2(2/ε) ≈ 89 bits against ` +
  `6·log2(19/ε) + log2(2/ε) ≈ 236 bits, and it omits the vacuum term s_Z,0; both change the result by less than 0.5 %.\n\n` +
  `## QBER sensitivity to detector efficiency\n\nK and e_d are re-calibrated for each efficiency, so the extrapolated raw key rate does not depend on it; only the QBER does.\n\n` +
  `| Distance (km) | ` + sens.map((s) => `QBER, η = ${s.etaDet}`).join(" | ") + ` |\n|---|` + sens.map(() => "---|").join("") + `\n` +
  rowsOut.map((r) => `| ${r.km} | ` + r.sens.map((s) => pct(s.qberPred)).join(" | ") + ` |`).join("\n") +
  `\n\n## The core session at these distances\n\nThe core's fiber model uses ${coreLoss} dB/km at 1550 nm (standard SMF); the experiment's ultra-low-loss fiber measured ` +
  `${(TABLE[0].dB / TABLE[0].km).toFixed(3)}–${(TABLE[4].dB / TABLE[4].km).toFixed(3)} dB/km with connectors, so the core would put ` +
  `${coreSession.coreDb.toFixed(1)} dB on 251.7 km instead of ${TABLE[0].dB} dB. The session simulates pulse by pulse with a budget of ` +
  `${maxPulses.toLocaleString("en-US")} pulses per link; at 251.7 km that gives about ${coreSession.expectedDetections.toFixed(0)} detections, ` +
  `so the run ends ${coreSession.status} ${coreSession.code}. That is the default session (pulse by pulse, 0.20 dB/km). Since core v5.5 \`channelMode: \"event\"\` ` +
  `and per-link \`lossDb\` reach these distances (\`core_v55_channel_test\` V6), and since v5.6 the source can be decoy (next section).\n\n` +
  `## PhotonNet v5.6 session layer (decoy states, Lim et al. 2014 finite-size bounds)\n\n` +
  `Since core v5.6 the session can model a weak coherent source with three intensities and compute its own finite-size phase-error ` +
  `bound φ_Z. Here the core's sampler and \`QKDSecurityProof.decoyBounds\` / \`decoyKeyLength\` are fed, per row, with as many ` +
  `pulses as it takes to collect the experiment's block size in the Z basis. Unknown settings are assumed: both sides choose Z with ` +
  `probability 1/2 (Bob's 1/2 is stated), class probabilities ${V56.p.join(" / ")}, μ3 = 0 (the experiment uses one decoy; the Lim ` +
  `bound needs three intensities). No raw-key calibration K is used here, so the block time is an independent prediction. The ` +
  `"QBER-matched" columns add a timing-error term e_t chosen per row so that the model's QBER_Z equals the measured one; that is a ` +
  `parameter calibration (model fit), not a blind prediction.\n\n` +
  `| Distance (km) | Block (Z bits) | Block time measured (h) | Block time model (h) | φ_Z paper | φ_Z model | φ_Z QBER-matched (e_t) | SKR measured (bps) | SKR model | SKR QBER-matched |\n|---|---|---|---|---|---|---|---|---|---|\n` +
  v56Rows.map((r, i) => { const t = TABLE[i]; const bt = t.txOnly ? t.txOnly.hours : t.hours; const sm = t.txOnly ? t.txOnly.skr : t.skr;
    return `| ${r.km} | ${n(t.block)} | ${bt}${t.txOnly ? "*" : ""} | ${n(r.base.blockTimeH)} | ${pct(t.phiZ)} | ${pct(r.base.phiZ)} | ${pct(r.matched.phiZ)} (${pct(r.eT)}) | ${n(sm)}${t.txOnly ? "*" : ""} | ${n(r.base.skr)} | ${n(r.matched.skr)} |`; }).join("\n") +
  `\n\nThe model's block time and key rate do not use the 251.7 km calibration of the raw key, so their deviation includes the unknown ` +
  `basis and intensity probabilities and the detector efficiency (0.4–0.6 in the paper).\n\n` +
  `## Not reproduced\n\nToshiba's Fröhlich et al., Optica 4, 163 (2017) (arXiv:1701.07252) was considered. Its main text has no results table and no source repetition rate; ` +
  `the 240 km rates (23.5 and 8.4 bps) are a single point, so no curve can be rebuilt from the paper alone.\n\n` +
  `## Integrity checks\n\n` + out.checks.map((c) => `- ${c.ok ? "pass" : "**fail**"}: ${c.name} — ${c.detail}`).join("\n") + `\n`;
fs.writeFileSync(path.join(ROOT, "docs", "REPRODUCTION_BOARON2018.md"), md);
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
console.log(`\n${out.passed}/${out.total} denetim geçti → bb84/reports/repro_boaron2018.json, docs/REPRODUCTION_BOARON2018.md`);
process.exit(out.passed === out.total ? 0 : 1);
