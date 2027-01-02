#!/usr/bin/env node
"use strict";
/**
 * kme_live_feed_test.js — KME canlı besleme: kapasite (drop-oldest), atomik içe aktarım, diriltme koruması ve oturum → KME köprüsü
 * ═══════════════════════════════════════════════════════════════════
 * Gerekçe: docs/LEO_STRESS_MATRIX.md K3. Uydu geçişi anahtarı geçiş sonunda patlama hâlinde üretir; KME onu çalışırken almalı,
 * havuz sınırlı olmalı (en eskiyi düşürerek), yarım dosya ya da yeniden gönderilen anahtar dağıtılmamalı. Eşzamanlı enc_keys
 * ve canlı yükleme altında mükerrer key_ID olmaması bb84/buffer_starvation_test.js'in canlı besleme aşamasında sınanır.
 *
 *   F1 (sınıf) --max-key-count: kapasite aşılınca EN ESKİ kullanılmamış anahtarlar sıfırlanıp düşürülür; kalanlar FIFO sırayla
 *      verilir; düşürülen key_ID yeniden gelirse diriltilmez.
 *   F2 (sınıf) Atomik içe aktarım: tek kaydı bozuk (yarım anahtar), içinde yinelenen key_ID'li ya da geçersiz kaynak etiketli
 *      dosya bütünüyle reddedilir (400), depoya hiçbir anahtar eklenmez; teslim edilmiş key_ID içeren dosyada o kayıt atlanır.
 *   F3 (gerçek süreç, mTLS, gelen kutusu, kapasite 40, ömür 1 gün) KME boşken enc_keys 503. Simüle edilmiş bir LEO geçiş
 *      oturumu (SecureMessageSession, 1550 nm, decoy, 40°'den) teslim eder; session_kme_bridge.js artan uçtan uca anahtarı
 *      256 bitlik parçalar hâlinde key_ID + producedAtMs + source "leo-pass" ile gelen kutusuna atomik bırakır. Sunucu
 *      yeniden başlatılmadan: stored_key_count parça sayısına (kapasiteyle sınırlı) çıkar, stored_by_source bunu gösterir,
 *      enc_keys 200 ile oturumun GERÇEK anahtar parçasını (aynı key_ID'nin bitleri) döndürür, slave dec_keys aynısını alır.
 *      60 km fiber oturumunun anahtarı "fiber" etiketiyle eklenir; kapasite (40) aşılınca en eski LEO anahtarları düşürülür, sayısı bildirilir.
 *   F4 Geçersiz kapasite (0) ile sunucu başlamıyor (fail-closed).
 *   F5 (sınıf) dec_keys kimlik denetimi (ETSI GS QKD 014 V1.1.1 §5.4, bağımsız qkdsec doctor sondasıyla bulundu): master'ın
 *      kendisi ya da başka bir master adıyla istenen anahtar 401; bir key_ID'si geçersiz istek hiçbir anahtarı tüketmez (önce
 *      tamamı doğrulanır); doğru slave, doğru master adıyla alır.
 *   F6 Test PKI'sinin kök sertifikası keyUsage taşıyor (RFC 5280 §4.2.1.3; Python 3.13'ün katı X.509 doğrulaması bunsuz reddediyordu).
 * Ön koşul: /tmp/pki test PKI'si (npm test üretir). Port 9464.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");
const LIB = require("./etsi014_client_lib.js");
const DP = require("./detector_profile.js");
DP.pinDetectorProfile("snspd", "F3 oturumları SNSPD ile");
const core = require("./photonnet_core.js");
const BR = require("./session_kme_bridge.js");

const SRC = path.join(__dirname, "etsi014_kme_server.js");
const PKI = "/tmp/pki/reqs", CA = "/tmp/pki/ca-cert.pem", PORT = 9464;
const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); return ok; };
const ROUTE = BR.routeKeyForSAEs("SAE-MASTER", "SAE-ANK");
const entry = (extra = {}) => ({ key_ID: crypto.randomUUID(), key: crypto.randomBytes(32).toString("base64"), sizeBits: 256, blockIndex: 1, ...extra });
const exp = (entries) => ({ routes: { [ROUTE]: entries } });

function loadStoreClass() {
  const src = fs.readFileSync(SRC, "utf8");
  const a = src.indexOf("class KMEKeyStore {"), b = src.indexOf("class KMEError extends Error");
  const err = src.slice(b, src.indexOf("\n}\n", b) + 3);
  const ctx = { Buffer, Date, Map, Object, Array, String, Number, Math };
  vm.createContext(ctx);
  vm.runInContext(`const HALF_OPEN_TTL_MS = 300000;\n${err}\n${src.slice(a, b)}\nthis.KMEKeyStore = KMEKeyStore;`, ctx);
  return ctx.KMEKeyStore;
}
const code = (f) => { try { f(); return null; } catch (e) { return e.statusCode || "throw"; } };

async function main() {
  const KMEKeyStore = loadStoreClass();
  // ══ F1 ══
  {
    const st = new KMEKeyStore({ maxKeyCount: 100 });
    const a = Array.from({ length: 60 }, () => entry()), b = Array.from({ length: 60 }, () => entry());
    st.loadFromExport(exp(a));
    const bufs = a.slice(0, 20).map((e) => st.routes[ROUTE].get(e.key_ID).keyBuf);
    st.loadFromExport(exp(b));
    const dropped = a.slice(0, 20).every((e) => !st.routes[ROUTE].has(e.key_ID)) && bufs.every((x) => x.every((y) => y === 0));
    const first = st.takeForMaster(ROUTE, 1, null)[0];
    st.loadFromExport(exp([a[0]]));
    chk("F1 Kapasite 100: 60 + 60 anahtarda en eski 20 sıfırlanıp düşürülüyor, kalan 100 FIFO veriliyor; düşürülen key_ID yeniden gelince diriltilmiyor",
      dropped && st.droppedCapacityCount === 20 && first.key_ID === a[20].key_ID && st.availableCount(ROUTE) === 99 && st.rejectedReplayCount === 1 && !st.routes[ROUTE].has(a[0].key_ID),
      `düşürülen ${st.droppedCapacityCount} (Buffer'lar sıfır: ${dropped}); ilk verilen = ilk dosyanın 21. anahtarı: ${first.key_ID === a[20].key_ID}; kalan ${st.availableCount(ROUTE)}; diriltme reddi ${st.rejectedReplayCount}`);
  }
  // ══ F2 ══
  {
    const st = new KMEKeyStore();
    const good = entry();
    const half = entry({ key: crypto.randomBytes(31).toString("base64") });
    const dupId = crypto.randomUUID();
    const r1 = code(() => st.loadFromExport(exp([good, entry(), half])));
    const r2 = code(() => st.loadFromExport(exp([entry({ key_ID: dupId }), entry({ key_ID: dupId })])));
    const r3 = code(() => st.loadFromExport(exp([entry({ source: "leo pass!" })])));
    const empty = st.availableCount(ROUTE) === 0 && st.rejectedFiles === 3;
    st.loadFromExport(exp([good]));
    const [m] = st.takeForMaster(ROUTE, 1, null); st.takeForSlave(ROUTE, [m.key_ID]);
    const fresh = entry();
    st.loadFromExport(exp([good, fresh]));
    chk("F2 Atomik içe aktarım: yarım anahtarlı, yinelenen key_ID'li ya da geçersiz etiketli dosya bütünüyle reddediliyor (400, hiçbir anahtar eklenmiyor); teslim edilmiş key_ID atlanıyor",
      r1 === 400 && r2 === 400 && r3 === 400 && empty && st.availableCount(ROUTE) === 1 && st.routes[ROUTE].has(fresh.key_ID) && !st.routes[ROUTE].has(good.key_ID) && st.rejectedReplayCount === 1,
      `yarım anahtar → ${r1}, yinelenen key_ID → ${r2}, geçersiz etiket → ${r3}; ret sonrası depo boş: ${empty}; teslim edilmiş + yeni → yalnız yeni eklendi (diriltme reddi ${st.rejectedReplayCount})`);
  }

  // ══ F5 ══
  {
    const st = new KMEKeyStore();
    st.loadFromExport(exp(Array.from({ length: 4 }, () => entry())));
    const ks = st.takeForMaster(ROUTE, 3, null, { master: "SAE-MASTER", slave: "SAE-ANK" });
    const self = code(() => st.takeForSlave(ROUTE, [ks[0].key_ID], { caller: "SAE-MASTER", master: "SAE-ANK" }));
    const other = code(() => st.takeForSlave(ROUTE, [ks[0].key_ID], { caller: "SAE-ANK", master: "SAE-OTHER" }));
    const mixed = code(() => st.takeForSlave(ROUTE, [ks[1].key_ID, crypto.randomUUID()], { caller: "SAE-ANK", master: "SAE-MASTER" }));
    const dupe = code(() => st.takeForSlave(ROUTE, [ks[1].key_ID, ks[1].key_ID], { caller: "SAE-ANK", master: "SAE-MASTER" }));
    const ok = st.takeForSlave(ROUTE, ks.map((k) => k.key_ID), { caller: "ANK", master: "MASTER" });
    chk("F5 dec_keys kimlik denetimi: master kendisi ya da yanlış master adıyla → 401; geçersiz key_ID içeren ya da yinelenen istek hiçbir anahtarı tüketmiyor (400); doğru slave hepsini alıyor",
      self === 401 && other === 401 && mixed === 400 && dupe === 400 && ok.length === 3 && ok.every((k, i) => k.key === ks[i].key),
      `master kendisi → ${self}, yanlış master adı → ${other}, geçerli + bilinmeyen → ${mixed}, yinelenen → ${dupe}; doğru slave (SAE- öneksiz yazımla da) → ${ok.length} anahtar, aynı baytlar`);
  }
  // ══ F6 ══
  {
    const r = spawnSync("openssl", ["x509", "-in", CA, "-noout", "-ext", "keyUsage"], { encoding: "utf8" });
    chk("F6 Test PKI kök sertifikası keyUsage (critical, Certificate Sign, CRL Sign) taşıyor", /critical/.test(r.stdout) && /Certificate Sign/.test(r.stdout) && /CRL Sign/.test(r.stdout),
      String(r.stdout).replace(/\s+/g, " ").trim());
  }

  // ══ F3 ══
  const inbox = fs.mkdtempSync(path.join(os.tmpdir(), "kme_live_"));
  fs.chmodSync(inbox, 0o700);
  const cr = { ca: fs.readFileSync(CA),
    master: { cert: fs.readFileSync(path.join(PKI, "SAE-MASTER-cert.pem")), key: fs.readFileSync(path.join(PKI, "SAE-MASTER-key.pem")) },
    slave: { cert: fs.readFileSync(path.join(PKI, "SAE-ANK-cert.pem")), key: fs.readFileSync(path.join(PKI, "SAE-ANK-key.pem")) } };
  const call = (who, method, apiPath, body) => LIB.httpsCall({ baseUrl: `https://localhost:${PORT}`, method, apiPath, body, cert: cr[who].cert, key: cr[who].key, ca: cr.ca });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const status = async () => { const s = await call("master", "GET", "/api/v1/keys/SAE-ANK/status"); return { n: s.json.stored_key_count, max: s.json.max_key_count, x: s.json.status_extension || {} }; };
  const settle = async () => { for (let i = 0; i < 50 && fs.readdirSync(inbox).some((n) => n.endsWith(".json")); i++) await sleep(100); await sleep(100); };
  const srv = spawn(process.execPath, [SRC, `--port=${PORT}`, `--keystore-inbox=${inbox}`, "--max-key-count=40", "--key-max-age-s=86400",
    `--cert=${path.join(PKI, "localhost-cert.pem")}`, `--key=${path.join(PKI, "localhost-key.pem")}`, `--ca=${CA}`], { stdio: ["ignore", "pipe", "pipe"] });
  srv.stdout.on("data", () => {}); srv.stderr.on("data", () => {});
  try {
    let up = false;
    for (let i = 0; i < 50 && !up; i++) { try { up = (await call("master", "GET", "/api/v1/keys/SAE-ANK/status")).status === 200; } catch (_) { /* henüz yok */ } if (!up) await sleep(200); }
    if (!up) chk("F3 KME ayağa kalktı", false, "status yanıt vermedi");
    else {
      const e0 = await call("master", "POST", "/api/v1/keys/SAE-ANK/enc_keys", { number: 1 });
      const s0 = await status();
      // Simüle edilmiş LEO geçiş oturumu (leo_stress_matrix.js'in B kanalı, 40°'den başlayarak)
      const rb = (t) => { let k = 0; return (n) => { const o = []; while (o.length < n) { const b = crypto.createHash("sha256").update(t + ":" + k++).digest(); for (const x of b) for (let i = 7; i >= 0 && o.length < n; i--) o.push((x >> i) & 1); } return o; }; };
      const SRCD = { kind: "decoy", mu: [0.8, 0.1, 0], p: [0.5, 0.25, 0.25], pZ: 0.5 };
      const pass = new core.LeoPassGeometry({ altitudeKm: 500, maxElevationDeg: 75 });
      let lo = -pass.visibleWindowS().toS, hi = 0; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (pass.state(m).elevationDeg < 40) lo = m; else hi = m; }
      const leo = new core.SecureMessageSession({ msg: "Merhaba Dünya", totalKm: 0, nHops: 1, evesdrop: false, detectorCtx: { isNight: true, freeSpace: false, detectorProfile: "snspd" },
        entropyBits: rb("f3-leo"), publicSeed: 5,
        hopChannels: [{ kind: "free-space", pass, passTimeS: hi, env: { turbulenceStrength: 0.5317, pointingPrecision: 0.7 },
          channel: new core.SatelliteDownlinkChannel({ rxApertureM: 1, beamDivergenceRad: 7.5e-6, pointingSigmaRad: 1.2e-6, rxFovRad: 10.5e-6, opticsEfficiency: 0.16, wavelengthNm: 1550 }),
          gate: { windowS: 1e-9 }, blackout: { minChannelEta: 1e-7 } }],
        opts: { channelMode: "event", roundPulses: 1e7, maxPulses: 2e10, source: SRCD } }).run();
      const tPA = Date.now();
      const L = leo.status === "DELIVERED" ? BR.sessionKeysToExport(leo, { routeKey: ROUTE, source: "leo-pass", producedAtMs: tPA }) : null;
      if (L) BR.writeInboxAtomic(inbox, L.exportObj);
      await settle();
      const s1 = await status();
      const e1 = await call("master", "POST", "/api/v1/keys/SAE-ANK/enc_keys", { number: 1 });
      const k1 = e1.status === 200 ? e1.json.keys[0] : null;
      const chunk = k1 && L ? L.keys.find((k) => k.key_ID === k1.key_ID) : null;
      const real = !!chunk && core.bitsToBase64(chunk.bits) === k1.key && chunk.bits.join("") === leo.spareKeyBits.slice(L.keys.indexOf(chunk) * 256, (L.keys.indexOf(chunk) + 1) * 256).join("");
      const d1 = k1 ? await call("slave", "POST", "/api/v1/keys/SAE-MASTER/dec_keys", { key_IDs: [{ key_ID: k1.key_ID }] }) : { status: 0 };
      // Fiber oturumu (60 km, aynı dedektör, decoy olay kipi)
      const fib = new core.SecureMessageSession({ msg: "Merhaba Dünya", totalKm: 60, nHops: 1, evesdrop: false, detectorCtx: { isNight: true, freeSpace: false, detectorProfile: "snspd" },
        entropyBits: rb("f3-fib"), publicSeed: 6, opts: { channelMode: "event", roundPulses: 1e7, maxPulses: 2e10, source: SRCD } }).run();
      const F = fib.status === "DELIVERED" ? BR.sessionKeysToExport(fib, { routeKey: ROUTE, source: "fiber" }) : null;
      if (F) BR.writeInboxAtomic(inbox, F.exportObj);
      await settle();
      const s2 = await status();
      const nL = L ? L.keys.length : 0, nF = F ? F.keys.length : 0;
      const CAP = 40, stock1 = Math.min(CAP, nL), expected2 = Math.min(CAP, stock1 - 1 + nF);
      const droppedExp = Math.max(0, nL - CAP) + Math.max(0, stock1 - 1 + nF - CAP);
      out.f3 = { leo: { status: leo.status, acqS: leo.acquisitionTimeS, spareBits: leo.spareKeyBits ? leo.spareKeyBits.length : 0, keys: nL, discardedBits: L ? L.discardedBits : null },
        fiber: { status: fib.status, spareBits: fib.spareKeyBits ? fib.spareKeyBits.length : 0, keys: nF }, s0, s1, s2 };
      chk("F3 KME boşken 503; LEO geçiş oturumunun anahtarı köprüyle gelen kutusuna, yeniden başlatmadan havuza giriyor; enc_keys 200 ile oturumun gerçek anahtar parçası, slave aynısını alıyor; fiber bloğu etiketiyle ekleniyor, kapasite 40 aşılınca en eski LEO anahtarları düşürülüyor",
        e0.status === 503 && s0.n === 0 && leo.status === "DELIVERED" && nL > 0 && s1.n === stock1 && s1.x.stored_by_source["leo-pass"] === stock1 &&
        e1.status === 200 && real && d1.status === 200 && d1.json.keys[0].key === k1.key && fib.status === "DELIVERED" && nF > 0 &&
        droppedExp > 0 && s2.n === expected2 && s2.max === CAP && s2.x.max_key_count_enforced === true && s2.x.dropped_capacity_count === droppedExp &&
        (s2.x.stored_by_source.fiber || 0) === Math.min(nF, CAP) && (s2.x.stored_by_source["leo-pass"] || 0) + (s2.x.stored_by_source.fiber || 0) === expected2,
        `boş: enc → ${e0.status}, stok ${s0.n} · LEO oturumu ${leo.status} (${leo.acquisitionTimeS} s, artan ${out.f3.leo.spareBits} bit → ${nL} × 256 bit, atılan kuyruk ${L ? L.discardedBits : "—"} bit) → stok ${s1.n} ${JSON.stringify(s1.x.stored_by_source)} · ` +
        `enc → ${e1.status}, oturumun anahtarı: ${real}, dec → ${d1.status} · fiber ${fib.status} (${out.f3.fiber.spareBits} bit → ${nF} anahtar) → stok ${s2.n} / kapasite ${s2.max}, düşürülen ${s2.x.dropped_capacity_count} (beklenen ${droppedExp}), ${JSON.stringify(s2.x.stored_by_source)}`);
    }
  } finally { srv.kill("SIGTERM"); for (const x of ["", ".kme-issued.journal", ".kme-issued.journal.1", ".kme-issued.journal.lock"]) fs.rmSync(inbox + x, { recursive: true, force: true }); }

  // ══ F4 ══
  const bad = spawnSync(process.execPath, [SRC, "--seed-demo", `--port=${PORT}`, "--max-key-count=0"], { encoding: "utf8", timeout: 10000 });
  chk("F4 Geçersiz kapasite (0) ile sunucu başlamıyor (fail-closed)", bad.status !== 0 && /max-key-count/.test(bad.stderr || ""), `çıkış ${bad.status}`);

  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
  fs.writeFileSync(path.join(__dirname, "reports", "kme_live_feed.json"), JSON.stringify(out, null, 2));
  for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
  console.log(`\n${out.passed}/${out.total} geçti`);
  return out.passed === out.total ? 0 : 1;
}
main().then((c) => process.exit(c)).catch((e) => { console.error(e); process.exit(1); });
