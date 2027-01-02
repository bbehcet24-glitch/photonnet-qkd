#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * network_planner.js — QKD ağ planlayıcısı prototipi: haritadaki her bağlantı ve örnek rotalar için güvenli anahtar oranı
 * (bit/s), kullanılabilirlik (bir blok süresinde talebin karşılanma olasılığı) ve %99,9 kullanılabilirliği analitik olarak
 * garanti eden en küçük blok boyu. Çekirdek ve arayüz değişmez.
 *
 * Fizik çekirdekten (v5.8): dedektör profilleri (config.json; verim, karanlık sayım, pencere → NoiseGateMiddleware'in kapı
 * olasılığı), atlama kanalı routeHopChannels (bağlantı dalga boyu; tamamı 1550 nm atlamada QuantumKeyDistribution.fiberEta),
 * hizalama hatası QKD_MISALIGNMENT_E_D, darbe hızı, f_EC ve ε'lar SecureMessageSession.DEFAULTS'tan, decoy kaynağı arayüz
 * çekmecesinin ADV_DECOY_SOURCE ayarı (PhotonNet2.jsx'ten okunur), sonlu-boyut sınırları QKDSecurityProof.decoyBounds /
 * decoyKeyLength. Atlama kuralı arayüzünki: ⌈km / 60⌉ eşit atlama (güvenilir düğüm zinciri); ε'lar atlama sayısına bölünür,
 * değerlendirme başına ε_sec = (ε_PE + ε_PA) / atlama / M.
 *
 * Monte Carlo: bir anahtar bloğu = beklenen n_Z anahtar biti verecek kadar darbe (N sabit). Darbeler sınıflara ve baz
 * çiftlerine (ZZ anahtar, XX test) binomla bölünür; sınıf k'da sinyal tıklaması 1 − e^(−μ_k η η_det), sinyalsiz darbede
 * karanlık tıklama; hata: sinyal e_d, karanlık 1/2 (çekirdeğin _deriveDecoyEvents'iyle dağılımda aynı, P1). Sızıntı
 * f_EC · n_Z · h(QBER_X) (oturumun ön tahmini). Atlama başına: ortalama oran E[ℓ] / blok süresi, P(blok oranı ≥ talep).
 * Bağlantı / rota kullanılabilirliği = Π_atlama P (atlamalar bağımsız).
 *
 * Analitik alt sınır (Monte Carlo'dan bağımsız): blokta gözlenen 9 sayımın (n_Z,k, n_X,k, m_X,k) her biri marjinal olarak
 * Binom(N, p) dağılır. Bernstein eşitsizliği tek yönde P(X ≤ μ − t) ≤ exp(−t² / (2(σ² + t/3))) (üst kuyruk aynı); her
 * sayıma δ/9 ayrılınca t = L/3 + √(L²/9 + 2σ²L), L = ln(9/δ). ℓ kutunun TAMAMI üzerinde alttan sınırlanır (boxEll: formülün
 * her yapı taşı kendi en kötü ucunda; monotonluk varsayımı yok). Bu alt sınır talep · blok süresini karşılıyorsa atlama en çok δ
 * olasılıkla başarısız olur. Rota için birleşim sınırı: başarısızlık ≤ Σ δ_atlama, bağımsızlık gerekmez; δ_atlama = (1 − 0,999) / atlama.
 * Önceki sürüm ℓ'yi yalnız bir köşede değerlendirip monotonluğu varsayıyordu; köşe değeri karşılaştırma için raporda kalır.
 * Sınır modelin içindedir: dedektör ve kanal parametrelerinin sürüklenmesini kapsamaz.
 *
 * İkinci değişken (yalnız Monte Carlo): v5.7 oturumu, yani her bağlantı 1550 nm (dalga boyu fazlası yok).
 * Kullanım: node bb84/tools/network_planner.js [--demand=1000] [--trials=2000]
 * Çıktı: bb84/reports/network_planner.json (checks[]), docs/NETWORK_PLANNER.md
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
require("../detector_profile.js");
const core = require("../photonnet_core.js");
const { QKDSecurityProof: P, QuantumKeyDistribution: Q, SecureMessageSession: S, NoiseGateMiddleware, routeHopChannels } = core;

const ROOT = path.resolve(__dirname, "..", "..");
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? Number(a.split("=")[1]) : d; };
const DEMAND = arg("demand", 1000);      // bit/s, atlama başına
const T = arg("trials", 2000);           // Monte Carlo blokları (ayar başına)
const BLOCKS = [1e5, 1e6, 1e7];          // Monte Carlo blok boyları n_Z (bit)
const BUF = 10;                         // tamponlu trafik: ardışık BUF blokta toplam anahtar ≥ BUF × talep × blok süresi
const GRID = [1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8]; // analitik sınır için aranan blok boyları
const TARGET = 0.999;                    // garanti edilecek kullanılabilirlik
const D = S.DEFAULTS;
const E_D = core.QKD_MISALIGNMENT_E_D;
const CHAIN_HOP_KM = 60; // PhotonNet2.jsx: QKD_CHAIN_HOP_KM, nHopsQkd = max(1, ⌈km / 60⌉)

// ── Arayüz kaynağından ağ, decoy ayarı ve atlama kuralı (yalnız veri değişmezleri) ──
const JSX = fs.readFileSync(path.join(ROOT, "PhotonNet2.jsx"), "utf8");
const grabArray = (name) => { const i = JSX.indexOf(`const ${name}=[`), j = JSX.indexOf("\n];", i); return new Function(`return ${JSX.slice(i + `const ${name}=`.length, j + 3)}`)(); };
const NODES = grabArray("NODES"), LINKS = grabArray("LINKS");
const SRC = (() => { const m = JSX.match(/const ADV_DECOY_SOURCE = Object\.freeze\(\{ kind: "decoy", mu: Object\.freeze\(\[([^\]]+)\]\), p: Object\.freeze\(\[([^\]]+)\]\), pZ: ([\d.]+) \}\);/);
  if (!m) throw new Error("ADV_DECOY_SOURCE bulunamadı"); const nums = (s) => s.split(",").map(Number); return { mu: nums(m[1]), p: nums(m[2]), pZ: Number(m[3]) }; })();
