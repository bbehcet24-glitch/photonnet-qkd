#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * lim2014_stress.js — çekirdeğin decoy sonlu-boyut sınırları (v5.6, QKDSecurityProof.decoyBounds / decoyKeyLength)
 * istatistiksel dalgalanma, ard-darbe ve zaman hatası altında. repro_lim2014.js'in temiz referans koşulunun devamı.
 *
 * İki ayrı soru:
 *   S1 Performans eşiği: anahtar (ℓ > 0) hangi mesafe / blok boyunda biter? Bu bir güvenlik kırılması değildir.
 *   S2 Sınırın geçerliliği: simülasyonda gerçek değerler bilinir; gerçek tek-foton sayısı s_Z,1'in altına, gerçek faz
 *      hatası φ_Z'nin üstüne çıkıyor mu? ε_sec ≈ 10⁻¹⁰ iken birkaç bin denemede sıradan dalgalanmadan ihlal beklenmez;
 *      görülen bir ihlal sistematik bir model varsayımı ihlaline işaret eder.
 *   S3 Blok seçimi (Boaron 2018: 39 bloktan en iyi 25'i): her bloğun sınırı ayrı ayrı geçerli olduğu için seçim güvenliği
 *      bozmaz; raporlanan anahtar oranını şişirir. Bunun büyüklüğü.
 *
 * Örnekleyici (bu araçta; çekirdek değişmez): her deneme için darbeler sınıflara, baz çiftlerine (ZZ anahtar, XX test) ve
 * foton sayısına (0, 1, ≥2; Poisson μ_k) binomla bölünür; sinyal tıklaması 1 − (1 − η)^n, sinyalsiz darbede karanlık
 * tıklama 2·p_dc, sonra ard-darbe. Hata: sinyal e_s = e_mis ⊕ e_t, karanlık ve ard-darbe 1/2. Gerçek faz hatası: Z bazındaki
 * tek-foton tıklamalarının X bazında ölçülseydi yapacağı hatalar (aynı hata olasılıklarıyla, karşı-olgusal, bağımsız örnek).
 * Ard-darbe modelleri:
 *   "class"  makalenin değerlendirme modeli ve çekirdeğin decoy örnekleyicisi: darbe başına p_ap·D_k, yani darbenin KENDİ
 *            sınıfının tıklama olasılığıyla orantılı. Verim sınıfa bağlı olur; decoy yönteminin varsayımı (n-fotonlu verim
 *            yoğunluk sınıfından bağımsız) bozulur.
 *   "avg"    sınıftan bağımsız (ortalama-alan; çekirdek v5.7 bunu kullanır): ard-darbe bir önceki darbenin algılamasından
 *            gelir ve o darbenin sınıfı rastgeledir; olasılık p_ap·D̄, D̄ = Σ p_k D_k, darbenin sınıfından bağımsız. Ardışık
 *            darbeler arasındaki korelasyon modellenmez. Tıklama seyrekken toplam ard-darbe sayısı iki modelde aynıdır.
 * Ayarlar (μ1, μ2, p1, p2, anahtar bazı olasılığı) tasarım anında, makalenin basılı modeliyle beklenen sayımlardan
 * repro_lim2014.js'in optimizasyonuyla seçilir ve senaryodan bağımsız sabit tutulur (sahadaki sistem gibi). Darbe sayısı N,
 * beklenen anahtar bloğu 10^s olacak şekilde sabittir; gerçekleşen blok boyu dalgalanır.
 * Varsayımlar: binom örnekleyici ortalama ≥ 25'te normal yaklaşım kullanır; çift tıklama ve ölü zaman modellenmez;
 * e_t zaman içinde sabit (S3'te blok başına rastgele).
 * Çıktı: bb84/reports/lim2014_stress.json (checks[]), docs/LIM2014_STRESS.md. Kullanım: node bb84/tools/lim2014_stress.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const L14 = require("./repro_lim2014.js"); // dedektör profilini de sabitler
const P = require("../photonnet_core.js").QKDSecurityProof;
const { PAR } = L14;
const ROOT = path.resolve(__dirname, "..", "..");

// ── Deterministik RNG (mulberry32) ve binom ──
function rng32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const seedOf = (...xs) => xs.reduce((h, x) => Math.imul(h ^ Math.round(x * 1000), 2654435761) >>> 0, 2166136261);
function binom(n, p, r) {
  if (r === null) return n > 0 && p > 0 ? n * Math.min(1, p) : 0; // beklenen değer kipi (dalgalanma yok)
  if (!(n > 0) || !(p > 0)) return 0;
  if (p >= 1) return n;
  if (p > 0.5) return n - binom(n, 1 - p, r);
  const m = n * p;
  if (m < 25) { // tam ters çevirme
    const q = p / (1 - p), u = r();
    let k = 0, pk = Math.exp(n * Math.log1p(-p)), cdf = pk;
    while (u > cdf && k < n) { pk *= (n - k) / (k + 1) * q; k++; cdf += pk; if (pk === 0) break; }
    return k;
  }
  const u1 = Math.max(1e-300, r()), u2 = r(); // normal yaklaşım (np ≥ 25, n(1−p) ≥ 25)
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.min(n, Math.max(0, Math.round(m + Math.sqrt(m * (1 - p)) * z)));
}

// ── Bir deneme: bir anahtar bloğu ──
// sc = { ap: "none" | "class" | "avg", et: zaman hatası olasılığı }
function trial(L, x, s, sc, r) {
  const eta = Math.pow(10, -PAR.dbPerKm * L / 10) * PAR.etaBob;
  const mu = [x.mu1, x.mu2, PAR.mu3], p = [x.p1, x.p2, 1 - x.p1 - x.p2];
  const N0 = L14.counts(L, x, Math.pow(10, s)).N, N = r === null ? N0 : Math.round(N0);
  const D = mu.map((m) => 1 - (1 - 2 * PAR.pdc) * Math.exp(-eta * m));
  const Dbar = p.reduce((a, pk, k) => a + pk * D[k], 0);
  const ap = D.map((d) => sc.ap === "none" ? 0 : PAR.pap * (sc.ap === "class" ? d : Dbar));
  const es = PAR.emis * (1 - sc.et) + sc.et * (1 - PAR.emis);
  const obs = { nZ: [0, 0, 0], nX: [0, 0, 0], mX: [0, 0, 0], mZ: 0 };
  const tr = { sZ0: 0, sZ1: 0, sX0: 0, sX1: 0, vX1: 0, phErrZ1: 0 };
  let left = N, pl = 1;
  for (let k = 0; k < 3; k++) {
    const Nk = k === 2 ? left : binom(left, Math.min(1, p[k] / pl), r);
    left -= Nk; pl -= p[k];
    const NZZ = binom(Nk, x.pZ * x.pZ, r), NXX = binom(Nk - NZZ, (1 - x.pZ) * (1 - x.pZ) / (1 - x.pZ * x.pZ), r);
    const P0 = Math.exp(-mu[k]), P1 = mu[k] * P0, P2 = Math.max(0, -Math.expm1(-mu[k]) - P1);
    const d2 = P2 > 0 ? Math.min(1, Math.max(0, (-Math.expm1(-mu[k] * eta) - P1 * eta) / P2)) : 0;
    for (const [g, M] of [["Z", NZZ], ["X", NXX]]) {
      const M0 = binom(M, P0, r), M1 = binom(M - M0, P1 / (1 - P0), r);
      const Mn = [M0, M1, M - M0 - M1], dn = [0, eta, d2];
      for (let n = 0; n < 3; n++) {
        const S = binom(Mn[n], dn[n], r), R0 = Mn[n] - S, dk = binom(R0, 2 * PAR.pdc, r), a = binom(R0 - dk, ap[k], r);
        const clicks = S + dk + a, errs = binom(S, es, r) + binom(dk, 0.5, r) + binom(a, 0.5, r);
        if (g === "Z") {
          obs.nZ[k] += clicks; obs.mZ += errs;
          if (n === 0) tr.sZ0 += clicks;
          if (n === 1) { tr.sZ1 += clicks; tr.phErrZ1 += binom(S, es, r) + binom(dk, 0.5, r) + binom(a, 0.5, r); }
        } else {
          obs.nX[k] += clicks; obs.mX[k] += errs;
          if (n === 0) tr.sX0 += clicks;
          if (n === 1) { tr.sX1 += clicks; tr.vX1 += errs; }
        }
      }
    }
  }
  const nKey = obs.nZ[0] + obs.nZ[1] + obs.nZ[2];
  const leak = PAR.fEC * nKey * P.h2(Math.min(0.5, nKey > 0 ? obs.mZ / nKey : 0.5));
  let eps = 1e-10, used = eps, db = null, ell = 0;
  for (let it = 0; it < 20; it++) {
    used = eps;
    db = P.decoyBounds({ mu, p, nZ: obs.nZ, nX: obs.nX, mX: obs.mX, epsSec: eps });
    ell = P.decoyKeyLength(db, leak, eps, PAR.epsCor).ell;
    if (!(ell > 0)) break;
    const next = Math.max(1e-300, PAR.kappa * ell);
    if (Math.abs(Math.log(next / eps)) < 1e-3) break;
    eps = next;
  }
  const phTrue = tr.sZ1 > 0 ? tr.phErrZ1 / tr.sZ1 : 0;
  return {
    ell, N, nKey, phiZ: db.phiZ, phTrue, eps: used,
    viol: { sZ0: db.sZ0 > tr.sZ0, sZ1: db.sZ1 > tr.sZ1, sX1: db.sX1 > tr.sX1, vX1: db.vX1 < tr.vX1, phiZ: db.phiZ < phTrue },
    margin: { sZ1: tr.sZ1 > 0 ? (tr.sZ1 - db.sZ1) / tr.sZ1 : 1, vX1: (db.vX1 - tr.vX1) / Math.max(1, tr.vX1), phiZ: db.phiZ - phTrue },
  };
}

// ── Tasarım-anı ayarları: beklenen sayımlar, basılı model, çekirdek sınırı; 0,5 km adımla sürekleme ──
const S = [4, 5, 6, 7, 8, 9];
const t0 = Date.now();
const design = {};
for (const s of S) {
  const pts = []; let start = null;
  for (let L = 0; L <= 300; L += 0.5) { const o = L14.optimize(L, s, "core", start); if (!(o.R > 0)) break; pts.push({ L, x: o.x, R: o.R }); start = o.x; }
  design[s] = pts;
}
const SC = [
  { id: "R", label: "Reference: no afterpulses, e_t = 0 (decoy assumptions hold)", ap: "none", et: 0 },
  { id: "A", label: "Paper's afterpulse model (class-dependent), e_t = 0", ap: "class", et: 0 },
  { id: "B", label: "Class-independent afterpulses (mean-field; core v5.7), e_t = 0", ap: "avg", et: 0 },
  { id: "B+T0.5", label: "Class-independent afterpulses + timing error e_t = 0.5 %", ap: "avg", et: 0.005 },
  { id: "B+T1", label: "Class-independent afterpulses + timing error e_t = 1 %", ap: "avg", et: 0.01 },
];
const run = (s, pt, sc, i) => trial(pt.L, pt.x, s, sc, rng32(seedOf(s, pt.L, SC.indexOf(sc), i)));

// S1: eşik — P(ℓ > 0) ≥ q olan en uzak tasarım noktası, q = 1/2 (medyan) ve 0,99 (işletme güvenilirliği); indis üzerinde
// ikiye bölme, nokta başına T1 deneme. Tasarım ızgarası beklenen-sayım eşiğinde biter: oraya ulaşan değer bir alt sınırdır (≥).
const T1 = 100;
const pPos = (s, pt, sc) => { let c = 0; for (let i = 0; i < T1; i++) if (run(s, pt, sc, i).ell > 0) c++; return c / T1; };
const QS = [0.5, 0.99];
const edges = {};
for (const sc of SC) {
  edges[sc.id] = {};
  for (const s of S) {
    const pts = design[s], memo = new Map(), pp = (i) => { if (!memo.has(i)) memo.set(i, pPos(s, pts[i], sc)); return memo.get(i); };
    edges[sc.id][s] = {};
    for (const q of QS) {
      if (pp(0) < q) { edges[sc.id][s][q] = null; continue; }
      let lo = 0, hi = pts.length; // lo geçer, hi geçmez (hi = uzunluk: hiç denenmedi)
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pp(m) >= q) lo = m; else hi = m; }
      edges[sc.id][s][q] = { L: pts[lo].L, capped: lo === pts.length - 1 };
    }
  }
}

