#!/usr/bin/env node
"use strict";
/**
 * kme_retired_bound_test.js — KME diriltme korumasının (emekli key_ID kümesi) bellek sınırı
 * ═══════════════════════════════════════════════════════════════════
 * Gerekçe: teslim edilen/silinen her key_ID süresiz bir kümede tutuluyordu; uzun ömürlü bir KME'de bellek kademeli büyür
 * (fiber beslemesinde günde ~10⁷ key_ID). Sınır, korumayı zayıflatmadan konur:
 *
 *   R1 (sınıf, benzetilmiş saat) Ömür penceresi: --key-max-age-s ile producedAtMs'li izler ömür + 60 s sonra silinir; aynı
 *      dosya yeniden gelirse anahtarlar içe aktarmada ömrü dolmuş sayılır, hiçbiri teslim edilmez.
 *   R2 (sınıf) Küme sınırı + su seviyesi: --retired-max 1000 ile 3000 teslimden sonra küme 1000'de; düşürülen izlerin dosyası
 *      yeniden gelince su seviyesi yüzünden alınmaz, izi duran dosya diriltme reddiyle atlanır; su seviyesinden yeni üretim
 *      anlı dosya alınır, producedAtMs'siz kayıt alınmaz. Hiçbir durumda aynı key_ID iki kez teslim edilmez.
 *   R3 (sınıf, ayrı süreç, --expose-gc) Bellek bandı: 200 000 teslimde sınırsız küme büyür, 10 000 sınırlı küme sabit kalır
 *      (yığın artışı ölçülür; yarı-açık listesi her partiden sonra TTL dolmuş sayılarak süpürülür, gerçek sunucuda olduğu gibi).
 *   R4 (gerçek süreç, mTLS, gelen kutusu, --retired-state) Yeniden başlatma: ilk süreçte içe aktarılıp kısmen teslim edilen
 *      dosya, aynı durum dosyasıyla yeniden başlatılan süreçte tekrar bırakılınca hiçbir anahtar alınmaz; daha yeni üretim anlı
 *      dosya alınır; durum uç noktası su seviyesini ve sayaçları bildirir.
 *   R5 Geçersiz --retired-max (5) ile sunucu başlamıyor (fail-closed).
 * Ön koşul: /tmp/pki test PKI'si (npm test üretir). Port 9465.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");

const SRC = path.join(__dirname, "etsi014_kme_server.js");
const PKI = "/tmp/pki/reqs", CA = "/tmp/pki/ca-cert.pem", PORT = 9465;
const ROUTE = "ANK-MASTER";
const mk = (n, extra = {}) => ({ routes: { [ROUTE]: Array.from({ length: n }, (_, i) => ({ key_ID: crypto.randomUUID(), key: crypto.randomBytes(32).toString("base64"), sizeBits: 256, blockIndex: i + 1, ...extra })) } });

function loadStoreClass(clock) {
  const src = fs.readFileSync(SRC, "utf8");
  const a = src.indexOf("class KMEKeyStore {"), b = src.indexOf("class KMEError extends Error");
  const err = src.slice(b, src.indexOf("\n}\n", b) + 3);
  const ctx = { Buffer, Date: clock ? { now: () => clock.t } : Date, Map, Object, Array, String, Number, Math };
  vm.createContext(ctx);
  vm.runInContext(`const HALF_OPEN_TTL_MS = 300000;\n${err}\n${src.slice(a, b)}\nthis.KMEKeyStore = KMEKeyStore;`, ctx);
  return ctx.KMEKeyStore;
}
const deliverAll = (st) => { const ids = []; for (;;) { let k; try { [k] = st.takeForMaster(ROUTE, 1, null); } catch (_) { break; } st.takeForSlave(ROUTE, [k.key_ID]); ids.push(k.key_ID); } return ids; };

// ── R3 çocuk süreç: bellek ölçümü ──
if (process.argv[2] === "--mem-child") {
  const KMEKeyStore = loadStoreClass(null);
  const measure = (retiredMax) => {
    global.gc(); const h0 = process.memoryUsage().heapUsed;
    const st = new KMEKeyStore({ retiredMax });
    let t = 1_700_000_000_000;
    // yarı-açık listesi TTL'de süpürülür (gerçek sunucuda zamanla); burada her partiden sonra TTL dolmuş sayılır
    for (let b = 0; b < 200; b++) { st.loadFromExport(JSON.parse(JSON.stringify(mk(1000, { producedAtMs: t++ })))); deliverAll(st); st.expireHalfOpen(Number.MAX_SAFE_INTEGER); }
    global.gc(); const h1 = process.memoryUsage().heapUsed;
    return { retiredMax: Number.isFinite(retiredMax) ? retiredMax : null, retired: st.retired.size, evicted: st.retiredEvictedCount, heapMB: (h1 - h0) / 1e6, keep: st };
  };
  const u = measure(Infinity), c = measure(10000);
  process.stdout.write(JSON.stringify({ unbounded: { ...u, keep: undefined }, capped: { ...c, keep: undefined }, bytesPerId: (u.heapMB - c.heapMB) * 1e6 / (u.retired - c.retired) }));
  process.exit(0);
}

const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };

async function main() {
  // ══ R1 ══
  {
    const clock = { t: 1_800_000_000_000 };
    const KMEKeyStore = loadStoreClass(clock);
    const st = new KMEKeyStore({ keyMaxAgeMs: 3600e3, retiredMax: 1e6 });
    const file = mk(5000, { producedAtMs: clock.t });
    st.loadFromExport(JSON.parse(JSON.stringify(file)));
    const served = deliverAll(st).length, before = st.retired.size;
    clock.t += 3600e3 + 59e3; const early = st.pruneRetired();
    clock.t += 1e3; const pruned = st.pruneRetired();
    st.loadFromExport(JSON.parse(JSON.stringify(file)));
    const again = st.availableCount(ROUTE);
    chk("R1 Ömür penceresi: 5000 teslimin izi ömür + 60 s dolunca siliniyor (59 s önce değil); aynı dosya yeniden gelince hiçbiri teslim edilmiyor (içe aktarmada ömrü dolmuş)",
      served === 5000 && before === 5000 && early === 0 && pruned === 5000 && again === 0 && st.expiredAgedCount === 5000,
      `teslim ${served}, iz ${before}; ömür + 59 s'de silinen ${early}, + 60 s'de ${pruned}; yeniden bırakılan dosyadan teslim edilebilir ${again} (ömrü dolan ${st.expiredAgedCount})`);
  }

  // ══ R2 ══
  {
    const KMEKeyStore = loadStoreClass(null);
    const st = new KMEKeyStore({ retiredMax: 1000 });
    const t0 = Date.now() - 60e3;
    const f1 = mk(1000, { producedAtMs: t0 }), f2 = mk(1000, { producedAtMs: t0 + 1000 }), f3 = mk(1000, { producedAtMs: t0 + 2000 });
    const seen = new Set(); let dup = 0;
    const add = (ids) => { for (const id of ids) { if (seen.has(id)) dup++; seen.add(id); } };
    for (const f of [f1, f2, f3]) { st.loadFromExport(JSON.parse(JSON.stringify(f))); add(deliverAll(st)); }
    const size = st.retired.size, W = st.watermarkMs;
    st.loadFromExport(JSON.parse(JSON.stringify(f1))); const a1 = st.availableCount(ROUTE);
    st.loadFromExport(JSON.parse(JSON.stringify(f3))); const a3 = st.availableCount(ROUTE);
    st.loadFromExport(mk(10, { producedAtMs: t0 + 3000 })); const a4 = st.availableCount(ROUTE);
    st.loadFromExport(mk(10)); const a5 = st.availableCount(ROUTE);
    add(deliverAll(st));
    chk("R2 Küme sınırı 1000: 3000 teslimden sonra küme 1000, su seviyesi ikinci dosyanın üretim anı; izi düşen dosya su seviyesiyle, izi duran dosya diriltme reddiyle alınmıyor; daha yeni dosya alınıyor, producedAtMs'siz alınmıyor; mükerrer teslim yok",
      size === 1000 && st.retiredEvictedCount >= 2000 && W === t0 + 1000 && a1 === 0 && a3 === 0 && a4 === 10 && a5 === 10 && dup === 0 && seen.size === 3010 && st.rejectedWatermarkCount === 1010 && st.rejectedReplayCount === 1000,
      `küme ${size}, düşürülen iz ${st.retiredEvictedCount}, su seviyesi t0 + ${W - t0} ms; 1. dosya yeniden → ${a1}, 3. dosya yeniden → ${a3}; yeni (t0 + 3 s) → ${a4}; producedAtMs'siz → ${a5 - a4}; ` +
      `toplam teslim ${seen.size}, mükerrer ${dup}; su seviyesi reddi ${st.rejectedWatermarkCount}, diriltme reddi ${st.rejectedReplayCount}`);
  }

  // ══ R3 ══
  {
    const r = spawnSync(process.execPath, ["--expose-gc", __filename, "--mem-child"], { encoding: "utf8", timeout: 300000 });
    let m = null; try { m = JSON.parse(r.stdout); } catch (_) { /* aşağıda */ }
    out.r3 = m;
    chk("R3 Bellek bandı (200 000 teslim): sınırsız küme 200 000 iz tutup büyüyor; 10 000 sınırlı küme 10 000'de kalıyor ve yığın artışı sınırsızınkinin %15'inden az",
      m && m.unbounded.retired === 200000 && m.capped.retired === 10000 && m.capped.heapMB < 0.15 * m.unbounded.heapMB,
      m ? `sınırsız: ${m.unbounded.retired} iz, yığın +${m.unbounded.heapMB.toFixed(1)} MB · sınırlı: ${m.capped.retired} iz (düşürülen ${m.capped.evicted}), yığın +${m.capped.heapMB.toFixed(1)} MB · iz başına ≈ ${m.bytesPerId.toFixed(0)} B` : `çocuk süreç çıktısı yok: ${String(r.stderr).slice(0, 200)}`);
  }

  // ══ R4 ══
  const LIB = require("./etsi014_client_lib.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kme_retired_")), inbox = path.join(dir, "inbox"), state = path.join(dir, "retired.json");
  fs.mkdirSync(inbox, { mode: 0o700 });
  const cr = { ca: fs.readFileSync(CA),
    master: { cert: fs.readFileSync(path.join(PKI, "SAE-MASTER-cert.pem")), key: fs.readFileSync(path.join(PKI, "SAE-MASTER-key.pem")) },
    slave: { cert: fs.readFileSync(path.join(PKI, "SAE-ANK-cert.pem")), key: fs.readFileSync(path.join(PKI, "SAE-ANK-key.pem")) } };
  const call = (who, method, apiPath, body) => LIB.httpsCall({ baseUrl: `https://localhost:${PORT}`, method, apiPath, body, cert: cr[who].cert, key: cr[who].key, ca: cr.ca });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const drop = (obj) => { const id = `${Date.now()}-${crypto.randomUUID()}`, tmp = path.join(inbox, `.${id}.tmp`); fs.writeFileSync(tmp, JSON.stringify(obj), { mode: 0o600 }); fs.renameSync(tmp, path.join(inbox, `${id}.json`)); };
  const settle = async () => { for (let i = 0; i < 50 && fs.readdirSync(inbox).some((n) => n.endsWith(".json")); i++) await sleep(100); await sleep(100); };
  const status = async () => { const s = await call("master", "GET", "/api/v1/keys/SAE-ANK/status"); return { n: s.json.stored_key_count, x: s.json.status_extension || {} }; };
  const start = async () => {
    const p = spawn(process.execPath, [SRC, `--port=${PORT}`, `--keystore-inbox=${inbox}`, `--retired-state=${state}`,
      `--cert=${path.join(PKI, "localhost-cert.pem")}`, `--key=${path.join(PKI, "localhost-key.pem")}`, `--ca=${CA}`], { stdio: ["ignore", "pipe", "pipe"] });
    p.stdout.on("data", () => {}); p.stderr.on("data", () => {});
    for (let i = 0; i < 50; i++) { try { if ((await call("master", "GET", "/api/v1/keys/SAE-ANK/status")).status === 200) return p; } catch (_) { /* henüz yok */ } await sleep(200); }
    p.kill("SIGTERM"); throw new Error("KME ayağa kalkmadı");
  };
  const stop = (p) => new Promise((r) => { p.on("exit", r); p.kill("SIGTERM"); });
  try {
    const tA = Date.now() - 10e3, A = mk(5, { producedAtMs: tA });
    let p = await start();
    drop(A); await settle();
    const s1 = await status();
    const e = await call("master", "POST", "/api/v1/keys/SAE-ANK/enc_keys", { number: 2 });
    const d = await call("slave", "POST", "/api/v1/keys/SAE-MASTER/dec_keys", { key_IDs: e.json.keys.map((k) => ({ key_ID: k.key_ID })) });
    await stop(p);
    const saved = JSON.parse(fs.readFileSync(state, "utf8")).importedUpToMs;
    p = await start();
    drop(A); await settle();
    const s2 = await status(), e2 = await call("master", "POST", "/api/v1/keys/SAE-ANK/enc_keys", { number: 1 });
    drop(mk(3, { producedAtMs: Date.now() })); await settle();
    const s3 = await status();
    await stop(p);
    chk("R4 Yeniden başlatma (--retired-state): kısmen teslim edilen dosya yeni süreçte tekrar bırakılınca hiçbir anahtar alınmıyor (enc 503); daha yeni dosya alınıyor; su seviyesi durum uç noktasında",
      s1.n === 5 && e.status === 200 && d.status === 200 && saved === tA && s2.n === 0 && s2.x.rejected_watermark_count === 5 && e2.status === 503 && s3.n === 3 && s3.x.import_watermark_ms === tA && s3.x.retired_max === 200000,
      `1. süreç: ${s1.n} alındı, 2 teslim; durum dosyası importedUpToMs = üretim anı: ${saved === tA} · 2. süreç: aynı dosya → stok ${s2.n}, su seviyesi reddi ${s2.x.rejected_watermark_count}, enc → ${e2.status}; ` +
      `yeni dosya → stok ${s3.n}; import_watermark_ms ${s3.x.import_watermark_ms === tA ? "= ilk dosyanın üretim anı" : s3.x.import_watermark_ms}, retired_max ${s3.x.retired_max}`);
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* yok */ } }

  // ══ R5 ══
  const bad = spawnSync(process.execPath, [SRC, "--seed-demo", `--port=${PORT}`, "--retired-max=5"], { encoding: "utf8", timeout: 10000 });
  chk("R5 Geçersiz --retired-max (5) ile sunucu başlamıyor (fail-closed)", bad.status !== 0 && /retired-max/.test(bad.stderr || ""), `çıkış ${bad.status}`);

  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
  fs.writeFileSync(path.join(__dirname, "reports", "kme_retired_bound.json"), JSON.stringify(out, null, 2));
  for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
  console.log(`\n${out.passed}/${out.total} geçti`);
  return out.passed === out.total ? 0 : 1;
}
main().then((c) => process.exit(c)).catch((e) => { console.error(e); process.exit(1); });