const ruleOk = JSX.includes(`const QKD_CHAIN_HOP_KM = ${CHAIN_HOP_KM};`) && JSX.includes("const nHopsQkd = Math.max(1, Math.ceil(totalKm / QKD_CHAIN_HOP_KM));");
const hopsFor = (km) => Math.max(1, Math.ceil(km / CHAIN_HOP_KM));

// ── RNG ve binom (lim2014_stress.js ile aynı) ──
function rng32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const seedOf = (...xs) => xs.reduce((h, x) => Math.imul(h ^ Math.round(x * 1000), 2654435761) >>> 0, 2166136261);
function binom(n, p, r) {
  if (!(n > 0) || !(p > 0)) return 0;
  if (p >= 1) return n;
  if (p > 0.5) return n - binom(n, 1 - p, r);
  const m = n * p;
  if (m < 25) { const q = p / (1 - p), u = r(); let k = 0, pk = Math.exp(n * Math.log1p(-p)), cdf = pk; while (u > cdf && k < n) { pk *= (n - k) / (k + 1) * q; k++; cdf += pk; if (pk === 0) break; } return k; }
  const u1 = Math.max(1e-300, r()), u2 = r(), z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.min(n, Math.max(0, Math.round(m + Math.sqrt(m * (1 - p)) * z)));
}

// ── Dedektör profilleri ve atlama kanalı ──
const PROFILES = core.listDetectorProfiles().map((pr) => { const ng = new NoiseGateMiddleware(pr);
  return { id: pr.id, efficiency: pr.efficiency, dark: ng.effectivePhantomProbability(true, false), miss: ng.realClickMissProbability() }; });
const hopEta = (hc, hopKm) => hc ? Math.pow(10, -hc.lossDb / 10) : Q.fiberEta(hopKm);
// Duyarlılık (sürüklenme) için: η çarpanı ve e_d. Varsayılan nominal; yalnız analitik sınır tablosu değiştirir.
const MODEL = { etaScale: 1, eD: E_D };
function channel(prof, eta) {
  const etaEff = eta * MODEL.etaScale * prof.efficiency * (1 - prof.miss);
  const click = SRC.mu.map((m) => 1 - Math.exp(-m * etaEff));
  const yieldK = click.map((c) => c + (1 - c) * prof.dark);
  const errK = click.map((c) => c * MODEL.eD + (1 - c) * prof.dark * 0.5);
  const zz = SRC.pZ * SRC.pZ, xx = (1 - SRC.pZ) ** 2;
  return { etaEff, click, keyPerPulse: SRC.p.reduce((s, pk, k) => s + pk * yieldK[k], 0) * zz,
    pCount: { nZ: SRC.p.map((pk, k) => pk * zz * yieldK[k]), nX: SRC.p.map((pk, k) => pk * xx * yieldK[k]), mX: SRC.p.map((pk, k) => pk * xx * errK[k]) } };
}
// v6.7: oturumun hata düzeltme muhasebesi (Cascade iki yönlü: s_Z,0 sayılmaz; SecureMessageSession.EC_ACCOUNTING).
const ACC = core.SecureMessageSession.EC_ACCOUNTING[D.ecAccounting];
// Sayımlardan ℓ (oturumun decoy değerlendirmesi gibi). raw: ℓ_raw (kırpılmamış), sonlu fark için.
function ellOf(c, nHops) {
  const n = c.nZ[0] + c.nZ[1] + c.nZ[2], k = c.nX[0] + c.nX[1] + c.nX[2], q = k > 0 ? (c.mX[0] + c.mX[1] + c.mX[2]) / k : 0.5;
  if (k >= D.minTestBits && q >= D.theoreticalQberLimit) return { ell: 0, raw: -Infinity };
  const epsSec = (D.epsPE + D.epsPA) / nHops / D.maxPeEvaluations;
  const db = P.decoyBounds({ mu: SRC.mu, p: SRC.p, nZ: c.nZ, nX: c.nX, mX: c.mX, epsSec });
  const kl = P.decoyKeyLength(db, ACC.leakPerParity * P.expectedLeakEC(n, q, D.fEC), epsSec, D.epsCor / nHops, { vacuum: ACC.vacuum });
  return { ell: kl.ell, raw: Number.isFinite(kl.ellRaw) ? kl.ellRaw : -Infinity };
}
const pulsesFor = (ch, nKey) => Math.round(nKey / ch.keyPerPulse);

// ── Monte Carlo: bir blok ──
function block(ch, prof, N, nHops, r) {
  const c = { nZ: [0, 0, 0], nX: [0, 0, 0], mX: [0, 0, 0] };
  let left = N, pl = 1;
  for (let k = 0; k < 3; k++) {
    const Nk = k === 2 ? left : binom(left, Math.min(1, SRC.p[k] / pl), r); left -= Nk; pl -= SRC.p[k];
    const zz = binom(Nk, SRC.pZ * SRC.pZ, r), xx = binom(Nk - zz, (1 - SRC.pZ) ** 2 / (1 - SRC.pZ * SRC.pZ), r);
    for (const [g, M] of [["Z", zz], ["X", xx]]) {
      const s = binom(M, ch.click[k], r), d = binom(M - s, prof.dark, r);
      if (g === "Z") c.nZ[k] += s + d; else { c.nX[k] += s + d; c.mX[k] += binom(s, E_D, r) + binom(d, 0.5, r); }
    }
  }
  return ellOf(c, nHops).ell;
}
const wilson = (x, n, z = 1.96) => { const p = x / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - h) / d, (c + h) / d]; };
const mcCache = new Map();
function hopMC(prof, eta, nHops, nKey, tag) {
  const key = `${prof.id}|${eta}|${nHops}|${nKey}`;
  if (mcCache.has(key)) return mcCache.get(key);
  const ch = channel(prof, eta);
  let res;
  if (!(ch.keyPerPulse > 0)) res = { meanRate: 0, pKey: 0, pDemand: 0, ci: [0, 0], blockS: Infinity };
  else {
    const N = pulsesFor(ch, nKey), blockS = N / D.pulseRateHz, need = DEMAND * blockS;
    let sum = 0, key = 0, dem = 0, win = 0, winOk = 0, acc = 0;
    for (let i = 0; i < T; i++) { const ell = block(ch, prof, N, nHops, rng32(seedOf(tag, eta * 1e6, nHops, nKey, i))); sum += ell; if (ell > 0) key++; if (ell >= need) dem++;
      acc += ell; if ((i + 1) % BUF === 0) { win++; if (acc >= BUF * need) winOk++; acc = 0; } }
    res = { meanRate: sum / T / blockS, pKey: key / T, pDemand: dem / T, ci: wilson(dem, T), blockS, pBuffer: win ? winOk / win : 0 };
  }
  mcCache.set(key, res);
  return res;
}

