#!/usr/bin/env node
/**
 * etsi014_kme_server.js
 * ═══════════════════════════════════════════════════════════════════
 * PhotonNet — ETSI GS QKD 014 (V1.1.1) UYUMLU KME (Key Management
 * Entity) REST SUNUCUSU — sıfır bağımlılık, saf Node.js `http`/`https`.
 *
 * AMAÇ: PhotonNet tarayıcı simülatörünün ürettiği (KeyPoolBuffer.
 * _finalizeBlock içinde Cascade uzlaşma + Toeplitz gizlilik yükseltmesi
 * ile üretilmiş, GERÇEKTEN güvenli/finite-key-kanıtlı) anahtarları,
 * IBM Quantum Network gibi harici uygulamaların veya VPN/TLS
 * tünellerinin ETSI'nin STANDART REST API'si üzerinden çekebilmesini
 * sağlamak. Bu dosya PhotonNet'in tarayıcı-içi React kodundan TAMAMEN
 * BAĞIMSIZ, gerçek bir HTTP(S) sunucusu olarak ÇALIŞTIRILABİLİR.
 *
 * NEDEN AYRI BİR SUNUCU DOSYASI (React uygulamasının İÇİNE DEĞİL)?
 * PhotonNet.html tek-dosyalık, sunucusuz (serverless), tarayıcıda
 * çalışan bir simülatördür — tarayıcı JS'i bir TCP/HTTP SUNUCUSU AÇAMAZ
 * (soket API'si yok). Gerçek bir KME, fiziksel/ağ-erişimli bir sunucu
 * SÜRECİDİR. Bu yüzden mimari: (1) tarayıcı, üretilen GÜVENLİ anahtarları
 * "🔐 KME Anahtar Deposu (JSON)" düğmesiyle dışa aktarır — bkz.
 * PhotonNet2.jsx KeyDeliveryStore.exportForKME(); (2) bu dosya o JSON'u
 * içe aktarıp GERÇEK bir REST sunucusu olarak servis eder. Bu, gerçek
 * QKD dağıtımlarında da BENZER bir ayrımdır: KME donanımı/yazılımı
 * QKD katmanından (fiber/uydu bağlantısı) ayrı bir süreçtir.
 *
 * STANDART: ETSI GS QKD 014 V1.1.1 (2019-02) "Quantum Key Distribution
 * (QKD); Protocol and data format of REST-based key delivery API".
 * Üç uç nokta:
 *   1) GET  /api/v1/keys/{slave_SAE_ID}/status
 *   2) POST /api/v1/keys/{slave_SAE_ID}/enc_keys      (GET de desteklenir)
 *   3) POST /api/v1/keys/{master_SAE_ID}/dec_keys     (GET de desteklenir)
 *
 * KAVRAMLAR (ETSI 014 terminolojisi):
 *   - KME (Key Management Entity): bu sunucu — QKD sisteminin yerel
 *     anahtar deposunu SAE'lere teslim eden bileşen.
 *   - SAE (Secure Application Entity): anahtarı TÜKETEN uygulama
 *     (VPN gateway, TLS terminator, IBM Quantum Network istemcisi, vb.)
 *   - "Master" SAE: anahtarı İLK isteyen taraf (enc_keys çağırır).
 *   - "Slave" SAE: master'ın ürettiği anahtarı, master'dan (uygulama
 *     seviyesinde, KME-DIŞI bir kanaldan — ör. TLS handshake mesajı
 *     içinde) aldığı key_ID ile SONRADAN çeken taraf (dec_keys çağırır).
 *   - ÖNEMLİ MİMARİ GERÇEK: ETSI 014, İKİ KME ARASINDAKİ senkronizasyonu
 *     (yani Alice'in KME'si ile Bob'un KME'sinin AYNI ham kuantum anahtar
 *     materyaline nasıl sahip olduğu) TANIMLAMAZ — bu, kuantum katmanının
 *     (QKD protokolü, bu simülatörde zaten transmit()/Cascade/Toeplitz)
 *     işidir. 014 SADECE yerel KME→SAE teslimatını standartlaştırır. Bu
 *     yüzden bu REFERANS sunucu, PhotonNet'in ÜRETTİĞİ (Alice ve Bob'un
 *     ZATEN aynı olduğu doğrulanmış — bkz. CascadeReconciliation
 *     residualErrors=0) finalKeyBits'i tek bir JSON deposunda tutar ve
 *     rotanın İKİ UCUNU DA (master ve slave SAE'ler) AYNI depodan
 *     besler — gerçek dağıtık bir sistemde bu, Alice-tarafı KME ve
 *     Bob-tarafı KME olarak İKİ AYRI sunucu örneği olurdu, ikisi de
 *     kendi yerel kuantum katmanından beslenir.
 *
 * GÜVENLİK/DÜRÜSTLÜK NOTU (mTLS): Gerçek ETSI 014 dağıtımları SAE↔KME
 * arasında KARŞILIKLI TLS (mutual TLS, istemci sertifikası ile SAE
 * kimliği doğrulama) ZORUNLU KILAR. Bu sürüm GERÇEK mTLS'İ UYGULAR:
 * `--cert`/`--key`/`--ca` ÜÇÜ BİRLİKTE verildiğinde, Node'un TLS katmanı
 * (requestCert:true + rejectUnauthorized:true + ca:[...]) yalnızca
 * verilen CA tarafından imzalanmış istemci sertifikalarını TLS HANDSHAKE
 * aşamasında kabul eder — sertifikasız/yanlış-CA'lı bağlantılar uygulama
 * kodu hiç çalışmadan reddedilir. SAE kimliği bu doğrulanmış sertifikanın
 * Subject CN alanından okunur (bkz. authenticate(), aşağıda) — HTTP
 * header'ından DEĞİL. Demo/test PKI'sını (kök CA + KME sunucu sertifikası
 * + her SAE için istemci sertifikası) üretmek için bkz.
 * generate_demo_pki.sh.
 * // PROD-STRIP-BEGIN: demo-auth-doc-fallback-explainer
 * `--ca` VERİLMEZSE (yalnızca `--cert`/`--key` veya hiçbiri), sistem
 * header-tabanlı bir demo kimlik doğrulama temsilcisine düşer — ÜRETİMDE
 * BU YETERLİ DEĞİLDİR, yalnızca --ca olmadan hızlı yerel test içindir.
 * // PROD-STRIP-END: demo-auth-doc-fallback-explainer
 * // PROD-REPLACE-TEXT-BEGIN: demo-auth-doc-fallback-explainer
 * Bu ÜRETİM DERLEMESİNDE header-tabanlı geri düşüş modu FİZİKSEL OLARAK
 * YOKTUR — `--ca` verilmezse sunucu hiç BAŞLAMAZ (mTLS zorunludur, bkz.
 * build_production_server.js).
 * // PROD-REPLACE-TEXT-END: demo-auth-doc-fallback-explainer
 *
 * ÜRETİM-SINIFI PKI (HSM/hava-boşluğu + KISA ÖMÜR + İPTAL): CA anahtarı
 * artık BU sunucu dosyasının/demo script'inin İÇİNDE ÜRETİLMİYOR. bb84/
 * pki_tools/ altındaki ayrı script takımı kullanılır:
 *   - ca_init.sh    → kök CA + openssl CA veritabanını BİR KEZ kurar
 *                      (TERCİHEN hava-boşluklu/HSM'de — --pkcs11-uri
 *                      ile gerçek HSM'e yönlendirme KANCASI mevcuttur).
 *   - issue_cert.sh → SAE/sunucu TARAFINDA anahtar+CSR üretir (özel
 *                      anahtar o makineden HİÇ ÇIKMAZ).
 *   - sign_csr.sh   → CA TARAFINDA CSR'ı KISA ÖMÜRLÜ (varsayılan 7 gün)
 *                      imzalar, CA veritabanına kaydeder.
 *   - rotate_cert.sh→ kısa ömür ZORUNLU KILDIĞI için düzenli YENİLEME.
 *   - revoke_cert.sh→ bir sertifikayı ANINDA iptal eder + CRL'yi yeniden üretir.
 *   - run_ocsp_responder.sh → CANLI (gerçek-zamanlı) iptal sorgusu için
 *                      openssl tabanlı bir OCSP yanıtlayıcısı başlatır.
 * Bu sunucu İKİ bağımsız iptal mekanizmasını da destekler:
 *   --crl=<ca-crl.pem>            → Node TLS katmanında (rejectUnauthorized
 *                                    ile birlikte) iptal edilen sertifikaları
 *                                    TLS HANDSHAKE'te reddeder. Dosya
 *                                    değişikliği izlenir (fs.watchFile) —
 *                                    revoke_cert.sh çalıştırıldığında sunucuyu
 *                                    YENİDEN BAŞLATMAYA GEREK YOKTUR.
 *   --ocsp-cache-ttl-ms=<ms>      → good/revoked sonucunun önbellek süresi (vars. 30000)
 *   --ocsp-indeterminate-ttl-ms=<ms> → unknown/ulaşılamadı sonucunun önbellek süresi (vars. 2000;
 *                                    istek YİNE reddedilir, yalnız daha erken yeniden sorulur)
 *   --ocsp-responder=<url>        → her mTLS isteğinde (kısa TTL'li önbellekle)
 *                                    openssl `ocsp` istemcisiyle CANLI durum
 *                                    sorgusu yapar — CRL'nin dağıtılmasını
 *                                    BEKLEMEDEN anlık iptal sağlar.
 *
 * KULLANIM (üretim-sınıfı, tam iptal desteğiyle):
 *   ./pki_tools/ca_init.sh ./pki
 *   ./pki_tools/issue_cert.sh ./pki server localhost   && ./pki_tools/sign_csr.sh ./pki ./pki/localhost.csr server 7
 *   ./pki_tools/issue_cert.sh ./pki client SAE-ANK     && ./pki_tools/sign_csr.sh ./pki ./pki/SAE-ANK.csr client 7
 *   ./pki_tools/issue_cert.sh ./pki client SAE-IST     && ./pki_tools/sign_csr.sh ./pki ./pki/SAE-IST.csr client 7
 *   node etsi014_kme_server.js --keystore=export.json --port=8443 \
 *        --cert=./pki/localhost-cert.pem --key=./pki/localhost-key.pem --ca=./pki/ca-cert.pem \
 *        --crl=./pki/crl/ca-crl.pem --ocsp-responder=http://localhost:8888
 *
 * KALKAN KAPISI + ANAHTAR GELEN KUTUSU (isteğe bağlı, çok-düğümlü test ağı —
 * bkz. multinode_shielding_testbed.js, docs/MULTINODE_SHIELDING_TESTBED.md):
 *   --shield-gate=<gate.json>     → düğümün Faraday-kafes SE izleyicisinin
 *                                    (adaptive_shielding_mitigation.js) yazdığı
 *                                    kapı dosyası. Verilirse FAIL-CLOSED uygulanır:
 *                                    dosya yok/bozuk/BAYAT (yaş > min(maxAgeMs,
 *                                    --shield-gate-max-age-ms, vars. 2000)) ya da
 *                                    self.mtlsAllowed=false → mTLS oturumu
 *                                    handshake'ten hemen sonra KESİLİR ve istek
 *                                    503 ile reddedilir; peers[düğüm].deliveryAllowed
 *                                    false/eksik olan bir SAE düğümüne (çağıran ya
 *                                    da enc_keys karşı tarafı) anahtar VERİLMEZ.
 *                                    Verilmezse davranış ESKİSİYLE AYNIDIR.
 *   --keystore-inbox=<dizin>      → çalışırken anahtar ekleme: dizine atomik
 *                                    olarak (önce .tmp, sonra rename) bırakılan
 *                                    her *.json (loadFromExport biçimi) 200 ms'de
 *                                    bir MERGE ile yüklenir ve dosya SİLİNİR
 *                                    (anahtar materyali diskte bekletilmez).
 *                                    Dizine yazabilen herkes anahtar enjekte
 *                                    edebilir — --keystore dosyasıyla AYNI güven
 *                                    sınırı (tmpfs + yalnız KME kullanıcısı).
 *   --max-key-count=<n>           → rota başına kullanılmamış anahtar kapasitesi; aşılınca
 *                                    en eski anahtar düşürülür (drop-oldest). /status
 *                                    max_key_count bunu bildirir. Verilmezse sınırsız.
 *                                    Gelen kutusu dosyası ATOMİK içe aktarılır: tek bozuk
 *                                    kayıt (yarım/dolgulu anahtar, geçersiz key_ID…)
 *                                    dosyanın tamamını reddeder; teslim edilmiş ya da
 *                                    silinmiş bir key_ID yeniden gelirse diriltilmez.
 *                                    Kayıtta isteğe bağlı source etiketi (ör. leo-pass,
 *                                    fiber): /status stored_by_source.
 *   --retired-max=<n>             → diriltme korumasının hatırladığı key_ID sayısı (100–10⁸,
 *                                    vars. 200000; bellek ~n × 100 B). Dolunca en eski iz
 *                                    düşer ve su seviyesi yükselir: producedAtMs'i ondan yeni
 *                                    olmayan ya da producedAtMs'siz kayıt alınmaz. Ömür
 *                                    (--key-max-age-s) verilmişse izler ömür + 60 s sonra silinir.
 *   --cert/--key değişince (rotate_cert.sh) → KME yeni sertifikayı 2 s içinde, yeniden başlatmadan yükler; anahtar ile
 *                                    sertifika eşleşmiyorsa eskisiyle sürer. Açık bağlantılar etkilenmez.
 *   --retired-state=<dosya>       → isteğe bağlı, daha katı kural (çift teslimi --inbox-journal zaten önler): içe aktarılan en yeni üretim anı
 *                                    anahtarlar havuza girmeden önce yazılır, başlangıçta su
 *                                    seviyesi olur (öncekiler ve producedAtMs'siz kayıt alınmaz).
 *   --issued-journal=<dosya>      → verildi günlüğü; --keystore ile HER ZAMAN tutulur. Vars. keystore'un DİZİNİNDE kme-issued.journal:
 *                                    arayüz her dışa aktarımı yeni adla indirir ve dosya eski anahtarları da
 *                                    içerir; dosya adına bağlı bir günlük onları yeniden verdirirdi. Başka
 *                                    dizin ya da ikinci KME için yolu açıkça verin. Dosyadan yüklenen
 *                                    bir anahtar SAE'ye verilmeden önce key_ID'si diske işlenir (fdatasync, toplu). Yeniden
 *                                    başlatmada aynı keystore yüklenince: iki tarafa da verilmiş anahtar alınmaz, master'a
 *                                    verilip slave'in çekmediği anahtar yarı-açık olarak geri gelir, kalanlar kullanılabilir.
 *                                    Günlük yazılamıyorsa anahtar verilmez (503), okunamıyorsa sunucu başlamaz. Anahtar
 *                                    materyali içermez. Aynı günlüğü iki KME aynı anda kullanamaz (kilit).
 *   --keystore-scrub-ms=<ms>      → KULLANILMIŞ ANAHTARI DİSKTEN SİLME (vars. 1000, 0–600000). İki tarafa da verilen, ömrü dolan
 *                                    ya da kapasiteden düşen anahtar en geç bu süre sonra --keystore dosyasından da çıkar: dosya
 *                                    geçici bir adla yazılır, fsync edilir, yerine taşınır; eski dosyanın verisi sıfırlarla
 *                                    ezilir. Açılışta günlüğe göre kullanılmış olanlar hemen çıkarılır. Gelen kutusu dosyaları da
 *                                    silinmeden önce sıfırlanır. SINIR: SSD, kopyalayarak yazan (CoW) ya da günlüklü dosya
 *                                    sistemleri eski blokları saklayabilir; anahtar dizini şifreli bir birimde (ör. LUKS)
 *                                    tutulmalıdır. Tarayıcının indirdiği dışa aktarım dosyası KME'nin dışındadır, elle silinmeli.
 *                                    Dosya yazılamazsa KME anahtar vermeyi sürdürür ve /status keystore_scrub.ok = false bildirir.
 *   --inbox-journal=<dosya>       → gelen kutusundan yüklenen anahtarların verildi günlüğü; --keystore-inbox ile HER ZAMAN tutulur.
 *                                    Vars. <dizin>.kme-issued.journal (dizinin yanında). Kurallar --issued-journal ile aynı:
 *                                    dosya yeniden başlatmadan sonra tekrar bırakılırsa verilmiş anahtar alınmaz, yarı-açık olan
 *                                    slave'e verilir, kalanlar kullanılabilir. Besleme süresiz olduğundan iki parçalıdır (<dosya>
 *                                    ve <dosya>.1, parça başına --retired-max teslim). Daha eski teslimlerin yerine üretim anı
 *                                    tabanı kalır: yeniden başlatmadan sonra ondan yeni olmayan kayıt alınmaz; atılanlar arasında
 *                                    producedAtMs'siz olan varsa producedAtMs'siz kayıt da alınmaz (fail-closed). Aynı üretim
 *                                    anını taşıyan bir dosyanın henüz verilmemiş anahtarları da buna dahildir.
 *   --key-max-age-s=<s>           → kullanılmamış anahtar ömrü (0,1–604800 s). Kayıttaki
 *                                    producedAtMs'ten (yoksa geliş anından) bu süre
 *                                    geçen anahtar sıfırlanıp silinir, teslim edilmez;
 *                                    /status: key_max_age_s, expired_aged_count.
 *                                    Verilmezse ömür sınırsız (eski davranış). LEO
 *                                    kesiminde geçişler arası boşluktan uzun olmalı
 *                                    (docs/LEO_STRESS_MATRIX.md K3).
 *
 * KULLANIM (hızlı yerel demo, --seed-demo, düz HTTP, iptal YOK):
 *   node etsi014_kme_server.js --seed-demo
 *
 * ÖRNEK ÇAĞRILAR — GERÇEK mTLS modu (istemci kendi sertifikasını sunar,
 * hiçbir kimlik doğrulama header'ına GEREK YOKTUR — kimlik sertifikadan gelir):
 *   curl --cert ./pki/SAE-ANK-cert.pem --key ./pki/SAE-ANK-key.pem --cacert ./pki/ca-cert.pem \
 *        https://localhost:8443/api/v1/keys/SAE-IST/status
 *   curl -X POST --cert ./pki/SAE-ANK-cert.pem --key ./pki/SAE-ANK-key.pem --cacert ./pki/ca-cert.pem \
 *        -H "Content-Type: application/json" -d '{"number":1}' \
 *        https://localhost:8443/api/v1/keys/SAE-IST/enc_keys
 *   curl -X POST --cert ./pki/SAE-IST-cert.pem --key ./pki/SAE-IST-key.pem --cacert ./pki/ca-cert.pem \
 *        -H "Content-Type: application/json" -d '{"key_IDs":[{"key_ID":"<enc_keys_ten_gelen_id>"}]}' \
 *        https://localhost:8443/api/v1/keys/SAE-ANK/dec_keys
 *
 * // PROD-STRIP-BEGIN: demo-auth-doc-curl-example
 * ÖRNEK ÇAĞRILAR — geri düşüş demo modu (--ca verilmeden, header-tabanlı):
 *   curl -H "X-SAE-ID: SAE-IST" -H "Authorization: Bearer demo-token" \
 *        http://localhost:8443/api/v1/keys/SAE-ANK/status
 * // PROD-STRIP-END: demo-auth-doc-curl-example
 * ═══════════════════════════════════════════════════════════════════
 */
