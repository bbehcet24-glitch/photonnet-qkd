#!/usr/bin/env node
"use strict";
/**
 * core_v63_dead_time_test.js — çekirdek v6.3 kabul testi: isteğe bağlı dedektör ölü zamanı
 * ═══════════════════════════════════════════════════════════════════
 *   Z1 Seçenek verilmezse (ve ölü zaman 0 iken) olay kipi oturumları v6.2 ile bit bit aynı (özetler v6.2 çekirdeğinde, 818e26a).
 *   Z2 Canlı oranı 1/(1 + p·d): kapı kapı benzetimle |z| < 5 (dört yük; en ağırı %33 canlı).
 *   Z3 Örnekleyiciler: tek-foton ve decoy yolunda tıklama sayısı beklenen canlı orana uyuyor; eğik bazda Z daha çok kayba uğruyor;
 *      kayıp yoğunluk sınıfından bağımsız (decoy varsayımı); Bob'un baz duyurusu yalnız gerçekleşen tıklamaları içeriyor.
 *   Z4 Oturum: ölü zamanla anahtar teslim ediliyor, daha çok darbe gerekiyor, Alice ve Bob aynı.
 *   Z5 Geçersiz ayar ve darbe kipi çalışmayı durdurur (fail-closed).
 * Yayımlanmış ölçümlere karşı doğrulama: tools/repro_dead_time.js, docs/REPRODUCTION_DEAD_TIME.md.
 */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
if (!process.env.CORE_UNDER_TEST) require("./detector_profile.js").pinDetectorProfile("snspd", "Z1–Z5 SNSPD ile");
const core = require(process.env.CORE_UNDER_TEST || "./photonnet_core.js");
const { SecureMessageSession: S, QuantumKeyDistribution: Q, mulberry32 } = core;
const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => out.checks.push({ name, ok: !!ok, detail });
const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const ctx = { isNight: true, freeSpace: false, detectorProfile: "snspd" };
const DECOY = { channelMode: "event", roundPulses: 2 ** 22, maxPulses: 2 ** 36, source: { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.7 } };
const EVENT = { channelMode: "event", roundPulses: 2 ** 14, maxPulses: 2 ** 32 };
const run = (tag, opts) => new S({ msg: "Merhaba Dünya", totalKm: 40, nHops: 1, evesdrop: false, detectorCtx: ctx, entropyBits: rb(tag), publicSeed: 63, opts }).run();
const dig = (r) => crypto.createHash("sha256").update(JSON.stringify({ s: r.status, c: r.code, p: r.pulses, h: r.hopChecks.map((x) => ({ n: x.n, ell: x.ell, q: x.qTest, leak: x.leakEC })), otp: r.otpKeyBits.join(""), spare: r.spareKeyBits.join("") })).digest("hex");

// ══ Z1 ══
{
  const C93 = { ecProtocol: "cascade-1993" }; // v6.6: özetler eski Cascade ile kayıtlı
  const cases = { event: EVENT, eventAp: { ...EVENT, afterpulseProb: 0.02 }, decoy: DECOY };
  const got = Object.fromEntries(Object.entries(cases).map(([k, o]) => [k, dig(run("Z1" + k, { ...o, ...C93 }))]));
  if (process.env.CORE_UNDER_TEST) { console.log(JSON.stringify(got)); process.exit(0); } // referans kaydı: CORE_UNDER_TEST=<v6.2 çekirdeği>
  const REF = {"event":"87f963b73db124e7b7be35d1e82785e428305284c9ed3c1a5d35664094c52b65","eventAp":"0b32ec09ef6d57c632eefd9b0f7a05dfadcea55493aca9a215a14c66f801f596","decoy":"a8e4542882e51915ab85aa40e27ffa16bf174a8303eca22043c2db5aa3d2ad7e"};
  const bad = Object.keys(cases).filter((k) => got[k] !== REF[k] || dig(run("Z1" + k, { ...cases[k], ...C93, deadTimeS: 0 })) !== REF[k]);
  chk("Z1 Ölü zaman verilmezse ya da 0 iken oturum v6.2 ile bit bit aynı (tek-foton, ard-darbeli, decoy)", bad.length === 0, bad.length ? `FARKLI: ${bad.join(", ")}` : "3/3 eşleşti, deadTimeS 0 ile de");
}

// ══ Z2 ══
{
  const rows = [[0.002, 50], [0.01, 100], [0.05, 40], [0.2, 10]].map(([p, d], i) => {
    const r = mulberry32(6300 + i), N = 6e6; let dead = 0, k = 0;
    for (let g = 0; g < N; g++) { if (dead > 0) { dead--; continue; } if (r() < p) { k++; dead = d; } }
    const L = Q.deadTimeLiveFraction(p, d), T = d + 1 / p, sd = Math.sqrt(N * (1 - p) / (p * p) / T ** 3); // yenileme sürecinin sayım sapması
    return { p, d, L, z: (k - N * p * L) / sd };
  });
  chk("Z2 Canlı oranı kapı kapı benzetimle uyuşuyor (|z| < 5)", rows.every((r) => Math.abs(r.z) < 5), rows.map((r) => `p ${r.p}, d ${r.d}: canlı ${(100 * r.L).toFixed(1)} %, z ${r.z.toFixed(2)}`).join("; "));
}

