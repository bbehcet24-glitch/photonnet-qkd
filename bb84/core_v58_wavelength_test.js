#!/usr/bin/env node
"use strict";
/**
 * core_v58_wavelength_test.js — çekirdek v5.8 kabul testi: bağlantı dalga boyu oturuma taşınıyor (routeHopChannels)
 * ═══════════════════════════════════════════════════════════════════
 * Gerekçe: docs/NETWORK_PLANNER.md. v5.7'ye kadar oturum her bağlantıyı 1550 nm sayıyordu; haritadaki 1310 ve 850 nm
 * bağlantılar olduğundan iyi görünüyordu. routeHopChannels(segs, nHops) her eşit atlamanın kestiği bağlantı parçalarından
 * dalga boyu fazlasını (WL[nm].loss − WL[1550].loss) · km hesaplar; fazlası olmayan atlama null (varsayılan model).
 *
 *   W1 Tamamı 1550 nm rota: her atlama null ve oturum v5.7 ile bit bit aynı (darbe modu; 85 km/1, 452 km/8, 180 km/3 —
 *      özetler v5.7 çekirdeğinde, d141cef6…534d19, kaydedildi; 452 km rotası null dizisiyle de aynı).
 *   W2 Bölme aritmetiği: iki elle hesaplanmış örnek (sınırı kesen atlama dahil), baseDbPerKm yolu; rastgele 200 rotada
 *      atlamaların fazlası toplamı Σ parça_km · fazla'ya eşit ve tüm atlamalar eşit uzunlukta.
 *   W3 Oturumda: 1310 nm parçası olan atlamanın kaybı routeHopChannels'ın lossDb'si (hopChecks.fiberLossDb), 1550 nm
 *      atlamalarda null; olay modunda algılama oranı oranı 10^(−fazla/10) (|z| < 5).
 *   W4 850 nm'lik 50 km'lik parça bir atlamayı 127 dB'ye çıkarır: oturum anahtar üretmeden durur (fail-closed).
 *   W5 Geçersiz girdi fail-closed: bilinmeyen dalga boyu, boş rota, negatif km, tamsayı olmayan atlama sayısı.
 *   + çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DP = require("./detector_profile.js");
DP.pinDetectorProfile("snspd", "W1–W4 SNSPD ile");
const core = require("./photonnet_core.js");
const { SecureMessageSession: S, QuantumKeyDistribution: Q, routeHopChannels: RHC, WL } = core;

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const rbFor = (tag) => { let ctr = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(`${tag}:${ctr++}`).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const ctx = { isNight: true, freeSpace: false, detectorProfile: "snspd" };
const sha = (o) => crypto.createHash("sha256").update(JSON.stringify(o)).digest("hex");
const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
const sd = (r) => sha({ s: r.status, c: r.code, hop: r.hopChecks.map((x) => ({ sifted: x.sifted, tested: x.tested, n: x.n, ell: x.ell, q: x.qTest, lossDb: x.fiberLossDb })),
  otp: r.otpKeyBits ? r.otpKeyBits.join("") : null });
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

// ══ W1 ══
{
  // 452 km özeti v6.1'de yenilendi: bu oturumda bir atlama yeniden değerlendiriliyor ve v6.0'a kadar önceki turun Cascade
  // sızıntısı ℓ'den düşülmüyordu (CORE_CHANGELOG v6.1). 85 ve 180 km özetleri v5.7'de kaydedilenlerdir.
  const want = { 85: "b1ad8c92bbb289489a7552728bcc1fdac3cf1d706980a94b1edb1182b3f8348e", 452: "4e1ab8696176830d52b6da78d371625c8beddc078ca97ba210f7ff3f1f10cefd",
    180: "db0171997931975067ba39b449bd9d328bed87800e165e1b3dea2fcb675373b7" };
  const rows = []; let ok = true;
  for (const [km, n, seed] of [[85, 1, 3], [452, 8, 5], [180, 3, 7]]) {
    const hc = RHC([{ km, nm: 1550 }], n);
    const base = { msg: "Merhaba Dünya", totalKm: km, nHops: n, evesdrop: false, detectorCtx: ctx, entropyBits: rbFor("w" + km), publicSeed: seed, opts: { ecProtocol: "cascade-1993" } }; // v6.6: özetler eski Cascade ile kayıtlı
    const d0 = sd(new S(base).run());
    const d1 = km === 452 ? sd(new S({ ...base, entropyBits: rbFor("w" + km), hopChannels: hc }).run()) : d0;
    const same = hc.every((x) => x === null) && d0 === want[km] && d1 === want[km];
    ok = ok && same; rows.push(`${km} km/${n}: ${same ? "aynı" : "FARKLI"} (${d0.slice(0, 10)}…)`);
  }
  chk("W1 Tamamı 1550 nm rotada her atlama null ve oturum kayıtlı özetle bit bit aynı (85 km/1 ve 180 km/3: v5.7; 452 km/8 null dizisiyle: v6.1)", ok, rows.join(" · "));
}

// ══ W2 ══
{
  const a = RHC([{ km: 100, nm: 1550 }, { km: 50, nm: 1310 }], 3), b = RHC([{ km: 70, nm: 1550 }, { km: 50, nm: 850 }], 2);
  const c = RHC([{ km: 30, nm: 1310 }], 1, { baseDbPerKm: 0.17 });
  let ok = a[0] === null && a[1] === null && near(a[2].excessDb, 7.5) && near(a[2].lossDb, -10 * Math.log10(Q.fiberEta(50)) + 7.5)
    && b[0] === null && near(b[1].excessDb, 115) && near(c[0].lossDb, 0.17 * 30 + 4.5);
  let r = 12345; const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  const nms = Object.keys(WL).map(Number);
  let worst = 0;
  for (let t = 0; t < 200; t++) {
    const segs = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => ({ km: 1 + rnd() * 400, nm: nms[Math.floor(rnd() * nms.length)] }));
    const n = 1 + Math.floor(rnd() * 20);
    const hc = RHC(segs, n);
    const want = segs.reduce((s, x) => s + x.km * (WL[x.nm].loss - WL[1550].loss), 0);
    const got = hc.reduce((s, x) => s + (x ? x.excessDb : 0), 0);
    const tot = segs.reduce((s, x) => s + x.km, 0);
    worst = Math.max(worst, Math.abs(got - want) / Math.max(1, want));
    ok = ok && hc.length === n && hc.every((x) => !x || near(x.km, tot / n, 1e-9));
  }
  ok = ok && worst < 1e-9;
  chk("W2 Bölme aritmetiği: elle hesaplanmış örnekler (sınırı kesen atlama, baseDbPerKm) ve 200 rastgele rotada fazla toplamı korunuyor, atlamalar eşit",
    ok, `[100 km 1550 + 50 km 1310] / 3 → null, null, +${a[2].excessDb.toFixed(2)} dB · [70 + 50 km 850] / 2 → null, +${b[1].excessDb.toFixed(1)} dB · en büyük göreli hata ${worst.toExponential(1)}`);
}

// ══ W3 ══
{
  const segs = [{ km: 100, nm: 1550 }, { km: 50, nm: 1310 }], hc = RHC(segs, 3);
  const r = new S({ msg: "Merhaba Dünya", totalKm: 150, nHops: 3, evesdrop: false, detectorCtx: ctx, entropyBits: rbFor("w3"), publicSeed: 11, hopChannels: hc,
    opts: { channelMode: "event", roundPulses: 2 ** 16, maxPulses: 2 ** 26 } }).run();
  const lossOk = r.hopChecks[0].fiberLossDb == null && r.hopChecks[1].fiberLossDb == null && near(r.hopChecks[2].fiberLossDb, hc[2].lossDb);
  // Algılama oranı: aynı darbe sayısıyla 50 km 1550 nm ve 50 km 1310 nm (olay modu, tek atlama)
  const Np = 1 << 24, q = new Q(9);
  const e0 = q.deriveSiftedKeyEvents(Np, 50, false, core.mulberry32(1), { ...ctx }, rbFor("a"));
  const e1 = q.deriveSiftedKeyEvents(Np, 50, false, core.mulberry32(2), { ...ctx, channelEta: Math.pow(10, -hc[2].lossDb / 10) }, rbFor("b"));
  const s0 = e0.events.nSig, s1 = e1.events.nSig, ratio = s1 / s0, want = Math.pow(10, -hc[2].excessDb / 10);
  const z = (ratio - want) / (want * Math.sqrt(1 / s1 + 1 / s0));
  chk("W3 Oturumda 1310 nm parçalı atlamanın kaybı routeHopChannels'ın lossDb'si, 1550 nm atlamalarda varsayılan; sinyal tıklama oranı 10^(−fazla/10) (|z| < 5)",
    lossOk && Math.abs(z) < 5 && r.status === "DELIVERED",
    `atlama kayıpları ${r.hopChecks.map((x) => x.fiberLossDb == null ? "varsayılan" : x.fiberLossDb.toFixed(2) + " dB").join(" / ")} · oran ${ratio.toFixed(4)}, beklenen ${want.toFixed(4)} (z ${z.toFixed(2)}) · ${r.status}`);
}

// ══ W4 ══
{
  const hc = RHC([{ km: 70, nm: 1550 }, { km: 50, nm: 850 }], 2);
  const r = new S({ msg: "Merhaba Dünya", totalKm: 120, nHops: 2, evesdrop: false, detectorCtx: ctx, entropyBits: rbFor("w4"), publicSeed: 13, hopChannels: hc }).run();
  chk("W4 850 nm'lik parça atlamayı 127 dB'ye çıkarıyor: oturum anahtar üretmeden duruyor (fail-closed)",
    r.status === "ABORTED" && !r.otpKeyBits, `atlama 1: ${hc[1].lossDb.toFixed(1)} dB → ${r.status} ${r.code}`);
}

// ══ W5 ══
{
  const throws = (f) => { try { f(); return false; } catch (_) { return true; } };
  const cases = {
    "nm 1000": throws(() => RHC([{ km: 10, nm: 1000 }], 1)),
    "boş rota": throws(() => RHC([], 1)),
    "km −5": throws(() => RHC([{ km: -5, nm: 1550 }], 1)),
    "nHops 2,5": throws(() => RHC([{ km: 10, nm: 1550 }], 2.5)),
    "nHops 0": throws(() => RHC([{ km: 10, nm: 1550 }], 0)),
  };
  chk("W5 Geçersiz girdi fail-closed (istisna)", Object.values(cases).every(Boolean), Object.entries(cases).map(([k, v]) => `${k}: ${v ? "red" : "KABUL"}`).join(" · "));
}

const changelog = fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8");
chk("Çekirdek hash'i docs/CORE_CHANGELOG.md'de kayıtlı", changelog.includes(coreSha), coreSha.slice(0, 16) + "…");

out.passed = out.checks.filter((x) => x.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v58_wavelength.json"), JSON.stringify(out, null, 2));
for (const x of out.checks) console.log(`${x.ok ? "✓" : "✗"} ${x.name}\n    ${x.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
