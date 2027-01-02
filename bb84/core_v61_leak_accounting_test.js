#!/usr/bin/env node
"use strict";
/**
 * core_v61_leak_accounting_test.js — çekirdek v6.1 kabul testi: yeniden değerlendirmede Cascade sızıntısının birikmesi
 * ═══════════════════════════════════════════════════════════════════
 * v6.0'a kadar: Cascade yakınsayıp ölçülen sızıntıyla ℓ < mesaj biti çıkınca atlama AYNI bitleri tutup daha çok bit
 * topluyordu, ama ilk turda açık kanalda duyurulan pariteler sonraki ℓ'den düşülmüyordu. ℓ olduğundan büyük çıkıyordu.
 *
 *   A1 (tek-foton) ve A2 (decoy): ilk Cascade'in sızıntısı test kancasıyla büyütülür (ℓ yetmez, bitler tutulur); teslim
 *      edilen leakEC = tüm turların sızıntı toplamı ve ℓ bu toplamla yeniden hesaplanan değere eşit.
 *   A3 Yakınsamayan blok ATILIR; onun sızıntısı yeni bloğa taşınmaz (iki kip).
 *   A4 Kancasız, gürültülü kanal (60 km, e_d %4): teslim edilen her oturumda leakEC = tutulan bitlerin tüm turlarının toplamı;
 *      en az bir oturum gerçekten yeniden değerlendirilmiş olmalı (test boşa geçmesin).
 *      Uzlaşmış bitler yeniden uzlaştırılmaz: her Cascade çağrısı yalnız yeni bitleri alır; Alice ve Bob'un anahtarı aynıdır.
 *   A5 Yeniden değerlendirme yoksa oturum v6.0 ile bit bit aynı (özetler v6.0 çekirdeğinde, 8b3de41, kaydedildi).
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DP = require("./detector_profile.js");
DP.pinDetectorProfile("snspd", "A1–A5 SNSPD ile");
const core = require("./photonnet_core.js");
const { SecureMessageSession: S, QKDSecurityProof: P, CascadeReconciliation: C } = core;

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const sha = (o) => crypto.createHash("sha256").update(JSON.stringify(o)).digest("hex");
const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const ctx = { isNight: true, freeSpace: false, detectorProfile: "snspd" };
const DECOY = { channelMode: "event", roundPulses: 2 ** 24, maxPulses: 2 ** 36, source: { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.5 } };

/** Oturumu koşturur; her Cascade çağrısı kaydedilir. hook(sonuç, çağrıNo) sonucu değiştirebilir (yalnız test). */
function run(tag, seed, opts, hook) {
  const calls = [], orig = C.reconcile;
  C.reconcile = function (...a) { let r = orig.apply(C, a); if (hook) r = hook(r, calls.length, a[0].length) || r; calls.push({ n: a[0].length, leak: r.leakedBits, converged: r.converged }); return r; };
  try {
    const s = new S({ msg: "Merhaba Dünya", totalKm: 60, nHops: 1, evesdrop: false, detectorCtx: ctx, entropyBits: rb(tag), publicSeed: seed, opts });
    return { r: s.run(), calls, s };
  } finally { C.reconcile = orig; }
}
/** Son atılan (yakınsamayan) bloktan sonraki tüm turların sızıntısı: teslim edilen bitler hakkında açıklanan her parite. */
const disclosed = (calls) => { let t = 0; for (let i = calls.length - 1; i >= 0 && calls[i].converged; i--) t += calls[i].leak; return t; };
function ellOf(r, s, leak) {
  const he = s.hopEps, M = s.o.maxPeEvaluations, h = r.hopChecks[0];
  if (s.source) return P.decoyKeyLength(h.decoy, leak, (he.epsPE + he.epsPA) / M, he.epsCor).ell;
  return P.secureKeyLengthWithMu(h.n, h.qTest, h.mu, { epsCor: he.epsCor, epsPA: he.epsPA, realLeakEC: leak }).ell;
}
const kinds = [["A1", "tek-foton", {}], ["A2", "decoy", DECOY]];