"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const crypto = require("crypto");
const { execFile } = require("child_process");

// ── CLI argümanları ───────────────────────────────────────────────
function parseArgs(argv) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    if (m) out[m[1]] = m[2] ?? true;
  }
  return out;
}
const args = parseArgs(process.argv.slice(2));
const PORT = parseInt(args.port || "8443", 10);
// PROD-STRIP-BEGIN: demo-auth-token
const AUTH_TOKEN = args["sae-token"] || "demo-token"; // İKAZ: gerçek üretimde mTLS kullanın, bu bir demo temsilcisidir
// PROD-STRIP-END: demo-auth-token
const DEFAULT_KEY_SIZE_BITS = 256; // ETSI 014 varsayılan anahtar boyutu alanı (status.key_size) — demo değeri
// ANAHTAR YAŞAM DÖNGÜSÜ (hakem raporu: bellek sıfırlama ve yarı-açık anahtar TTL'i).
// Master'a verilip slave'in hiç çekmediği "yarı-açık" anahtar bu süreden sonra sıfırlanıp silinir; slave'in geç
// gelen dec_keys isteği 400 alır. ETSI GS QKD 014 bir süre tanımlamaz; varsayılan 300 s, --half-open-ttl-s ile 1–86400.
const HALF_OPEN_TTL_MS = (() => {
  const v = args["half-open-ttl-s"] == null ? 300 : Number(args["half-open-ttl-s"]);
  if (!Number.isFinite(v) || v < 1 || v > 86400) throw new Error(`--half-open-ttl-s 1–86400 aralığında olmalı (alınan: ${args["half-open-ttl-s"]})`);
  return Math.round(v * 1000);
})();
// ANAHTAR YAŞI (KULLANILMAMIŞ anahtar ömrü). Verilirse master'a hiç verilmemiş bir anahtar, üretim anından (kayıttaki
// producedAtMs; yoksa KME'ye geliş anı) bu süre geçince sıfırlanıp silinir ve hiçbir zaman teslim edilmez. Varsayılan YOK
// (eski davranış). LEO uydu kesiminde anahtarlar geçişler arasında ~22 saat bekleyebilir (docs/LEO_STRESS_MATRIX.md K3):
// ömür bu boşluktan kısaysa talep arzın altında olsa bile havuz aç kalır. --key-max-age-s 0,1–604800 (7 gün).
const KEY_MAX_AGE_MS = (() => {
  if (args["key-max-age-s"] == null) return null;
  const v = Number(args["key-max-age-s"]);
  if (!Number.isFinite(v) || v < 0.1 || v > 604800) throw new Error(`--key-max-age-s 0,1–604800 aralığında olmalı (alınan: ${args["key-max-age-s"]})`);
  return Math.round(v * 1000);
})();
// HAVUZ KAPASİTESİ (rota başına kullanılmamış anahtar sayısı). Verilirse yeni anahtar gelince fazlası EN ESKİDEN düşürülür
// (sıfırlanır, silinir, bir daha kabul edilmez) ve /status max_key_count bu değeri bildirir. Varsayılan YOK (eski davranış;
// max_key_count 100000 bildirilir ama uygulanmaz). LEO kesiminde kapasite ≥ talep × geceler arası boşluk / anahtar boyu
// olmalı (docs/LEO_STRESS_MATRIX.md K3). --max-key-count 1–10000000.
const MAX_KEY_COUNT = (() => {
  if (args["max-key-count"] == null) return null;
  const v = Number(args["max-key-count"]);
  if (!Number.isInteger(v) || v < 1 || v > 1e7) throw new Error(`--max-key-count 1–10000000 aralığında bir tamsayı olmalı (alınan: ${args["max-key-count"]})`);
  return v;
})();
// EMEKLİ key_ID KÜMESİ SINIRI (diriltme koruması). Teslim edilen/silinen her key_ID hatırlanır ki yeniden gelirse diriltilmesin.
// Sınırsız tutulursa uzun ömürlü bir KME'de bellek kademeli büyür (~100 B/key_ID; 100 kb/s fiber besleme ve 256 bitlik anahtarla
// günde ~3,4·10⁷ key_ID). İki sağlam (sound) sınır:
//   1) --key-max-age-s verilmişse, producedAtMs'li bir kaydın emekli izi, ömrü + 60 s saat payı dolunca silinir: aynı kayıt
//      yeniden gelirse içe aktarmada zaten ömrü dolmuş sayılır ve teslim edilmez.
//   2) --retired-max (varsayılan 200000): küme dolunca en eski iz düşürülür ve bir SU SEVİYESİ (watermark) yükselir: o andan
//      sonra producedAtMs'i su seviyesinden yeni OLMAYAN ve producedAtMs'siz kayıtlar içe aktarılmaz (atlanır, sayılır).
//      Düşürülen izlerin hepsi su seviyesinin altında kaldığından hiçbiri diriltilemez. Bedel: sırasız ya da zaman damgasız
//      üretici o noktadan sonra reddedilir (fail-closed). Bellek bandı: --retired-max × ~100 B.
//   Yeniden başlatmada çift teslimi verildi günlükleri önler (IssuedJournal). --retired-state=<dosya> isteğe bağlı, daha katı: içe aktarılan en yeni üretim anı dosyaya, anahtarlar havuza
//      girmeden ÖNCE (eşzamanlı, atomik rename) yazılır; başlangıçta su seviyesi olarak okunur. producedAtMs'siz dosyada
//      hiç yazılmaz.
const RETIRED_MAX = (() => {
  if (args["retired-max"] == null) return 200000;
  const v = Number(args["retired-max"]);
  if (!Number.isInteger(v) || v < 100 || v > 1e8) throw new Error(`--retired-max 100–100000000 aralığında bir tamsayı olmalı (alınan: ${args["retired-max"]})`);
  return v;
})();
const RETIRED_STATE = args["retired-state"] || null;
let MTLS_ENABLED = false; // --cert/--key/--ca üçü birlikte verildiğinde true olur (bkz. sunucu başlatma bloğu, aşağıda)

