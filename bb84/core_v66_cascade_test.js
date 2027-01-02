#!/usr/bin/env node
"use strict";
/**
 * core_v66_cascade_test.js — çekirdek v6.6 kabul testi: verimli Cascade
 * ═══════════════════════════════════════════════════════════════════
 *   K1 Sızıntı sayımı eksiksiz: Alice'in bitlerine YALNIZ parite isteyebilen bağımsız bir Bob (bu dosyada, çekirdekten ayrı yazılmış),
 *      aynı permütasyonlarla ve çekirdeğin açıkladığı paritelerin kaydıyla aynı anahtara ulaşıyor; istediği parite sayısı leakedBits.
 *      Yani çekirdek, saymadığı bir bilgiyi kullanmıyor.
 *   K2 Verim: n = 10⁵'te f_EC, QBER %0,35–%10 aralığında ≤ 1,07; Lizbon deneyinin beş çalışma noktasında deneyin Cascade'inden düşük.
 *   K3 Güvenilirlik: küçük bloklarda uzlaşmama oranı 1993 sürümününkinden düşük ve ≤ %0,3.
 *   K4 ecProtocol "cascade-1993" v6.5 çekirdeğiyle bit bit aynı (düzeltilmiş anahtar, sızıntı, açıklanan pariteler); bilinmeyen ad reddediliyor.
 *   K5 Yanlış QBER tahmini (½×, 2×) ve kümelenmiş hatalar: uzlaşma sürüyor, f_EC ≤ 1,15.
 *   K6 Oturum: ℓ ölçülen sızıntıyla; aynı oturumda 1993 sürümüne göre ℓ büyüyor, çözülen mesaj aynı.
 * Referanslar: Martinez-Mateo ve ark., arXiv:1407.3257; Lizbon deneyi arXiv:2611.41427 Tablo 1 (docs/REPRODUCTION_BLIND_RATES.md).
 */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
if (!process.env.CORE_UNDER_TEST) require("./detector_profile.js").pinDetectorProfile("snspd", "K6 SNSPD ile");
const core = require(process.env.CORE_UNDER_TEST || "./photonnet_core.js"), { CascadeReconciliation: C, SecureMessageSession: S, QKDSecurityProof: P, mulberry32 } = core;
const out = { generatedAt: new Date().toISOString(), checks: [] }, chk = (name, ok, detail) => out.checks.push({ name, ok: !!ok, detail });
const pair = (n, q, seed) => { const r = mulberry32(seed), A = Array.from({ length: n }, () => (r() < 0.5 ? 1 : 0)); let e = 0; const B = A.map((b) => (r() < q ? (e++, b ^ 1) : b)); return { A, B, e }; };
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]), sha = (x) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 24);

// ══ K4 ══ (referans kaydı: CORE_UNDER_TEST=<v6.5 çekirdeği>)
{
  const got = [[50, 0.03], [777, 0.1], [4000, 0.01], [4000, 0.05], [20000, 0.03]].map(([n, q], i) => {
    const { A, B } = pair(n, q, 6640 + i), t = [], r = C.reconcile(A, B, Math.max(q, 0.005), mulberry32(64 + i), { protocol: "cascade-1993", onParity: (a, b) => t.push(a, b) });
    return sha([r.correctedBobBits, r.leakedBits, r.residualErrors, t]);
  });
  if (process.env.CORE_UNDER_TEST) { console.log(JSON.stringify(got)); process.exit(0); }
  const REF = ["09965709c395aac5213ef559","0838a6de7a388b6920fe79c6","9ec8c7ea3e13bb79465afa71","026f502f15158c7fe7405abc","a9966621c6ac6eb432102847"];
  let bad = null; try { C.reconcile([1, 0], [1, 0], 0.01, mulberry32(1), { protocol: "yok" }); } catch (e) { bad = e.name; }
  chk("K4 cascade-1993 v6.5 ile bit bit aynı (anahtar, sızıntı, parite kaydı); bilinmeyen protokol adı reddediliyor", eq(got, REF) && bad === "RangeError", `${got.filter((g, i) => g === REF[i]).length}/${REF.length} eşleşti; bilinmeyen ad: ${bad}`);
}

// ══ K1 ══
/**
 * Bağımsız Bob: Alice'e yalnız ask(perm, lo, hi) ile parite sorar. Hangi paritelerin zaten bilindiğini, [lo, hi) aralıklarının önek
 * farkları üzerinden bir aralık tablosuyla kendisi izler; çekirdeğin known[] dizisini kullanmaz. Düzeltme sırası çekirdeğinkiyle
 * aynıdır (en erken geçiş, o geçişte en önce bozulan blok), çünkü sorulan pariteler sıraya bağlıdır.
 */