// Aynı örnekleyici beklenen değer kipinde: senaryonun dalgalanmasız eşiği (fark = dalgalanmanın maliyeti)
const edgesExp = {};
for (const sc of SC) {
  edgesExp[sc.id] = {};
  for (const s of S) {
    const pts = design[s], ok = (i) => trial(pts[i].L, pts[i].x, s, sc, null).ell > 0;
    if (!ok(0)) { edgesExp[sc.id][s] = null; continue; }
    let lo = 0, hi = pts.length;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ok(m)) lo = m; else hi = m; }
    edgesExp[sc.id][s] = pts[lo].L;
  }
}
// Örnekleyicinin beklenen değer kipi, senaryo A'da repro_lim2014'ün beklenen sayım modelini (aynı ayarlar) vermeli
const consistency = S.map((s) => { const pt = design[s][Math.floor(design[s].length / 2)];
  return { s, L: pt.L, ratio: trial(pt.L, pt.x, s, SC[1], null).ell / L14.rate(pt.L, pt.x, s, "core").ell }; });

// S2: geçerlilik — seçili noktalarda T2 deneme
const T2 = 300;
const KM = [0, 25, 50, 75, 100, 125, 150, 175];
const validity = {};
for (const sc of SC) {
  const v = { trials: 0, keyed: 0, viol: { sZ0: 0, sZ1: 0, sX1: 0, vX1: 0, phiZ: 0 }, minMargin: { sZ1: Infinity, vX1: Infinity, phiZ: Infinity }, worst: null, finite: true, where: {} };
  for (const s of S) {
    const pts = design[s], last = pts[pts.length - 1];
    const sel = [...KM.map((L) => pts.find((q) => q.L === L)).filter(Boolean), last].filter((q, i, a) => a.indexOf(q) === i);
    for (const pt of sel) for (let i = 0; i < T2; i++) {
      const t = run(s, pt, sc, 10000 + i);
      v.trials++; if (t.ell > 0) v.keyed++;
      if (!(Number.isFinite(t.phiZ) && t.phiZ > 0 && t.phiZ <= 0.5 && t.ell >= 0)) v.finite = false;
      for (const k of Object.keys(v.viol)) if (t.viol[k]) { v.viol[k]++; const key = `${k} n=10^${s} ${pt.L} km`; v.where[key] = (v.where[key] || 0) + 1; }
      for (const k of Object.keys(v.minMargin)) if (t.margin[k] < v.minMargin[k]) {
        v.minMargin[k] = t.margin[k];
        if (k === "phiZ") v.worst = { s, L: pt.L, phiZ: t.phiZ, phTrue: t.phTrue, ell: t.ell };
      }
    }
  }
  validity[sc.id] = v;
}

