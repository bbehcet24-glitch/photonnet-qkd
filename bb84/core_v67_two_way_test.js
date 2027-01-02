#!/usr/bin/env node
"use strict";
/**
 * core_v67_two_way_test.js — çekirdek v6.7 kabul testi: Cascade'in iki yönlü iletişimi ℓ'de
 * ═══════════════════════════════════════════════════════════════════
 * Tupkary ve Lütkenhaus (arXiv:2307.00576): Bob'un Cascade yanıtları = Alice'in pariteleri ⊕ hata konumlarının (W = Z_A ⊕ Z_B)
 * pariteleri. Yani Eve'e W'yi vermek en az Bob'un yanıtları kadar bilgi verir; W açıklanmış sayılarak hesaplanan ℓ geçerlidir.
 *
 *   T1 (kuram, tek tur) 2 kübitlik durumlar, Eve arıtmayı tutar. Her durumda H(Z_A | E W) ≥ 1 − h(e_ph) (e_ph = P[X_A ≠ X_B]):
 *      W'yi bilmek faz hatasına dayanan sınırı bozmuyor. Bell-köşegen durumlarda H(Z_A | E W) = H(Z_A | E) (makalenin Bölüm IV B);
 *      Bell-köşegen olmayanlarda W Eve'e bilgi VERİYOR (H düşüyor) ama sınırın altına inmiyor — yani sınama boş değil.
 *   T2 (kuram) Boş darbe: Eve Bob'un bitini bilirse W ile Alice'inkini de bilir: H(Z_A | E W) = 0. s_Z,0 bu yüzden sayılmaz.
 *   T3 Oturum, decoy, s_Z,0 > 0 olan hat (100 km InGaAs): "two-way" ℓ'sinde s_Z,0 yok, "one-way"de var; "both-directions" sızıntısı Alice'in
 *      paritelerinin tam iki katı. Tek-foton oturumu "two-way" ile "one-way"de bit bit aynı (vacuum terimi yok).
 *   T4 "one-way" v6.6 çekirdeğiyle bit bit aynı (decoy oturumu); bilinmeyen muhasebe adı reddediliyor.
 * Sınır: T1 tek tur, asimptotik (von Neumann). Sonlu-anahtar sınırı için gerekçe operatör düzeyindedir (Z⊗Z ile X⊗X değişir),
 * tek turda sayısal olarak sınanır; hakemli bir sonlu-anahtar kanıtı değildir.
 */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
if (!process.env.CORE_UNDER_TEST) require("./detector_profile.js").pinDetectorProfile("snspd", "T3–T4 SNSPD ile");
const core = require(process.env.CORE_UNDER_TEST || "./photonnet_core.js"), { SecureMessageSession: S, QKDSecurityProof: P, CascadeReconciliation: C, mulberry32 } = core;
const out = { generatedAt: new Date().toISOString(), checks: [] }, chk = (name, ok, detail) => out.checks.push({ name, ok: !!ok, detail });
const sha = (x) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 24);
const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
const DECOY = { kind: "decoy", mu: [0.5, 0.1, 0], p: [0.5, 0.3, 0.2], pZ: 0.7 };

// ══ T4 ══ (referans: CORE_UNDER_TEST=<v6.6 çekirdeği>; orada ecAccounting yok, varsayılan = bugünün "one-way"i)
const t4run = (extra) => { const r = new S({ msg: "Merhaba Dünya", totalKm: 200, nHops: 1, evesdrop: false, detectorCtx: { isNight: true, freeSpace: false, detectorProfile: "snspd" }, entropyBits: rb("T4"), publicSeed: 67,
  opts: { channelMode: "event", roundPulses: 2 ** 24, maxPulses: 2 ** 36, source: DECOY, ...extra } }).run(); return { r, d: sha({ s: r.status, c: r.code, h: r.hopChecks.map((x) => ({ n: x.n, ell: x.ell, q: x.qTest, leak: x.leakEC })), otp: r.otpKeyBits ? r.otpKeyBits.join("") : null }) }; };
if (process.env.CORE_UNDER_TEST) { console.log(JSON.stringify(t4run({}).d)); process.exit(0); }