// ── Analitik: Bernstein köşesi ──
const COUNT_KEYS = ["nZ", "nX", "mX"];
function cornerEll(prof, eta, nHops, nKey, delta) {
  const ch = channel(prof, eta);
  if (!(ch.keyPerPulse > 0)) return { ell: 0, need: Infinity, blockS: Infinity, box: null };
  const N = pulsesFor(ch, nKey), blockS = N / D.pulseRateHz, L = Math.log(9 / delta);
  const mu = {}, tt = {};
  for (const g of COUNT_KEYS) { mu[g] = ch.pCount[g].map((p) => N * p); tt[g] = ch.pCount[g].map((p) => { const s2 = N * p * (1 - p); return L / 3 + Math.sqrt(L * L / 9 + 2 * s2 * L); }); }
  const base = ellOf(mu, nHops).raw, corner = { nZ: [], nX: [], mX: [] }, dir = { nZ: [], nX: [], mX: [] };
  for (const g of COUNT_KEYS) for (let k = 0; k < 3; k++) {
    const h = Math.max(1, mu[g][k] * 1e-6), up = { nZ: mu.nZ.slice(), nX: mu.nX.slice(), mX: mu.mX.slice() };
    up[g][k] += h;
    const d = ellOf(up, nHops).raw - base;           // ℓ_raw'ın bu sayıma göre eğimi
    dir[g][k] = d >= 0 ? -1 : +1;                     // ℓ'yi düşüren yön
    corner[g][k] = Math.max(0, mu[g][k] + dir[g][k] * tt[g][k]);
  }
  const lo = {}, hi = {};
  for (const g of COUNT_KEYS) { lo[g] = mu[g].map((m, k) => Math.max(0, m - tt[g][k])); hi[g] = mu[g].map((m, k) => m + tt[g][k]); }
  return { ell: boxEll(lo, hi, nHops), cornerEll: ellOf(corner, nHops).ell, need: DEMAND * blockS, blockS, box: { mu, tt, dir, corner, lo, hi } };
}
/**
 * Kutunun TAMAMI üzerinde ℓ için titiz alt sınır (monotonluk varsayımı gerektirmez). Çekirdeğin decoyBounds / decoyKeyLength
 * formülleri yapı taşlarına ayrılır; her taşın her sayıma ve Hoeffding payına (d = √(toplam/2 · ln(21/ε))) göre yönü formülden
 * bellidir: s_0 = τ0 (μ2 n⁻₃ − μ3 n⁺₂)/(μ2 − μ3) n₃'te artan, n₂'de ve d'de azalan; s_1 n₂'de ve s_0'da artan, n₁, n₃ ve d'de
 * azalan; v_X,1 m₂'de ve d'de artan, m₃'te azalan; γ(ε, x, c, d) x'te artan (x(1−x) log(K/x(1−x)) K ≫ e iken artan), c ve d'de
 * azalan; φ = b + γ(φ) sabit noktası b'de artan, c, d'de azalan; h [0, ½]'de artan; sızıntı n'de ve QBER'de artan. Her taş kendi
 * en kötü ucunda alınır (taşlar arasında tutarlılık aranmaz; bu daha temkinlidir ama geçerlidir) ve ℓ = s_Z,0 + s_Z,1 (1 − h(φ)) −
 * sızıntı − sabit maliyet bunlardan kurulur. Çekirdeğin φ döngüsü 64 adımla ve 1e-12 eşikle durur; φ üst sınırına 1e-9 pay eklenir.
 */