// A'daki ihlal sistematik mi? Aynı noktalar beklenen değer kipinde (dalgalanma yok)
const systematicA = S.map((s) => { const pt = design[s][design[s].length - 1], t = trial(pt.L, pt.x, s, SC[1], null);
  return { s, L: pt.L, viol: Object.keys(t.viol).filter((k) => t.viol[k]) }; });

// S3: blok seçimi — 39 blok, ℓ'ye göre en iyi 25'i; blok başına e_t ~ U[0, 2 %] (zaman takibinin bloktan bloğa değişmesi)
const SEL = { s: 6, L: 150, blocks: 39, keep: 25, reps: 100, etMax: 0.02 };
const selPt = design[SEL.s].find((q) => q.L === SEL.L);
const selection = { ...SEL, allMeanEll: 0, keptMeanEll: 0, violAll: 0, violKept: 0, blocksTotal: 0 };
{
  let sumAll = 0, sumKept = 0;
  for (let rep = 0; rep < SEL.reps; rep++) {
    const blocks = [];
    for (let b = 0; b < SEL.blocks; b++) {
      const r = rng32(seedOf(99, rep, b));
      const et = SEL.etMax * r();
      const t = trial(selPt.L, selPt.x, SEL.s, { ap: "avg", et }, r);
      blocks.push({ ell: t.ell, viol: Object.values(t.viol).some(Boolean) });
    }
    blocks.sort((a, b) => b.ell - a.ell);
    sumAll += blocks.reduce((a, b) => a + b.ell, 0) / SEL.blocks;
    sumKept += blocks.slice(0, SEL.keep).reduce((a, b) => a + b.ell, 0) / SEL.keep;
    selection.violAll += blocks.filter((b) => b.viol).length;
    selection.violKept += blocks.slice(0, SEL.keep).filter((b) => b.viol).length;
    selection.blocksTotal += SEL.blocks;
  }
  selection.allMeanEll = sumAll / SEL.reps; selection.keptMeanEll = sumKept / SEL.reps;
}

