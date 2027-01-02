#!/usr/bin/env node
"use strict";
/**
 * kme_power_loss_test.js — elektrik kesintisinde KME kullanılmış bir anahtarı yeniden vermez mi?
 * ═══════════════════════════════════════════════════════════════════
 * Süreç çökmesinde (SIGKILL) işletim sistemi yazılmış her baytı korur; elektrik kesintisinde yalnız diske İNMİŞ (fsync edilmiş)
 * veri kalır. Bu test kesintiyi kayıttan yeniden kurar (ALICE yöntemi: Pillai ve ark., OSDI 2014):
 *
 *   1) KME yük altında strace ile koşar: her dosya yazımı, fsync/fdatasync, yeniden adlandırma, silme ve istemciye giden her
 *      yanıt (yanıttaki anahtar baytları) zaman sırasıyla kaydedilir. Keystore + gelen kutusu + küçük --retired-max (gelen kutusu
 *      günlüğü parça değiştirir) + sık keystore temizliği (--keystore-scrub-ms 100) + --retired-state birlikte açıktır.
 *   2) Seçilen her kesme anı için diskin olası durumları kurulur: fsync edilmiş veri kesin vardır; edilmemiş veri yoktur ("en az"),
 *      tamamı vardır ("en çok") ya da 4 KiB'lık bloklar rastgele eski/yeni ve dosya sonu rastgele kesik ya da sıfırlarla dolu
 *      ("yırtık"). Dizin işlemleri (oluşturma, ad değiştirme, silme) dizin fsync edilene kadar sırayla ya hiç ya kısmen uygulanır.
 *   3) Her durumda yeni bir KME açılır, üreticinin kesintiye kadar bıraktığı bütün gelen kutusu dosyaları yeniden bırakılır ve
 *      havuz boşaltılır.
 *
 *   P1 Hiçbir durumda, kesintiden önce bir yanıtta istemciye çıkmış bir anahtar yeni KME tarafından master'a yeniden verilmiyor.
 *      Açılmayı reddeden durumlar (fail-closed) ayrıca sayılır; çift teslim değildir.
 *   P2 Kayıt modeli doğru: son anın "en çok" durumu, koşunun gerçekte diskte bıraktığı dosyalarla bayt bayt aynı.
 *   P0 Kayıt yeterli: anahtarlar hem keystore'dan hem gelen kutusundan çıktı, gelen kutusu günlüğü parça değiştirdi, keystore temizlendi.
 *   P3 Sıra: her yanıttan önce, içindeki anahtarların günlük satırları fsync ile diske inmiş (kayıttan doğrudan).
 * Sınır: dosya sistemi ve diskin fsync'e uyduğu varsayılır (fsync'e rağmen veri kaybeden donanım sınanmaz); dizin işlemleri
 * günlüklü dosya sistemlerinde olduğu gibi sırayla kalıcı sayılır. Gereken: strace (CI kurar). Port 9490–9499.
 */
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http"), crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");
const SRC = process.env.KME_SERVER_SCRIPT || path.join(__dirname, "etsi014_kme_server.js"), ROUTE = "ANK-IST", PORT = 9490;
const out = { generatedAt: new Date().toISOString(), checks: [] }, chk = (name, ok, detail) => out.checks.push({ name, ok: !!ok, detail });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), procs = new Set();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kme-power-"));
process.on("exit", () => { for (const p of procs) try { p.kill("SIGKILL"); } catch (_) { /* bitti */ } fs.rmSync(TMP, { recursive: true, force: true }); });
const finish = () => {
  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
  if (!process.env.KME_SERVER_SCRIPT) fs.writeFileSync(path.join(__dirname, "reports", "kme_power_loss.json"), JSON.stringify(out, null, 2));
  for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
  console.log(`\n${out.passed}/${out.total} geçti`); process.exit(out.passed === out.total ? 0 : 1);
};
if (spawnSync("strace", ["-V"]).status !== 0) { chk("strace bulunamadı — bu test onu gerektirir (apt-get install strace)", false, "kurulu değil"); finish(); }

