#!/usr/bin/env node
"use strict";
/**
 * soak_kme.js — KME'nin uzun süreli yük altında davranışı (varsayılan 30 dakika)
 * ═══════════════════════════════════════════════════════════════════
 * KME ayrı bir süreçte, mTLS ile (test PKI'sı /tmp/pki, npm test kurar): 10 000 anahtarlık keystore + sürekli beslenen gelen
 * kutusu (üretim anı = bırakılış anı; üretici havuzu ~15 000 anahtarda tutar, gerçek bir bağlantı gibi), kullanılmamış anahtar
 * ömrü 600 s, yarı-açık ömrü 60 s, --retired-max=50 000 (yaklaşık 3. dakikada dolar; sonrası uzun süreli durumdur), --retired-state
 * ve keystore temizliği. Yük açık döngülü: sabit hızla (vars. 300 çift/s) enc_keys + dec_keys; çiftlerin %5'i yarı-açık bırakılır
 * (ömrü dolsun diye). 10 s'de bir: KME'nin bellek (RSS, yığın dışı dahil), açık dosya sayısı, işlemci, günlük ve keystore boyları,
 * /status sayaçları; pencere başına çift gecikmesi (p50 / p99 / en çok), hata, tekrar ve uyuşmazlık.
 *   S1 Hiç hata yok (200 dışı yanıt, bağlantı hatası), hiçbir anahtar iki kez verilmedi, master ile slave aynı anahtarı aldı.
 *   S2 Bellek sınırlı: emekli kümesi sınıra dayandıktan sonraki örneklerin ikinci yarısının RSS'i birinci yarınınkinden en çok %10 fazla.
 *   S3 Tanıtıcı sızıntısı yok: soket olmayan açık tanıtıcılar sabit (en çok 4 fark, son çeyrek ortalaması ikinci çeyreğinkinden en çok
 *      0,5 fazla); soketler istemci havuzlarının sınırını (2 × 16) ve dinleyiciyi aşmıyor.
 *   S4 Gecikme kaymıyor: son çeyreğin p99'u, ilk çeyreğinkinin en çok 2 katı.
 *   S5 Diskteki durum sınırlı: gelen kutusu günlüğü iki parçada kalıyor, keystore günlüğü anahtar başına en çok iki satır.
 *   S6 Uzun süreli durum gerçekten sınandı: emekli kümesi sınıra dayandı (su seviyesi yükseldi), gelen kutusu günlüğü parça
 *      değiştirdi, yarı-açık anahtarların ömrü doldu, keystore dosyası yeniden yazıldı.
 * KULLANIM: node bb84/tools/soak_kme.js [--minutes=30] [--rate=300] → bb84/reports/soak_kme.json, docs/SOAK_KME.md
 */
