#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * test_afterpulse_cora.js — çekirdek v6.4 zincirleme ard-darbe modeli, ölçülmüş sayımlara (CORA data190) karşı.
 * P her modül için yalnız IŞIKSIZ (ya da ışık öteki modüle giderken) koşulardan alınır, ışıklı koşuların Fano'su ondan öngörülür.
 * P çekirdeğe KONMAZ. Çıktı: docs/AFTERPULSE_CHAIN.md, bb84/reports/afterpulse_cora.json. Çıkış kodu bütünlük denetimlerine bağlı.
 */
"use strict";
const fs = require("fs"), path = require("path"), core = require("../photonnet_core.js");
const ROOT = path.resolve(__dirname, "..", ".."), DIR = path.join(ROOT, "bb84", "data", "cora_data190"), P = core.QKDSecurityProof;
const load = (f) => fs.readFileSync(path.join(DIR, f), "latin1").split(/\r?\n/).map((l) => /^\s*\d+\s+(\d+)\s+(\d+)\s*$/.exec(l)).filter(Boolean).map((m) => [+m[1], +m[2]]);
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, cov = (x, y) => { const a = mean(x), b = mean(y); return x.reduce((s, v, i) => s + (v - a) * (y[i] - b), 0) / (x.length - 1); };
const pc = (x, d = 1) => (100 * x).toFixed(d) + " %";
const DARK = 40, HIGH = 1000; // sayım/0,1 s: altı ışıksız; üstünde ölü zaman Fano'yu düşürür (dosyada ölü zaman birimi yok → modellenmez)
const runs = fs.readdirSync(DIR).filter((f) => /^\d-.*\.txt$/.test(f)).sort().flatMap((f) => { const d = load(f), cfg = [...fs.readFileSync(path.join(DIR, f), "latin1").matchAll(/Deadtime:\s*(\d+)[\s\S]*?Efficiency:\s*(\d+)/g)]; return [0, 1].map((m) => { const x = d.map((r) => r[m]), M = mean(x), F = cov(x, x) / M; return { f: f.slice(0, -4), mod: m + 1, n: x.length, mean: M, F, se: F * Math.sqrt(2 / x.length), dead: +cfg[m][1], eff: +cfg[m][2] }; }); });
const pool = (a) => { const w = a.reduce((s, r) => s + r.n, 0), F = a.reduce((s, r) => s + r.F * r.n, 0) / w; return { F, se: F * Math.sqrt(2 / w), k: a.length }; };
const PofF = (F) => (F - 1) / (F + 1);
const V = [], add = (id, claim, ok, ev) => V.push({ id, claim, verdict: ok ? "HOLDS" : "FAILS", ev });

const M = [1, 2].map((mod) => {
  const a = runs.filter((r) => r.mod === mod && r.eff === 10), dark = a.filter((r) => r.mean < DARK), same = dark.filter((r) => r.dead === 10), ref = pool(same.length ? same : dark), lit = pool(a.filter((r) => r.mean >= DARK && r.mean < HIGH)), high = pool(a.filter((r) => r.mean >= HIGH));
  return { mod, ref, refDead: same.length ? 10 : 20, lit, high, P: PofF(ref.F), z: (lit.F - ref.F) / Math.hypot(lit.se, ref.se) };
});
const [m1, m2] = M;
add("P1", "Module 2: the Fano factor with light follows from P taken in the unlit runs at the same settings (within 2 standard errors)", Math.abs(m2.z) <= 2, `unlit ${m2.ref.F.toFixed(2)} ± ${m2.ref.se.toFixed(2)} (${m2.ref.k} runs) → P = ${pc(m2.P)}; lit ${m2.lit.F.toFixed(2)} ± ${m2.lit.se.toFixed(2)} (${m2.lit.k} runs), z = ${m2.z.toFixed(1)}`);
add("P2", "Module 1: the same, but its only unlit run has another dead-time setting (20 instead of 10)", Math.abs(m1.z) <= 2, `unlit ${m1.ref.F.toFixed(2)} ± ${m1.ref.se.toFixed(2)} (${m1.ref.k} run) → P = ${pc(m1.P)}; lit ${m1.lit.F.toFixed(2)} ± ${m1.lit.se.toFixed(2)} (${m1.lit.k} runs), z = ${m1.z.toFixed(1)}`);
{ // iki modülün ortak dalgalanması (ışık, kanal): ard-darbe modelinde 0
  let s = 0, n = 0; for (const f of new Set(runs.filter((r) => r.eff === 10 && !r.f.startsWith("1-")).map((r) => r.f))) { const d = load(f + ".txt"), a = d.map((r) => r[0]), b = d.map((r) => r[1]); s += cov(a, b) / Math.sqrt(cov(a, a) * cov(b, b)) * d.length; n += d.length; }
  add("P3", "The two modules fluctuate independently, as afterpulses do and a flickering source would not (within 2 standard errors)", Math.abs(s / n) <= 2 / Math.sqrt(n), `mean correlation ${(s / n).toFixed(3)} ± ${(1 / Math.sqrt(n)).toFixed(3)}`);
}
const eff = [10, 20, 30].map((e) => ({ e, m: [1, 2].map((mod) => runs.find((r) => r.f === `1-SPD_${e}qe` && r.mod === mod)) }));
add("P4", "Without light the excess grows with detector efficiency, in both modules", [0, 1].every((i) => eff[0].m[i].F < eff[1].m[i].F && eff[1].m[i].F < eff[2].m[i].F), eff.map((r) => `${r.e} %: ${r.m.map((x) => x.F.toFixed(2)).join(" / ")}`).join(", "));

