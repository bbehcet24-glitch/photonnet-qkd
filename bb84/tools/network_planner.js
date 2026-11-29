#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * network_planner.js — QKD ağ planlayıcısı prototipi: haritadaki her bağlantı ve örnek rotalar için güvenli anahtar oranı
 * (bit/s) ve kullanılabilirlik (bir blok süresinde talebin karşılanma olasılığı). Çekirdek ve arayüz değişmez.
 *
 * Fizik çekirdekten (v5.7): dedektör profilleri (config.json; verim, karanlık sayım, pencere → NoiseGateMiddleware'in
 * kapı olasılığı), fiber iletimi QuantumKeyDistribution.fiberEta (oturumun kullandığı; 1550 nm), hizalama hatası
 * QKD_MISALIGNMENT_E_D, darbe hızı, f_EC ve ε'lar SecureMessageSession.DEFAULTS'tan, decoy kaynağı arayüz çekmecesinin
 * ADV_DECOY_SOURCE ayarı (PhotonNet2.jsx'ten okunur), sonlu-boyut sınırları QKDSecurityProof.decoyBounds / decoyKeyLength.
 * Atlama kuralı arayüzünki: rota ≤ 150 km tek atlama, üstü ⌈km / 60⌉ eşit atlama (güvenilir düğüm zinciri); ε'lar
 * atlama sayısına bölünür (epsSplitAcrossHops), değerlendirme başına ε_sec = (ε_PE + ε_PA) / atlama / M.
 *
 * Örnekleyici (bu araçta): bir anahtar bloğu = beklenen n_Z anahtar biti verecek kadar darbe. Darbeler sınıflara ve baz
 * çiftlerine (ZZ anahtar, XX test) binomla bölünür; sınıf k'da sinyal tıklaması 1 − e^(−μ_k η η_det), sinyalsiz darbede
 * karanlık tıklama (kapı olasılığı); hata: sinyal e_d, karanlık 1/2. Bu, çekirdeğin _deriveDecoyEvents'iyle dağılımda
 * aynıdır (P1 bunu çekirdeğin kendi örnekleyicisine karşı denetler). Sızıntı f_EC · n_Z · h(QBER_X) (oturumun ön
 * tahmini; gerçek oturum Cascade'in sızıntısını kullanır).
 *
 * Çıktılar, her (dedektör, blok boyu) için: atlama başına ortalama oran = E[ℓ] / blok süresi; P(ℓ > 0); P(blok oranı ≥
 * talep). Bağlantı / rota kullanılabilirliği = P_atlama^atlama_sayısı (atlamalar bağımsız, aynı uzunlukta).
 * İkinci değişken: bağlantının kendi dalga boyu (WL tablosu; 1310 nm 0,35 dB/km, 850 nm 2,5 dB/km). Oturum bugün dalga
 * boyunu kullanmıyor (her bağlantıyı 1550 nm sayıyor); bu değişken farkın büyüklüğünü gösterir.
 * Kullanım: node bb84/tools/network_planner.js [--demand=1000] [--trials=200]
 * Çıktı: bb84/reports/network_planner.json (checks[]), docs/NETWORK_PLANNER.md
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
require("../detector_profile.js");
const core = require("../photonnet_core.js");
const { QKDSecurityProof: P, QuantumKeyDistribution: Q, SecureMessageSession: S, NoiseGateMiddleware, WL, fiberT } = core;

const ROOT = path.resolve(__dirname, "..", "..");
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? Number(a.split("=")[1]) : d; };
const DEMAND = arg("demand", 1000);      // bit/s, atlama başına
const T = arg("trials", 2000);            // (dedektör, blok, bağlantı) başına deneme
const BLOCKS = [1e5, 1e6, 1e7];          // anahtar bloğu n_Z (bit)
const D = S.DEFAULTS;
const E_D = core.QKD_MISALIGNMENT_E_D;
const CHAIN_THRESHOLD_KM = 150, CHAIN_HOP_KM = 60; // PhotonNet2.jsx: QKD_CHAIN_THRESHOLD_KM, QKD_CHAIN_HOP_KM

// ── Arayüz kaynağından ağ ve decoy ayarı (yalnız veri değişmezleri) ──
const JSX = fs.readFileSync(path.join(ROOT, "PhotonNet2.jsx"), "utf8");
const grabArray = (name) => { const i = JSX.indexOf(`const ${name}=[`), j = JSX.indexOf("\n];", i); return new Function(`return ${JSX.slice(i + `const ${name}=`.length, j + 3)}`)(); };
const NODES = grabArray("NODES"), LINKS = grabArray("LINKS");
const SRC = (() => { const m = JSX.match(/const ADV_DECOY_SOURCE = Object\.freeze\(\{ kind: "decoy", mu: Object\.freeze\(\[([^\]]+)\]\), p: Object\.freeze\(\[([^\]]+)\]\), pZ: ([\d.]+) \}\);/);
  if (!m) throw new Error("ADV_DECOY_SOURCE bulunamadı"); const nums = (s) => s.split(",").map(Number); return { mu: nums(m[1]), p: nums(m[2]), pZ: Number(m[3]) }; })();