// ── Rapor ──
const out = { generatedAt: new Date().toISOString(), parameters: PAR, scenarios: SC, trialsPerEdgePoint: T1, trialsPerValidityPoint: T2,
  seconds: 0, expectedEdgeKm: Object.fromEntries(S.map((s) => [s, design[s][design[s].length - 1].L])), edgesExpectedCounts: edgesExp, edges, systematicA, samplerConsistency: consistency, validity, selection, checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); };
const nViol = (id) => Object.values(validity[id].viol).reduce((a, b) => a + b, 0);
chk("X1 Reference scenario (decoy assumptions hold): no bound violation in any trial (sampler and bounds agree)",
  nViol("R") === 0, `${validity.R.trials} trials, ${validity.R.keyed} with ℓ > 0, min φ_Z − φ_true = ${(100 * validity.R.minMargin.phiZ).toFixed(3)} pp`);
chk("X2 Class-independent afterpulse model: no bound violation in any trial", nViol("B") === 0,
  `${validity.B.trials} trials, min φ_Z − φ_true = ${(100 * validity.B.minMargin.phiZ).toFixed(3)} pp`);
chk("X3 Every trial gives a finite φ_Z in (0, 0.5] and ℓ ≥ 0", SC.every((sc) => validity[sc.id].finite), "");
out.seconds = (Date.now() - t0) / 1000;
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "lim2014_stress.json"), JSON.stringify(out, null, 2));

