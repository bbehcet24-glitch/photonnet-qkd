#!/usr/bin/env node
"use strict";
/**
 * kme_key_size_test.js — KME anahtar boyutu: istenen boyut dışında anahtar teslim edilmez
 * ═══════════════════════════════════════════════════════════════════
 * Önceden yalnız kuyruğun İLK anahtarının boyutu denetleniyordu; karışık boyutlu bir depoda (ör. arayüzün dışa aktardığı,
 * ℓ'si bloktan bloğa değişen havuz blokları) 256 bit istenirken 128 ve 64 bitlik anahtarlar teslim edilebiliyordu.
 *
 *   S1 (sınıf) Karışık depoda yalnız istenen boyut, FIFO sırasıyla ve bir kez verilir; diğer boyutlar depoda kalır.
 *   S2 (sınıf) Yetersiz boyut → 503, hiç bulunmayan boyut → 400; ikisinde de hiçbir anahtar tüketilmez.
 *   S3 (sınıf) Boyut sayaçları içe aktarma, teslim, ömür ve kapasite düşürmelerinden sonra kuyrukla tutarlı.
 *   S4 (gerçek süreç, mTLS) /status key_size + stored_key_count teslim edilebileni bildirir; size verilmezse key_size
 *      kullanılır (ETSI GS QKD 014 V1.1.1: varsayılan Get status'taki key_size); slave aynı baytları alır.
 *   S5 (gerçek süreç, mTLS) Depoda 256 bit yoksa key_size en eski anahtarın boyutudur, size'sız istek onu verir.
 * Ön koşul: /tmp/pki test PKI'si (npm test üretir). Port 9466.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const { spawn } = require("child_process");

const SRC = path.join(__dirname, "etsi014_kme_server.js");
const PKI = "/tmp/pki/reqs", CA = "/tmp/pki/ca-cert.pem", PORT = 9466, ROUTE = "ANK-MASTER";
const key = (bits, extra = {}) => ({ key_ID: crypto.randomUUID(), key: crypto.randomBytes(bits / 8).toString("base64"), sizeBits: bits, blockIndex: 1, ...extra });
const exp = (keys) => ({ routes: { [ROUTE]: keys } });
const bitsOf = (k) => Buffer.from(k.key, "base64").length * 8;

const clock = { t: 1_800_000_000_000 };
const KMEKeyStore = (() => {
  const src = fs.readFileSync(SRC, "utf8");
  const a = src.indexOf("class KMEKeyStore {"), b = src.indexOf("class KMEError extends Error");
  const err = src.slice(b, src.indexOf("\n}\n", b) + 3);
  const ctx = { Buffer, Date: { now: () => clock.t }, Map, Set, Object, Array, String, Number, Math };
  vm.createContext(ctx);
  vm.runInContext(`const HALF_OPEN_TTL_MS = 300000;\n${err}\n${src.slice(a, b)}\nthis.KMEKeyStore = KMEKeyStore;`, ctx);
  return ctx.KMEKeyStore;
})();

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const attempt = (f) => { try { return { v: f(), code: 200 }; } catch (e) { return { code: e.statusCode || String(e) }; } };

async function main() {
  // ══ S1, S2 ══
  {
    const ks = [key(128), key(256), key(64), key(256), key(128), key(256)], st = new KMEKeyStore();
    st.loadFromExport(exp(ks));
    const none = attempt(() => st.takeForMaster(ROUTE, 1, 512)), few = attempt(() => st.takeForMaster(ROUTE, 4, 256)), intact = st.availableCount(ROUTE);
    chk("S2 Hiç bulunmayan boyut 400, yetersiz boyut 503; anahtar tüketilmiyor", none.code === 400 && few.code === 503 && intact === 6, `512 bit → ${none.code}; 4 × 256 bit → ${few.code}; depoda ${intact}/6`);
    const a = attempt(() => st.takeForMaster(ROUTE, 2, 256)), b = attempt(() => st.takeForMaster(ROUTE, 2, 128)), c = attempt(() => st.takeForMaster(ROUTE, 1, 256)), d = attempt(() => st.takeForMaster(ROUTE, 1, 64));
    const ids = [a, b, c, d].flatMap((x) => (x.v || []).map((k) => k.key_ID)), want = [1, 3, 0, 4, 5, 2].map((i) => ks[i].key_ID);
    chk("S1 Karışık depoda yalnız istenen boyut, FIFO sırasıyla, bir kez", JSON.stringify(ids) === JSON.stringify(want) && st.availableCount(ROUTE) === 0,
      `2×256, 2×128, 1×256, 1×64 → ${[a, b, c, d].map((x) => (x.v ? x.v.map(bitsOf).join("+") : x.code)).join(" | ")}; kalan ${st.availableCount(ROUTE)}`);
  }
  // ══ S3 ══
  {
    const st = new KMEKeyStore({ maxKeyCount: 40, keyMaxAgeMs: 10_000 }), sizes = [64, 128, 256], g = (n) => crypto.randomInt(n);
    let bad = 0, steps = 0, wrong = 0, dup = 0; const seen = new Set();
    for (let i = 0; i < 2000; i++, steps++) {
      clock.t += g(400);
      if (g(3) === 0) st.loadFromExport(exp(Array.from({ length: 1 + g(12) }, () => key(sizes[g(3)], { producedAtMs: clock.t - g(9000) }))));
      else { const s = sizes[g(3)], r = attempt(() => st.takeForMaster(ROUTE, 1 + g(3), s)); for (const k of r.v || []) { if (bitsOf(k) !== s) wrong++; if (seen.has(k.key_ID)) dup++; seen.add(k.key_ID); } }
      const q = (st.unissued[ROUTE] || []).slice(st.head[ROUTE] || 0).map((id) => st.routes[ROUTE].get(id));
      for (const s of sizes) if (typeof st.countOfSize !== "function" || st.countOfSize(ROUTE, s) !== q.filter((e) => e && e.sizeBits === s).length) bad++;
    }
    chk("S3 Rastgele içe aktarma/teslim/ömür/kapasite sırasında boyut sayaçları kuyrukla tutarlı, yanlış boyut ve mükerrer teslim yok",
      bad === 0 && wrong === 0 && dup === 0 && st.expiredAgedCount > 0 && st.droppedCapacityCount > 0,
      `${steps} adım, ${seen.size} teslim; tutarsız sayaç ${bad}, yanlış boyut ${wrong}, mükerrer ${dup}; ömrü dolan ${st.expiredAgedCount}, kapasiteden düşen ${st.droppedCapacityCount}`);
  }
  // ══ S4, S5 ══
  const LIB = require("./etsi014_client_lib.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kme_size_")), ca = fs.readFileSync(CA);
  const cr = Object.fromEntries([["master", "SAE-MASTER"], ["slave", "SAE-ANK"]].map(([w, cn]) => [w, { cert: fs.readFileSync(path.join(PKI, `${cn}-cert.pem`)), key: fs.readFileSync(path.join(PKI, `${cn}-key.pem`)) }]));
  const call = (who, method, apiPath, body) => LIB.httpsCall({ baseUrl: `https://localhost:${PORT}`, method, apiPath, body, ...cr[who], ca });
  const withKme = async (keys, fn) => {
    const f = path.join(dir, `${crypto.randomUUID()}.json`); fs.writeFileSync(f, JSON.stringify(exp(keys)), { mode: 0o600 });
    const p = spawn(process.execPath, [SRC, `--port=${PORT}`, `--keystore=${f}`, `--cert=${path.join(PKI, "localhost-cert.pem")}`, `--key=${path.join(PKI, "localhost-key.pem")}`, `--ca=${CA}`], { stdio: "ignore" });
    const gone = new Promise((r) => p.on("exit", r));
    try {
      for (let i = 0; ; i++) { try { if ((await call("master", "GET", "/api/v1/keys/SAE-ANK/status")).status === 200) break; } catch (_) { /* henüz yok */ } if (i > 50) throw new Error("KME ayağa kalkmadı"); await new Promise((r) => setTimeout(r, 200)); }
      return await fn();
    } finally { p.kill("SIGTERM"); await gone; }
  };
  const status = async () => (await call("master", "GET", "/api/v1/keys/SAE-ANK/status")).json;
  const enc = (body) => call("master", "POST", "/api/v1/keys/SAE-ANK/enc_keys", body);
  try {
    await withKme([key(128), key(256), key(64), key(256)], async () => {
      const s = await status(), over = await enc({ number: 3, size: 256 }), e = await enc({ number: 2 });
      const d = await call("slave", "POST", "/api/v1/keys/SAE-MASTER/dec_keys", { key_IDs: (e.json.keys || []).map((k) => ({ key_ID: k.key_ID })) });
      const same = JSON.stringify(e.json.keys) === JSON.stringify(d.json.keys), s2 = await status();
      chk("S4 mTLS: status teslim edilebileni bildiriyor, size'sız istek key_size (256) veriyor, fazlası 503, slave aynı baytları alıyor",
        s.key_size === 256 && s.stored_key_count === 2 && s.status_extension.stored_total === 4 && over.status === 503 && e.status === 200 && e.json.keys.map(bitsOf).join() === "256,256" && d.status === 200 && same && s2.key_size === 128 && s2.stored_key_count === 1,
        `key_size ${s.key_size}, stored ${s.stored_key_count}, toplam ${s.status_extension.stored_total}, boyutlar ${JSON.stringify(s.status_extension.stored_by_size)}; 3×256 → ${over.status}; 2 (size yok) → ${(e.json.keys || []).map(bitsOf).join("+")}; slave aynı: ${same}; sonra key_size ${s2.key_size}, stored ${s2.stored_key_count}`);
    });
    await withKme([key(128), key(64)], async () => {
      const s = await status(), e = await enc({}), w = await enc({ size: 256 });
      chk("S5 mTLS: 256 bit yoksa key_size en eski anahtarın boyutu; size'sız istek onu veriyor, 256 isteği 400",
        s.key_size === 128 && s.stored_key_count === 1 && e.status === 200 && bitsOf(e.json.keys[0]) === 128 && w.status === 400, `key_size ${s.key_size}, size'sız → ${e.json.keys ? bitsOf(e.json.keys[0]) : e.status} bit, 256 → ${w.status}`);
    });
  } catch (err) { chk("S4/S5 gerçek süreç", false, String(err && err.stack || err)); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }

  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
  fs.writeFileSync(path.join(__dirname, "reports", "kme_key_size.json"), JSON.stringify(out, null, 2));
  for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
  console.log(`\n${out.passed}/${out.total} geçti`);
  process.exit(out.passed === out.total ? 0 : 1);
}
main();
