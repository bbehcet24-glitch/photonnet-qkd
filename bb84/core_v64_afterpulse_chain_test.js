#!/usr/bin/env node
"use strict";
/**
 * core_v64_afterpulse_chain_test.js — çekirdek v6.4 kabul testi: isteğe bağlı zincirleme ard-darbe
 * ═══════════════════════════════════════════════════════════════════
 *   A1 Seçenek verilmezse (ya da "mean") olay kipi v6.3 ile bit bit aynı (özetler v6.3 çekirdeğinde, f4e10da).
 *   A2 Toplam tıklama 1/(1 − P) kat, Fano (1 + P)/(1 − P); "mean" modeli Fano 1 verir.
 *   A3 Aynı iki sayı, örnekleyiciden bağımsız kapı kapı dedektör benzetiminde de çıkıyor (ard-darbe üstel gecikmeyle).
 *   A4 QBER (1 − P)·e + P/2; ard-darbe doğuran tıklamanın bazında ve bitinde; Alice'in bitiyle ilişkisiz.
 *   A5 Ard-darbenin yoğunluk sınıfı p_k ile dağılıyor, kaynağın tıklama payıyla değil (decoy varsayımı).
 *   A6 Ölü zamanla birlikte hız kapalı biçime uyuyor. A7 Oturum: P küçükken teslim, büyükken anahtar yok. A8 Geçersiz ayar reddediliyor.
 * Ölçülmüş sayımlara karşı: tools/test_afterpulse_cora.js, docs/AFTERPULSE_CHAIN.md.
 */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
if (!process.env.CORE_UNDER_TEST) require("./detector_profile.js").pinDetectorProfile("snspd", "A1–A8 SNSPD ile");
const core = require(process.env.CORE_UNDER_TEST || "./photonnet_core.js");
const { SecureMessageSession: S, QuantumKeyDistribution: Q, mulberry32 } = core;
const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => out.checks.push({ name, ok: !!ok, detail });
const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const ctx = { isNight: true, freeSpace: false, detectorProfile: "snspd" };
const SRC = { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.8 };
const DECOY = { channelMode: "event", roundPulses: 2 ** 22, maxPulses: 2 ** 34, source: { ...SRC, pZ: 0.7 } }, EVENT = { channelMode: "event", roundPulses: 2 ** 14, maxPulses: 2 ** 24 };
const run = (tag, opts) => new S({ msg: "Merhaba Dünya", totalKm: 40, nHops: 1, evesdrop: false, detectorCtx: ctx, entropyBits: rb(tag), publicSeed: 64, opts }).run();
const sha = (x) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
const dig = (r) => sha({ s: r.status, c: r.code, p: r.pulses, h: r.hopChecks.map((x) => ({ n: x.n, ell: x.ell, q: x.qTest, leak: x.leakEC })), otp: r.otpKeyBits.join(""), spare: r.spareKeyBits.join("") });
const sample = (n, seed, extra, src) => new Q(seed).deriveSiftedKeyEvents(n, 0, false, mulberry32(seed + 1), { ...ctx, channelEta: 0.05, ...extra }, rb("s" + seed), src);
const pc = (x, d = 2) => (100 * x).toFixed(d) + " %", mean = (x) => x.reduce((a, b) => a + b, 0) / x.length;
const fano = (x) => { const m = mean(x); return x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1) / m; };

// ══ A1 ══
{
  const C93 = { ecProtocol: "cascade-1993" }; // v6.6: özetler eski Cascade ile kayıtlı
  const cases = { event: EVENT, eventAp: { ...EVENT, afterpulseProb: 0.02 }, decoyAp: { ...DECOY, afterpulseProb: 0.01 }, decoyDead: { ...DECOY, afterpulseProb: 0.01, deadTimeS: 1e-7, pulseRateHz: 1e9 } };
  const raw = (m) => [undefined, SRC].map((s) => { const r = sample(2e5, 11, { afterpulseProb: 0.05, ...m }, s); return sha([r.siftedKeyBits, r.bobKeyBits, r.recon.bobBases, r.events]); });
  const got = { ...Object.fromEntries(Object.entries(cases).map(([k, o]) => [k, dig(run("A1" + k, { ...o, ...C93 }))])), raw: raw({}).join() };
  if (process.env.CORE_UNDER_TEST) { console.log(JSON.stringify(got)); process.exit(0); } // referans: CORE_UNDER_TEST=<v6.3 çekirdeği>
  const REF = {"event":"894eb348e902de83448d464d798cdfcc5862c2f9482da18061ecf3c3fc38b425","eventAp":"e6007b23eb74633ed51388cf124e0fc147396e7758e053c5710f5e793a2220d6","decoyAp":"3f044c52f007aad1b4b684abb41b5e4464d741e9f88ced3096177fd8cf27e2a0","decoyDead":"9db0ec06f8eac0798b9648bca965b5fcc7cb6b7a5f37717ffe423879659fb700","raw":"697c4cf7e5dc803d1cc70676d20ae32009f62abddc91362f9944c4062c6bc952,c86336edf70ec43245c7e6ce5bbc77b4433a13803353578af0a8fdba0f5bdfca"};
  const bad = Object.keys(cases).filter((k) => got[k] !== REF[k] || dig(run("A1" + k, { ...cases[k], ...C93, afterpulseModel: "mean" })) !== REF[k]);
  if (got.raw !== REF.raw || raw({ afterpulseModel: "mean" }).join() !== REF.raw) bad.push("raw");
  chk('A1 Seçenek verilmezse ya da "mean" iken v6.3 ile bit bit aynı', bad.length === 0, bad.length ? `FARKLI: ${bad.join(", ")}` : "5/5 eşleşti");
}

