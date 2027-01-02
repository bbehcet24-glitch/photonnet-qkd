#!/usr/bin/env node
"use strict";
/**
 * kme_restart_reissue_test.js — yeniden başlatılan KME, verdiği bir anahtarı bir daha vermemeli
 * ═══════════════════════════════════════════════════════════════════
 * Bulgu: teslim durumu yalnız bellekteydi. Aynı --keystore ile yeniden başlatılan KME 20 anahtarın 20'sini yeniden veriyordu
 * (SIGKILL ve SIGTERM'de aynı). --retired-state da korumuyordu: KeyDeliveryStore.exportForKME() producedAtMs yazmaz, bu alan
 * yoksa durum dosyası hiç oluşmaz. Düzeltme: teslim günlüğü (--issued-journal, varsayılan açık).
 *
 * Gerçek süreçler, düz HTTP demo modu, ek bayrak YOK (varsayılan davranış sınanır). Anahtarlar producedAtMs'siz — dışa aktarımın
 * gerçek biçimi. Karşılaştırma key_ID ile değil, istemcinin aldığı ANAHTAR BAYTLARI ile yapılır.
 *
 *   J1 SIGKILL ve SIGTERM sonrası: verilen 20 anahtarın hiçbiri yeniden verilmez, verilmemiş 10 anahtar verilir (arz kaybı yok).
 *   J2 Yeni adla ve eski anahtarları da içeren yeni dışa aktarım (tarayıcının gerçek davranışı): yalnız yeni anahtarlar verilir.
 *   J3 Yük altında rastgele anlarda SIGKILL × 8: istemcilere ulaşan yanıtlarda tekrar yok.
 *   J4 Gelen kutusu: aynı dosya yeniden başlatmadan sonra tekrar bırakılınca verilmiş anahtar alınmaz.
 *   J5 İki süreç aynı anda: ikinci açılınca birinci 503 verir, ikinci çalışır; ortak anahtar yok. Port dolu olduğu için
 *      başlayamayan süreç ise çalışanı ETKİLEMEZ.
 *   J6 Günlük yazılamıyor (çalışırken silindi): 503, anahtar yok; /status issued_journal.ok = false.
 *   J7 Yarım son satır (çökme izi) kabul edilir ve önceki kayıtlar korunur; ortası bozuk günlükle ve oluşturulamayan günlükle
 *      sunucu başlamaz.
 *   J8 (sınıf) Günlük yazımı hata verirse anahtar kuyruktan ayrılmaz; sıkıştırma kayıtları ve su seviyesini korur: 250
 *      teslimden sonra --retired-max 100 ile sıkıştırılıp yeniden yüklenen depo hiçbirini almaz. Günlükte anahtar baytı yok.
 * Port 9471–9472.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const { spawn } = require("child_process");

const SRC = process.env.KME_SERVER_SCRIPT || path.join(__dirname, "etsi014_kme_server.js");
const PORT = 9471, ROUTE = "ANK-IST";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "kme_restart_"));
const sub = (n) => { const d = path.join(root, n); fs.mkdirSync(d); return d; };
const mkKeys = (n) => Array.from({ length: n }, (_, i) => ({ key_ID: crypto.randomUUID(), key: crypto.randomBytes(32).toString("base64"), sizeBits: 256, blockIndex: i + 1 }));
const write = (file, keys) => { fs.writeFileSync(file, JSON.stringify({ routes: { [ROUTE]: keys } }), { mode: 0o600 }); return file; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); };

function call(method, apiPath, sae, body, port = PORT) {
  return new Promise((res, rej) => {
    const q = http.request({ host: "127.0.0.1", port, method, path: apiPath, agent: false, timeout: 5000, headers: { "X-SAE-ID": sae, Authorization: "Bearer demo-token" } }, (r) => {
      let s = ""; r.on("data", (c) => { s += c; }); r.on("error", rej);
      r.on("end", () => { try { res({ status: r.statusCode, json: JSON.parse(s) }); } catch (e) { rej(e); } });
    });
    q.on("error", rej); q.on("timeout", () => q.destroy(new Error("zaman aşımı")));
    q.end(body ? JSON.stringify(body) : undefined);
  });
}
const enc = (number, port) => call("POST", "/api/v1/keys/SAE-IST/enc_keys", "SAE-ANK", { number }, port);
const dec = (ids, port) => call("POST", "/api/v1/keys/SAE-ANK/dec_keys", "SAE-IST", { key_IDs: ids.map((key_ID) => ({ key_ID })) }, port);
const status = async (port) => (await call("GET", "/api/v1/keys/SAE-IST/status", "SAE-ANK", null, port)).json;

const procs = new Set();
/** Sunucuyu başlatır; hazır olunca ya da süreç çıkınca döner. */
async function start(flags, port = PORT) {
  const p = spawn(process.execPath, [SRC, `--port=${port}`, ...flags], { stdio: ["ignore", "pipe", "pipe"] });
  p.log = ""; p.stdout.on("data", (d) => { p.log += d; }); p.stderr.on("data", (d) => { p.log += d; });
  procs.add(p); p.gone = new Promise((r) => p.on("close", (c) => { procs.delete(p); p.code = c; r(); }));
  for (let i = 0; i < 400 && p.code === undefined && p.exitCode === null; i++) { if (/dinliyor/.test(p.log)) return p; await sleep(25); }
  await Promise.race([p.gone, sleep(1000)]);
  return p;
}
const stop = (p, sig = "SIGKILL") => { p.kill(sig); return p.gone; };
/** En çok n anahtar çeker (enc + dec); 200 dışı ilk yanıtta durur. */
async function pull(n, port) {
  const got = [];
  for (let i = 0; i < n; i++) {
    const e = await enc(1, port); if (e.status !== 200) break;
    got.push(e.json.keys[0].key); await dec([e.json.keys[0].key_ID], port);
  }
  return got;
}
const common = (a, b) => { const s = new Set(a); return b.filter((k) => s.has(k)).length; };

