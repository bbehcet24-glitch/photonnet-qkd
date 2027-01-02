#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * bench_kme.js — ETSI GS QKD 014 KME'nin ölçümü: gerçek süreç, gerçek mTLS (127.0.0.1), geçici PKI (pki_tools/).
 *   latency   enc_keys / dec_keys gecikmesi (p50/p95/p99): kapalı döngü (1, 16, 64 eşzamanlı) ve sabit hızlı açık döngü (60 s)
 *   handshake mTLS el sıkışma maliyeti: tam, sürdürülen (resumption), sıcak bağlantı; RSA-4096 ve ECDSA P-256; OCSP soğuk/sıcak
 *   pool      gecikmenin havuz boyuyla ölçeklenmesi, --key-max-age-s ile ve onsuz
 *   rotation  istemci ve sunucu sertifikası yenilenirken hata, kilitlenme ve anahtar kaybı
 *   scenarios pki_tools/cert_rotation_revocation_scenarios.js (S1–S6, CRL + OCSP) sonuçları
 *   atomic    stok bitimi, aynı key_ID yarışı, kapasite, emekli (retired) sınırı, yarıda kesilen istekler: anahtar korunumu
 * Kullanım: node bb84/tools/bench_kme.js [--part=latency,handshake,pool,rotation,scenarios,atomic]   (boş makinede çalıştırın)
 * Çıktı: bb84/reports/bench_kme.json (parça parça güncellenir). Yük üreticisi ayrı süreçtir. Anahtarlar crypto.randomBytes'tır, QKD çıktısı değildir.
 */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), https = require("https"), tls = require("tls"), crypto = require("crypto");
const { spawn, fork, execFileSync } = require("child_process");
const BB = path.resolve(__dirname, ".."), TOOLS = path.join(BB, "pki_tools"), REPORT = path.join(BB, "reports", "bench_kme.json");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Number(process.hrtime.bigint()) / 1e6;
const q = (s, p) => s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]; // en yakın sıra
const dist = (a) => { const s = Float64Array.from(a).sort(); return { n: s.length, p50: q(s, 0.5), p95: q(s, 0.95), p99: q(s, 0.99), max: s[s.length - 1], mean: a.reduce((x, y) => x + y, 0) / a.length }; };
const cred = (dir, cn) => ({ cert: fs.readFileSync(path.join(dir, `${cn}-cert.pem`)), key: fs.readFileSync(path.join(dir, `${cn}-key.pem`)) });

/** Tek istek. t: isteğin başlangıcından yanıtın sonuna (ms); hs: secureConnect'e kadar. */
function call(port, who, ca, method, p, body, agent, extra = {}) {
  return new Promise((resolve) => {
    const t0 = now(), data = body ? JSON.stringify(body) : null; let hs = null, reused = null, done = false;
    const fin = (r) => { if (!done) { done = true; resolve({ t: now() - t0, hs, reused, ...r }); } };
    const req = https.request({ host: "127.0.0.1", servername: "localhost", port, method, path: p, ca, ...who, agent, ...extra, headers: data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {} }, (res) => {
      let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => { let j = null; try { j = JSON.parse(b); } catch (_) { /* ham */ } fin({ status: res.statusCode, json: j }); }); res.on("error", (e) => fin({ status: 0, err: e.code || e.message }));
    });
    req.on("socket", (s) => { if (s.connecting || !s._bench) s.once("secureConnect", () => { s._bench = true; hs = now() - t0; reused = s.isSessionReused(); }); });
    req.on("error", (e) => fin({ status: 0, err: e.code || e.message }));
    req.setTimeout(20000, () => req.destroy(Object.assign(new Error("timeout"), { code: "TIMEOUT" })));
    if (data) req.write(data); req.end();
  });
}
const ENC = "/api/v1/keys/SAE-ANK/enc_keys", DEC = "/api/v1/keys/SAE-MASTER/dec_keys", STATUS = "/api/v1/keys/SAE-ANK/status";