const mkKeys = (n, t0) => Array.from({ length: n }, (_, i) => ({ key_ID: crypto.randomUUID(), key: crypto.randomBytes(32).toString("base64"), sizeBits: 256, blockIndex: i + 1, ...(t0 != null ? { producedAtMs: t0 + i } : {}) }));
const call = (port, method, p, sae, body, agent) => new Promise((ok) => {
  const q = http.request({ host: "127.0.0.1", port, method, path: p, agent: agent || false, timeout: 8000, headers: { "X-SAE-ID": sae, Authorization: "Bearer demo-token" } }, (r) => {
    let s = ""; r.on("data", (c) => { s += c; }); r.on("end", () => { let j = null; try { j = JSON.parse(s); } catch (_) { /* ham */ } ok({ status: r.statusCode, json: j }); }); r.on("error", () => ok({ status: 0 }));
  });
  q.on("error", () => ok({ status: 0 })); q.on("timeout", () => q.destroy()); q.end(body ? JSON.stringify(body) : undefined);
});
const ENC = "/api/v1/keys/SAE-IST/enc_keys", DEC = "/api/v1/keys/SAE-ANK/dec_keys";
const flags = (d, port) => [`--port=${port}`, `--keystore=${d}/ks/export.json`, `--keystore-inbox=${d}/inbox`, "--retired-max=100", "--keystore-scrub-ms=100", `--retired-state=${d}/retired.json`];
async function waitUp(p) { for (let i = 0; i < 300 && !gone(p) && !/dinliyor/.test(p.log); i++) await sleep(20); return /dinliyor/.test(p.log) && !gone(p); }
function launch(argv, opts = {}) { const p = spawn(argv[0], argv.slice(1), { stdio: ["ignore", "pipe", "pipe"], ...opts }); p.log = ""; p.stdout.on("data", (x) => { p.log += x; }); p.stderr.on("data", (x) => { p.log += x; }); procs.add(p); p.on("exit", () => procs.delete(p)); return p; }
const gone = (p) => p.exitCode !== null || p.signalCode !== null; // sinyalle ölen sürecin exitCode'u null kalır
const stop = (p) => new Promise((r) => { if (gone(p)) return r(); p.on("exit", r); p.kill("SIGKILL"); });