async function main() {
  // ══ J1 ══
  for (const sig of ["SIGKILL", "SIGTERM"]) {
    const ks = write(path.join(sub(`j1-${sig}`), "export.json"), mkKeys(30));
    let p = await start([`--keystore=${ks}`]); const a = await pull(20); await stop(p, sig);
    p = await start([`--keystore=${ks}`]); const b = await pull(30); await stop(p);
    chk(`J1 ${sig} sonrası yeniden başlatma: verilmiş 20 anahtarın hiçbiri yeniden verilmiyor, kalan 10 anahtar veriliyor`,
      a.length === 20 && b.length === 10 && common(a, b) === 0, `1. süreç ${a.length}, 2. süreç ${b.length}, iki kez verilen ${common(a, b)}/20`);
  }

  // ══ J2 ══
  {
    const d = sub("j2"), old = mkKeys(20);
    let p = await start([`--keystore=${write(path.join(d, "photonnet_kme_keystore_1.json"), old)}`]); const a = await pull(20); await stop(p);
    p = await start([`--keystore=${write(path.join(d, "photonnet_kme_keystore_2.json"), [...old, ...mkKeys(5)])}`]); const b = await pull(30); await stop(p);
    chk("J2 Yeni adlı, eski anahtarları da içeren dışa aktarım: yalnız 5 yeni anahtar veriliyor",
      a.length === 20 && b.length === 5 && common(a, b) === 0, `1. süreç ${a.length}, 2. süreç ${b.length}, iki kez verilen ${common(a, b)}`);
  }

  // ══ J3 ══
  {
    const ks = write(path.join(sub("j3"), "export.json"), mkKeys(40000)), seen = new Map(); let dup = 0, total = 0, rounds = 0;
    for (let r = 0; r < 8; r++) {
      const p = await start([`--keystore=${ks}`]); let alive = true, got = 0;
      const clients = Array.from({ length: 6 }, async () => {
        while (alive) { let e; try { e = await enc(1); } catch { break; } if (e.status !== 200) break;
          for (const k of e.json.keys) { got++; if (seen.has(k.key)) dup++; seen.set(k.key, r); } }
      });
      await sleep(120 + Math.random() * 250); await stop(p); alive = false; await Promise.all(clients);
      total += got; if (got) rounds++;
    }
    chk("J3 Yük altında (6 istemci) rastgele anlarda 8 kez SIGKILL: istemcilere ulaşan anahtarlarda tekrar yok",
      dup === 0 && rounds === 8 && total > 200, `${rounds} turda ${total} anahtar alındı, tekrar ${dup}`);
  }

  // ══ J4 ══
  {
    const inbox = path.join(sub("j4"), "inbox"), file = mkKeys(10); fs.mkdirSync(inbox);
    const drop = async () => { const t = path.join(inbox, ".x.tmp"); write(t, file); fs.renameSync(t, path.join(inbox, "x.json")); for (let i = 0; i < 100 && fs.existsSync(path.join(inbox, "x.json")); i++) await sleep(25); };
    let p = await start([`--keystore-inbox=${inbox}`]); await drop(); const a = await pull(6); await stop(p);
    p = await start([`--keystore-inbox=${inbox}`]); await drop(); const b = await pull(10); await stop(p);
    chk("J4 Gelen kutusu: aynı dosya yeniden başlatmadan sonra tekrar bırakılınca verilmiş 6 anahtar alınmıyor, kalan 4'ü veriliyor",
      a.length === 6 && b.length === 4 && common(a, b) === 0, `1. süreç ${a.length}, 2. süreç ${b.length}, iki kez verilen ${common(a, b)}`);
  }

  // ══ J5 ══
  {
    const ks = write(path.join(sub("j5"), "export.json"), mkKeys(30));
    const p1 = await start([`--keystore=${ks}`]); const a = await pull(5);
    const blocked = await start([`--keystore=${ks}`]);                 // aynı port: EADDRINUSE
    const a2 = await pull(5);
    const p2 = await start([`--keystore=${ks}`], PORT + 1);            // ayrı port: günlüğü devralır
    const late = await enc(1), b = await pull(30, PORT + 1), still = await enc(1);
    chk("J5 İki süreç: portu alamayan süreç çalışanı etkilemiyor; günlüğü devralan süreçten sonra eskisi 503, yenisi çalışıyor, ortak anahtar yok",
      blocked.exitCode !== 0 && blocked.exitCode !== null && a2.length === 5 && late.status === 503 && !late.json.keys && still.status === 503 && b.length === 20 && common([...a, ...a2], b) === 0,
      `port dolu → çıkış ${blocked.exitCode}, çalışan süreç ${a2.length}/5 verdi; devralmadan sonra eski → ${late.status}, yeni ${b.length} anahtar, ortak ${common([...a, ...a2], b)}`);
    await stop(p1); await stop(p2);
  }

  // ══ J6 ══
  {
    const d = sub("j6"), ks = write(path.join(d, "export.json"), mkKeys(5));
    const p = await start([`--keystore=${ks}`]); const ok = await enc(1);
    fs.rmSync(path.join(d, "kme-issued.journal"), { force: true });
    const bad = await enc(1), st = await status(); await stop(p);
    chk("J6 Günlük çalışırken silinince enc_keys 503 ve yanıtta anahtar yok; /status issued_journal.ok = false",
      ok.status === 200 && bad.status === 503 && !bad.json.keys && (st.status_extension.issued_journal || {}).ok === false, `önce ${ok.status}, sonra ${bad.status}; ${JSON.stringify(st.status_extension.issued_journal)}`);
  }

  // ══ J7 ══
  {
    const d = sub("j7"), ks = write(path.join(d, "export.json"), mkKeys(10)), jf = path.join(d, "kme-issued.journal");
    let p = await start([`--keystore=${ks}`]); const a = await pull(4); await stop(p);
    fs.appendFileSync(jf, "A 17000000");                               // satır sonu yok: çökmüş yazım
    p = await start([`--keystore=${ks}`]); const b = await pull(3); await stop(p);
    p = await start([`--keystore=${ks}`]); const c = await pull(10); await stop(p);
    const good = fs.readFileSync(jf, "latin1"), i = good.indexOf("\nA ") + 1;
    fs.writeFileSync(jf, good.slice(0, i) + "?" + good.slice(i + 1));  // ortadaki bir kayıt bozuldu
    const corrupt = await start([`--keystore=${ks}`]);
    const noDir = await start([`--keystore=${ks}`, `--issued-journal=${path.join(d, "yok", "j")}`]);
    chk("J7 Yarım son satır: 3 açılışta 10 anahtarın her biri bir kez; ortası bozuk ya da oluşturulamayan günlükle sunucu başlamıyor",
      a.length === 4 && b.length === 3 && c.length === 3 && new Set([...a, ...b, ...c]).size === 10 && corrupt.exitCode === 1 && /bozuk/.test(corrupt.log) && noDir.exitCode === 1,
      `verilen ${a.length} + ${b.length} + ${c.length}, farklı ${new Set([...a, ...b, ...c]).size}; bozuk günlük → çıkış ${corrupt.exitCode}, dizin yok → çıkış ${noDir.exitCode}`);
  }

  // ══ J8 ══
  {
    const { KMEKeyStore, KMEError, IssuedJournal } = require("./etsi014_kme_server.js");
    const exp = (keys) => ({ routes: { [ROUTE]: keys.map((k) => ({ ...k })) } });
    const f = new KMEKeyStore(); f.loadFromExport(exp(mkKeys(3)));
    f.journal = { append() { throw new KMEError(503, "disk dolu"); } };
    let code = null; try { f.takeForMaster(ROUTE, 2, null); } catch (e) { code = e.statusCode; }
    const kept = code === 503 && f.availableCount(ROUTE) === 3 && f.deliveredCount === 0 && f.halfOpen.length === 0;

    const file = path.join(sub("j8"), "j"), keys = mkKeys(250);
    const open = () => { const st = new KMEKeyStore({ retiredMax: 100 }), j = new IssuedJournal(file); st.restoreIssued(j.open()); st.journal = j; return st; };
    const st = open(); st.loadFromExport(exp(keys));
    for (let i = 0; i < 250; i++) { const [k] = st.takeForMaster(ROUTE, 1, null); if (i < 240) st.takeForSlave(ROUTE, [k.key_ID]); } // son 10'u yarı-açık
    const before = fs.statSync(file).size; st.journal.compact(st.issuedSnapshot()); const after = fs.statSync(file).size, n = st.journal.entries;
    st.loadFromExport(exp(mkKeys(1).map((k) => ({ ...k, producedAtMs: Date.now() + 1000 })))); st.takeForMaster(ROUTE, 1, null); // sıkıştırmadan sonra da yazılıyor
    const text = fs.readFileSync(file, "latin1"), leak = keys.some((k) => text.includes(k.key) || text.includes(Buffer.from(k.key, "base64").toString("hex")));
    const st2 = open(); st2.loadFromExport(exp(keys)); const again = st2.availableCount(ROUTE);
    chk("J8 Günlük hata verince anahtar havuzda kalıyor; 250 teslimlik günlük 110 kayda sıkışıyor, yeniden yüklenen depo 250'nin hiçbirini almıyor; günlükte anahtar yok",
      kept && n === 110 && after < before / 2 && again === 0 && st2.restoredIssuedCount === 111 && !leak && !st.journal.failed,
      `hata → ${code}, havuz ${f.availableCount(ROUTE)}/3; günlük ${before} → ${after} B (${n} kayıt), yeniden yüklenen ${st2.restoredIssuedCount}, yeniden alınan ${again}, sızan anahtar ${leak}`);
  }

  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
  if (!process.env.KME_SERVER_SCRIPT) fs.writeFileSync(path.join(__dirname, "reports", "kme_restart_reissue.json"), JSON.stringify(out, null, 2));
  for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
  console.log(`\n${out.passed}/${out.total} geçti`);
  return out.passed === out.total ? 0 : 1;
}
const cleanup = () => { for (const p of procs) p.kill("SIGKILL"); fs.rmSync(root, { recursive: true, force: true }); };
main().then((c) => { cleanup(); process.exit(c); }).catch((e) => { console.error(e); cleanup(); process.exit(1); });