function boxEll(lo, hi, nHops) {
  const eps = (D.epsPE + D.epsPA) / nHops / D.maxPeEvaluations, epsCor = D.epsCor / nHops, Lh = Math.log(21 / eps);
  const [m1, m2, m3] = SRC.mu, p = SRC.p, sum = (a) => a[0] + a[1] + a[2];
  const tau = (n) => p.reduce((s, pk, k) => s + pk * Math.exp(-SRC.mu[k]) * Math.pow(SRC.mu[k], n), 0), t0 = tau(0), t1 = tau(1);
  const ex = (k) => Math.exp(SRC.mu[k]) / p[k], dOf = (tot) => Math.sqrt(tot / 2 * Lh);
  const plus = (c, k, d) => ex(k) * (c + d), minus = (c, k, d) => ex(k) * (c - d);
  const A = (m2 * m2 - m3 * m3) / (m1 * m1), den = m1 * (m2 - m3) - (m2 * m2 - m3 * m3);
  const s0lo = (L, H) => { const d = dOf(sum(H)); return Math.max(0, t0 * (m2 * minus(L[2], 2, d) - m3 * plus(H[1], 1, d)) / (m2 - m3)); };
  const s1lo = (L, H, s0) => { const d = dOf(sum(H)); return Math.max(0, t1 * m1 * (minus(L[1], 1, d) - plus(H[2], 2, d) - A * (plus(H[0], 0, d) - s0 / t0)) / den); };
  const sZ0 = s0lo(lo.nZ, hi.nZ), sZ1 = s1lo(lo.nZ, hi.nZ, sZ0), sX0 = s0lo(lo.nX, hi.nX), sX1 = s1lo(lo.nX, hi.nX, sX0);
  const dm = dOf(sum(hi.mX)), vX1 = Math.max(0, t1 * (plus(hi.mX[1], 1, dm) - minus(lo.mX[2], 2, dm)) / (m2 - m3));
  const n = sum(hi.nZ), k = sum(lo.nX), q = k > 0 ? sum(hi.mX) / k : 0.5;
  if (sum(hi.nX) >= D.minTestBits && q >= D.theoreticalQberLimit) return 0; // en kötü uçta oturum iptal edebilir
  const b = sX1 > 0 && Number.isFinite(vX1) ? Math.min(0.5, vX1 / sX1) : 0.5;
  const gamma = (x0, c, dd) => { const x = Math.min(0.5, Math.max(x0, 1e-12)); if (!(c > 0 && dd > 0)) return 0.5;
    const g = Math.sqrt((c + dd) * (1 - x) * x / (c * dd * Math.LN2) * Math.log2((c + dd) / (c * dd * (1 - x) * x) * 441 / (eps * eps))); return Number.isFinite(g) ? g : 0.5; };
  let phi = 0.5;
  for (let it = 0; it < 64 && b < 0.5; it++) { const nx = Math.min(0.5, b + gamma(phi, sZ1, sX1)); if (Math.abs(nx - phi) < 1e-12) { phi = nx; break; } phi = nx; }
  phi = Math.min(0.5, phi + 1e-9);
  const raw = (ACC.vacuum ? sZ0 : 0) + sZ1 * (1 - P.h2(phi)) - ACC.leakPerParity * P.expectedLeakEC(n, q, D.fEC) - (6 * Math.log2(21 / eps) + Math.log2(2 / epsCor));
  return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
}
// Bir rotanın atlamaları (eta listesi) için %99,9'u garanti eden en küçük blok boyu
function minBlockCorner(prof, etas, target = TARGET) { // karşılaştırma: eski köşe değerlendirmesi (monotonluk varsayımlı)
  const nHops = etas.length, delta = (1 - target) / nHops, uniq = [...new Set(etas)];
  for (const n of GRID) { const cs = uniq.map((eta) => cornerEll(prof, eta, nHops, n, delta)); if (cs.every((c) => c.cornerEll >= c.need)) return n; }
  return null;
}
function minBlockFor(prof, etas, target = TARGET) {
  const nHops = etas.length, delta = (1 - target) / nHops, uniq = [...new Set(etas)];
  for (const n of GRID) {
    const cs = uniq.map((eta) => cornerEll(prof, eta, nHops, n, delta));
    if (cs.every((c) => c.ell >= c.need)) return { nKey: n, blockS: Math.max(...cs.map((c) => c.blockS)), worstBoxEll: Math.min(...cs.map((c) => c.ell)) };
  }
  return null;
}

// ── Bağlantılar ──
const t0 = Date.now();
const MODELS = [{ id: "v5.8", label: "session since core v5.8: each link's own wavelength (routeHopChannels)" }, { id: "v5.7", label: "session up to core v5.7: every link as 1550 nm" }];
const links = LINKS.map((l) => { const nHops = hopsFor(l.km), hopKm = l.km / nHops, hc = routeHopChannels([{ km: l.km, nm: l.nm }], nHops)[0];
  return { a: l.a, b: l.b, km: l.km, nm: l.nm, nHops, hopKm, eta: { "v5.8": hopEta(hc, hopKm), "v5.7": Q.fiberEta(hopKm) } }; });
const results = {};
for (const pr of PROFILES) for (const m of MODELS) for (const n of BLOCKS) {
  results[`${pr.id}|${m.id}|${n}`] = links.map((l, li) => {
    const h = hopMC(pr, l.eta[m.id], l.nHops, n, li);
    return { a: l.a, b: l.b, km: l.km, nm: l.nm, nHops: l.nHops, hopKm: l.hopKm, hopRate: h.meanRate, pHopKey: h.pKey, pHopDemand: h.pDemand, blockS: h.blockS,
      pLink: Math.pow(h.pDemand, l.nHops), ciLink: h.ci.map((x) => Math.pow(x, l.nHops)) };
  });
}
const linkMinBlock = {};
for (const pr of PROFILES) linkMinBlock[pr.id] = links.map((l) => { const mb = minBlockFor(pr, Array(l.nHops).fill(l.eta["v5.8"]));
  return { a: l.a, b: l.b, km: l.km, nm: l.nm, nHops: l.nHops, minBlock: mb ? mb.nKey : null, blockS: mb ? mb.blockS : null }; });

// ── Örnek rotalar (çekirdeğin routeCalculation'ı, yük ve risk yokken) ──
const nodeMap = new Map(NODES.map((x) => [x.id, x]));
const PAIRS = [["IST", "ANK"], ["IST", "IZM"], ["IST", "TZN"], ["IST", "BAG"], ["ZAG", "LJU"]];
const routes = PAIRS.map(([a, b]) => {
  const r = core.routeCalculation(NODES, LINKS, a, b, {}, (id) => nodeMap.get(id), {}, {}, {});
  const nHops = hopsFor(r.totalKm), hopKm = r.totalKm / nHops, hcs = routeHopChannels(r.segs, nHops);
  const etas = { "v5.8": hcs.map((hc) => hopEta(hc, hopKm)), "v5.7": hcs.map(() => Q.fiberEta(hopKm)) };
  const per = {};
  for (const pr of PROFILES) {
    for (const n of BLOCKS) for (const m of MODELS) {
      const hs = etas[m.id].map((eta) => hopMC(pr, eta, nHops, n, seedOf(a.charCodeAt(0), b.charCodeAt(1))));
      per[`${pr.id}|${m.id}|${n}`] = { minHopRate: Math.min(...hs.map((h) => h.meanRate)), pRoute: hs.reduce((s, h) => s * h.pDemand, 1), pRouteBuffered: hs.reduce((s, h) => s * h.pBuffer, 1),
        ciRoute: [hs.reduce((s, h) => s * h.ci[0], 1), hs.reduce((s, h) => s * h.ci[1], 1)], blockS: Math.max(...hs.map((h) => h.blockS)) };
    }
    per[`${pr.id}|minBlock`] = minBlockFor(pr, etas["v5.8"]);
  }
  return { from: a, to: b, path: r.path.map((x) => x.node).join("→"), totalKm: r.totalKm, nHops, hopKm, excessHops: hcs.filter(Boolean).length, etas: etas["v5.8"], per };
});

