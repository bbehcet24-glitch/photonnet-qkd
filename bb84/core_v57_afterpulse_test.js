#!/usr/bin/env node
"use strict";
/**
 * core_v57_afterpulse_test.js — çekirdek v5.7 kabul testi: decoy olay örnekleyicisinde ard-darbe sınıftan bağımsız
 * ═══════════════════════════════════════════════════════════════════
 * Gerekçe: docs/LIM2014_STRESS.md. v5.6'da _deriveDecoyEvents ard-darbeyi darbenin KENDİ yoğunluk sınıfının tıklama
 * olasılığıyla çiziyordu (afterpulseProb · (tıklama_k + karanlık)). Verim sınıfa bağlı olunca decoy varsayımı bozulur;
 * stres testinde Lim'in s_X,1 alt sınırı büyük bloklarda sistematik olarak gerçek değerin üstüne çıktı. v5.7'de olasılık
 * afterpulseProb · (Σ_k p_k · tıklama_k + karanlık): bir önceki algılamanın sınıfı rastgele olduğundan darbenin sınıfına
 * bağlı değil (ortalama-alan yaklaşımı).
 *
 *   A1 Ard-darbe kapalıyken (varsayılan) ve decoy dışı yolda davranış bit bit aynı: decoy olay örneklemesi (zaman hatalı),
 *      50 km decoy oturumu ve tek-foton olay modu (ard-darbeli) özetleri v5.6 çekirdeğinde (6596a516…) kaydedilenle aynı.
 *   A2 Ard-darbe açıkken sınıf başına ard-darbe oranı (sinyalsiz, karanlıksız darbe başına) üç sınıfta da aynı ve
 *      afterpulseProb · (Σ p_k tıklama_k + karanlık) değerinde (|z| < 5); v5.6'nın sınıfa bağlı hipotezi vakum sınıfında
 *      reddediliyor (|z| > 5), yani denetimin gücü var.
 *   A3 Tıklamanın seyrek olduğu uzun mesafede (150 km) toplam ard-darbe sayısı v5.6 modelinin beklenen toplamıyla uyumlu:
 *      değişiklik ard-darbeyi sınıflar arasında yeniden dağıtır, bütçesini değiştirmez. Kısa mesafede iki toplam tıklama
 *      olasılığının ikinci mertebesinde ayrışır (10 km'de ≈ %10), çünkü ard-darbe yalnız tıklamayan darbelere düşer.
 *   A4 Decoy + ard-darbe oturumu çalışıyor: teslim, sonlu φ_Z ∈ (0, 0,5), ℓ > 0.
 *   + çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DP = require("./detector_profile.js");
DP.pinDetectorProfile("snspd", "A1–A4 SNSPD ile");
const core = require("./photonnet_core.js");
const { SecureMessageSession: S, QuantumKeyDistribution: Q } = core;

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const rbFor = (tag) => { let ctr = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(`${tag}:${ctr++}`).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const ctx = (p, x = {}) => ({ isNight: true, freeSpace: false, detectorProfile: p, ...x });
const sha = (o) => crypto.createHash("sha256").update(JSON.stringify(o)).digest("hex");
const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
const SRC = { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.5 };
const evDigest = (e) => sha({ a: e.siftedKeyBits ? e.siftedKeyBits.join("") : null, b: e.bobKeyBits.join(""), ev: e.events, d: e.darkClickCount,
  ap: e.afterpulseClickCount, bs: e.siftedBasis, cl: e.siftedClass });
const sessDigest = (r) => sha({ s: r.status, c: r.code, hop: r.hopChecks.map((x) => ({ sifted: x.sifted, tested: x.tested, n: x.n, ell: x.ell, phi: x.qPhUpper, dc: x.decoy, ap: x.afterpulse })),
  otp: r.otpKeyBits ? r.otpKeyBits.join("") : null });

// ══ A1 ══ (özetler v5.6 çekirdeğinde, dosya SHA-256 6596a516…841d3c, aynı tohumlarla kaydedildi)
{
  const e1 = new Q(31).deriveSiftedKeyEvents(1 << 22, 80, false, core.mulberry32(9), ctx("snspd", { timingErrorProb: 0.01 }), rbFor("r1"), SRC);
  const s2 = new S({ msg: "Merhaba Dünya", totalKm: 50, nHops: 1, evesdrop: false, detectorCtx: ctx("snspd"), entropyBits: rbFor("r2"), publicSeed: 8,
    opts: { channelMode: "event", roundPulses: 2 ** 16, maxPulses: 2 ** 26, source: SRC, timingErrorProb: 0.005, ecProtocol: "cascade-1993" } }).run(); // v6.6: özet eski Cascade ile kayıtlı
  const e3 = new Q(77).deriveSiftedKeyEvents(1 << 22, 120, false, core.mulberry32(5), ctx("snspd", { timingErrorProb: 0.01, afterpulseProb: 0.02 }), rbFor("e1"));
  const got = { R1: evDigest(e1), R2: sessDigest(s2), R3: evDigest(e3) };
  const want = { R1: "8edeb28db3d39de1883b9d4c4e8370f7cb56918242f0d5275d3630bc20329026", R2: "b6cf20b02f0dfff38d71cbad2478cbb198e577c62a8c8ac329132f1002ccc3c6",
    R3: "e24e90d20be031cf7e146763c1f4bfc5df179a7c9cbae67fdd95911510b98a14" };
  chk("A1 Ard-darbe kapalıyken ve decoy dışı yolda v5.6 ile bit bit aynı (decoy örneklemesi, 50 km decoy oturumu, tek-foton olay modu ard-darbeli)",
    Object.keys(want).every((k) => got[k] === want[k]), Object.keys(want).map((k) => `${k} ${got[k] === want[k] ? "aynı" : "FARKLI"} (${got[k].slice(0, 10)}…)`).join(" · ") + ` · oturum ${s2.status}`);
}

// ══ A2, A3 ══
{
  const ap = 0.05, km = 10;
  const q = new Q(5);
  const e = q.deriveSiftedKeyEvents(1 << 22, km, false, core.mulberry32(21), ctx("snspd", { afterpulseProb: ap }), rbFor("a2"), SRC);
  const pc = e.events.perClass, etaEff = e.events.etaEff;
  const click = SRC.mu.map((m) => 1 - Math.exp(-m * etaEff));
  const avg = SRC.p.reduce((s, pk, k) => s + pk * click[k], 0);
  // karanlık olasılığı örneklemden: sinyalsiz darbelerde karanlık oranı (sınıflar boyunca birleşik)
  const gated = pc.reduce((s, c) => s + c.nDark, 0) / pc.reduce((s, c) => s + c.pulses - c.nSig, 0);
  const qNew = ap * Math.min(1, avg + gated);
  const rows = [], zNew = [], zOld = [];
  pc.forEach((c, k) => {
    const n = c.pulses - c.nSig - c.nDark, r = c.nAp / n, qOld = ap * Math.min(1, click[k] + gated);
    zNew.push((r - qNew) / Math.sqrt(qNew * (1 - qNew) / n)); zOld.push((r - qOld) / Math.sqrt(qOld * (1 - qOld) / n));
    rows.push(`sınıf ${k + 1} (μ ${SRC.mu[k]}): ${c.nAp}/${n} = ${(100 * r).toFixed(3)} % (z ${zNew[k].toFixed(1)}; v5.6 hipotezi z ${zOld[k].toFixed(1)})`);
  });
  chk("A2 Ard-darbe oranı üç sınıfta da afterpulseProb · (Σ p_k tıklama_k + karanlık) (|z| < 5); v5.6'nın sınıfa bağlı hipotezi vakum sınıfında reddediliyor (|z| > 5)",
    zNew.every((z) => Math.abs(z) < 5) && Math.abs(zOld[2]) > 5, `beklenen ${(100 * qNew).toFixed(3)} % · ` + rows.join(" · "));
}
{
  const ap = 0.5, km = 150;
  const e = new Q(6).deriveSiftedKeyEvents(1 << 24, km, false, core.mulberry32(22), ctx("snspd", { afterpulseProb: ap }), rbFor("a3"), SRC);
  const pc = e.events.perClass, click = SRC.mu.map((m) => 1 - Math.exp(-m * e.events.etaEff));
  const gated = pc.reduce((s, c) => s + c.nDark, 0) / pc.reduce((s, c) => s + c.pulses - c.nSig, 0);
  const tot = pc.reduce((s, c) => s + c.nAp, 0);
  const expOld = pc.reduce((s, c, k) => s + (c.pulses - c.nSig - c.nDark) * ap * Math.min(1, click[k] + gated), 0);
  const zTot = (tot - expOld) / Math.sqrt(expOld);
  chk("A3 150 km'de (seyrek tıklama) toplam ard-darbe sayısı v5.6 modelinin beklenen toplamıyla uyumlu (|z| < 5): bütçe aynı, dağılım sınıftan bağımsız",
    Math.abs(zTot) < 5 && tot > 1000, `toplam ${tot}, v5.6 beklenen ${expOld.toFixed(0)} (z ${zTot.toFixed(2)})`);
}

// ══ A4 ══
{
  const r = new S({ msg: "Merhaba Dünya", totalKm: 50, nHops: 1, evesdrop: false, detectorCtx: ctx("snspd"), entropyBits: rbFor("a4"), publicSeed: 8,
    opts: { channelMode: "event", roundPulses: 2 ** 16, maxPulses: 2 ** 26, source: SRC, afterpulseProb: 0.02 } }).run();
  const h = r.hopChecks[0] || {};
  const phi = h.decoy ? h.decoy.phiZ : NaN;
  chk("A4 Decoy + ard-darbe (%2) oturumu teslim ediyor; φ_Z ∈ (0, 0,5), ℓ > 0", r.status === "DELIVERED" && phi > 0 && phi < 0.5 && h.ell > 0,
    `${r.status}${r.code ? " " + r.code : ""}; φ_Z ${phi != null ? "%" + (100 * phi).toFixed(2) : "—"}, ℓ ${h.ell}, ard-darbe tıklaması ${h.afterpulse}`);
}

const changelog = fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8");
chk("Çekirdek hash'i docs/CORE_CHANGELOG.md'de kayıtlı", changelog.includes(coreSha), coreSha.slice(0, 16) + "…");

out.passed = out.checks.filter((x) => x.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v57_afterpulse.json"), JSON.stringify(out, null, 2));
for (const x of out.checks) console.log(`${x.ok ? "✓" : "✗"} ${x.name}\n    ${x.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