const chainOk = JSX.includes(`const QKD_CHAIN_THRESHOLD_KM = ${CHAIN_THRESHOLD_KM};`) && JSX.includes(`const QKD_CHAIN_HOP_KM = ${CHAIN_HOP_KM};`);
const hopsFor = (km) => km > CHAIN_THRESHOLD_KM ? Math.max(2, Math.ceil(km / CHAIN_HOP_KM)) : 1;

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

// ── Dedektör profilleri → kanal parametreleri ──
const PROFILES = core.listDetectorProfiles().map((pr) => { const ng = new NoiseGateMiddleware(pr);
  return { id: pr.id, efficiency: pr.efficiency, dark: ng.effectivePhantomProbability(true, false), miss: ng.realClickMissProbability() }; });
const channel = (prof, hopKm, nm) => {
  const eta = nm == null ? Q.fiberEta(hopKm) : fiberT(nm, hopKm);
  const etaEff = eta * prof.efficiency * (1 - prof.miss);
  const click = SRC.mu.map((m) => 1 - Math.exp(-m * etaEff));
  const yieldK = click.map((c) => c + (1 - c) * prof.dark);
  const keyPerPulse = SRC.p.reduce((s, pk, k) => s + pk * yieldK[k], 0) * SRC.pZ * SRC.pZ;
  return { eta, etaEff, click, keyPerPulse };
};

// ── Bir blok ──
function block(ch, prof, nKeyTarget, nHops, r) {
  const N = Math.round(nKeyTarget / ch.keyPerPulse);
  const nZ = [0, 0, 0], nX = [0, 0, 0], mX = [0, 0, 0];
  let left = N, pl = 1;
  for (let k = 0; k < 3; k++) {
    const Nk = k === 2 ? left : binom(left, Math.min(1, SRC.p[k] / pl), r); left -= Nk; pl -= SRC.p[k];
    const zz = binom(Nk, SRC.pZ * SRC.pZ, r), xx = binom(Nk - zz, (1 - SRC.pZ) ** 2 / (1 - SRC.pZ * SRC.pZ), r);
    for (const [g, M] of [["Z", zz], ["X", xx]]) {
      const s = binom(M, ch.click[k], r), d = binom(M - s, prof.dark, r);
      if (g === "Z") nZ[k] += s + d; else { nX[k] += s + d; mX[k] += binom(s, E_D, r) + binom(d, 0.5, r); }
    }
  }
  const n = nZ[0] + nZ[1] + nZ[2], k = nX[0] + nX[1] + nX[2], q = k > 0 ? (mX[0] + mX[1] + mX[2]) / k : 0.5;
  if (k >= D.minTestBits && q >= D.theoreticalQberLimit) return { ell: 0, N, q };
  const epsSec = (D.epsPE + D.epsPA) / nHops / D.maxPeEvaluations;
  const db = P.decoyBounds({ mu: SRC.mu, p: SRC.p, nZ, nX, mX, epsSec });
  const ell = P.decoyKeyLength(db, D.fEC * n * P.h2(Math.min(q, 0.5)), epsSec, D.epsCor / nHops).ell;
  return { ell, N, q };
}
const wilson = (x, n, z = 1.96) => { const p = x / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [(c - h) / d, (c + h) / d]; };
function hopStats(prof, hopKm, nHops, nKey, nm, tag) {
  const ch = channel(prof, hopKm, nm);
  if (!(ch.keyPerPulse > 0)) return { meanRate: 0, pKey: 0, pDemand: 0, blockS: Infinity, ci: [0, 0] };
  let sumEll = 0, key = 0, dem = 0, N = 0;
  for (let i = 0; i < T; i++) {
    const b = block(ch, prof, nKey, nHops, rng32(seedOf(tag, hopKm, nHops, nKey, nm || 0, i)));
    N = b.N; sumEll += b.ell; if (b.ell > 0) key++;
    if (b.ell / (b.N / D.pulseRateHz) >= DEMAND) dem++;
  }
  const blockS = N / D.pulseRateHz;
  return { meanRate: sumEll / T / blockS, pKey: key / T, pDemand: dem / T, ci: wilson(dem, T), blockS };
}