// ══ A2 ══ sabit sayıda darbe, çok tekrar
const T = 3000, NP = 6e3, seF = (F) => F * Math.sqrt(2 / T);
const counts = (P, model, src) => { const q = new Q(5), r = mulberry32(6), e = rb("A2"), x = []; for (let i = 0; i < T; i++) x.push(q.deriveSiftedKeyEvents(NP, 0, false, r, { ...ctx, channelEta: src ? 0.15 : 0.03, afterpulseProb: P, afterpulseModel: model }, e, src).recon.matched.length); return x; };
{
  const rows = [undefined, SRC].flatMap((src) => { const base = mean(counts(0, "mean", src)); return [0.05, 0.2].map((P) => { const x = counts(P, "chain", src); return { P, src: src ? "decoy" : "tek-foton", g: mean(x) / base, gT: 1 / (1 - P), F: fano(x), FT: (1 + P - base / NP) / (1 - P), se: Math.sqrt(2 * (1 + P) / (1 - P) / (base * T)) }; }); });
  const xm = counts(0.2, "mean"), xd = counts(0.2, "mean", SRC), Fm = fano(xm), Fd = fano(xd), Bm = 1 - mean(xm) / NP, Bd = 1 - mean(xd) / NP;
  // birincil tıklamalar binomdur (kapı başına p): tam biçim (1 + P − p)/(1 − P)
  chk("A2 Ortalama 1/(1 − P), Fano (1 + P)/(1 − P) (binom düzeltmeli); \"mean\" modeli Fano 1'i aşmıyor", rows.every((r) => Math.abs(r.g / r.gT - 1) < 5 * r.se && Math.abs(r.F - r.FT) < 5 * seF(r.FT)) && Math.abs(Fm - Bm) < 5 * seF(Bm) && Math.abs(Fd - Bd) < 5 * seF(Bd),
    rows.map((r) => `${r.src} P ${r.P}: ×${r.g.toFixed(3)} (${r.gT.toFixed(3)}), Fano ${r.F.toFixed(2)} (${r.FT.toFixed(2)})`).join("; ") + `; "mean" P 0.2: Fano ${Fm.toFixed(2)}, ${Fd.toFixed(2)}`);
}

// ══ A3 ══ bağımsız benzetim: her tıklama P ile, üstel gecikmeli (ort. 20 kapı) yeni bir tıklama planlar
{
  const r = mulberry32(640), P = 0.2, p = 0.002, W = 2e4, NW = 1500, due = new Map(), x = [];
  let g = 0, prim = 0;
  for (let w = 0; w < NW; w++) { let c = 0; for (let i = 0; i < W; i++, g++) { let k = due.get(g) || 0; if (k) due.delete(g); if (r() < p) { k++; prim++; } for (; k > 0; k--) { c++; if (r() < P) { const d = g + 1 + Math.floor(-20 * Math.log(1 - r())); due.set(d, (due.get(d) || 0) + 1); } } } x.push(c); }
  const gain = mean(x) * NW / prim, F = fano(x), FT = (1 + P) / (1 - P), se = FT * Math.sqrt(2 / NW);
  chk("A3 Kapı kapı benzetim aynı ortalama ve Fano'yu veriyor (P 0,2)", Math.abs(gain - 1.25) < 0.02 && Math.abs(F - FT) < 5 * se, `×${gain.toFixed(3)} (1.250), Fano ${F.toFixed(2)} ± ${se.toFixed(2)} (${FT.toFixed(2)})`);
}