// ── Anahtar Deposu (KME'nin yerel belleği) ────────────────────────
// routeKey ("A-B", sıralı) -> [{key_ID, key(base64), sizeBits, blockIndex,
//                               issuedToMaster:bool, issuedToSlave:bool}]
class KMEKeyStore {
  /** @param {{keyMaxAgeMs?: number|null}} [opts] keyMaxAgeMs: kullanılmamış anahtar ömrü (ms); null = sınırsız (eski davranış) */
  constructor(opts = {}) {
    this.maxKeyCount = opts.maxKeyCount == null ? null : opts.maxKeyCount; // rota başına kullanılmamış anahtar kapasitesi
    this.droppedCapacityCount = 0; // kapasite aşıldığı için en eskiden düşürülen anahtar sayısı
    this.rejectedReplayCount = 0;  // daha önce teslim edilmiş/sıfırlanmış key_ID'yi yeniden içe aktarma girişimi (atlandı)
    this.rejectedFiles = 0;        // doğrulamadan geçemeyen içe aktarım (dosyanın TAMAMI reddedildi)
    // Emekli key_ID'ler: teslim edilip silinen, süresi dolan ya da düşürülen her anahtar → bornAt (producedAtMs'li ise pozitif,
    // değilse negatif işaretli). Aynı key_ID yeniden gelirse (üreticinin tekrar göndermesi, eski bir dosyanın yeniden bırakılması)
    // diriltilmez. Sınırı ve su seviyesi: sunucu başındaki RETIRED_MAX açıklaması.
    this.retired = new Map();
    this.retiredMax = opts.retiredMax == null ? Infinity : opts.retiredMax;
    this.watermarkMs = opts.watermarkMs == null ? null : opts.watermarkMs; // bu ana kadar (dahil) üretilmiş kayıt alınmaz
    this.requireProducedAt = opts.watermarkMs != null;                       // su seviyesi varsa producedAtMs zorunlu
    this.onBeforeImport = typeof opts.onBeforeImport === "function" ? opts.onBeforeImport : null; // (enYeniÜretimAnı) → eşzamanlı kalıcılaştırma
    this.retiredEvictedCount = 0;  // küme sınırı yüzünden düşürülen iz sayısı
    this.retiredPrunedCount = 0;   // ömür penceresi dolduğu için silinen iz sayısı
    this.rejectedWatermarkCount = 0; // su seviyesi yüzünden alınmayan kayıt sayısı
    // DURUM ŞİŞİRMESİ DÜZELTMESİ (state_poisoning_drill.js buldu).
    // Önceki tasarım rota deposunu DÜZ DİZİ tutuyordu; her dec_keys iki
    // kez `findIndex` (O(n)) + `splice` (O(n)) yapıyordu. Yarı-açık el
    // sıkışmalarla (enc var, dec yok) depo büyüdükçe, GEÇERLİ her dec
    // isteğinin maliyeti doğrusal artıyordu: n=1k→80k'da 12→913 μs/dec
    // ölçüldü. Yani saldırgan O(1) iş yapıp sunucuya O(n) iş yaptırıyor —
    // "anlamlı trafiğe ayrılan bant genişliği" kayıt sayısıyla eriyor.
    //
    // Çözüm: rota deposu artık key_ID → entry MAP'i (ekleme sırası
    // korunur = FIFO). get/delete O(1). Ayrıca un-issued key_ID'ler için
    // ayrı bir FIFO kuyruğu tutulur ki takeForMaster ön-uçtan ayırsın
    // (yarı-açık kayıtlar ön-ucu tıkamasın).
    //
    // ENC O(n) DÜZELTMESİ (layer_stress_campaign.js buldu). İlk sürüm
    // kuyruktan `splice(0,n)` ile ayırıyordu — dizi ön-ucundan silme
    // O(kalan)'dır, yani büyük depoda her enc bütün kuyruğu kaydırıyordu
    // (10k→160k'da 4→479 μs/enc ölçüldü). Çözüm: silme yerine BAŞ
    // İŞARETÇİSİ (this.head) — dequeue O(1); kuyruğun tüketilen ön yarısı
    // bir eşik aşınca bir kez sıkıştırılır (amortize O(1)).
    this.routes = {};           // routeKey -> Map<key_ID, entry>
    this.unissued = {};         // routeKey -> [key_ID, ...]  (issuedToMaster=false, FIFO)
    this.head = {};             // routeKey -> tüketilmiş ön-ek işaretçisi
    this.sizeCounts = {};       // routeKey -> Map<sizeBits, kullanılmamış anahtar sayısı> (boyut denetimi O(1))
    this.deliveredCount = 0;
    this.destroyedCount = 0; // her iki SAE'ye de teslim edilip bellekten SİLİNEN anahtar sayısı (denetim istatistiği)
    this.expiredCount = 0;   // TTL'i dolan yarı-açık anahtar sayısı
    this.halfOpen = [];      // [{routeKey, key_ID, t}] master'a veriliş sırasıyla (zaman monoton → baştan süpürülür)
    this.halfOpenHead = 0;
    this.keyMaxAgeMs = opts.keyMaxAgeMs == null ? null : opts.keyMaxAgeMs;
    this.expiredAgedCount = 0; // ömrü dolup hiç teslim edilmeden sıfırlanan anahtar sayısı
    this.halfOpenCount = 0;    // şu an yarı-açık (master'da olan, slave'in çekmediği) anahtar sayısı
    this.live = {};            // routeKey -> kullanılmamış anahtar sayısı (O(1))
    this.dead = {};            // routeKey -> kuyrukta duran ama ömrü dolup silinmiş key_ID sayısı (tembel temizlik)
    this.sourceCounts = {};    // routeKey -> Map<kaynak etiketi, kullanılmamış anahtar sayısı>
    this.ageHeap = {};         // routeKey -> bornAt'e göre ikili yığın (yalnız keyMaxAgeMs verilmişse)
    this.journal = opts.journal || null;           // verildi günlüğü (IssuedJournal): --keystore'dan yüklenen anahtarlar
    this.inboxJournal = opts.inboxJournal || null; // gelen kutusundan yüklenen anahtarlar (iki parçalı, boyutu sınırlı)
    this.journals = [this.journal, this.inboxJournal].filter(Boolean); // önceki teslimler ikisinde de aranır
  }
  /**
   * Ömrü dolan KULLANILMAMIŞ anahtarları sıfırlar ve siler (yalnız keyMaxAgeMs verilmişse). Anahtarlar üretim sırasıyla
   * gelmeyebilir (farklı geçişler), bu yüzden rota başına bornAt'e göre bir yığın tutulur: ömrü dolan yoksa O(1), her silinen
   * anahtar O(log n). (Eskiden her çağrı bütün kuyruğu tarıyordu: 100 000 anahtarda enc_keys p50 15,6 ms —
   * docs/PERFORMANCE_RELIABILITY.md.) Kuyruktaki key_ID yerinde kalır, sırası gelince atlanır. Döner: bu çağrıda silinen sayı.
   */
  expireAged(routeKey = null, now = Date.now()) {
    if (this.keyMaxAgeMs == null) return 0;
    let n = 0;
    for (const rk of routeKey == null ? Object.keys(this.unissued) : [routeKey]) {
      const h = this.ageHeap[rk], map = this.routes[rk];
      if (!h || !map) continue;
      while (h.length && now - h[0].bornAt >= this.keyMaxAgeMs) {
        const e = this._heapPop(h);
        if (!e.keyBuf || e.issuedToMaster) continue; // bu arada verilmiş ya da silinmiş
        this._count(rk, e, -1); this._zeroizeAndDelete(map, e); this.expiredAgedCount++; this.dead[rk]++; n++;
      }
      if (this.dead[rk] > this.live[rk] + 1024) { // ölü key_ID'ler çoğunluktaysa kuyruk bir kez sıkıştırılır (amortize O(1))
        this.unissued[rk] = this.unissued[rk].slice(this.head[rk]).filter((id) => map.has(id)); this.head[rk] = 0; this.dead[rk] = 0;
      }
      if (h.length > 2 * this.live[rk] + 1024) { // verilmiş anahtarların yığındaki izleri
        const keep = h.filter((e) => e.keyBuf && !e.issuedToMaster).sort((a, b) => a.bornAt - b.bornAt); this.ageHeap[rk] = keep; // sıralı dizi geçerli yığındır
      }
    }
    return n;
  }
  _heapPush(h, e) {
    let i = h.length; h.push(e);
    while (i > 0) { const p = (i - 1) >> 1; if (h[p].bornAt <= e.bornAt) break; h[i] = h[p]; i = p; }
    h[i] = e;
  }
  _heapPop(h) {
    const top = h[0], x = h.pop();
    if (h.length) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1].bornAt < h[c].bornAt) c++; if (h[c].bornAt >= x.bornAt) break; h[i] = h[c]; i = c; }
      h[i] = x;
    }
    return top;
  }
  // Anahtar baytları bir Buffer'da tutulur ve silinirken sıfırlanır (fill(0)). Sınır: yanıt için üretilen base64
  // dizgisi ve içe aktarılan JSON'un dizgileri JavaScript'te yerinde silinemez; çöp toplanana kadar bellekte kalır.
  /** Emekli iz ekle; küme sınırı aşılırsa en eskiyi düşür ve su seviyesini yükselt. */
  _retire(entry) {
    const id = Buffer.from(entry.key_ID, "latin1").toString("latin1"); // düz kopya: içe aktarılan JSON metnine bağlı kalmasın
    this.retired.set(id, entry.producedAtMs != null ? entry.bornAt : -entry.bornAt);
    while (this.retired.size > this.retiredMax) {
      const [oldId, v] = this.retired.entries().next().value;
      this.retired.delete(oldId);
      this.retiredEvictedCount++;
      this.watermarkMs = Math.max(this.watermarkMs == null ? -Infinity : this.watermarkMs, Math.abs(v));
      this.requireProducedAt = true;
    }
  }
  /** Ömür penceresi dolan (producedAtMs'li) emekli izleri siler. O(küme); yalnız periyodik süpürmede çağrılır. */
  pruneRetired(now = Date.now()) {
    if (this.keyMaxAgeMs == null) return 0;
    let n = 0;
    for (const [id, v] of this.retired) if (v > 0 && now - v >= this.keyMaxAgeMs + 60000) { this.retired.delete(id); n++; }
    this.retiredPrunedCount += n;
    return n;
  }
  _zeroizeAndDelete(map, entry) {
    if (this.onKeystoreRemoval && this.journal && entry.journal === this.journal) this.onKeystoreRemoval(entry);
    this._retire(entry);
    if (entry.keyBuf) entry.keyBuf.fill(0);
    entry.keyBuf = null;
    map.delete(entry.key_ID);
  }
  /** TTL'i dolan yarı-açık anahtarları sıfırlar ve siler. Döner: bu çağrıda süresi dolan sayı. */
  expireHalfOpen(now = Date.now()) {
    let n = 0;
    while (this.halfOpenHead < this.halfOpen.length) {
      const h = this.halfOpen[this.halfOpenHead];
      if (h.t + HALF_OPEN_TTL_MS > now) break;
      this.halfOpenHead++;
      const map = this.routes[h.routeKey];
      const e = map && map.get(h.key_ID);
      if (e && e.issuedToMaster && !e.issuedToSlave) { this._zeroizeAndDelete(map, e); this.expiredCount++; this.halfOpenCount--; n++; }
    }
    if (this.halfOpenHead > 4096 && this.halfOpenHead * 2 >= this.halfOpen.length) { this.halfOpen = this.halfOpen.slice(this.halfOpenHead); this.halfOpenHead = 0; }
    return n;
  }

  _resetRoute(routeKey) {
    this.routes[routeKey] = new Map(); this.unissued[routeKey] = []; this.head[routeKey] = 0; this.sizeCounts[routeKey] = new Map();
    this.sourceCounts[routeKey] = new Map(); this.live[routeKey] = 0; this.dead[routeKey] = 0; this.ageHeap[routeKey] = [];
  }
  /** Kullanılmamış anahtar sayaçları (toplam, boyut, kaynak): bir anahtar havuza girince +1, verilince ya da silinince −1. */
  _count(routeKey, e, d) {
    this.live[routeKey] += d;
    for (const [m, k] of [[this.sizeCounts[routeKey], e.sizeBits], [this.sourceCounts[routeKey], e.source || "unlabelled"]]) { const c = (m.get(k) || 0) + d; if (c > 0) m.set(k, c); else m.delete(k); }
  }
  /** Rotada verilen boyutta kullanılmamış anahtar sayısı. O(1). */
  countOfSize(routeKey, sizeBits) { return (this.sizeCounts[routeKey] && this.sizeCounts[routeKey].get(sizeBits)) || 0; }
  /** Boyut belirtilmeyen isteğin ve /status key_size'ın boyutu: `preferred` depoda varsa (ya da depo boşsa) o, yoksa en eski anahtarınki. */
  defaultSize(routeKey, preferred) {
    if (!this._available(routeKey) || this.countOfSize(routeKey, preferred) > 0) return preferred;
    const q = this.unissued[routeKey], map = this.routes[routeKey];
    while (!map.has(q[this.head[routeKey]])) { this.head[routeKey]++; this.dead[routeKey]--; } // baştaki ömrü dolmuş izler
    return map.get(q[this.head[routeKey]]).sizeBits;
  }
  _ensure(routeKey) {
    if (!this.routes[routeKey]) { this._resetRoute(routeKey); }
    return this.routes[routeKey];
  }
  _add(routeKey, entry) {
    if (typeof entry.key !== "string") throw new KMEError(400, `içe aktarılan anahtar kaydı geçersiz (key base64 dizgi olmalı): ${entry.key_ID}`);
    // Üretim anı: kayıttaki producedAtMs (ör. LEO geçişinin gizlilik yükseltmesi) — yoksa KME'ye geliş anı. Gelecekte
    // (60 s'den fazla saat kayması) bir zaman ömrü uzatırdı: reddedilir.
    const now = Date.now();
    if (entry.producedAtMs != null && !(Number.isFinite(entry.producedAtMs) && entry.producedAtMs <= now + 60000))
      throw new KMEError(400, `içe aktarılan anahtar kaydının producedAtMs değeri geçersiz ya da gelecekte: ${entry.key_ID}`);
    entry.bornAt = entry.producedAtMs != null ? entry.producedAtMs : now;
    entry.keyBuf = Buffer.from(entry.key, "base64"); delete entry.key;
    // Uyumluluk: depoyu içeriden okuyan araçlar (ör. async_sync_drill) entry.key'i base64 olarak görmeye devam eder;
    // her okuma Buffer'dan yeni bir dizgi üretir, sıfırlandıktan sonra null döner.
    Object.defineProperty(entry, "key", { enumerable: false, configurable: true, get() { return this.keyBuf ? this.keyBuf.toString("base64") : null; } });
    this._ensure(routeKey).set(entry.key_ID, entry);
    if (entry.issuedToMaster) return; // günlükten geri gelen yarı-açık anahtar: havuza girmez
    this.unissued[routeKey].push(entry.key_ID);
    this._count(routeKey, entry, 1);
    if (this.keyMaxAgeMs != null) this._heapPush(this.ageHeap[routeKey], entry);
  }
  // Baş-işaretçili O(1) dequeue: `n` un-issued key_ID döndürür. Baş,
  // dizinin yarısını geçince bir kez sıkıştırılır (amortize O(1)).
  _dequeue(routeKey, n) {
    const q = this.unissued[routeKey] || [], map = this.routes[routeKey], out = [];
    let h = this.head[routeKey] || 0;
    for (; h < q.length && out.length < n; h++) { if (map.has(q[h])) out.push(q[h]); else this.dead[routeKey]--; } // ömrü dolmuş izler atlanır
    if (h > 4096 && h * 2 >= q.length) {           // yarıdan çoğu tüketildi → sıkıştır
      this.unissued[routeKey] = q.slice(h); h = 0;
    }
    this.head[routeKey] = h;
    for (const id of out) this._count(routeKey, map.get(id), -1);
    return out;
  }
  /** Yalnız `sizeBits` boyutlu ilk n key_ID (FIFO). Depo tek boyutluysa O(n) baş-işaretçili yol; karışıksa kuyruk taranır. */
  _dequeueOfSize(routeKey, n, sizeBits) {
    if (this.sizeCounts[routeKey].size === 1) return this._dequeue(routeKey, n);
    const q = this.unissued[routeKey], map = this.routes[routeKey], out = [], skipped = [];
    let i = this.head[routeKey] || 0;
    for (; i < q.length && out.length < n; i++) { const e = map.get(q[i]); if (e) (e.sizeBits === sizeBits ? out : skipped).push(q[i]); else this.dead[routeKey]--; }
    this.unissued[routeKey] = skipped.concat(q.slice(i)); this.head[routeKey] = 0;
    for (const id of out) this._count(routeKey, map.get(id), -1);
    return out;
  }
  _available(routeKey) {
    return this.live[routeKey] || 0;
  }

  static normSae(s) { return String(s).replace(/^SAE-/i, ""); }

  static routeKeyFromSAEPair(saeA, saeB) {
    // PhotonNet2.jsx KeyPoolBuffer.routeKey ile AYNI kural: alfabetik sıralama.
    // SAE ID'lerindeki "SAE-" ön ekini (varsa) soyarak asıl düğüm adına iner.
    const strip = s => String(s).replace(/^SAE-/i, "");
    return [strip(saeA), strip(saeB)].sort().join("-");
  }

  loadFromExport(exportObj, opts = {}) {
    // PhotonNet2.jsx KeyDeliveryStore.exportForKME() çıktısı: { routes: { routeKey: [entry,...] } }
    if (!exportObj || !exportObj.routes) throw new Error("Geçersiz KME içe aktarım biçimi: 'routes' alanı bulunamadı");
    // RESYNC İDEMPOTENSİ DÜZELTMESİ (async_sync_drill.js buldu).
    // ═════════════════════════════════════════════════════════════════
    // Eski davranış (merge:false) her içe aktarımda rota Map'ini SIFIRDAN
    // kuruyor ve TÜM kayıtları issuedToMaster/Slave=false yapıyordu. Bir
    // "resync protokolü" (deponun yeniden içe aktarılması) uçuştaki bir el
    // sıkışmayı EZİYORDU:
    //   • master'a ZATEN teslim edilmiş (enc) ama slave'in geç dec ettiği
    //     anahtar, resync'ten sonra "henüz master'a teslim edilmemiş" diye
    //     REDDEDİLİR → GEÇERLİ paket, durum kayması yüzünden düşürülür;
    //   • dahası aynı anahtar TEKRAR enc edilebilir → ÇİFT TESLİM, yani
    //     replay koruması resync ile KIRILIR (güvenlik açığı).
    //
    // Düzeltme: içe aktarım MERGE'dir (varsayılan). Var olan key_ID'nin
    // issued/slave bayrakları KORUNUR ve un-issued kuyruğuna YENİDEN
    // eklenmez; yalnızca GERÇEKTEN YENİ key_ID'ler eklenir. Böylece resync
    // idempotenttir: uçuştaki teslim hayatta kalır, çift teslim olmaz.
    //
    // NOT: Zaten teslim edilip zeroize edilen (silinen) anahtarlar Map'te
    // değildir; DOĞRU üreten taraf (PhotonNet, tüketilen kaydı budar) bu
    // anahtarları export'a KOYMAZ — dolayısıyla merge onları diriltmez.
    // merge:false yalnız eski davranışı yeniden üretmek (kıyas) içindir.
    const { merge = true, keystore = false } = opts; // keystore: başlangıçta --keystore dosyası; anahtarları verildi günlüğüne bağlanır
    const J = keystore ? this.journal : this.inboxJournal, restored = [];
    // ATOMİK İÇE AKTARIM (canlı besleme): önce TÜM kayıtlar doğrulanır, sonra eklenir. Tek bir bozuk kayıt (yanlış base64
    // uzunluğu — yarım ya da dolgulu anahtar —, geçersiz key_ID, gelecekteki producedAtMs) içe aktarımın TAMAMINI reddeder;
    // depo yarım kalmaz. Node tek iş parçacıklıdır ve bu fonksiyon eşzamanlıdır: enc_keys/dec_keys işleyicileri içe aktarımın
    // ortasında çalışamaz (rezervasyon ve ekleme birbirini bölemez).
    const now = Date.now();
    for (const [routeKey, entries] of Object.entries(exportObj.routes)) {
      if (!/^[A-Za-z0-9._-]{1,128}$/.test(routeKey)) { this.rejectedFiles++; throw new KMEError(400, `içe aktarım reddedildi: geçersiz rota adı ${String(routeKey).slice(0, 40)}`); }
      if (!Array.isArray(entries || [])) { this.rejectedFiles++; throw new KMEError(400, `içe aktarım reddedildi: rota ${routeKey} bir dizi değil`); }
      const seen = new Set();
      for (const e of entries || []) {
        const why = !e || typeof e.key_ID !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(e.key_ID) ? "geçersiz key_ID"
          : seen.has(e.key_ID) ? "dosyada yinelenen key_ID"
          : typeof e.key !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(e.key) ? "key base64 değil"
          : !Number.isInteger(e.sizeBits) || e.sizeBits < 1 ? "sizeBits pozitif tamsayı değil"
          : Buffer.from(e.key, "base64").length !== Math.ceil(e.sizeBits / 8) ? `anahtar ${Buffer.from(e.key, "base64").length} bayt, sizeBits ${e.sizeBits} için ${Math.ceil(e.sizeBits / 8)} bayt gerekir (yarım/dolgulu anahtar)`
          : e.producedAtMs != null && !(Number.isFinite(e.producedAtMs) && e.producedAtMs <= now + 60000) ? "producedAtMs geçersiz ya da gelecekte"
          : e.source != null && !(typeof e.source === "string" && /^[A-Za-z0-9._:-]{1,64}$/.test(e.source)) ? "source etiketi geçersiz"
          : null;
        if (why) { this.rejectedFiles++; throw new KMEError(400, `içe aktarım reddedildi (${why}): rota ${routeKey}, kayıt ${e && typeof e.key_ID === "string" ? e.key_ID.slice(0, 40) : "?"} — hiçbir anahtar eklenmedi`); }
        seen.add(e.key_ID);
      }
    }
    // Yeniden başlatma kaydı (--retired-state): eklenecek en yeni üretim anı, anahtarlar havuza girmeden ÖNCE yazılır
    if (this.onBeforeImport) {
      let newest = -Infinity;
      for (const entries of Object.values(exportObj.routes)) for (const e of entries || []) if (e.producedAtMs != null) newest = Math.max(newest, e.producedAtMs);
      if (newest > -Infinity) this.onBeforeImport(newest);
    }
    for (const [routeKey, entries] of Object.entries(exportObj.routes)) {
      if (!merge || !this.routes[routeKey]) {
        this._resetRoute(routeKey);
      }
      const map = this.routes[routeKey];
      for (const e of entries || []) {
        if (map.has(e.key_ID)) continue;          // var olan durumu KORU (merge)
        if (this.retired.has(e.key_ID)) { this.rejectedReplayCount++; continue; } // teslim edilmiş/silinmiş anahtar diriltilmez
        // Su seviyesi, günlüğü önceden var olan keystore'a uygulanmaz: hangi anahtarın verildiği tek tek biliniyor
        if (!(keystore && J && J.existed) && ((this.requireProducedAt && e.producedAtMs == null) || (this.watermarkMs != null && e.producedAtMs != null && e.producedAtMs <= this.watermarkMs))) {
          this.rejectedWatermarkCount++; continue; // izi düşürülmüş olabilecek eski kayıt: alınmaz (fail-closed)
        }
        const jw = this.journals.find((j) => j.state.has(e.key_ID)), was = jw && jw.state.get(e.key_ID);
        if (was && was.done) { // önceki süreçte iki tarafa da verildi: hangi yoldan gelirse gelsin alınmaz
          this._retire({ key_ID: e.key_ID, producedAtMs: e.producedAtMs, bornAt: e.producedAtMs != null ? e.producedAtMs : now }); this.rejectedReplayCount++; continue;
        }
        if (!was && this.journals.some((j) => j.belowFloor(e))) { this.rejectedWatermarkCount++; continue; } // günlüğün attığı parçada olabilir
        this._add(routeKey, {
          key_ID: e.key_ID, key: e.key, sizeBits: e.sizeBits, blockIndex: e.blockIndex,
          issuedToMaster: false, issuedToSlave: false, ...(e.producedAtMs != null ? { producedAtMs: e.producedAtMs } : {}),
          ...(e.source != null ? { source: e.source } : {}), ...(jw || J ? { journal: jw || J } : {}),
          ...(was ? { issuedToMaster: true, issuedAt: was.t, masterSae: was.master, slaveSae: was.slave } : {}),
        });
        if (was) restored.push({ routeKey, key_ID: e.key_ID, t: was.t });
      }
      this._enforceCapacity(routeKey);
    }
    if (restored.length) { // yarı-açık listesi veriliş sırasındadır (TTL süpürmesi baştan ilerler)
      this.halfOpen = this.halfOpen.slice(this.halfOpenHead).concat(restored).sort((a, b) => a.t - b.t); this.halfOpenHead = 0; this.halfOpenCount += restored.length; this.expireHalfOpen();
    }
    this.expireAged();   // ömrü zaten dolmuş olarak gelenler hemen silinir
  }
  /** Kapasite: rotadaki kullanılmamış anahtar sayısı maxKeyCount'u aşarsa EN ESKİ (kuyruğun başı) düşürülür. Döner: düşürülen. */
  _enforceCapacity(routeKey) {
    if (this.maxKeyCount == null) return 0;
    let n = 0;
    const map = this.routes[routeKey];
    while (this._available(routeKey) > this.maxKeyCount) {
      const [id] = this._dequeue(routeKey, 1);
      const e = map.get(id);
      if (e) { this._zeroizeAndDelete(map, e); this.droppedCapacityCount++; n++; }
    }
    return n;
  }
  /** Rotadaki kullanılmamış anahtarların kaynak etiketine göre sayısı (durum uzantısı). O(etiket sayısı). */
  storedBySource(routeKey) { return Object.fromEntries(this.sourceCounts[routeKey] || []); }

  seedDemo(routeKey = "ANK-IST", count = 5, sizeBits = DEFAULT_KEY_SIZE_BITS) {
    // Sentetik ama GERÇEK rastgele (crypto.randomBytes) anahtarlarla — yalnızca
    // sunucunun kendi kendini test etmesi için, PhotonNet'in ürettiği GERÇEK
    // finite-key-kanıtlı anahtarların YERİNE GEÇMEZ.
    for (let i = 0; i < count; i++) {
      const byteLen = Math.ceil(sizeBits / 8);
      const key = crypto.randomBytes(byteLen).toString("base64");
      this._add(routeKey, {
        key_ID: crypto.randomUUID(), key, sizeBits, blockIndex: i + 1,
        issuedToMaster: false, issuedToSlave: false,
      });
    }
  }

  availableCount(routeKey) {
    // Bakımlı sayaç — O(1). Ömür politikası verilmişse önce ömrü dolanlar silinir (dolan yoksa O(1)).
    this.expireAged(routeKey);
    return this._available(routeKey);
  }

  // Master SAE çağırır (enc_keys) — henüz kimseye verilmemiş `n` anahtarı
  // FIFO sırayla ayırır ve issuedToMaster=true işaretler. Baş-işaretçili
  // dequeue sayesinde O(n_taken) — depo boyutundan BAĞIMSIZ (depo tek boyutluysa).
  /**
   * @param {{master: string, slave: string}} [parties] kimliği doğrulanmış master SAE ve yoldaki slave SAE. Verilirse anahtara
   *   yazılır; dec_keys yalnız bu slave'e, bu master adıyla verilir (ETSI GS QKD 014 V1.1.1 §5.4: aksi hâlde 401).
   */
  takeForMaster(routeKey, n, sizeBits, parties = null) {
    this.expireAged(routeKey);                  // ömrü dolan anahtar hiçbir zaman teslim edilmez
    const map = this.routes[routeKey] || new Map();
    // İstekteki HER anahtar istenen boyutta olmalı: depo karışık boyutlu olabilir (arayüzün dışa aktardığı havuz blokları).
    const size = sizeBits != null ? sizeBits : this.defaultSize(routeKey, 256);
    const avail = this.countOfSize(routeKey, size);
    if (avail === 0 && this._available(routeKey) > 0) {
      throw new KMEError(400, `İstenen anahtar boyutu (${size} bit) depodaki anahtar boyutlarıyla (${[...this.sizeCounts[routeKey].keys()].slice(0, 8).join(", ")} bit) eşleşmiyor — bu referans KME, ZATEN ÜRETİLMİŞ finite-key bloklarını dinamik olarak yeniden boyutlandırmaz (gerçek KME'ler XOR-birleştirme ile bunu destekleyebilir, bu basitleştirilmiş demo desteklemiyor)`);
    }
    if (avail < n) {
      throw new KMEError(503, `Yetersiz anahtar stoku: istenen=${n}, mevcut=${avail} (rota=${routeKey}, boyut=${size} bit)${this.keyMaxAgeMs != null ? ` [anahtar ömrü ${this.keyMaxAgeMs / 1000} s; ömrü dolan ${this.expiredAgedCount}]` : ""} — PhotonNet tarayıcısında daha fazla blok tamamlanmasını bekleyin ve KME deposunu yeniden dışa aktarın`);
    }
    const ids = this._dequeueOfSize(routeKey, n, size); // tek boyutlu depoda O(n_taken), depo boyutundan bağımsız
    const chosen = ids.map(id => map.get(id));
    const t = Date.now();
    for (const e of chosen) {
      e.issuedToMaster = true; e.issuedAt = t; this.halfOpen.push({ routeKey, key_ID: e.key_ID, t });
      if (parties) { e.masterSae = KMEKeyStore.normSae(parties.master); e.slaveSae = KMEKeyStore.normSae(parties.slave); }
      if (e.journal) e.journal.issued(e);
    }
    this.halfOpenCount += chosen.length;
    this.deliveredCount += chosen.length;
    return chosen.map((e) => ({ key_ID: e.key_ID, key: e.keyBuf.toString("base64") }));
  }

  // Slave SAE çağırır (dec_keys) — master'a ZATEN verilmiş ama slave'e
  // HENÜZ verilmemiş anahtarları key_ID'ye göre bulur. Her iki tarafa da
  // teslim edilen anahtar, GÜVENLİK GEREĞİ depodan SİLİNİR (bir daha asla
  // servis edilemez — replay/çift-kullanım engellenir).
  /**
   * @param {{caller: string, master: string}} [parties] kimliği doğrulanmış çağıran (slave) SAE ve yoldaki master SAE.
   * Önce isteğin TÜMÜ doğrulanır, sonra teslim edilir: geçersiz bir key_ID, öncekileri yarı teslim edilmiş bırakmaz.
   */
  takeForSlave(routeKey, keyIds, parties = null) {
    this.expireHalfOpen();                     // süresi dolanlar önce sıfırlanıp silinir
    const map = this.routes[routeKey] || new Map();
    const results = [];
    if (new Set(keyIds).size !== keyIds.length) throw new KMEError(400, "aynı key_ID istekte birden çok kez");
    for (const id of keyIds) {
      const entry = map.get(id);               // O(1) — eskiden O(n) findIndex
      if (!entry) throw new KMEError(400, `key_ID bulunamadı ya da yarı-açık süresi (${HALF_OPEN_TTL_MS / 1000} s) doldu (rota=${routeKey}): ${id}`);
      if (!entry.issuedToMaster) throw new KMEError(400, `key_ID henüz master SAE'ye teslim edilmemiş, slave tarafından çekilemez: ${id}`);
      if (entry.issuedToSlave) throw new KMEError(400, `key_ID DAHA ÖNCE slave SAE'ye teslim edilmiş — TEKRAR KULLANIM (replay) reddedildi: ${id}`);
      // ETSI GS QKD 014 V1.1.1 §5.4: istekte bulunanın SAE ID'si, Get key'de bu anahtar için verilen SAE ID değilse 401.
      if (parties && entry.slaveSae != null && (KMEKeyStore.normSae(parties.caller) !== entry.slaveSae || KMEKeyStore.normSae(parties.master) !== entry.masterSae))
        throw new KMEError(401, `key_ID bu SAE için verilmedi (yalnız Get key'de belirtilen slave SAE, master SAE adıyla çekebilir): ${id}`);
    }
    for (const id of keyIds) {
      const entry = map.get(id);
      entry.issuedToSlave = true;
      results.push({ key_ID: entry.key_ID, key: entry.keyBuf.toString("base64") });
    }
    // Her iki tarafa da teslim edilenleri depodan kalıcı olarak sil; anahtar baytları sıfırlanır.
    for (const id of keyIds) {
      const entry = map.get(id);
      if (entry && entry.issuedToSlave) {
        if (entry.journal) entry.journal.completed(entry);
        this._zeroizeAndDelete(map, entry);    // O(1)
        this.destroyedCount++; this.halfOpenCount--;
      }
    }
    return results;
  }
}