// ══ yük üreticisi (ayrı süreç) ══
if (process.argv[2] === "--load") {
  process.once("message", async (c) => {
    const ca = fs.readFileSync(c.ca), M = cred(c.dir, "SAE-MASTER"), S = cred(c.dir, "SAE-ANK");
    const aM = new https.Agent({ keepAlive: true, maxSockets: c.sockets || c.c }), aS = new https.Agent({ keepAlive: true, maxSockets: c.sockets || c.c });
    const enc = [], dec = [], sched = [], errs = {}; let mismatch = 0;
    const bad = (r) => { const k = r.err || `HTTP ${r.status}`; errs[k] = (errs[k] || 0) + 1; };
    const pair = async (rec, tSched) => {
      const e = await call(c.port, M, ca, "POST", ENC, { number: 1 }, aM); if (e.status !== 200) return bad(e);
      const k = e.json.keys[0], d = await call(c.port, S, ca, "POST", DEC, { key_IDs: [{ key_ID: k.key_ID }] }, aS); if (d.status !== 200) return bad(d);
      if (d.json.keys[0].key !== k.key) mismatch++;
      if (rec) { enc.push(e.t); dec.push(d.t); if (tSched != null) sched.push(now() - tSched); }
    };
    await Promise.all(Array.from({ length: c.c }, async () => { for (let i = 0; i < Math.ceil(300 / c.c); i++) await pair(false); })); // ısınma
    process.send({ warm: true }); await new Promise((r) => process.once("message", r));
    const t0 = now();
    if (c.rate) { // açık döngü: varışlar sabit aralıklı; gecikme PLANLANAN andan ölçülür (yavaşlayan sunucu ölçümü gizleyemez)
      const N = Math.round(c.rate * c.seconds), all = []; let i = 0;
      while (i < N) { const due = t0 + i * 1000 / c.rate, w = due - now(); if (w > 1) { await sleep(w - 0.5); continue; } all.push(pair(true, due)); i++; if (w <= 0 && i % 16 === 0) await new Promise(setImmediate); }
      await Promise.all(all);
    } else await Promise.all(Array.from({ length: c.c }, async () => { for (let i = 0; i < Math.ceil(c.n / c.c); i++) await pair(true); }));
    process.send({ enc, dec, sched, errs, mismatch, ms: now() - t0 }, () => process.exit(0));
  });
  return;
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "bench-kme-")), PKI = path.join(TMP, "pki"), RSA = path.join(PKI, "rsa"), EC = path.join(PKI, "ec"), CA = path.join(PKI, "ca-cert.pem");
const sh = (f, a) => execFileSync(path.join(TOOLS, f), a, { stdio: "pipe" }).toString(), ssl = (a) => execFileSync("openssl", a, { stdio: "pipe" });
let procs = [];
process.on("exit", () => { for (const p of procs) try { p.kill("SIGKILL"); } catch (_) { /* bitti */ } fs.rmSync(TMP, { recursive: true, force: true }); });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(130)); // "exit" temizliği alt süreçleri kapatır
function setupPki() {
  sh("ca_init.sh", [PKI]);
  for (const [role, cn] of [["server", "localhost"], ["client", "SAE-MASTER"], ["client", "SAE-ANK"]]) {
    sh("issue_cert.sh", [RSA, role, cn]); sh("sign_csr.sh", [PKI, path.join(RSA, `${cn}.csr`), role, "7"]);
    fs.mkdirSync(EC, { recursive: true }); const k = path.join(EC, `${cn}-key.pem`), csr = path.join(EC, `${cn}.csr`);
    ssl(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", k]); ssl(["req", "-new", "-key", k, "-subj", `/C=TR/O=PhotonNet Quantum Network/CN=${cn}`, "-out", csr]); sh("sign_csr.sh", [PKI, csr, role, "7"]);
  }
}
const ROUTE = "ANK-MASTER", keys = (n, x = {}) => ({ routes: { [ROUTE]: Array.from({ length: n }, (_, i) => ({ key_ID: crypto.randomUUID(), key: crypto.randomBytes(32).toString("base64"), sizeBits: 256, blockIndex: i + 1, ...x })) } });
const store = (n, x) => { const f = path.join(TMP, `ks-${crypto.randomUUID()}.json`); fs.writeFileSync(f, JSON.stringify(keys(n, x)), { mode: 0o600 }); return f; };
let nextPort = 9700;
async function kme(o = {}) {
  const port = o.port || nextPort++, dir = o.dir || RSA, a = [path.join(BB, "etsi014_kme_server.js"), `--port=${port}`, `--cert=${dir}/localhost-cert.pem`, `--key=${dir}/localhost-key.pem`, `--ca=${CA}`, ...(o.keystore ? [`--keystore=${o.keystore}`] : []), ...(o.args || [])];
  const p = spawn(process.execPath, a, { stdio: ["ignore", "pipe", "pipe"] }); let log = ""; p.stdout.on("data", (d) => (log += d)); p.stderr.on("data", (d) => (log += d)); procs.push(p);
  const t0 = now(); while (!/dinliyor/.test(log)) { if (p.exitCode != null || now() - t0 > 30000) throw new Error("KME açılmadı: " + log.slice(-400)); await sleep(5); }
  const ca = fs.readFileSync(CA), C = { M: cred(dir, "SAE-MASTER"), S: cred(dir, "SAE-ANK") }, ag = { M: new https.Agent({ keepAlive: true, maxSockets: 256 }), S: new https.Agent({ keepAlive: true, maxSockets: 256 }) };
  const stat = () => { const s = fs.readFileSync(`/proc/${p.pid}/stat`, "utf8").split(") ")[1].split(" "); return (Number(s[11]) + Number(s[12])) * 10; }; // ms (USER_HZ 100)
  const rss = () => Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${p.pid}/status`, "utf8"))[1]) / 1024;
  return { port, p, dir, ca, C, cpu: stat, rss, log: () => log, m: (method, pth, b) => call(port, C.M, ca, method, pth, b, ag.M), s: (method, pth, b) => call(port, C.S, ca, method, pth, b, ag.S),
    status: async () => (await call(port, C.M, ca, "GET", STATUS, null, ag.M)).json, stop: (sig = "SIGTERM") => new Promise((r) => { ag.M.destroy(); ag.S.destroy(); if (p.exitCode != null) return r(); p.on("exit", r); p.kill(sig); }) };
}
/** Yükü `procsN` ayrı süreçte koşar; ısınma bitince KME'nin CPU'su sıfırlanır. */
async function load(k, cfg, procsN = 1) {
  const ch = Array.from({ length: procsN }, () => fork(__filename, ["--load"])); procs.push(...ch);
  let finished = false; ch.forEach((c) => c.on("exit", (code) => { if (code && !finished) { console.error(`yük süreci çöktü (çıkış ${code})`); process.exit(1); } }));
  const once = (c) => new Promise((r) => c.once("message", r)); const warm = ch.map(once);
  ch.forEach((c) => c.send({ port: k.port, dir: k.dir, ca: CA, ...cfg })); await Promise.all(warm);
  const res = ch.map(once), c0 = k.cpu(), t0 = now(); ch.forEach((c) => c.send({ go: 1 }));
  const r = await Promise.all(res), ms = now() - t0; finished = true; const cat = (f) => r.flatMap((x) => x[f]), errs = {}; for (const x of r) for (const [e, n] of Object.entries(x.errs)) errs[e] = (errs[e] || 0) + n;
  const enc = cat("enc"), dec = cat("dec");
  return { enc: dist(enc), dec: dist(dec), ...(cfg.rate ? { pairFromSchedule: dist(cat("sched")) } : {}), pairs: enc.length, pairsPerS: enc.length / ms * 1000, kmeCpuPct: 100 * (k.cpu() - c0) / ms, kmeCpuMsPerPair: (k.cpu() - c0) / enc.length, errors: errs, mismatch: r.reduce((s, x) => s + x.mismatch, 0) };
}

const PARTS = {
  async latency() {
    const out = { closed: [] }, k = await kme({ keystore: store(100000, { producedAtMs: Date.now() }) });
    for (const [c, n, P] of [[1, 4000, 1], [16, 8000, 1], [64, 12000, 2]]) { const runs = []; for (let i = 0; i < 3; i++) runs.push(await load(k, { c: c / P, n: n / P }, P)); out.closed.push({ c, processes: P, runs }); }
    const cap = Math.max(...out.closed.flatMap((x) => x.runs.map((r) => r.pairsPerS))), rate = Math.round(cap / 2 / 10) * 10; await k.stop();
    // açık döngü üç durumda: bağlantılar baştan açık (60 s, tavanın yarısı); aynı hızda yeni bağlantı açılabiliyor (takılma → el sıkışma yığılması); düşük hız
    out.open = [];
    for (const [name, c, sockets, r8, seconds] of [["32 warm connections", 32, 32, rate, 60], ["8 warm, up to 128 opened on demand", 8, 128, rate, 20], ["32 warm connections, low rate", 32, 32, 1000, 20]]) {
      const k2 = await kme({ keystore: store(r8 * seconds + 2000) }), r0 = k2.rss(), r = await load(k2, { c, sockets, rate: r8, seconds });
      out.open.push({ name, rate: r8, seconds, ...r, rssMbStart: r0, rssMbEnd: k2.rss() }); await k2.stop();
    }
    return out;
  },
  async handshake() {
    const out = { rows: [] };
    for (const [name, dir] of [["RSA-4096", RSA], ["ECDSA P-256", EC]]) {
      const k = await kme({ dir, keystore: store(10) });
      for (const mode of ["full", "resumed", "warm"]) {
        const agent = mode === "warm" ? new https.Agent({ keepAlive: true, maxSockets: 1 }) : new https.Agent({ keepAlive: false, maxCachedSessions: mode === "full" ? 0 : 10 });
        for (let i = 0; i < 20; i++) await call(k.port, k.C.M, k.ca, "GET", STATUS, null, agent);
        const N = mode === "warm" ? 1000 : 400, t = [], hs = [], c0 = k.cpu(); let reused = 0, fail = 0;
        for (let i = 0; i < N; i++) { const r = await call(k.port, k.C.M, k.ca, "GET", STATUS, null, agent); if (r.status !== 200) fail++; t.push(r.t); if (r.hs != null) hs.push(r.hs); if (r.reused) reused++; }
        out.rows.push({ cert: name, mode, n: N, total: dist(t), ...(hs.length ? { secureConnect: dist(hs) } : {}), reused, fail, kmeCpuMs: (k.cpu() - c0) / N }); agent.destroy();
      }
      // yeni bağlantı tavanı: 32 eşzamanlı, her istek tam el sıkışma
      const agent = new https.Agent({ keepAlive: false, maxCachedSessions: 0 }), t0 = now(), T = []; let left = 600; await Promise.all(Array.from({ length: 32 }, async () => { while (left-- > 0) T.push((await call(k.port, k.C.M, k.ca, "GET", STATUS, null, agent)).t); }));
      out.rows.push({ cert: name, mode: "full, 32 concurrent", n: T.length, total: dist(T), perS: T.length / (now() - t0) * 1000 }); await k.stop();
    }
    // OCSP
    const oport = 9790, o = spawn(path.join(TOOLS, "run_ocsp_responder.sh"), [PKI, String(oport)], { stdio: "ignore", detached: true }); procs.push({ kill: () => { try { process.kill(-o.pid, "SIGKILL"); } catch (_) { /* bitti */ } } }); await sleep(1500);
    for (const [name, ttl] of [["cold (every request asks the responder)", 0], ["cached (30 s)", 30000]]) {
      const k = await kme({ keystore: store(10), args: [`--ocsp-responder=http://localhost:${oport}`, `--ocsp-cache-ttl-ms=${ttl}`] }), t = []; let fail = 0;
      for (let i = 0; i < 5; i++) await k.m("GET", STATUS); for (let i = 0; i < (ttl ? 500 : 100); i++) { const r = await k.m("GET", STATUS); if (r.status !== 200) fail++; t.push(r.t); }
      out.rows.push({ cert: "RSA-4096 + OCSP", mode: name, n: t.length, total: dist(t), fail }); await k.stop();
    }
    return out;
  },
  async pool() {
    const out = [];
    for (const n of [1000, 10000, 100000]) for (const age of [false, true]) {
      const k = await kme({ keystore: store(n, { producedAtMs: Date.now() }), args: age ? ["--key-max-age-s=86400"] : [] }), enc = [], st = []; for (let i = 0; i < 100; i++) { await k.m("POST", ENC, { number: 1 }); if (i < 20) await k.m("GET", STATUS); }
      for (let i = 0; i < 400; i++) { enc.push((await k.m("POST", ENC, { number: 1 })).t); if (i % 2 === 0) st.push((await k.m("GET", STATUS)).t); }
      out.push({ pool: n, keyMaxAge: age, enc: dist(enc), status: dist(st), rssMb: k.rss() }); await k.stop();
    }
    return out;
  },
  async rotation() {
    const out = {};
    { // A: istemci sertifikası yük altında 8 kez yenileniyor; A1 dosyaları her bağlantıda okuyan, A2 bellekte tutup yalnız tutarlı çifti alan istemci
      const D = path.join(TMP, "rot"); fs.cpSync(PKI, D, { recursive: true }); for (const cn of ["SAE-MASTER", "SAE-ANK"]) for (const x of ["cert", "key"]) fs.copyFileSync(path.join(RSA, `${cn}-${x}.pem`), path.join(D, `${cn}-${x}.pem`));
      const k = await kme({ keystore: store(20000), args: ["--half-open-ttl-s=2"] }); let stop = false; const res = {}, S = k.C.S, aS = new https.Agent({ keepAlive: true });
      const loop = async (name, get) => { const r = res[name] = { ok: 0, errors: {}, half: 0 }; const e = (x) => (r.errors[x] = (r.errors[x] || 0) + 1);
        while (!stop) { let c; try { c = get(); } catch (x) { e(x.code || x.message); await sleep(5); continue; } let a; try { a = await call(k.port, c, k.ca, "POST", ENC, { number: 1 }, new https.Agent({ keepAlive: false, maxCachedSessions: 0 })); } catch (x) { e(x.code || x.message.slice(0, 60)); await sleep(5); continue; }
          if (a.status !== 200) { e(a.err || `HTTP ${a.status}`); await sleep(5); continue; } const d = await call(k.port, S, k.ca, "POST", DEC, { key_IDs: [a.json.keys[0]] }, aS); if (d.status === 200 && d.json.keys[0].key === a.json.keys[0].key) r.ok++; else { r.half++; e("dec " + (d.err || d.status)); } } };
      let kept = cred(D, "SAE-MASTER"); const naive = () => cred(D, "SAE-MASTER"), careful = () => { try { const c = cred(D, "SAE-MASTER"); new crypto.X509Certificate(c.cert).checkPrivateKey(crypto.createPrivateKey(c.key)) && (kept = c); } catch (_) { /* eskisiyle sürdür */ } return kept; };
      const jobs = [loop("rereads", naive), loop("keepsValid", careful)], win = [], cmd = [], f = path.join(D, "SAE-MASTER-cert.pem"); await sleep(1000);
      for (let i = 0; i < 8; i++) { const t0 = now(), p = spawn(path.join(TOOLS, "rotate_cert.sh"), [D, "client", "SAE-MASTER", "7"], { stdio: "ignore" }); let ex = false, a = null, b = null; p.on("exit", () => (ex = true)); while (!ex) { const y = fs.existsSync(f); if (!y && a == null) a = now(); if (y && a != null && b == null) b = now(); await sleep(1); } if (a != null) win.push((b || now()) - a); cmd.push(now() - t0); await sleep(300); }
      stop = true; await Promise.all(jobs); await sleep(3000); const x = await k.status(), e = x.status_extension;
      out.client = { rotations: 8, fileMissingMs: win.length ? dist(win) : null, rotateCommandMs: dist(cmd), clients: res, accounting: { imported: 20000, stored: e.stored_total, destroyed: e.destroyed_count, expiredHalfOpen: e.expired_half_open_count } }; await k.stop();
    }
    { // B: yarı-açık anahtarlar varken slave'in sertifikası yenilenip eskisi iptal ediliyor (CRL); yeni sertifika aynı anahtarları alabiliyor mu
      const D = path.join(TMP, "rot2"); fs.cpSync(PKI, D, { recursive: true }); const crl = path.join(D, "crl", "ca-crl.pem"); fs.copyFileSync(path.join(RSA, "SAE-ANK-cert.pem"), path.join(D, "SAE-ANK-cert.pem")); fs.copyFileSync(path.join(RSA, "SAE-ANK-key.pem"), path.join(D, "SAE-ANK-key.pem"));
      const cnf = path.join(D, "ca-db", "openssl-ca.cnf"); if (fs.existsSync(cnf)) fs.writeFileSync(cnf, fs.readFileSync(cnf, "utf8").split(PKI).join(D));
      const k = await kme({ keystore: store(200), args: [`--crl=${crl}`] }), old = cred(D, "SAE-ANK"), got = (await k.m("POST", ENC, { number: 50 })).json.keys;
      let ticket = null; await new Promise((r) => { const s = tls.connect({ host: "127.0.0.1", port: k.port, servername: "localhost", ca: k.ca, ...old }); s.on("session", (t) => { ticket = t; }); s.on("secureConnect", () => s.write(`GET ${"/api/v1/keys/SAE-MASTER/status"} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`)); s.on("data", () => {}); s.on("close", r); s.on("error", r); });
      const t0 = now(); sh("rotate_cert.sh", [D, "client", "SAE-ANK", "7", "--revoke-old"]); const cmdMs = now() - t0, fresh = () => new https.Agent({ keepAlive: false, maxCachedSessions: 0 });
      const d = await call(k.port, cred(D, "SAE-ANK"), k.ca, "POST", DEC, { key_IDs: got.slice(0, 25).map((x) => ({ key_ID: x.key_ID })) }, fresh()); const newOkMs = now() - t0;
      let rejMs = null; for (;;) { const r = await call(k.port, old, k.ca, "GET", "/api/v1/keys/SAE-MASTER/status", null, fresh()); if (r.status !== 200) { rejMs = now() - t0; break; } if (now() - t0 > 20000) break; await sleep(50); }
      const res = await new Promise((r) => { let buf = "", reused = null; const s = tls.connect({ host: "127.0.0.1", port: k.port, servername: "localhost", ca: k.ca, ...old, session: ticket }); s.on("secureConnect", () => { reused = s.isSessionReused(); s.write("GET /api/v1/keys/SAE-MASTER/status HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n"); }); s.on("data", (x) => (buf += x)); s.on("error", () => {}); s.on("close", () => r({ reused, http: (/HTTP\/1\.1 (\d+)/.exec(buf) || [])[1] || null })); });
      const d2 = await call(k.port, cred(D, "SAE-ANK"), k.ca, "POST", DEC, { key_IDs: got.slice(25).map((x) => ({ key_ID: x.key_ID })) }, fresh());
      const all = [...(d.json.keys || []), ...(d2.json.keys || [])], byId = new Map(got.map((x) => [x.key_ID, x.key]));
      out.slaveRevoked = { halfOpen: 50, recovered: all.filter((x) => byId.get(x.key_ID) === x.key).length, rotateCommandMs: cmdMs, newCertAcceptedMs: newOkMs, oldCertRejectedMs: rejMs, oldTicketAfterRevocation: { hadTicket: !!ticket, ...res } }; await k.stop();
    }
    { // C: SUNUCU sertifikası: çalışırken dosya değişince yeni sertifika sunuluyor mu; yeniden başlatmada havuza ne oluyor
      const D = path.join(TMP, "srv"); fs.mkdirSync(D); for (const f of fs.readdirSync(RSA)) fs.copyFileSync(path.join(RSA, f), path.join(D, f));
      const fp = (port) => new Promise((r, j) => { const s = tls.connect({ host: "127.0.0.1", port, servername: "localhost", ca: fs.readFileSync(CA), ...cred(RSA, "SAE-MASTER") }, () => { r(s.getPeerCertificate().fingerprint256); s.end(); }); s.on("error", j); });
      const newCert = () => { sh("issue_cert.sh", [D, "server", "localhost"]); sh("sign_csr.sh", [PKI, path.join(D, "localhost.csr"), "server", "7"]); return new crypto.X509Certificate(fs.readFileSync(path.join(D, "localhost-cert.pem"))).fingerprint256; };
      const restart = async (extra) => { const ks = store(100, { producedAtMs: Date.now() - 1000 }), k = await kme({ dir: D, keystore: ks, args: extra }), a = (await k.m("POST", ENC, { number: 40 })).json.keys, done = a.slice(0, 20), half = a.slice(20); await k.s("POST", DEC, { key_IDs: done.map((x) => ({ key_ID: x.key_ID })) });
        const f0 = await fp(k.port), f1 = newCert(); await sleep(5000); const live = await fp(k.port); const t0 = now(); await k.stop(); const k2 = await kme({ dir: D, port: k.port, keystore: ks, args: extra }); const f2 = await fp(k2.port), down = now() - t0;
        const st = (await k2.status()).status_extension, dh = await k2.s("POST", DEC, { key_IDs: half.map((x) => ({ key_ID: x.key_ID })) }), again = await k2.m("POST", ENC, { number: 40 }), ids = new Set(a.map((x) => x.key_ID)), used = new Set(done.map((x) => x.key_ID)), ag = (again.json && again.json.keys) || [];
        const r = { newCertServedWithoutRestart: live === f1, oldCertStillServed: live === f0, newCertAfterRestart: f2 === f1, outageMs: down, unusedBefore: 60, storedAfter: st.stored_total, halfOpenBefore: 20, halfOpenDecStatus: dh.status, reissued: ag.filter((x) => ids.has(x.key_ID)).length, reissuedAlreadyDelivered: ag.filter((x) => used.has(x.key_ID)).length }; await k2.stop(); return r; };
      out.server = { plain: await restart([]), retiredState: await restart([`--retired-state=${path.join(TMP, "retired.json")}`]) };
    }
    return out;
  },
  async scenarios() {
    const d = path.join(TMP, "scen"), p = spawn(process.execPath, [path.join(TOOLS, "cert_rotation_revocation_scenarios.js"), `--out-dir=${d}`], { stdio: "ignore" }); procs.push(p); const code = await new Promise((r) => p.on("exit", r));
    const j = JSON.parse(fs.readFileSync(path.join(d, "scenario_results.json"), "utf8")), rows = j.results || j.scenarios || j; return { exitCode: code, rows: rows.map((r) => ({ id: r.id, title: r.title, verdict: r.verdict, detail: r.detail })) };
  },
  async atomic() {
    const out = {}, inbox = path.join(TMP, "inbox"); fs.mkdirSync(inbox, { mode: 0o700 });
    const drop = (o) => { const f = path.join(inbox, `.${crypto.randomUUID()}.tmp`); fs.writeFileSync(f, JSON.stringify(o), { mode: 0o600 }); fs.renameSync(f, f.replace("/.", "/").replace(".tmp", ".json")); };
    const drained = async () => { for (let i = 0; i < 200 && fs.readdirSync(inbox).some((x) => x.endsWith(".json")); i++) await sleep(50); await sleep(50); };
    const rng = (() => { let s = 12345; return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); })();
    { // Q1 stok bitimi: 64 eşzamanlı istemci, 1–128 anahtar; ya tam ya hiç, mükerrer yok, toplam korunur
      const N = 20000, k = await kme({ keystore: store(N) }), seen = new Map(); let dup = 0, partial = 0, ok = 0, r503 = 0, other = 0;
      await Promise.all(Array.from({ length: 64 }, async () => { for (let miss = 0; miss < 6;) { const n = 1 + Math.floor(rng() * 128), r = await k.m("POST", ENC, { number: n }); if (r.status === 200) { ok++; if (r.json.keys.length !== n) partial++; for (const x of r.json.keys) { if (seen.has(x.key_ID)) dup++; seen.set(x.key_ID, x.key); } } else if (r.status === 503) { r503++; miss++; } else other++; } }));
      const st = (await k.status()).stored_key_count, over = await k.m("POST", ENC, { number: 129 }), st2 = (await k.status()).stored_key_count, tail = st ? await k.m("POST", ENC, { number: st }) : { status: 200, json: { keys: [] } }; for (const x of tail.json.keys) { if (seen.has(x.key_ID)) dup++; seen.set(x.key_ID, x.key); }
      const empty = await k.m("POST", ENC, { number: 1 });
      out.exhaustion = { imported: N, clients: 64, granted: ok, refused503: r503, other, partial, duplicates: dup, delivered: seen.size, leftBeforeLast: st, over128Status: over.status, stockUnchangedAfterRefusal: st === st2, emptyStatus: empty.status };
      // Q2 aynı key_ID'yi 32 eşzamanlı dec: tam biri kazanır
      const ids = [...seen.keys()].slice(0, 300), win = []; let wrong = 0, codes = {}; for (const id of ids) { const r = await Promise.all(Array.from({ length: 32 }, () => k.s("POST", DEC, { key_IDs: [{ key_ID: id }] }))); const w = r.filter((x) => x.status === 200); win.push(w.length); if (w.some((x) => x.json.keys[0].key !== seen.get(id))) wrong++; for (const x of r) codes[x.status] = (codes[x.status] || 0) + 1; }
      // Q3 tek geçersiz kimlikli toplu dec hiçbir anahtarı tüketmez
      const batch = [...seen.keys()].slice(300, 350), bad = await k.s("POST", DEC, { key_IDs: [...batch, crypto.randomUUID()].map((x) => ({ key_ID: x })) }), good = await k.s("POST", DEC, { key_IDs: batch.map((x) => ({ key_ID: x })) });
      out.decRace = { keyIds: ids.length, parallel: 32, exactlyOne: win.filter((x) => x === 1).length, wrongKey: wrong, codes }; out.batch = { invalidStatus: bad.status, retryStatus: good.status, recovered: good.json.keys ? good.json.keys.length : 0 }; await k.stop();
    }
    { // Q4 kapasite (drop-oldest) + eşzamanlı içe aktarma ve çekme + yarıda kesilen istekler; TTL sonrası tam muhasebe
      const k = await kme({ args: [`--keystore-inbox=${inbox}`, "--max-key-count=300", "--half-open-ttl-s=2"] }), seen = new Set(); let imported = 0, dup = 0, aborted = 0, stop = false, delivered = 0, bad = 0;
      const feeder = (async () => { for (let i = 0; i < 60; i++) { drop(keys(500, { producedAtMs: Date.now() })); imported += 500; await sleep(100); } })();
      const eat = Array.from({ length: 8 }, async () => { while (!stop) { const r = await k.m("POST", ENC, { number: 1 + Math.floor(rng() * 16) }); if (r.status !== 200) { if (r.status !== 503) bad++; await sleep(10); continue; } for (const x of r.json.keys) { if (seen.has(x.key_ID)) dup++; seen.add(x.key_ID); } if (rng() < 0.9) { const d = await k.s("POST", DEC, { key_IDs: r.json.keys.map((x) => ({ key_ID: x.key_ID })) }); if (d.status === 200) delivered += d.json.keys.length; else bad++; } } });
      const cut = Array.from({ length: 4 }, async () => { while (!stop) { await new Promise((res) => { const s = tls.connect({ host: "127.0.0.1", port: k.port, servername: "localhost", ca: k.ca, ...k.C.M }, () => { const b = JSON.stringify({ number: 4 }); s.write(`POST ${ENC} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: ${b.length}\r\n\r\n${b}`); setTimeout(() => { s.destroy(); aborted++; res(); }, rng() * 3); }); s.on("error", () => res()); }); } });
      await feeder; stop = true; await Promise.all([...eat, ...cut]); await drained(); await sleep(4000); const e = (await k.status()).status_extension;
      out.capacity = { imported, stored: e.stored_total, destroyed: e.destroyed_count, expiredHalfOpen: e.expired_half_open_count, droppedCapacity: e.dropped_capacity_count, balance: imported - e.stored_total - e.destroyed_count - e.expired_half_open_count - e.dropped_capacity_count, slaveReceived: delivered, abortedRequests: aborted, duplicates: dup, unexpected: bad, cap: 300 }; await k.stop();
    }
    { // Q5 emekli küme sınırı 100: teslim sürerken eski dosyalar yeniden bırakılıyor; hiçbir key_ID iki kez verilmemeli
      const k = await kme({ args: [`--keystore-inbox=${inbox}`, "--retired-max=100"] }), old = [], count = new Map(); let stop = false, given = 0;
      const eat = Array.from({ length: 8 }, async () => { while (!stop) { const r = await k.m("POST", ENC, { number: 5 }); if (r.status !== 200) { await sleep(5); continue; } await k.s("POST", DEC, { key_IDs: r.json.keys.map((x) => ({ key_ID: x.key_ID })) }); for (const x of r.json.keys) { given++; count.set(x.key_ID, (count.get(x.key_ID) || 0) + 1); } } });
      let fresh = 0, replayed = 0; for (let i = 0; i < 80; i++) { const f = keys(100, { producedAtMs: Date.now() }); old.push(f); drop(f); fresh += 100; if (i > 3) { drop(old[Math.floor(rng() * (i - 1))]); replayed += 100; } await sleep(60); }
      await drained(); await sleep(1500); stop = true; await Promise.all(eat); const e = (await k.status()).status_extension;
      out.retired = { fresh, replayed, given, duplicates: [...count.values()].filter((x) => x > 1).length, retiredIds: e.retired_ids, retiredMax: 100, evicted: e.retired_evicted_count, rejectedReplay: e.rejected_replay_count, rejectedWatermark: e.rejected_watermark_count, freshNeverDelivered: fresh - count.size - e.stored_total }; await k.stop();
    }
    return out;
  },
};

(async () => {
  const want = (process.argv.find((a) => a.startsWith("--part=")) || "--part=" + Object.keys(PARTS).join(",")).slice(7).split(",");
  let rep = {}; try { rep = JSON.parse(fs.readFileSync(REPORT, "utf8")); } catch (_) { /* ilk koşu */ }
  rep.env = { cpu: os.cpus()[0].model.trim(), cores: os.cpus().length, memGb: +(os.totalmem() / 2 ** 30).toFixed(1), node: process.version, openssl: process.versions.openssl, kernel: os.release(), transport: "TLS over 127.0.0.1", loadavgStart: os.loadavg()[0] };
  setupPki(); rep.parts = rep.parts || {};
  for (const p of want) { const t0 = now(); const data = await PARTS[p](); rep.parts[p] = { measuredAt: new Date().toISOString(), seconds: +((now() - t0) / 1000).toFixed(1), data }; rep.generatedAt = new Date().toISOString(); fs.writeFileSync(REPORT, JSON.stringify(rep, null, 1)); console.log(`[bench_kme] ${p}: ${rep.parts[p].seconds} s`); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
