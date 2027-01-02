#!/usr/bin/env node
"use strict";
/**
 * kme_restart_rotation_test.js — KME yeniden başlatma, sertifika yenileme ve büyük havuz (docs/PERFORMANCE_RELIABILITY.md bulguları)
 * ═══════════════════════════════════════════════════════════════════
 *   G1 Aynı --keystore ile yeniden başlatma: iki tarafa verilmiş anahtar bir daha verilmez, yarı-açık anahtar slave'e verilir, kalanlar durur;
 *      --retired-state ile birlikte de. Verilmiş anahtar gelen kutusundan da dirilmez.
 *   G2 Yük altında SIGKILL: istemcilere ulaşmış hiçbir anahtar yeni süreçte yeniden verilmez.
 *   G3 Yarım son satır atılır; ortadaki bozuk satırda ve ikinci KME'de sunucu başlamaz; ölü sürecin kilidi devralınır.
 *   G4 Günlük yazılamazsa (dosya sınırı) anahtar verilmez: 503, kalıcı.
 *   G5 Sunucu sertifikası çalışırken yenilenir: havuz, yarı-açık anahtar ve açık bağlantı korunur; eşleşmeyen çift yüklenmez; sonraki CRL
 *      yenilemesi eski sertifikaya döndürmez.
 *   G6 rotate_cert.sh: dosya hiçbir an yok olmaz; üretim başarısızsa eskiler yerinde kalır ve --revoke-old yine iptal eder.
 *   G7 Havuz sayaçları ve ömür yığını, rastgele 40 000 işlemde kaba kuvvet referans modeliyle aynı.
 *   G8 100 000 anahtarda ömür açıkken enc ve durum sayaçları havuz boyundan bağımsız.
 *   G9 Yeni adlı dışa aktarım (arayüzün gerçek davranışı: yeni dosya adı, eski anahtarlar da içinde): verilmiş anahtar yeniden verilmez;
 *      eski adlı günlük (<keystore>.issued) sessizce yok sayılmaz.
 *   G10 Gelen kutusu, ek bayrak yok, producedAtMs'li ve producedAtMs'siz: SIGKILL sonrası aynı dosya yeniden bırakılınca verilmiş anahtar
 *       alınmaz, yarı-açık slave'e bir kez verilir, kalanlar kullanılabilir; aynı kutuda ikinci KME başlamaz; günlükte anahtar yok.
 *   G11 Gelen kutusu günlüğü sınırlıdır (--retired-max): parça atıldıktan, hatta parça değiştirmenin ortasında çökmeden sonra da verilmiş
 *       anahtar alınmaz; daha yeni dosya alınır, producedAtMs'siz atılmışsa producedAtMs'siz dosya alınmaz.
 *   G12 Parça değiştirirken yük altında 5 kez SIGKILL, her seferinde aynı dosya yeniden bırakılır: hiçbir anahtar iki kez verilmez.
 *   G13 Kullanılmış anahtar diskten silinir: iki tarafa verilen anahtarlar 1 s içinde keystore dosyasından çıkar, yarı-açık ve
 *       kullanılmamışlar kalır, dosya modu 600; eski dosyanın verisi sıfırlanır (sabit bağlantıyla görülür); açılışta günlüğe göre
 *       kullanılmış olanlar hemen çıkarılır; dosya yazılamazken anahtar verilmeye devam eder ve /status bildirir; gelen kutusu
 *       dosyası silinmeden önce sıfırlanır.
 * Kendi PKI'sını kurar. Port 9471–9479.
 */