// ── Bağlantılar ──
const t0 = Date.now();
const VARIANTS = [{ id: "session", label: "as the session runs (fiberEta, 1550 nm for every link)" }, { id: "wavelength", label: "link's own wavelength (WL table)" }];
const links = LINKS.map((l) => ({ a: l.a, b: l.b, km: l.km, nm: l.nm, nHops: hopsFor(l.km), hopKm: l.km / hopsFor(l.km) }));
const results = {};
for (const pr of PROFILES) for (const v of VARIANTS) for (const n of BLOCKS) {
  const key = `${pr.id}|${v.id}|${n}`;
  results[key] = links.map((l, li) => {
    const h = hopStats(pr, l.hopKm, l.nHops, n, v.id === "wavelength" ? l.nm : null, li);
    return { ...l, hopRate: h.meanRate, pHopKey: h.pKey, pHopDemand: h.pDemand, ciHop: h.ci, blockS: h.blockS,
      pLink: Math.pow(h.pDemand, l.nHops), ciLink: h.ci.map((x) => Math.pow(x, l.nHops)) };
  });
}

// ── Örnek rotalar (çekirdeğin routeCalculation'ı, yük ve risk yokken) ──
const nodeMap = new Map(NODES.map((x) => [x.id, x]));
const PAIRS = [["IST", "ANK"], ["IST", "IZM"], ["IST", "TZN"], ["IST", "BAG"]];
const routes = PAIRS.map(([a, b]) => {
  const r = core.routeCalculation(NODES, LINKS, a, b, {}, (id) => nodeMap.get(id), {}, {}, {});
  const nHops = hopsFor(r.totalKm), hopKm = r.totalKm / nHops;
  const per = {};
  for (const pr of PROFILES) for (const n of BLOCKS) {
    const h = hopStats(pr, hopKm, nHops, n, null, seedOf(a.charCodeAt(0), b.charCodeAt(0)));
    per[`${pr.id}|${n}`] = { hopRate: h.meanRate, pHopKey: h.pKey, pHopDemand: h.pDemand, pRoute: Math.pow(h.pDemand, nHops), ciRoute: h.ci.map((x) => Math.pow(x, nHops)), blockS: h.blockS };
  }
  return { from: a, to: b, path: r.path.map((x) => x.node).join("→"), totalKm: r.totalKm, nHops, hopKm, per };
});