// ══ Z3 ══
{
  const N = 4e6, eta = 0.05, D = 300, seed = (s) => new Q(s), ent = rb("Z3");
  const single = (g) => seed(1).deriveSiftedKeyEvents(N, 0, false, mulberry32(7), { ...ctx, channelEta: eta, ...(g ? { deadTimeGates: g } : {}) }, ent);
  const a = single(0), b = single(D), e = b.events, clicks = e.nSig + e.nDark + e.nAp;
  const L = Q.deadTimeLiveFraction(clicks / N / 4, D), z1 = (b.recon.matched.length - clicks * L) / Math.sqrt(clicks * L * (1 - L));
  const src = { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.8 };
  const de = (g) => seed(2).deriveSiftedKeyEvents(N * 4, 0, false, mulberry32(9), { ...ctx, channelEta: eta, ...(g ? { deadTimeGates: g } : {}) }, ent, src);
  const x = de(0), y = de(3000), pk = x.events.perClass.reduce((s, c) => s + c.nSig + c.nDark, 0) / (4 * N);
  const cnt = (r, f) => r.siftedBasis.reduce((s, v, i) => s + (f(v, r.siftedClass[i]) ? 1 : 0), 0);
  const zOf = (na, nb, Lx) => (nb / na - Lx) / (Lx * Math.sqrt(1 / na + 1 / nb));
  const LZ = Q.deadTimeLiveFraction(pk * 0.8 / 2, 3000), LX = Q.deadTimeLiveFraction(pk * 0.2 / 2, 3000);
  const zZ = zOf(cnt(x, (v) => v === 0), cnt(y, (v) => v === 0), LZ), zX = zOf(cnt(x, (v) => v === 1), cnt(y, (v) => v === 1), LX);
  const z0 = zOf(cnt(x, (v, c) => v === 0 && c === 0), cnt(y, (v, c) => v === 0 && c === 0), LZ), z1c = zOf(cnt(x, (v, c) => v === 0 && c === 1), cnt(y, (v, c) => v === 0 && c === 1), LZ);
  const zs = [z1, zZ, zX, z0, z1c];
  chk("Z3 Örnekleyiciler beklenen canlı oranı veriyor; Z daha çok kayıplı, kayıp yoğunluk sınıfından bağımsız; duyuru yalnız gerçek tıklamalar",
    zs.every((z) => Math.abs(z) < 5) && LZ < LX - 0.1 && !("deadTimeLost" in a.events) && b.events.deadTimeLost === clicks - b.recon.matched.length && b.events.deadTimeLost > 0,
    `tek-foton canlı ${(100 * L).toFixed(1)} % (z ${z1.toFixed(2)}); decoy Z ${(100 * LZ).toFixed(1)} % (z ${zZ.toFixed(2)}; μ1 ${z0.toFixed(2)}, μ2 ${z1c.toFixed(2)}), X ${(100 * LX).toFixed(1)} % (z ${zX.toFixed(2)})`);
}

// ══ Z4 ══
{
  const o = { ...EVENT, pulseRateHz: 5e9 }, a = run("Z4", o), b = run("Z4", { ...o, deadTimeS: 1e-7 }), d = run("Z4d", { ...DECOY, pulseRateHz: 5e9, deadTimeS: 1e-7 });
  chk("Z4 Ölü zamanla (5 GHz, 100 ns) oturum teslim ediyor ve daha çok darbe harcıyor; decoy da teslim ediyor", [a, b, d].every((r) => r.status === "DELIVERED" && r.decoded === "Merhaba Dünya") && b.pulses > a.pulses,
    `darbe ${a.pulses} → ${b.pulses}; decoy ${d.status}, ${d.pulses} darbe`);
}

// ══ Z5 ══
{
  const thr = (f) => { try { f(); return false; } catch (_) { return true; } };
  const t = { "negatif süre": () => run("Z5", { ...EVENT, deadTimeS: -1e-9 }), "NaN": () => run("Z5", { ...EVENT, deadTimeS: NaN }), "darbe kipi": () => run("Z5", { deadTimeS: 1e-8 }), "0 dedektör": () => run("Z5", { ...EVENT, deadTimeS: 1e-8, deadTimeDetectorsPerBasis: 0 }),
    "darbe örnekleyicisi": () => new Q(1).deriveSiftedKey(rb("z")(64), 10, false, mulberry32(1), { ...ctx, deadTimeGates: 5 }) };
  const bad = Object.keys(t).filter((k) => !thr(t[k]));
  chk("Z5 Geçersiz ölü zaman ve darbe kipi reddediliyor", bad.length === 0, bad.length ? `kabul edildi: ${bad.join(", ")}` : Object.keys(t).join(", "));
}

const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
chk("Çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı", fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8").includes(coreSha), coreSha.slice(0, 16) + "…");
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v63_dead_time.json"), JSON.stringify(out, null, 2));
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