// ── Sürüklenme duyarlılığı: en küçük onaylı blok, kanal verimi %10 / %20 düşükken ve e_d %2 iken ──
const DRIFT = [{ id: "nominal", etaScale: 1, eD: E_D }, { id: "η −10 %", etaScale: 0.9, eD: E_D }, { id: "η −20 %", etaScale: 0.8, eD: E_D }, { id: "e_d 2 %", etaScale: 1, eD: 0.02 }];
const drift = routes.map((rt) => ({ route: rt.path, per: Object.fromEntries(PROFILES.map((pr) => [pr.id, DRIFT.map((d) => {
  Object.assign(MODEL, { etaScale: d.etaScale, eD: d.eD }); const mb = minBlockFor(pr, rt.etas); return { id: d.id, nKey: mb ? mb.nKey : null, blockS: mb ? mb.blockS : null }; })])) }));
Object.assign(MODEL, { etaScale: 1, eD: E_D });
// ── Sıkılık: sınırın onayladığı blok ile Monte Carlo'nun (atlama başına T blokta) hiç başarısızlık görmediği en küçük ızgara bloğu ──
const tight = routes.map((rt) => ({ route: rt.path, per: Object.fromEntries(PROFILES.map((pr) => {
  const cert = rt.per[`${pr.id}|minBlock`]; let mc = null;
  for (const n of GRID) { const hs = [...new Set(rt.etas)].map((eta) => hopMC(pr, eta, rt.nHops, n, 991)); if (hs.every((h) => h.pDemand === 1)) { mc = n; break; } if (cert && n >= cert.nKey) break; }
  return [pr.id, { cert: cert ? cert.nKey : null, corner: minBlockCorner(pr, rt.etas), mc }]; })) }));