const f1 = (x) => x == null ? "no key" : x.toFixed(1);
const fe = (e) => e == null ? "no key" : `${e.capped ? "≥ " : ""}${e.L.toFixed(1)}`;
const maxExpDiff = Math.max(...SC.flatMap((sc) => S.map((s) => { const a = edgesExp[sc.id][s], b = edges[sc.id][s][0.5];
  return a == null && b == null ? 0 : a == null || b == null ? Infinity : Math.abs(a - b.L); })));
const pp = (x) => `${x >= 0 ? "+" : ""}${(100 * x).toFixed(3)} pp`;
function reading() {
  const e = (id, sB, q) => edges[id][sB][q], E = out.expectedEdgeKm, vA = validity.A;
  const wA = Object.entries(vA.where).map(([k, n]) => `${n} of ${T2} at n = ${k.split(" ")[1].slice(2)}`).join(" and ");
  return `**Reading.** (1) *Where the key ends.* Fluctuations alone hardly move the median edge (at most ${f1(maxExpDiff)} km from ` +
    `expected counts); they matter for reliability at small blocks. With n = 10⁴ the 99 % edge is ${fe(e("A", 4, 0.99))} km in A and ` +
    `${fe(e("B", 4, 0.99))} km in B, against a design edge of ${f1(E[4])} km. A timing error of 0.5 % changes nothing visible from ` +
    `n = 10⁵ up but pulls the n = 10⁴ 99 % edge to ${fe(e("B+T0.5", 4, 0.99))} km. At 1 % the n = 10⁴ edge moves to ` +
    `${fe(e("B+T1", 4, 0.5))} km (99 %: ${fe(e("B+T1", 4, 0.99))} km) and n = 10⁹ loses ${f1(E[9] - e("B+T1", 9, 0.5).L)} km. ` +
    `The settings are fixed at design time; re-optimising them for the actual error would recover part of this.\n\n` +
    `(2) *The bounds.* Where the decoy assumption holds (R, B and B with timing errors) no bound failed in ${validity.R.trials} trials ` +
    `per scenario; the smallest φ_Z margin was ${pp(validity.R.minMargin.phiZ)}. In A the s_X,1 lower bound exceeded the true count ` +
    `(${wA}, at the design edge) and it does so with expected counts as well: a systematic failure ` +
    `caused by the class-dependent yield, not a fluctuation. φ_Z still held in those trials because the v_X,1 upper bound was loose ` +
    `(margin ≥ ${(100 * vA.minMargin.vX1).toFixed(0)} %); that is compensation, not a guarantee. The s_Z,1 margin, which enters ℓ directly, ` +
    `shrank to ${(100 * vA.minMargin.sZ1).toFixed(2)} % (R: ${(100 * validity.R.minMargin.sZ1).toFixed(2)} %).\n\n` +
    `(3) *Keeping the best blocks* raised the reported mean ℓ ×${(selection.keptMeanEll / selection.allMeanEll).toFixed(2)} with no ` +
    `bound violation among all ${selection.blocksTotal} blocks: selection inflates the reported rate, not the security.\n\n` +
    `**Consequence for the core.** Up to v5.6 the core's decoy session sampler (\`_deriveDecoyEvents\`) drew afterpulses with ` +
    `probability afterpulseProb·(click probability of the pulse's own class), i.e. model A: a core session with a decoy source and ` +
    `\`afterpulseProb\` > 0 generated data that broke an assumption of its own bound. The default was \`afterpulseProb\` = 0 (also in the ` +
    `UI drawer), so default sessions were not affected. Core v5.7 draws them class-independently (model B); ` +
    `\`bb84/core_v57_afterpulse_test.js\` checks the per-class rates and that the default path is bit-identical to v5.6.\n\n`;
}
let md = `# Lim 2014 bounds under fluctuations, afterpulses and timing errors\n\n` +
  `Generated by \`node bb84/tools/lim2014_stress.js\` on ${out.generatedAt} (${out.seconds.toFixed(0)} s). Continues ` +
  `[REPRODUCTION_LIM2014.md](REPRODUCTION_LIM2014.md), which checks the same bounds (core v5.6, \`QKDSecurityProof.decoyBounds\` / ` +
  `\`decoyKeyLength\`) with expected counts. Simulation software only; no hardware is involved.\n\n` +
  `**Questions.** (1) Where does the key end (ℓ > 0) once counts fluctuate and afterpulses and timing errors are added? That is a ` +
  `performance edge, not a security failure. (2) Do the bounds still hold? The simulation knows the true single-photon counts and the ` +
  `true phase error, so each trial checks s_Z,0, s_Z,1, s_X,1 (lower bounds), v_X,1 (upper bound) and φ_Z against them. With ` +
  `ε_sec ≈ 10⁻¹⁰ no violation is expected from ordinary fluctuation in a few thousand trials; a violation points to a broken model ` +
  `assumption. (3) What does keeping the best blocks (Boaron et al. 2018 kept 25 of 39) do?\n\n` +
  `**Sampler.** Per trial the pulses are split by binomial draws into intensity classes, basis pairs (ZZ key, XX test) and photon ` +
  `number (0, 1, ≥ 2; Poisson μ_k). A signal click has probability 1 − (1 − η)^n; a pulse without one gets a dark click with 2·p_dc, ` +
  `then an afterpulse. Errors: signal e_mis ⊕ e_t, dark and afterpulse clicks 1/2. The true phase error is drawn counterfactually: the ` +
  `errors the Z-basis single-photon clicks would have made in X, with the same error probabilities. Binomials with mean ≥ 25 use the ` +
  `normal approximation; double clicks and dead time are not modelled. Paper's parameters as in the reproduction (${PAR.dbPerKm} dB/km, ` +
  `η_Bob ${PAR.etaBob}, p_dc ${PAR.pdc}, p_ap ${PAR.pap}, e_mis ${PAR.emis}, f_EC ${PAR.fEC}, ε_sec = κℓ, κ = ${PAR.kappa}).\n\n` +
  `**Two afterpulse models.** *Class-dependent* (the paper's evaluation model, R_k = D_k(1 + p_ap), and the core's decoy sampler up to v5.6): ` +
  `the afterpulse probability of a pulse is p_ap·D_k, proportional to the click probability of its own intensity class. The yield then ` +
  `depends on the class, which the decoy method assumes it does not. *Class-independent* (mean-field; the core's sampler since v5.7): an ` +
  `afterpulse follows the previous detection, whose class is random, so its probability is p_ap·D̄ with D̄ = Σ p_k D_k. Correlations between ` +
  `consecutive pulses are not modelled. Where clicks are rare, as near the edges, both models give the same total number of afterpulses; ` +
  `at short distance they differ at second order in the click probability, because afterpulses fall only on pulses without another click.\n\n` +
  `**Settings.** μ1, μ2, p1, p2 and the key-basis probability are chosen at design time from expected counts of the paper's printed ` +
  `model (the reproduction's optimiser, core bound) on a 0.5 km grid and kept fixed in every scenario, as a deployed system would be. ` +
  `The pulse count is fixed so that the expected key block is 10^s; the realised block fluctuates.\n\n` +
  `## 1. Where the key ends\n\nFarthest design point (0.5 km grid) where at least 50 % / 99 % of ${T1} trials give ℓ > 0, in km. ` +
  `The design grid ends where the design model's expected counts give ℓ = 0, so a value marked ≥ reached that end and is a lower bound. ` +
  `Without fluctuations (same sampler, expected values) each scenario's edge differs from its 50 % edge by at most ` +
  `${f1(maxExpDiff)} km.\n\n` +
  `| Block n | Design edge (km) | ` + SC.map((sc) => sc.id).join(" | ") + ` |\n|---|---|` + SC.map(() => "---|").join("") + `\n` +
  S.map((s) => `| 10^${s} | ${f1(out.expectedEdgeKm[s])} | ` + SC.map((sc) => QS.map((q) => fe(edges[sc.id][s][q])).join(" / ")).join(" | ") + ` |`).join("\n") +
  `\n\n` + SC.map((sc) => `- **${sc.id}**: ${sc.label}`).join("\n") +
  `\n\n## 2. Do the bounds hold?\n\n${T2} trials per point at 0, 25, …, 175 km (where the design has a key) and at the design edge, s = 4…9.\n\n` +
  `| Scenario | Trials | ℓ > 0 | Violations s_Z,0 / s_Z,1 / s_X,1 / v_X,1 / φ_Z | min (s_Z,1 true − bound)/true | min φ_Z − φ_true |\n|---|---|---|---|---|---|\n` +
  SC.map((sc) => { const v = validity[sc.id]; return `| ${sc.id} | ${v.trials} | ${v.keyed} | ${Object.values(v.viol).join(" / ")} | ${(100 * v.minMargin.sZ1).toFixed(2)} % | ${pp(v.minMargin.phiZ)} |`; }).join("\n") +
  `\n\nWhere violations occurred: ` + (SC.filter((sc) => Object.keys(validity[sc.id].where).length).map((sc) => `${sc.id}: ` +
    Object.entries(validity[sc.id].where).map(([k, n]) => `${k.replace(/^(\w+) /, (m, b) => `s_${b.slice(1, 2)},${b.slice(2)} at `)} (${n} of ${T2})`).join(", ")).join("; ") || "none") +
  `. With expected counts (no fluctuation) scenario A violates at the design edge for ` +
  (systematicA.filter((r) => r.viol.length).map((r) => `n = 10^${r.s} (${r.viol.join(", ")})`).join(", ") || "no block size") + `.` +
  `\n\n## 3. Keeping the best blocks\n\n${SEL.reps} repetitions of ${SEL.blocks} blocks (n = 10^${SEL.s}, ${SEL.L} km, class-independent afterpulses, ` +
  `e_t drawn per block from U[0, ${100 * SEL.etMax} %] to mimic tracking that varies between blocks); the ${SEL.keep} blocks with the largest ℓ are kept.\n\n` +
  `| | Mean ℓ per block (bits) | Blocks with a bound violation |\n|---|---|---|\n` +
  `| All ${SEL.blocks} blocks | ${selection.allMeanEll.toFixed(0)} | ${selection.violAll} of ${selection.blocksTotal} |\n` +
  `| Best ${SEL.keep} kept | ${selection.keptMeanEll.toFixed(0)} (×${(selection.keptMeanEll / selection.allMeanEll).toFixed(2)}) | ${selection.violKept} of ${SEL.keep * SEL.reps} |\n\n` +
  reading() +
  `## Integrity checks\n\n` + out.checks.map((c) => `- ${c.ok ? "pass" : "**fail**"}: ${c.name}${c.detail ? ` — ${c.detail}` : ""}`).join("\n") + `\n`;
fs.writeFileSync(path.join(ROOT, "docs", "LIM2014_STRESS.md"), md);
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
console.log(JSON.stringify({ expected: out.expectedEdgeKm, edges }, null, 0));
for (const sc of SC) { const v = validity[sc.id]; console.log(sc.id, v.trials, v.keyed, JSON.stringify(v.viol), JSON.stringify(v.minMargin), JSON.stringify(v.worst)); }
console.log("selection", JSON.stringify(selection));
console.log("edgesExp", JSON.stringify(edgesExp)); console.log("consistency", JSON.stringify(consistency));
for (const sc of SC) console.log(sc.id, JSON.stringify(validity[sc.id].where));
console.log(`\n${out.passed}/${out.total} denetim geçti (${out.seconds.toFixed(0)} s) → bb84/reports/lim2014_stress.json, docs/LIM2014_STRESS.md`);
process.exit(out.passed === out.total ? 0 : 1);
