#!/usr/bin/env bash
# rotate_cert.sh — KISA ÖMÜRLÜ sertifika stratejisinin gerektirdiği
# ROTASYON adımı: mevcut bir SAE/sunucu sertifikasının süresi dolmadan
# ÖNCE yenisini üretir. Kısa ömür (varsayılan 7 gün, bkz. sign_csr.sh)
# yalnızca DÜZENLİ rotasyon ile sürdürülebilir — aksi halde SAE'ler
# bağlantı kesintisi yaşar.
#
# KAPSAM NOTU: Bu script, CA ile SAE/sunucunun AYNI ortamda (test/küçük
# dağıtım) yönetildiği durumlar için bir KOLAYLIK sarmalayıcısıdır —
# issue_cert.sh + sign_csr.sh'i art arda çalıştırır. GERÇEK hava-
# boşluklu bir dağıtımda bu iki adım FİZİKSEL OLARAK AYRI makinelerde
# çalıştırılır (bkz. issue_cert.sh/sign_csr.sh dosya-üstü notları) —
# orada rotasyon, CSR'ı otomatik/manuel olarak CA'ya taşıyan bir süreç
# gerektirir (bu script o taşımayı SİMÜLE ETMEZ, yalnızca colocated
# durumda kısayoldur).
#
# ESKİ SERTİFİKAYI DA İPTAL ETMEK İSTER MİSİNİZ? Kısa ömürlü
# sertifikalarda bu genelde GEREKSİZDİR (birkaç gün içinde zaten süresi
# dolacak) — ama özel anahtarın SIZDIĞINDAN ŞÜPHELENİYORSANIZ,
# --revoke-old ile eski sertifikayı da ANINDA iptal edin (bkz.
# revoke_cert.sh).
#
# KULLANIM:
#   ./rotate_cert.sh <pki_dizini> client SAE-ANK [gün=7] [--revoke-old]
#   ./rotate_cert.sh <pki_dizini> server localhost 7
# ═══════════════════════════════════════════════════════════════════
set -euo pipefail

PKI_DIR="${1:?kullanım: rotate_cert.sh <pki_dizini> <server|client> <CN> [gün] [--revoke-old]}"
ROLE="${2:?rol gerekli}"
CN="${3:?CN gerekli}"
DAYS="${4:-7}"
REVOKE_OLD=0
for a in "${@:5}"; do
  [ "$a" = "--revoke-old" ] && REVOKE_OLD=1
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OLD_CERT="$PKI_DIR/${CN}-cert.pem"

# SIRA (docs/PERFORMANCE_RELIABILITY.md): önce yeni çift üretilir, sonra dosyalar yer değiştirir, en son eskisi iptal edilir.
# Eskiden eski sertifika BAŞTA taşınıyor/iptal ediliyordu; RSA-4096 anahtarı üretilirken (ölçülen 1,4–3,4 s) ortada geçerli
# sertifika yoktu. Üretim ya da imza BAŞARISIZ olursa eski dosyalar yerinde kalır; --revoke-old verildiyse (sızma şüphesi)
# eski sertifika yine de iptal edilir ve betik hata koduyla çıkar. Bedeli: eski sertifika, yenisi üretilene kadar (birkaç
# saniye) geçerli kalır. Bu süre bile kabul edilemezse ÖNCE revoke_cert.sh çalıştırın, sonra bu betiği --revoke-old olmadan.
revoke_old() {
  if [ "$REVOKE_OLD" = "1" ] && [ -n "$OLD_COPY" ]; then
    echo "[ROTATE] --revoke-old: eski sertifika iptal ediliyor..."
    "$SCRIPT_DIR/revoke_cert.sh" "$PKI_DIR" "$OLD_COPY"
  fi
}
OLD_COPY=""
if [ -f "$OLD_CERT" ]; then
  OLD_COPY="${OLD_CERT}.previous.$(date -u +%Y%m%dT%H%M%SZ)"
  cp -p "$OLD_CERT" "$OLD_COPY"
fi

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT
if ! "$SCRIPT_DIR/issue_cert.sh" "$TMP_DIR" "$ROLE" "$CN" >/dev/null || ! "$SCRIPT_DIR/sign_csr.sh" "$PKI_DIR" "$TMP_DIR/${CN}.csr" "$ROLE" "$DAYS" >/dev/null; then
  echo "HATA: yeni sertifika üretilemedi — ${CN} için eski anahtar ve sertifika dosyası yerinde bırakıldı." >&2
  revoke_old
  exit 1
fi

# ATOMİK YAZMA (Kaos Müh. #7'deki CRL düzeltmesiyle AYNI mantık —
# revoke_cert.sh'nin CRL'i doğrudan üzerine yazması yerine .tmp+mv
# kullanmasına neden olan gerekçe): bu dosyaları GERÇEK bir makine
# (SAE/sunucu süreci) kendi başına periyodik olarak okuyorsa, doğrudan
# `cp` hedef dosyayı KISALTIP yazar — o an okuyan bir süreç kesik/boş
# bir sertifika/anahtar dosyası görebilir. Şimdi her ikisi de AYNI
# dizinde bir .tmp'ye yazılıp `mv -f` ile atomik olarak taşınıyor.
cp "$TMP_DIR/${CN}-key.pem" "$PKI_DIR/${CN}-key.pem.tmp"
chmod 600 "$PKI_DIR/${CN}-key.pem.tmp"
cp "$TMP_DIR/${CN}-cert.pem" "$PKI_DIR/${CN}-cert.pem.tmp"
# İki yeniden adlandırma ard arda. Aralarındaki kısa anda anahtar yeni, sertifika eskidir: okuyan süreç çiftin eşleştiğini
# denetlemelidir (KME denetler ve eşleşmiyorsa eskisiyle sürer).
mv -f "$PKI_DIR/${CN}-key.pem.tmp" "$PKI_DIR/${CN}-key.pem"
mv -f "$PKI_DIR/${CN}-cert.pem.tmp" "$PKI_DIR/${CN}-cert.pem"
revoke_old

EXPIRY=$(openssl x509 -in "$PKI_DIR/${CN}-cert.pem" -noout -enddate | cut -d= -f2)
echo "[ROTATE] YENİLENDİ: ${CN} (rol=${ROLE}) — yeni sertifika ${DAYS} gün geçerli, bitiş: ${EXPIRY}"
echo "[ROTATE] Öneri: bu rotasyonu bitiş tarihinden ~2 gün önce tekrar çalıştıracak bir zamanlanmış görev kurun (ör. cron/systemd-timer) — kısa ömürlü sertifika stratejisi SÜREKLİ rotasyon gerektirir."