class KMEError extends Error {
  constructor(statusCode, message) { super(message); this.statusCode = statusCode; }
}

// ── VERİLDİ GÜNLÜĞÜ (--keystore ve --keystore-inbox ile her zaman) ─────────────────────
// Sorun (docs/PERFORMANCE_RELIABILITY.md): havuz bellektedir, --keystore dosyası ise diskte değişmeden durur. Aynı dosyayla yeniden
// başlayan KME, iki tarafa da verilmiş anahtarları YENİDEN veriyordu. Günlük, key_ID'yi anahtar yanıtla çıkmadan ÖNCE diske işler.
// Satırlar: ["M",key_ID,t,master,slave] master'a verildi · ["S",key_ID] slave de aldı. Anahtar materyali yazılmaz. Keystore
// günlüğünün boyutu keystore ile sınırlıdır (anahtar başına en çok iki satır).
// GELEN KUTUSU günlüğü ayrı dosyadadır, çünkü besleme süresizdir. İki parçalıdır (<dosya>.1 eski, <dosya> yeni): yenisi
// segmentRows teslime ulaşınca eskisinin yerine geçer. Atılan parçadaki key_ID'ler artık tek tek bilinmez; yerlerine bir TABAN
// kalır: ["F",ms,damgasız], ms = atılan teslimlerin en yeni producedAtMs'i, damgasız = aralarında producedAtMs'siz olan vardı.
// Yeniden başlatmadan sonra tabandan yeni olmayan (ya da damgasız) kayıt alınmaz. M satırının 6. alanı producedAtMs'tir (yoksa null).
// Süreç içinde tekrarları emekli kümesi engeller; taban yalnız açılışta okunan değeriyle uygulanır.
// Çökme anında yarım kalan SON satırın yanıtı gönderilmemiştir: atılır. Ortadaki bozuk satırda sunucu başlamaz (fail-closed).
class IssuedJournal {
  /** @param {{segmentRows?: number|null}} [o] segmentRows: gelen kutusu günlüğünün parça başına teslim sayısı; null = tek parça */
  constructor(file, { segmentRows = null } = {}) {
    this.file = file; this.state = new Map(); this.buf = []; this.waiters = []; this.flushing = false; this.failed = null;
    this.segmentRows = segmentRows;
    this.dropped = { ms: null, unstamped: false }; // atılmış parçaların tabanı
    this._lock();
    const old = segmentRows == null ? null : this._load(`${file}.1`, false);
    this.prev = old;                               // eski parçanın özeti {rows, ms, unstamped}
    const cur = this._load(file, true);
    this.existed = !!(old || cur);
    this.cur = cur || { rows: 0, ms: null, unstamped: false };
    this.floor = { ...this.dropped };
    this._open();
  }
  _open() {
    this.fd = fs.openSync(this.file, "a", 0o600);
    try { const d = fs.openSync(require("path").dirname(this.file), "r"); fs.fsyncSync(d); fs.closeSync(d); } catch (_) { /* dizin fsync'i her dosya sisteminde yok */ }
  }
  /** Bir parçayı okur; dosya yoksa null, varsa özeti döner. Yarım son satır yalnız etkin parçada olabilir. */
  _load(file, active) {
    let raw = null; try { raw = fs.readFileSync(file, "utf8"); } catch (e) { if (e.code !== "ENOENT") throw new Error(`verildi günlüğü okunamadı (${file}): ${e.message}`); }
    if (raw == null) return null;
    const sum = { rows: 0, ms: null, unstamped: false }, end = raw.lastIndexOf("\n") + 1;
    if (active && end < raw.length) { fs.truncateSync(file, Buffer.byteLength(raw.slice(0, end))); raw = raw.slice(0, end); }
    raw.split("\n").forEach((l, i) => {
      if (!l) return; let x = null; try { x = JSON.parse(l); } catch (_) { /* aşağıda */ }
      if (Array.isArray(x) && x[0] === "M" && typeof x[1] === "string" && Number.isFinite(x[2])) {
        this.state.set(x[1], { t: x[2], master: x[3] ?? undefined, slave: x[4] ?? undefined, done: false }); IssuedJournal.tally(sum, x[5]);
      } else if (Array.isArray(x) && x[0] === "S" && (this.state.has(x[1]) || this.segmentRows != null)) { const e = this.state.get(x[1]); if (e) e.done = true; } // M'si atılan parçada kalmış olabilir
      else if (Array.isArray(x) && x[0] === "F" && this.segmentRows != null && (x[1] === null || Number.isFinite(x[1])) && typeof x[2] === "boolean") this._drop({ ms: x[1], unstamped: x[2] });
      else throw new Error(`verildi günlüğü bozuk (${file}, satır ${i + 1}) — hangi anahtarların kullanıldığı bilinmeden başlatılmaz`);
    });
    return sum;
  }
  static tally(sum, producedAtMs) { sum.rows++; if (producedAtMs == null) sum.unstamped = true; else if (sum.ms == null || producedAtMs > sum.ms) sum.ms = producedAtMs; }
  _drop({ ms, unstamped }) { const d = this.dropped; if (ms != null && (d.ms == null || ms > d.ms)) d.ms = ms; d.unstamped = d.unstamped || unstamped; }
  /** Kayıt, atılmış bir parçada teslim edilmiş olabilir mi? */
  belowFloor(e) { return e.producedAtMs != null ? this.floor.ms != null && e.producedAtMs <= this.floor.ms : this.floor.unstamped; }
  /**
   * Parça değiştirme. Sıra çökmeye dayanır: taban, eski parça silinmeden ÖNCE etkin parçaya işlenir ve diske iner; sonra etkin parça
   * eskisinin üzerine taşınır, yenisi açılır. Arada çökülürse ya iki parça da durur ya da yalnız taban satırını taşıyan eski parça.
   */
  _rotate() {
    if (this.prev) this._drop(this.prev);
    fs.writeFileSync(this.fd, JSON.stringify(["F", this.dropped.ms, this.dropped.unstamped]) + "\n"); fs.fdatasyncSync(this.fd);
    fs.closeSync(this.fd); fs.renameSync(this.file, `${this.file}.1`);
    this.prev = this.cur; this.cur = { rows: 0, ms: null, unstamped: false };
    this._open();
  }
  /** Aynı günlüğü kullanan ikinci bir KME aynı anahtarları verirdi. Kilit sahibi ölmüşse (çökme) devralınır. */
  _lock() {
    const f = this.file + ".lock"; let pid = null;
    try { pid = Number(fs.readFileSync(f, "utf8")); } catch (_) { /* kilit yok */ }
    if (pid && pid !== process.pid) {
      let alive = true; try { process.kill(pid, 0); } catch (e) { alive = e.code === "EPERM"; }
      if (alive) { try { alive = /etsi014_kme_server/.test(fs.readFileSync(`/proc/${pid}/cmdline`, "utf8")); } catch (_) { /* /proc yoksa: yaşıyor say */ } }
      if (alive) throw new Error(`verildi günlüğü başka bir KME sürecinde açık (pid ${pid}, ${this.file}) — aynı keystore ya da gelen kutusu iki KME'ye verilemez`);
    }
    fs.writeFileSync(f, String(process.pid), { mode: 0o600 });
    process.on("exit", () => { try { if (Number(fs.readFileSync(f, "utf8")) === process.pid) fs.unlinkSync(f); } catch (_) { /* yok */ } });
  }
  issued(e) {
    const row = ["M", e.key_ID, e.issuedAt, e.masterSae ?? null, e.slaveSae ?? null]; if (this.segmentRows != null) row.push(e.producedAtMs ?? null);
    this.buf.push({ text: JSON.stringify(row), m: true, producedAtMs: e.producedAtMs });
  }
  completed(e) { this.buf.push({ text: JSON.stringify(["S", e.key_ID]) }); const was = this.state.get(e.key_ID); if (was) was.done = true; }
  /** O ana kadar eklenen satırlar diske inince çözülür. Bekleyen istekler tek fdatasync paylaşır. Hata kalıcıdır: KME artık anahtar vermez. */
  commit() {
    if (this.failed) return Promise.reject(this.failed);
    if (!this.buf.length && !this.flushing) return Promise.resolve();
    return new Promise((ok, no) => { this.waiters.push({ ok, no }); this._flush(); });
  }
  _flush() {
    if (this.flushing) return;
    this.flushing = true;
    setImmediate(() => { // aynı turda gelen istekler toplansın
      const w = this.waiters, batch = this.buf; this.waiters = []; this.buf = [];
      const end = (err) => {
        this.flushing = false;
        if (err) { this.failed = new KMEError(503, `Verildi günlüğü yazılamadı — anahtar verilmiyor (fail-closed): ${err.code || err.message}`); console.error(`[KME] ${this.failed.message}`); for (const x of w.concat(this.waiters)) x.no(this.failed); this.waiters = []; return; }
        for (const x of w) x.ok();
        if (this.waiters.length) this._flush();
      };
      try { if (this.segmentRows != null && this.cur.rows >= this.segmentRows) this._rotate(); } catch (e) { return end(e); }
      for (const r of batch) if (r.m) IssuedJournal.tally(this.cur, r.producedAtMs); // satır hangi parçaya yazılıyorsa onun özetine
      const data = Buffer.from(batch.map((r) => r.text + "\n").join("")); let off = 0;
      const step = () => fs.write(this.fd, data, off, data.length - off, null, (e, n) => { if (e) return end(e); off += n; if (off < data.length) return step(); fs.fdatasync(this.fd, end); });
      if (data.length) step(); else end(null);
    });
  }
}
/** Anahtar içeren yanıttan önce: verildiği diske işlenmiş olmalı. Günlük zaten bozuksa hiçbir anahtar ayrılmaz. */
const journalReady = () => { for (const j of store.journals) if (j.failed) throw j.failed; };
const journalCommit = () => Promise.all(store.journals.map((j) => j.commit()));
function openJournal(file, flag, opts) {
  let j; try { j = new IssuedJournal(file, opts); } catch (e) { throw new Error(`${e.message} [günlük yolu: --${flag}=<dosya>]`); }
  let tmpfs = false; try { tmpfs = fs.statfsSync(file).type === 0x01021994; } catch (_) { /* statfs yok */ }
  if (tmpfs) console.warn(`[KME] UYARI: verildi günlüğü tmpfs üzerinde (${file}) — makine yeniden başlayınca silinir. Aynı anahtarlar yeniden gelebilecekse --${flag} ile kalıcı bir disk verin.`);
  return j;
}