// ── Bütünlük denetimleri ──
const out = { generatedAt: new Date().toISOString(), demandBps: DEMAND, trials: T, blocks: BLOCKS, source: SRC, misalignment: E_D,
  pulseRateHz: D.pulseRateHz, profiles: PROFILES, variants: VARIANTS, hopRule: { thresholdKm: CHAIN_THRESHOLD_KM, hopKm: CHAIN_HOP_KM },
  seconds: 0, routes, links: results, checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); };
{ // P1: örnekleyici ↔ çekirdeğin decoy örnekleyicisi (aynı kanal, 40 km, SNSPD)
  const prof = PROFILES.find((x) => x.id === "snspd"), km = 40, Np = 1 << 22;
  const rbFor = (tag) => { let ctr = 0; return (n) => { const o = []; while (o.length < n) { const h = crypto.createHash("sha256").update(`${tag}:${ctr++}`).digest(); for (const x of h) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
  const e = new Q(3).deriveSiftedKeyEvents(Np, km, false, core.mulberry32(4), { isNight: true, freeSpace: false, detectorProfile: "snspd" }, rbFor("p1"), { kind: "decoy", ...SRC });
  const ch = channel(prof, km, null), rows = []; let ok = Math.abs(e.events.etaEff - ch.etaEff) < 1e-12;
  e.events.perClass.forEach((c, k) => { const exp = c.pulses * (ch.click[k] + (1 - ch.click[k]) * prof.dark), z = (c.nSig + c.nDark - exp) / Math.sqrt(exp);
    ok = ok && Math.abs(z) < 5; rows.push(`sınıf ${k + 1}: ${c.nSig + c.nDark} tıklama, beklenen ${exp.toFixed(0)} (z ${z.toFixed(1)})`); });
  const xb = e.siftedBasis.map((b, i) => b === 1 ? i : -1).filter((i) => i >= 0);
  const qCore = xb.filter((i) => e.siftedKeyBits[i] !== e.bobKeyBits[i]).length / xb.length;
  const sig = SRC.p.reduce((s, pk, k) => s + pk * ch.click[k], 0), drk = SRC.p.reduce((s, pk, k) => s + pk * (1 - ch.click[k]) * prof.dark, 0);
  const qExp = (sig * E_D + drk * 0.5) / (sig + drk), zq = (qCore - qExp) / Math.sqrt(qExp * (1 - qExp) / xb.length);
  ok = ok && Math.abs(zq) < 5;
  chk("P1 The planner's sampler matches the core's decoy sampler (same η_eff; clicks per class and X-basis QBER within |z| < 5)",
    ok, rows.join(" · ") + ` · QBER_X ${(100 * qCore).toFixed(3)} %, expected ${(100 * qExp).toFixed(3)} % (z ${zq.toFixed(1)})`);
}
const ib = routes.find((r) => r.from === "IST" && r.to === "BAG");
chk("P2 Hop rule and route match the UI: IST→BAG 1842 km in 31 hops; the UI's chain constants are as assumed",
  chainOk && ib.totalKm === 1842 && ib.nHops === 31, `${ib.path}, ${ib.totalKm} km, ${ib.nHops} hops × ${ib.hopKm.toFixed(1)} km`);
chk("P3 Every result is finite: rates ≥ 0, probabilities in [0, 1]", Object.values(results).every((arr) => arr.every((l) =>
  Number.isFinite(l.hopRate) && l.hopRate >= 0 && l.pLink >= 0 && l.pLink <= 1)), `${links.length} links × ${PROFILES.length * VARIANTS.length * BLOCKS.length} combinations`);
out.seconds = (Date.now() - t0) / 1000;
out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "network_planner.json"), JSON.stringify(out, (k, v) => typeof v === "number" && !Number.isInteger(v) ? Number(v.toPrecision(4)) : v));

// ── Rapor ──
const fr = (x) => x >= 1e6 ? `${(x / 1e6).toFixed(2)} Mb/s` : x >= 1e3 ? `${(x / 1e3).toFixed(1)} kb/s` : `${x.toFixed(0)} b/s`;
const fp = (x) => `${(100 * x).toFixed(1)} %`;
const cls = (arr) => ({ green: arr.filter((l) => l.pLink >= 0.99).length, amber: arr.filter((l) => l.pLink >= 0.5 && l.pLink < 0.99).length, red: arr.filter((l) => l.pLink < 0.5).length });
function reading() {
  const c = (p, v, n) => cls(results[`${p}|${v}|${n}`]), [b5, b6, b7] = BLOCKS;
  const ib = routes.find((r) => r.to === "BAG"), x5 = ib.per[`ingaas|${b5}`], x6 = ib.per[`ingaas|${b6}`];
  const s5red = results[`snspd|session|${b5}`].filter((l) => l.pLink < 0.5);
  const wl = results[`snspd|wavelength|${b7}`].filter((l) => l.pLink < 0.5), wl850 = wl.filter((l) => l.nm === 850).length;
  return `**Reading.** (1) *Block size is the main lever, and it costs latency.* With SNSPDs every link meets ${fr(DEMAND)} in at least 99 % of blocks ` +
    `from n_Z = 10^${Math.log10(b6)} on (${c("snspd", "session", b6).green} of ${links.length}); at 10^${Math.log10(b5)} ${s5red.length} links fail, all single hops of ` +
    `${Math.min(...s5red.map((l) => l.km))}–${Math.max(...s5red.map((l) => l.km))} km: the UI chains a link only above ${CHAIN_THRESHOLD_KM} km, so these run as one long hop. ` +
    `With InGaAs detectors (efficiency ${PROFILES.find((p) => p.id === "ingaas").efficiency}) only ${c("ingaas", "session", b5).green} links reach 99 % at 10^${Math.log10(b5)}, ` +
    `${c("ingaas", "session", b6).green} at 10^${Math.log10(b6)}. On IST→BAG (${ib.nHops} hops) InGaAs with 10^${Math.log10(b5)} meets the demand on a hop ` +
    `${fp(x5.pHopDemand)} of the time and on the whole route ${fp(x5.pRoute)}; with 10^${Math.log10(b6)} every block met it (route 95 % lower bound ` +
    `${fp(x6.ciRoute[0])}), but a block then takes ${x6.blockS.toFixed(0)} s. (2) *The map overstates ${wl.length} links.* The session treats every ` +
    `link as 1550 nm fiber; with the link's own wavelength ${wl.length} links (${wl850} at 850 nm, ${wl.length - wl850} at 1310 nm) do not meet the demand ` +
    `even with SNSPDs and n_Z = 10^${Math.log10(b7)}. (3) *Resolution.* ${T} blocks per setting cannot show 99.9 %: when every block succeeds, the 95 % ` +
    `lower bound for a ${ib.nHops}-hop route is ${fp(ib.per[`snspd|${b6}`].ciRoute[0])}. A planner warning such as "99.9 % needs n ≥ …" needs more trials ` +
    `or an analytic tail bound. (4) *Scope.* Rates are for continuous key supply with the drawer's decoy setting (not optimised); the session ` +
    `itself stops a hop once ℓ covers the message. Hops are assumed independent; trusted nodes are assumed honest.`;
}
let md = `# QKD network planner (prototype)\n\nGenerated by \`node bb84/tools/network_planner.js\` on ${out.generatedAt} (${out.seconds.toFixed(0)} s). ` +
  `Simulation software only; no hardware is involved.\n\n` +
  `**What it computes.** For every link on the map (${links.length}) and for example routes: the secure key rate per hop (bits/s) and the ` +
  `availability, the probability that one key block meets a demand of ${fr(DEMAND)} per hop. A link or route is available when all its hops ` +
  `meet the demand in the same block period; hops are independent and equally long, so availability = P_hop^hops.\n\n` +
  `**Model.** Physics from core v5.7: detector profiles from config.json (efficiency, dark count and window → the noise gate's click ` +
  `probability), fiber transmission \`QuantumKeyDistribution.fiberEta\` (what the session uses, 1550 nm), misalignment ${E_D}, pulse rate ` +
  `${D.pulseRateHz / 1e6} MHz, f_EC ${D.fEC} on the X-basis QBER, ε split over hops as in the session, Lim 2014 bounds from ` +
  `\`QKDSecurityProof\`. Source: the UI drawer's decoy setting (μ ${SRC.mu.join(" / ")}, p ${SRC.p.join(" / ")}, pZ ${SRC.pZ}); ` +
  `nothing is optimised. Hop rule of the UI: up to ${CHAIN_THRESHOLD_KM} km one hop, above that ⌈km / ${CHAIN_HOP_KM}⌉ equal hops through trusted ` +
  `nodes. A key block is the number of pulses that gives n_Z key bits on average; its duration is that pulse count / pulse rate. ` +
  `${T} blocks per link and setting; availabilities near 99 % or above are not resolved by ${T} trials (95 % Wilson intervals in the JSON).\n\n` +
  `## Example routes (as the session runs)\n\nRoutes from the core's \`routeCalculation\` with no load or risk.\n\n` +
  `| Route | km | Hops × km | Detector | Block n_Z | Block time | Rate per hop | P(hop ≥ demand) | P(route ≥ demand) [95 % lower bound] |\n|---|---|---|---|---|---|---|---|---|\n` +
  routes.flatMap((r) => PROFILES.flatMap((pr) => BLOCKS.map((n) => { const x = r.per[`${pr.id}|${n}`];
    return `| ${r.path} | ${r.totalKm} | ${r.nHops} × ${r.hopKm.toFixed(1)} | ${pr.id} | 10^${Math.log10(n)} | ${x.blockS < 1 ? (1000 * x.blockS).toFixed(0) + " ms" : x.blockS.toFixed(1) + " s"} | ${fr(x.hopRate)} | ${fp(x.pHopDemand)} | ${fp(x.pRoute)} [${fp(x.ciRoute[0])}] |`; }))).join("\n") +
  `\n\n## All links\n\nLinks whose availability is ≥ 99 % / 50–99 % / < 50 %, per detector, block size and attenuation model.\n\n` +
  `| Detector | Attenuation | Block n_Z | ≥ 99 % | 50–99 % | < 50 % |\n|---|---|---|---|---|---|\n` +
  PROFILES.flatMap((pr) => VARIANTS.flatMap((v) => BLOCKS.map((n) => { const c = cls(results[`${pr.id}|${v.id}|${n}`]);
    return `| ${pr.id} | ${v.id} | 10^${Math.log10(n)} | ${c.green} | ${c.amber} | ${c.red} |`; }))).join("\n") +
  `\n\n` + VARIANTS.map((v) => `- **${v.id}**: ${v.label}`).join("\n") +
  `\n\nLinks below 50 % as the session runs, SNSPD, n_Z = 10^5: ` + (results[`snspd|session|${BLOCKS[0]}`].filter((l) => l.pLink < 0.5)
    .map((l) => `${l.a}–${l.b} ${l.km} km (${l.nHops} × ${l.hopKm.toFixed(0)} km, ${fp(l.pHopDemand)} per hop)`).join(", ") || "none") + `.` +
  ` With the link's own wavelength, SNSPD, n_Z = 10^7 (largest block): ` + (results[`snspd|wavelength|${BLOCKS[2]}`].filter((l) => l.pLink < 0.5)
    .map((l) => `${l.a}–${l.b} ${l.km} km at ${l.nm} nm`).join(", ") || "none") + `.` +
  `\n\n` + reading() + `\n\n## Integrity checks\n\n` + out.checks.map((c) => `- ${c.ok ? "pass" : "**fail**"}: ${c.name}${c.detail ? ` — ${c.detail}` : ""}`).join("\n") + `\n`;
fs.writeFileSync(path.join(ROOT, "docs", "NETWORK_PLANNER.md"), md);
for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
for (const r of routes) console.log(r.path, r.totalKm, r.nHops, JSON.stringify(Object.fromEntries(Object.entries(r.per).map(([k, x]) => [k, [Math.round(x.hopRate), x.pHopDemand, +x.pRoute.toFixed(3), +x.blockS.toFixed(3)]]))));
for (const [k, arr] of Object.entries(results)) console.log(k, JSON.stringify(cls(arr)));
console.log(`\n${out.passed}/${out.total} denetim geçti (${out.seconds.toFixed(0)} s) → bb84/reports/network_planner.json, docs/NETWORK_PLANNER.md`);
process.exit(out.passed === out.total ? 0 : 1);