// ── 2 kübit + Eve (boyut 4): durum vektörü ψ[a][b][e], karmaşık ──
const cx = (re, im = 0) => ({ re, im });
/** Karmaşık Hermisyen n×n matrisin özdeğerleri: 2n×2n gerçek simetrik gömme + Jacobi (her özdeğer iki kez çıkar). */
function hermEig(Mre, Mim) {
  const n = Mre.length, N = 2 * n, A = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (_, j) => {
    const r = i % n, c = j % n, top = i < n, left = j < n;
    return top === left ? Mre[r][c] : top ? -Mim[r][c] : Mim[r][c];
  }));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0; for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) off += A[i][j] * A[i][j];
    if (off < 1e-26) break;
    for (let p = 0; p < N; p++) for (let q = p + 1; q < N; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < N; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < N; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
    }
  }
  const ev = A.map((r, i) => r[i]).sort((a, b) => a - b), outv = []; for (let i = 0; i < N; i += 2) outv.push((ev[i] + ev[i + 1]) / 2); return outv;
}
const H = (ps) => ps.reduce((s, p) => (p > 1e-15 ? s - p * Math.log2(p) : s), 0);
const vn = (re, im) => H(hermEig(re, im).map((x) => Math.max(0, x)));
/** Eve'in normalize edilmemiş durumu: seçilen (a, b) çiftlerinin toplamı. */
function rhoE(psi, pairs) {
  const re = [0, 1, 2, 3].map(() => [0, 0, 0, 0]), im = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  for (const [a, b] of pairs) for (let e = 0; e < 4; e++) for (let f = 0; f < 4; f++) {
    const x = psi[a][b][e], y = psi[a][b][f]; re[e][f] += x.re * y.re + x.im * y.im; im[e][f] += x.im * y.re - x.re * y.im;
  }
  return { re, im, tr: re[0][0] + re[1][1] + re[2][2] + re[3][3] };
}
const condEnt = (groups) => { // Σ_g H(g) … = H(X E) − H(E) için cq parçaları: groups = [[(a,b)…] her X değeri için]
  let hXE = 0; const ps = groups.map((g) => rhoE(psi0, g));
  for (const r of ps) if (r.tr > 1e-15) hXE += -r.tr * Math.log2(r.tr) + r.tr * vn(r.re.map((x) => x.map((v) => v / r.tr)), r.im.map((x) => x.map((v) => v / r.tr)));
  return hXE;
};
let psi0;
function entropies(psi) {
  psi0 = psi;
  const all = [[0, 0], [0, 1], [1, 0], [1, 1]], E = rhoE(psi, all), hE = vn(E.re, E.im);
  const hZE = condEnt([[[0, 0], [0, 1]], [[1, 0], [1, 1]]]);                            // Z_A
  const hZWE = condEnt([[[0, 0]], [[0, 1]], [[1, 0]], [[1, 1]]]);                        // (Z_A, W) ↔ (Z_A, Z_B)
  const hWE = condEnt([[[0, 0], [1, 1]], [[0, 1], [1, 0]]]);                            // W
  // e_ph = P[X_A ≠ X_B] = (1 − ⟨X⊗X⟩)/2
  let xx = 0; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let e = 0; e < 4; e++) { const u = psi[a][b][e], v = psi[1 - a][1 - b][e]; xx += u.re * v.re + u.im * v.im; }
  return { hZgE: hZE - hE, hZgEW: hZWE - hWE, eph: (1 - xx) / 2 };
}
const norm = (psi) => { let s = 0; for (const a of psi) for (const b of a) for (const x of b) s += x.re * x.re + x.im * x.im; const k = 1 / Math.sqrt(s); return psi.map((a) => a.map((b) => b.map((x) => cx(x.re * k, x.im * k)))); };
const gauss = (r) => Math.sqrt(-2 * Math.log(r() + 1e-300)) * Math.cos(2 * Math.PI * r());
const h2 = (x) => (x <= 0 || x >= 1 ? 0 : -x * Math.log2(x) - (1 - x) * Math.log2(1 - x));
/** Bell-köşegen durum: ağırlıklar Φ+, Φ−, Ψ+, Ψ−; Eve her Bell bileşenini kendi e-durumunda tutar. */
function bellDiag(w) {
  const s = Math.SQRT1_2, psi = [0, 1].map(() => [0, 1].map(() => [0, 1, 2, 3].map(() => cx(0))));
  const B = [[[0, 0, s], [1, 1, s]], [[0, 0, s], [1, 1, -s]], [[0, 1, s], [1, 0, s]], [[0, 1, s], [1, 0, -s]]];
  B.forEach((terms, i) => { for (const [a, b, c] of terms) psi[a][b][i] = cx(c * Math.sqrt(w[i])); }); return psi;
}