let retiredStateMs = null;
if (RETIRED_STATE) {
  try { const j = JSON.parse(fs.readFileSync(RETIRED_STATE, "utf8")); if (Number.isFinite(j.importedUpToMs)) retiredStateMs = j.importedUpToMs; }
  catch (e) { if (e.code !== "ENOENT") throw new Error(`--retired-state okunamadı (${RETIRED_STATE}): ${e.message}`); }
}
function persistImportedUpTo(ms) { // eşzamanlı, atomik, dayanıklı: anahtarlar havuza girmeden önce diskte
  if (retiredStateMs != null && ms <= retiredStateMs) return;
  // Dayanıklı: geçici dosya fsync edilir, yerine taşınır, dizin fsync edilir. Önceden fsync yoktu; kme_power_loss_test.js
  // elektrik kesintisinde dosyanın boş ya da yarım kalabildiğini ve KME'nin açılmayı reddettiğini gösterdi.
  const tmp = `${RETIRED_STATE}.${process.pid}.tmp`, fd = fs.openSync(tmp, "w", 0o600);
  try { fs.writeFileSync(fd, JSON.stringify({ importedUpToMs: ms, savedAt: Date.now() })); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, RETIRED_STATE);
  try { const d = fs.openSync(require("path").dirname(require("path").resolve(RETIRED_STATE)), "r"); fs.fsyncSync(d); fs.closeSync(d); } catch (_) { /* dizin fsync'i her dosya sisteminde yok */ }
  retiredStateMs = ms;
}
/** Günlük yolu keystore'un ADINA bağlı olamaz: exportForKME() her seferinde yeni adla, eski anahtarlarla birlikte iner. */
function issuedJournalPath() {
  if (args["issued-journal"]) return args["issued-journal"];
  const old = `${args.keystore}.issued`; // dosya adına bağlı eski varsayılan: sessizce yok sayılırsa içindeki anahtarlar yeniden verilir
  if (fs.existsSync(old)) throw new Error(`eski adlı verildi günlüğü bulundu (${old}) — --issued-journal=${old} ile başlatın ya da kme-issued.journal adına taşıyın`);
  return require("path").join(require("path").dirname(args.keystore), "kme-issued.journal");
}
const store = new KMEKeyStore({ keyMaxAgeMs: KEY_MAX_AGE_MS, maxKeyCount: MAX_KEY_COUNT, retiredMax: RETIRED_MAX,
  watermarkMs: retiredStateMs, onBeforeImport: RETIRED_STATE ? persistImportedUpTo : null,
  journal: args.keystore && !args["seed-demo"] ? openJournal(issuedJournalPath(), "issued-journal") : null,
  inboxJournal: args["keystore-inbox"] ? openJournal(args["inbox-journal"] || `${require("path").resolve(args["keystore-inbox"])}.kme-issued.journal`, "inbox-journal", { segmentRows: RETIRED_MAX }) : null });
