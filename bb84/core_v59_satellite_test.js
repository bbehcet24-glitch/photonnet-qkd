#!/usr/bin/env node
"use strict";
/**
 * core_v59_satellite_test.js — çekirdek v5.9 kabul testi: uydu aşağı-bağlantı kanalında isteğe bağlı açısal işaretleme
 * ve görüş-sınırlı alıcı bağlaması (SatelliteDownlinkChannel), eğik yol Fried parametresi (ScintillationModel)
 * ═══════════════════════════════════════════════════════════════════
 * Gerekçe: docs/REPRODUCTION_MICIUS2017.md. Kanal kaybı ufka doğru ölçülenden az kalıyordu; modelde yükseltiyle artan tek
 * kayıp hava kütlesiydi ve işaretleme yalnız UI kaydırıcısının sezgisel eşlemesiyle verilebiliyordu.
 *
 *   T1 Yeni seçenekler verilmezse v5.8 ile bit bit aynı: 10 durumluk link() ızgarası ve uydu + 2 fiber atlamalı bir
 *      hibrit oturum (özetler v5.8 çekirdeğinde, 4970cfde…5f98d1, kaydedildi).
 *   T2 friedParameter Kolmogorov ölçeklemesine uyar: r0 ∝ λ^(6/5) ve r0 ∝ (sin el)^(3/5) (göreli hata < 1e-9); varsayılan
 *      türbülansta (0,4) 500 nm'de tepe r0 5–20 cm aralığında (iyi bir gözlemevi gecesi mertebesi).
 *   T3 Görüş-sınırlı bağlama: çok geniş görüş alanında η_c → 1; görüş alanıyla monoton artar; aynı görüş alanında ufka
 *      doğru ve türbülans arttıkça azalır.
 *   T4 Açısal işaretleme: ışın kayması θ·0,5·σ_χ olduğundan η_point = 1/(1 + 4σ²/θ² + σ_χ²); σ = 0'da 1/(1 + σ_χ²), σ = θ/2'de
 *      1/(2 + σ_χ²); mesafeden bağımsız (aynı yükseltide σ_χ² sabit).
 *   T5 Geçersiz seçenekler fail-closed: negatif σ, sıfır ya da sonlu olmayan görüş alanı.
 *   + çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DP = require("./detector_profile.js");
DP.pinDetectorProfile("snspd", "T1 hibrit oturum SNSPD ile");
const core = require("./photonnet_core.js");
const { SatelliteDownlinkChannel: SDC, LeoPassGeometry: LPG, ScintillationModel: SM, SecureMessageSession: S } = core;

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const sha = (o) => crypto.createHash("sha256").update(JSON.stringify(o)).digest("hex");
const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const cn2 = (t) => Math.pow(10, -17 + 4 * t);

// ══ T1 ══
{
  const ch = new SDC(), pass = new LPG({ altitudeKm: 550, maxElevationDeg: 75 });
  const grid = [];
  for (const t of [-200, -60, 0, 60, 150]) for (const env of [{}, { turbulenceStrength: 0.8, pointingPrecision: 0.2 }]) grid.push(ch.link(pass.state(t), env));
  const r = new S({ msg: "Merhaba Dünya", totalKm: 120, nHops: 3, evesdrop: false, detectorCtx: { isNight: true, freeSpace: false, detectorProfile: "snspd" }, entropyBits: rb("h"), publicSeed: 4,
    hopChannels: [{ kind: "free-space", pass, passTimeS: 0, env: { turbulenceStrength: 0.4, pointingPrecision: 0.7 } }, { kind: "fiber", km: 60 }, { kind: "fiber", km: 60 }], opts: { maxPulses: 2 ** 24, ecProtocol: "cascade-1993" } }).run(); // v6.6: özet eski Cascade ile kayıtlı
  const dl = sha(grid), ds = sha({ s: r.status, c: r.code, h: r.hopChecks.map((x) => ({ n: x.n, ell: x.ell, q: x.qTest, s: x.sifted })), otp: r.otpKeyBits ? r.otpKeyBits.join("") : null });
  chk("T1 Yeni seçenekler verilmezse v5.8 ile bit bit aynı (link() ızgarası, uydu + fiber hibrit oturum)",
    dl === "38749401d9bc32cd57cd79dc0ee92f132e74ac71f2bbe2fa2b13f1fe70c376b3" && ds === "fa81c4f551e8e381795ccdc5b8678f4455e92ab57f108c6853cc235247f75e56",
    `link ${dl.slice(0, 10)}…, oturum ${ds.slice(0, 10)}… (${r.status})`);
}

// ══ T2 ══
{
  const g = cn2(0.4);
  const lam = SM.friedParameter(1000, 60, g) / SM.friedParameter(500, 60, g), lamWant = Math.pow(2, 6 / 5);
  const el = SM.friedParameter(850, 30, g) / SM.friedParameter(850, 90, g), elWant = Math.pow(0.5, 3 / 5);
  const r0z = SM.friedParameter(500, 90, g);
  chk("T2 Fried parametresi Kolmogorov ölçeklemesine uyuyor (λ^(6/5), (sin el)^(3/5)); varsayılan türbülansta 500 nm tepe r0 5–20 cm",
    Math.abs(lam / lamWant - 1) < 1e-9 && Math.abs(el / elWant - 1) < 1e-9 && r0z > 0.05 && r0z < 0.2,
    `λ oranı ${lam.toFixed(6)} (beklenen ${lamWant.toFixed(6)}), yükselti oranı ${el.toFixed(6)} (beklenen ${elWant.toFixed(6)}), r0(500 nm, tepe) ${(100 * r0z).toFixed(1)} cm`);
}

// ══ T3 ══
{
  const st = (el) => ({ rangeKm: 800, elevationDeg: el });
  const c = (fov, el, t = 0.4) => new SDC({ wavelengthNm: 848.6, rxFovRad: fov }).link(st(el), { turbulenceStrength: t, pointingPrecision: 0.7 }).etaCoupling;
  const wide = c(1e-2, 20), fovs = [2e-6, 5e-6, 10e-6, 20e-6, 50e-6].map((f) => c(f, 30)), els = [80, 50, 30, 15].map((e) => c(5e-6, e));
  const turb = [0.2, 0.4, 0.6].map((t) => c(5e-6, 30, t));
  const mono = (xs, up) => xs.every((x, i) => i === 0 || (up ? x > xs[i - 1] : x < xs[i - 1]));
  chk("T3 Görüş-sınırlı bağlama: geniş görüş alanında η_c → 1; görüş alanıyla artar; ufka doğru ve türbülansla azalır",
    wide > 0.9999 && mono(fovs, true) && mono(els, false) && mono(turb, false),
    `10 mrad, 20°: ${wide.toFixed(6)} · görüş alanı 2–50 µrad (30°): ${fovs.map((x) => x.toFixed(3)).join(" → ")} · 5 µrad, yükselti 80→15°: ${els.map((x) => x.toFixed(3)).join(" → ")} · türbülans 0,2→0,6: ${turb.map((x) => x.toFixed(3)).join(" → ")}`);
}

// ══ T4 ══
{
  const th = 7.5e-6, env = { turbulenceStrength: 0.4, pointingPrecision: 0.7 };
  const l0 = new SDC({ beamDivergenceRad: th, pointingSigmaRad: 0 }).link({ rangeKm: 600, elevationDeg: 60 }, env);
  const half = [500, 900, 1300].map((km) => new SDC({ beamDivergenceRad: th, pointingSigmaRad: th / 2 }).link({ rangeKm: km, elevationDeg: 60 }, env));
  const chi = l0.chiVariance;
  chk("T4 Açısal işaretleme: σ = 0'da η_point = 1/(1 + σ_χ²), σ = θ/2'de 1/(2 + σ_χ²), mesafeden bağımsız",
    Math.abs(l0.etaPoint - 1 / (1 + chi)) < 1e-12 && half.every((x) => Math.abs(x.etaPoint - 1 / (2 + x.chiVariance)) < 1e-12 && Math.abs(x.etaPoint - half[0].etaPoint) < 1e-12),
    `σ_χ² ${chi.toFixed(4)} · σ = 0: ${l0.etaPoint.toFixed(5)} · σ = θ/2 @ 500/900/1300 km: ${half.map((x) => x.etaPoint.toFixed(5)).join(" / ")}`);
}

// ══ T5 ══
{
  const throws = (o) => { try { new SDC(o); return false; } catch (_) { return true; } };
  const cases = { "σ −1 µrad": throws({ pointingSigmaRad: -1e-6 }), "görüş alanı 0": throws({ rxFovRad: 0 }), "görüş alanı NaN": throws({ rxFovRad: NaN }), "görüş alanı ∞": throws({ rxFovRad: Infinity }) };
  chk("T5 Geçersiz seçenekler fail-closed (istisna)", Object.values(cases).every(Boolean) && !throws({ pointingSigmaRad: 1.2e-6, rxFovRad: 10e-6 }),
    Object.entries(cases).map(([k, v]) => `${k}: ${v ? "red" : "KABUL"}`).join(" · "));
}

const changelog = fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8");
chk("Çekirdek hash'i docs/CORE_CHANGELOG.md'de kayıtlı", changelog.includes(coreSha), coreSha.slice(0, 16) + "…");

out.passed = out.checks.filter((x) => x.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v59_satellite.json"), JSON.stringify(out, null, 2));
for (const x of out.checks) console.log(`${x.ok ? "✓" : "✗"} ${x.name}\n    ${x.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
