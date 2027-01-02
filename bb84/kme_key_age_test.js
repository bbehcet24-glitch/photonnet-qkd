#!/usr/bin/env node
"use strict";
/**
 * kme_key_age_test.js — KME: kullanılmamış anahtar ömrü (--key-max-age-s) ve çalışırken besleme (--keystore-inbox)
 * ═══════════════════════════════════════════════════════════════════
 * Gerekçe: docs/LEO_STRESS_MATRIX.md K3. LEO uydu kesiminde anahtar geçiş sonunda patlama hâlinde gelir ve bir sonraki
 * geceye kadar (~22 saat) havuzda bekler. Anahtar ömrü politikası bu bekleyişi kapsamalı; kapsamıyorsa talep arzın altında
 * olsa bile havuz aç kalır. KME çalışırken yeni anahtarı gelen kutusundan alır.
 *
 *   A1 (sınıf, benzetilmiş saat) Ömrü dolan kullanılmamış anahtar sıfırlanıp siliniyor ve hiç teslim edilmiyor; üretim anı
 *      kayıttaki producedAtMs'ten (yoksa geliş anından); ömrü zaten dolmuş gelen anahtar içe aktarmada siliniyor; master'a
 *      verilmiş (yarı-açık) anahtara ömür süpürmesi dokunmuyor; politika yoksa eski anahtar teslim ediliyor (eski davranış);
 *      60 s'den fazla gelecekteki producedAtMs reddediliyor (400).
 *   A2 (sınıf, benzetilmiş saat, 7 gün) GERÇEK KMEKeyStore, leo_stress_matrix.json'daki B senaryosu geçişleriyle beslenir
 *      (geçiş sonunda ℓ/256 anahtar), uygulama sabit hızla 256 bitlik anahtar çeker (enc + dec). 0,9·D*: ömür 24 saatle
 *      açlık yok; aynı talep ömür 12 saatle aç kalıyor; 1,1·D*: ömürsüz bile aç kalıyor (arz < talep).
 *   A3 (gerçek süreç, mTLS, --keystore-inbox, --key-max-age-s=3) Boş başlar (503); gelen kutusuna bırakılan anahtarlar
 *      çalışırken görünür ve teslim edilir; ömrü dolmuş gelenler hemen silinir; 3 s sonra kalanlar silinir, enc 503;
 *      durum uç noktasında key_max_age_s ve expired_aged_count.
 *   A4 Geçersiz ömür (0) ile sunucu başlamıyor (fail-closed).
 * Ön koşul: /tmp/pki test PKI'si (npm test üretir). Port 9463.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");
const LIB = require("./etsi014_client_lib.js");

const SRC = path.join(__dirname, "etsi014_kme_server.js");
const PKI = "/tmp/pki/reqs", CA = "/tmp/pki/ca-cert.pem", PORT = 9463;
const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const ROUTE = "ANK-MASTER";
const key = () => crypto.randomBytes(32).toString("base64");
const mkExport = (n, extra = {}) => ({ routes: { [ROUTE]: Array.from({ length: n }, (_, i) => ({ key_ID: crypto.randomUUID(), key: key(), sizeBits: 256, blockIndex: i + 1, ...extra })) } });

/** Sunucu kaynağındaki KMEKeyStore'u (aynı metin) yalıtılmış bağlamda, benzetilmiş saatle yükler. */
function loadStoreClass(halfOpenTtlMs, clock) {
  const src = fs.readFileSync(SRC, "utf8");
  const a = src.indexOf("class KMEKeyStore {"), b = src.indexOf("class KMEError extends Error");
  const err = src.slice(b, src.indexOf("\n}\n", b) + 3);
  const ctx = { Buffer, Date: { now: () => clock.t }, Map, Object, Array, String, Number, Math };
  vm.createContext(ctx);
  vm.runInContext(`const HALF_OPEN_TTL_MS = ${halfOpenTtlMs};\n${err}\n${src.slice(a, b)}\nthis.KMEKeyStore = KMEKeyStore; this.KMEError = KMEError;`, ctx);
  return ctx;
}
const throwsCode = (f) => { try { f(); return null; } catch (e) { return e.statusCode || "throw"; } };