if (store.inboxJournal && store.inboxJournal.existed) console.log(`[KME] Gelen kutusu günlüğü '${store.inboxJournal.file}': önceki çalışmalarda verilmiş ${store.inboxJournal.state.size} key_ID biliniyor`);
// ── KULLANILMIŞ ANAHTARI KEYSTORE DOSYASINDAN SİLME (--keystore-scrub-ms) ──
// Havuz bellekte tükenir, --keystore dosyası ise diskte değişmeden kalıyordu: teslim edilmiş her anahtar düz metin olarak diskte
// duruyordu. Dosya, bellekte hâlâ gereken anahtarlarla (kullanılmamış + yarı-açık) yeniden yazılır. Sıra: önce günlük diske iner,
// sonra dosya; arada çökülürse dosyada fazladan bir anahtar kalır ve günlük onu yine de vermez — silmek çift teslime yol açamaz.
const KEYSTORE_SCRUB_MS = (() => {
  const v = args["keystore-scrub-ms"] == null ? 1000 : Number(args["keystore-scrub-ms"]);
  if (!Number.isInteger(v) || v < 0 || v > 600000) throw new Error(`--keystore-scrub-ms 0–600000 aralığında tamsayı olmalı (alınan: ${args["keystore-scrub-ms"]})`);
  return v;
})();
/** Dosyayı sıfırlarla ezer ve fsync eder (en iyi çaba: yerinde yazan dosya sistemlerinde eski veriyi siler). */
function zeroFillFd(fd) {
  const size = fs.fstatSync(fd).size, z = Buffer.alloc(Math.min(size, 1 << 20));
  for (let off = 0; off < size; off += z.length) fs.writeSync(fd, z, 0, Math.min(z.length, size - off), off);
  fs.fsyncSync(fd);
}
const scrub = { ok: true, rewrites: 0, removedSinceLast: 0, lastError: null, timer: null, running: false };
function keystoreSnapshot() {
  const routes = {};
  for (const [rk, map] of Object.entries(store.routes)) {
    const list = [];
    for (const e of map.values()) if (e.keyBuf && e.journal === store.journal)
      list.push({ key_ID: e.key_ID, key: e.keyBuf.toString("base64"), sizeBits: e.sizeBits, blockIndex: e.blockIndex,
        ...(e.producedAtMs != null ? { producedAtMs: e.producedAtMs } : {}), ...(e.source != null ? { source: e.source } : {}) });
    if (list.length) routes[rk] = list;
  }
  return { routes, exportNote: "GERÇEK ANAHTAR MATERYALİ İÇERİR — KME kullanılmış anahtarları bu dosyadan siler (--keystore-scrub-ms)." };
}
async function scrubKeystore() {
  scrub.timer = null;
  if (scrub.running) { scheduleScrub(); return; }
  scrub.running = true;
  try {
    await store.journal.commit(); // günlük önce
    const file = require("path").resolve(args.keystore), tmp = `${file}.${process.pid}.scrub.tmp`;
    const data = JSON.stringify(keystoreSnapshot());
    const fd = fs.openSync(tmp, "w", 0o600);
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    let old = null; try { old = fs.openSync(file, "r+"); } catch (_) { /* yoksa ezilecek bir şey yok */ }
    try {
      fs.renameSync(tmp, file);
      try { const d = fs.openSync(require("path").dirname(file), "r"); fs.fsyncSync(d); fs.closeSync(d); } catch (_) { /* dizin fsync'i yok */ }
      if (old != null) zeroFillFd(old); // eski inode'un verisi (artık adı yok)
    } finally { if (old != null) fs.closeSync(old); }
    scrub.rewrites++; scrub.removedSinceLast = 0; scrub.ok = true; scrub.lastError = null;
  } catch (e) {
    scrub.ok = false; scrub.lastError = e.code || e.message;
    console.error(`[KME] Keystore dosyasından kullanılmış anahtarlar SİLİNEMEDİ (${args.keystore}): ${scrub.lastError} — anahtar teslimi sürüyor, silme ${KEYSTORE_SCRUB_MS} ms sonra yeniden denenecek`);
    try { fs.rmSync(`${require("path").resolve(args.keystore)}.${process.pid}.scrub.tmp`, { force: true }); } catch (_) { /* yok */ }
    if (scrub.removedSinceLast > 0) setTimeout(scheduleScrub, Math.max(KEYSTORE_SCRUB_MS, 1000)).unref();
  } finally { scrub.running = false; }
}
function scheduleScrub() { if (!scrub.timer) { scrub.timer = setTimeout(() => { scrubKeystore(); }, KEYSTORE_SCRUB_MS); } }
if (store.journal) store.onKeystoreRemoval = () => { scrub.removedSinceLast++; scheduleScrub(); };

// Yarı-açık TTL süpürmesi: isteklerden bağımsız da çalışır (unref: süreci açık tutmaz).
setInterval(() => store.expireHalfOpen(), Math.max(250, Math.min(5000, HALF_OPEN_TTL_MS / 4))).unref();
if (KEY_MAX_AGE_MS != null) setInterval(() => { store.expireAged(); store.pruneRetired(); }, Math.max(100, Math.min(5000, KEY_MAX_AGE_MS / 10))).unref();

if (args["seed-demo"]) {
  store.seedDemo("ANK-IST", 5, DEFAULT_KEY_SIZE_BITS);
  console.log("[KME] Sentetik demo anahtarları yüklendi: rota=ANK-IST, 5 anahtar × 256bit (SAE-ANK <-> SAE-IST)");
} else if (args.keystore) {
  const raw = JSON.parse(fs.readFileSync(args.keystore, "utf8"));
  store.loadFromExport(raw, { keystore: true });
  // Dosyada bellekte olmayan (kullanılmış, reddedilmiş) anahtar varsa dosya hemen temizlenir
  const inFile = Object.values(raw.routes || {}).reduce((s, l) => s + (Array.isArray(l) ? l.length : 0), 0);
  const kept = Object.values(keystoreSnapshot().routes).reduce((s, l) => s + l.length, 0);
  if (kept < inFile) { scrub.removedSinceLast += inFile - kept; scrub.timer = setTimeout(() => { scrubKeystore(); }, 0); }
  const routeCounts = Object.entries(store.routes).map(([k, v]) => `${k}:${v.size}`).join(", ");
  if (store.journal.existed) console.log(`[KME] Verildi günlüğü '${store.journal.file}': ${store.rejectedReplayCount} kullanılmış anahtar atlandı, ${store.halfOpenCount} yarı-açık anahtar geri yüklendi`);
  console.log(`[KME] '${args.keystore}' içe aktarıldı — rotalar: ${routeCounts || "(boş)"}`);
} else {
  console.log("[KME] UYARI: --keystore veya --seed-demo verilmedi, depo BOŞ başlıyor. Anahtar eklemek için PhotonNet'in '🔐 KME Anahtar Deposu' JSON'unu --keystore ile verin.");
}

// ── KALKAN KAPISI (isteğe bağlı, fail-closed) ─────────────────────
// Düğümün SE izleyicisi kapı dosyasını sürekli tazeler:
//   { issuedAtMs, maxAgeMs, self: { node, mtlsAllowed, level },
//     peers: { "<düğüm>": { deliveryAllowed, level } } }
// Her bağlantıda/istekte YENİDEN okunur (önbellek yok → bayatlık anında görünür).
const SHIELD_GATE_PATH = args["shield-gate"] || null;
const SHIELD_GATE_SERVER_MAX_AGE_MS = parseInt(args["shield-gate-max-age-ms"] || "2000", 10);
const saeNode = (sae) => String(sae).replace(/^SAE-/i, "");
function readShieldGate() {
  if (!SHIELD_GATE_PATH) return { active: false, ok: true };
  let g;
  try { g = JSON.parse(fs.readFileSync(SHIELD_GATE_PATH, "utf8")); }
  catch (e) { return { active: true, ok: false, reason: `kalkan kapısı okunamadı/ayrıştırılamadı (${e.code || e.message})` }; }
  if (!g || typeof g !== "object" || !Number.isFinite(g.issuedAtMs) || !Number.isFinite(g.maxAgeMs) ||
      !g.self || typeof g.self.mtlsAllowed !== "boolean" || !g.peers || typeof g.peers !== "object") {
    return { active: true, ok: false, reason: "kalkan kapısı biçimi geçersiz" };
  }
  // Sunucu tarafı tavan: izleyici kendine sınırsız tazelik süresi veremez.
  const maxAge = Math.min(g.maxAgeMs, SHIELD_GATE_SERVER_MAX_AGE_MS);
  const age = Date.now() - g.issuedAtMs;
  if (age > maxAge || age < -maxAge) {
    return { active: true, ok: false, reason: `kalkan kapısı BAYAT (yaş ${age} ms, sınır ${maxAge} ms) — SE izleyicisi durmuş olabilir` };
  }
  return { active: true, ok: true, gate: g };
}
/** Bağlantı düzeyi: düğümün kendi kafesi mTLS'e izin veriyor mu? */
function shieldGateConnectionVerdict() {
  const r = readShieldGate();
  if (!r.active) return { allowed: true };
  if (!r.ok) return { allowed: false, reason: r.reason };
  if (!r.gate.self.mtlsAllowed) return { allowed: false, reason: `düğüm kalkanı ${r.gate.self.level || "BLOCK"} — mTLS kapalı (fail-closed)` };
  return { allowed: true };
}
/** İstek düzeyi: verilen SAE'lerin düğümlerine anahtar teslimi serbest mi? */
function assertShieldGate(saeIds) {
  const r = readShieldGate();
  if (!r.active) return;
  if (!r.ok) throw new KMEError(503, `Kalkan kapısı: ${r.reason}`);
  if (!r.gate.self.mtlsAllowed) throw new KMEError(503, `Kalkan kapısı: düğüm kalkanı ${r.gate.self.level || "BLOCK"} — anahtar teslimi kapalı`);
  for (const sae of saeIds) {
    const p = r.gate.peers[saeNode(sae)];
    if (!p || p.deliveryAllowed !== true) {
      throw new KMEError(503, `Kalkan kapısı: '${sae}' düğümüne anahtar teslimi şu an izinli değil (${p ? p.level || "kısıtlı" : "kapıda tanımsız düğüm"})`);
    }
  }
}

// ── ANAHTAR GELEN KUTUSU (isteğe bağlı) ───────────────────────────
const KEYSTORE_INBOX = args["keystore-inbox"] || null;
let inboxLoadedFiles = 0, inboxRejectedFiles = 0;
function drainKeystoreInbox() {
  let names;
  try { names = fs.readdirSync(KEYSTORE_INBOX).filter((n) => n.endsWith(".json")).sort(); }
  catch (e) { console.error(`[KME] Gelen kutusu okunamadı (${KEYSTORE_INBOX}): ${e.message}`); return; }
  for (const n of names) {
    const fp = require("path").join(KEYSTORE_INBOX, n);
    try {
      store.loadFromExport(JSON.parse(fs.readFileSync(fp, "utf8")), { merge: true });
      inboxLoadedFiles++;
    } catch (e) {
      inboxRejectedFiles++;
      console.error(`[KME] Gelen kutusu dosyası REDDEDİLDİ (${n}): ${e.message}`);
    } finally {
      try { const fd = fs.openSync(fp, "r+"); try { zeroFillFd(fd); } finally { fs.closeSync(fd); } } catch (_) { /* en iyi çaba */ }
      try { fs.unlinkSync(fp); } catch (e) { /* zaten silinmiş olabilir */ }
    }
  }
}
if (KEYSTORE_INBOX && require.main === module) {
  drainKeystoreInbox();
  setInterval(drainKeystoreInbox, 200);
}

// ── HTTP yardımcıları ──────────────────────────────────────────────
function sendJson(res, statusCode, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

// KAOS MÜHENDİSLİĞİ #5 DÜZELTMESİ (bkz. commit 15c2439,
// chaos_kme_oversized_body_test.js): eski davranış, 1e6 byte eşiği
// aşıldığında doğrudan `req.destroy()` çağırıyordu — ama bu ne "end" ne
// "error" olayını TETİKLİYORDU, yani bu Promise SONSUZA KADAR pending
// kalıyor, `await readBody(req)` ASLA dönmüyor, istemciye ETSI-014'ün
// kendi hata sözleşmesine (KMEError → temiz JSON) uyan bir yanıt DEĞİL,
// ham bir ECONNRESET gidiyordu — gerçek trafikle DOĞRULANDI.
//
// DÜZELTME: limit aşıldığında artık `req.destroy()` ÇAĞRILMIYOR —
// yalnızca "data" dinleyicisi kaldırılıp (daha fazla veri biriktirilmez)
// Promise açıkça KMEError(413) ile REDDEDİLİYOR. server_handler bu
// KMEError'ı YAKALAR ve normal 413 JSON yanıtını GÖNDERİR — istemci artık
// yapılandırılmış bir hata görür, ham bağlantı kopması DEĞİL. Yanıt
// gönderildikten SONRA (bkz. server_handler'daki `finally` bloğu),
// gövdesi tam okunmamış bu bağlantı GÜVENLE kapatılır — okunmamış artık
// baytlar sıradaki keep-alive isteğinin çözümlenmesini BOZMASIN.
const MAX_BODY_BYTES = 1e6;
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    let settled = false;
    const settle = (fn, arg) => {
      if (settled) return;
      settled = true;
      req.removeListener("data", onData);
      fn(arg);
    };
    const onData = (chunk) => {
      data += chunk;
      if (data.length > MAX_BODY_BYTES) {
        settle(reject, new KMEError(413, `İstek gövdesi çok büyük (>${MAX_BODY_BYTES} byte) — reddedildi`));
      }
    };
    req.on("data", onData);
    req.on("end", () => settle(resolve, data));
    req.on("error", (err) => settle(reject, err));
    // Savunma-derinliği: "end"/"error" HİÇBİRİ tetiklenmeden bağlantı
    // kapanırsa (ör. istemci taraflı iptal, ya da yukarıdaki limit-red
    // sonrası biz kendimiz kapatırsak) Promise'i AÇIK bırakma — hâlâ
    // settle olmamışsa burada reddet (bu, Kaos Müh. #5'in KENDİSİNİN
    // arkasındaki genel hatayı — "close/destroy sonrası asla settle
    // olmayan Promise" — bir daha asla mümkün olmayacak şekilde kapatır).
    req.on("close", () => settle(reject, new Error("Bağlantı, istek gövdesi tam alınmadan kapandı")));
  });
}