// ══ 1) Kayıtlı koşu ══
async function recordedRun() {
  const D = path.join(TMP, "run"); fs.mkdirSync(path.join(D, "ks"), { recursive: true }); fs.mkdirSync(path.join(D, "inbox"));
  const ksKeys = mkKeys(400); fs.writeFileSync(path.join(D, "ks", "export.json"), JSON.stringify({ routes: { [ROUTE]: ksKeys } }), { mode: 0o600 });
  const initial = snapshotDir(D), LOG = path.join(TMP, "strace.log");
  const p = launch(["strace", "-f", "-qq", "-ttt", "-xx", "-y", "-s", "8388608", "-o", LOG, "-e", "trace=openat,close,write,pwrite64,writev,fsync,fdatasync,rename,renameat,renameat2,unlink,unlinkat,ftruncate,truncate,link,linkat,mkdir,mkdirat",
    process.execPath, SRC, ...flags(D, PORT)]);
  if (!(await waitUp(p))) throw new Error("kayıtlı KME açılmadı: " + p.log.slice(-400));
  const drops = []; let stopAll = false, dn = 0;
  const producer = (async () => { while (!stopAll) { const keys = mkKeys(40, Date.now()), name = `d${String(dn).padStart(4, "0")}.json`, tmp = path.join(D, `.${name}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify({ routes: { [ROUTE]: keys } }), { mode: 0o600 }); fs.renameSync(tmp, path.join(D, "inbox", name)); drops.push({ t: Date.now() / 1000, name, keys }); dn++; await sleep(120); } })();
  const agent = new http.Agent({ keepAlive: true, maxSockets: 8 });
  const workers = Array.from({ length: 4 }, async (_, w) => { let i = 0; while (!stopAll) { const e = await call(PORT, "POST", ENC, "SAE-ANK", { number: 1 + (i % 3) }, agent); i++;
    if (e.status === 200 && (i + w) % 5 !== 0) await call(PORT, "POST", DEC, "SAE-IST", { key_IDs: e.json.keys.map((k) => ({ key_ID: k.key_ID })) }, agent); else if (e.status !== 200) await sleep(20); } });
  await sleep(4500); if (process.env.POWER_VERBOSE) console.error("yük bitti");
  // strace'i öldürmek izlenen süreci öldürmez (ayrılır ve sürer): önce KME'nin kendisi, kesinti gibi SIGKILL ile
  const kmePid = +fs.readFileSync(LOG, "latin1").split("\n", 1)[0].split(/\s+/)[0];
  try { process.kill(kmePid, "SIGKILL"); } catch (_) { /* bitti */ }
  for (let i = 0; i < 100; i++) { try { process.kill(kmePid, 0); await sleep(20); } catch (_) { break; } }
  await stop(p); stopAll = true; await Promise.all([producer, ...workers]); agent.destroy();
  return { D, LOG, initial, drops, ksKeys, final: snapshotDir(D) };
}
function snapshotDir(D) { const m = new Map(); const walk = (dir) => { for (const n of fs.readdirSync(dir)) { const f = path.join(dir, n), st = fs.statSync(f); if (st.isDirectory()) { m.set(f, null); walk(f); } else m.set(f, fs.readFileSync(f)); } }; walk(D); return m; }

// ══ 2) Kaydı ayrıştır ══
const hex = (s) => Buffer.from(s.replace(/\\x([0-9a-f]{2})/g, "$1"), "hex");
function parseLog(LOG) {
  const lines = fs.readFileSync(LOG, "latin1").split("\n"), pend = new Map(), ev = [];
  for (const line of lines) {
    const m = /^(\d+)\s+(\d+\.\d+)\s+(.*)$/.exec(line); if (!m) continue;
    const [, pid, ts, body] = m;
    if (body.startsWith("+++") || body.startsWith("---")) continue;
    let call = null;
    const un = /^(\w+)\((.*) <unfinished \.\.\.>$/.exec(body);
    if (un) { pend.set(pid, { name: un[1], args: un[2], t0: +ts }); ev.push({ kind: "start", name: un[1], args: un[2], t: +ts, pid }); continue; }
    const rs = /^<\.\.\. (\w+) resumed>(.*)\)\s+= (.*)$/.exec(body);
    if (rs) { const p0 = pend.get(pid); pend.delete(pid); if (!p0) continue; call = { name: rs[1], args: p0.args + rs[2], ret: rs[3], t0: p0.t0, t: +ts }; }
    else { const c = /^(\w+)\((.*)\)\s+= (.*)$/.exec(body); if (!c) continue; call = { name: c[1], args: c[2], ret: c[3], t0: +ts, t: +ts }; ev.push({ kind: "start", name: c[1], args: c[2], t: +ts, pid }); }
    ev.push({ kind: "done", ...call, pid });
  }
  return ev;
}
const fdOf = (a) => { const m = /^(\d+)<([^>]*)>/.exec(a); return m ? { fd: +m[1], path: m[2].includes("\\x") ? hex(m[2]).toString("latin1") : m[2] } : null; }; // -xx yol etiketlerini de onaltılık yazar
const strs = (a) => [...a.matchAll(/"((?:\\x[0-9a-f]{2})*)"/g)].map((x) => hex(x[1]));

// ══ 3) Dosya sistemi modeli ══
/**
 * Olayları sırayla uygular. Her dosya (inode) için: vol = şu anki içerik, dur = son fsync'teki içerik. Dizin işlemleri: volPaths
 * (yol → inode) hemen, durPaths dizin fsync'iyle. Her "kesme noktası" için o anki modeli kopyalar; teslimler: yanıtın BAŞLADIĞI an.
 */
function replay(ev, initial, D, drops) {
  let nextIno = 1; const nodes = new Map(); const inode = (buf) => { const n = { id: nextIno++, vol: Buffer.from(buf), dur: Buffer.from(buf) }; nodes.set(n.id, n); return n; };
  const vol = new Map(), dur = new Map(), dirs = new Set([D]), pendingDir = [];
  for (const [p, buf] of initial) { if (buf === null) dirs.add(p); else { const n = inode(buf); vol.set(p, n); dur.set(p, n.id); } } // vol: yol → inode, dur: yol → inode kimliği
  const fds = new Map(), pos = new Map();
  const delivered = new Map(), points = []; let di = 0, syncViolations = 0, checkedResponses = 0;
  const journaled = new Set(); // günlükte diske inmiş key_ID'ler
  const durIds = (n) => { const s = n.dur.toString("latin1"); for (const m of s.matchAll(/\["M","([0-9a-f-]{36})"/g)) journaled.add(m[1]); };
  // Yalnız içeriği değişen inode'lar kopyalanır (önceki anlık görüntüyle aynı Buffer paylaşılır)
  const snap = (label, t) => { const used = new Set([...vol.values()].map((n) => n.id)); for (const id of dur.values()) used.add(id); for (const x of pendingDir) if (x.node) used.add(x.node.id);
    points.push({ label, t, nodes: new Map([...used].map((id) => { const n = nodes.get(id); return [id, { vol: n.vol, dur: n.dur }]; })), dur: new Map(dur),
    pendingDir: pendingDir.map((x) => ({ ...x })), delivered: new Set(delivered.keys()), dropsUpTo: drops.filter((d) => d.t <= t).length }); };
  const dropUntil = (t) => { while (di < drops.length && drops[di].t <= t) { const d = drops[di++], f = path.join(D, "inbox", d.name), n = inode(Buffer.from(JSON.stringify({ routes: { [ROUTE]: d.keys } }))); vol.set(f, n); dur.set(f, n.id); } };
  const under = (p) => p.startsWith(D + "/") || p === D;
  for (const e of ev) {
    dropUntil(e.t);
    if (e.kind === "start") {
      if (e.name === "write" || e.name === "writev") {
        const f = fdOf(e.args);
        if (f && /^(TCP|UNIX|socket):/.test(f.path)) { // istemciye giden yanıt: kesmeden hemen ÖNCESİ bir nokta
          const data = Buffer.concat(strs(e.args)).toString("latin1"), keys = [...data.matchAll(/"key_ID":"([0-9a-f-]{36})","key":"([A-Za-z0-9+/]{43}=)"/g)];
          if (keys.length) {
            snap("yanıttan hemen önce", e.t - 1e-7);
            const n = [...vol.values()]; for (const x of n) durIds(x);
            checkedResponses++; if (keys.some((k) => !journaled.has(k[1]))) syncViolations++;
            for (const k of keys) delivered.set(k[2], k[1]);
          }
        }
      }
      continue;
    }
    if (/^-1 /.test(e.ret)) continue;
    const n = e.name;
    if (n === "openat") {
      const s = strs(e.args)[0].toString("latin1"), full = s.startsWith("/") ? s : null, r = fdOf(e.ret); if (!r) continue;
      const p = full || r.path; if (!under(p)) continue;
      if (/O_DIRECTORY/.test(e.args) || dirs.has(p)) { fds.set(r.fd, { dir: p }); continue; }
      let node = vol.get(p);
      if (!node) { node = inode(Buffer.alloc(0)); node.dur = Buffer.alloc(0); vol.set(p, node); pendingDir.push({ op: "create", p, id: node.id, node, dir: path.dirname(p) }); }
      if (/O_TRUNC/.test(e.args)) node.vol = Buffer.alloc(0);
      fds.set(r.fd, { node, append: /O_APPEND/.test(e.args), path: p }); pos.set(r.fd, 0);
    } else if (n === "close") { const f = fdOf(e.args); if (f) { fds.delete(f.fd); pos.delete(f.fd); } }
    else if (n === "write" || n === "pwrite64") {
      const f = fdOf(e.args); const h = f && fds.get(f.fd); if (!h || !h.node) continue;
      const data = strs(e.args)[0], len = parseInt(e.ret, 10), buf = data.subarray(0, len);
      let off = n === "pwrite64" ? parseInt(e.args.split(", ").pop(), 10) : h.append ? h.node.vol.length : pos.get(f.fd);
      const end = off + buf.length, next = Buffer.alloc(Math.max(end, h.node.vol.length)); h.node.vol.copy(next); buf.copy(next, off); h.node.vol = next;
      if (n === "write" && !h.append) pos.set(f.fd, end);
    } else if (n === "ftruncate") { const f = fdOf(e.args), h = f && fds.get(f.fd); if (h && h.node) h.node.vol = h.node.vol.subarray(0, parseInt(e.args.split(", ").pop(), 10)); }
    else if (n === "truncate") { const p = strs(e.args)[0].toString("latin1"), node = vol.get(p); if (node) node.vol = node.vol.subarray(0, parseInt(e.args.split(", ").pop(), 10)); }
    else if (n === "fsync" || n === "fdatasync") {
      const f = fdOf(e.args), h = f && fds.get(f.fd); if (!h) continue;
      if (h.dir) { // dizin fsync'i: o dizindeki bekleyen işlemler kalıcı
        for (let i = 0; i < pendingDir.length;) { const x = pendingDir[i]; if (x.dir === h.dir || x.dir2 === h.dir) { applyDir(dur, x); pendingDir.splice(i, 1); } else i++; }
        snap("dizin fsync'inden sonra", e.t);
      } else { h.node.dur = Buffer.from(h.node.vol); snap("fsync'ten sonra", e.t); }
    } else if (n === "rename" || n === "renameat" || n === "renameat2") {
      const [a, b] = strs(e.args).map((x) => x.toString("latin1")); if (!under(a) && !under(b)) continue;
      const node = vol.get(a); if (!node) continue; vol.set(b, node); vol.delete(a);
      pendingDir.push({ op: "rename", a, b, node, dir: path.dirname(a), dir2: path.dirname(b) }); snap("ad değiştirmeden sonra", e.t);
    } else if (n === "unlink" || n === "unlinkat") {
      const p = strs(e.args)[0].toString("latin1"); if (!under(p)) continue; vol.delete(p); pendingDir.push({ op: "unlink", p, dir: path.dirname(p) });
    }
  }
  snap("son", Infinity);
  return { points, delivered, syncViolations, checkedResponses };
}
function applyDir(m, x) { if (x.op === "create") { if (!m.has(x.p)) m.set(x.p, x.node.id); } else if (x.op === "rename") { const id = m.get(x.a) ?? x.node.id; m.set(x.b, id); m.delete(x.a); } else m.delete(x.p); }

/** Bir kesme noktası + varyant → diskteki dosyalar (yol → Buffer). */
function crashState(pt, variant, rng) {
  const paths = new Map(pt.dur), ids = pt.nodes;
  const k = variant === "en az" ? 0 : variant === "en çok" ? pt.pendingDir.length : Math.floor(rng() * (pt.pendingDir.length + 1));
  for (let i = 0; i < k; i++) { const x = pt.pendingDir[i]; applyDir(paths, { ...x, node: { id: x.node ? x.node.id : null } }); }
  const files = new Map();
  for (const [p, id] of paths) {
    const n = ids.get(id); if (!n) continue;
    let buf;
    if (variant === "en az") buf = n.dur; else if (variant === "en çok") buf = n.vol;
    else { // 4 KiB bloklar eski/yeni; uzunluk eski ile yeni arasında rastgele; fazladan kısım kimi zaman sıfır
      const len = n.dur.length === n.vol.length ? n.vol.length : Math.round(n.dur.length + rng() * (n.vol.length - n.dur.length));
      buf = Buffer.alloc(len); const zero = rng() < 0.3;
      for (let o = 0; o < len; o += 4096) { const src = rng() < 0.5 ? n.dur : n.vol, e2 = Math.min(len, o + 4096); if ((zero && o >= n.dur.length) || o >= src.length) continue; src.copy(buf, o, o, Math.min(e2, src.length)); }
    }
    files.set(p, buf);
  }
  return files;
}

// ══ 4) Her durumda yeni KME ══
async function recoverAndDrain(files, D, R, port, pt, drops) {
  fs.mkdirSync(path.join(R, "ks"), { recursive: true }); fs.mkdirSync(path.join(R, "inbox"), { recursive: true });
  for (const [p, buf] of files) { const q = path.join(R, path.relative(D, p)); fs.mkdirSync(path.dirname(q), { recursive: true }); fs.writeFileSync(q, buf); }
  const p = launch([process.execPath, SRC, ...flags(R, port)]);
  if (!(await waitUp(p))) { await stop(p); return { refused: true, reason: (p.log.match(/^\w*Error: [^\n]*/m) || [p.log.slice(-120)])[0].slice(0, 140) }; }
  for (const d of drops.slice(0, pt.dropsUpTo)) { const tmp = path.join(R, `.${d.name}.tmp`); fs.writeFileSync(tmp, JSON.stringify({ routes: { [ROUTE]: d.keys } })); fs.renameSync(tmp, path.join(R, "inbox", `re-${d.name}`)); }
  for (let i = 0; i < 100 && fs.readdirSync(path.join(R, "inbox")).some((n) => n.endsWith(".json")); i++) await sleep(50);
  const issued = [];
  for (let i = 0; i < 400; i++) { const e = await call(port, "POST", ENC, "SAE-ANK", { number: 128 }); if (e.status !== 200) break; for (const k of e.json.keys) issued.push(k.key); }
  await stop(p); return { refused: false, issued };
}

(async () => {
  const T0 = Date.now(), note = (m) => { if (process.env.POWER_VERBOSE) console.error(`[${((Date.now() - T0) / 1000).toFixed(1)} s] ${m}`); };
  const run = await recordedRun(); note("kayıt bitti"); const ev = parseLog(run.LOG); note(`${ev.length} olay`); const rp = replay(ev, run.initial, run.D, run.drops); note(`${rp.points.length} nokta`);
  // P2: son "en çok" durumu = gerçek disk
  const last = crashState(rp.points.at(-1), "en çok", null); let same = 0, diff = [];
  for (const [p, buf] of run.final) { if (buf === null) continue; const m = last.get(p); if (m && m.equals(buf)) same++; else if (!/\.lock$/.test(p)) diff.push(path.relative(run.D, p)); }
  for (const p of last.keys()) if (!run.final.has(p)) diff.push(`+${path.relative(run.D, p)}`);
  const fileCount = [...run.final.values()].filter((b) => b !== null).length;
  chk("P2 Kayıt modeli doğru: son anın en-çok durumu, koşunun diskte bıraktığı dosyalarla bayt bayt aynı (kilit dosyası hariç)", diff.length === 0 && same >= 3, `${same}/${fileCount} dosya aynı${diff.length ? `; farklı: ${diff.slice(0, 5).join(", ")}` : ""}`);
  // Kaydın kapsamı: gelen kutusu anahtarları da teslim edildi, gelen kutusu günlüğü parça değiştirdi, keystore temizlendi
  const ksSet = new Set(run.ksKeys.map((k) => k.key)), fromInbox = [...rp.delivered.keys()].filter((k) => !ksSet.has(k)).length, fromKs = rp.delivered.size - fromInbox;
  const renames = ev.filter((e) => e.kind === "done" && /^rename/.test(e.name)).map((e) => strs(e.args).map((x) => x.toString("latin1")));
  const rot = renames.filter(([a, b]) => /inbox\.kme-issued\.journal$/.test(a) && /\.journal\.1$/.test(b)).length, scr = renames.filter(([a, b]) => /scrub\.tmp$/.test(a) && /export\.json$/.test(b)).length;
  chk("P0 Kayıt yeterli: keystore'dan ve gelen kutusundan anahtar teslim edildi, gelen kutusu günlüğü parça değiştirdi, keystore dosyası yeniden yazıldı", fromKs > 200 && fromInbox > 200 && rot >= 2 && scr >= 1,
    `teslim: keystore ${fromKs}, gelen kutusu ${fromInbox}; günlük parça değişimi ${rot}, keystore yeniden yazımı ${scr}`);
  chk("P3 Her yanıttan önce içindeki anahtarların günlük satırları fsync ile diske inmiş", rp.checkedResponses > 100 && rp.syncViolations === 0, `${rp.checkedResponses} anahtarlı yanıt, günlüğü diske inmemiş olan ${rp.syncViolations}`);
  // P1: kesme noktaları
  const pts = rp.points, pick = new Set(); const want = 44;
  for (let i = 0; i < want; i++) pick.add(Math.floor((i + 0.5) * pts.length / want));
  pts.forEach((p, i) => { if (p.label === "ad değiştirmeden sonra" && pick.size < want + 16 && i % 3 === 0) pick.add(i); });
  const jobs = []; let jn = 0;
  for (const i of [...pick].sort((a, b) => a - b)) for (const v of ["en az", "en çok", "yırtık"]) jobs.push({ i, v, seed: 9000 + jn++ });
  const res = []; let next = 0;
  await Promise.all(Array.from({ length: 4 }, async (_, w) => { while (next < jobs.length) { const j = jobs[next++], pt = pts[j.i], rng = mulberry(j.seed);
    const R = path.join(TMP, `r${j.seed}`), r = await recoverAndDrain(crashState(pt, j.v, rng), run.D, R, PORT + 1 + w, pt, run.drops);
    const reused = r.refused ? 0 : r.issued.filter((k) => pt.delivered.has(k)).length; res.push({ ...j, label: pt.label, refused: r.refused, reason: r.reason, reused, issued: r.issued ? r.issued.length : 0, deliveredBefore: pt.delivered.size });
    fs.rmSync(R, { recursive: true, force: true }); note(`durum ${res.length}/${jobs.length}${r.refused ? " ret" : ""}`); } }));
  const bad = res.filter((r) => r.reused > 0), refused = res.filter((r) => r.refused), byV = (v) => res.filter((r) => r.v === v);
  out.cases = res;
  chk("P1 Kesintiden önce istemciye çıkmış hiçbir anahtar yeni KME tarafından yeniden verilmiyor", res.length >= 120 && bad.length === 0 && res.some((r) => r.deliveredBefore > 500),
    `${res.length} kesinti durumu (${pick.size} an × en az/en çok/yırtık), kayıtta ${run.drops.length} gelen kutusu dosyası ve ${rp.delivered.size} teslim edilmiş anahtar; yeni KME'lerin verdiği ${res.reduce((s, r) => s + r.issued, 0)} anahtardan kesintiden önce çıkmış olan ${bad.reduce((s, r) => s + r.reused, 0)}` +
    `${bad.length ? ` (örnek: ${bad[0].label}, ${bad[0].v})` : ""}; açılmayı reddeden (fail-closed) ${refused.length}: ${["en az", "en çok", "yırtık"].map((v) => `${v} ${byV(v).filter((r) => r.refused).length}/${byV(v).length}`).join(", ")}` +
    `${refused.length ? ` — neden: ${[...new Set(refused.map((r) => r.reason))].slice(0, 2).join(" | ")}` : ""}`);
  finish();
})().catch((e) => { console.error(e); chk("test koşamadı", false, String(e.stack || e).slice(0, 300)); finish(); });
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
