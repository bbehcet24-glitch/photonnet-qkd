#!/usr/bin/env node
"use strict";
/**
 * core_v55_channel_test.js — çekirdek v5.5 kabul testi: bağlantı bazlı fiber zayıflaması, olay düzeyinde (analitik)
 * uzun mesafe modu, zaman takibi ve ard-darbe gürültü terimleri
 * ═══════════════════════════════════════════════════════════════════
 * Gerekçe: Boaron ve ark. 2018 yeniden üretimi (docs/REPRODUCTION_BOARON2018.md) üç eksik gösterdi: fiber kaybı sabit
 * 0,20 dB/km'ydi, darbe darbe oturum 250 km'nin ötesine ulaşamıyordu, QBER modelinde zaman takibi / ard-darbe terimi yoktu.
 *
 *   V1 Seçenek verilmezse oturum v5.4 ile BİT BİT aynı: sekiz tohumlanmış senaryonun özeti v5.4 çekirdeğinde (ee56074)
 *      kaydedilen özetle eşleşir (fiber, dinleme, 31 atlama, InGaAs, bütçe, ideal dedektör, hibrit uydu, doğrudan türetme).
 *   V2 Varsayılan fiber modelinin kapalı biçimi (QuantumKeyDistribution.fiberEta) propPhoton'ın ölçülen hayatta kalma
 *      oranına eşit (60 ve 150 km, 4σ).
 *   V3 Olay düzeyi mod darbe darbe modla dağılımda eşdeğer: aynı darbe sayısında elenmiş tıklama sayısı ve QBER (gürültüsüz,
 *      dinlemeli, gürültü terimli üç durum; 4σ).
 *   V4 Fiber zayıflaması: opts.fiberDbPerKm ve hopChannels lossDb aynı geçirgenliği verir; ölçülen elenmiş tıklama oranı
 *      0,5·(10^(−dB/10)·η_det + Y0) ile tutarlı (4σ).
 *   V5 Gürültü terimleri beklenen etkiyi verir: zaman hatası QBER'e e_t(1−2e_d) ekler; ard-darbe tıklama oranı p_ap·P_click.
 *   V6 Uzun mesafe (olay düzeyi, Boaron 2018 benzeri dedektör: %50, 0,1 Hz, 2 × 100 ps; 2,5 GHz; e_d %0,5): 251,7 km
 *      (42,7 dB) ve 421,1 km (71,9 dB) oturumları anahtar teslim eder; edinim süresi raporlanır.
 *   V7 Geçersiz seçenekler fail-closed: bilinmeyen kanal modu, aralık dışı değerler, detectorCtx'siz v5.5 seçenekleri.
 *   + çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DP = require("./detector_profile.js");
DP.pinDetectorProfile("snspd", "V1–V7 SNSPD ile");
const core = require("./photonnet_core.js");
const { SecureMessageSession: S, QuantumKeyDistribution: Q } = core;

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const rbFor = (tag) => { let ctr = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(`${tag}:${ctr++}`).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const ctx = (p, extra = {}) => ({ isNight: true, freeSpace: false, detectorProfile: p, ...extra });
const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
const z2 = (k1, n1, k2, n2) => { const p = (k1 + k2) / (n1 + n2); const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2)); return se > 0 ? (k1 / n1 - k2 / n2) / se : 0; };

// ══ V1 ══ (özetler v5.4 çekirdeğinde, ee56074, tohumlar aynıyken kaydedildi)
{
  const V54 = {
    s120x2: "ef3752d6d9c29d5336d80502e3e313580db2b68f06306795f9e92f21aa59f123", s60eve: "baa327505a0b7d55634e181ade03556a232f59d85bc9cac41aeed5829ef9f70f",
    s1842: "0943cbe03ee206495ff17da51f4ebcbac88dc11dbc29f4449c72af2f23ab7264", s100ingaas: "6810bd01247344fc6813faf7ae1495c3333f646b3d57a729dde58dbfbe885f36",
    s147budget: "f418e11574555a2a34df1d3925a972d5ed9288c340ac74280e49669b4bc89362", sIdeal: "a69a9c3949ea013d6eaab58a1f5016ad5823ba634b0d168f289f945cb32667d1",
    sHybrid: "13a798818911acc8876bf0456493b079d04847330c8aa5a56417dc45617b3311", sDerive: "84acadb229a913dbb19bf24569cb55e70281af9c14158b754f2c6b4feed38ae8",
  };
  const dig = (r) => crypto.createHash("sha256").update(JSON.stringify({ status: r.status, code: r.code || null, decoded: r.decoded || null,
    hops: (r.hopChecks || []).map((h) => ({ sifted: h.sifted, tested: h.tested, lost: h.lost, dark: h.dark, q: h.qTest ?? h.qber ?? null, n: h.n ?? null, ell: h.ell ?? null })),
    otp: r.otpKeyBits ? r.otpKeyBits.join("") : null })).digest("hex");
  // v6.2: sızıntı tahmini değişti; bu iki oturumda ön tahmin kararını etkiliyor. Eski sabit açıkça verilince v5.4 özeti aynen çıkmalı.
  // v6.6: özetler v6.5'e kadarki Cascade ile kaydedildi; o algoritma açıkça seçilir, özetler değişmedi.
  const C93 = { ecProtocol: "cascade-1993" }, F116 = { fEC: 1.16, ...C93 };
  const scen = {
    s120x2: () => new S({ msg: "Merhaba Dünya", totalKm: 120, nHops: 2, evesdrop: false, detectorCtx: ctx("snspd"), entropyBits: rbFor("b1"), publicSeed: 7, opts: C93 }).run(),
    s60eve: () => new S({ msg: "Merhaba Dünya", totalKm: 60, nHops: 1, evesdrop: true, detectorCtx: ctx("snspd"), entropyBits: rbFor("b2"), publicSeed: 3, opts: C93 }).run(),
    s1842: () => new S({ msg: "Merhaba Dünya", totalKm: 1842, nHops: 31, evesdrop: false, detectorCtx: ctx("snspd"), entropyBits: rbFor("b3"), publicSeed: 3, opts: F116 }).run(),
    s100ingaas: () => new S({ msg: "Merhaba Dünya", totalKm: 100, nHops: 2, evesdrop: false, detectorCtx: ctx("ingaas"), entropyBits: rbFor("b4"), publicSeed: 11, opts: C93 }).run(),
    s147budget: () => new S({ msg: "Merhaba Dünya", totalKm: 147, nHops: 1, evesdrop: false, detectorCtx: ctx("snspd"), entropyBits: rbFor("b5"), publicSeed: 5, opts: C93 }).run(),
    sIdeal: () => new S({ msg: "Merhaba Dünya", totalKm: 50, nHops: 1, evesdrop: false, entropyBits: rbFor("b6"), publicSeed: 9, opts: C93 }).run(),
    sHybrid: () => new S({ msg: "Merhaba Dünya", totalKm: 120, nHops: 2, evesdrop: false, detectorCtx: ctx("snspd"), entropyBits: rbFor("b7"), publicSeed: 13,
      hopChannels: [{ kind: "free-space", pass: new core.LeoPassGeometry(), passTimeS: 0, env: { turbulenceStrength: 0.3, pointingPrecision: 0.7 } }, { kind: "fiber", km: 60 }], opts: { maxPulses: 16777216, ...F116 } }).run(),
    sDerive: () => { const r = new Q(42).deriveSiftedKey(rbFor("b8")(65536), 80, false, core.mulberry32(99), ctx("snspd"));
      return { status: "derive", hopChecks: [{ sifted: r.siftedKeyBits.length, lost: r.lostCount, dark: r.darkClickCount, qber: r.qber }], otpKeyBits: r.bobKeyBits }; },
  };
  const bad = Object.entries(scen).filter(([k, f]) => dig(f()) !== V54[k]).map(([k]) => k);
  chk("V1 v5.5 seçenekleri verilmezse oturum v5.4 ile bit bit aynı (8 tohumlanmış senaryonun özeti v5.4 çekirdeğindekiyle eşleşiyor; s1842 ve sHybrid v5.4'ün f_EC = 1,16 tahminiyle, hepsi 1993 Cascade'iyle)",
    bad.length === 0, bad.length ? `FARKLI: ${bad.join(", ")}` : `8/8 eşleşti: ${Object.keys(V54).join(", ")}`);
}

// ══ V2 ══
{
  const rows = [];
  let ok = true;
  for (const km of [60, 150]) {
    const rng = core.mulberry32(km * 7919), N = 400000;
    let alive = 0;
    for (let i = 0; i < N; i++) if (core.propPhoton(1550, km, 0, false, rng).ok) alive++;
    const eta = Q.fiberEta(km), zz = (alive - N * eta) / Math.sqrt(N * eta * (1 - eta));
    ok = ok && Math.abs(zz) < 4;
    rows.push(`${km} km: kapalı biçim ${eta.toExponential(4)}, ölçülen ${(alive / N).toExponential(4)} (z ${zz.toFixed(2)}; ${(-10 * Math.log10(eta) / km).toFixed(4)} dB/km)`);
  }
  chk("V2 Varsayılan fiber modelinin kapalı biçimi propPhoton'ın ölçülen hayatta kalma oranına eşit (4σ)", ok, rows.join(" · "));
}

// ══ V3 ══
{
  const N = 1 << 20, CH = 1 << 18;
  const cases = [
    { name: "gürültüsüz 80 km", km: 80, eve: false, x: {} },
    { name: "dinlemeli 30 km", km: 30, eve: true, x: {} },
    { name: "gürültülü 80 km (e_d %1, e_t %2, p_ap %5)", km: 80, eve: false, x: { misalignmentED: 0.01, timingErrorProb: 0.02, afterpulseProb: 0.05 } },
  ];
  const rows = [];
  let ok = true;
  for (const [ci, c] of cases.entries()) {
    const c1 = ctx("snspd", c.x);
    let kP = 0, eP = 0, kE = 0, eE = 0;
    const qp = new Q(1000 + ci), rngP = core.mulberry32(2000 + ci), ebP = rbFor(`v3p${ci}`);
    for (let done = 0; done < N; done += CH) {
      const r = qp.deriveSiftedKey(ebP(CH), c.km, c.eve, rngP, c1);
      kP += r.siftedKeyBits.length; eP += r.siftedKeyBits.reduce((s, b, i) => s + (b ^ r.bobKeyBits[i]), 0);
    }
    const qe = new Q(3000 + ci), rngE = core.mulberry32(4000 + ci);
    const r = qe.deriveSiftedKeyEvents(N, c.km, c.eve, rngE, c1, rbFor(`v3e${ci}`));
    kE = r.siftedKeyBits.length; eE = r.siftedKeyBits.reduce((s, b, i) => s + (b ^ r.bobKeyBits[i]), 0);
    const zk = (kP - kE) / Math.sqrt(kP + kE), zq = z2(eP, kP, eE, kE);
    ok = ok && Math.abs(zk) < 4 && Math.abs(zq) < 4;
    rows.push(`${c.name}: tıklama ${kP} / ${kE} (z ${zk.toFixed(2)}), QBER %${(100 * eP / kP).toFixed(2)} / %${(100 * eE / kE).toFixed(2)} (z ${zq.toFixed(2)})`);
  }
  chk("V3 Olay düzeyi mod darbe darbe modla dağılımda eşdeğer: 2²⁰ darbede elenmiş tıklama sayısı ve QBER (3 durum, 4σ)", ok, rows.join(" · "));
}

// ══ V4 ══
{
  const det = core.activeDetectorProfile("snspd");
  const mk = (extra) => new S({ msg: "Merhaba Dünya", totalKm: 100, nHops: 1, evesdrop: false, detectorCtx: ctx("snspd"), entropyBits: rbFor("v4"), publicSeed: 21, ...extra });
  const a = mk({ opts: { fiberDbPerKm: 0.17 } }), b = mk({ hopChannels: [{ kind: "fiber", km: 100, lossDb: 17 }] });
  const ra = a.run(), rb = b.run();
  const etaA = a.hops[0].ctx.channelEta, etaB = b.hops[0].ctx.channelEta;
  const dark = det.darkCountProbPerWindow; // karanlık katkısı 100 km'de sinyalin ~10⁻⁴'ü
  const expect = (eta) => 0.5 * (eta * det.efficiency + dark);
  const za = (ra.hopChecks[0].sifted - ra.pulses * expect(etaA)) / Math.sqrt(ra.pulses * expect(etaA));
  const sameEta = Math.abs(etaA - Math.pow(10, -1.7)) < 1e-15 && Math.abs(etaB - etaA) < 1e-15;
  chk("V4 Fiber zayıflaması: opts.fiberDbPerKm = 0,17 ve hopChannels lossDb = 17 aynı geçirgenliği veriyor; elenmiş tıklama oranı beklenenle tutarlı (4σ)",
    sameEta && Math.abs(za) < 4 && ra.status === "DELIVERED" && rb.status === "DELIVERED" && ra.hopChecks[0].fiberLossDb === 17,
    `η = ${etaA.toExponential(4)} (10^−1,7 = ${Math.pow(10, -1.7).toExponential(4)}); ${ra.hopChecks[0].sifted} elenmiş / ${ra.pulses} darbe, beklenen ${(ra.pulses * expect(etaA)).toFixed(0)} (z ${za.toFixed(2)}); varsayılan model 100 km'de ${(-10 * Math.log10(Q.fiberEta(100))).toFixed(1)} dB verirdi`);
}

// ══ V5 ══
{
  const N = 1 << 21, km = 40, eD = 0.01, eT = 0.03, pAp = 0.2;
  const det = core.activeDetectorProfile("snspd");
  const run = (x, seed) => new Q(seed).deriveSiftedKeyEvents(N, km, false, core.mulberry32(seed), ctx("snspd", x), rbFor(`v5:${seed}`));
  const base = run({ misalignmentED: eD }, 51), tim = run({ misalignmentED: eD, timingErrorProb: eT }, 52), ap = run({ misalignmentED: eD, afterpulseProb: pAp }, 53);
  const q = (r) => r.siftedKeyBits.reduce((s, b, i) => s + (b ^ r.bobKeyBits[i]), 0) / r.siftedKeyBits.length;
  const sig = Q.fiberEta(km) * det.efficiency;
  const expT = eD + eT - 2 * eD * eT;                                  // sinyal tıklamalarında iki bağımsız ters çevirme
  const sigShare = (r) => (r.siftedKeyBits.length - r.darkClickCount - r.afterpulseClickCount) / r.siftedKeyBits.length;
  const qtExp = expT * sigShare(tim) + 0.5 * (1 - sigShare(tim));
  const zt = (q(tim) - qtExp) / Math.sqrt(qtExp * (1 - qtExp) / tim.siftedKeyBits.length);
  const apExp = 0.5 * (N - tim.events.nSig) * pAp * Math.min(1, sig + det.darkCountProbPerWindow); // elenmiş ard-darbe sayısı (yaklaşık)
  const zap = (ap.afterpulseClickCount - apExp) / Math.sqrt(apExp);
  chk("V5 Gürültü terimleri: zaman hatası QBER'i e_d ⊕ e_t'ye taşıyor, ard-darbe tıklaması p_ap · P_click oranında (4σ)",
    Math.abs(zt) < 4 && Math.abs(zap) < 4 && q(tim) > q(base) && ap.afterpulseClickCount > 0 && base.afterpulseClickCount === 0,
    `40 km, 2²¹ darbe: QBER e_d=%1 → %${(100 * q(base)).toFixed(2)}, + e_t=%3 → %${(100 * q(tim)).toFixed(2)} (beklenen %${(100 * qtExp).toFixed(2)}, z ${zt.toFixed(2)}); ard-darbe ${ap.afterpulseClickCount} (beklenen ${apExp.toFixed(0)}, z ${zap.toFixed(2)}), QBER %${(100 * q(ap)).toFixed(2)}`);
}

// ══ V6 ══
{
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config.json"), "utf8"));
  cfg.detector.profiles.boaron2018 = { label: "Boaron 2018 SNSPD (makale değerleri)", technology: "snspd", efficiency: 0.5, darkCountRateHz: 0.1,
    detectionWindowS: 2e-10, provenance: "assumption", sources: ["Boaron et al., PRL 121, 190502 (2018): verim %40–60, karanlık sayım 0,1 Hz, 100 ps kutu (Z: 2 kutu)"], notes: "test" };
  core.configureDetectorProfiles(cfg);
  const rows = [];
  let ok = true;
  for (const [km, dB, roundPulses] of [[251.7, 42.7, 2 ** 28], [421.1, 71.9, 2 ** 35]]) {
    const t0 = Date.now();
    const r = new S({ msg: "Merhaba Dünya", totalKm: km, nHops: 1, evesdrop: false, detectorCtx: ctx("boaron2018"), entropyBits: rbFor(`v6:${km}`), publicSeed: 17,
      hopChannels: [{ kind: "fiber", km, lossDb: dB }],
      opts: { channelMode: "event", pulseRateHz: 2.5e9, roundPulses, maxPulses: roundPulses * 64, misalignmentED: 0.005 } }).run();
    const h = r.hopChecks[0];
    ok = ok && r.status === "DELIVERED" && h.ell >= 112;
    rows.push(`${km} km (${dB} dB): ${r.status}${r.code && r.code !== "OK" ? " " + r.code : ""}; ${h.sifted} elenmiş, QBER_test %${(100 * (h.qTest ?? h.qber)).toFixed(2)}, ℓ ${h.ell}; ${r.pulses.toExponential(2)} darbe = ${r.acquisitionTimeS.toFixed(1)} s @ 2,5 GHz; ${Date.now() - t0} ms`);
  }
  core.configureDetectorProfiles(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config.json"), "utf8")));
  chk("V6 Olay düzeyi mod uzun mesafede anahtar teslim ediyor: 251,7 km (42,7 dB) ve 421,1 km (71,9 dB), Boaron 2018 dedektör değerleriyle", ok, rows.join(" · "));
}

// ══ V7 ══
{
  const base = { msg: "x", totalKm: 50, nHops: 1, evesdrop: false, entropyBits: rbFor("v7"), publicSeed: 1 };
  const throws = (p) => { try { new S(p); return false; } catch (_) { return true; } };
  const cases = {
    "channelMode 'quantum'": throws({ ...base, detectorCtx: ctx("snspd"), opts: { channelMode: "quantum" } }),
    "fiberDbPerKm 20": throws({ ...base, detectorCtx: ctx("snspd"), opts: { fiberDbPerKm: 20 } }),
    "timingErrorProb 0,7": throws({ ...base, detectorCtx: ctx("snspd"), opts: { timingErrorProb: 0.7 } }),
    "afterpulseProb −0,1": throws({ ...base, detectorCtx: ctx("snspd"), opts: { afterpulseProb: -0.1 } }),
    "lossDb NaN": throws({ ...base, detectorCtx: ctx("snspd"), hopChannels: [{ kind: "fiber", km: 50, lossDb: NaN }] }),
    "olay modu detectorCtx'siz": throws({ ...base, opts: { channelMode: "event" } }),
    "fiberDbPerKm detectorCtx'siz": throws({ ...base, opts: { fiberDbPerKm: 0.17 } }),
  };
  const all = Object.values(cases).every(Boolean);
  chk("V7 Geçersiz v5.5 seçenekleri oturumu başlatmıyor (fail-closed)", all, Object.entries(cases).map(([k, v]) => `${k}: ${v ? "red" : "KABUL"}`).join(" · "));
}

const changelog = fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8");
chk("Çekirdek hash'i docs/CORE_CHANGELOG.md'de kayıtlı", changelog.includes(coreSha), coreSha.slice(0, 16) + "…");

out.passed = out.checks.filter((x) => x.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v55_channel.json"), JSON.stringify(out, null, 2));
for (const x of out.checks) console.log(`${x.ok ? "✓" : "✗"} ${x.name}\n    ${x.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