// ── KİMLİK DOĞRULAMA — GERÇEK mTLS (--cert/--key/--ca hepsi verildiğinde)
// veya (yalnızca yerel demo için) header-tabanlı geri düşüş.
//
// GERÇEK mTLS MODU (MTLS_ENABLED=true): https.createServer'a requestCert:
// true + rejectUnauthorized:true + ca:[CA sertifikası] verildiğinde, Node.js
// TLS KATMANINDA (uygulama kodu ÇALIŞMADAN ÖNCE) istemcinin sunduğu
// sertifikayı CA'ya karşı doğrular — CA tarafından imzalanmamış/eksik bir
// sertifikayla gelen bağlantı TLS handshake AŞAMASINDA reddedilir (bu
// fonksiyon hiç çağrılmaz bile). Bu noktaya ulaşan her istek zaten
// KRİPTOGRAFİK OLARAK doğrulanmış bir istemci sertifikasına sahiptir — SAE
// kimliği bu sertifikanın Subject CN alanından okunur (ETSI GS QKD 014'ün
// öngördüğü GERÇEK model: HTTP header'ı DEĞİL, TLS istemci sertifikası SAE
// kimliğinin kaynağıdır).
//
// PROD-STRIP-BEGIN: demo-auth-doc-fallback-comment
// GERİ DÜŞÜŞ MODU (MTLS_ENABLED=false — --ca verilmediğinde): header-tabanlı
// bir demo temsilcisi mTLS'in YERİNE GEÇER — ÜRETİMDE KULLANILMAMALIDIR
// (bkz. dosya-üstü ve başlangıç log'undaki İKAZ).
// PROD-STRIP-END: demo-auth-doc-fallback-comment
// PROD-REPLACE-TEXT-BEGIN: demo-auth-doc-fallback-comment
// Bu ÜRETİM DERLEMESİNDE MTLS_ENABLED her zaman true'dur — header-tabanlı
// geri düşüş modu fiziksel olarak YOKTUR.
// PROD-REPLACE-TEXT-END: demo-auth-doc-fallback-comment
//
// ── OCSP (İKİNCİ, CANLI İPTAL KATMANI) ──────────────────────────────
// --ocsp-responder=<url> verildiğinde, mTLS ile doğrulanmış her istemci
// sertifikasının seri numarası için openssl'in `ocsp` istemci komutu bir
// alt-süreç olarak çalıştırılır ve yanıtlayıcıya (bkz. pki_tools/
// run_ocsp_responder.sh) "bu sertifika hâlâ geçerli mi?" diye SORULUR.
// CRL'nin aksine (periyodik/dosya-tabanlı), bu her istekte ANLIK bir
// sorgudur — iptal, CRL yeniden dağıtılmadan HEMEN etkili olur. Bedeli:
// gecikme (her isteğe bir alt-süreç çağrısı) — bu yüzden kısa TTL'li
// (varsayılan 30 saniye) bir bellek-içi önbellek kullanılır; TTL süresi
// boyunca AYNI sertifika için tekrar sorgu YAPILMAZ (performans/tazelik
// dengesi — İKAZ: bu, iptal edilen bir sertifikanın önbellek TTL'i kadar
// bir süre daha kabul edilebileceği anlamına gelir; TTL'i düşürerek bu
// pencereyi daraltabilirsiniz).
//
// ÖNBELLEK POLİTİKASI (OCSP_NEGATIVE_CACHE_ANALYSIS.md — ölçülerek değiştirildi): eskiden HER sonuç
// (good / revoked / unknown / yanıtlayıcıya ulaşılamadı) aynı 30 s önbelleğe alınıyordu. Yeni imzalanmış
// bir sertifikanın İLK sorgusu, yanıtlayıcının index.txt'yi henüz yeniden okumadığı ~1 s'lik pencereye
// denk gelince "unknown" dönüyor ve bu GEÇİCİ olumsuz sonuç GEÇERLİ sertifikayı 30 s boyunca kilitliyordu
// (CI'da S1/S2'de ölçülen ~30 189 / 30 304 ms). Artık:
//   • good    → OCSP_CACHE_TTL_MS (30 s; tazelik/performans ödünleşimi DEĞİŞMEDİ)
//   • revoked → OCSP_CACHE_TTL_MS (iptal kalıcıdır; daha uzun tutmak da güvenli olurdu)
//   • belirsiz (unknown / ulaşılamadı / anlaşılamadı) → istek YİNE fail-CLOSED reddedilir, ama sonuç
//     yalnız OCSP_INDETERMINATE_TTL_MS (2 s) tutulur: geçici durum kalkınca hızla yeniden sorulur.
//     Kısa da olsa önbelleğe almak, yanıtlayıcı çökükken her isteğin yeni bir openssl süreci başlatmasını
//     sınırlar (sertifika başına en çok 2 s'de bir sorgu).
// Güvenlik etkisi: hiçbir sertifika daha ÖNCE kabul edilmiyor; yalnız belirsiz bir red daha erken yeniden
// değerlendiriliyor. Önbellek anahtarı artık sertifikanın SHA-256 parmak izi (yalnız seri değil).
const OCSP_CACHE = new Map(); // sertifika SHA-256 parmak izi -> { result, expiresAt }
const _ttlArg = (name, def, min, max) => {
  const v = args[name] === undefined ? def : Number(args[name]);
  if (!Number.isInteger(v) || v < min || v > max) { console.error(`[KME] --${name} ${min}–${max} aralığında tam sayı olmalı (alınan: ${args[name]})`); process.exit(2); }
  return v;
};
const OCSP_CACHE_TTL_MS = _ttlArg("ocsp-cache-ttl-ms", 30_000, 0, 3_600_000);
const OCSP_INDETERMINATE_TTL_MS = _ttlArg("ocsp-indeterminate-ttl-ms", 2_000, 0, 3_600_000);

function checkOcsp(cert, caCertPath) {
  return new Promise((resolve) => {
    if (!args["ocsp-responder"]) { resolve({ ok: true, skipped: true }); return; }
    const serial = cert.serialNumber;
    const cacheKey = cert.fingerprint256 || `serial:${serial}`;
    const cached = OCSP_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) { resolve(cached.result); return; }

    // openssl'in kendi OCSP istemcisini alt-süreç olarak kullanıyoruz —
    // ASN.1 OCSP istek/yanıt kodlamasını sıfırdan YENİDEN YAZMAK yerine
    // (hataya çok açık bir alan) openssl'in olgun/denenmiş uygulamasına
    // güveniyoruz. Sertifika PEM'i geçici bir dosyaya yazılır (execFile
    // shell enjeksiyonuna KAPALIDIR, komut satırı argümanları olarak
    // geçirilir — bu güvenlik açısından ÖNEMLİDİR).
    // KAOS MÜHENDİSLİĞİ #6 DÜZELTMESİ (bkz. commit 9494108,
    // chaos_kme_ocsp_tmpdir_leak_test.js): eski kod yalnızca `tmpCert`
    // (peer.pem DOSYASI) yolunu tutuyor ve temizlikte SADECE onu
    // siliyordu — mkdtempSync'in oluşturduğu DİZİN (tmpDir) hiçbir zaman
    // kaldırılmıyordu, yani her OCSP cache-miss'te kalıcı, boş bir dizin
    // birikiyordu (üretimde OCSP_CACHE_TTL_MS=30s ile SÜREKLİ). Artık
    // dizin yolu AYRICA tutuluyor ve temizlik `{recursive:true}` ile
    // DİZİNİN KENDİSİNİ siliyor (içindeki peer.pem'i de birlikte alır).
    const tmpDir = fs.mkdtempSync(require("os").tmpdir() + "/ocsp-");
    const tmpCert = tmpDir + "/peer.pem";
    fs.writeFileSync(tmpCert, cert.raw ? `-----BEGIN CERTIFICATE-----\n${cert.raw.toString("base64").match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n` : "");
    execFile("openssl", [
      "ocsp", "-issuer", caCertPath, "-cert", tmpCert,
      "-url", args["ocsp-responder"], "-CAfile", caCertPath, "-timeout", "3",
    ], { timeout: 4000 }, (err, stdout, stderr) => {
      fs.rm(tmpDir, { recursive: true, force: true }, () => {});
      const out = `${stdout}\n${stderr}`;
      let result, ttl;
      if (/: revoked/i.test(out)) { result = { ok: false, status: "revoked", reason: "OCSP: sertifika İPTAL EDİLMİŞ" }; ttl = OCSP_CACHE_TTL_MS; }
      else if (/: good/i.test(out)) { result = { ok: true, status: "good" }; ttl = OCSP_CACHE_TTL_MS; }
      else if (/: unknown/i.test(out)) { result = { ok: false, status: "unknown", reason: `OCSP: yanıtlayıcı bu sertifikayı TANIMIYOR (unknown) — fail-CLOSED; yeni imzalanmışsa yanıtlayıcı CA veritabanını henüz okumamış olabilir, ${OCSP_INDETERMINATE_TTL_MS} ms sonra yeniden sorulur` }; ttl = OCSP_INDETERMINATE_TTL_MS; }
      else { result = { ok: false, status: "unreachable", reason: `OCSP yanıtlayıcıya ulaşılamadı/anlaşılamadı (fail-CLOSED — İKAZ: yanıtlayıcı çökerse istekler REDDEDİLİR; ${OCSP_INDETERMINATE_TTL_MS} ms sonra yeniden sorulur): ${err ? err.message : out.slice(0, 200)}` }; ttl = OCSP_INDETERMINATE_TTL_MS; }
      if (ttl > 0) OCSP_CACHE.set(cacheKey, { result, expiresAt: Date.now() + ttl });
      else OCSP_CACHE.delete(cacheKey);
      resolve(result);
    });
  });
}

async function authenticate(req) {
  if (MTLS_ENABLED) {
    const sock = req.socket;
    if (!sock.authorized) {
      // rejectUnauthorized:true ile normalde BURAYA HİÇ ULAŞILMAZ (bağlantı
      // TLS seviyesinde zaten kesilir) — bu, savunma-derinliği (defense in
      // depth) amaçlı ikinci bir kontrol.
      throw new KMEError(401, `mTLS istemci sertifikası doğrulanamadı: ${sock.authorizationError || "bilinmeyen hata"}`);
    }
    const cert = sock.getPeerCertificate();
    const cn = cert && cert.subject && cert.subject.CN;
    if (!cn) throw new KMEError(401, "İstemci sertifikasında Subject CN (SAE kimliği) bulunamadı");
    if (args["ocsp-responder"]) {
      const ocsp = await checkOcsp(cert, args.ca);
      if (!ocsp.ok) throw new KMEError(401, ocsp.reason || "OCSP doğrulaması başarısız");
    }
    assertShieldGate([cn]); // kapı yoksa no-op
    return cn;
  }
  // PROD-STRIP-BEGIN: demo-auth-fallback
  // ── Geri düşüş: header-tabanlı demo kimlik doğrulaması ──
  const auth = req.headers["authorization"] || "";
  const saeId = req.headers["x-sae-id"];
  if (!saeId) throw new KMEError(401, "X-SAE-ID header eksik — çağıran SAE kimliği belirtilmedi");
  assertShieldGate([saeId]);
  if (auth !== `Bearer ${AUTH_TOKEN}`) throw new KMEError(401, "Authorization header geçersiz — bkz. --sae-token (İKAZ: bu demo kimlik doğrulaması mTLS'in YERİNE GEÇMEZ, yalnızca yerel test içindir — gerçek mTLS için --cert/--key/--ca üçünü birlikte verin, bkz. pki_tools/)");
  return saeId;
  // PROD-STRIP-END: demo-auth-fallback
  // PROD-REPLACE-BEGIN: demo-auth-fallback
  /*
  throw new KMEError(401, "Üretim derlemesi: mTLS ZORUNLUDUR — header-tabanlı kimlik doğrulama bu derlemede fiziksel olarak SÖKÜLMÜŞTÜR (bkz. bb84/build_production_server.js).");
  */
  // PROD-REPLACE-END: demo-auth-fallback
}

// ── ETSI 014 uç noktaları ──────────────────────────────────────────
const ROUTE_RE = {
  status: /^\/api\/v1\/keys\/([^/]+)\/status$/,
  enc_keys: /^\/api\/v1\/keys\/([^/]+)\/enc_keys$/,
  dec_keys: /^\/api\/v1\/keys\/([^/]+)\/dec_keys$/,
};

async function handleStatus(req, res, counterpartSaeId) {
  const callerSaeId = await authenticate(req); // bu çağrıda "master" rolündeki taraf
  const routeKey = KMEKeyStore.routeKeyFromSAEPair(callerSaeId, counterpartSaeId);
  const total = store.availableCount(routeKey), keySize = store.defaultSize(routeKey, DEFAULT_KEY_SIZE_BITS);
  // ETSI GS QKD 014 §6.1 "Status" JSON alanları:
  sendJson(res, 200, {
    source_KME_ID: "PhotonNet-KME-1",
    target_KME_ID: "PhotonNet-KME-1", // bu referans sunucuda tek KME örneği hem master hem slave'e hizmet eder (bkz. dosya-üstü mimari notu)
    master_SAE_ID: callerSaeId,
    slave_SAE_ID: counterpartSaeId,
    key_size: keySize,
    stored_key_count: store.countOfSize(routeKey, keySize), // key_size boyutunda teslim edilebilen; toplam: status_extension.stored_total
    max_key_count: MAX_KEY_COUNT != null ? MAX_KEY_COUNT : 100000,
    max_key_per_request: 128,
    max_key_size: 4096,
    min_key_size: 8,
    max_SAE_ID_count: 0, // çoklu-yayın (multicast) desteklenmiyor
    status_extension: {
      photonnet_note: "Bu KME yalnızca CascadeReconciliation.reconcile() ile residualErrors=0 doğrulanmış VE QKDSecurityProof.secureKeyLengthWithMu() ile ℓ>0 finite-key-kanıtlı bloklardan üretilmiş anahtarları servis eder.",
      half_open_ttl_s: HALF_OPEN_TTL_MS / 1000,
      keystore_scrub: store.journal ? { ok: scrub.ok, rewrites: scrub.rewrites, pending_removals: scrub.removedSinceLast, last_error: scrub.lastError, delay_ms: KEYSTORE_SCRUB_MS } : null,
      half_open_count: store.halfOpenCount,
      destroyed_count: store.destroyedCount,
      expired_half_open_count: store.expiredCount,
      key_max_age_s: KEY_MAX_AGE_MS == null ? null : KEY_MAX_AGE_MS / 1000,
      expired_aged_count: store.expiredAgedCount,
      max_key_count_enforced: MAX_KEY_COUNT != null,
      dropped_capacity_count: store.droppedCapacityCount,
      rejected_replay_count: store.rejectedReplayCount,
      rejected_import_count: store.rejectedFiles,
      retired_ids: store.retired.size,
      retired_max: RETIRED_MAX,
      retired_evicted_count: store.retiredEvictedCount,
      retired_pruned_count: store.retiredPrunedCount,
      import_watermark_ms: store.watermarkMs,
      rejected_watermark_count: store.rejectedWatermarkCount,
      stored_total: total,
      stored_by_size: Object.fromEntries(store.sizeCounts[routeKey] || []),
      stored_by_source: store.storedBySource(routeKey),
    },
  });
}

async function handleEncKeys(req, res, slaveSaeId) {
  const masterSaeId = await authenticate(req);
  assertShieldGate([slaveSaeId]); // karşı taraf alamayacaksa master'a da verme (yarı-açık anahtar bırakma)
  const routeKey = KMEKeyStore.routeKeyFromSAEPair(masterSaeId, slaveSaeId);

  let params = {};
  if (req.method === "POST") {
    const raw = await readBody(req);
    if (raw) { try { params = JSON.parse(raw); } catch { throw new KMEError(400, "İstek gövdesi geçerli JSON değil"); } }
  } else {
    const u = new URL(req.url, "http://x");
    if (u.searchParams.has("number")) params.number = parseInt(u.searchParams.get("number"), 10);
    if (u.searchParams.has("size")) params.size = parseInt(u.searchParams.get("size"), 10);
  }
  const number = params.number ?? 1;
  if (!Number.isInteger(number) || number < 1 || number > 128) throw new KMEError(400, "'number' 1-128 aralığında bir tam sayı olmalı (max_key_per_request)");

  journalReady();
  const chosen = store.takeForMaster(routeKey, number, params.size ?? null, { master: masterSaeId, slave: slaveSaeId });
  await journalCommit();
  sendJson(res, 200, { keys: chosen.map(e => ({ key_ID: e.key_ID, key: e.key })) });
}

