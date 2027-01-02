#!/usr/bin/env node
"use strict";
/**
 * core_v60_freespace_gate_test.js — çekirdek v6.0 kabul testi: serbest-uzay atlamasında isteğe bağlı algılama kapısı (gate) ve
 * karartma (blackout)
 * ═══════════════════════════════════════════════════════════════════
 * Gerekçe: docs/LEO_STRESS_MATRIX.md. K1: SNSPD profilinin 12,5 ns penceresiyle QBER ancak ~14° üstünde %11'in altına iniyor;
 * 1 ns kapıyla ~6°. C2: sönüm yalnız karanlık tıklama ekler; düşük yükseltide uzun bir bulut bloğu karanlık tıklamayla doldurup
 * QBER'i %11'in üstüne itebilir — dinleme sanılan yanlış iptal. v5.9 sönümlü turları bloğa katıyordu.
 *
 *   G1 Yeni seçenekler verilmezse v5.9 ile bit bit aynı: decoy olay kipinde uydu + 2 fiber hibrit oturum ve deriveSiftedKeyEvents
 *      (decoy ve tek-foton) özetleri (v5.9 çekirdeğinde, 66d3fc03…027c73, kaydedildi).
 *   G2 Kapı (olay kipi): 1 ns kapıda karanlık tıklama oranı NoiseGateMiddleware'in 1 ns olasılığı (gündüz arka planıyla, sınıf
 *      başına |z| < 5) ve gece 12,5 ns'ninkinin 1/12,5'i; inGateFraction 0,9 sinyal tıklamasını 1 − e^(−μ η 0,9) yapar (|z| < 5); kapı = profil penceresi
 *      ve inGateFraction 1 verilirse çıktı seçeneksizle bit bit aynı.
 *   G3 Karartma (oturum): 15°'den başlayan geçişte 60 s'lik bulut (geçirgenlik × 10⁻⁶). v5.9 davranışı (seçenek yok): bulutun
 *      karanlık tıklamaları bloğu doldurur, X-bazı QBER %11'i aşar → QBER_LIMIT (yanlış dinleme alarmı). Karartmayla
 *      (minChannelEta 10⁻⁷): bulut turları atılır (sayı = 60 s / tur süresi), oturum teslim eder, QBER taban düzeyinde.
 *      1 ns kapıyla (karartmasız) aynı bulut da teslim eder.
 *   G4 Güvenlik: kapı + karartma açıkken uydu atlamasında intercept-resend yine yakalanır (QBER ≈ %25, iptal).
 *   G5 Geçersiz seçenekler fail-closed: kapı 0 / NaN / profil penceresinden geniş, inGateFraction 0 / 1,5, minChannelEta 0 / 1,
 *      fiber atlamasında kapı, darbe kipinde kapı, deriveSiftedKey'e kapı bağlamı, gateTerms'te pencereden geniş kapı.
 *   + çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DP = require("./detector_profile.js");
DP.pinDetectorProfile("snspd", "G1–G5 SNSPD ile");
const core = require("./photonnet_core.js");
const { SecureMessageSession: S, LeoPassGeometry: LPG, SatelliteDownlinkChannel: SDC, QuantumKeyDistribution: Q, NoiseGateMiddleware } = core;

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const sha = (o) => crypto.createHash("sha256").update(JSON.stringify(o)).digest("hex");
const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const SRC = { kind: "decoy", mu: [0.8, 0.1, 0], p: [0.5, 0.25, 0.25], pZ: 0.5 };
const CH = { rxApertureM: 1, beamDivergenceRad: 7.5e-6, pointingSigmaRad: 1.2e-6, rxFovRad: 10.5e-6, opticsEfficiency: 0.16 };
const pass = new LPG({ altitudeKm: 500, maxElevationDeg: 75 });
const ctxN = { isNight: true, freeSpace: false, detectorProfile: "snspd" };
const prof = core.listDetectorProfiles().find((x) => x.id === "snspd");

// ══ G1 ══
{
  const r = new S({ msg: "Merhaba Dünya", totalKm: 120, nHops: 3, evesdrop: false, detectorCtx: ctxN, entropyBits: rb("g1a"), publicSeed: 6,
    hopChannels: [{ kind: "free-space", pass, passTimeS: -30, env: { turbulenceStrength: 0.4, pointingPrecision: 0.7 }, channel: new SDC(CH) }, { kind: "fiber", km: 60 }, { kind: "fiber", km: 60 }],
    opts: { channelMode: "event", roundPulses: 1e6, maxPulses: 1e10, source: SRC, ecProtocol: "cascade-1993" } }).run(); // v6.6: özet eski Cascade ile kayıtlı
  const ds = sha({ s: r.status, c: r.code, h: r.hopChecks.map((x) => ({ n: x.n, ell: x.ell, q: x.qTest, s: x.sifted, d: x.dark })), otp: r.otpKeyBits ? r.otpKeyBits.join("") : null, acq: r.acquisitionTimeS });
  const ctxE = { isNight: true, freeSpace: true, detectorProfile: "snspd", channelEta: 1e-3 };
  const e = new Q(3).deriveSiftedKeyEvents(1 << 24, 0, false, core.mulberry32(4), ctxE, rb("g1c"), SRC);
  const e2 = new Q(3).deriveSiftedKeyEvents(1 << 24, 0, false, core.mulberry32(5), ctxE, rb("g1d"));
  const de = sha({ a: e.siftedKeyBits.join(""), b: e.bobKeyBits.join(""), ev: e.events, a2: e2.siftedKeyBits.join(""), d2: e2.darkClickCount });
  chk("G1 Yeni seçenekler verilmezse v5.9 ile bit bit aynı (decoy hibrit oturum, deriveSiftedKeyEvents decoy + tek-foton)",
    ds === "8b505405d5f0b682ec2d1d96e8c4278183b4c162c17d74200ae0407cb7c534cb" && de === "e318372ddbf17b3ca64aa44a44ab4cef99b9c7e386bab14b769568101e2da9e2",
    `oturum ${ds.slice(0, 10)}… (${r.status}, ${r.acquisitionTimeS} s), olaylar ${de.slice(0, 10)}…`);
}

// ══ G2 ══
{
  // Karanlık oranı gündüz arka planıyla sınanır (gece 1 ns'de 2^22 darbede ~1 karanlık tıklama: istatistik zayıf olurdu)
  const ng = new NoiseGateMiddleware(prof), eta = 1e-3, Np = 1 << 22;
  const p1 = ng.effectivePhantomProbability(false, true, 1e-9);
  const p1n = ng.effectivePhantomProbability(true, true, 1e-9), p12 = ng.effectivePhantomProbability(true, true);
  const ctx = (extra) => ({ isNight: false, freeSpace: true, detectorProfile: "snspd", channelEta: eta, ...extra });
  const e = new Q(3).deriveSiftedKeyEvents(Np, 0, false, core.mulberry32(7), ctx({ gateWindowS: 1e-9, gateInFraction: 0.9 }), rb("g2"), SRC);
  const etaEff = eta * prof.efficiency * 0.9;
  let ok = Math.abs(e.events.etaEff - etaEff) < 1e-15;
  const rows = e.events.perClass.map((c, k) => {
    const ps = 1 - Math.exp(-SRC.mu[k] * etaEff), zs = c.nSig ? (c.nSig - c.pulses * ps) / Math.sqrt(c.pulses * ps * (1 - ps)) : 0;
    const nIdle = c.pulses - c.nSig, zd = (c.nDark - nIdle * p1) / Math.sqrt(nIdle * p1 * (1 - p1));
    ok = ok && Math.abs(zs) < 5 && Math.abs(zd) < 5;
    return `sınıf ${k + 1}: sinyal z ${zs.toFixed(1)}, karanlık ${c.nDark} (beklenen ${(nIdle * p1).toFixed(0)}, z ${zd.toFixed(1)})`; });
  const same = sha(new Q(3).deriveSiftedKeyEvents(1 << 20, 0, false, core.mulberry32(9), ctx({ gateWindowS: prof.detectionWindowS, gateInFraction: 1 }), rb("g2s"), SRC))
    === sha(new Q(3).deriveSiftedKeyEvents(1 << 20, 0, false, core.mulberry32(9), ctx({}), rb("g2s"), SRC));
  chk("G2 Kapı: 1 ns'de karanlık tıklama 1 ns olasılığıyla, sinyal inGateFraction 0,9 ile (|z| < 5); 12,5/1 ns oranı ~12,5; kapı = pencere ve 1 → seçeneksizle bit bit aynı",
    ok && Math.abs(p12 / p1n - 12.5) < 0.01 && same, `gündüz, 1 ns: ${rows.join(" · ")} · gece karanlık olasılığı 12,5 ns ${p12.toExponential(3)} / 1 ns ${p1n.toExponential(3)} = ${(p12 / p1n).toFixed(3)} · pencere kapısı aynı: ${same}`);
}

// ══ G3 ══
class FadedChannel extends SDC {
  constructor(o, fade) { super(o); this.fade = fade; }
  link(st, env) { const r = super.link(st, env); if (this.fade && st.tS >= this.fade[0] && st.tS < this.fade[1]) { const e = r.eta * 1e-6; return { ...r, eta: e, lossDb: -10 * Math.log10(e) }; } return r; }
}
const tAtEl = (el) => { let lo = -pass.visibleWindowS().toS, hi = 0; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (pass.state(m).elevationDeg < el) lo = m; else hi = m; } return hi; };
const ENV = { turbulenceStrength: 0.5317, pointingPrecision: 0.7 }; // Xinglong Aralık görüşü (leo_stress_matrix.js ile aynı)
function cloudRun(hopExtra, eve = false, tag = "g3") {
  const t0 = tAtEl(15);
  const ch = new FadedChannel({ ...CH, wavelengthNm: 1550 }, [t0 + 5, t0 + 65]);
  const r = new S({ msg: "Merhaba Dünya", totalKm: 0, nHops: 1, evesdrop: eve ? [0] : false, detectorCtx: ctxN, entropyBits: rb(tag), publicSeed: 3,
    hopChannels: [{ kind: "free-space", pass, passTimeS: t0, env: ENV, channel: ch, ...hopExtra }],
    opts: { channelMode: "event", roundPulses: 1e7, maxPulses: 2e10, source: SRC } }).run();
  return { status: r.status, code: r.code || null, acq: r.acquisitionTimeS, q: r.hopChecks[0].qTest, dark: r.hopChecks[0].dark, bo: r.hopChecks[0].blackoutRounds };
}
const pct = (x) => (x == null ? "—" : `%${(100 * x).toFixed(2)}`);
{
  const v59 = cloudRun({}), bo = cloudRun({ blackout: { minChannelEta: 1e-7 } }), gt = cloudRun({ gate: { windowS: 1e-9 } });
  out.g3 = { v59, blackout: bo, gate: gt };
  chk("G3 Karartma: 15°'de 60 s bulut seçeneksiz QBER_LIMIT ile iptal (yanlış alarm); karartmayla bulut turları atılıyor (600 = 60 s / 0,1 s) ve oturum teslim ediyor; 1 ns kapıyla da teslim",
    v59.status === "ABORTED" && v59.code === "QBER_LIMIT" && v59.q > 0.11 && bo.status === "DELIVERED" && bo.bo === 600 && bo.q < 0.05 && gt.status === "DELIVERED" && gt.q < 0.05,
    `seçeneksiz: ${v59.status} ${v59.code} (QBER ${pct(v59.q)}, karanlık ${v59.dark}, ${v59.acq} s) · karartma: ${bo.status} (QBER ${pct(bo.q)}, atılan tur ${bo.bo}, karanlık ${bo.dark}, ${bo.acq} s) · ` +
    `1 ns kapı: ${gt.status} (QBER ${pct(gt.q)}, karanlık ${gt.dark}, ${gt.acq} s)`);
}

// ══ G4 ══
{
  const ev = cloudRun({ blackout: { minChannelEta: 1e-7 }, gate: { windowS: 1e-9, inGateFraction: 0.98 } }, true, "g4");
  chk("G4 Kapı + karartma açıkken uydu atlamasında intercept-resend yine yakalanıyor (QBER %20–30, iptal)", ev.status === "ABORTED" && ev.q > 0.2 && ev.q < 0.3,
    `${ev.status} ${ev.code} (QBER ${pct(ev.q)}, ${ev.acq} s)`);
}

// ══ G5 ══
{
  const mk = (hop, opts = {}) => () => new S({ msg: "x", totalKm: 0, nHops: 1, evesdrop: false, detectorCtx: ctxN, entropyBits: rb("g5"), publicSeed: 1,
    hopChannels: [hop], opts: { channelMode: "event", source: SRC, ...opts } });
  const fsHop = (extra) => ({ kind: "free-space", pass, passTimeS: 0, env: ENV, ...extra });
  const throws = (f) => { try { f(); return false; } catch (_) { return true; } };
  const ctxE = { isNight: true, freeSpace: true, detectorProfile: "snspd", channelEta: 1e-3 };
  const cases = {
    "kapı 0": throws(mk(fsHop({ gate: { windowS: 0 } }))),
    "kapı NaN": throws(mk(fsHop({ gate: { windowS: NaN } }))),
    "kapı 20 ns > 12,5 ns": throws(mk(fsHop({ gate: { windowS: 2e-8 } }))),
    "inGate 0": throws(mk(fsHop({ gate: { windowS: 1e-9, inGateFraction: 0 } }))),
    "inGate 1,5": throws(mk(fsHop({ gate: { windowS: 1e-9, inGateFraction: 1.5 } }))),
    "minEta 0": throws(mk(fsHop({ blackout: { minChannelEta: 0 } }))),
    "minEta 1": throws(mk(fsHop({ blackout: { minChannelEta: 1 } }))),
    "fiberde kapı": throws(mk({ kind: "fiber", km: 50, gate: { windowS: 1e-9 } })),
    "darbe kipinde kapı": throws(mk(fsHop({ gate: { windowS: 1e-9 } }), { channelMode: "pulse", source: null })),
    "deriveSiftedKey'e kapı": throws(() => new Q(1).deriveSiftedKey(rb("p")(64), 0, false, core.mulberry32(1), { ...ctxE, gateWindowS: 1e-9 })),
    "gateTerms pencereden geniş": throws(() => new Q(1).deriveSiftedKeyEvents(1000, 0, false, core.mulberry32(1), { ...ctxE, gateWindowS: 2e-8 }, rb("q"), SRC)),
  };
  const valid = !throws(mk(fsHop({ gate: { windowS: 1e-9, inGateFraction: 0.95 }, blackout: { minChannelEta: 1e-7 } })));
  chk("G5 Geçersiz seçenekler fail-closed (istisna); geçerli kapı + karartma kabul", Object.values(cases).every(Boolean) && valid,
    Object.entries(cases).map(([k, v]) => `${k}: ${v ? "red" : "KABUL"}`).join(" · ") + ` · geçerli: ${valid ? "kabul" : "RED"}`);
}

const changelog = fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8");
chk("Çekirdek hash'i docs/CORE_CHANGELOG.md'de kayıtlı", changelog.includes(coreSha), coreSha.slice(0, 16) + "…");

out.passed = out.checks.filter((x) => x.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v60_freespace_gate.json"), JSON.stringify(out, null, 2));
for (const x of out.checks) console.log(`${x.ok ? "✓" : "✗"} ${x.name}\n    ${x.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