// ══ T1 ══
{
  const r = mulberry32(6701); let worst = Infinity, n = 0, bellGap = 0, leaky = 0, maxLeak = 0, nonTrivial = 0;
  for (let t = 0; t < 600; t++) {
    const eps = [0.02, 0.05, 0.1, 0.2, 0.35][t % 5];
    const base = bellDiag([1, 0, 0, 0]);
    const psi = norm(base.map((a) => a.map((b) => b.map((x) => cx(x.re + eps * gauss(r), x.im + eps * gauss(r))))));
    const m = entropies(psi); n++;
    const bound = 1 - h2(m.eph); if (bound > 0.05) nonTrivial++;
    worst = Math.min(worst, m.hZgEW - bound);
    if (m.hZgE - m.hZgEW > 1e-6) { leaky++; maxLeak = Math.max(maxLeak, m.hZgE - m.hZgEW); }
  }
  for (let t = 0; t < 200; t++) { const w = [0, 1, 2, 3].map(() => r() ** 3), s = w.reduce((a, b) => a + b); const m = entropies(bellDiag(w.map((x) => x / s))); bellGap = Math.max(bellGap, Math.abs(m.hZgE - m.hZgEW)); worst = Math.min(worst, m.hZgEW - (1 - h2(m.eph))); }
  chk("T1 800 durumda H(Z_A|E W) ≥ 1 − h(e_ph); Bell-köşegen durumlarda W hiç bilgi vermiyor; öteki durumların bir kısmında veriyor ama sınırın altına indirmiyor",
    worst >= -1e-7 && bellGap < 1e-7 && leaky > 50 && nonTrivial > 300,
    `en küçük pay ${worst.toExponential(2)} bit; Bell-köşegen 200 durumda en büyük fark ${bellGap.toExponential(1)}; W'nin bilgi verdiği ${leaky}/${n} durum (en çok ${maxLeak.toFixed(3)} bit); sınırı 0,05'ten büyük ${nonTrivial}`);
}

// ══ T2 ══
{
  // Alice'in biti rastgele, Bob'unki ondan bağımsız ve Eve'in kopyasında (boş darbe: Bob'un tıklaması Eve'den gelir)
  const psi = [0, 1].map(() => [0, 1].map(() => [0, 1, 2, 3].map(() => cx(0))));
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) psi[a][b][b] = cx(0.5);
  const m = entropies(psi);
  chk("T2 Boş darbe: Eve Bob'un bitini biliyorsa H(Z_A|E) = 1 ama H(Z_A|E W) = 0 — s_Z,0 iki yönlü hata düzeltmede sayılamaz", Math.abs(m.hZgE - 1) < 1e-9 && Math.abs(m.hZgEW) < 1e-9, `H(Z_A|E) ${m.hZgE.toFixed(6)}, H(Z_A|E W) ${m.hZgEW.toFixed(6)}`);
}

