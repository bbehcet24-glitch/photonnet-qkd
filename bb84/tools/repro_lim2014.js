#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * repro_lim2014.js — çekirdeğin decoy sonlu-boyut sınırlarını (v5.6, QKDSecurityProof.decoyBounds / decoyKeyLength)
 * kaynağının kendi değerlendirmesine karşı sınar.
 *
 * Kaynak: Lim, Curty, Walenta, Xu, Zbinden, "Concise security bounds for practical decoy-state QKD", PRA 89, 022307 (2014),
 * arXiv:1311.7129, "Evaluation" bölümü ve Fig. 1. Makalenin parametreleri: 0,2 dB/km; η_Bob = %10; p_dc = 6·10⁻⁷;
 * p_ap = 4·10⁻²; e_mis = 5·10⁻³; f_EC = 1,16; μ3 = 2·10⁻⁴; ε_cor = 10⁻¹⁵; ε_sec = κ·ℓ, κ = 10⁻¹⁵; anahtar bazı blok
 * boyu n = 10^s, s = 4…9. Serbest parametreler {baz olasılığı, p1, p2, μ1, μ2} her (s, L) için anahtar oranını
 * (R = ℓ / N, darbe başına) en büyükleyecek şekilde sayısal olarak optimize edilir.
 * Makalede sayısal olarak yazan üç sonuç karşılaştırılır:
 *   C1 n = 10⁴ ile anahtar 135 km'ye kadar dağıtılabiliyor;
 *   C2 100 km'de n = 10⁹'un oranı n = 10⁷'ninkinin ≈ 1,75 katı;
 *   C3 10⁷, 10⁸, 10⁹ eğrileri arasında yalnız küçük fark var (nitel).
 *
 * Kanal modeli (makaledeki gibi, beklenen değerler; istatistiksel dalgalanma yok):
 *   D_k = 1 − (1 − 2 p_dc) e^(−η_sys μ_k),  R_k = D_k (1 + p_ap),
 *   e_k = p_dc + e_mis (1 − e^(−η_sys μ_k)) + p_ap D_k / 2   (hatalı tıklama olasılığı; e_mis teriminde makale η_ch yazıyor,
 *         η_sys kullanıldı — η_ch ile QBER tabanı ≈ %5 olur ve n = 10⁴ hiçbir mesafede anahtar vermez; bkz. rapor)
 * Çekirdek anahtar bazına Z, test bazına X diyor (makalede tersi; formüller simetrik).
 *
 * İki sınır hesaplanır: (a) çekirdek (γ φ'de, sabit nokta — v5.6'nın bilinçli, daha temkinli sapması); (b) makalenin
 * formülü (γ gözlenen oran b'de), yalnız karşılaştırma için bu araçta.
 * Çıktı: bb84/reports/repro_lim2014.json (checks[]), docs/REPRODUCTION_LIM2014.md.
 * Kullanım: node bb84/tools/repro_lim2014.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

const DP = require("../detector_profile.js");
DP.pinDetectorProfile("ingaas", "Lim 2014: InGaAs APD");
const core = require("../photonnet_core.js");
const P = core.QKDSecurityProof;

const ROOT = path.resolve(__dirname, "..", "..");
const SOURCE = { cite: "Lim et al., Phys. Rev. A 89, 022307 (2014); arXiv:1311.7129, Evaluation and Fig. 1", url: "https://arxiv.org/abs/1311.7129" };
const PAR = Object.freeze({ dbPerKm: 0.2, etaBob: 0.1, pdc: 6e-7, pap: 4e-2, emis: 5e-3, fEC: 1.16, mu3: 2e-4, kappa: 1e-15, epsCor: 1e-15 });
const CLAIMS = Object.freeze({ maxKmN4: 135, ratio100km: 1.75 });
// Ard-darbe hata ağırlığı w: e_k'deki terim p_ap·D_k·w. Makalede basılı olan w = 1/2 (her ard-darbe tıklaması 1/2 olasılıkla
// hata). Tarama (w = 0, 0,25, 0,35) duyarlılık içindir: C1 bu terime ne kadar bağlı (bkz. rapor).
let APW = 0.5;
// Makalenin basılı e_mis terimi η_ch ile (yalnız model notundaki karşılaştırma için; varsayılan η_sys)
let EMIS_ETA_CH = false;

// ── Beklenen sayımlar (makalenin modeli) ──
function counts(L, x, nKey) {
  const etaSys = Math.pow(10, -PAR.dbPerKm * L / 10) * PAR.etaBob;
  const mu = [x.mu1, x.mu2, PAR.mu3], p = [x.p1, x.p2, 1 - x.p1 - x.p2];
  const D = mu.map((m) => 1 - (1 - 2 * PAR.pdc) * Math.exp(-etaSys * m));
  const R = D.map((d) => d * (1 + PAR.pap));
  const E = mu.map((m, k) => PAR.pdc + PAR.emis * (1 - Math.exp(-(EMIS_ETA_CH ? etaSys / PAR.etaBob : etaSys) * m)) + PAR.pap * D[k] * APW);
  const keyClick = p.reduce((s, pk, k) => s + pk * R[k], 0) * x.pZ * x.pZ;
  const N = nKey / keyClick;                                    // n_key = 10^s
  const test = (1 - x.pZ) * (1 - x.pZ);
  return { N, mu, p,
    nZ: p.map((pk, k) => N * pk * x.pZ * x.pZ * R[k]), nX: p.map((pk, k) => N * pk * test * R[k]), mX: p.map((pk, k) => N * pk * test * E[k]),
    eObs: p.reduce((s, pk, k) => s + pk * E[k], 0) / p.reduce((s, pk, k) => s + pk * R[k], 0) };
}

// Makalenin γ'sı (gözlenen b'de) — yalnız karşılaştırma; çekirdeğinkiyle aynı ifade, farklı değerlendirme noktası
function gammaLim(a, b, c, d) {
  const x = Math.min(0.5, Math.max(b, 1e-12));
  if (!(c > 0 && d > 0)) return 0.5;
  const g = Math.sqrt((c + d) * (1 - x) * x / (c * d * Math.LN2) * Math.log2((c + d) / (c * d * (1 - x) * x) * 441 / (a * a)));
  return Number.isFinite(g) ? g : 0.5;
}

/** ℓ ve R; ε_sec = κ ℓ sabit noktasıyla. which: "core" | "lim" */
function rate(L, x, s, which) {
  if (!(x.p1 > 0 && x.p2 > 0 && x.p1 + x.p2 < 1 && x.mu1 > x.mu2 + PAR.mu3 && x.mu2 > PAR.mu3 && x.pZ > 0 && x.pZ < 1)) return { R: 0, score: -Infinity, ell: 0 };
  const c = counts(L, x, Math.pow(10, s));
  const nKey = c.nZ.reduce((a, b) => a + b, 0);
  const leak = PAR.fEC * nKey * P.h2(c.eObs);
  let eps = 1e-10, ell = 0, raw = -Infinity, db = null, usedEps = eps;
  for (let it = 0; it < 20; it++) {
    usedEps = eps;
    db = P.decoyBounds({ mu: c.mu, p: c.p, nZ: c.nZ, nX: c.nX, mX: c.mX, epsSec: eps });
    if (which === "lim") { const phi = Math.min(0.5, db.eX1 + gammaLim(eps, db.eX1, db.sZ1, db.sX1)); db = { ...db, phiZ: db.eX1 >= 0.5 ? 0.5 : phi }; }
    const kl = P.decoyKeyLength(db, leak, eps, PAR.epsCor);
    ell = kl.ell; raw = Number.isFinite(kl.ellRaw) ? kl.ellRaw : -Infinity;
    if (!(ell > 0)) break;
    const next = Math.max(1e-300, PAR.kappa * ell);
    if (Math.abs(Math.log(next / eps)) < 1e-3) break;
    eps = next;
  }
  // score: optimizasyon hedefi. ℓ ≥ 1 iken R; değilse (ℓ_raw − 1) / N (negatif) — sınırın ötesinde de bir eğim verir,
  // böylece optimizasyon R = 0 düzlüğünde takılmaz. ℓ_raw ∈ (0, 1) iken ℓ = 0 olduğu için skor da negatif olmalı (ilk
  // sürümde raw / N pozitifti ve anahtarsız noktaları "R > 0" saydırıyordu). Raporlanan oran yalnız R (ℓ ≥ 1).
  return { R: ell > 0 ? ell / c.N : 0, score: ell > 0 ? ell / c.N : (raw - 1) / c.N, ell, N: c.N, phiZ: db ? db.phiZ : 0.5, eObs: c.eObs, eps: usedEps };
}

// ── Deterministik optimizasyon: kaba ızgara + çok-başlangıçlı koordinat inişi (log-uzayda adımlar) ──
// Hedef rate().score: ℓ > 0 iken R, değilse ℓ_raw / N; böylece R = 0 düzlüğünde de eğim var. Başlangıçlar: verilen
// sıcak başlangıç (komşu noktanın optimumu) + ızgaranın en iyi 3 noktası; her birinden iniş, en iyisi seçilir.
const BOUNDS = { pZ: [0.003, 0.999], p1: [0.005, 0.95], p2: [0.01, 0.9], mu1: [0.05, 1.2], mu2: [0.003, 0.6] };
function optimize(L, s, which, start) {
  const f = (x) => rate(L, x, s, which).score;
  const descend = (x0) => {
    let best = { ...x0 }, bestR = f(best), step = 0.25;
    if (!Number.isFinite(bestR)) return { x: best, v: bestR };
    for (let round = 0; round < 80 && step > 1e-4; round++) {
      let improved = false;
      for (const k of Object.keys(BOUNDS)) for (const dir of [1, -1]) {
        const [lo, hi] = BOUNDS[k];
        const y = { ...best, [k]: Math.min(hi, Math.max(lo, best[k] * (1 + dir * step))) };
        const r = f(y); if (r > bestR + Math.abs(bestR) * 1e-9) { bestR = r; best = y; improved = true; }
      }
      if (!improved) step /= 2;
    }
    return { x: best, v: bestR };
  };
  // Küçük bloklarda optimum anahtar bazı olasılığı < 0,5 ve p1 küçük (sabit anahtar bloğu için büyük test bazı kendini amorti
  // eder; Hoeffding düzeltmesi zayıf sınıfları yer). Izgara ve sınırlar bu bölgeyi kapsar (bağımsız gözden geçirme bulgusu).
  const grid = [];
  for (const pZ of [0.2, 0.35, 0.55, 0.75, 0.9]) for (const p1 of [0.02, 0.04, 0.1, 0.3, 0.6]) for (const p2 of [0.05, 0.1, 0.2, 0.4]) for (const mu1 of [0.2, 0.4, 0.6, 0.8]) for (const mu2 of [0.03, 0.06, 0.1, 0.2]) {
    const x = { pZ, p1, p2, mu1, mu2 }, v = f(x); if (Number.isFinite(v)) grid.push({ x, v });
  }
  grid.sort((u, w) => w.v - u.v);
  const starts = [...(start ? [start] : []), ...grid.slice(0, 3).map((g) => g.x)];
  let best = { x: starts[0] || null, v: -Infinity };
  for (const x0 of starts) { const r = descend(x0); if (r.v > best.v) best = r; }
  return { R: best.v > 0 ? best.v : 0, x: best.x };
}

function curve(s, which, kms) {
  let start = null;
  return kms.map((L) => { const o = optimize(L, s, which, start); if (o.R > 0) start = o.x; return { L, R: o.R, x: o.R > 0 ? o.x : null }; });
}
function maxKm(s, which) {
  // R > 0 olan en uzak mesafe: 5 km adımla kaba tarama, sonra 0,25 km adımla devam (sürekleme: her adım bir öncekinin
  // optimumundan başlar), sonra 0,01 km'ye ikiye bölme. Sınırın yakınında ızgara noktalarının hepsi R = 0 verebildiği için
  // yalnız ızgaraya dayanan arama sınırı erken bulur; sürekleme bunu önler.
  let lo = 0, start = null;
  for (let L = 0; L <= 260; L += 5) { const o = optimize(L, s, which, start); if (o.R > 0) { lo = L; start = o.x; } else break; }
  for (let L = lo + 0.25; L <= 300; L += 0.25) { const o = optimize(L, s, which, start); if (o.R > 0) { lo = L; start = o.x; } else break; }
  let hi = lo + 0.25;
  while (hi - lo > 0.01) { const m = (lo + hi) / 2, o = optimize(m, s, which, start); if (o.R > 0) { lo = m; start = o.x; } else hi = m; }
  return lo;
}

// lim2014_stress.js aynı model ve optimizasyonu kullanır (tasarım-anı ayarları); require edilince rapor üretilmez.
module.exports = { PAR, counts, rate, optimize, maxKm };
if (require.main !== module) return;

const t0 = Date.now();
const S = [4, 5, 6, 7, 8, 9];
const KMS = Array.from({ length: 41 }, (_, i) => i * 5);
const curves = { core: {}, lim: {} };
for (const which of ["core", "lim"]) for (const s of S) curves[which][s] = curve(s, which, KMS);
const maxDist = { core: {}, lim: {} };
for (const which of ["core", "lim"]) for (const s of S) maxDist[which][s] = maxKm(s, which);
const at = (which, s, L) => curves[which][s].find((r) => r.L === L).R;
const ratio100 = { core: at("core", 9, 100) / at("core", 7, 100), lim: at("lim", 9, 100) / at("lim", 7, 100) };
const ratio100_8 = { core: at("core", 9, 100) / at("core", 8, 100), lim: at("lim", 9, 100) / at("lim", 8, 100) };
// Ard-darbe hata ağırlığı taraması: yalnız iddia edilen iki sayı
const sweep = [0, 0.25, 0.35].map((w) => { APW = w; const r = (wh, s) => optimize(100, s, wh, null).R;
  return { w, maxKmN4: { core: maxKm(4, "core"), lim: maxKm(4, "lim") }, ratio100: { core: r("core", 9) / r("core", 7), lim: r("lim", 9) / r("lim", 7) } }; });
APW = 0.5;
const alt = sweep[0];
// Duyarlılık: anahtar bazı olasılığı ≥ 0,3 ile n = 10⁴ menzili (kenar küçük pZ'de)
const pZLo = BOUNDS.pZ[0]; BOUNDS.pZ[0] = 0.3;
const maxKmN4pZ03 = { core: maxKm(4, "core"), lim: maxKm(4, "lim") };
BOUNDS.pZ[0] = pZLo;
// Model notu: e_mis teriminde η_ch kullanılsaydı
EMIS_ETA_CH = true;
const etaCh = { keyN4At0km: optimize(0, 4, "lim", null).R > 0, maxKmN4: maxKm(4, "lim"), R9at100: optimize(100, 9, "lim", null).R };
EMIS_ETA_CH = false;

const out = { generatedAt: new Date().toISOString(), source: SOURCE, parameters: PAR, claims: CLAIMS, seconds: (Date.now() - t0) / 1000,
  maxDistanceKm: maxDist, maxKmN4_pZatLeast0_3: maxKmN4pZ03, misalignmentWithEtaCh: etaCh, ratio100km_9over7: ratio100, ratio100km_9over8: ratio100_8, afterpulseErrorWeightSweep: sweep, curves, checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); };