const fs = require("fs"), os = require("os"), path = require("path"), vm = require("vm"), https = require("https"), tls = require("tls"), crypto = require("crypto");
const { spawn, spawnSync, execFileSync } = require("child_process");
const SRC = path.join(__dirname, "etsi014_kme_server.js"), TOOLS = path.join(__dirname, "pki_tools"), TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kme-restart-")), PKI = path.join(TMP, "pki"), CA = path.join(PKI, "ca-cert.pem");
const out = { generatedAt: new Date().toISOString(), checks: [] }, chk = (name, ok, detail) => out.checks.push({ name, ok: !!ok, detail });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), procs = new Set();
process.on("exit", () => { for (const p of procs) try { p.kill("SIGKILL"); } catch (_) { /* bitti */ } fs.rmSync(TMP, { recursive: true, force: true }); });
const ssl = (a) => execFileSync("openssl", a, { stdio: "pipe" }), sh = (f, a) => spawnSync(path.join(TOOLS, f), a, { encoding: "utf8" });
const issue = (role, cn) => { const k = path.join(PKI, `${cn}-key.pem`), c = path.join(PKI, `${cn}.csr`); ssl(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", k]); ssl(["req", "-new", "-key", k, "-subj", `/C=TR/O=T/CN=${cn}`, "-out", c]); const r = sh("sign_csr.sh", [PKI, c, role, "7"]); if (r.status) throw new Error(r.stderr); };
const ROUTE = "ANK-MASTER", mk = (n, x = {}) => ({ routes: { [ROUTE]: Array.from({ length: n }, (_, i) => ({ key_ID: crypto.randomUUID(), key: crypto.randomBytes(32).toString("base64"), sizeBits: 256, blockIndex: i + 1, ...x })) } });
const save = (o) => { const f = path.join(fs.mkdtempSync(path.join(TMP, "ks-")), "export.json"); fs.writeFileSync(f, JSON.stringify(o), { mode: 0o600 }); return f; };
const journalOf = (ks) => path.join(path.dirname(ks), "kme-issued.journal");
const ENC = "/api/v1/keys/SAE-ANK/enc_keys", DEC = "/api/v1/keys/SAE-MASTER/dec_keys", STATUS = "/api/v1/keys/SAE-ANK/status";
const cr = (cn) => ({ cert: fs.readFileSync(path.join(PKI, `${cn}-cert.pem`)), key: fs.readFileSync(path.join(PKI, `${cn}-key.pem`)) });
const call = (port, who, method, p, body, agent) => new Promise((ok) => {
  const d = body ? JSON.stringify(body) : null, r = https.request({ host: "127.0.0.1", servername: "localhost", port, method, path: p, ca: fs.readFileSync(CA), ...who, agent: agent || new https.Agent({ keepAlive: false, maxCachedSessions: 0 }), headers: d ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(d) } : {} }, (res) => { let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => { let j = null; try { j = JSON.parse(b); } catch (_) { /* ham */ } ok({ status: res.statusCode, json: j, port: r.socket && r.socket.localPort }); }); res.on("error", () => ok({ status: 0 })); });
  r.on("error", (e) => ok({ status: 0, err: e.code })); if (d) r.write(d); r.end();
});
async function kme(port, args, wrap) {
  const a = [SRC, `--port=${port}`, `--cert=${PKI}/localhost-cert.pem`, `--key=${PKI}/localhost-key.pem`, `--ca=${CA}`, ...args];
  const p = wrap ? spawn("bash", ["-c", `${wrap}; exec "$0" "$@"`, process.execPath, ...a], { stdio: ["ignore", "pipe", "pipe"] }) : spawn(process.execPath, a, { stdio: ["ignore", "pipe", "pipe"] });
  procs.add(p); const o = { p, log: "", port }; p.stdout.on("data", (d) => (o.log += d)); p.stderr.on("data", (d) => (o.log += d));
  for (let i = 0; i < 400 && !/dinliyor/.test(o.log) && p.exitCode == null; i++) await sleep(25);
  o.up = /dinliyor/.test(o.log) && p.exitCode == null; o.stop = (s = "SIGTERM") => new Promise((r) => { if (p.exitCode != null || p.signalCode) return r(); p.on("exit", r); p.kill(s); }); return o;
}
const ids = (r) => ((r.json && r.json.keys) || []).map((k) => k.key_ID), ref = (a) => ({ key_IDs: a.map((x) => ({ key_ID: x })) });