// ══ T3 ══
{
  const runS = (acc, src, km, prof, tag) => { let leakA = 0; const orig = C.reconcile; C.reconcile = function (...a) { const x = orig.apply(C, a); leakA += x.leakedBits; return x; };
    try { return { r: new S({ msg: "Merhaba Dünya", totalKm: km, nHops: 1, evesdrop: false, detectorCtx: { isNight: true, freeSpace: false, detectorProfile: prof }, entropyBits: rb(tag), publicSeed: 67,
      opts: { ecAccounting: acc, ...(src ? { channelMode: "event", roundPulses: 2 ** 24, maxPulses: 2 ** 34, source: src } : {}) } }).run(), leakA }; } finally { C.reconcile = orig; } };
  const two = runS("two-way", DECOY, 100, "ingaas", "T3d"), one = runS("one-way", DECOY, 100, "ingaas", "T3d"), both = runS("both-directions", DECOY, 60, "snspd", "T3b");
  const q2 = runS("two-way", null, 60, "snspd", "T3q"), q1 = runS("one-way", null, 60, "snspd", "T3q");
  const p2 = two.r.proof, p1 = one.r.proof, pb = both.r.proof;
  chk("T3 Decoy oturumunda (100 km InGaAs, s_Z,0 > 0) two-way ℓ'sinde s_Z,0 yok ve ℓ daha kısa, one-way'de var; both-directions sızıntısı (60 km) Alice'in paritelerinin iki katı; tek-foton oturumu two-way ve one-way'de aynı",
    two.r.status === "DELIVERED" && one.r.status === "DELIVERED" && p2.sZ0 > 0 && p2.sZ0Counted === 0 && p1.sZ0Counted === p1.sZ0 && p1.sZ0 > 0 && p2.ell < p1.ell && both.r.status === "DELIVERED" && both.r.leakEC === 2 * both.leakA
    && two.r.leakEC === two.leakA && pb.sZ0Counted === pb.sZ0 && JSON.stringify(q2.r.otpKeyBits) === JSON.stringify(q1.r.otpKeyBits) && q2.r.proof.ell === q1.r.proof.ell && q2.r.ecAccounting === "two-way",
    `decoy: s_Z,0 ≥ ${Math.floor(p2.sZ0)}; ℓ two-way ${p2.ell}, one-way ${p1.ell}; both-directions sızıntı ${both.r.leakEC} = 2 × ${both.leakA}; tek-foton ℓ ${q2.r.proof.ell} = ${q1.r.proof.ell}`);
}

// ══ T4 ══
{
  const REF = "db56a1d58c992dee188d7eb2", a = t4run({ ecAccounting: "one-way" }), d = a.d, b = t4run({}).r;
  let bad = null; try { new S({ msg: "a", totalKm: 1, nHops: 1, evesdrop: false, entropyBits: rb("x"), publicSeed: 1, opts: { ecAccounting: "alice-only" } }); } catch (e) { bad = e.name; }
  chk("T4 one-way, v6.6 çekirdeğiyle bit bit aynı (200 km SNSPD decoy oturumu, s_Z,0 > 0); aynı darbelerle two-way ℓ'si tam s_Z,0 kadar kısa; bilinmeyen muhasebe adı reddediliyor", d === REF && a.r.status === "DELIVERED" && a.r.proof.sZ0Counted > 0 && b.status === "DELIVERED" && b.pulses === a.r.pulses && Math.abs(a.r.proof.ell - b.proof.ell - a.r.proof.sZ0Counted) <= 1 && bad === "RangeError",
    `${d === REF ? "eşleşti" : `FARKLI ${d}`}: one-way ℓ ${a.r.proof.ell}, içinde s_Z,0 ${Math.floor(a.r.proof.sZ0Counted)}; ${a.r.pulses.toExponential(1)} darbe; two-way → ${b.code}, ${b.pulses.toExponential(1)} darbe${b.proof ? `, ℓ ${b.proof.ell}` : ""}; bilinmeyen ad: ${bad}`);
}

const coreSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "photonnet_core.js"))).digest("hex");
chk("Çekirdek hash'i CORE_CHANGELOG.md'de kayıtlı", fs.readFileSync(path.join(__dirname, "docs", "CORE_CHANGELOG.md"), "utf8").includes(coreSha), coreSha.slice(0, 16) + "…");
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length; fs.writeFileSync(path.join(__dirname, "reports", "core_v67_two_way.json"), JSON.stringify(out, null, 2));
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`); console.log(`\n${out.passed}/${out.total} geçti`); process.exit(out.passed === out.total ? 0 : 1);