// ══ A1, A2 ══
for (const [id, name, opts] of kinds) {
  // ilk turda ℓ kesin yetmesin: sızıntı bloktaki bit sayısı kadar (en kötü durum) sayılır
  const { r, calls, s } = run(id, 3, opts, (x, i, n) => (i === 0 ? { ...x, leakedBits: n } : null));
  const tot = disclosed(calls), ell = r.status === "DELIVERED" ? ellOf(r, s, tot) : null;
  chk(`${id} ${name}: tutulan bitlerin önceki parite sızıntısı ℓ'den düşülüyor`,
    r.status === "DELIVERED" && calls.length >= 2 && r.leakEC === tot && r.proof.ell === ell,
    `${r.code}; turlar ${calls.map((c) => `n ${c.n} sızıntı ${c.leak}`).join(" → ")}; leakEC ${r.leakEC} (açıklanan toplam ${tot}), ℓ ${r.proof && r.proof.ell} (toplamla ${ell})`);
}

// ══ A3 ══
{
  const rows = kinds.map(([, name, opts]) => {
    const { r, calls } = run(`A3${name}`, 5, opts, (x, i) => (i === 0 ? { ...x, converged: false, residualErrors: 1 } : null));
    return { name, ok: r.status === "DELIVERED" && calls.length >= 2 && !calls[0].converged && r.leakEC === disclosed(calls), t: `${name}: ${r.code}, atılan blok ${calls[0].leak} bit, leakEC ${r.leakEC} = ${disclosed(calls)}` };
  });
  chk("A3 Atılan (yakınsamayan) bloğun sızıntısı yeni bloğa taşınmıyor", rows.every((x) => x.ok), rows.map((x) => x.t).join("; "));
}

// ══ A4 ══
{
  const T = 40; let delivered = 0, multi = 0, bad = 0, over = 0, redo = 0, diff = 0;
  for (let i = 0; i < T; i++) {
    const { r, calls, s } = run(`A4:${i}`, i, { misalignmentED: 0.05 }); // v6.6: %4'te yeni Cascade ilk turda yetiyor, yineleme %5'te sınanır
    if (r.status !== "DELIVERED") continue;
    delivered++;
    const tot = disclosed(calls), last = calls[calls.length - 1].leak;
    if (tot > last) multi++;
    const live = calls.slice(calls.map((c) => c.converged).lastIndexOf(false) + 1); // yalnız yeni bitler: toplam ≤ üretilen elenmiş bit
    if (live.reduce((a, c) => a + c.n, 0) > r.hopChecks[0].sifted) redo++;
    const h = s.hops[0].result; if (h.keyA.join("") !== h.keyB.join("") || r.decoded !== "Merhaba Dünya") diff++;
    if (r.leakEC !== tot || r.proof.ell !== ellOf(r, s, tot)) { bad++; over = Math.max(over, r.proof.ell - ellOf(r, s, tot)); }
  }
  chk("A4 Gürültülü kanalda (e_d %5) teslim edilen her oturumun ℓ'si açıklanan tüm pariteleri içeriyor", delivered >= T * 0.9 && multi > 0 && bad === 0 && redo === 0 && diff === 0,
    `${T} oturum, ${delivered} teslim, ${multi} tanesi Cascade'i yineledi; eksik sayım ${bad}${bad ? ` (ℓ en çok ${over} bit fazla)` : ""}; yeniden uzlaştırılan ${redo}, anahtar/mesaj farkı ${diff}`);
}

// ══ A5 ══
{
  const REF = { "tek-foton": "88a81f0f78bb77729dc257c2241cc8a73bf8f22c849e354e6e82976516cdb0ef", decoy: "dbbe3c0f0ff2bca72bfcea27d2414d62b8d63a42079e332786cfa4b5a3869930" };
  const rows = kinds.map(([, name, opts]) => {
    const { r, calls } = run(`A5${name}`, 11, { ...opts, ecProtocol: "cascade-1993" }); // v6.6: özetler eski Cascade ile kayıtlı
    const d = sha({ s: r.status, c: r.code, h: r.hopChecks.map((x) => ({ n: x.n, ell: x.ell, q: x.qTest, leak: x.leakEC })), otp: r.otpKeyBits.join(""), spare: r.spareKeyBits.join("") });
    return { ok: calls.length === 1 && d === REF[name], t: `${name} ${d} (${calls.length} tur)` };
  });
  chk("A5 Tek turda teslim edilen oturum v6.0 ile bit bit aynı", rows.every((x) => x.ok), rows.map((x) => x.t).join("; "));
}

const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
chk("Çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı", fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8").includes(coreSha), coreSha.slice(0, 16) + "…");

out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(__dirname, "reports", "core_v61_leak_accounting.json"), JSON.stringify(out, null, 2));
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
console.log(`\n${out.passed}/${out.total} geçti`);
process.exit(out.passed === out.total ? 0 : 1);
