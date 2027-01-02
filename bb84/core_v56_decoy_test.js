#!/usr/bin/env node
"use strict";
/**
 * core_v56_decoy_test.js — çekirdek v5.6 kabul testi: zayıf koherent kaynak + üç yoğunluklu decoy oturumda, sonlu-boyut
 * faz hatası sınırı φ_Z (Lim, Curty, Walenta, Xu, Zbinden, PRA 89, 022307 (2014), arXiv:1311.7129)
 * ═══════════════════════════════════════════════════════════════════
 * Gerekçe: Boaron 2018 yeniden üretiminde oturum ideal tek-foton kaynağı varsayıyordu (anahtar hızı iyimser) ve sonlu-boyut
 * φ_Z yalnız makaleden alınabiliyordu; model kendi φ_Z'sini üretemiyordu.
 *
 *   D1 Kaynak verilmezse v5.5 olay modu değişmedi: olay örneklemesi ve 200 km olay oturumunun özeti v5.5 çekirdeğinde
 *      (be44dcd) kaydedilenle aynı. (v5.4 varsayılan yolu core_v55_channel_test V1'de denetlenir.)
 *   D2 Lim sınırlarının öz-tutarlılığı (beklenen sayımlarla): s_Z,1 alt sınırı gerçek tek-foton sayısının altında ve büyük
 *      örneklemde ona yakın (≥ %90); tek-foton hata sınırı e_d'nin üstünde; φ_Z örneklemle azalıyor; küçük örneklemde ℓ = 0.
 *   D3 Decoy oturumu uzun mesafede anahtar teslim ediyor (Boaron 2018 dedektör ve μ değerleri; pZ 0,5; p 0,5/0,3/0,2):
 *      251,7 km ve 421,1 km; e_d < φ_Z < 0,5; darbe başına anahtar ideal tek-foton kaynağınınkinden düşük (decoy bedeli).
 *   D4 Dinleme decoy oturumunda yakalanıyor (X bazı QBER ≥ %11 → QBER_LIMIT); yoğunluk duyurusu kimlik doğrulamada:
 *      BASES_A'daki bir sınıf biti değişince AUTH_FAIL.
 *   D5 Geçersiz kaynak seçenekleri fail-closed: darbe modunda decoy, μ1 ≤ μ2 + μ3, p toplamı ≠ 1, pZ = 1, bilinmeyen tür,
 *      ε = 0 ya da 1.
 *   D6 Sınır kenarları fail-closed (bağımsız gözden geçirme bulguları): γ'nın kök altı negatif / NaN olunca φ_Z = 0,5 ve
 *      ℓ = 0 (NaN değil); gözlenen X hatası sıfırken φ_Z sabit nokta sayesinde anlamlı bir alt değerde kalıyor (≥ 10⁻³).
 *   + çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DP = require("./detector_profile.js");
DP.pinDetectorProfile("snspd", "D1–D5 SNSPD ile");
const core = require("./photonnet_core.js");
const { SecureMessageSession: S, QuantumKeyDistribution: Q, QKDSecurityProof: P } = core;

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const rbFor = (tag) => { let ctr = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(`${tag}:${ctr++}`).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const ctx = (p, x = {}) => ({ isNight: true, freeSpace: false, detectorProfile: p, ...x });
const sha = (o) => crypto.createHash("sha256").update(JSON.stringify(o)).digest("hex");
const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
const BOARON_SRC = (mu1, mu2) => ({ kind: "decoy", mu: [mu1, mu2, 0], p: [0.5, 0.3, 0.2], pZ: 0.5 });

// ══ D1 ══ (özetler v5.5 çekirdeğinde, be44dcd, aynı tohumlarla kaydedildi)
{
  const e1 = new Q(77).deriveSiftedKeyEvents(1 << 22, 120, false, core.mulberry32(5), ctx("snspd", { timingErrorProb: 0.01, afterpulseProb: 0.02 }), rbFor("e1"));
  const dE = sha({ a: e1.siftedKeyBits.join(""), b: e1.bobKeyBits.join(""), ev: e1.events, d: e1.darkClickCount, ap: e1.afterpulseClickCount });
  const r = new S({ msg: "Merhaba Dünya", totalKm: 200, nHops: 1, evesdrop: false, detectorCtx: ctx("snspd"), entropyBits: rbFor("e2"), publicSeed: 19,
    hopChannels: [{ kind: "fiber", km: 200, lossDb: 34 }], opts: { channelMode: "event", roundPulses: 2 ** 24, maxPulses: 2 ** 32, misalignmentED: 0.005, ecProtocol: "cascade-1993" } }).run(); // v6.6: özet eski Cascade ile kayıtlı
  const dS = sha({ s: r.status, c: r.code, hop: r.hopChecks.map((x) => ({ sifted: x.sifted, tested: x.tested, n: x.n, ell: x.ell, q: x.qTest })), otp: r.otpKeyBits ? r.otpKeyBits.join("") : null });
  const ok = dE === "e24e90d20be031cf7e146763c1f4bfc5df179a7c9cbae67fdd95911510b98a14" && dS === "2ecea7ceb53303f13fc9c8b81655e57ff2d460177ca9cbfa4cf35376478d327c";
  chk("D1 Kaynak verilmezse v5.5 olay modu bit bit aynı (olay örneklemesi + 200 km olay oturumu özeti)", ok, `olay ${dE.slice(0, 12)}…, oturum ${dS.slice(0, 12)}… (${r.status})`);
}

// ══ D2 ══
{
  const mu = [0.5, 0.1, 0.0002], p = [0.8, 0.15, 0.05], pZ = 0.9, eta = 1e-3, Y0 = 1e-7, ed = 0.01, eps = 1e-10;
  const counts = (N) => {
    const nZ = [], nX = [], mX = []; let s1 = 0;
    for (let k = 0; k < 3; k++) {
      const sig = 1 - Math.exp(-mu[k] * eta), Qk = sig + Y0 * (1 - sig);
      nZ.push(N * p[k] * pZ * pZ * Qk); nX.push(N * p[k] * (1 - pZ) ** 2 * Qk);
      mX.push(N * p[k] * (1 - pZ) ** 2 * (ed * sig + 0.5 * Y0 * (1 - sig)));
      s1 += N * p[k] * pZ * pZ * mu[k] * Math.exp(-mu[k]) * (eta + Y0 * (1 - eta));
    }
    return { nZ, nX, mX, s1 };
  };
  const rows = [], phis = [];
  let ok = true;
  for (const N of [1e10, 1e12, 1e14]) {
    const c = counts(N), db = P.decoyBounds({ mu, p, nZ: c.nZ, nX: c.nX, mX: c.mX, epsSec: eps });
    const ell = P.decoyKeyLength(db, 1.16 * c.nZ.reduce((a, b) => a + b) * P.h2(0.0101), eps, 1e-15).ell;
    ok = ok && db.sZ1 <= c.s1 && db.eX1 >= ed;
    phis.push(db.phiZ);
    rows.push(`N ${N.toExponential(0)}: s_Z,1 / gerçek ${(db.sZ1 / c.s1).toFixed(3)}, e_X,1 ≤ %${(100 * db.eX1).toFixed(2)}, φ_Z ≤ %${(100 * db.phiZ).toFixed(2)}, ℓ ${ell}`);
    if (N === 1e14) ok = ok && db.sZ1 / c.s1 >= 0.9;
    if (N === 1e10) ok = ok && ell === 0;
  }
  ok = ok && phis[0] >= phis[1] && phis[1] > phis[2];
  chk("D2 Lim 2014 sınırları öz-tutarlı: s_Z,1 gerçek tek-foton sayısının altında ve büyük örneklemde ≥ %90'ı; e_X,1 ≥ e_d; φ_Z örneklemle azalıyor; küçük örneklemde ℓ = 0",
    ok, rows.join(" · "));
}

// ══ D3 ══
{
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config.json"), "utf8"));
  cfg.detector.profiles.boaron2018 = { label: "Boaron 2018 SNSPD (makale değerleri)", technology: "snspd", efficiency: 0.5, darkCountRateHz: 0.1,
    detectionWindowS: 2e-10, provenance: "assumption", sources: ["Boaron et al., PRL 121, 190502 (2018)"], notes: "test" };
  core.configureDetectorProfiles(cfg);
  const run = (km, dB, rp, source) => new S({ msg: "Merhaba Dünya", totalKm: km, nHops: 1, evesdrop: false, detectorCtx: ctx("boaron2018"), entropyBits: rbFor(`d3:${km}:${!!source}`), publicSeed: 3,
    hopChannels: [{ kind: "fiber", km, lossDb: dB }], opts: { channelMode: "event", pulseRateHz: 2.5e9, roundPulses: rp, maxPulses: rp * 512, misalignmentED: 0.005, ...(source ? { source } : {}) } }).run();
  const rows = [];
  let ok = true;
  for (const [km, dB, mu1, mu2, rp, rpSingle] of [[251.7, 42.7, 0.49, 0.18, 2 ** 30, 2 ** 28], [421.1, 71.9, 0.30, 0.13, 2 ** 38, 2 ** 35]]) {
    const d = run(km, dB, rp, BOARON_SRC(mu1, mu2)), s = run(km, dB, rpSingle, null);
    const hd = d.hopChecks[0], hs = s.hopChecks[0];
    const perPulseD = hd.ell / d.pulses, perPulseS = hs.ell / s.pulses;
    ok = ok && d.status === "DELIVERED" && hd.ell >= 112 && hd.decoy.phiZ > 0.005 && hd.decoy.phiZ < 0.5 && s.status === "DELIVERED" && perPulseD < perPulseS;
    rows.push(`${km} km: decoy ${d.status}, Z ${hd.n} / X ${hd.k}, QBER_X %${(100 * hd.qTest).toFixed(2)}, φ_Z ≤ %${(100 * hd.decoy.phiZ).toFixed(2)}, s_Z,1 ≥ ${Math.floor(hd.decoy.sZ1)}, ℓ ${hd.ell}, ${d.acquisitionTimeS.toFixed(1)} s; ` +
      `anahtar/darbe decoy ${perPulseD.toExponential(2)} < tek-foton ${perPulseS.toExponential(2)}`);
  }
  core.configureDetectorProfiles(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config.json"), "utf8")));
  chk("D3 Decoy oturumu 251,7 km ve 421,1 km'de anahtar teslim ediyor (Boaron 2018 değerleri); e_d < φ_Z < 0,5; darbe başına anahtar ideal tek-foton kaynağından düşük",
    ok, rows.join(" · "));
}

// ══ D4 ══
{
  const src = { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.5 };
  const mk = (extra) => new S({ msg: "Merhaba Dünya", totalKm: 50, nHops: 1, detectorCtx: ctx("snspd"), entropyBits: rbFor("d4"), publicSeed: 8,
    opts: { channelMode: "event", roundPulses: 2 ** 16, maxPulses: 2 ** 26, source: src }, ...extra });
  const eve = mk({ evesdrop: true }).run();
  let hit = false;
  const tam = mk({ evesdrop: false, classicalTamper: (m) => {
    if (hit || m.kind !== S.MSG.BASES_A || !m.bits || m.bits.length < 4) return undefined;
    hit = true; m.bits[m.bits.length - 1] ^= 1; return m.bits; // son bit: bir elenmiş olayın yoğunluk sınıfı
  } }).run();
  const clean = mk({ evesdrop: false }).run();
  chk("D4 Decoy oturumunda dinleme X bazı QBER'iyle yakalanıyor (QBER_LIMIT); yoğunluk sınıfı duyurusu kimlik doğrulamada (değişiklik → AUTH_FAIL)",
    eve.status === "ABORTED" && eve.code === "QBER_LIMIT" && tam.status === "ABORTED" && tam.code === "AUTH_FAIL" && clean.status === "DELIVERED",
    `dinleme → ${eve.code} (X QBER %${(100 * (eve.qTest ?? (eve.lastCheck && eve.lastCheck.qTest) ?? NaN)).toFixed(1)}); sınıf biti değişti → ${tam.code}; temiz → ${clean.status}`);
}

// ══ D5 ══
{
  const base = { msg: "x", totalKm: 50, nHops: 1, evesdrop: false, detectorCtx: ctx("snspd"), entropyBits: rbFor("d5"), publicSeed: 1 };
  const throws = (opts) => { try { new S({ ...base, opts }); return false; } catch (_) { return true; } };
  const good = { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.5 };
  const cases = {
    "darbe modunda decoy": throws({ source: good }),
    "μ1 ≤ μ2 + μ3": throws({ channelMode: "event", source: { ...good, mu: [0.3, 0.2, 0.15] } }),
    "p toplamı 0,9": throws({ channelMode: "event", source: { ...good, p: [0.5, 0.3, 0.1] } }),
    "pZ = 1": throws({ channelMode: "event", source: { ...good, pZ: 1 } }),
    "tür 'laser'": throws({ channelMode: "event", source: { ...good, kind: "laser" } }),
    "epsPE = 0": throws({ channelMode: "event", source: good, epsPE: 0 }),
    "epsPA = 1": throws({ channelMode: "event", source: good, epsPA: 1 }),
  };
  const accepted = !throws({ channelMode: "event", source: good });
  chk("D5 Geçersiz kaynak seçenekleri oturumu başlatmıyor; geçerli olan kabul ediliyor", Object.values(cases).every(Boolean) && accepted,
    Object.entries(cases).map(([k, v]) => `${k}: ${v ? "red" : "KABUL"}`).join(" · ") + ` · geçerli: ${accepted ? "kabul" : "RED"}`);
}

// ══ D6 ══
{
  const mu = [0.5, 0.1, 0], p = [0.5, 0.3, 0.2];
  const big = P.decoyBounds({ mu, p, nZ: [3e7, 4e6, 2e4], nX: [3e7, 4e6, 2e4], mX: [3e5, 4e4, 1e4], epsSec: 0.9 });
  const bigEll = P.decoyKeyLength(big, 1e6, 0.9, 1e-15).ell;
  const zero = P.decoyBounds({ mu, p, nZ: [3e4, 4e3, 20], nX: [3e4, 4e3, 20], mX: [0, 0, 0], epsSec: 1e-10 });
  const nan = P.decoyKeyLength({ sZ0: NaN, sZ1: 1e4, phiZ: 0.1 }, 0, 1e-10, 1e-15).ell;
  chk("D6 Sınır kenarları fail-closed: γ tanımsızken φ_Z = 0,5 ve ℓ = 0; NaN girdide ℓ = 0; gözlenen X hatası sıfırken φ_Z ≥ 10⁻³",
    big.phiZ === 0.5 && bigEll === 0 && nan === 0 && Number.isFinite(zero.phiZ) && zero.phiZ >= 1e-3 && zero.phiZ < 0.5,
    `ε_sec 0,9 → φ_Z ${big.phiZ}, ℓ ${bigEll}; NaN girdi → ℓ ${nan}; m_X = 0 → e_X,1 ${zero.eX1}, φ_Z ≤ %${(100 * zero.phiZ).toFixed(2)} (s_X,1 ≥ ${Math.floor(zero.sX1)})`);
}

const changelog = fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8");
chk("Çekirdek hash'i docs/CORE_CHANGELOG.md'de kayıtlı", changelog.includes(coreSha), coreSha.slice(0, 16) + "…");

out.passed = out.checks.filter((x) => x.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v56_decoy.json"), JSON.stringify(out, null, 2));
for (const x of out.checks) console.log(`${x.ok ? "✓" : "✗"} ${x.name}\n    ${x.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
