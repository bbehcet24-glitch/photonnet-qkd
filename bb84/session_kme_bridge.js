"use strict";
/**
 * session_kme_bridge.js — oturum çıktısından KME anahtar deposuna köprü (çekirdek değişmez).
 * ═══════════════════════════════════════════════════════════════════
 * SecureMessageSession bir LEO geçişini ya da fiber bloğunu teslim ettiğinde (status DELIVERED), mesajın OTP'sinde
 * kullanılmayan uçtan uca kanıtlı anahtar `spareKeyBits`'tedir (ℓ − mesaj biti; zincirde röle ile taşınmış, iki uçta aynı).
 * Bu modül onu ETSI GS QKD 014 sunucusunun (etsi014_kme_server.js) içe aktarım biçimine çevirir ve sunucunun gelen kutusuna
 * (--keystore-inbox) ATOMİK olarak bırakır: önce gizli bir .tmp dosyası (mod 600), sonra rename — sunucu yarım dosya görmez.
 *
 *   • Anahtar sabit boyutlu parçalara bölünür (varsayılan 256 bit); kalan (boyuttan kısa) kuyruk ATILIR, asla dolgulanmaz.
 *   • Her parça: key_ID (UUID), producedAtMs (gizlilik yükseltmesinin anı; KME anahtar ömrü buradan sayılır), source
 *     (kaynak bacak etiketi, ör. "leo-pass", "fiber") ve blockIndex.
 *   • Rota adı KME'nin kuralıyla (SAE- ön eki soyulur, alfabetik sıralanır) SAE çiftinden türetilir.
 * Güven sınırı: gelen kutusu dizinine yazabilen herkes anahtar enjekte edebilir (--keystore ile aynı sınır: tmpfs + yalnız
 * KME kullanıcısı). Bu dosya anahtar materyalini diske yazar; KME onu yükleyince siler.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/** KME'nin routeKeyFromSAEPair kuralı. */
function routeKeyForSAEs(saeA, saeB) {
  const strip = (s) => String(s).replace(/^SAE-/i, "");
  return [strip(saeA), strip(saeB)].sort().join("-");
}

const { bitsToBase64 } = require("./photonnet_core.js"); // KeyDeliveryStore'un kullandığı paketleme (MSB önce)

/**
 * Teslim edilmiş bir oturum sonucundan KME içe aktarım nesnesi.
 * @param {object} result SecureMessageSession.run() sonucu (status "DELIVERED" olmalı)
 * @param {{routeKey: string, source: string, sizeBits?: number, producedAtMs?: number, idOf?: () => string}} o
 * @returns {{exportObj: object, keys: Array<{key_ID: string, bits: number[]}>, discardedBits: number}}
 */
function sessionKeysToExport(result, o) {
  if (!result || result.status !== "DELIVERED" || !Array.isArray(result.spareKeyBits))
    throw new TypeError("sessionKeysToExport: yalnız teslim edilmiş (DELIVERED) bir oturumun anahtarı aktarılabilir");
  const sizeBits = o.sizeBits == null ? 256 : o.sizeBits;
  if (!Number.isInteger(sizeBits) || sizeBits < 8 || sizeBits % 8 !== 0) throw new RangeError("sessionKeysToExport: sizeBits 8'in pozitif katı olmalı");
  if (typeof o.routeKey !== "string" || !o.routeKey) throw new TypeError("sessionKeysToExport: routeKey zorunlu");
  if (typeof o.source !== "string" || !/^[A-Za-z0-9._:-]{1,64}$/.test(o.source)) throw new TypeError("sessionKeysToExport: source etiketi zorunlu ([A-Za-z0-9._:-], ≤ 64)");
  const producedAtMs = o.producedAtMs == null ? Date.now() : o.producedAtMs;
  const idOf = o.idOf || (() => crypto.randomUUID());
  const bits = result.spareKeyBits, n = Math.floor(bits.length / sizeBits), keys = [];
  for (let i = 0; i < n; i++) keys.push({ key_ID: idOf(), bits: bits.slice(i * sizeBits, (i + 1) * sizeBits) });
  const entries = keys.map((k, i) => ({ key_ID: k.key_ID, key: bitsToBase64(k.bits), sizeBits, blockIndex: i + 1, producedAtMs, source: o.source }));
  return { exportObj: { routes: { [o.routeKey]: entries } }, keys, discardedBits: bits.length - n * sizeBits };
}

/** Gelen kutusuna atomik bırakma: .tmp (mod 600) → rename. Döner: son dosya yolu. */
function writeInboxAtomic(dir, exportObj) {
  const id = `${Date.now()}-${crypto.randomUUID()}`;
  const tmp = path.join(dir, `.${id}.tmp`), dst = path.join(dir, `${id}.json`);
  fs.writeFileSync(tmp, JSON.stringify(exportObj), { mode: 0o600 });
  fs.renameSync(tmp, dst);
  return dst;
}

module.exports = { routeKeyForSAEs, bitsToBase64, sessionKeysToExport, writeInboxAtomic };