function independentBob(B, n, q, rng, passes, ask) {
  const bob = B.slice(), pw = (x) => 2 ** Math.ceil(Math.log2(x)), half = Math.ceil(n / 2), T = []; let total = 0;
  const par = (perm, lo, hi) => { let x = 0; for (let i = lo; i < hi; i++) x ^= bob[perm[i]]; return x; };
  for (let p = 0; p < passes; p++) {
    const perm = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    const k = p === 0 ? Math.min(n, pw(1 / q)) : p === 1 ? Math.min(half, pw(4 / q)) : half, know = new Map(), blocks = []; let acc = 0;
    for (let lo = 0; lo < n; lo += k) {
      const hi = Math.min(n, lo + k), a = p > 0 && hi === n ? total ^ acc : ask(perm, lo, hi);
      acc ^= a; know.set(`${lo}:${hi}`, a); blocks.push([lo, hi]);
    }
    if (p === 0) total = acc;
    const t0 = { perm, know, blocks, k, odd: [] }; T.push(t0);
    for (const b of blocks) if (know.get(b.join(":")) !== par(perm, ...b)) t0.odd.push(b);
    for (let again = true; again;) {
      again = false;
      for (const t of T) {
        if (!t.odd.length) continue;
        let [lo, hi] = t.odd[0];
        while (hi - lo > 1) {
          const m = lo + Math.ceil((hi - lo) / 2), L = `${lo}:${m}`, whole = t.know.get(`${lo}:${hi}`);
          if (!t.know.has(L)) { t.know.set(L, ask(t.perm, lo, m)); t.know.set(`${m}:${hi}`, whole ^ t.know.get(L)); }
          if (t.know.get(L) !== par(t.perm, lo, m)) hi = m; else lo = m;
        }
        const x = t.perm[lo]; bob[x] ^= 1; again = true;
        for (const u of T) { // x'i içeren blokların uyuşmazlığı döner
          const b = u.blocks[Math.floor(u.perm.indexOf(x) / u.k)], i = u.odd.indexOf(b), d = u.know.get(b.join(":")) !== par(u.perm, ...b);
          if (d && i < 0) u.odd.push(b); else if (!d && i >= 0) u.odd.splice(i, 1);
        }
        break;
      }
    }
  }
  return bob;
}
{
  const rows = [[1, 0.05], [2, 0.3], [37, 0.1], [500, 0.02], [1200, 0.05], [2000, 0.01], [900, 0.11]].map(([n, q], i) => {
    const { A, B } = pair(n, q, 6610 + i); let asked = 0, sent = 0;
    const r = C.reconcile(A, B, q, mulberry32(61 + i), { onParity: () => sent++ });
    const bob = independentBob(B, n, q, mulberry32(61 + i), 16, (perm, lo, hi) => { asked++; let x = 0; for (let j = lo; j < hi; j++) x ^= A[perm[j]]; return x; });
    return { n, leak: r.leakedBits, asked, sent, same: eq(bob, r.correctedBobBits), conv: r.converged };
  });
  chk("K1 Alice'ten yalnız parite alabilen bağımsız bir Bob aynı anahtara ulaşıyor ve tam leakedBits kadar parite istiyor; her biri kimlik doğrulama kaydına bir kez giriyor", rows.every((r) => r.same && r.sent === r.leak && r.asked === r.leak && r.conv),
    rows.map((r) => `n ${r.n}: ${r.leak} sayılan / ${r.asked} istenen`).join("; "));
}

// ══ K2 ══
const f = (n, q, R, seed, o = {}, est = q) => { let L = 0, H = 0, bad = 0; for (let s = 0; s < R; s++) { const { A, B, e } = pair(n, q, seed + s), r = C.reconcile(A, B, est, mulberry32(seed + 500 + s), o); L += r.leakedBits; H += n * P.h2(e / n); if (!r.converged) bad++; } return { f: L / H, bad: bad / R }; };
{
  const LIS = [[1.33, 0.00348, 1.12], [4.76, 0.00337, 1.112], [10.21, 0.00417, 1.123], [16.68, 0.0051, 1.121], [24.82, 0.0068, 1.136]].map(([dB, q, ref], i) => ({ dB, ref, ...f(1e5, q, 3, 66200 + 10 * i) }));
  const G = [0.01, 0.02, 0.03, 0.05, 0.08, 0.1].map((q, i) => ({ q, ...f(1e5, q, 3, 66300 + 10 * i) }));
  chk("K2 n = 10⁵: f_EC ≤ 1,07; Lizbon deneyinin beş noktasında deneyin Cascade'inden düşük", LIS.every((r) => r.f < r.ref && r.f <= 1.07) && G.every((r) => r.f <= 1.07 && r.f > 1),
    `Lizbon: ${LIS.map((r) => `${r.dB} dB ${r.f.toFixed(3)} (deney ${r.ref})`).join(", ")}; QBER: ${G.map((r) => `%${+(100 * r.q).toFixed(1)} ${r.f.toFixed(3)}`).join(", ")}`);
}