const fs = require("fs"), os = require("os"), path = require("path"), https = require("https"), crypto = require("crypto");
const { spawn } = require("child_process");
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const MIN = Number(args.minutes || 30), RATE = Number(args.rate || 300), PORT = Number(args.port || 9500), SAMPLE_MS = 10000, RETIRED_MAX = Number(args["retired-max"] || 50000), POOL = 15000;
const BB = path.resolve(__dirname, ".."), SRC = path.join(BB, "etsi014_kme_server.js"), PKI = "/tmp/pki", REQS = path.join(PKI, "reqs"), ROUTE = "ANK-MASTER";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kme-soak-")), KS = path.join(TMP, "ks", "export.json"), INBOX = path.join(TMP, "inbox");
fs.mkdirSync(path.dirname(KS)); fs.mkdirSync(INBOX);
const mk = (n, t) => Array.from({ length: n }, (_, i) => ({ key_ID: crypto.randomUUID(), key: crypto.randomBytes(32).toString("base64"), sizeBits: 256, blockIndex: i + 1, ...(t != null ? { producedAtMs: t } : {}) }));
fs.writeFileSync(KS, JSON.stringify({ routes: { [ROUTE]: mk(10000) } }), { mode: 0o600 });
const ca = fs.readFileSync(path.join(PKI, "ca-cert.pem")), cred = (cn) => ({ cert: fs.readFileSync(path.join(REQS, `${cn}-cert.pem`)), key: fs.readFileSync(path.join(REQS, `${cn}-key.pem`)), ca });
const agM = new https.Agent({ keepAlive: true, maxSockets: 16, ...cred("SAE-MASTER") }), agS = new https.Agent({ keepAlive: true, maxSockets: 16, ...cred("SAE-ANK") });
const call = (agent, method, p, body) => new Promise((ok) => {
  const d = body ? JSON.stringify(body) : null, t = process.hrtime.bigint();
  const q = https.request({ host: "127.0.0.1", servername: "localhost", port: PORT, method, path: p, agent, timeout: 10000, headers: d ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(d) } : {} }, (r) => {
    let s = ""; r.on("data", (c) => { s += c; }); r.on("end", () => { let j = null; try { j = JSON.parse(s); } catch (_) { /* ham */ } ok({ status: r.statusCode, json: j, ms: Number(process.hrtime.bigint() - t) / 1e6 }); }); r.on("error", () => ok({ status: 0, ms: 0 }));
  });
  q.on("error", (e) => ok({ status: 0, err: e.code, ms: 0 })); q.on("timeout", () => q.destroy(new Error("zaman aşımı"))); if (d) q.write(d); q.end();
});
const ENC = "/api/v1/keys/SAE-ANK/enc_keys", DEC = "/api/v1/keys/SAE-MASTER/dec_keys", STATUS = "/api/v1/keys/SAE-ANK/status";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const proc = (pid) => { const st = fs.readFileSync(`/proc/${pid}/status`, "utf8");
  // açık tanıtıcılar ikiye ayrılır: soketler (istemci bağlantıları, yük anlık yükselince istemci havuzu yeni bağlantı açar) ve geri kalanı
  let sockets = 0, files = 0; for (const f of fs.readdirSync(`/proc/${pid}/fd`)) { let l = ""; try { l = fs.readlinkSync(`/proc/${pid}/fd/${f}`); } catch (_) { continue; } if (l.startsWith("socket:")) sockets++; else files++; }
  return { rssMB: +(/VmRSS:\s+(\d+)/.exec(st)[1] / 1024).toFixed(1), fds: sockets + files, fdFiles: files, fdSockets: sockets }; };
const size = (f) => { try { return fs.statSync(f).size; } catch (_) { return 0; } }, lines = (f) => { try { return fs.readFileSync(f, "latin1").split("\n").filter(Boolean).length; } catch (_) { return 0; } };
const pct = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(2); };