// Etki: beklenen sayımlarla (dalgalanmasız) decoy anahtar uzunluğu, 10^6 bitlik blok, 30 dB
const effect = [0, 0.01, 0.02, 0.04, 0.08, 0.12].map((p) => {
  const mu = [0.5, 0.1, 0], pk = [0.5, 0.3, 0.2], eta = 1e-3, Y0 = 1.2e-6, eD = 0.015, n = 1e6, D = mu.map((m) => 1 - (1 - Y0) * Math.exp(-m * eta)), Dt = D.reduce((s, d, k) => s + pk[k] * d, 0), ap = Dt * p / (1 - p);
  const w = D.map((d, k) => pk[k] * (d + ap)), W = w.reduce((a, b) => a + b, 0), e = mu.map((m, k) => pk[k] * ((1 - Math.exp(-m * eta)) * eD + (Y0 + ap) / 2)), q = e.reduce((a, b) => a + b, 0) / W;
  const db = P.decoyBounds({ mu, p: pk, nZ: w.map((x) => n * x / W), nX: w.map((x) => n / 4 * x / W), mX: e.map((x) => n / 4 * x / W), epsSec: 1e-10 });
  return { p, q, F: (1 + p) / (1 - p), ell: P.decoyKeyLength(db, P.expectedLeakEC(n, q), 1e-10, 1e-15, { vacuum: false }).ell }; // v6.7: çekirdeğin Cascade'iyle (iki yönlü) s_Z,0 sayılmaz
});
const checks = [
  { name: "C1 26 dosyada iki modülün de ayarları okundu", ok: runs.length === 52 && runs.every((r) => r.dead > 0 && r.eff > 0 && r.n > 100), detail: "52 seri" },
  { name: "C2 Çekirdek varsayılanında ard-darbe olasılığı 0, model kapalı", ok: core.SecureMessageSession.DEFAULTS.afterpulseProb === 0 && core.SecureMessageSession.DEFAULTS.afterpulseModel === null, detail: "" },
];
const T = (h, rows) => `| ${h.join(" | ")} |\n|${h.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n`;
const md = `# Chained afterpulses against measured counts

Generated by \`node bb84/tools/test_afterpulse_cora.js\` on ${new Date().toISOString().slice(0, 10)}. Model: core v6.4, \`afterpulseModel: "chain"\`, off by default. Every registered click triggers another one in the same detector with probability P, and that one can trigger the next. This gives 1/(1 − P) times the clicks, a Fano factor (1 + P)/(1 − P) and an error rate (1 − P)·e + P/2 from one parameter.

Data: [CORA data190](https://doi.org/10.34810/data190), two gated detector modules, counts per 0.1 s.

## Verdicts

${T(["ID", "Claim", "Verdict", "Evidence"], V.map((v) => [v.id, v.claim, `**${v.verdict}**`, v.ev]))}
The model was built because of the excess fluctuation in this same data, and the values had been seen before this script was written. This is a consistency check, **not independent evidence**. P is derived, not measured: the files hold no click times, so afterpulses cannot be told apart from another cause inside the detector that also produces clusters.

## Fano factor by module and count rate (efficiency 10 %)

${T(["Module", "Unlit", "Lit, below " + HIGH, "Lit, above " + HIGH], M.map((m) => [m.mod, `${m.ref.F.toFixed(2)} ± ${m.ref.se.toFixed(2)} (dead time ${m.refDead})`, `${m.lit.F.toFixed(2)} ± ${m.lit.se.toFixed(2)}`, `${m.high.F.toFixed(2)} ± ${m.high.se.toFixed(2)}`]))}
Module 2 at the longer dead-time setting 20, unlit: ${runs.find((r) => r.f === "1-SPD_10qe" && r.mod === 2).F.toFixed(2)} ± ${runs.find((r) => r.f === "1-SPD_10qe" && r.mod === 2).se.toFixed(2)}, lower than at 10, as expected when more traps empty before the detector is live again. Above ${HIGH} counts the Fano factor falls. A dead time does that, but the files give it without a unit, so it is not modelled here.

## Effect on the key

Core formulas with expected counts: decoy source, 30 dB, block of 10⁶ bits, e_d 1.5 %. P is an example value in each row.

${T(["P", "Fano", "QBER", "Key length"], effect.map((r) => [pc(r.p, 0), r.F.toFixed(2), pc(r.q, 2), r.ell]))}
The error rate costs the key, not the fluctuation.

## Limits

- **No value of P is built into the core.** The caller must supply it for the detector at hand; P depends on efficiency, temperature and dead time.
- CORA cannot test the error rate of the model: it sent one fixed state per run, so an afterpulse lands in the detector that is correct anyway. The same reason makes its measured QBER too favourable for a real key exchange.
- The model assumes one detector per outcome (passive basis choice). Trap lifetimes, and so the dependence of P on the delay, are not modelled. The core's event list has no click times.
- With dead time enabled, P is the probability after the dead time has ended.

## Integrity checks

${checks.map((c) => `- ${c.ok ? "✓" : "✗"} ${c.name}${c.detail ? ` — ${c.detail}` : ""}`).join("\n")}
`;
const passed = checks.filter((c) => c.ok).length;
fs.writeFileSync(path.join(ROOT, "docs", "AFTERPULSE_CHAIN.md"), md);
fs.writeFileSync(path.join(ROOT, "bb84", "reports", "afterpulse_cora.json"), JSON.stringify({ generatedAt: new Date().toISOString(), source: "doi:10.34810/data190", checks, passed, total: checks.length, verdicts: V, modules: M, runs, effect }, null, 2));
for (const v of V) console.log(`${v.verdict === "HOLDS" ? "✓" : "✗"} ${v.id} ${v.claim}\n    ${v.ev}`);
for (const c of checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}`);
process.exit(passed === checks.length ? 0 : 1);