// ══ K3 ══
{
  const rows = [[300, 0.02, 4000], [1000, 0.005, 3000], [1000, 0.05, 3000], [4000, 0.05, 1500]].map(([n, q, R], i) => ({ n, q, yeni: f(n, q, R, 663000 + 1e5 * i), eski: f(n, q, R, 663000 + 1e5 * i, { protocol: "cascade-1993" }) }));
  chk("K3 Küçük bloklarda uzlaşmama ≤ %0,3 ve düşük QBER'de 1993 sürümününkinin onda birinden az", rows.every((r) => r.yeni.bad <= 0.003) && rows.slice(0, 2).every((r) => r.yeni.bad < r.eski.bad / 10),
    rows.map((r) => `n ${r.n}, %${100 * r.q}: %${(100 * r.yeni.bad).toFixed(2)} (1993: %${(100 * r.eski.bad).toFixed(2)})`).join("; "));
}

// ══ K5 ══
{
  const wrong = [0.5, 2].map((k, i) => ({ k, ...f(1e5, 0.03, 3, 66500 + 10 * i, {}, 0.03 * k) }));
  const r = mulberry32(6655), n = 1e5, A = Array.from({ length: n }, () => (r() < 0.5 ? 1 : 0)), B = A.slice(); let e = 0;
  for (let i = 0; i < n; i++) if (r() < 0.003) for (let j = 0; j < 10 && i < n; j++, i++) { B[i] ^= 1; e++; } // 10'luk kümeler, ~%3
  const c = C.reconcile(A, B, e / n, mulberry32(66)), fc = c.leakedBits / (n * P.h2(e / n));
  chk("K5 QBER tahmini yarısı ya da iki katıyken ve hatalar 10'luk kümelerdeyken uzlaşıyor, f_EC ≤ 1,15", wrong.every((x) => x.bad === 0 && x.f <= 1.15) && c.converged && fc <= 1.15, `${wrong.map((x) => `${x.k}× ${x.f.toFixed(3)}`).join(", ")}; kümelenmiş (QBER %${(100 * e / n).toFixed(1)}) ${fc.toFixed(3)}`);
}

// ══ K6 ══
{
  const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
  const run = (ecProtocol, i) => { const s = new S({ msg: "Merhaba Dünya", totalKm: 60, nHops: 1, evesdrop: false, detectorCtx: { isNight: true, freeSpace: false, detectorProfile: "snspd" }, entropyBits: rb("K6:" + i), publicSeed: i, opts: { channelMode: "event", roundPulses: 2 ** 22, maxPulses: 2 ** 32, misalignmentED: 0.02, source: { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.7 }, ecProtocol } }); const r = s.run(); return { r, s }; };
  const rows = [1, 2, 3].map((i) => { const a = run("cascade", i), b = run("cascade-1993", i), h = a.r.hopChecks[0], he = a.s.hopEps;
    return { ok: a.r.status === "DELIVERED" && b.r.status === "DELIVERED" && a.r.decoded === b.r.decoded && a.r.proof.ell === P.decoyKeyLength(h.decoy, a.r.leakEC, (he.epsPE + he.epsPA) / a.s.o.maxPeEvaluations, he.epsCor).ell && a.r.proof.ell > b.r.proof.ell && a.r.pulses === b.r.pulses, yeni: a.r.proof.ell, eski: b.r.proof.ell }; });
  chk("K6 Oturum: ℓ ölçülen sızıntıyla hesaplanıyor; aynı darbelerle 1993 sürümünden uzun anahtar, aynı mesaj", rows.every((x) => x.ok), rows.map((x) => `ℓ ${x.eski} → ${x.yeni} (+%${(100 * (x.yeni / x.eski - 1)).toFixed(1)})`).join("; "));
}

const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
chk("Çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı", fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8").includes(coreSha), coreSha.slice(0, 16) + "…");
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length; fs.writeFileSync(path.join(__dirname, "reports", "core_v66_cascade.json"), JSON.stringify(out, null, 2));
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`); console.log(`\n${out.passed}/${out.total} geçti`); process.exit(out.passed === out.total ? 0 : 1);