(async () => {
  sh("ca_init.sh", [PKI]); issue("server", "localhost"); issue("client", "SAE-MASTER"); issue("client", "SAE-ANK");
  const M = cr("SAE-MASTER"), S = cr("SAE-ANK");
  // ══ G1 ══
  {
    const res = [];
    for (const [i, extra] of [[0, []], [1, [`--retired-state=${path.join(TMP, "ret.json")}`]]]) {
      const obj = mk(100, { producedAtMs: Date.now() - 1000 }), ks = save(obj), inbox = path.join(TMP, `in${i}`); fs.mkdirSync(inbox); const args = [`--keystore=${ks}`, `--keystore-inbox=${inbox}`, ...extra];
      let k = await kme(9471, args); const got = await call(9471, M, "POST", ENC, { number: 40 }), a = ids(got), done = a.slice(0, 20), half = a.slice(20); await call(9471, S, "POST", DEC, ref(done)); await k.stop();
      k = await kme(9471, args); const st = (await call(9471, M, "GET", STATUS)).json, d = await call(9471, S, "POST", DEC, ref(half)), same = d.status === 200 && d.json.keys.every((x) => got.json.keys.find((y) => y.key_ID === x.key_ID).key === x.key);
      fs.writeFileSync(path.join(inbox, ".t"), JSON.stringify(obj)); fs.renameSync(path.join(inbox, ".t"), path.join(inbox, "again.json")); await sleep(600); // aynı dosya gelen kutusuna da bırakılıyor
      const rest = []; for (;;) { const r = await call(9471, M, "POST", ENC, { number: 10 }); if (r.status !== 200) break; rest.push(...ids(r)); } const used = new Set(a); await k.stop();
      res.push({ stored: st.stored_key_count, half: st.status_extension.half_open_count, same, recovered: ids(d).length, rest: rest.length, uniq: new Set(rest).size, reused: rest.filter((x) => used.has(x)).length, secret: /[A-Za-z0-9+/]{43}=/.test(fs.readFileSync(journalOf(ks), "utf8")), mode: (fs.statSync(journalOf(ks)).mode & 0o777).toString(8) });
    }
    chk("G1 Yeniden başlatma: verilmiş anahtar yeniden verilmiyor, 20 yarı-açık geri geliyor, 60 kullanılmamış duruyor; --retired-state ile de", res.every((r) => r.stored === 60 && r.half === 20 && r.same && r.recovered === 20 && r.rest === 60 && r.uniq === 60 && r.reused === 0 && !r.secret && r.mode === "600"), JSON.stringify(res));
  }
  // ══ G9 ══
  {
    const d = fs.mkdtempSync(path.join(TMP, "g9-")), A = mk(20), B = mk(5), f1 = path.join(d, "photonnet_kme_keystore_1.json"), f2 = path.join(d, "photonnet_kme_keystore_2.json");
    fs.writeFileSync(f1, JSON.stringify(A)); fs.writeFileSync(f2, JSON.stringify({ routes: { [ROUTE]: [...A.routes[ROUTE], ...B.routes[ROUTE]] } }));
    const drain = async (f) => { const k = await kme(9478, [`--keystore=${f}`]), got = []; for (;;) { const r = await call(9478, M, "POST", ENC, { number: 1 }); if (r.status !== 200) break; got.push(r.json.keys[0].key); await call(9478, S, "POST", DEC, ref(ids(r))); } await k.stop("SIGKILL"); return got; };
    const a = await drain(f1), b = await drain(f2), reused = b.filter((x) => a.includes(x)).length;
    fs.writeFileSync(`${f2}.issued`, ""); const legacy = await kme(9478, [`--keystore=${f2}`]);
    chk("G9 Yeni adlı ve eski anahtarları da içeren dışa aktarım: yalnız yeni anahtarlar veriliyor; eski adlı günlük varken sunucu başlamıyor",
      a.length === 20 && b.length === 5 && reused === 0 && !legacy.up && /eski adlı/.test(legacy.log), `ilk dosya ${a.length}, ikinci dosya ${b.length}, iki kez verilen ${reused}; eski adlı günlük: ${legacy.up ? "başladı" : "ret"}`);
  }

  // ══ G10–G12 ══ gelen kutusu
  const drop = async (inbox, obj) => { const f = path.join(inbox, `${crypto.randomUUID()}.json`); fs.writeFileSync(f + ".tmp", JSON.stringify(obj), { mode: 0o600 }); fs.renameSync(f + ".tmp", f); for (let i = 0; i < 400 && fs.existsSync(f); i++) await sleep(25); };
  const mkInbox = (n) => { const d = path.join(TMP, n); fs.mkdirSync(d); return d; }, journals = (inbox) => [`${inbox}.kme-issued.journal`, `${inbox}.kme-issued.journal.1`];
  /** Stoku bitene kadar çeker (enc + dec); alınan anahtar baytlarını döner. */
  const drainAll = async (port, number = 1) => { const got = [], ag = new https.Agent({ keepAlive: true }), ag2 = new https.Agent({ keepAlive: true }); for (;;) { const r = await call(port, M, "POST", ENC, { number }, ag); if (r.status !== 200) break; got.push(...r.json.keys.map((x) => x.key)); await call(port, S, "POST", DEC, ref(ids(r)), ag2); } ag.destroy(); ag2.destroy(); return got; };
  {
    const res = [];
    for (const [n, x] of [["damgasız", {}], ["damgalı", { producedAtMs: Date.now() - 1000 }]]) {
      const inbox = mkInbox(`g10-${res.length}`), obj = mk(20, x); let k = await kme(9477, [`--keystore-inbox=${inbox}`]); await drop(inbox, obj);
      const done = await call(9477, M, "POST", ENC, { number: 6 }); await call(9477, S, "POST", DEC, ref(ids(done))); const half = await call(9477, M, "POST", ENC, { number: 4 });
      const two = await kme(9478, [`--keystore-inbox=${inbox}`]); await k.stop("SIGKILL");
      k = await kme(9477, [`--keystore-inbox=${inbox}`]); await drop(inbox, obj);
      const d1 = await call(9477, S, "POST", DEC, ref(ids(half))); await drop(inbox, obj); const d2 = await call(9477, S, "POST", DEC, ref(ids(half)));
      const rest = await drainAll(9477); await k.stop(); const used = new Set([...done.json.keys, ...half.json.keys].map((q) => q.key)), log = fs.readFileSync(journals(inbox)[0], "utf8");
      res.push({ n, rest: rest.length, reused: rest.filter((q) => used.has(q)).length, half: JSON.stringify(d1.json.keys) === JSON.stringify(half.json.keys), again: d2.status, two: two.up, secret: obj.routes[ROUTE].some((q) => log.includes(q.key)) });
    }
    chk("G10 Gelen kutusu: aynı dosya yeniden başlatmadan sonra tekrar bırakılınca verilmiş anahtar alınmıyor, yarı-açık slave'e bir kez veriliyor, kalan 10 kullanılabiliyor; ikinci KME başlamıyor",
      res.length === 2 && res.every((r) => r.rest === 10 && r.reused === 0 && r.half && r.again === 400 && !r.two && !r.secret), JSON.stringify(res));
  }
  {
    const inbox = mkInbox("g11"), [J, J1] = journals(inbox), args = [`--keystore-inbox=${inbox}`, "--retired-max=100"], t0 = Date.now() - 60000, files = Array.from({ length: 9 }, (_, i) => mk(60, { producedAtMs: t0 + i * 1000 })), used = new Set(); let size = 0;
    let k = await kme(9477, args); for (const f of files) { await drop(inbox, f); for (const q of await drainAll(9477, 20)) used.add(q); size = Math.max(size, fs.statSync(J).size + (fs.existsSync(J1) ? fs.statSync(J1).size : 0)); } await k.stop("SIGKILL");
    const redrop = async () => { k = await kme(9477, args); for (const f of files) await drop(inbox, f); const got = await drainAll(9477); return got.length; };
    const again = await redrop(), fresh = mk(5, { producedAtMs: Date.now() }); await drop(inbox, fresh); const fr = (await drainAll(9477)).length; await k.stop("SIGKILL");
    // parça değiştirmenin ortasında çökme: taban işlendi, etkin parça taşındı, yenisi açılmadı
    const rows = (f) => fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)), F = rows(J1).filter((r) => r[0] === "F").pop(), ms = Math.max(F[1], ...rows(J1).filter((r) => r[0] === "M").map((r) => r[5]));
    fs.appendFileSync(J, JSON.stringify(["F", ms, false]) + "\n"); fs.renameSync(J, J1); const torn = await redrop(); await k.stop();
    const old = mkInbox("g11b"), a2 = [`--keystore-inbox=${old}`, "--retired-max=100"], bare = Array.from({ length: 4 }, () => mk(110)); k = await kme(9477, a2); for (const f of bare) { await drop(old, f); await drainAll(9477, 22); if (f !== bare[3]) { await k.stop("SIGKILL"); k = await kme(9477, a2); } } await k.stop("SIGKILL");
    k = await kme(9477, a2); for (const f of bare) await drop(old, f); const bareAgain = (await drainAll(9477)).length; await k.stop();
    chk("G11 Gelen kutusu günlüğü --retired-max 100 ile iki parçada sınırlı; 540 teslimden sonra dosyaların hepsi yeniden bırakılınca (parça değiştirmenin ortasında çökmede de) hiçbiri alınmıyor, yeni dosya alınıyor; producedAtMs'siz kayıtta da aynı",
      used.size === 540 && size < 60000 && again === 0 && fr === 5 && torn === 0 && bareAgain === 0, `teslim ${used.size}, en büyük günlük ${size} B; yeniden alınan ${again}, yeni dosyadan ${fr}, yarım parça değiştirmeden sonra ${torn}, producedAtMs'siz ${bareAgain}`);
  }
  {
    const inbox = mkInbox("g12"), args = [`--keystore-inbox=${inbox}`, "--retired-max=500"], file = mk(40000), seen = new Set(); file.routes[ROUTE].forEach((q, i) => { q.producedAtMs = Date.now() - 60000 + i; }); let dup = 0, rotated = 0, rounds = 0;
    for (let r = 0; r < 5; r++) {
      const k = await kme(9477, args); await drop(inbox, file); let stop = false, got = 0; const ag = new https.Agent({ keepAlive: true, maxSockets: 12 });
      const w = Array.from({ length: 12 }, async () => { while (!stop) { const x = await call(9477, M, "POST", ENC, { number: 4 }, ag); if (x.status !== 200) break; for (const q of x.json.keys) { got++; if (seen.has(q.key)) dup++; seen.add(q.key); } } });
      await sleep(250 + Math.random() * 150); await k.stop("SIGKILL"); stop = true; await Promise.all(w); ag.destroy(); if (got) rounds++; if (fs.existsSync(journals(inbox)[1])) rotated++;
    }
    chk("G12 Parça değiştirirken yük altında SIGKILL, aynı dosya her seferinde yeniden bırakılıyor: hiçbir anahtar iki kez verilmiyor", dup === 0 && rounds === 5 && rotated === 5 && seen.size > 5000, `${rounds} turda ${seen.size} anahtar, tekrar ${dup}; parça değiştirilen tur ${rotated}`);
  }

  // ══ G13 ══ kullanılmış anahtar diskten
  {
    const d = fs.mkdtempSync(path.join(TMP, "g13-")), ks = path.join(d, "export.json"), obj = mk(30); fs.writeFileSync(ks, JSON.stringify(obj), { mode: 0o600 });
    const old = path.join(d, "eski-ad.json"); fs.linkSync(ks, old); // dosyanın ikinci adı: KME'nin yerine koyduğu yeni dosya onu etkilemez
    const has = (f, k) => fs.readFileSync(f, "latin1").includes(k), keysIn = (f) => Object.values(JSON.parse(fs.readFileSync(f, "utf8")).routes).flat().length;
    let k = await kme(9479, [`--keystore=${ks}`]);
    const done = await call(9479, M, "POST", ENC, { number: 10 }); await call(9479, S, "POST", DEC, ref(ids(done)));
    const half = await call(9479, M, "POST", ENC, { number: 5 });
    await sleep(1500);
    const n1 = keysIn(ks), gone = done.json.keys.every((q) => !has(ks, q.key)), halfKept = half.json.keys.every((q) => has(ks, q.key)), mode = (fs.statSync(ks).mode & 0o777).toString(8);
    const oldZero = fs.readFileSync(old).every((b) => b === 0) && fs.statSync(old).size > 0, st1 = (await call(9479, M, "GET", STATUS)).json.status_extension.keystore_scrub;
    // yazılamazken: geçici adın yerinde bir dizin
    const blocker = `${ks}.${k.p.pid}.scrub.tmp`; fs.mkdirSync(blocker);
    const more = await call(9479, M, "POST", ENC, { number: 2 }); await call(9479, S, "POST", DEC, ref(ids(more))); await sleep(1300);
    const st2 = (await call(9479, M, "GET", STATUS)).json.status_extension.keystore_scrub, still = (await call(9479, M, "POST", ENC, { number: 1 })).status;
    fs.rmdirSync(blocker); await sleep(2300);
    const st3 = (await call(9479, M, "GET", STATUS)).json.status_extension.keystore_scrub, moreGone = more.json.keys.every((q) => !has(ks, q.key));
    await k.stop("SIGKILL");
    // açılışta: eski tam dosya geri konursa kullanılmışlar hemen çıkar
    fs.writeFileSync(ks, JSON.stringify(obj), { mode: 0o600 }); k = await kme(9479, [`--keystore=${ks}`]); await sleep(400);
    const atStart = done.json.keys.every((q) => !has(ks, q.key)) && more.json.keys.every((q) => !has(ks, q.key)), n2 = keysIn(ks); await k.stop();
    // gelen kutusu: bırakılan dosyanın ikinci adı
    const inbox = path.join(d, "inbox"); fs.mkdirSync(inbox); k = await kme(9479, [`--keystore-inbox=${inbox}`]);
    const t = path.join(d, "bir.tmp"), keep = path.join(d, "bir-kopya"); fs.writeFileSync(t, JSON.stringify(mk(3)), { mode: 0o600 }); fs.linkSync(t, keep); fs.renameSync(t, path.join(inbox, "bir.json"));
    for (let i = 0; i < 40 && fs.existsSync(path.join(inbox, "bir.json")); i++) await sleep(50);
    const inboxZero = fs.readFileSync(keep).every((b) => b === 0) && fs.statSync(keep).size > 0; await k.stop();
    chk("G13 Kullanılmış anahtar 1 s içinde keystore dosyasından çıkıyor (eski verisi sıfırlanmış), yarı-açık ve kullanılmamışlar kalıyor; açılışta da; dosya yazılamazken teslim sürüyor ve /status bildiriyor; gelen kutusu dosyası sıfırlanıyor",
      n1 === 20 && gone && halfKept && mode === "600" && oldZero && st1.ok && st1.rewrites >= 1 && st2.ok === false && still === 200 && st3.ok && moreGone && atStart && n2 === 18 && inboxZero,
      `1 s sonra dosyada ${n1} anahtar (30 − 10 teslim), teslim edilenler ${gone ? "yok" : "VAR"}, yarı-açıklar ${halfKept ? "duruyor" : "YOK"}, mod ${mode}, eski dosya sıfır: ${oldZero}; ` +
      `yazılamazken ok=${st2.ok} (${st2.last_error}), enc → ${still}; düzelince ok=${st3.ok}, yeniden yazım ${st3.rewrites}; açılışta temizlendi: ${atStart} (${n2} anahtar = 30 − 12 teslim); gelen kutusu dosyası sıfır: ${inboxZero}`);
  }

  // ══ G2 ══
  {
    const ks = save(mk(30000)); let k = await kme(9472, [`--keystore=${ks}`]); const seen = new Map(), dec = new Set(); let stop = false; const ag = new https.Agent({ keepAlive: true, maxSockets: 16 }), ag2 = new https.Agent({ keepAlive: true, maxSockets: 16 });
    const w = Array.from({ length: 16 }, async () => { while (!stop) { const r = await call(9472, M, "POST", ENC, { number: 3 }, ag); if (r.status !== 200) { if (!r.status) break; continue; } for (const x of r.json.keys) seen.set(x.key_ID, x.key); const d = await call(9472, S, "POST", DEC, ref(ids(r).slice(0, 2)), ag2); if (d.status === 200) for (const x of ids(d)) dec.add(x); } });
    await sleep(1200); await k.stop("SIGKILL"); stop = true; await Promise.all(w); ag.destroy(); ag2.destroy();
    k = await kme(9472, [`--keystore=${ks}`]); const half = [...seen.keys()].filter((x) => !dec.has(x)); let back = 0, wrong = 0, lost = 0;
    for (let i = 0; i < Math.min(half.length, 400); i++) { const d = await call(9472, S, "POST", DEC, ref([half[i]])); if (d.status === 200) { back++; if (d.json.keys[0].key !== seen.get(half[i])) wrong++; } else lost++; }
    const again = []; for (let i = 0; i < 100; i++) again.push(...ids(await call(9472, M, "POST", ENC, { number: 128 }))); await k.stop();
    // lost: dec günlüğe işlenmiş ama yanıtı kesilmiş anahtarlar (en çok uçuştaki istekler: 16 istemci × 2)
    chk("G2 Yük altında SIGKILL: istemciye ulaşmış hiçbir anahtar yeniden verilmiyor; yarı-açıklar (uçuştaki yanıtlar dışında) geri geliyor", seen.size > 500 && again.length > 5000 && again.every((x) => !seen.has(x)) && new Set(again).size === again.length && wrong === 0 && lost <= 32, `çökmeden önce ulaşan ${seen.size}, sonra verilen ${again.length}, ortak ${again.filter((x) => seen.has(x)).length}; yarı-açık ${half.length}, denenen ${back + lost}: geri gelen ${back}, yanıtı kesilmiş ${lost}`);
  }
  // ══ G3 ══
  {
    const ks = save(mk(10)), J = journalOf(ks); let k = await kme(9473, [`--keystore=${ks}`]); const a = ids(await call(9473, M, "POST", ENC, { number: 2 }));
    const two = await kme(9474, [`--keystore=${ks}`]), other = await call(9473, M, "GET", STATUS); await k.stop("SIGKILL"); const lockLeft = fs.existsSync(J + ".lock");
    fs.appendFileSync(J, '["M","yarim'); k = await kme(9473, [`--keystore=${ks}`]); const st = (await call(9473, M, "GET", STATUS)).json, b = ids(await call(9473, M, "POST", ENC, { number: 1 })); await k.stop();
    const clean = fs.readFileSync(J, "utf8").split("\n").filter(Boolean).every((l) => { try { return Array.isArray(JSON.parse(l)); } catch (_) { return false; } });
    fs.writeFileSync(J, fs.readFileSync(J, "utf8").replace(/\n/, "\nbozuk satir\n")); const bad = await kme(9473, [`--keystore=${ks}`]);
    chk("G3 Yarım son satır atılıyor; bozuk orta satırda ve ikinci KME'de sunucu başlamıyor; ölü kilit devralınıyor", !two.up && /başka bir KME/.test(two.log) && other.status === 200 && lockLeft && st.stored_key_count === 8 && b.length === 1 && !a.includes(b[0]) && clean && !bad.up && /bozuk/.test(bad.log), `ikinci KME: ${two.up ? "AÇILDI" : "ret"}; SIGKILL sonrası kilit ${lockLeft ? "kaldı, devralındı" : "yok"}; stok ${st.stored_key_count}; bozuk günlük: ${bad.up ? "AÇILDI" : "ret"}`);
  }
  // ══ G4 ══
  {
    const ks = save(mk(200)), J = journalOf(ks), k = await kme(9475, [`--keystore=${ks}`], "ulimit -f 1"); let ok = 0, first = null; const delivered = []; for (let i = 0; i < 40; i++) { const r = await call(9475, M, "POST", ENC, { number: 1 }); if (r.status === 200) { ok++; delivered.push(...ids(r)); if (first) first.after = true; } else if (!first) first = { status: r.status, msg: r.json && r.json.message }; }
    const alive = (await call(9475, M, "GET", STATUS)).status; await k.stop(); const j = fs.readFileSync(J, "utf8");
    chk("G4 Günlük yazılamayınca anahtar verilmiyor (503, kalıcı); verilenlerin hepsi günlükte", ok > 0 && ok < 40 && first && first.status === 503 && !first.after && /günlü/.test(first.msg) && alive === 200 && delivered.every((x) => j.includes(x)), `${ok} teslimden sonra ${first && first.status}, sonrakiler de ret; durum uç noktası ${alive}`);
  }
  // ══ G5 ══
  {
    const crl = path.join(PKI, "crl", "ca-crl.pem"), ks = save(mk(50)), k = await kme(9476, [`--keystore=${ks}`, `--crl=${crl}`]), a = ids(await call(9476, M, "POST", ENC, { number: 10 })), ag = new https.Agent({ keepAlive: true, maxSockets: 1 });
    const fp = () => new Promise((r) => { const s = tls.connect({ host: "127.0.0.1", port: 9476, servername: "localhost", ca: fs.readFileSync(CA), ...M }, () => { r(s.getPeerCertificate().fingerprint256); s.destroy(); }); s.on("error", () => r(null)); }), file = () => new crypto.X509Certificate(fs.readFileSync(path.join(PKI, "localhost-cert.pem"))).fingerprint256;
    const p1 = (await call(9476, M, "GET", STATUS, null, ag)).port, f0 = await fp(); issue("server", "localhost"); const f1 = file(), t0 = Date.now(); let ms = null; while (Date.now() - t0 < 10000) { if ((await fp()) === f1) { ms = Date.now() - t0; break; } await sleep(100); }
    const st = (await call(9476, M, "GET", STATUS, null, ag)), d = await call(9476, S, "POST", DEC, ref(a));
    // eşleşmeyen çift: yalnız anahtar değişiyor
    const keyOld = fs.readFileSync(path.join(PKI, "localhost-key.pem")); ssl(["ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", path.join(PKI, "localhost-key.pem")]); await sleep(4500); const f2 = await fp(); fs.writeFileSync(path.join(PKI, "localhost-key.pem"), keyOld);
    // CRL yenilenince sertifika geri dönmemeli
    issue("client", "SAE-TEMP"); const rv = sh("revoke_cert.sh", [PKI, path.join(PKI, "SAE-TEMP-cert.pem")]); for (let i = 0; i < 60 && !/CRL yeniden yüklendi/.test(k.log); i++) await sleep(100); const f3 = await fp(), tmp = await call(9476, cr("SAE-TEMP"), "GET", STATUS);
    await k.stop(); chk("G5 Sunucu sertifikası çalışırken yenileniyor; havuz, yarı-açık ve açık bağlantı korunuyor; eşleşmeyen çift ve CRL yenilemesi bozmuyor", f0 !== f1 && ms != null && ms < 6000 && st.port === p1 && st.json.stored_key_count === 40 && st.json.status_extension.half_open_count === 10 && ids(d).length === 10 && f2 === f1 && rv.status === 0 && f3 === f1 && tmp.status !== 200, `yeni sertifika ${ms} ms sonra; stok 40 → ${st.json && st.json.stored_key_count}, yarı-açık ${ids(d).length}/10; açık bağlantı ${st.port === p1 ? "sürdü" : "koptu"}; eşleşmeyen anahtar: ${f2 === f1 ? "yüklenmedi" : "HATA"}; CRL sonrası ${f3 === f1 ? "aynı sertifika" : "ESKİ SERTİFİKA"}, iptal edilen istemci ${tmp.status || tmp.err}`);
  }
  // ══ G6 ══
  {
    const f = path.join(PKI, "SAE-MASTER-cert.pem"), key = path.join(PKI, "SAE-MASTER-key.pem"); let missing = 0, polls = 0, mismatch = 0;
    for (let i = 0; i < 3; i++) { const p = spawn(path.join(TOOLS, "rotate_cert.sh"), [PKI, "client", "SAE-MASTER", "7"], { stdio: "ignore" }); let ex = null; p.on("exit", (c) => (ex = c)); while (ex == null) { polls++; try { const c = fs.readFileSync(f), y = fs.readFileSync(key); if (!new crypto.X509Certificate(c).checkPrivateKey(crypto.createPrivateKey(y))) mismatch++; } catch (_) { missing++; } await sleep(1); } if (ex !== 0) missing += 1e6; }
    const before = [fs.readFileSync(f, "utf8"), fs.readFileSync(key, "utf8")], serial = new crypto.X509Certificate(before[0]).serialNumber, bad = sh("rotate_cert.sh", [PKI, "client", "SAE-MASTER", "gecersiz-gun", "--revoke-old"]), same = fs.readFileSync(f, "utf8") === before[0] && fs.readFileSync(key, "utf8") === before[1], idx = fs.readFileSync(path.join(PKI, "ca-db", "index.txt"), "utf8").split("\n").find((l) => l.toUpperCase().includes("\t" + serial.toUpperCase() + "\t")) || "";
    chk("G6 rotate_cert.sh: dosya hiçbir an yok değil; başarısız yenilemede eski çift yerinde, --revoke-old yine iptal ediyor", missing === 0 && polls > 100 && bad.status !== 0 && same && idx.startsWith("R"), `${polls} okuma, eksik ${missing}, eşleşmeyen çift anı ${mismatch}; başarısız yenileme çıkış ${bad.status}, dosyalar ${same ? "aynı" : "DEĞİŞTİ"}, eski sertifika ${idx[0] === "R" ? "iptal" : "GEÇERLİ"}`);
  }
  // ══ G7, G8 ══ sınıf doğrudan, benzetilmiş saatle
  const load = (clock) => { const src = fs.readFileSync(SRC, "utf8"), a = src.indexOf("class KMEKeyStore {"), b = src.indexOf("class KMEError extends Error"), err = src.slice(b, src.indexOf("\n}\n", b) + 3), c = { Buffer, Date: { now: () => clock.t }, Map, Object, Array, String, Number, Math }; vm.createContext(c); vm.runInContext(`const HALF_OPEN_TTL_MS = 300000;\n${err}\n${src.slice(a, b)}\nthis.K = KMEKeyStore;`, c); return c.K; };
  {
    const clock = { t: 1.8e12 }, K = load(clock), st = new K({ keyMaxAgeMs: 60000 }), rnd = (() => { let s = 99; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); })(); let ref0 = [], n = 0, bad = 0, taken = 0, aged = 0;
    const expire = () => { const l = ref0.length; ref0 = ref0.filter((e) => clock.t - e.b < 60000); aged += l - ref0.length; };
    for (let i = 0; i < 40000; i++) {
      const u = rnd(); clock.t += Math.floor(rnd() * 120);
      if (u < 0.3) { const x = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => ({ key_ID: `k${n++}`, sizeBits: rnd() < 0.7 ? 256 : 128, producedAtMs: clock.t - Math.floor(rnd() * 70000), source: rnd() < 0.5 ? "leo" : undefined })); st.loadFromExport({ routes: { [ROUTE]: x.map((e) => ({ ...e, key: Buffer.alloc(e.sizeBits / 8, 7).toString("base64") })) } }); for (const e of x) ref0.push({ id: e.key_ID, s: e.sizeBits, b: e.producedAtMs, src: e.source || "unlabelled" }); expire(); }
      else if (u < 0.75) { expire(); const size = rnd() < 0.7 ? 256 : 128, want = 1 + Math.floor(rnd() * 3), c = ref0.filter((e) => e.s === size), exp = c.length >= want ? c.slice(0, want).map((e) => e.id) : null; let got = null; try { got = st.takeForMaster(ROUTE, want, size).map((k) => k.key_ID); } catch (_) { /* stok yok */ } if (JSON.stringify(got) !== JSON.stringify(exp)) bad++; if (exp) { taken += want; ref0 = ref0.filter((e) => !exp.includes(e.id)); if (rnd() < 0.8) st.takeForSlave(ROUTE, exp); } }
      else { expire(); const a = st.availableCount(ROUTE), src = st.storedBySource(ROUTE), es = {}; for (const e of ref0) es[e.src] = (es[e.src] || 0) + 1; if (a !== ref0.length || st.countOfSize(ROUTE, 256) !== ref0.filter((e) => e.s === 256).length || ["leo", "unlabelled"].some((k) => (src[k] || 0) !== (es[k] || 0)) || (ref0.length && st.defaultSize(ROUTE, 64) !== ref0[0].s) || st.expiredAgedCount !== aged) bad++; }
    }
    const q = st.unissued[ROUTE].length - st.head[ROUTE], h = st.ageHeap[ROUTE].length; chk("G7 40 000 rastgele işlemde sıra, sayaçlar ve ömür referans modelle aynı; iç diziler sınırlı", bad === 0 && taken > 5000 && aged > 1000 && q <= 2 * ref0.length + 1100 && h <= 2 * ref0.length + 1100 + 5, `uyuşmazlık ${bad}; verilen ${taken}, ömrü dolan ${aged}, kalan ${ref0.length}; kuyruk ${q}, yığın ${h}`);
  }
  {
    const cost = (n) => { const clock = { t: 1.8e12 }, K = load(clock), st = new K({ keyMaxAgeMs: 86400e3 }); st.loadFromExport(mk(n, { producedAtMs: clock.t })); const t = [], s = []; for (let i = 0; i < 500; i++) { let a = process.hrtime.bigint(); st.takeForMaster(ROUTE, 1, null); t.push(Number(process.hrtime.bigint() - a) / 1e3); a = process.hrtime.bigint(); st.availableCount(ROUTE); st.storedBySource(ROUTE); s.push(Number(process.hrtime.bigint() - a) / 1e3); } const med = (x) => x.sort((p, q) => p - q)[x.length >> 1]; return { enc: med(t), status: med(s) }; };
    cost(1000); const a = cost(1000), b = cost(100000); chk("G8 100 000 anahtarda ömür açıkken enc ve durum sayaçları 1000 anahtardakinin 20 katını aşmıyor (eskiden ~100×) ve < 0,2 ms", b.enc < 200 && b.status < 200 && b.enc < 20 * Math.max(a.enc, 2) && b.status < 20 * Math.max(a.status, 2), `enc ${a.enc.toFixed(1)} → ${b.enc.toFixed(1)} µs, durum ${a.status.toFixed(1)} → ${b.status.toFixed(1)} µs`);
  }
  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length; fs.writeFileSync(path.join(__dirname, "reports", "kme_restart_rotation.json"), JSON.stringify(out, null, 2));
  for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`); console.log(`\n${out.passed}/${out.total} geçti`); process.exit(out.passed === out.total ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