(async () => {
  const kme = spawn(process.execPath, [SRC, `--port=${PORT}`, `--keystore=${KS}`, `--keystore-inbox=${INBOX}`, "--key-max-age-s=600", "--half-open-ttl-s=60", "--max-key-count=30000", `--retired-max=${RETIRED_MAX}`, `--retired-state=${path.join(TMP, "retired.json")}`,
    `--cert=${path.join(REQS, "localhost-cert.pem")}`, `--key=${path.join(REQS, "localhost-key.pem")}`, `--ca=${path.join(PKI, "ca-cert.pem")}`], { stdio: ["ignore", "pipe", "pipe"] });
  process.on("exit", () => { try { kme.kill("SIGKILL"); } catch (_) { /* bitti */ } });
  process.on("uncaughtException", (e) => { console.error(e); process.exit(1); });
  let klog = ""; kme.stdout.on("data", (x) => { klog += x; if (klog.length > 1e5) klog = klog.slice(-5e4); }); kme.stderr.on("data", (x) => { klog += x; if (klog.length > 1e5) klog = klog.slice(-5e4); });
  for (let i = 0; i < 300 && !/dinliyor/.test(klog); i++) await sleep(50);
  if (!/dinliyor/.test(klog)) { console.error(klog); process.exit(1); }
  const T0 = Date.now(), END = T0 + MIN * 60000, seen = new Set(), win = { lat: [], err: 0, n: 0 }, tot = { pairs: 0, err: 0, dup: 0, mismatch: 0, halfOpen: 0, errCodes: {} };
  const samples = []; let stop = false, dropN = 0;
  // üretici: 100'lük dosyalar, en çok hızın %115'i kadar; havuz (üretilen − verilen) POOL'a ulaşınca bekler
  const producer = (async () => { const every = 100 / (RATE * 1.15) * 1000; let next = Date.now();
    while (!stop) { if (10000 + 100 * dropN - seen.size >= POOL) { await sleep(every); next = Date.now(); continue; }
      const n = `${Date.now()}-${dropN++}`, t = path.join(INBOX, `.${n}.tmp`); fs.writeFileSync(t, JSON.stringify({ routes: { [ROUTE]: mk(100, Date.now()) } }), { mode: 0o600 }); fs.renameSync(t, path.join(INBOX, `${n}.json`)); next += every; await sleep(Math.max(0, next - Date.now())); } })();
  // açık döngülü yük
  const pair = async (i) => {
    const t = process.hrtime.bigint(), e = await call(agM, "POST", ENC, { number: 1 });
    if (e.status !== 200) { tot.err++; win.err++; tot.errCodes[e.status || e.err] = (tot.errCodes[e.status || e.err] || 0) + 1; return; }
    const k = e.json.keys[0]; if (seen.has(k.key)) tot.dup++; seen.add(k.key);
    if (i % 20 === 7) { tot.halfOpen++; return; } // yarı-açık bırak
    const d = await call(agS, "POST", DEC, { key_IDs: [{ key_ID: k.key_ID }] });
    if (d.status !== 200) { tot.err++; win.err++; tot.errCodes["dec" + (d.status || d.err)] = (tot.errCodes["dec" + (d.status || d.err)] || 0) + 1; return; }
    if (d.json.keys[0].key !== k.key) tot.mismatch++;
    tot.pairs++; win.n++; win.lat.push(Number(process.hrtime.bigint() - t) / 1e6);
  };
  const load = (async () => { let i = 0; const inflight = new Set(); const t0 = Date.now();
    while (Date.now() < END) { const due = t0 + (i * 1000) / RATE, w = due - Date.now(); if (w > 0) await sleep(w);
      const p = pair(i++).finally(() => inflight.delete(p)); inflight.add(p); if (inflight.size > 2000) await Promise.race(inflight); }
    await Promise.all(inflight); })();
  // örnekleme
  const sampler = (async () => { let cpu0 = null;
    while (!stop) { await sleep(SAMPLE_MS); const p = proc(kme.pid), st = await call(agM, "GET", STATUS), x = (st.json && st.json.status_extension) || {};
      const cpuS = (() => { const s = fs.readFileSync(`/proc/${kme.pid}/stat`, "utf8").split(") ")[1].split(" "); return (+s[11] + +s[12]) / 100; })();
      const row = { tMin: +((Date.now() - T0) / 60000).toFixed(2), rssMB: p.rssMB, fds: p.fds, fdFiles: p.fdFiles, fdSockets: p.fdSockets, cpuPct: cpu0 == null ? null : +(100 * (cpuS - cpu0) / (SAMPLE_MS / 1000)).toFixed(1),
        pairs: win.n, pairsPerS: +(win.n / (SAMPLE_MS / 1000)).toFixed(1), p50: pct(win.lat, 0.5), p99: pct(win.lat, 0.99), max: win.lat.length ? +Math.max(...win.lat).toFixed(1) : null, err: win.err,
        stored: st.json ? st.json.stored_key_count : null, halfOpen: x.half_open_count, retired: x.retired_ids, watermark: x.import_watermark_ms, expiredHalfOpen: x.expired_half_open_count,
        scrubs: x.keystore_scrub ? x.keystore_scrub.rewrites : null, ksJournalLines: lines(path.join(TMP, "ks", "kme-issued.journal")),
        inboxJournalKB: +((size(`${INBOX}.kme-issued.journal`) + size(`${INBOX}.kme-issued.journal.1`)) / 1024).toFixed(0), inboxSegments: fs.existsSync(`${INBOX}.kme-issued.journal.1`) ? 2 : 1, keystoreKB: +(size(KS) / 1024).toFixed(0) };
      cpu0 = cpuS; samples.push(row); win.lat = []; win.err = 0; win.n = 0;
      if (args.verbose) console.error(JSON.stringify(row)); } })();
  await load; stop = true; await producer; await sleep(SAMPLE_MS + 500);
  const rotations = (klog.match(/parça/g) || []).length; kme.kill("SIGTERM"); agM.destroy(); agS.destroy();
  // değerlendirme
  const q = (a, b) => samples.filter((s) => s.tMin > a * MIN && s.tMin <= b * MIN), mean = (a, f) => a.reduce((s, x) => s + f(x), 0) / Math.max(1, a.length);
  const q1 = q(0.05, 0.25), q2 = q(0.25, 0.5), q4 = q(0.75, 1), warm = samples.filter((s) => s.tMin > 2);
  // emekli kümesi sınıra dayandıktan SONRAKİ örnekler ikiye bölünür: ikinci yarı birinciden belirgin büyük olmamalı
  const capAt = samples.findIndex((s) => s.watermark != null), after = capAt >= 0 ? samples.slice(capAt) : [], h = Math.floor(after.length / 2);
  const rss2 = mean(after.slice(0, h), (s) => s.rssMB), rss4 = mean(after.slice(h), (s) => s.rssMB), p99a = mean(q1, (s) => s.p99), p99d = mean(q4, (s) => s.p99);
  const fMin = Math.min(...warm.map((s) => s.fdFiles)), fMax = Math.max(...warm.map((s) => s.fdFiles)), sockMax = Math.max(...warm.map((s) => s.fdSockets)), SOCK_CAP = 2 * 16 + 1; // iki istemci havuzu × 16 + dinleyici
  const fQ2 = mean(q2, (s) => s.fdFiles), fQ4 = mean(q4, (s) => s.fdFiles), last = samples.at(-1), wmRaised = samples.some((s) => s.watermark != null);
  const out = { generatedAt: new Date().toISOString(), setup: { minutes: MIN, ratePairsPerS: RATE, halfOpenShare: 0.05, keystoreKeys: 10000, poolTarget: POOL, keyMaxAgeS: 600, halfOpenTtlS: 60, retiredMax: RETIRED_MAX, maxKeyCount: 30000, node: process.version, cpus: os.cpus().length, cpu: os.cpus()[0].model },
    totals: { ...tot, requestsPerPair: 2, inboxFiles: dropN }, samples, checks: [] };
  const chk = (name, ok, detail) => out.checks.push({ name, ok: !!ok, detail });
  chk("S1 Hata yok, tekrar yok, uyuşmazlık yok", tot.err === 0 && tot.dup === 0 && tot.mismatch === 0 && tot.pairs > RATE * MIN * 60 * 0.9, `${tot.pairs.toLocaleString("tr-TR")} çift + ${tot.halfOpen.toLocaleString("tr-TR")} yarı-açık; hata ${tot.err} ${JSON.stringify(tot.errCodes)}, tekrar ${tot.dup}, uyuşmazlık ${tot.mismatch}`);
  chk("S2 Bellek sınırlı: emekli kümesi sınıra dayandıktan sonra ikinci yarının RSS'i birinci yarınınkinden en çok %10 fazla", capAt >= 0 && after.length >= 20 && rss4 <= rss2 * 1.10,
    capAt < 0 ? "emekli kümesi sınıra dayanmadı" : `sınır ${samples.at(capAt).tMin.toFixed(1)}. dakikada; sonrası ilk yarı ${rss2.toFixed(0)} MB, ikinci yarı ${rss4.toFixed(0)} MB (${(100 * (rss4 / rss2 - 1)).toFixed(1)} %); başta ${samples[0].rssMB} MB, en yüksek ${Math.max(...samples.map((s) => s.rssMB))} MB`);
  chk("S3 Tanıtıcı sızıntısı yok: açık dosya sayısı sabit (en çok 4 fark, son çeyrek ortalaması ikinci çeyreğinkinden en çok 0,5 fazla), soketler istemci havuzunun sınırında", warm.length > 0 && fMax - fMin <= 4 && fQ4 <= fQ2 + 0.5 && sockMax <= SOCK_CAP,
    `dosya ${fMin}–${fMax} (ortalama ikinci çeyrek ${fQ2.toFixed(2)}, son çeyrek ${fQ4.toFixed(2)}); soket en çok ${sockMax} (sınır ${SOCK_CAP}: 2 istemci × 16 bağlantı + dinleyici)`);
  chk("S4 Gecikme kaymıyor: son çeyrek p99'u ilk çeyreğinkinin en çok 2 katı", p99d <= 2 * p99a, `p99 ilk çeyrek ${p99a.toFixed(2)} ms, son çeyrek ${p99d.toFixed(2)} ms; p50 ${mean(q1, (s) => s.p50).toFixed(2)} → ${mean(q4, (s) => s.p50).toFixed(2)} ms; en uzun çift ${Math.max(...samples.map((s) => s.max || 0))} ms`);
  chk("S5 Diskteki durum sınırlı: gelen kutusu günlüğü iki parçada, keystore günlüğü anahtar başına en çok iki satır", last.inboxSegments <= 2 && last.ksJournalLines <= 2 * 10000, `gelen kutusu günlüğü ${last.inboxJournalKB} KB (${last.inboxSegments} parça), keystore günlüğü ${last.ksJournalLines} satır, keystore dosyası ${last.keystoreKB} KB`);
  chk("S6 Uzun süreli durum sınandı: su seviyesi yükseldi, gelen kutusu günlüğü parça değiştirdi, yarı-açık ömrü doldu, keystore yeniden yazıldı", wmRaised && last.inboxSegments === 2 && last.expiredHalfOpen > 0 && last.scrubs > 0,
    `su seviyesi ${wmRaised ? "yükseldi" : "YÜKSELMEDİ"}, emekli izi ${last.retired}; gelen kutusu günlüğü ${last.inboxSegments} parça; ömrü dolan yarı-açık ${last.expiredHalfOpen}; keystore yeniden yazımı ${last.scrubs}; havuz ${Math.min(...warm.map((s) => s.stored))}–${Math.max(...warm.map((s) => s.stored))} anahtar`);
  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
  fs.writeFileSync(path.join(BB, "reports", "soak_kme.json"), JSON.stringify(out, null, 2));
  const every5 = samples.filter((s, i) => i === samples.length - 1 || Math.round(s.tMin * 6) % 30 === 0);
  const T = (h, rows) => `| ${h.join(" | ")} |\n|${h.map(() => "---").join("|")}|\n` + rows.map((r) => `| ${r.join(" | ")} |`).join("\n");
  const md = `# KME under sustained load\n\nGenerated by \`node bb84/tools/soak_kme.js --minutes=${MIN} --rate=${RATE}\` on ${out.generatedAt.slice(0, 10)}. ${os.cpus().length} × ${os.cpus()[0].model}, Node ${process.version}; KME, clients and test PKI on one machine over 127.0.0.1 (mTLS, RSA-4096, connections kept open).\n\n` +
    `Load: ${RATE} key pairs per second at a constant arrival rate for ${MIN} minutes (enc_keys, then dec_keys); every 20th key is left half-open so that the 60 s half-open lifetime expires. A 10,000-key keystore and an inbox fed with 100-key files; the producer keeps about ${POOL.toLocaleString("en-US")} keys in the pool, as a link would. Unused-key lifetime 600 s; \`--retired-max=${RETIRED_MAX.toLocaleString("en-US")}\`, so the retired set reaches its cap within minutes and the rest of the run is the long-run state (import watermark rising, \`--retired-state\` rewritten, inbox journal changing segment).\n\n## Verdicts\n\n` +
    T(["ID", "Claim", "Verdict", "Evidence"], out.checks.map((c) => [c.name.split(" ")[0], c.name.slice(c.name.indexOf(" ") + 1), c.ok ? "**HOLDS**" : "**FAILS**", c.detail])) + "\n\n## Every five minutes\n\n" +
    T(["Minute", "Pairs/s", "p50 (ms)", "p99 (ms)", "Longest (ms)", "RSS (MB)", "Open files", "Sockets", "KME CPU", "Retired IDs", "Inbox journal (KB)"], every5.map((s) => [s.tMin.toFixed(0), s.pairsPerS, s.p50, s.p99, s.max, s.rssMB, s.fdFiles, s.fdSockets, s.cpuPct == null ? "—" : `${s.cpuPct} %`, (s.retired || 0).toLocaleString("en-US"), s.inboxJournalKB])) +
    `\n\nThe ${samples.length} samples of 10 s are in \`bb84/reports/soak_kme.json\`.\n\n## What this does not show\n\n- One machine, loopback: no network delay or loss, and the clients compete with the KME for CPU.\n- ${MIN} minutes, not days: slow leaks below the resolution of this run, clock changes and log rotation are not covered.\n- Keys are random bytes, not QKD output; one route.\n`;
  fs.writeFileSync(path.join(BB, "..", "docs", "SOAK_KME.md"), md);
  for (const c of out.checks) console.log(`${c.ok ? "✓" : "✗"} ${c.name}\n    ${c.detail}`);
  console.log(`\n${out.passed}/${out.total} geçti → bb84/reports/soak_kme.json, docs/SOAK_KME.md`);
  fs.rmSync(TMP, { recursive: true, force: true }); process.exit(out.passed === out.total ? 0 : 1);
})();