// Bütünlük denetimleri (doğruluk kapısı değil; sapma sonuçtur)
chk("L1 The core bound is nowhere more optimistic than the paper's formula (R_core ≤ R_paper)",
  S.every((s) => curves.core[s].every((r, i) => r.R <= curves.lim[s].at(i).R * (1 + 1e-6) || curves.lim[s].at(i).R === 0)),
  S.map((s) => `10^${s}: ${maxDist.core[s].toFixed(1)} / ${maxDist.lim[s].toFixed(1)} km`).join(" · "));
chk("L2 Both bounds: the key rate grows with block size at 100 km, R(10⁹) ≥ R(10⁷) ≥ R(10⁵)",
  ["core", "lim"].every((w) => at(w, 9, 100) >= at(w, 7, 100) && at(w, 7, 100) >= at(w, 5, 100)),
  `core ${at("core", 5, 100).toExponential(2)} → ${at("core", 7, 100).toExponential(2)} → ${at("core", 9, 100).toExponential(2)}`);
chk("L3 The key rate falls monotonically with distance (every s, both bounds)",
  ["core", "lim"].every((w) => S.every((s) => curves[w][s].every((r, i, a) => i === 0 || r.R <= a[i - 1].R * (1 + 1e-6)))), "");
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "repro_lim2014.json"), JSON.stringify(out, null, 2));