async function handleDecKeys(req, res, masterSaeId) {
  const slaveSaeId = await authenticate(req);
  const routeKey = KMEKeyStore.routeKeyFromSAEPair(slaveSaeId, masterSaeId);

  let keyIds = [];
  if (req.method === "POST") {
    const raw = await readBody(req);
    let params = {};
    if (raw) { try { params = JSON.parse(raw); } catch { throw new KMEError(400, "İstek gövdesi geçerli JSON değil"); } }
    if (!Array.isArray(params.key_IDs) || !params.key_IDs.length) throw new KMEError(400, "'key_IDs' dizisi (en az 1 eleman) gerekli — biçim: [{\"key_ID\":\"<uuid>\"}]");
    keyIds = params.key_IDs.map(k => (typeof k === "string" ? k : k.key_ID));
  } else {
    const u = new URL(req.url, "http://x");
    const single = u.searchParams.get("key_ID");
    if (!single) throw new KMEError(400, "'key_ID' query parametresi gerekli (GET biçimi)");
    keyIds = [single];
  }

  journalReady();
  const chosen = store.takeForSlave(routeKey, keyIds, { caller: slaveSaeId, master: masterSaeId });
  await journalCommit();
  sendJson(res, 200, { keys: chosen.map(e => ({ key_ID: e.key_ID, key: e.key })) });
}

const server_handler = async (req, res) => {
  try {
    const path = req.url.split("?")[0];
    let m;
    if ((m = path.match(ROUTE_RE.status)) && req.method === "GET") {
      await handleStatus(req, res, decodeURIComponent(m[1]));
    } else if ((m = path.match(ROUTE_RE.enc_keys)) && (req.method === "POST" || req.method === "GET")) {
      await handleEncKeys(req, res, decodeURIComponent(m[1]));
    } else if ((m = path.match(ROUTE_RE.dec_keys)) && (req.method === "POST" || req.method === "GET")) {
      await handleDecKeys(req, res, decodeURIComponent(m[1]));
    } else {
      sendJson(res, 404, { message: "Bilinmeyen ETSI 014 uç noktası", path, method: req.method });
    }
  } catch (e) {
    // İstemci bağlantıyı ZATEN kapattıysa (readBody'nin "close" savunma
    // hattı bu durumda da reddeder — bkz. readBody) yanıt yazmaya
    // ÇALIŞMA: soket zaten yok/kapanıyor, res.end() burada anlamsız/
    // hatalı olurdu — kimse dinlemiyor.
    if (res.writableEnded || (res.socket && res.socket.destroyed)) {
      // yine de log'la (KMEError DIŞI/beklenmeyen bir durumsa) ama yanıt YAZMA
      if (!(e instanceof KMEError)) console.error("[KME] Beklenmeyen hata (istemci zaten ayrılmış):", e);
    } else {
      // İstek gövdesi TAM okunmadıysa (aşağıdaki `finally` bu bağlantıyı
      // yanıttan SONRA kapatacak) istemciye ÖNCEDEN "Connection: close"
      // bildir — aksi halde istemcinin keep-alive ajanı bu soketi
      // GELECEK bir istek için "boşta" sanıp yeniden kullanmaya çalışabilir
      // (biz onu az sonra yok edeceğimiz için bu, o SONRAKİ isteğe
      // yanlışlıkla ECONNRESET olarak yansır — bu düzeltmenin KENDİSİNİN
      // yanlışlıkla yeni bir belirsizlik yüzeyi açmaması için eklendi).
      if (!req.complete) res.setHeader("Connection", "close");
      if (e instanceof KMEError) {
        sendJson(res, e.statusCode, { message: e.message });
      } else {
        console.error("[KME] Beklenmeyen hata:", e);
        sendJson(res, 500, { message: "Sunucu iç hatası" });
      }
    }
  } finally {
    // KAOS MÜHENDİSLİĞİ #5 DÜZELTMESİ: istek gövdesi TAM okunmadan
    // (req.complete===false — ör. readBody'nin yukarıdaki 413 erken-red
    // yolu) bir yanıt gönderildiyse, bağlantıyı yanıt TAMAMEN
    // gönderildikten SONRA kapat — okunmamış artık gövde baytları,
    // KEEP-ALIVE ile aynı soket üzerinden gelecek SIRADAKİ isteğin HTTP
    // ayrıştırmasını bozmasın (bu artıkların yanlışlıkla bir sonraki
    // isteğin başlangıcı gibi ayrıştırılması riski).
    if (!req.complete && req.socket && !req.socket.destroyed) {
      if (res.writableEnded) req.socket.destroy();
      else res.once("finish", () => { if (!req.socket.destroyed) req.socket.destroy(); });
    }
  }
};

let server;
let modeDesc;
if (args.cert && args.key && args.ca) {
  // ── GERÇEK mTLS MODU — ETSI GS QKD 014 uyumlu ──
  // requestCert:true  → istemciden sertifika İSTENİR
  // rejectUnauthorized:true → CA'ya karşı doğrulanamayan/sunulmayan/İPTAL
  //   EDİLMİŞ (crl verilmişse) sertifikalar TLS HANDSHAKE aşamasında
  //   reddedilir — uygulama kodu (authenticate()) yalnızca ZATEN
  //   kriptografik olarak doğrulanmış istemcileri görür.
  // ca:[...] → yalnızca BU CA'nın imzaladığı istemci sertifikaları kabul edilir
  //   (bkz. pki_tools/ca_init.sh — SAE'lere dağıtılan sertifikaları imzalayan CA).
  // crl:[...] (opsiyonel) → CA'ya karşı GEÇERLİ olsa bile, BU listede
  //   (pki_tools/revoke_cert.sh'in ürettiği) seri numarası bulunan
  //   sertifikalar YİNE DE reddedilir — bkz. pki_tools/revoke_cert.sh.
  let secureOpts = {
    cert: fs.readFileSync(args.cert), key: fs.readFileSync(args.key),
    ca: [fs.readFileSync(args.ca)], requestCert: true, rejectUnauthorized: true,
  };
  if (args.crl) secureOpts.crl = [fs.readFileSync(args.crl)];
  server = https.createServer(secureOpts, server_handler);
  MTLS_ENABLED = true;
  modeDesc = `https (GERÇEK mTLS ETKİN — istemciler CA-imzalı sertifika SUNMAK ZORUNDA${args.crl ? "; CRL iptal kontrolü AKTİF" : ""}${args["ocsp-responder"] ? "; OCSP canlı iptal kontrolü AKTİF" : ""}${SHIELD_GATE_PATH ? `; KALKAN KAPISI AKTİF (${SHIELD_GATE_PATH}, fail-closed)` : ""}${KEYSTORE_INBOX ? `; anahtar gelen kutusu ${KEYSTORE_INBOX}` : ""})`;
  // TLS handshake reddedilen bağlantıları (yanlış/eksik/CA-dışı/İPTAL
  // EDİLMİŞ sertifika) GÖZLEMLENEBİLİRLİK için logla — istemciye HİÇBİR
  // ek bilgi SIZDIRILMAZ (bağlantı zaten TLS seviyesinde kesildi),
  // yalnızca sunucu tarafında kayıt.
  // KALKAN KAPISI — bağlantı düzeyi: düğüm kalkanı BLOCK / kapı bayat ise
  // doğrulanmış mTLS oturumu, HİÇBİR HTTP verisi işlenmeden kesilir.
  // Keep-alive ile AÇIK KALAN oturumlar da izlenir: kapı kapandığında (BLOCK /
  // bayat) 200 ms içinde HEPSİ kesilir — yalnız yeni bağlantıları reddetmek
  // yetmez, aksi halde önceden açılmış bir oturum BLOCK boyunca kullanılabilirdi.
  if (SHIELD_GATE_PATH) {
    const liveTls = new Set();
    server.on("secureConnection", (tlsSocket) => {
      const v = shieldGateConnectionVerdict();
      if (!v.allowed) {
        console.warn(`[KME] Kalkan kapısı mTLS oturumunu KESTİ: ${v.reason}`);
        tlsSocket.destroy();
        return;
      }
      liveTls.add(tlsSocket);
      tlsSocket.on("close", () => liveTls.delete(tlsSocket));
    });
    if (require.main === module) {
      setInterval(() => {
        if (!liveTls.size) return;
        const v = shieldGateConnectionVerdict();
        if (!v.allowed) {
          console.warn(`[KME] Kalkan kapısı kapandı — ${liveTls.size} açık mTLS oturumu KESİLİYOR: ${v.reason}`);
          for (const sock of liveTls) sock.destroy();
          liveTls.clear();
        }
      }, 200);
    }
  }
  server.on("tlsClientError", (err, tlsSocket) => {
    console.warn(`[KME] mTLS handshake reddedildi (${tlsSocket && tlsSocket.remoteAddress || "?"}): ${err.message}`);
  });

  // ── CRL HOT-RELOAD ── pki_tools/revoke_cert.sh çalıştırıldığında
  // sunucuyu YENİDEN BAŞLATMAYA GEREK KALMASIN diye CRL dosyasını izler
  // ve değiştiğinde https.Server.setSecureContext ile TLS bağlamını
  // CANLI günceller (yeni bağlantılar HEMEN yeni CRL'e göre değerlendirilir
  // — zaten açık bağlantılar etkilenmez, yalnızca TLS handshake seviyesinde
  // etkilidir, bu ETSI 014'ün "her istek yeni bir istemcinin bağlanması"
  // modeliyle uyumludur çünkü bu API'de kalıcı bağlantı tutulmaz).
  if (args.crl) {
    fs.watchFile(args.crl, { interval: 2000 }, () => {
      try {
        const next = { ...secureOpts, crl: [fs.readFileSync(args.crl)] };
        server.setSecureContext(next); secureOpts = next; // sonraki sertifika yenilemesi bu CRL'yi korur
        console.log(`[KME] CRL yeniden yüklendi (${args.crl}) — yeni bağlantılar güncel iptal listesine göre değerlendirilecek.`);
      } catch (e) {
        console.error(`[KME] CRL yeniden yükleme HATASI (eski CRL kullanılmaya devam ediliyor): ${e.message}`);
      }
    });
  }
  // ── SUNUCU SERTİFİKASI HOT-RELOAD ── rotate_cert.sh anahtar ve sertifikayı iki ayrı dosya olarak değiştirir. Yalnız ikisi
  // eşleşiyorsa ve sertifika şu an geçerliyse yüklenir; aksi hâlde eskisiyle sürülür ve sonraki değişiklikte yeniden denenir.
  // Yeniden başlatma gerekmez: havuz ve yarı-açık anahtarlar yerinde kalır. Açık bağlantılar kapanana dek eski oturumla sürer.
  const reloadServerCert = () => {
    try {
      const cert = fs.readFileSync(args.cert), key = fs.readFileSync(args.key);
      if (cert.equals(secureOpts.cert) && key.equals(secureOpts.key)) return;
      const x = new crypto.X509Certificate(cert), now = Date.now();
      if (!x.checkPrivateKey(crypto.createPrivateKey(key))) throw new Error("anahtar ile sertifika eşleşmiyor (yenileme sürüyor olabilir)");
      if (!(Date.parse(x.validFrom) <= now + 60000 && now < Date.parse(x.validTo))) throw new Error(`sertifika şu an geçerli değil (${x.validFrom} – ${x.validTo})`);
      const next = { ...secureOpts, cert, key };
      server.setSecureContext(next); secureOpts = next;
      console.log(`[KME] Sunucu sertifikası yeniden yüklendi (bitiş ${x.validTo}) — yeni bağlantılar yeni sertifikayı görür.`);
    } catch (e) {
      console.error(`[KME] Sunucu sertifikası yeniden yüklenemedi (eskisi kullanılmaya devam ediyor): ${e.message}`);
    }
  };
  for (const f of new Set([args.cert, args.key])) fs.watchFile(f, { interval: 2000 }, reloadServerCert);
}
// PROD-STRIP-BEGIN: demo-server-modes
else if (args.cert && args.key) {
  server = https.createServer({ cert: fs.readFileSync(args.cert), key: fs.readFileSync(args.key) }, server_handler);
  modeDesc = "https (yalnızca SUNUCU kimliği doğrulanıyor — istemci mTLS'i KAPALI, --ca verilmedi)";
  console.log("[KME] İKAZ: --ca verilmedi — mTLS (istemci sertifikası doğrulaması) DEVRE DIŞI. SAE kimliği hâlâ X-SAE-ID header'ından okunuyor (demo). Gerçek mTLS için --ca=<CA sertifikası> da verin (bkz. pki_tools/).");
} else {
  server = http.createServer(server_handler);
  modeDesc = "http (İKAZ: TLS YOK — yalnızca yerel demo)";
  console.log("[KME] İKAZ: --cert/--key verilmedi — düz HTTP ile başlatılıyor. ETSI GS QKD 014 ÜRETİMDE (S)TLS + karşılıklı istemci sertifikası doğrulaması ZORUNLU KILAR. Bu mod SADECE yerel demo/entegrasyon testi içindir.");
}
// PROD-STRIP-END: demo-server-modes
// PROD-REPLACE-BEGIN: demo-server-modes
/*
else {
  throw new Error("Üretim derlemesi: --cert/--key/--ca üçü BİRLİKTE verilmelidir (mTLS zorunlu) — header-tabanlı/TLS'siz geri düşüş modları bu derlemede fiziksel olarak SÖKÜLMÜŞTÜR (bkz. bb84/build_production_server.js). Sunucu BAŞLATILMIYOR.");
}
*/
// PROD-REPLACE-END: demo-server-modes

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`[KME] ETSI GS QKD 014 referans sunucusu dinliyor: ${args.cert ? "https" : "http"}://localhost:${PORT} — mod: ${modeDesc}`);
    // PROD-STRIP-BEGIN: demo-auth-token-log
    if (!MTLS_ENABLED) console.log(`[KME] Kimlik doğrulama token'ı (demo, yalnızca header-modunda kullanılır): ${AUTH_TOKEN}`);
    // PROD-STRIP-END: demo-auth-token-log
  });
}

module.exports = { KMEKeyStore, KMEError, IssuedJournal, store, server, readShieldGate, assertShieldGate, drainKeystoreInbox };