async function main() {
  // ══ A1 ══
  {
    const clock = { t: 1_000_000 };
    const { KMEKeyStore } = loadStoreClass(300_000, clock);
    const st = new KMEKeyStore({ keyMaxAgeMs: 1000 });
    const fresh = mkExport(3), old = mkExport(1, { producedAtMs: clock.t - 2000 });
    st.loadFromExport(fresh); st.loadFromExport(old);
    const oldGone = !st.routes[ROUTE].has(old.routes[ROUTE][0].key_ID) && st.expiredAgedCount === 1 && st.availableCount(ROUTE) === 3;
    clock.t += 999;
    const [m] = st.takeForMaster(ROUTE, 1, null);
    const bufs = [...st.routes[ROUTE].values()].filter((e) => !e.issuedToMaster).map((e) => e.keyBuf);
    clock.t += 1;
    const avail = st.availableCount(ROUTE), enc = throwsCode(() => st.takeForMaster(ROUTE, 1, null));
    const zeroed = bufs.length === 2 && bufs.every((b) => b.every((x) => x === 0));
    let dec = null; try { dec = st.takeForSlave(ROUTE, [m.key_ID]); } catch (_) { /* yok */ }
    const none = new KMEKeyStore();
    none.loadFromExport(mkExport(1, { producedAtMs: clock.t - 1e9 }));
    const legacy = none.takeForMaster(ROUTE, 1, null).length === 1;
    const fut = new KMEKeyStore({ keyMaxAgeMs: 1000 });
    const far = throwsCode(() => fut.loadFromExport(mkExport(1, { producedAtMs: clock.t + 120_000 })));
    const near = throwsCode(() => fut.loadFromExport(mkExport(1, { producedAtMs: clock.t + 30_000 })));
    chk("A1 Ömrü dolan kullanılmamış anahtar sıfırlanıp siliniyor ve teslim edilmiyor; ömrü dolmuş gelen içe aktarmada siliniyor; yarı-açık anahtar etkilenmiyor; politika yoksa eski davranış; gelecekteki producedAtMs reddediliyor",
      oldGone && avail === 0 && enc === 503 && zeroed && st.expiredAgedCount === 3 && dec && dec[0].key === m.key && legacy && far === 400 && near === null,
      `içe aktarmada silinen ${oldGone ? 1 : "?"}; 1000 ms'de kalan ${avail}, enc → ${enc}, Buffer'lar sıfır: ${zeroed}, ömrü dolan toplam ${st.expiredAgedCount}; ` +
      `yarı-açık dec → ${dec ? "200" : "red"}; politikasız eski anahtar teslim: ${legacy}; +120 s → ${far}, +30 s → ${near === null ? "kabul" : near}`);
  }

  // ══ A2 ══
  {
    const rep = JSON.parse(fs.readFileSync(path.join(__dirname, "reports", "leo_stress_matrix.json"), "utf8"));
    const B = rep.K2.find((k) => k.id === "B"), period = rep.K3.periodS;
    const passes = B.passes.map((p, i) => ({ at: i * period + p.best.durationS / 2, keys: Math.floor(p.best.ell / 256) })).filter((p) => p.keys > 0);
    const keysPerDay = passes.reduce((a, p) => a + p.keys, 0), dStar = keysPerDay * 256 / 86400;
    function run(mult, maxAgeH, days = 7) {
      const clock = { t: 0 };
      const { KMEKeyStore } = loadStoreClass(300_000, clock);
      const st = new KMEKeyStore({ keyMaxAgeMs: maxAgeH == null ? null : maxAgeH * 3600e3 });
      const dep = []; for (let d = 0; d < days; d++) for (const p of passes) dep.push({ t: (d * 86400 + p.at) * 1000, n: p.keys });
      const stepMs = 256 / (mult * dStar) * 1000; // bir anahtarlık talep aralığı
      let di = 0, req = 0, miss = 0;
      for (let t = 0; t < days * 86400e3; t += stepMs) {
        while (di < dep.length && dep[di].t <= t) { clock.t = dep[di].t; const e = mkExport(dep[di].n, { producedAtMs: dep[di].t }); st.loadFromExport(e); di++; }
        clock.t = t;
        if (t < 86400e3) { try { const [k] = st.takeForMaster(ROUTE, 1, null); st.takeForSlave(ROUTE, [k.key_ID]); } catch (_) { /* ısınma */ } continue; }
        req++;
        try { const [k] = st.takeForMaster(ROUTE, 1, null); st.takeForSlave(ROUTE, [k.key_ID]); } catch (e) { if (e.statusCode === 503) miss++; else throw e; }
      }
      return { mult, maxAgeH, req, miss, missFrac: miss / req, expired: st.expiredAgedCount };
    }
    const r1 = run(0.9, 24), r2 = run(0.9, 12), r3 = run(1.1, null), r0 = run(0.9, null);
    out.a2 = { passes, keysPerDay, dStarBps: dStar, runs: [r0, r1, r2, r3] };
    const fmt = (r) => `${r.mult}·D*, ömür ${r.maxAgeH == null ? "yok" : r.maxAgeH + " sa"}: ${r.miss}/${r.req} istek 503 (%${(100 * r.missFrac).toFixed(1)}), ömrü dolan ${r.expired}`;
    chk("A2 Gerçek KMEKeyStore, LEO B senaryosu (7 gün): 0,9·D* ömür 24 sa ile açlık yok; aynı talep ömür 12 sa ile aç; 1,1·D* ömürsüz de aç",
      r0.miss === 0 && r1.miss === 0 && r2.miss > 0 && r2.expired > 0 && r3.missFrac > 0.05,
      `D* = ${dStar.toFixed(2)} b/s (${keysPerDay} anahtar/gün, ${passes.length} geçiş) · ${[r0, r1, r2, r3].map(fmt).join(" · ")}`);
  }

  // ══ A3 ══
  const inbox = fs.mkdtempSync(path.join(os.tmpdir(), "kme_inbox_"));
  const drop = (obj) => { const tmp = path.join(inbox, `.${crypto.randomUUID()}.tmp`); fs.writeFileSync(tmp, JSON.stringify(obj), { mode: 0o600 }); fs.renameSync(tmp, path.join(inbox, `${Date.now()}-${crypto.randomUUID()}.json`)); };
  const cr = { ca: fs.readFileSync(CA),
    master: { cert: fs.readFileSync(path.join(PKI, "SAE-MASTER-cert.pem")), key: fs.readFileSync(path.join(PKI, "SAE-MASTER-key.pem")) },
    slave: { cert: fs.readFileSync(path.join(PKI, "SAE-ANK-cert.pem")), key: fs.readFileSync(path.join(PKI, "SAE-ANK-key.pem")) } };
  const call = (who, method, apiPath, body) => LIB.httpsCall({ baseUrl: `https://localhost:${PORT}`, method, apiPath, body, cert: cr[who].cert, key: cr[who].key, ca: cr.ca });
  const status = async () => { const s = await call("master", "GET", "/api/v1/keys/SAE-ANK/status"); return { n: s.json.stored_key_count, x: s.json.status_extension || {} }; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const srv = spawn(process.execPath, [SRC, `--port=${PORT}`, `--keystore-inbox=${inbox}`, "--key-max-age-s=3",
    `--cert=${path.join(PKI, "localhost-cert.pem")}`, `--key=${path.join(PKI, "localhost-key.pem")}`, `--ca=${CA}`], { stdio: ["ignore", "pipe", "pipe"] });
  srv.stdout.on("data", () => {}); srv.stderr.on("data", () => {});
  try {
    let up = false;
    for (let i = 0; i < 50 && !up; i++) { try { up = (await call("master", "GET", "/api/v1/keys/SAE-ANK/status")).status === 200; } catch (_) { /* henüz yok */ } if (!up) await sleep(200); }
    if (!up) chk("A3 KME ayağa kalktı", false, "status yanıt vermedi");
    else {
      const s0 = await status(), e0 = await call("master", "POST", "/api/v1/keys/SAE-ANK/enc_keys", { number: 1 });
      drop(mkExport(4));
      await sleep(500);
      const s1 = await status();
      const e1 = await call("master", "POST", "/api/v1/keys/SAE-ANK/enc_keys", { number: 1 });
      const d1 = e1.status === 200 ? await call("slave", "POST", "/api/v1/keys/SAE-MASTER/dec_keys", { key_IDs: [{ key_ID: e1.json.keys[0].key_ID }] }) : { status: 0 };
      drop(mkExport(2, { producedAtMs: Date.now() - 5000 }));
      await sleep(500);
      const s2 = await status();
      await sleep(3000);
      const s3 = await status(), e3 = await call("master", "POST", "/api/v1/keys/SAE-ANK/enc_keys", { number: 1 });
      chk("A3 Gerçek süreç (mTLS, gelen kutusu, ömür 3 s): boş → 503; çalışırken bırakılan anahtar görünür ve teslim edilir; ömrü dolmuş gelen hemen silinir; 3 s sonra kalanlar silinir → 503; sayaçlar durum uç noktasında",
        s0.n === 0 && e0.status === 503 && s1.n === 4 && e1.status === 200 && d1.status === 200 && d1.json.keys[0].key === e1.json.keys[0].key &&
        s2.n === 3 && s2.x.expired_aged_count === 2 && s3.n === 0 && e3.status === 503 && s3.x.expired_aged_count === 5 && s3.x.key_max_age_s === 3,
        `başta ${s0.n} (enc → ${e0.status}); bırakılan 4 → ${s1.n}, enc → ${e1.status}, dec → ${d1.status}; ömrü dolmuş 2 → kalan ${s2.n}, silinen ${s2.x.expired_aged_count}; ` +
        `3 s sonra ${s3.n}, enc → ${e3.status}, silinen toplam ${s3.x.expired_aged_count}, key_max_age_s ${s3.x.key_max_age_s}`);
    }
  } finally { srv.kill("SIGTERM"); for (const x of ["", ".kme-issued.journal", ".kme-issued.journal.1", ".kme-issued.journal.lock"]) fs.rmSync(inbox + x, { recursive: true, force: true }); }

  // ══ A4 ══
  const bad = spawnSync(process.execPath, [SRC, "--seed-demo", `--port=${PORT}`, "--key-max-age-s=0"], { encoding: "utf8", timeout: 10000 });
  chk("A4 Geçersiz anahtar ömrü (0) ile sunucu başlamıyor (fail-closed)", bad.status !== 0 && /key-max-age-s/.test(bad.stderr || ""),
    `çıkış ${bad.status}; ${String(bad.stderr || "").split("\n").find((l) => /key-max-age-s/.test(l)) || ""}`.slice(0, 160));

  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
  fs.writeFileSync(path.join(__dirname, "reports", "kme_key_age.json"), JSON.stringify(out, null, 2));
  for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
  console.log(`\n${out.passed}/${out.total} geçti`);
  return out.passed === out.total ? 0 : 1;
}
main().then((c) => process.exit(c)).catch((e) => { console.error(e); process.exit(1); });
