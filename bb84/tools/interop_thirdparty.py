#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
# SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
"""
interop_thirdparty.py — ETSI GS QKD 014 KME'mizin ve istemci kütüphanemizin BAŞKALARININ yazdığı yazılımlarla sınanması.

Depodaki etsi014_interop_test.js'in "bağımsız referans KME"si bu depoda yazılmıştır; bu araç başka yazarların açık kaynak
yazılımlarını kullanır (depoya KOPYALANMAZ; --ext dizinine klonlanır, commit'leri rapora yazılır):
  • qkdsec (John Jepsen, Apache-2.0): ETSI 014 v1.1.1 istemcisi, "doctor" uyumluluk sondası ve Flask sahte KME'si
  • etsi-qkd-014-client (Yoann Piétri, LGPL-3.0): ETSI 014 Python istemcisi

  T1 qkdsec doctor → bizim KME (mTLS): tüm sondalar; her sonuç, ETSI GS QKD 014 V1.1.1'in yanıt tablolarıyla birlikte raporlanır.
  T2 qkdsec istemcisi doğru kimliklerle: master enc_keys, slave dec_keys → aynı baytlar; master kimliğiyle dec_keys → 401
     (V1.1.1 §5.4: istekte bulunan, Get key'de verilen SAE değilse 401); reddedilen anahtar sonra gerçek slave'e verilir.
  T3 etsi-qkd-014-client → bizim KME: status (§6.1 alanları), Get key (POST number/size), Get key with key IDs → aynı baytlar;
     bilinmeyen key_ID → 400 ve {message}.
  T4 Bizim istemci kütüphanemiz (etsi014_client_lib.js runFlow, §6 şema denetimleriyle) → qkdsec'in sahte KME'si (mTLS'le).

Kullanım:  python3 bb84/tools/interop_thirdparty.py --ext=/path/to/ext   (ext/qkdsec, ext/etsi014client klonları; /tmp/pki)
Çıktı: bb84/reports/interop_thirdparty.json, docs/INTEROP_THIRDPARTY.md. npm test'e dahil değil (ağdan klon gerektirir).
"""
from __future__ import annotations

import base64
import json
import os
import ssl
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARGS = dict(a[2:].split("=", 1) for a in sys.argv[1:] if a.startswith("--") and "=" in a)
EXT = ARGS.get("ext", "/home/claude/ext")
PKI = ARGS.get("pki", "/tmp/pki")
OUR_PORT, MOCK_PORT = 9470, 9471
REQS = os.path.join(PKI, "reqs")
CA = os.path.join(PKI, "ca-cert.pem")
MASTER = (os.path.join(REQS, "SAE-MASTER-cert.pem"), os.path.join(REQS, "SAE-MASTER-key.pem"))
SLAVE = (os.path.join(REQS, "SAE-ANK-cert.pem"), os.path.join(REQS, "SAE-ANK-key.pem"))
sys.path[:0] = [os.path.join(EXT, "qkdsec", "src"), os.path.join(EXT, "etsi014client")]

from qkdsec.client import ETSI014Client, KMEHTTPError  # noqa: E402
from qkdsec.doctor import run_all  # noqa: E402
from etsi_qkd_014_client.client import QKD014Client  # noqa: E402

out = {"generatedAt": datetime.now(timezone.utc).isoformat(), "thirdParty": {}, "checks": [], "doctor": None}