const f1 = (x) => x.toFixed(1), pc = (a, b) => `${a >= b ? "+" : ""}${(100 * (a / b - 1)).toFixed(1)} %`;
let md = `# Reproduction: Lim et al. 2014 (decoy-state finite-key bounds)\n\n` +
  `Generated by \`node bb84/tools/repro_lim2014.js\` on ${out.generatedAt} (${out.seconds.toFixed(0)} s). Source: [${SOURCE.cite}](${SOURCE.url}).\n\n` +
  `**What is tested.** The core's decoy finite-key functions (\`QKDSecurityProof.decoyBounds\` / \`decoyKeyLength\`, core v5.6) against the ` +
  `paper's own evaluation. The paper gives no table; its text states three numerical results, compared below. Parameters as in the paper: ` +
  `${PAR.dbPerKm} dB/km, η_Bob = ${PAR.etaBob}, p_dc = ${PAR.pdc}, p_ap = ${PAR.pap}, e_mis = ${PAR.emis}, f_EC = ${PAR.fEC}, μ3 = ${PAR.mu3}, ` +
  `ε_cor = ${PAR.epsCor}, ε_sec = κℓ with κ = ${PAR.kappa}; key-basis block n = 10^s, s = 4…9. The free parameters (basis probability, p1, p2, μ1, μ2) ` +
  `are optimised per point by a deterministic grid + multi-start coordinate search over pZ 0.003–0.999, p1 0.005–0.95, p2 0.01–0.9, ` +
  `μ1 0.05–1.2, μ2 0.003–0.6; the objective is the unclipped key length per pulse, so the search keeps a slope where ℓ = 0. ` +
  `The paper does not say which optimiser it used. Counts are expected values without statistical fluctuation; the paper does not state how its ` +
  `counts were generated, so this is our assumption. Simulation software against published simulation results; no hardware is involved.\n\n` +
  `**Two bounds.** *Core*: v5.6 evaluates γ at the phase-error bound itself (fixed point), a deliberate, more conservative departure from the paper. ` +
  `*Paper's formula*: γ evaluated at the observed rate b, computed in this tool only, to separate the effect of that choice.\n\n` +
  `**Model note.** The paper writes e_k = p_dc + e_mis[1 − exp(−η_ch k)] + p_ap D_k/2. With η_ch the misalignment term is about 10·e_mis = 5 % of ` +
  `the click probability (η_Bob = 0.1), a 5 % QBER floor; then ${etaCh.keyN4At0km ? `the paper's formula reaches only ${f1(etaCh.maxKmN4)} km with n = 10⁴` : "n = 10⁴ gives no key at any distance"} and R(10⁹) at ` +
  `100 km falls ${(at("lim", 9, 100) / etaCh.R9at100).toFixed(1)}-fold, which cannot match the paper's text or Fig. 1. So η_sys = η_ch·η_Bob is used; R_k = D_k(1 + p_ap) (the paper prints "p_pa").\n\n` +
  `## The three stated results\n\n| Claim in the paper | Paper | Paper's formula | Core (fixed-point γ) |\n|---|---|---|---|\n` +
  `| C1 Maximum distance with n = 10⁴ | ${CLAIMS.maxKmN4} km | ${f1(maxDist.lim[4])} km (${pc(maxDist.lim[4], CLAIMS.maxKmN4)}) | ${f1(maxDist.core[4])} km (${pc(maxDist.core[4], CLAIMS.maxKmN4)}) |\n` +
  `| C2 R(10⁹) / R(10⁷) at 100 km | ≈ ${CLAIMS.ratio100km} | ${ratio100.lim.toFixed(2)} | ${ratio100.core.toFixed(2)} |\n` +
  `| C3 Only slight differences among 10⁷, 10⁸, 10⁹ (on the paper's log axis) | qualitative | R(10⁹)/R(10⁸) at 100 km = ${ratio100_8.lim.toFixed(2)} | ${ratio100_8.core.toFixed(2)} |\n\n` +
  `**Reading.** With the model as printed, C2 and C3 are reproduced and C1 falls short. C1: the paper's formula reaches ` +
  `${f1(maxDist.lim[4])} km with n = 10⁴ (paper: ${CLAIMS.maxKmN4} km, ${pc(maxDist.lim[4], CLAIMS.maxKmN4)}). C2: ${ratio100.lim.toFixed(2)} ` +
  `against ≈ ${CLAIMS.ratio100km}. C3: R(10⁹)/R(10⁸) = ${ratio100_8.lim.toFixed(2)} at 100 km, a small step on a log axis. The core's ` +
  `fixed-point γ costs ${f1(maxDist.lim[4] - maxDist.core[4])} km at n = 10⁴ (${f1(maxDist.core[4])} km) and less than 1 km from 10⁶ up; ` +
  `it is never more optimistic than the paper's formula (check L1).\n\n` +
  `**Afterpulse error weight.** C1 and C2 both depend on how many errors afterpulse clicks add: ` +
  sweep.map((r) => `w = ${r.w} gives ${f1(r.maxKmN4.lim)} km and C2 = ${r.ratio100.lim.toFixed(2)}`).join("; ") +
  ` (w is the weight of p_ap·D_k in e_k; printed w = 1/2 gives ${f1(maxDist.lim[4])} km and ${ratio100.lim.toFixed(2)}). A weight near 0.35 ` +
  `reproduces both stated numbers. That is a parameter calibration (model fit), not a confirmation: the paper prints w = 1/2 and says ` +
  `nothing else about it.\n\n` +
  `**What C1 depends on.** (1) The n = 10⁴ edge is a cliff: ℓ is still a few dozen bits just before it, with a very small key-basis ` +
  `probability (about 0.02) so that the large test basis pins the phase error. With pZ ≥ 0.3 the paper's formula stops at ` +
  `${f1(maxKmN4pZ03.lim)} km (core ${f1(maxKmN4pZ03.core)} km). (2) The optimiser. Two earlier versions of this tool were wrong in ` +
  `opposite directions: one searched only where ℓ > 0 and stopped at 106 km; the next counted points with 0 < ℓ_raw < 1 (ℓ = 0) as key ` +
  `and reported 135.3 km. The paper does not give its optimiser or the values behind its figure, so the comparison is limited to the ` +
  `three numbers its text states.\n\n` +
  `## Maximum distance by block size (R > 0)\n\n| Block n | Core (km) | Paper's formula (km) |\n|---|---|---|\n` +
  S.map((s) => `| 10^${s} | ${f1(maxDist.core[s])} | ${f1(maxDist.lim[s])} |`).join("\n") +
  `\n\n## Secret key rate per pulse (core)\n\n| L (km) | ` + S.map((s) => `10^${s}`).join(" | ") + ` |\n|---|` + S.map(() => "---|").join("") + `\n` +
  [0, 25, 50, 75, 100, 125, 150, 175, 200].map((L) => `| ${L} | ` + S.map((s) => { const r = at("core", s, L); return r > 0 ? r.toExponential(2) : "0"; }).join(" | ") + ` |`).join("\n") +
  `\n\n## Integrity checks\n\n` + out.checks.map((c) => `- ${c.ok ? "pass" : "**fail**"}: ${c.name}${c.detail ? ` — ${c.detail}` : ""}`).join("\n") + `\n`;
fs.writeFileSync(path.join(ROOT, "docs", "REPRODUCTION_LIM2014.md"), md);
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
console.log(`C1 max km n=1e4: core ${f1(maxDist.core[4])}, lim ${f1(maxDist.lim[4])} (paper ${CLAIMS.maxKmN4})`);
console.log(`C2 R(1e9)/R(1e7) @100km: core ${ratio100.core.toFixed(2)}, lim ${ratio100.lim.toFixed(2)} (paper ~${CLAIMS.ratio100km})`);
console.log(`no afterpulse errors: C1 core ${f1(alt.maxKmN4.core)}, lim ${f1(alt.maxKmN4.lim)}; C2 core ${alt.ratio100.core.toFixed(2)}, lim ${alt.ratio100.lim.toFixed(2)}`);
console.log(`\n${out.passed}/${out.total} denetim geçti (${out.seconds.toFixed(0)} s) → bb84/reports/repro_lim2014.json, docs/REPRODUCTION_LIM2014.md`);
process.exit(out.passed === out.total ? 0 : 1);