// ══ A4 ══
{
  const P = 0.12, rows = [undefined, SRC].map((src) => {
    const a = sample(8e6, 21, {}, src), b = sample(8e6, 21, { afterpulseProb: P, afterpulseModel: "chain" }, src), n = b.siftedKeyBits.length, q = (1 - P) * a.qber + P / 2;
    const sd = Math.sqrt(q * (1 - q) * (1 + P) / (1 - P) * (1 / n + 1 / a.siftedKeyBits.length)), alt = b.recon.bobBases.reduce((s, v, i, B) => s + (i && v === B[i - 1] ? 1 : 0), 0) / (b.recon.bobBases.length - 1);
    const pz = src ? src.pZ : 0.5, s0 = pz * pz + (1 - pz) ** 2, altT = P + (1 - P) * s0; // komşu iki tıklamanın bazı aynı: ard-darbe ise kesin
    const ones = b.bobKeyBits.reduce((s, v, i, B) => s + (i && v === B[i - 1] ? 1 : 0), 0) / (n - 1), al = b.siftedKeyBits.reduce((s, v, i, B) => s + (i && v === B[i - 1] ? 1 : 0), 0) / (n - 1);
    return { n, qb: b.qber, q, z: (b.qber - q) / sd, zAlt: (alt - altT) / Math.sqrt(altT * (1 - altT) / b.recon.bobBases.length), bob: ones, alice: al, sdB: 0.5 / Math.sqrt(n) };
  });
  chk("A4 QBER = (1 − P)·e + P/2; Bob'un bazı ve biti doğuran tıklamayla aynı, Alice'inki bağımsız", rows.every((r) => Math.abs(r.z) < 5 && Math.abs(r.zAlt) < 5 && r.bob > 0.5 + 10 * r.sdB && Math.abs(r.alice - 0.5) < 5 * r.sdB),
    rows.map((r, i) => `${i ? "decoy" : "tek-foton"}: QBER ${pc(r.qb)} (${pc(r.q)}, z ${r.z.toFixed(2)}), komşu Bob biti aynı ${pc(r.bob, 1)}, Alice ${pc(r.alice, 1)}`).join("; "));
}

// ══ A5 ══
{
  const c = sample(2e7, 31, { afterpulseProb: 0.15, afterpulseModel: "chain" }, SRC).events.perClass, n = c.reduce((s, k) => s + k.nAp, 0), sig = c.reduce((s, k) => s + k.nSig, 0);
  const z = c.map((k, i) => (k.nAp - n * SRC.p[i]) / Math.sqrt(n * SRC.p[i] * (1 - SRC.p[i])));
  chk("A5 Ard-darbe sınıfları p_k ile dağılıyor", z.every((v) => Math.abs(v) < 5), `${n} ard-darbe, paylar ${c.map((k) => pc(k.nAp / n, 1)).join(" / ")} (sinyal payları ${c.map((k) => pc(k.nSig / sig, 1)).join(" / ")})`);
}

// ══ A6 ══
{
  const P = 0.2, D = 300, N = 4e6, a = sample(N, 41, {}), b = sample(N, 41, { afterpulseProb: P, afterpulseModel: "chain", deadTimeGates: D }), n0 = a.recon.matched.length, p = n0 / N;
  const m = p / (1 - P) / (1 + p / (1 - P) / 4 * D) * N, z = (b.recon.matched.length - m) / Math.sqrt(m * (1 + P) / (1 - P) * 2);
  // çevrim denkliği: dedektör başına kayıtlı hız r = m/4N; ölü pay r·D; birincil tıklama yalnız canlıyken
  const r = m / 4 / N, bal = r - p / 4 * (1 - r * D) / (1 - P);
  chk("A6 Ölü zamanla hız kapalı biçimde", Math.abs(z) < 5 && Math.abs(bal) < 1e-12, `${b.recon.matched.length} / ${m.toFixed(0)} tıklama, z ${z.toFixed(2)}`);
}

// ══ A7 ══
{
  const o = { ...EVENT, afterpulseModel: "chain" }, a = run("A7", { ...o, afterpulseProb: 0.02 }), b = run("A7", { ...o, afterpulseProb: 0.25 }), d = run("A7d", { ...DECOY, afterpulseModel: "chain", afterpulseProb: 0.01 });
  chk("A7 Oturum: P %2 ve decoy %1 teslim; P %25 anahtar vermeden duruyor", [a, d].every((r) => r.status === "DELIVERED" && r.decoded === "Merhaba Dünya") && b.status !== "DELIVERED" && !(b.otpKeyBits || []).length, `${a.status}, ${d.status}; P %25 → ${b.status} (${b.code})`);
}

// ══ A8 ══
{
  const thr = (f) => { try { f(); return false; } catch (_) { return true; } };
  const t = { "bilinmeyen model": () => run("A8", { ...EVENT, afterpulseModel: "x", afterpulseProb: 0.01 }), "P verilmedi": () => run("A8", { ...EVENT, afterpulseModel: "chain" }), "P > 0,5": () => run("A8", { ...EVENT, afterpulseModel: "chain", afterpulseProb: 0.6 }), "P NaN": () => run("A8", { ...EVENT, afterpulseModel: "chain", afterpulseProb: NaN }),
    "darbe kipi": () => run("A8", { afterpulseModel: "chain", afterpulseProb: 0.01 }), "darbe örnekleyicisi": () => new Q(1).deriveSiftedKey(rb("z")(64), 10, false, mulberry32(1), { ...ctx, afterpulseProb: 0.01, afterpulseModel: "chain" }) };
  const bad = Object.keys(t).filter((k) => !thr(t[k]));
  chk("A8 Geçersiz ayar ve darbe kipi reddediliyor", bad.length === 0, bad.length ? `kabul edildi: ${bad.join(", ")}` : Object.keys(t).join(", "));
}

const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
chk("Çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı", fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8").includes(coreSha), coreSha.slice(0, 16) + "…");
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v64_afterpulse_chain.json"), JSON.stringify(out, null, 2));
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