def chk(name, ok, detail):
    out["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
    print(f"{'✓' if ok else '✗'} {name}\n    {detail}")


def git_head(d):
    try:
        h = subprocess.run(["git", "-C", d, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
        u = subprocess.run(["git", "-C", d, "remote", "get-url", "origin"], capture_output=True, text=True).stdout.strip()
        return {"commit": h, "origin": u}
    except Exception as e:  # noqa: BLE001
        return {"commit": None, "error": str(e)}


out["thirdParty"] = {"qkdsec": {**git_head(os.path.join(EXT, "qkdsec")), "license": "Apache-2.0"},
                     "etsi-qkd-014-client": {**git_head(os.path.join(EXT, "etsi014client")), "license": "LGPL-3.0"}}

# ── Bizim KME ──
ks = os.path.join(EXT, "interop_keystore.json")
with open(ks, "w") as fh:
    json.dump({"routes": {"ANK-MASTER": [{"key_ID": str(uuid.uuid4()), "key": base64.b64encode(os.urandom(32)).decode(), "sizeBits": 256, "blockIndex": i + 1}
                                         for i in range(300)]}}, fh)
kme = subprocess.Popen(["node", os.path.join(ROOT, "bb84", "etsi014_kme_server.js"), f"--port={OUR_PORT}", f"--keystore={ks}",
                        f"--cert={os.path.join(REQS, 'localhost-cert.pem')}", f"--key={os.path.join(REQS, 'localhost-key.pem')}", f"--ca={CA}"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
mock_server = None
try:
    base = f"https://localhost:{OUR_PORT}"
    m = ETSI014Client(base, client_cert=MASTER, verify=CA)
    s = ETSI014Client(base, client_cert=SLAVE, verify=CA)
    for _ in range(50):
        try:
            m.status_raw("SAE-ANK")
            break
        except Exception:  # noqa: BLE001
            time.sleep(0.2)

    # ══ T1 ══
    rep = run_all(m, "SAE-ANK")
    probes = [{"name": r.name, "status": r.status.value, "summary": r.summary, "spec": r.spec_section} for r in rep.results]
    out["doctor"] = probes
    by = {p["name"]: p for p in probes}
    # V1.1.1 Tablo 4/6/8: yanıt kodları yalnız 400, 401, 503 (404 tanımlı değil); §5.4: dec_keys yalnız Get key'de verilen slave'e
    expected_non_pass = {"error_contract_404", "dec_keys_roundtrip"}
    others_pass = all(p["status"] == "pass" for p in probes if p["name"] not in expected_non_pass)
    chk("T1 qkdsec doctor (master kimliğiyle) → bizim KME: spesifikasyonla çelişmeyen her sonda PASS; iki sapma V1.1.1'e dayanıyor",
        others_pass and by.get("error_contract_404", {}).get("status") == "warn" and by.get("dec_keys_roundtrip", {}).get("status") in ("fail", "warn") and "401" in by["dec_keys_roundtrip"]["summary"],
        " · ".join(f"{p['name']} {p['status'].upper()}" for p in probes) +
        " — error_contract_404: sonda 404 bekliyor, V1.1.1 tabloları yalnız 400/401/503 tanımlar (400 döndük); dec_keys_roundtrip: sonda anahtarı master "
        "kimliğiyle geri istiyor, V1.1.1 §5.4 bunu 401 ile reddetmeyi gerektirir (401 döndük; doğru kimliklerle gidiş-dönüş T2'de)")

    # ══ T2 ══
    keys = m.get_enc_keys("SAE-ANK", number=3, size=256)
    got = s.get_dec_keys("SAE-MASTER", key_ids=[k.key_id for k in keys])
    same = {k.key_id: k.key for k in keys} == {k.key_id: k.key for k in got}
    k2 = m.get_enc_keys("SAE-ANK", number=1)[0]
    code = None
    try:
        m.get_dec_keys("SAE-ANK", key_ids=[k2.key_id])
    except KMEHTTPError as e:
        code = e.status_code
    later = s.get_dec_keys("SAE-MASTER", key_ids=[k2.key_id])
    chk("T2 qkdsec istemcisi doğru kimliklerle: master enc_keys → slave dec_keys aynı 3 anahtar; master kimliğiyle dec_keys 401, anahtar sonra gerçek slave'e veriliyor",
        same and len(got) == 3 and code == 401 and len(later) == 1 and later[0].key == k2.key,
        f"gidiş-dönüş aynı: {same} ({len(got)} anahtar); master kimliğiyle dec → HTTP {code}; ardından slave → {len(later)} anahtar, aynı: {later[0].key == k2.key if later else None}")

    # ══ T3 ══
    nm = QKD014Client(f"localhost:{OUR_PORT}", MASTER[0], MASTER[1], CA)
    ns = QKD014Client(f"localhost:{OUR_PORT}", SLAVE[0], SLAVE[1], CA)
    c1, st = nm.get_status("SAE-ANK")
    c2, kc = nm.get_key("SAE-ANK", number=2, size=256)
    ids = [k["key_ID"] if isinstance(k, dict) else getattr(k, "key_ID", None) or getattr(k, "key_id", None) for k in kc.keys] if c2 == 200 else []
    mk = {i: (k["key"] if isinstance(k, dict) else getattr(k, "key", None)) for i, k in zip(ids, kc.keys)} if c2 == 200 else {}
    c3, kc2 = ns.get_key_with_key_IDs("SAE-MASTER", ids)
    sk = {(k["key_ID"] if isinstance(k, dict) else getattr(k, "key_ID", None) or getattr(k, "key_id", None)): (k["key"] if isinstance(k, dict) else getattr(k, "key", None))
          for k in kc2.keys} if c3 == 200 else {}
    c4, err = ns.get_key_with_key_IDs("SAE-MASTER", [str(uuid.uuid4())])
    chk("T3 etsi-qkd-014-client → bizim KME: status alanları ayrıştırılıyor; Get key (POST) 2 anahtar; slave Get key with key IDs aynı baytlar; bilinmeyen key_ID 400 + message",
        c1 == 200 and st.key_size == 256 and c2 == 200 and len(ids) == 2 and c3 == 200 and mk == sk and c4 == 400 and isinstance(getattr(err, "message", None), str),
        f"status HTTP {c1} (key_size {getattr(st, 'key_size', None)}, stored {getattr(st, 'stored_key_count', None)}); Get key HTTP {c2}, {len(ids)} anahtar; "
        f"Get key with key IDs HTTP {c3}, aynı: {mk == sk}; bilinmeyen key_ID → HTTP {c4} ({str(getattr(err, 'message', ''))[:60]}…)")

    # ══ T4 ══
    from werkzeug.serving import make_server  # Flask'ın bağımlılığı
    from qkdsec.mock._server import create_app
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(os.path.join(REQS, "localhost-cert.pem"), os.path.join(REQS, "localhost-key.pem"))
    ctx.load_verify_locations(CA)
    ctx.verify_mode = ssl.CERT_REQUIRED
    mock_server = make_server("127.0.0.1", MOCK_PORT, create_app(), ssl_context=ctx)
    threading.Thread(target=mock_server.serve_forever, daemon=True).start()
    js = ("const L=require(%s);(async()=>{const cfg=L.loadCerts({serverCaPath:%s,master:{baseUrl:%s,saeId:'SAE-MASTER',certPath:%s,keyPath:%s},"
          "slave:{baseUrl:%s,saeId:'SAE-ANK',certPath:%s,keyPath:%s},decPathSaeId:'SAE-MASTER',number:3});"
          "const r=await L.runFlow(cfg);console.log(JSON.stringify(r));})().catch(e=>{console.log(JSON.stringify({error:String(e)}))})") % tuple(
        json.dumps(x) for x in (os.path.join(ROOT, "bb84", "etsi014_client_lib.js"), CA, f"https://localhost:{MOCK_PORT}", MASTER[0], MASTER[1],
                                f"https://localhost:{MOCK_PORT}", SLAVE[0], SLAVE[1]))
    r4 = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, timeout=60).stdout.strip().splitlines()[-1])
    chk("T4 Bizim istemci kütüphanemiz (runFlow, §6 şema denetimleri) → qkdsec sahte KME'si (mTLS): status, enc_keys, dec_keys, anahtarlar birebir",
        r4.get("allPassed") is True and r4.get("keyMatch", {}).get("allMatch") is True,
        " · ".join(f"{c['name'][:40]}: {'✓' if c['ok'] else '✗'}" for c in r4.get("checks", [])) or r4.get("error", "?"))
finally:
    if mock_server is not None:
        mock_server.shutdown()
    kme.terminate()
    try:
        os.remove(ks)
    except OSError:
        pass

out["passed"] = sum(c["ok"] for c in out["checks"])
out["total"] = len(out["checks"])
with open(os.path.join(ROOT, "bb84", "reports", "interop_thirdparty.json"), "w") as fh:
    json.dump(out, fh, indent=2, ensure_ascii=False)

# ── Rapor ──
tp = out["thirdParty"]
L = ["# Interoperability with third-party ETSI GS QKD 014 software", "",
     f"Generated by `bb84/tools/interop_thirdparty.py` on {out['generatedAt'][:10]}. The repository's own interop test (`bb84/etsi014_interop_test.js`) uses a "
     "reference KME written in this repository; here the counterparts are open-source projects by other authors, run locally against the KME and client of "
     "this repository over mutual TLS. Their code is not copied into the repository.", "",
     "| Project | Author / licence | Commit |", "|---|---|---|",
     f"| [qkdsec]({tp['qkdsec'].get('origin')}) (client, `doctor` conformance probe, Flask mock KME) | John Jepsen, Apache-2.0 | `{(tp['qkdsec'].get('commit') or '')[:10]}` |",
     f"| [etsi-qkd-014-client]({tp['etsi-qkd-014-client'].get('origin')}) | Yoann Piétri, LGPL-3.0 | `{(tp['etsi-qkd-014-client'].get('commit') or '')[:10]}` |", "",
     "## Results", ""]
for c in out["checks"]:
    L.append(f"- {'✓' if c['ok'] else '✗'} **{c['name']}** — {c['detail']}")
L += ["", "## qkdsec doctor against this KME", "", "| Probe | Spec section | Result | Summary |", "|---|---|---|---|"]
for p in out["doctor"] or []:
    L.append(f"| `{p['name']}` | {p['spec'] or ''} | {p['status'].upper()} | {p['summary']} |")
L += ["", "Two probes do not pass, and in both cases this KME follows the text of ETSI GS QKD 014 V1.1.1 rather than the probe: the response tables of all three "
      "methods define only 400, 401 and 503 (no 404), and §5.4 requires a 401 when the SAE asking for keys by ID is not the one named in the Get key request; "
      "the probe asks for the keys back with the master's own certificate. With the slave's certificate the round trip succeeds (T2).", "",
      "## Findings that changed this repository", "",
      "1. The test PKI's root CA had no `keyUsage` extension (RFC 5280 §4.2.1.3 requires it in CA certificates). Python 3.13's strict X.509 verification "
      "refused the KME's certificate chain before any request. `pki_tools/ca_init.sh`, `sign_csr.sh` and `generate_demo_pki.sh` now set `keyUsage` "
      "(CA: keyCertSign, cRLSign; leaf: digitalSignature, keyEncipherment), and the test runner regenerates an old test PKI.",
      "2. `dec_keys` did not check that the caller was the slave named in the matching `enc_keys` request: the master could fetch (and so consume) the slave's copy. "
      "It now answers 401 as §5.4 requires, and validates every requested key_ID before handing out any (a bad key_ID no longer leaves earlier ones half-delivered).", "",
      "## What this does not show", "",
      "- No vendor KME or QKD device was involved; the counterparts are open-source software. Hardware-vendor interoperability (e.g. an ETSI plugfest) is not covered.",
      "- ETSI's draft OpenAPI description (edition 2) could not be fetched from forge.etsi.org in this environment, so responses were not validated against it.",
      "- Multicast keys (`additional_slave_SAE_IDs`) are not supported by this KME and were not tested.", ""]
with open(os.path.join(ROOT, "docs", "INTEROP_THIRDPARTY.md"), "w") as fh:
    fh.write("\n".join(L))
print(f"\n{out['passed']}/{out['total']} denetim geçti")
sys.exit(0 if out["passed"] == out["total"] else 1)