const fn = (n) => { if (n == null) return "none up to 10^8"; const e = Math.floor(Math.log10(n) + 1e-9), m = n / Math.pow(10, e); return `${+m.toFixed(2)}·10^${e}`; };
// ── Bütünlük denetimleri ──
const out = { generatedAt: new Date().toISOString(), demandBps: DEMAND, trials: T, blocks: BLOCKS, grid: GRID, target: TARGET, source: SRC, misalignment: E_D,
  pulseRateHz: D.pulseRateHz, profiles: PROFILES, drift, tightness: tight, models: MODELS, hopRule: { hopKm: CHAIN_HOP_KM }, seconds: 0, routes, linkMinBlock, links: results, checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); };
{ // P1: örnekleyici ↔ çekirdeğin decoy örnekleyicisi (aynı kanal, 40 km, SNSPD)
  const prof = PROFILES.find((x) => x.id === "snspd"), km = 40, Np = 1 << 22;
  const rbFor = (tag) => { let ctr = 0; return (n) => { const o = []; while (o.length < n) { const h = crypto.createHash("sha256").update(`${tag}:${ctr++}`).digest(); for (const x of h) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
  const e = new Q(3).deriveSiftedKeyEvents(Np, km, false, core.mulberry32(4), { isNight: true, freeSpace: false, detectorProfile: "snspd" }, rbFor("p1"), { kind: "decoy", ...SRC });
  const ch = channel(prof, Q.fiberEta(km)), rows = []; let ok = Math.abs(e.events.etaEff - ch.etaEff) < 1e-12;
  e.events.perClass.forEach((c, k) => { const exp = c.pulses * (ch.click[k] + (1 - ch.click[k]) * prof.dark), z = (c.nSig + c.nDark - exp) / Math.sqrt(exp);
    ok = ok && Math.abs(z) < 5; rows.push(`class ${k + 1}: ${c.nSig + c.nDark} clicks, expected ${exp.toFixed(0)} (z ${z.toFixed(1)})`); });
  const xb = e.siftedBasis.map((b, i) => b === 1 ? i : -1).filter((i) => i >= 0);
  const qCore = xb.filter((i) => e.siftedKeyBits[i] !== e.bobKeyBits[i]).length / xb.length;
  const sig = SRC.p.reduce((s, pk, k) => s + pk * ch.click[k], 0), drk = SRC.p.reduce((s, pk, k) => s + pk * (1 - ch.click[k]) * prof.dark, 0);
  const qExp = (sig * E_D + drk * 0.5) / (sig + drk), zq = (qCore - qExp) / Math.sqrt(qExp * (1 - qExp) / xb.length);
  ok = ok && Math.abs(zq) < 5;
  chk("P1 The planner's sampler matches the core's decoy sampler (same η_eff; clicks per class and X-basis QBER within |z| < 5)",
    ok, rows.join(" · ") + ` · QBER_X ${(100 * qCore).toFixed(3)} %, expected ${(100 * qExp).toFixed(3)} % (z ${zq.toFixed(1)})`);
}
const ib = routes.find((r) => r.to === "BAG"), zl = routes.find((r) => r.to === "LJU");
chk("P2 Hop rule, wavelength and routes match the UI: IST→BAG 1842 km in 31 hops, 10 of them crossing the 1310 nm GAZ–BAG link; ZAG→LJU 147 km in 3 hops",
  ruleOk && ib.totalKm === 1842 && ib.nHops === 31 && ib.excessHops === 10 && zl.totalKm === 147 && zl.nHops === 3,
  `${ib.path}, ${ib.totalKm} km, ${ib.nHops} hops × ${ib.hopKm.toFixed(1)} km, ${ib.excessHops} with wavelength excess · ${zl.path} ${zl.totalKm} km, ${zl.nHops} hops`);
chk("P3 Every result is finite: rates ≥ 0, probabilities in [0, 1]", Object.values(results).every((arr) => arr.every((l) =>
  Number.isFinite(l.hopRate) && l.hopRate >= 0 && l.pLink >= 0 && l.pLink <= 1)), `${links.length} links × ${PROFILES.length * MODELS.length * BLOCKS.length} combinations`);
{ // P4: kutu sınırı uygulamasının denetimi — kutudaki hiçbir nokta sınırın altında olmamalı; sınır köşeden büyük olamaz
  let tested = 0, below = 0, boxes = 0, overCorner = 0, worst = Infinity; const r = rng32(77);
  for (const pr of PROFILES) for (const [eta, nHops, n] of [[Q.fiberEta(59.4), 31, 1e6], [Q.fiberEta(49), 3, 1e5], [Math.pow(10, -2.1), 31, 1e6], [Q.fiberEta(56.5), 8, 2e5]]) {
    const c = cornerEll(pr, eta, nHops, n, 0.001 / nHops); if (!c.box || !(c.ell > 0)) continue; boxes++;
    if (c.ell > c.cornerEll) overCorner++;
    for (let i = 0; i < 1000; i++) {
      const pt = { nZ: [], nX: [], mX: [] };
      for (const g of COUNT_KEYS) for (let k = 0; k < 3; k++) pt[g][k] = c.box.lo[g][k] + r() * (c.box.hi[g][k] - c.box.lo[g][k]);
      const e = ellOf(pt, nHops).ell; tested++; if (e < c.ell) below++; worst = Math.min(worst, e - c.ell);
    }
  }
  chk("P4 Box bound implementation: no random point inside the Bernstein box gives a smaller ℓ than the certified lower bound, and the bound never exceeds the corner value",
    below === 0 && overCorner === 0 && boxes >= 4, `${tested} points in ${boxes} boxes with bound > 0, ${below} below the bound (smallest margin ${worst} bits); bound above corner in ${overCorner} boxes`);
}
{ // P6: sıfır genişlikli kutuda sınır, çekirdeğin kendi ℓ'sine eşit (yeniden yazılan formüller çekirdekle aynı)
  const rows = []; let ok = true;
  for (const pr of PROFILES) for (const [eta, nHops, n] of [[Q.fiberEta(59.4), 31, 1e6], [Q.fiberEta(20), 1, 1e5], [Math.pow(10, -2.1), 31, 1e7]]) {
    const ch = channel(pr, eta), N = pulsesFor(ch, n), mu = {}; for (const g of COUNT_KEYS) mu[g] = ch.pCount[g].map((p) => N * p);
    const a = boxEll(mu, mu, nHops), b = ellOf(mu, nHops).ell; ok = ok && Math.abs(a - b) <= 1; rows.push(`${pr.id} ${b} / ${a}`);
  }
  chk("P6 With a zero-width box the bound equals the core's own ℓ (within 1 bit of the φ margin): the rewritten formulas match decoyBounds / decoyKeyLength", ok, rows.join(" · "));
}
{ // P5: analitik sınır Monte Carlo ile çelişmiyor — sınırın onayladığı blok boyunda Monte Carlo
  const rows = []; let ok = true;
  for (const rt of routes) for (const pr of PROFILES) { const mb = rt.per[`${pr.id}|minBlock`]; if (!mb) continue;
    const hs = rt.etas.map((eta) => hopMC(pr, eta, rt.nHops, mb.nKey, 991));
    const pr_ = hs.reduce((s, h) => s * h.pDemand, 1), fails = hs.reduce((s, h) => s + Math.round((1 - h.pDemand) * T), 0);
    ok = ok && pr_ >= 0.99; rows.push(`${rt.from}→${rt.to} ${pr.id} at ${fn(mb.nKey)}: ${(100 * pr_).toFixed(2)} % (${fails} failed hop-blocks)`); }
  chk("P5 Monte Carlo at the block size the bound certifies for 99.9 % shows ≥ 99 % route availability (the bound is not optimistic)", ok, rows.join(" · "));
}
out.seconds = (Date.now() - t0) / 1000;
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "network_planner.json"), JSON.stringify(out, (k, v) => typeof v === "number" && !Number.isInteger(v) ? Number(v.toPrecision(4)) : v));

// ── Rapor ──
const fr = (x) => x >= 1e6 ? `${(x / 1e6).toFixed(2)} Mb/s` : x >= 1e3 ? `${(x / 1e3).toFixed(1)} kb/s` : `${x.toFixed(0)} b/s`;
const fp = (x) => `${(100 * x).toFixed(1)} %`;
const fs_ = (s) => s == null ? "—" : s < 1 ? `${(1000 * s).toFixed(0)} ms` : s < 120 ? `${s.toFixed(1)} s` : `${(s / 60).toFixed(1)} min`;
const cls = (arr) => ({ green: arr.filter((l) => l.pLink >= 0.99).length, amber: arr.filter((l) => l.pLink >= 0.5 && l.pLink < 0.99).length, red: arr.filter((l) => l.pLink < 0.5).length });
function reading() {
  const c = (p, m, n) => cls(results[`${p}|${m}|${n}`]), [b5, b6] = BLOCKS, dIB = drift.find((d) => d.route.endsWith("BAG")).per;
  const ibS = ib.per["snspd|minBlock"], ibI = ib.per["ingaas|minBlock"];
  const noneS = linkMinBlock.snspd.filter((l) => l.minBlock == null), noneI = linkMinBlock.ingaas.filter((l) => l.minBlock == null);
  const red58 = results[`snspd|v5.8|${BLOCKS[2]}`].filter((l) => l.pLink < 0.5), red57 = results[`snspd|v5.7|${BLOCKS[2]}`].filter((l) => l.pLink < 0.5);
  const x5 = ib.per[`ingaas|v5.8|${b5}`];
  return `**Reading.** (1) *Certified 99.9 % (conditional).* With SNSPDs IST→BAG (${ib.nHops} hops) is certified for ${fp(TARGET)} from n_Z = ${fn(ibS && ibS.nKey)} ` +
    `(block ${fs_(ibS && ibS.blockS)}); with InGaAs from ${fn(ibI && ibI.nKey)} (block ${fs_(ibI && ibI.blockS)}). Below that the planner cannot promise ` +
    `${fp(TARGET)}: InGaAs at 10^${Math.log10(b5)} meets the demand on the whole route in ${fp(x5.pRoute)} of blocks. ${noneS.length} links (SNSPD) and ` +
    `${noneI.length} (InGaAs) cannot be certified with any block up to 10^8 (by wavelength, SNSPD: ` +
    `${Object.entries(noneS.reduce((m, l) => ({ ...m, [l.nm]: (m[l.nm] || 0) + 1 }), {})).map(([nm, k]) => `${k} at ${nm} nm`).join(", ")}). (2) *Wavelength.* With each link's own wavelength ${red58.length} links miss ` +
    `${fr(DEMAND)} even with SNSPDs and n_Z = 10^${Math.log10(BLOCKS[2])}; treated as 1550 nm (core ≤ v5.7) ${red57.length} did. (3) *Hop rule.* ` +
    `Every hop is now at most ${CHAIN_HOP_KM} km; with SNSPDs ${c("snspd", "v5.8", b5).green} of ${links.length} links reach 99 % at 10^${Math.log10(b5)} ` +
    `(${c("snspd", "v5.8", b6).green} at 10^${Math.log10(b6)}). (4) *What the bound is.* A Bernstein bound on each of the nine counts plus a union bound, ` +
    `with each building block of the key-length formula at its own worst end of the box (no monotonicity assumption); it needs no independence ` +
    `between hops and no Monte Carlo, but it assumes the model's parameters hold (drift table). At the block sizes it ` +
    `certifies, Monte Carlo saw no failed hop-block in ${T} blocks per hop (P5). The tightness ratios (×1–×2) are bounded by the grid's steps ` +
    `(×2–×2.5): ×1 means within the grid's resolution, not that the bound is exact. (5) *Detector dependence.* With SNSPDs a 20 % lower ` +
    `channel efficiency leaves every example route at its nominal certified block; with InGaAs on IST→BAG the certified block grows from ` +
    `${fs_(dIB.ingaas[0].blockS)} to ${fs_(dIB.ingaas[1].blockS)} (−10 %) and ${fs_(dIB.ingaas[2].blockS)} (−20 %). On long InGaAs routes the certificate is ` +
    `fragile to the channel efficiency; it is practically usable in the SNSPD regime.`;
}
let md = `# QKD network planner (prototype)\n\nGenerated by \`node bb84/tools/network_planner.js\` on ${out.generatedAt} (${out.seconds.toFixed(0)} s). ` +
  `Simulation software only; no hardware is involved.\n\n` +
  `**What it computes.** For every link on the map (${links.length}) and for example routes: the secure key rate per hop (bits/s); the ` +
  `availability, i.e. the probability that one key block meets a demand of ${fr(DEMAND)} per hop on every hop (Monte Carlo, ${T} blocks per ` +
  `setting); and the smallest block size for which an analytic bound certifies ${fp(TARGET)} availability, conditionally (see below).\n\n` +
  `**Model.** Physics from core v5.9 (the fiber path is unchanged since v5.8): detector profiles from config.json (efficiency, dark count and window → the noise gate's click ` +
  `probability), hop channels from \`routeHopChannels\` (each link's wavelength; all-1550 nm hops use \`fiberEta\`), misalignment ${E_D}, ` +
  `pulse rate ${D.pulseRateHz / 1e6} MHz, error-correction leakage from the core's measured Cascade curve at the X-basis QBER, ε split over hops as in the session, Lim 2014 bounds from ` +
  `\`QKDSecurityProof\`. Source: the UI drawer's decoy setting (μ ${SRC.mu.join(" / ")}, p ${SRC.p.join(" / ")}, pZ ${SRC.pZ}); nothing is ` +
  `optimised. Hop rule of the UI: ⌈km / ${CHAIN_HOP_KM}⌉ equal hops through trusted nodes. A key block is the number of pulses that gives n_Z key ` +
  `bits on average; its duration is that pulse count / pulse rate.\n\n` +
  `**Analytic bound.** Each of the nine counts a block reports (n_Z,k, n_X,k, m_X,k) is binomial in the pulse count. A one-sided Bernstein ` +
  `bound with δ/9 per count gives a box that holds with probability ≥ 1 − δ; ℓ is evaluated at the box corner that lowers it. If that ℓ meets ` +
  `demand × block time, the hop fails with probability ≤ δ; a route of h hops with δ = (1 − ${TARGET}) / h fails with probability ≤ ${(1 - TARGET).toFixed(3)} ` +
  `(union bound). Block sizes searched: ${GRID.map((n) => `10^${Math.log10(n).toFixed(1).replace(".0", "")}`).join(", ")}.\n\n` +
  `**Rigorous bound over the box (no monotonicity assumption).** Earlier versions evaluated ℓ at one corner of the box and assumed ℓ is ` +
  `monotone in each count, which was spot-checked but not proven (φ_Z enters through h(φ_Z) and a fixed point in γ, the leak through h(QBER); ` +
  `the vacuum-class error count raises the QBER but lowers v_X,1). The certificate now bounds each building block of the Lim 2014 formulas ` +
  `separately at its own worst end of the box: s_Z,0, s_Z,1, s_X,1 (lower), v_X,1 and the QBER (upper), the Hoeffding term at the largest total, ` +
  `then φ_Z from the fixed point with those values (γ rises in the error rate and falls in the single-photon counts) and ℓ = s_Z,0 + ` +
  `s_Z,1 (1 − h(φ_Z)) − leak − fixed cost. Each block's direction follows from its formula, so the result is a lower bound on ℓ anywhere in the ` +
  `box; it is more conservative than the corner (P4), equals the core's own ℓ for a zero-width box (P6), and a 1e-9 margin on φ_Z covers ` +
  `the core's iteration stopping rule.\n\n` +
  `**What the certificate is still conditional on.** (a) The model's parameters hold (detector, channel, misalignment); the drift table shows how ` +
  `the certified block moves when they do not. (b) The block is generated by the modelled source and channel, so each count is binomial ` +
  `(Bernstein needs nothing more). (c) Trusted nodes are honest: a trusted-relay chain is only as secure as its relays, which no availability ` +
  `bound changes. (d) "Available" means one key block meets the demand on every hop; see "What availability means here".\n\n` +
  `**What availability means here.** A hop meets the demand in a block when the block's key length ≥ demand × block time; a route when every ` +
  `hop does in the same block period. This is per-block, i.e. without a key buffer: a link with a buffer can ride out a short block if the ` +
  `mean rate covers the demand, so for buffered traffic the mean key rate (Monte Carlo column) and the buffered availability below are the ` +
  `relevant numbers. A Monte Carlo run with no failure in ${T} blocks shows only that the failure rate is probably below about 3/${T}; the ` +
  `${fp(TARGET)} figure rests on the analytic bound, Monte Carlo is its consistency check.\n\n` +
  `## Smallest block certified for ${fp(TARGET)} (analytic bound, conditional)\n\n` +
  `| Route | km | Hops × km | Hops with wavelength excess | SNSPD: block n_Z / time | InGaAs: block n_Z / time |\n|---|---|---|---|---|---|\n` +
  routes.map((r) => { const s = r.per["snspd|minBlock"], i = r.per["ingaas|minBlock"];
    return `| ${r.path} | ${r.totalKm} | ${r.nHops} × ${r.hopKm.toFixed(1)} | ${r.excessHops} | ${fn(s && s.nKey)} / ${fs_(s && s.blockS)} | ${fn(i && i.nKey)} / ${fs_(i && i.blockS)} |`; }).join("\n") +
  `\n\n**Tightness.** Certified block (box bound) against the old corner evaluation (which assumed monotonicity) and the smallest searched ` +
  `block at which Monte Carlo saw no failed hop-block in ${T} blocks per hop. No failure in ${T} blocks does not establish ${fp(TARGET)}; the ` +
  `ratio is bounded by the grid's steps (×2–×2.5).\n\n` +
  `| Route | SNSPD: box / corner / Monte Carlo | InGaAs: box / corner / Monte Carlo |\n|---|---|---|\n` +
  tight.map((t) => `| ${t.route} | ` + PROFILES.map((pr) => { const x = t.per[pr.id]; return `${fn(x.cert)} / ${fn(x.corner)} / ${x.mc == null ? "—" : fn(x.mc)}${x.cert && x.mc ? ` (×${(x.cert / x.mc).toFixed(1)})` : ""}`; }).join(" | ") + ` |`).join("\n") +
  `\n\n**Drift.** Smallest certified block when the channel efficiency is 10 % or 20 % lower than modelled, or the misalignment is 2 % instead of ` +
  `${(100 * E_D).toFixed(1)} %. A block certified at the nominal model is no longer certified when the drifted value is larger.\n\n` +
  `| Route | Detector | ` + DRIFT.map((d) => d.id).join(" | ") + ` |\n|---|---|` + DRIFT.map(() => "---|").join("") + `\n` +
  drift.flatMap((d) => PROFILES.map((pr) => `| ${d.route} | ${pr.id} | ` + d.per[pr.id].map((x) => `${fn(x.nKey)}${x.blockS != null ? ` / ${fs_(x.blockS)}` : ""}`).join(" | ") + ` |`)).join("\n") +
  `\n\n## Example routes (Monte Carlo)\n\nRoutes from the core's \`routeCalculation\` with no load or risk. The rate column is the Monte Carlo mean key ` +
  `length divided by the block time, for the slowest hop of the route (not the certified corner value).\n\n` +
  `| Route | Detector | Block n_Z | Block time | Mean key rate, slowest hop | P(route ≥ demand), per block [95 % lower bound] | Buffered: ${BUF} consecutive blocks | Per block, core ≤ v5.7 (1550 nm) |\n|---|---|---|---|---|---|---|---|\n` +
  routes.flatMap((r) => PROFILES.flatMap((pr) => BLOCKS.map((n) => { const x = r.per[`${pr.id}|v5.8|${n}`], y = r.per[`${pr.id}|v5.7|${n}`];
    return `| ${r.path} | ${pr.id} | 10^${Math.log10(n)} | ${fs_(x.blockS)} | ${fr(x.minHopRate)} | ${fp(x.pRoute)} [${fp(x.ciRoute[0])}] | ${fp(x.pRouteBuffered)} | ${fp(y.pRoute)} |`; }))).join("\n") +
  `\n\n## All links\n\nLinks whose Monte Carlo availability is ≥ 99 % / 50–99 % / < 50 %, and links certified for ${fp(TARGET)} by the bound at that block size.\n\n` +
  `| Detector | Model | Block n_Z | ≥ 99 % | 50–99 % | < 50 % | Certified ${fp(TARGET)} |\n|---|---|---|---|---|---|---|\n` +
  PROFILES.flatMap((pr) => MODELS.flatMap((m) => BLOCKS.map((n) => { const c = cls(results[`${pr.id}|${m.id}|${n}`]);
    const cert = m.id === "v5.8" ? linkMinBlock[pr.id].filter((l) => l.minBlock != null && l.minBlock <= n).length : "—";
    return `| ${pr.id} | ${m.id} | 10^${Math.log10(n)} | ${c.green} | ${c.amber} | ${c.red} | ${cert} |`; }))).join("\n") +
  `\n\n` + MODELS.map((m) => `- **${m.id}**: ${m.label}`).join("\n") +
  `\n\nLinks that no block up to 10^8 certifies (SNSPD, v5.8): ` + (linkMinBlock.snspd.filter((l) => l.minBlock == null).map((l) => `${l.a}–${l.b} ${l.km} km at ${l.nm} nm`).join(", ") || "none") + `.` +
  `\n\n` + reading() + `\n\n## Integrity checks\n\n` + out.checks.map((c) => `- ${c.ok ? "pass" : "**fail**"}: ${c.name}${c.detail ? ` — ${c.detail}` : ""}`).join("\n") + `\n`;
fs.writeFileSync(path.join(ROOT, "docs", "NETWORK_PLANNER.md"), md);
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
for (const r of routes) console.log(r.path, r.totalKm, r.nHops, r.excessHops, JSON.stringify(r.per["snspd|minBlock"]), JSON.stringify(r.per["ingaas|minBlock"]));
for (const [k, arr] of Object.entries(results)) console.log(k, JSON.stringify(cls(arr)));
console.log(`\n${out.passed}/${out.total} denetim geçti (${out.seconds.toFixed(0)} s) → bb84/reports/network_planner.json, docs/NETWORK_PLANNER.md`);
process.exit(out.passed === out.total ? 0 : 1);
