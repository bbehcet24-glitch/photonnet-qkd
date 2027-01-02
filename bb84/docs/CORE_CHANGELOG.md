# photonnet_core.js — Çekirdek Sürüm Günlüğü

`bb84/photonnet_core.js`, `PhotonNet2.jsx`'ten `bb84/tools/extract_core.js` ile otomatik çıkarılır
(CI kapısı 2: `extract_core.js --check`). Çekirdek SHA-256'sı birçok testte sabitlenmiştir; bu dosya
her sürüm değişikliğinin tek kaydıdır. Bu tarihten önce yazılmış rapor ve belgeler (ör. `bb84/reports/*`,
EIC test raporu) **v1** hash'ine atıf yapar — bu beklenen bir durumdur, o belgeler v1 dönemini anlatır.

| Sürüm | SHA-256 | Kısa |
|---|---|---|
| v1 | `8f879fde86be012938e710deda77c55d0c1e8e340c2b82f8672ce02bf4dc7b05` | `8f879fde…dc7b05` |
| v2 | `157d81da543cabfafca4a58b69aac574ce7180ac760563cecd918c666581cf3b` | `157d81da…81cf3b` |
| v3 | `421513f72bad1fb32b24c78453f9f6fdcbdbab83bd10f044d58ffc71b42bb3d4` | `421513f7…2bb3d4` |
| v4 | `af1f56a1adbe6e7d7566d361aedc60c4149ecf49557f4e8f2c535937f01a12c3` | `af1f56a1…1a12c3` |
| v4.1 | `5c12cde3a6c1d4acfb935dfb9aade5e5b79a42a65d7e6e04e92d88586b676313` | `5c12cde3…676313` |
| v4.2 | `b7b6b2437ecdd037cff301b2441ac522244018294a4755b8b3d36876c3a4a560` | `b7b6b243…a4a560` |
| v4.3 | `5b7521ab4157de7491fcbc98dd134a84b26b881814d3aa3dc5726c3aa4f342c2` | `5b7521ab…f342c2` |
| v4.4 | `e8de863c426936e0398c9848b9cdea5441ec846ec5dad9854f8976201343815c` | `e8de863c…43815c` |
| v5 (5fe76eb) | `f34e3c7b75bcac86aa06c192f3cec9c64931a14bef661b050792825249b3cc7f` | `f34e3c7b…b3cc7f` |
| v5 (f391152, yalnız arayüz) | `528321cb930b3266c602f42a0ab304128e839ba663b1dbb4bdaad02de1130cc1` | `528321cb…130cc1` |
| v5.1 | `11bf00156cf2efea1d6f077636762a921a89be5607466e859590596178651f79` | `11bf0015…651f79` |
| v5.2 | `6a5effd30eb0be09d1e8bcc9701ddbeba236a0db38818edafc90adac16e91c6b` | `6a5effd3…e91c6b` |
| v5.3 | `f8c93cbba99124b5c35e0d0b01601b2bf5982689a9ebf08dc2b0c709cef0008f` | `f8c93cbb…f0008f` |
| v5.4 | `4f664688da958752abb7ede77890f1d94640250aca988c6d2e7fadf46f492b39` | `4f664688…492b39` |
| v5.4 (yalnız arayüz: başlık) | `13b8bd0ccae688b682e28399c212426636990ede04c1df7784a68a4aab75316c` | `13b8bd0c…75316c` |
| v5.5 | `00c03aecc4462c86ff3d5429bb47e585299a9d4a1baf43612100bc0339a4b8b1` | `00c03aec…a4b8b1` |
| v5.6 | `4ebd333066666254d62a44e6468d4f431a07f628c7d8a1fe41a68b9c8dea769a` | `4ebd3330…ea769a` |
| v5.6 (yalnız arayüz: gelişmiş kanal çekmecesi) | `6596a516eda82a53ba76222e9801af7321afb3be1fef0829f73aae8e4e841d3c` | `6596a516…841d3c` |
| v5.7 | `d141cef67f152d3ed3d7cb8edca2dceed010f92a7e77097231ebf09563534d19` | `d141cef6…534d19` |
| v5.8 | `b5fd9cf5d0abf2e9c4d14320a916440d64d27482e20516a9102282c5943231ab` | `b5fd9cf5…3231ab` |
| v5.8 (yalnız arayüz: atlama kuralı) | `4970cfde2b082a65734474a76be28a6e828f542c9562f6733a2367d01b5f98d1` | `4970cfde…5f98d1` |
| v5.9 | `66d3fc031e6eb79faeac59529a32edc3719fa421dd6b61e29cca128a04027c73` | `66d3fc03…027c73` |
| v6.0 | `99fdfbb16725e8cbfba1d374448a42f97c6bc32a941b993501f63f2a06b488ef` | `99fdfbb1…b488ef` |
| v6.1 | `28e9fe0fcb0380357acf3f79a5f855b01fc75485626e24190953f5e6262432f6` | `28e9fe0f…2432f6` |
| v6.2 | `b2f7f71a56e3d1571459c422d83a1d8746b984a611be1972c66dc2d9a2b93ee4` | `b2f7f71a…b93ee4` |
| v6.3 | `b2b450d22505eac6865886a87375bed0b9d11fbd94065eec3d00067410c0f022` | `b2b450d2…c0f022` |
| v6.4 | `02ca6caca4419fab39bf2e9c8c9f00996d22a928984c75d33b4a7dd3e74db1fd` | `02ca6cac…4db1fd` |
| v6.5 | `35a867b4c159346c291f5530253959acc53a99928bb32aec92237d903d417c0c` | `35a867b4…417c0c` |
| v6.6 | `4d5cf203450085538efd21ba6f55796ffdb454ef8c5e2ae270fc2b892e466e40` | `4d5cf203…466e40` |
| v6.7 | `ba4a0d024671a7970668afccf8a95adc6b3282f9e50b1f25d7c87e617119dec7` | `ba4a0d02…19dec7` |

### Sürüm ↔ commit ↔ hash eşlemesi (hakem bulgusu P1-2)

Dosya SHA-256'sı `bb84/photonnet_core.js`'nin tamamını kapsar; çekirdek PhotonNet2.jsx'ten çıkarıldığı için yalnız
arayüz metni ya da yorum değişikliği de onu değiştirir. **Protokol parmak izi** (`bb84/tools/protocol_fingerprint.js`)
yalnız dışa aktarılan sembollerin (algoritma sınıfları, fonksiyonlar, sabitler) kaynağından hesaplanır; arayüz
bileşenleri dışa aktarılmadığı için ona girmez. Bir sürümün protokolü değiştirip değiştirmediğini parmak izi söyler.
Her satır `git show <commit>:bb84/photonnet_core.js | sha256sum` ile yeniden üretilebilir; `bb84/protocol_fingerprint_test.js`
(F5) tablodaki her commit için dosya hash'ini git geçmişinden denetler.

| Sürüm | Commit | Tarih | Dosya SHA-256 | Protokol parmak izi | Değişiklik türü |
|---|---|---|---|---|---|
| v4 | 444f42f | 2026-10-25 | `af1f56a1…1a12c3` | `6d122ae0…f2c0e4` | algoritma |
| v4.1 | 01457d9 | 2026-10-25 | `5c12cde3…676313` | `6d122ae0…f2c0e4` | yalnız arayüz (parmak izi v4 ile aynı) |
| v4.2 | 593ae9f | 2026-11-01 | `b7b6b243…a4a560` | `6d122ae0…f2c0e4` | yalnız arayüz (parmak izi v4 ile aynı) |
| v4.3 | 77101a5 | 2026-11-01 | `5b7521ab…f342c2` | `6d122ae0…f2c0e4` | yalnız arayüz (parmak izi v4 ile aynı) |
| v4.4 | 48c5251 | 2026-11-01 | `e8de863c…43815c` | `c553d0bb…1b2f9d` | algoritma |
| v5 | 5fe76eb | 2026-11-01 | `f34e3c7b…b3cc7f` | `a0cc15f1…82dc1d` | algoritma |
| v5 | f391152 | 2026-11-01 | `528321cb…130cc1` | `a0cc15f1…82dc1d` | yalnız arayüz (sürüm adı değişmedi) |
| v5.1 | 6aa3efe | 2026-11-17 | `905987d7…9650e4` | `1637b661…21b64c` | algoritma (bu commit'te 1 test kaldı) |
| v5.1 | 9a07e62 | 2026-11-17 | `11bf0015…651f79` | `01a8dbc8…0078c8` | algoritma (havuz rastgeleliği enjekte edilebilir) |
| v5.2 | 3d615e2 | 2026-11-17 | `6a5effd3…e91c6b` | `f8cfe1b5…03788c` | algoritma |
| v5.3 | 2325e7a | 2026-11-20 | `f8c93cbb…f0008f` | `b5b0a321…a8ed1d` | algoritma |
| v5.4 | 7218829 | 2026-11-20 | `4f664688…492b39` | `6b874b6c…197cfc` | algoritma |
| v5.4 | ee56074 | 2026-11-23 | `13b8bd0c…75316c` | `6b874b6c…197cfc` | yalnız arayüz (sürüm adı değişmedi) |
| v5.5 | be44dcd | 2026-11-29 | `00c03aec…a4b8b1` | `04f821c6…7b1974` | algoritma (isteğe bağlı kanal/gürültü seçenekleri; varsayılan davranış v5.4 ile aynı) |
| v5.6 | dbd3b24 | 2026-11-29 | `4ebd3330…ea769a` | `781b591b…be8227` | algoritma (isteğe bağlı decoy kaynağı; varsayılan ve v5.5 olay modu aynı) |
| v5.6 | 4f13425 | 2026-11-29 | `6596a516…841d3c` | `781b591b…be8227` | yalnız arayüz (sürüm adı değişmedi) |
| v5.7 | 8939607 | 2026-11-29 | `d141cef6…534d19` | `f2fed409…f48efc` | algoritma (decoy örnekleyicisinde sınıftan bağımsız ard-darbe; varsayılan davranış v5.6 ile aynı) |
| v5.8 | f36d960 | 2026-11-29 | `b5fd9cf5…3231ab` | `62ca682b…374794` | algoritma (routeHopChannels: bağlantı dalga boyu; tamamı 1550 nm rotalar v5.7 ile aynı) |
| v5.8 | f163303 | 2026-11-29 | `4970cfde…5f98d1` | `62ca682b…374794` | yalnız arayüz (atlama kuralı ⌈km / 60⌉; sürüm adı değişmedi) |
| v5.9 | db8d79a | 2026-11-29 | `66d3fc03…027c73` | `e1611f14…812cac` | algoritma (uydu aşağı-bağlantısında isteğe bağlı açısal işaretleme ve görüş-sınırlı bağlama; varsayılan v5.8 ile aynı) |
| v6.0 | a469678 | 2026-12-12 | `99fdfbb1…b488ef` | `75d6dfcb…4af74b` | algoritma (serbest-uzay atlamasında isteğe bağlı algılama kapısı ve sönümlü turların karartması; varsayılan v5.9 ile aynı) |
| v6.1 | 2cc6ba2 | 2026-12-27 | `28e9fe0f…2432f6` | `fa69e515…3dce56` | algoritma (yinelenen değerlendirmede Cascade sızıntısı birikiyor; tek turda biten oturum v6.0 ile aynı) |
| v6.2 | 34ba598 | 2026-12-27 | `b2f7f71a…b93ee4` | `445bc69b…f79842` | algoritma (hata düzeltme öncesi sızıntı tahmini: sabit f_EC 1,16 yerine ölçülmüş Cascade eğrisi) |
| v6.3 | f4e10da | 2026-12-27 | `b2b450d2…c0f022` | `2b5a72c5…72fc78` | algoritma (olay kipinde isteğe bağlı dedektör ölü zamanı; varsayılan v6.2 ile aynı) |
| v6.4 | 84c4c04 | 2026-12-28 | `02ca6cac…4db1fd` | `19e5d746…310824` | algoritma (olay kipinde isteğe bağlı zincirleme ard-darbe; varsayılan v6.3 ile aynı) |
| v6.5 | a73c9b3 | 2026-12-28 | `35a867b4…417c0c` | `3835e516…8c5d24` | algoritma (olay kipinde tıklama üst sınırı; sınırın altında v6.4 ile aynı) |
| v6.6 | 7ad13c8 | 2027-01-02 | `4d5cf203…466e40` | `2f570a31…aa5563` | algoritma (verimli Cascade; eskisi ecProtocol "cascade-1993" ile v6.5'le aynı) |
| v6.7 | (bu commit) | 2027-01-02 | `ba4a0d02…19dec7` | `ad59d8b8…6e31df` | güvenlik (Cascade'in iki yönlü iletişimi: decoy ℓ'sinde s_Z,0 sayılmaz; tek-foton yolu aynı) |

Bulgu: v4.1, v4.2 ve v4.3 "çekirdek sürümü" olarak numaralandı ama protokolleri v4 ile aynıdır; o dönemde sürüm
numarası arayüz değişikliğinde de artırıldı. v5 adı altında iki farklı dosya hash'i vardır (5fe76eb ve f391152);
protokol aynıdır. v5.1 adı altında iki farklı protokol vardır (6aa3efe ve 9a07e62). Bundan sonra sürüm numarası
yalnız parmak izi değişince artar; yalnız dosya hash'i değişirse sürüm aynı kalır ve tabloya yeni bir satır eklenir.

## v6.7 (2027-01-02) — Cascade'in iki yönlü iletişimi ℓ'de

**Güvenlik düzeltmesi; decoy oturumlarında ℓ küçülebilir.** Cascade'de Alice'in açıkladığı her pariteye Bob kendi paritesiyle yanıt
verir. v6.6'ya kadar ℓ yalnız Alice'in paritelerini sayıyordu. Tupkary ve Lütkenhaus (arXiv:2307.00576) bunun kanıtta eksik olduğunu
gösterir. Bob'un yanıtları Alice'in pariteleri ile hata konumlarından (W = Z_A ⊕ Z_B) hesaplanabildiği için makalenin Denklem (4)'ü
uygulandı: ℓ, W açıklanmış sayılarak hesaplanır.

- Tek-foton (kübit) bitleri: W'yi bilmek n(1 − h(φ)) sınırını değiştirmez; Z⊗Z ile X⊗X değişir, faz hatalarının dağılımı W'nin
  ölçülmesiyle bozulmaz. `secureKeyLengthWithMu` yolu (tek-foton oturumu, KeyPoolBuffer, dolanıklık katmanı) bit bit aynı kalır.
- Boş darbe bitleri: Eve Bob'un bitini bilir, W ile Alice'inkini de öğrenir. `decoyKeyLength(…, { vacuum: false })` s_Z,0'ı sıfır
  sayar; oturum bunu kullanır. Etki karanlık sayımın büyük olduğu hatlarda belirgin: 200 km SNSPD decoy oturumunda v6.6'nın
  ℓ = 8961'inin 4972 biti s_Z,0'dı; v6.7 aynı darbelerle 3989 verir. 120 km InGaAs'ta v6.6 teslim ediyordu, v6.7 bütçe içinde
  anahtar bulamaz.
- `SecureMessageSession` seçeneği `ecAccounting`: `"two-way"` (varsayılan, yukarıdaki), `"both-directions"` (makalenin Denklem (3)'ü:
  Bob'un yanıtları da sızıntıya eklenir, s_Z,0 kalır; kanıt tekniğinden bağımsız), `"one-way"` (v6.6 ile bit bit aynı; yalnız tek
  yönlü hata düzeltmede geçerli, Cascade ile değil). Bilinmeyen değer `RangeError`.
- `network_planner.js` ve `test_afterpulse_cora.js` oturumun muhasebesini izler. Yayımlanmış deneyleri yeniden üreten araçlar
  (Lim 2014, Boaron 2018, Micius 2017, kör hızlar, LEO matrisi) makalelerin kendi formülünü kullanmayı sürdürür.
- **Sınır:** tek-foton için gerekçe operatör düzeyindedir ve `core_v67_two_way_test.js` tek turda (von Neumann, asimptotik) sayısal
  olarak sınar; hakemli bir sonlu-anahtar kanıtı değildir. Kanıt tekniğinden bağımsız sonuç isteyen `"both-directions"` seçmelidir.
- Test: `bb84/core_v67_two_way_test.js`. `PHOTONNET_CORE_VERSION` "v6.7".
- Dosya SHA-256 `ba4a0d024671a7970668afccf8a95adc6b3282f9e50b1f25d7c87e617119dec7`, protokol parmak izi `ad59d8b82a2312956b017db900782ee86cc0918667ca5d394be0d0a5c16e31df`.

## v6.6 (2027-01-02) — verimli Cascade

**Varsayılan davranış değişti: hata düzeltme daha az parite açıklıyor, ℓ büyüyor.** v6.5'in Cascade'i f_EC 1,20–1,40 ile çalışıyordu; Lizbon deneyininki
1,11–1,14 (`docs/REPRODUCTION_BLIND_RATES.md`). İsrafın üç kaynağı vardı, üçü de giderildi:

- Alice'in daha önce açıkladığı pariteler (geri dönüşte yeniden denetlenen bloklar, ikili aramanın açtığı alt bloklar, her geçişin son bloğu) yeniden
  soruluyor ve yeniden sayılıyordu. Alice'in dizisi değişmediği için bunlar yeni bilgi taşımaz. Artık her parite bir kez açıklanır ve sayılır.
- Blok boyu 0,73/Q ve katları yerine k₁ ≈ 1/Q, k₂ ≈ 4/Q (2'nin kuvveti), sonra n/2; 4 yerine 16 geçiş (Martinez-Mateo ve ark., arXiv:1407.3257).
- Ek geçişler çift sayıda hata bırakan blokları yakalar: küçük blokta uzlaşmama oranı %16'ya varıyordu, artık %0,1 dolayında ya da altında.

`EC_LEAK_CURVE` yeni Cascade'le yeniden ölçüldü. `SecureMessageSession` seçeneği `ecProtocol: "cascade-1993"` (ve `reconcile`'da `protocol`) v6.5'in
algoritmasını ve eğrisini bit bit geri getirir. Dönüş biçimi değişmedi.

**Sınır (yeni değil):** sızıntı, Alice'in açıkladığı pariteleri sayar. Bob'un yanıtları hata konumlarını da açığa çıkarır; Tupkary ve Lütkenhaus
(arXiv:2307.00576) bunun genel durumda kanıtta eksik olduğunu, birçok pratik durumda ise anahtar hızını değiştirmediğini gösterir. Bu çekirdekte
hangisinin geçerli olduğu kanıtlanmış değildir; v6.5 ve öncesi için de aynısı geçerlidir.

- Test: `bb84/core_v66_cascade_test.js`. `PHOTONNET_CORE_VERSION` "v6.6".
- Dosya SHA-256 `4d5cf203450085538efd21ba6f55796ffdb454ef8c5e2ae270fc2b892e466e40`, protokol parmak izi `2f570a317224feaeb5da92f6b11b59b47135df1813b651e83e727eb27baa5563`.

## v6.5 (2026-12-28) — olay kipinde tıklama üst sınırı

**Yalnız aşırı büyük isteklerde davranış değişti; öteki bütün çıktılar v6.4 ile bit bit aynı.** Ölçüm (`docs/PERFORMANCE_RELIABILITY.md`) decoy
yolunda 10¹⁰ darbenin süreci bellek yetersizliğinden çökerttiğini, tek-foton yolunda sınırın diziler kurulduktan sonra uygulandığını buldu.

- `QuantumKeyDistribution.requireClickBudget(tıklama)`: beklenen tıklama (zincirleme ard-darbede 1/(1 − P) ile) `MAX_RECONCILE_BITS` (2²⁴) değerini
  aşarsa diziler kurulmadan `RangeError`. `deriveSiftedKeyEvents`'in iki yolunda; RNG tüketmez.
- Test: `bb84/core_v65_click_limit_test.js` (C1–C4). `PHOTONNET_CORE_VERSION` "v6.5".
- Dosya SHA-256 `35a867b4c159346c291f5530253959acc53a99928bb32aec92237d903d417c0c`, protokol parmak izi `3835e5163ef146f86070b422df0cc9c0c14debb5c27452ba111952e8438c5d24`.

## v6.4 (2026-12-28) — zincirleme ard-darbe (isteğe bağlı)

**Algoritma eklendi, varsayılan davranış değişmedi.** Ölçülmüş sayımlar (CORA data190) Poisson'dan daha çok dalgalanıyor (Fano medyanı 1,40);
fazlalık ışıksız koşularda da var, dedektör verimiyle büyüyor ve iki modülde ortak değil. Çekirdeğin ard-darbesi (v5.7) yalnız ortalamayı verir.

- `QuantumKeyDistribution.afterpulseChain(ctx)`; `detectorCtx.afterpulseModel` / `opts.afterpulseModel`: `null`/`"mean"` (v6.3) | `"chain"`.
  Her kaydedilen tıklama P = `afterpulseProb` ile yenisini doğurur: tıklama 1/(1 − P) kat, Fano (1 + P)/(1 − P), QBER (1 − P)·e + P/2.
- Ard-darbe doğuran tıklamanın dedektöründedir (Bob'un bazı ve biti aynı); yoğunluk sınıfı p_k ile çekilir, decoy varsayımı korunur.
- Ölü zamanla: yük 1/(1 − P) ile büyür; P ölü zaman bittikten sonraki olasılıktır. `"chain"`, `afterpulseProb` verilmeden ve darbe
  kipinde reddedilir. **Çekirdeğe gömülü bir P değeri yoktur.**
- Ölçümle tutarlılık (`tools/test_afterpulse_cora.js`, `docs/AFTERPULSE_CHAIN.md`): ışıksız koşulardan alınan P, ışıklı koşuların Fano'sunu
  iki standart hata içinde veriyor. Model bu veriye bakılarak eklendi; bağımsız kanıt DEĞİLDİR.
- Modellenmeyen: tuzak ömrü, P'nin verim/sıcaklıkla değişimi, bazlar arasında paylaşılan dedektör, arayüz ayarı.
- Test: `bb84/core_v64_afterpulse_chain_test.js` (A1–A8). `PHOTONNET_CORE_VERSION` "v6.4".
- Dosya SHA-256 `02ca6caca4419fab39bf2e9c8c9f00996d22a928984c75d33b4a7dd3e74db1fd`, protokol parmak izi `19e5d746e1023cee62f7866eaa0cf5e4fd79823b9ad583aff04ba381ff310824`.

## v6.3 (2026-12-27) — dedektör ölü zamanı (isteğe bağlı)

**Algoritma eklendi, varsayılan davranış değişmedi.** Yayımlanmış deneylerin kör tahmininde (`docs/REPRODUCTION_BLIND_RATES.md`) yüksek sayım
hızında model fazla hız veriyordu; çekirdekte ölü zaman yoktu.

- `QuantumKeyDistribution.deadTimeLiveFraction(p, d)` = 1/(1 + p·d) (uzamayan ölü zaman) ve `deadTimeTerms(ctx)` (`deadTimeGates`,
  `deadTimeDetectorsPerBasis`, varsayılan 2). Oturum: `opts.deadTimeS` (s; `pulseRateHz` ile kapıya çevrilir), yalnız `channelMode: "event"`.
- Kör dedektöre düşen tıklama Bob'un baz duyurusundan önce düşer. Yük baz başına hesaplanır (eğik bazda Z daha çok doyar); kayıp yoğunluk
  sınıfından bağımsızdır. `events.deadTimeLost` düşen sayıyı verir.
- Yayımlanmış ölçümlere karşı (`tools/repro_dead_time.js`, `docs/REPRODUCTION_DEAD_TIME.md`): 14 pikselli SNSPD'nin verim eğrisi 610 Mcps'e
  kadar %2 içinde; InGaAs'ta sapma +%689 → +%35 (101,6 km). 5 GHz deneyinde ölçülmüş 42–98 ns toparlanma +%78'i +%62…+%45'e indirir,
  tamamını AÇIKLAMAZ; kalan için uydurulmuş bir değer çekirdeğe konmadı.
- Modellenmeyen: tıklamalar arası korelasyon, iki dedektörden yalnız biri körken doğan bit yanlılığı (yan kanal), arayüz ayarı.
- Test: `bb84/core_v63_dead_time_test.js` (Z1–Z5). `PHOTONNET_CORE_VERSION` "v6.3".
- Dosya SHA-256 `b2b450d22505eac6865886a87375bed0b9d11fbd94065eec3d00067410c0f022`, protokol parmak izi `2b5a72c58b9d9794f20b28b9774804bd38c36a90c1808642d316e83d6872fc78`.

## v6.2 (2026-12-27) — sızıntı tahmini sabit f_EC = 1,16 yerine ölçülmüş Cascade eğrisi

**Sorun (v6.1 ve öncesi).** Oturum, Cascade'i koşmadan önce ℓ'yi `n · 1,16 · h₂(Q)` sızıntısıyla tahmin ediyordu. Çekirdeğin Cascade'i bu
verime ulaşmıyor: gerçek dedektör sayımlarında 1,30–1,33 (`docs/MEASURED_DATA_CORA.md`, doi:10.34810/data190). Tahmin iyimser olduğu için
oturum yetmeyecek bloklarda Cascade koşuyordu. Oturumda teslim edilen ℓ ölçülen sızıntıyla hesaplandığından güvenlik etkilenmiyordu;
sızıntısı ölçülmeyen çağrılarda (`realLeakEC` yok: `secureKeyLength`, `QKDSecurityProof.run`, `qber_abort_policy.js`) ise ℓ olduğundan
büyük çıkıyordu.

- `QKDSecurityProof.EC_LEAK_CURVE` ve `expectedLeakEC(n, q, fEC)`: bit başına açıklanan parite, QBER'e göre doğrusal ara değer. f_EC olarak
  %1'de 1,22, %5'te 1,30, %11'de 1,40. QBER → 0'da sızıntı sıfır değildir (geçişlerin blok pariteleri).
- `SecureMessageSession.DEFAULTS.fEC` artık `null` (= eğri). Sayı verilirse eski sabit çarpan formülü kullanılır.
- Aynı değişiklik: `production_security_audit.js` (bağımsız kopya), `qber_abort_policy.js`, `tools/network_planner.js`.
- Gerçek sayımlarda tahminin sapması: −%9,9 / −%13,2 → +%0,8 / −%1,1 (46 / 49 dB).
- Etki (v6.1 → v6.2; 60 km, SNSPD): teslim e_d %1,5'te 60/60 → 60/60, %4'te 60/60 → 60/60, %5'te 40/40 → 40/40, %6'da 22/25 → 23/25;
  Cascade koşusu %4'te 88 → 71, %5'te 57 → 41, %6'da 45 → 29. Decoy kipinde teslim aynı (5/5, 4/4).
- Yayımlanmış deneyleri yeniden üreten araçlar (Lim 2014, Boaron 2018, Micius, LEO matrisi) f_EC = 1,16'yı kendi girdisi olarak kullanmaya
  devam eder; bu çekirdeğin Cascade'i hakkında bir iddia değildir. `decoy_state_protocol.js` asimptotik formülünün varsayılanı da 1,16 kaldı.
- Test: `bb84/core_v62_ec_leak_test.js` (L1–L5). `PHOTONNET_CORE_VERSION` "v6.2".
- Dosya SHA-256 `b2f7f71a56e3d1571459c422d83a1d8746b984a611be1972c66dc2d9a2b93ee4`, protokol parmak izi `445bc69bd265adb70e1ae573d2fbaf8d0ef20319793c3f339bd383d632f79842`.

## v6.1 (2026-12-27) — yinelenen değerlendirmede Cascade sızıntısı ℓ'den düşülüyor (güvenlik muhasebesi düzeltmesi)

**Hata (v6.0 ve öncesi).** Cascade yakınsayıp ölçülen sızıntıyla ℓ < mesaj biti çıkınca atlama aynı bitleri tutup daha çok bit
topluyor, sonra hepsini yeniden uzlaştırıyordu. Önceki turda açık kanalda duyurulan pariteler aynı bitler hakkındaydı, ama ℓ'den
yalnız son turun sızıntısı düşülüyordu; ℓ ve artan anahtar (`spareKeyBits`, KME'ye aktarılan) olduğundan büyük çıkıyordu.

- Ölçüm (v6.0, SNSPD): varsayılan 31 atlamalı rotada 14 oturumun 10'unda en az bir atlama etkilendi, mesaj için yeterli ℓ kaldı.
  Tek atlama 60 km, e_d %4: 60 teslimin 27'sinde düzeltilmiş ℓ mesaj bitinin (112) altındaydı, yani o teslimlerin kanıtı geçersizdi.
- Düzeltme: `h.priorLeak` tutulan bitler hakkında açıklanan bütün pariteleri toplar; hem ön tahmin hem ℓ onu düşer. Uzlaşmış önek
  (`h.corrB`) saklanır ve Cascade yalnız yeni bitlerde koşar (`_reconcileNew`), böylece sızıntı bir kez ödenir. QBER testi Bob'un ham
  bitleriyle yapılmaya devam eder. Blok atılınca (yakınsamama) ikisi de sıfırlanır. Tek-foton ve decoy (Lim 2014) yollarının ikisi de.
- `leakEC` artık tutulan bitlerin toplam sızıntısıdır; `hopChecks[i].priorLeak` önceki turların payı.
- Etki (v6.0 → v6.1): e_d %4 ve %5'te teslim değişmedi (60/60, 40/40); %6'da 25/25 → 23/25 (kalanı KEY_BUDGET).
- Test: `bb84/core_v61_leak_accounting_test.js` (A1–A5; v6.0'da A1, A2, A4 kalır). `PHOTONNET_CORE_VERSION` "v6.1".
- Dosya SHA-256 `28e9fe0fcb0380357acf3f79a5f855b01fc75485626e24190953f5e6262432f6`, protokol parmak izi `fa69e515d4cb9496961f1c8b4b0da92793378fb02cf11643ddd3f82fc83dce56`.

## v6.0 (2026-12-12) — serbest-uzay atlamasında algılama kapısı ve karartma (isteğe bağlı)

**Algoritma eklendi, varsayılan davranış değişmedi.** LEO stres matrisi (`docs/LEO_STRESS_MATRIX.md`) iki bulgu verdi: SNSPD
profilinin penceresi kaynağın tam periyodu (12,5 ns) olduğu için karanlık sayım ve gece arka planı düşük yükseltide sinyale
yetişiyor (QBER ancak ~14° üstünde %11'in altında; 1 ns kapıyla ~6°); ve sönümlü turlar bloğa giriyordu, bu yüzden düşük
yükseltide uzun bir bulut bloğu yalnız karanlık tıklamalarla doldurup QBER'i %11'in üstüne itebiliyordu (yanlış dinleme alarmı).

- `hopChannels[i].gate = {windowS, inGateFraction?}` (serbest-uzay atlaması, yalnız olay kipi): karanlık sayım + gökyüzü arka
  planı `windowS` (≤ profil penceresi) genişliğinde sayılır, sinyal `inGateFraction` (varsayılan 1) ile çarpılır. Dar kapı zaman
  takibi ister; takip kaybı çağıran tarafından `inGateFraction` olarak verilir (HAL `ClockKalman` efemeris beslemesi,
  `hal/leo_timing_stress.py`). `QuantumKeyDistribution.gateTerms`, `NoiseGateMiddleware.effectivePhantomProbability(…, windowS)`
  ve `rawPhantomProbability(…, windowS)` bu alanları taşır; `deriveSiftedKey` (darbe kipi) kapı bağlamını reddeder.
- `hopChannels[i].blackout = {minChannelEta}`: turun kanal göstergesi (gerçekte işaret ışığı gücü; modelde turun `channelEta`'sı)
  eşiğin altındaysa tur atılır — tıklamaları elemeye, baz uzlaşmasına ve parametre kestirimine girmez; darbe süresi geçer.
  Karar bit ve baz değerlerinden bağımsızdır, kayıpla eşdeğerdir. `hopChecks[i].blackoutRounds` atılan tur sayısı.
- Ölçüm (G3): 15°'den başlayan geçişte 60 s'lik bulut — seçeneksiz QBER_LIMIT ile iptal; karartmayla ve ayrıca 1 ns kapıyla teslim.
- Test: `bb84/core_v60_freespace_gate_test.js` (G1–G5). `PHOTONNET_CORE_VERSION` "v6.0".
- Dosya SHA-256 `99fdfbb16725e8cbfba1d374448a42f97c6bc32a941b993501f63f2a06b488ef`, protokol parmak izi `75d6dfcba0e42d40c3209ccb759771520e07d2c79aea06adb7339dd2f54af74b`.

## v5.9 (2026-11-29) — uydu aşağı-bağlantısında açısal işaretleme ve görüş-sınırlı alıcı bağlaması (isteğe bağlı)

**Algoritma eklendi, varsayılan davranış değişmedi.** Micius yeniden üretimi (`docs/REPRODUCTION_MICIUS2017.md`) kanal
kaybının ufka doğru ölçülenden az kaldığını gösterdi; modelde yükseltiyle artan tek kayıp hava kütlesiydi ve işaretleme
hatası yalnız UI kaydırıcısının sezgisel eşlemesiyle (ışın yarıçapının kesri) verilebiliyordu.

- `ScintillationModel.friedParameter(nm, el, Cn²(0))`: eğik yol Fried parametresi, aynı Hufnagel-Valley profili ve 20 km
  üst sınırla, 1 m adımlı integral (yer katmanı 100 m ölçekli olduğundan rytovVariance'ın 24 adımı burada yetmez).
  Kolmogorov ölçeklemesi (λ^(6/5), (sin el)^(3/5)) testte 1e-9 göreli hatayla tutar.
- `SatelliteDownlinkChannel` yeni seçenekler: `pointingSigmaRad` (eksen başına açısal RMS; η_point = θ² / (θ² + 4σ² + θ²σ_χ²))
  ve `rxFovRad` (alıcı görüş alanı, tam açı; uzun pozlama noktası Gauss, FWHM = √((1,03 λ/D)² + (0,98 λ/r0)²),
  η_c = 1 − exp(−(FOV/2)² / (2σ²))). `link()` bu durumda `etaCoupling` ve `r0` da döndürür. İkisi de verilmezse v5.8 ile
  bit bit aynı (T1: link ızgarası ve hibrit oturum özeti).
- Planlanan ama yapılmayan: ıraksamayı verici açıklığı ve dalga boyundan türetmek. Bunun için ışın kalitesi (M²) gerekir;
  Micius makalesi onu değil ıraksamayı doğrudan verir. Iraksama parametre olarak kalır.
- Test: `bb84/core_v59_satellite_test.js` (T1–T5). `PHOTONNET_CORE_VERSION` "v5.9".
- Dosya SHA-256 `66d3fc031e6eb79faeac59529a32edc3719fa421dd6b61e29cca128a04027c73`, protokol parmak izi
  `e1611f14544cd2decfd05370eb34794a2a23d120df999c4cce6b5505a9812cac`.

## v5.8, yalnız arayüz (2026-11-29) — atlama kuralı: hiçbir atlama 60 km'den uzun değil

**Algoritma değişmedi** (protokol parmak izi `62ca682b…374794`, v5.8 ile aynı). Arayüz rotayı 150 km'ye kadar bölmüyor, üstünde
⌈km / 60⌉ atlamaya bölüyordu. Ağ planlayıcısı 130–149 km'lik tek atlamaların SNSPD ve 10⁵ bitlik blokla 1 kb/s talebi
karşılamadığını gösterdi; kural ayrıca süreksizdi (149 km tek atlama, 151 km 3 × 50 km). Yeni kural: atlama sayısı
⌈km / 60⌉ (en az 1). Bedeli: 61–150 km rotalarda ek güvenilir düğüm(ler); zincirin güvenliği ara düğümlere dayanır.

- Etkilenen arayüz senaryoları: Zagreb → Ljubljana (147 km, 1310 nm) artık 3 × 49 km'dir ve SNSPD ile teslim eder.
  `ui_abort_drill` U5 ve `ts_hybrid_qkd_04` S6 bütçe tükenmesini aynı rotada InGaAs ile sınar (KEY_BUDGET, 3/3 atlama).
- Dosya SHA-256 `4970cfde2b082a65734474a76be28a6e828f542c9562f6733a2367d01b5f98d1`.

## v5.8 (2026-11-29) — bağlantı dalga boyu oturuma taşınıyor

**Algoritma eklendi, oturumun varsayılan davranışı değişmedi; arayüzün davranışı 1550 nm dışı bağlantı içeren rotalarda
değişti.** Ağ planlayıcısı (`docs/NETWORK_PLANNER.md`) haritadaki 1310 nm (60) ve 850 nm (16) bağlantıların oturumda 1550 nm
sayıldığını gösterdi: `QuantumKeyDistribution.fiberEta` yalnız 1550 nm modelidir ve arayüz atlamalara dalga boyu geçirmiyordu.

- **Yeni:** `routeHopChannels(segs, nHops, opts)` — rota bağlantı parçalarını (`[{km, nm}]`) eşit atlamalara böler; her
  atlamanın dalga boyu fazlası Σ (WL[nm].loss − WL[1550].loss) · parça_km. Tamamı 1550 nm olan atlama için `null`
  (oturum varsayılan modeli kullanır); fazlası olan atlama için `{kind:"fiber", km, lossDb, excessDb}`, lossDb = taban +
  fazla (taban `opts.baseDbPerKm` · km ya da −10·log10(fiberEta(km))), 500 dB'de kırpılır. Bilinmeyen dalga boyu, boş
  rota, geçersiz km ya da atlama sayısı istisna atar.
- **Arayüz:** gönderimde `routeHopChannels(segs, nHopsQkd, {baseDbPerKm: çekmecedeki dB/km})`; fazlası olan atlama varsa
  `hopChannels` olarak geçer (hibrit kipte fiber atlamalarına), kayda "🌈 DALGA BOYU" satırı düşer. Tamamı 1550 nm rotalarda
  oturum v5.7 ile bit bit aynı (W1).
- **Etki:** varsayılan IST→BAG rotasının GAZ–BAG bağlantısı 1310 nm'dir; o parçayı kesen atlamalar artık dalga boyu fazlası
  taşır. 850 nm'lik uzun bağlantılar anahtar vermez (W4: 50 km 850 nm → 127 dB, oturum `KEY_BUDGET` ile durur).
- **Sınırlar:** dalga boyu fazlası yalnız soğurma katsayısından (WL tablosu); dalga boyuna bağlı dedektör verimi ve
  dağılım modellenmez.
- Test: `bb84/core_v58_wavelength_test.js` (W1–W5). `PHOTONNET_CORE_VERSION` "v5.8".
- Dosya SHA-256 `b5fd9cf5d0abf2e9c4d14320a916440d64d27482e20516a9102282c5943231ab`, protokol parmak izi
  `62ca682b5f5ca79f9f11e1701c03f857d1917a066d94571d2861f5a33a374794`.

## v5.7 (2026-11-29) — decoy örnekleyicisinde sınıftan bağımsız ard-darbe

**Algoritma değişti, varsayılan davranış değişmedi.** Lim 2014 stres testi (`docs/LIM2014_STRESS.md`) v5.6'nın decoy olay
örnekleyicisinde (`_deriveDecoyEvents`) bir model hatası gösterdi: ard-darbe olasılığı darbenin KENDİ yoğunluk sınıfının
tıklama olasılığıyla orantılıydı (`afterpulseProb · (tıklama_k + karanlık)`, Lim'in değerlendirme modelindeki R_k = D_k(1 + p_ap)
gibi). Verim sınıfa bağlı olunca decoy yönteminin varsayımı (n-fotonlu verim yoğunluk sınıfından bağımsız) bozulur; stres
testinde s_X,1 alt sınırı büyük bloklarda (10⁸, 10⁹) tasarım kenarında sistematik olarak gerçek değerin üstüne çıktı.
Çekirdeğin decoy oturumu `afterpulseProb` > 0 ile kendi sınırının bir varsayımını bozan veri üretiyordu. Varsayılan
`afterpulseProb` = 0 (arayüz çekmecesinde de) olduğundan varsayılan oturumlar etkilenmemişti.

- **Değişiklik:** ard-darbe bir önceki algılamadan gelir ve o darbenin sınıfı rastgeledir; olasılık artık
  `afterpulseProb · (Σ_k p_k · tıklama_k + karanlık)`, darbenin sınıfından bağımsız. Ortalama-alan yaklaşımıdır: ardışık
  darbeler arasındaki korelasyon modellenmez (darbenin sınıfı bir öncekinden bağımsız seçildiği için decoy varsayımı bu
  durumda da tutmalı; ayrıca sınanmadı).
- **Bütçe:** tıklamanın seyrek olduğu mesafede toplam ard-darbe sayısı değişmez (A3, 150 km); ard-darbe yalnız tıklamayan
  darbelere düştüğü için iki model tıklama olasılığının ikinci mertebesinde ayrışır (10 km'de ≈ %10).
- **Değişmeyen:** `afterpulseProb` = 0 iken RNG çekimleri dahil v5.6 ile bit bit aynı; tek-foton olay modu (v5.5) ve darbe
  modu dokunulmadı (A1: v5.6 çekirdeğinde kaydedilen üç özet).
- Test: `bb84/core_v57_afterpulse_test.js` (A1–A4). A2 sınıf başına ard-darbe oranının üç sınıfta aynı olduğunu ve v5.6'nın
  sınıfa bağlı hipotezinin reddedildiğini gösterir. `PHOTONNET_CORE_VERSION` "v5.7".
- Dosya SHA-256 `d141cef67f152d3ed3d7cb8edca2dceed010f92a7e77097231ebf09563534d19`, protokol parmak izi
  `f2fed409f396356a5afaa6fadfbd4a28799166a599cc3dd8e4c32a3518f48efc`.

## v5.6, yalnız arayüz (2026-11-29) — gelişmiş kanal çekmecesi, okunabilir kriter kartları, aktif rota vurgusu

**Algoritma değişmedi** (protokol parmak izi `781b591b…be8227`, v5.6 ile aynı). v5.5/v5.6 seçenekleri artık arayüzden açılabiliyor:
üst çubuktaki "GELİŞMİŞ KANAL" düğmesi bir çekmece açar (fiber zayıflaması dB/km, olay modu, zayıf koherent + decoy kaynağı,
zaman takibi ve ard-darbe olasılığı). Varsayılanlar hiçbir seçenek üretmez, oturum öncekiyle aynı çalışır. Decoy ayarı
μ 0,5/0,1/0, olasılık 0,5/0,3/0,2, pZ 0,5, bağlantı başına en çok 2²⁶ darbe: 31 atlamalı varsayılan rotada ölçüldü (pZ 0,9 X bazını
aç bırakıp φ_Z = 0,5 veriyordu).

- Güvenlik kriterleri kartları ve iletim şeridindeki sonlu-anahtar satırı daha büyük yazı ve satır yüksekliğiyle; sonlu-anahtar
  kartının değeri satırlara bölündü. Decoy oturumunda başlık "decoy + Lim 2014 φ_Z", değer φ_Z.
- Haritada bir rota seçiliyken rotada olmayan kanallar ve düğümler soluklaşır, rota çizgisi ve atlama halkaları güçlenir.
- Düzeltme: oturum sonrası günlük satırı decoy kanıtında olmayan `compressionRatio` alanını okuyup iletimi yarıda bırakıyordu
  (`bb84/tools/ui_advanced_channel.js` A3 yakaladı).
- Dosya SHA-256 `6596a516eda82a53ba76222e9801af7321afb3be1fef0829f73aae8e4e841d3c`.

## v5.6 (2026-11-29) — decoy durumları oturumda, sonlu-boyut faz hatası sınırı φ_Z (Lim ve ark. 2014)

**Algoritma değişti, varsayılan davranış değişmedi.** v5.5'te oturum hâlâ ideal tek-foton kaynağı varsayıyordu: 421 km'de anahtar
110 s'de çıkıyordu (Boaron 2018'de 12,7 h) ve sonlu-boyut φ_Z yalnız makaleden alınabiliyordu. `opts.source` verilmezse
oturum v5.5 ile bit bit aynıdır (`core_v56_decoy_test` D1; v5.4 varsayılan yolu `core_v55_channel_test` V1).

- **Kaynak:** `opts.source = {kind:"decoy", mu:[μ1,μ2,μ3], p:[p1,p2,p3], pZ}` — zayıf koherent kaynak, üç yoğunluk
  (μ1 > μ2 + μ3, μ2 > μ3 ≥ 0; μ3 = 0 vakum), eğik baz (Z anahtar, X test; iki tarafta da Z olasılığı pZ). Yalnız
  `channelMode: "event"` ile (darbe modunda reddedilir). Olay örnekleyici (`_deriveDecoyEvents`) sınıfları çok terimli,
  k sınıfının tıklamasını 1 − e^(−μ_k η η_det) ile örnekler; elenmiş her olayın bazını ve sınıfını döndürür.
- **Değerlendirme** (`_evaluateHopDecoy`): Z olaylarının tamamı anahtar adayı, X'in tamamı test. Sonlu-boyut sınırları
  `QKDSecurityProof.decoyBounds` (Lim 2014 Eq. 1–5; Hoeffding düzeltmesi √(n/2 · ln(21/ε_sec)), s_Z,0, s_Z,1, v_X,1,
  φ_Z = v_X,1/s_X,1 + γ), anahtar uzunluğu `decoyKeyLength`: ℓ = ⌊s_Z,0 + s_Z,1 (1 − h(φ_Z)) − λ_EC − 6 log2(21/ε_sec)
  − log2(2/ε_cor)⌋, λ_EC Cascade'in gerçek sızıntısı. Lim'in ε_sec'i tahmin ve gizlilik yükseltmesinin birleşik parametresi
  olduğundan değerlendirme başına ε_sec = (ε_PE + ε_PA) / M. Sonuçsuz biten M'inci değerlendirme (ℓ yetmedi ya da Cascade
  yakınsamadı) `PE_BUDGET` ile iptal eder; birleşim sınırı aşılmaz. Erken iptal X bazının QBER'i %11'i aşınca.
- **Lim formülünden bilinçli sapma (daha temkinli):** γ gözlenen oran b yerine φ'nin kendisinde değerlendirilir
  (sabit nokta φ = b + γ(ε, φ, s_Z,1, s_X,1)). Lim'in formülü b = 0'da (gözlenen X hatası yok) φ'yi ≈ 10⁻⁷'ye indiriyordu;
  sabit nokta ≈ %1,8 veriyor (D6).
- **Fail-closed kenarlar:** γ'nın kökü negatif ya da NaN ise φ_Z = 0,5; ℓ sonlu değilse 0; decoy oturumunda ε'lar (0, 1)
  dışındaysa oturum başlamaz. İlk sürüm bu durumlarda NaN üretip anahtarı serbest bırakabiliyordu (bağımsız gözden geçirme
  bulgusu; commit'ten önce düzeltildi).
- **Açık kanal:** Alice'in baz duyurusu (BASES_A) elenmiş olayların yoğunluk sınıfını da taşır; X bitleri TEST_BITS_A/B
  ile açıklanır. İkisi de Wegman–Carter transkriptindedir (D4: sınıf bitinde değişiklik → AUTH_FAIL). Mesaj türleri değişmedi.
- **Doğrulama:** büyük örneklemde s_Z,1 alt sınırı gerçek tek-foton sayısının %96,6'sı, e_X,1 ≥ e_d (D2). Boaron 2018
  değerleriyle (pZ 0,5; p 0,5/0,3/0,2; μ3 = 0) 251,7 km'de ℓ 2530 / 6,9 s, 421,1 km'de ℓ 4583 / 8686 s; φ_Z ≤ %11,3 ve %8,8.
- **Sınırlar:** dinleme modeli intercept-resend'dir; foton bölme saldırısı simüle edilmez (decoy sınırları ona karşı
  kanıtlıdır). Boaron'un tek-decoy, üç durumlu protokolü yerine üç yoğunluklu dört durumlu BB84. Olay modunda bellek
  tıklama sayısıyla büyür: `roundPulses`/`maxPulses` ve pZ, p seçimi blok boyunu belirler (pZ 0,9 / p3 0,1 ile 251,7 km'de
  ilk pozitif ℓ için ≈ 8·10⁶ Z biti gerekir).
- **Bilinen, değiştirilmedi:** eski (tek-foton) yolda da sonuçsuz M'inci değerlendirmeden sonra M+1'inci yapılabiliyor
  (v5.2'den beri); ayrıca log2(2/ε_cor) terimine karşılık bir doğrulama özeti gönderilmiyor, doğruluk Cascade'in kendi
  denetimine dayanıyor. İkisi ayrı bir sürümde ele alınmalı.
- Test: `bb84/core_v56_decoy_test.js` (D1–D6). `PHOTONNET_CORE_VERSION` "v5.6".
- Dosya SHA-256 `4ebd333066666254d62a44e6468d4f431a07f628c7d8a1fe41a68b9c8dea769a`, protokol parmak izi
  `781b591bdfcd2c5832940738db2313c83f8340eb831994178f3bded263be8227`.

## v5.5 (2026-11-29) — bağlantı bazlı fiber zayıflaması, olay düzeyinde uzun mesafe modu, zaman takibi ve ard-darbe gürültüsü

**Algoritma değişti, varsayılan davranış değişmedi.** Boaron ve ark. 2018 yeniden üretimi (`docs/REPRODUCTION_BOARON2018.md`)
üç eksik gösterdi: fiber kaybı sabit 0,20 dB/km'ydi (deneyin fiberi 0,17), darbe darbe oturum 250 km'nin ötesine ulaşamıyordu
(251,7 km'de ≈ 31 algılama → `KEY_BUDGET`), QBER modelinde zaman takibi ve ard-darbe terimi yoktu. Yeni seçeneklerin hepsi
isteğe bağlıdır ve `detectorCtx` gerektirir; hiçbiri verilmezse RNG çekimleri dahil oturum v5.4 ile bit bit aynıdır
(`core_v55_channel_test` V1: v5.4 çekirdeğinde kaydedilen sekiz senaryo özeti).

- **Fiber zayıflaması:** `opts.fiberDbPerKm` tüm fiber atlamalarına; `hopChannels[i] = {kind:"fiber", km, lossDb?, dbPerKm?}`
  atlama bazında. Verilirse geçirgenlik tam 10^(−dB/10) ve `channelEta` yolundan uygulanır; varsayılan modelin saçılma ve
  dekoherans ekleri (≈ 0,005 dB/km) uygulanmaz, çünkü ölçülmüş toplam kayıp onları zaten içerir.
- **Olay düzeyi mod** (`opts.channelMode: "event"`, yeni `QuantumKeyDistribution.deriveSiftedKeyEvents`): darbeler tek tek
  simüle edilmez; sinyal, karanlık ve ard-darbe tıklama sayıları binomla örneklenir (n ≤ 2·10⁵ tam, büyük n'de Poisson ya da
  normal yaklaşım), yalnız tıklayan kapılar bit bit üretilir. Parametre kestirimi, Cascade, sonlu anahtar, Toeplitz ve teslim
  aynı koddur. Bazlar yalnız tıklayan kapılar için duyurulur. Darbe darbe modla dağılımda eşdeğer (V3: tıklama sayısı ve QBER,
  üç durumda |z| < 1,3). Varsayılan fiber modelinin kapalı biçimi `QuantumKeyDistribution.fiberEta(km)` (V2).
- **Gürültü terimleri** (`QuantumKeyDistribution.noiseTerms`): `misalignmentED` (e_d; varsayılan 0,015), `timingErrorProb`
  (algılanan fotonda e_d'den bağımsız ikinci ters çevirme), `afterpulseProb` (tıklamasız kapıda p_ap · P_click olasılıklı,
  Alice'ten bağımsız tıklama). İki modda aynı model (V5).
- **Oturum çıktısı:** `channelMode`, `acquisitionTimeS` (= darbe / `pulseRateHz`), atlama başına `afterpulse` ve `fiberLossDb`.
- **Kalan sınır:** kaynak hâlâ ideal tek-foton kaynağıdır; zayıf koherent kaynak ve decoy durumları v5.6'da oturuma girer.
  Bu yüzden v5.5'in uzun mesafe anahtar hızı gerçek bir lazer kaynaklı deneyden iyimserdir.
- Test: `bb84/core_v55_channel_test.js` (V1–V7). `PHOTONNET_CORE_VERSION` "v5.5".
- Dosya SHA-256 `00c03aecc4462c86ff3d5429bb47e585299a9d4a1baf43612100bc0339a4b8b1`, protokol parmak izi
  `04f821c6994723d3bf26ceec5da8fd61f6d7c277b4bb12ee2cc2ce84047b1974`.

## v5.4, yalnız arayüz (2026-11-23) — uygulama başlığı ürün adıyla aynı

**Algoritma değişmedi** (protokol parmak izi `6b874b6c…197cfc`, v5.4 ile aynı). Ürün adı "PhotonNet: QKD Network Simulator
with ETSI-014 Key Management" oldu; uygulamanın üst başlığındaki "QUANTUM OPTICAL NETWORK" metni simülatörü optik bir ağ
gibi gösteriyordu. `PhotonNet2.jsx`'te tek satır: "QKD NETWORK SIMULATOR · ETSI-014 KEY MANAGEMENT v… · ÇEKİRDEK …".
Çekirdek arayüz kaynağından çıkarıldığı için dosya hash'i değişti; kural gereği sürüm adı aynı kaldı ve tabloya satır
eklendi. Sabitlenmiş testler yeni hash'e güncellendi.

- Dosya SHA-256 `13b8bd0ccae688b682e28399c212426636990ede04c1df7784a68a4aab75316c`.

## v5.4 (2026-11) — teslim aşamasında encrypt-then-MAC, kimlik doğrulamanın ε katkısı birleşimde

**Algoritma değişti.** Hakem değerlendirmesi (v5.3 sonrası): "OTP şifreli metni MAC'sizse uçtan uca bütünlük neye
dayanıyor?" ve "ε birleşiminde ε_MAC nerede?"

- **Teslim aşaması kimliklendirildi:** v5.3'te röle değerleri ve OTP şifreli metni MAC'lenmiyordu; OTP gizlilik verir,
  bütünlük vermez (şifreli metindeki bir bit değişikliği açık metinde aynı biti çevirir). Şimdi şifreli metin Alice'ten,
  her röle değeri R_i kendi düğümünden Bob'a atlama atlama iletilir; her atlama kendinden geçenleri yeni bir teslim
  transkriptine alır, sol uç etiketler (A→B), sağ uç doğrular. Tutmazsa `AUTH_FAIL`, Bob'a metin teslim edilmez. Bob
  yalnız kendisine ULAŞAN değerlerle çözer. 31 atlamalı oturumda etiket sayısı 62'den 93'e çıktı.
- **ε birleşimi:** oturum sonucu `epsTotal.authForge` (tüm etiketlerin sahtecilik olasılığı sınırı, Σ L / (2⁶¹ − 1))
  ve `epsTotal.endToEndWithAuth = endToEnd + authForge` taşır; arayüzün ℓ satırı bu toplamı gösterir. 31 atlamada
  ≈ 2·10⁻¹⁰ + 2,3·10⁻¹³.
- **Anahtar tüketimi:** etiket maskeleri atlama başına önceden paylaşılmış havuzdan gelir (`authPreSharedBits`, 4 maske
  çifti; bir oturum A→B'de 2, B→A'da 1 maske kullanır), QKD anahtarından (ℓ) düşülmez. Havuzun QKD anahtarıyla beslenmesi
  (`replenish`) oturumlar arasında kullanılmıyor; bu yüzden ℓ bütçesi değişmedi.
- **Kalan kısayol:** Bob'un röle sonrası anahtarı Alice'inkiyle doğrudan karşılaştırılıyor (`EC_FAIL`); gerçek sistemde
  bu bir anahtar onay özetidir.
- Test: `bb84/core_v53_auth_test.js` W1 (93 etiket, ε toplamı) ve W2 (röle ve şifreli metin dahil 10 mesaj türü).
  `PHOTONNET_CORE_VERSION` "v5.4".
- Dosya SHA-256 `4f664688da958752abb7ede77890f1d94640250aca988c6d2e7fadf46f492b39`, protokol parmak izi
  `6b874b6c91ea20ffbb9a1b9d9642189a4fd47b348ef3fd4904463c38ed197cfc`.

## v5.3 (2026-11) — klasik kanal kimlik doğrulaması gerçekten yapılıyor (Wegman–Carter, iki yön, oturumun içinde)

**Algoritma değişti.** Hakem değerlendirmesi (sıkı rubrik): "MAC açıkken hiçbir 'güvenli' iddiası taşınamaz."

- **Bulgu (v5.2'ye kadar):** `ClassicalAuthChannel._computeTag` bit bit `Math.imul` ile mod 2³² bir "polinom hash"
  hesaplıyordu; çift katsayıda yüksek bitler kayboluyor, tek bit tahrifatın ~%41'i fark edilmeden geçiyordu
  (`bb84/production_gate_test.js`, Faz 4'ten beri belgeli). Başlangıç havuzu sabit, bilinen bir tohumdan (0xACE55ACE)
  türetiliyordu; yalnız QBER + n duyurusu etiketleniyordu; etiketi doğrulayan bir alıcı yoktu. Arayüzün güvenlik
  kriterleri paneli buna rağmen "Klasik kanal kimlik doğrulaması — GEÇTİ" gösteriyordu. Katmanda doğru bir
  Wegman–Carter kanalı (`bb84/authenticated_channel.js`) vardı ama oturum onu kullanmıyordu.
- **Yeni MAC:** tag = (H_r(transkript) + s) mod P, P = 2⁶¹ − 1. H_r GF(P) üzerinde Horner polinom özeti (30 bitlik
  kelimeler; her mesaj tür + uzunlukla çerçevelenir, ilk kelime asla 0 değildir). r bağlantı başına gizli ve sabit;
  s her etiket için taze 61 bit, bir kez kullanılır ve silinir. İki yön ayrı maske akışı; sıra numarası, tekrar
  reddedilir; havuz boşsa etiket yok (`AUTH_POOL`). Sahtecilik olasılığı etiket başına ≤ L / P (L = kelime sayısı).
- **Oturuma bağlandı:** her atlamanın iki ucu önceden paylaşılmış bir sırla başlar (`authPreSharedBits`, varsayılan
  61 + 4 × 122 bit; simülatör bunu oturumun entropi kaynağından çeker, gerçek sistemde bant dışı kurulur). Açık kanaldaki
  her mesaj — Alice'in ve Bob'un bazları, test alt kümesi, iki tarafın test bitleri, Cascade pariteleri (yeni
  `opts.onParity`), Toeplitz tohumu — iki ucun transkriptine girer. Atlamanın anahtarı kabul edilmeden önce iki yön
  etiketlenir ve karşı uçta doğrulanır; tutmazsa `AUTH_FAIL`, anahtar ve mesaj yok. Oturum sonucu `auth` taşır.
  `classicalTamper` kancası (yalnız test) açık kanaldaki bir saldırganın alıcıya gösterdiğini değiştirir.
- **Kapsam dışı (belgeli):** röle değerleri ve şifreli metin MAC'lenmez. Röle değişikliği röle tutarlılık denetimiyle
  (`EC_FAIL`) yakalanır; OTP şifreli metnine bütünlük sağlanmaz (OTP değiştirilebilir). Kimlik doğrulama havuzu
  oturumlar arasında taşınmaz (her oturum taze bir önceden paylaşılmış sırla başlar); `replenish` API'si var.
- **Arayüz:** güvenlik kriterleri satırı, sonuç kartı ve kayıt artık oturumun doğrulama sonucunu gösterir
  (`N/N atlama · 2N etiket doğrulandı`); oturum doğrulamaya ulaşmadıysa "—". Eski modül tekil örneği
  `classicalAuthChannel` kaldırıldı. Eski primitif `ClassicalAuthChannel.legacyTagV52` adıyla yalnız
  regresyon testleri için durur.
- Ölçülen: 31 atlamalı oturumda 62 etiket doğrulandı, 0 red; transkript ≈ 6·10⁵ kelime, toplam sahtecilik sınırı
  ≈ 2,6·10⁻¹³. Sekiz mesaj türünün ve etiketin her birinde tek bit değişiklik `AUTH_FAIL` verdi. MAC primitifi: 20 000
  tek bit tahrifatta kaçırma 0, 20 000 rastgele etikette kabul 0; eski primitif aynı ölçümde %41.
- Test: `bb84/core_v53_auth_test.js` (W1–W6). `production_gate_test` ve `authenticated_channel_test` eski primitifi
  `legacyTagV52` üzerinden ölçmeye devam ediyor. `PHOTONNET_CORE_VERSION` "v5.3".
- Dosya SHA-256 `f8c93cbba99124b5c35e0d0b01601b2bf5982689a9ebf08dc2b0c709cef0008f`, protokol parmak izi
  `b5b0a32178473139b8e87c683b4b9661f39cb36e476dc2d4647c51cbaba8ed1d`.

## v5.2 (2026-11) — ε atlamalar arasında birleştirildi, değerlendirme başına ε_PE, ilk-test QBER'i, protokol parmak izi (hakem raporu 2: P0-4, P1-1, P1-2, P0-3)

**Algoritma değişti.**

- **ε birleştirme (P0-4):** v5.1'e kadar her atlama ε_PE, ε_PA ve ε_cor'un TAMAMINI kullanıyordu; 31 atlamalı bir
  oturumun uçtan uca güvenlik parametresi birleşim sınırıyla 31 kat büyüktü ve bu hiçbir yerde yazmıyordu. Şimdi hedef
  atlama sayısına bölünür (`epsSplitAcrossHops`, varsayılan açık): ε_e2e ≤ Σ_atlama (ε_cor + ε_PE + ε_PA) = hedef.
  Oturum sonucu `epsTotal` taşır (atlama başına, uçtan uca, kural metni). Bölme kapatılırsa (`false`) ε_e2e = 31 × hedef
  ve bu da `epsTotal`'da görünür.
- **Değerlendirme başına ε_PE (P1-1):** bir atlamada ℓ mesaj bitine yetmezse oturum daha çok bit toplayıp parametre
  kestirimini YENİDEN yapar. Her değerlendirme ayrı bir test olduğundan atlamanın ε_PE'si en çok M = `maxPeEvaluations`
  (16) değerlendirmeye bölünür ve μ bu payla hesaplanır. M değerlendirmede ℓ yetmezse yeni `PE_BUDGET` iptali.
- **Faz hatası üst sınırı raporlanıyor (P1-1):** her atlama kontrolü Q_test, μ, Q + μ ve değerlendirme sayısını taşır.
  Güvenlik kararı zaten Q + μ'den veriliyordu (v2'den beri); %11 nokta tahmini yalnız erken operasyonel iptaldir.
  Gerçek QBER %12 iken ölçüm şansla %11'in altına düşse bile ℓ = 0 (`core_v52_finite_key_test.js` G3).
- **Erken durdurma yanlılığı (P0-3):** kabul edilen değerlendirme, reddedilenlerin yeniden test edilmesi yüzünden aşağı
  yanlıdır (60 oturumda kabul edilen birleşik QBER %1,43, ilk testlerinki %1,48). Atlama kontrolü artık ilk
  değerlendirmeyi de taşır (`firstQ`, `firstK`); 📈 SONUÇLAR sekmesi ve K3 doğrulaması bunu kullanır.
- **Bütçe sonunda son değerlendirme:** v5.1'e kadar hedef ikiye katlandığı için darbe bütçesinin son kısmında biriken
  bitler hiç değerlendirilmeden `KEY_BUDGET` veriliyordu. Bütçe bitince eksik her atlama tüm birikimiyle bir kez daha
  değerlendirilir (M sınırı içinde, en az `firstCheckSifted` bit). Bulgu: ε bölündükten sonra 32 atlamalı hibrit oturumun
  t = −60 s uydu atlaması bazı koşularda `KEY_BUDGET` ile kalıyordu (TS-HYBRID-QKD-04 S2, 3 denemede 3); düzeltmeden sonra
  16 oturumun 16'sı teslim, 4'ü bu son değerlendirmeyle.
- **Işın modeli yorumu (m1, m2):** 15 µrad'ın 1/e² YARI açısı olduğu ve dalga boyuyla ölçeklenmediği yazıldı; Micius
  karşılaştırması "kaba uyum" olarak değil, 850 nm / 1550 nm farkıyla birlikte dış doğrulama olmadığı belirtilerek
  anılıyor. Sayısal model değişmedi.
- Yeni araçlar ve testler: `bb84/tools/ell_audit.js` (→ `docs/ELL_AUDIT.md`), `bb84/tools/protocol_fingerprint.js`,
  `bb84/protocol_fingerprint_test.js`, `bb84/core_v52_finite_key_test.js`, `bb84/k3_qber_validation_test.js`,
  `bb84/e2e_qkd_kme_tls_test.js`. `PHOTONNET_CORE_VERSION` "v5.2".
- Dosya SHA-256 `6a5effd30eb0be09d1e8bcc9701ddbeba236a0db38818edafc90adac16e91c6b`, protokol parmak izi
  `f8cfe1b55728fc238ea6f6f567d5e63f783040d49810629c3eb07efe5203788c` (96 sembol).

## v5.1 (2026-11) — PE alt kümesi ve Toeplitz tohumu entropiden, UTF-8 metin kodlaması (hakem bulguları B3, C4, C5)

**Algoritma değişti.** Bulgular PhotonNet çekirdek v5 için yapılan hakem incelemesinden (17 Kasım 2026).

- **Toeplitz tohumu (B3):** v5'e kadar gizlilik yükseltmenin Toeplitz matrisi 32 bitlik bir mulberry32 tohumundan
  türetiliyordu (`SecureMessageSession`: publicSeed; `QKDSecurityProof.run`: entanglementSeed; havuz blokları:
  entanglementSeed ^ "BLK1"). n×ℓ Toeplitz ailesi n+ℓ−1 rastgele bit ister; 2³² elemanlı bir alt küme ℓ > 32 için
  2-evrensel değildir, bu yüzden artık özet lemması uygulanamaz ve ℓ güvenlik iddiası taşıyamaz. Tohumun açıklanması
  sorun değildir; sorun ailenin küçüklüğüdür. Şimdi tohum tam n+ℓ−1 bit ve entropi kaynağından çekilir
  (oturumda `entropyBits`, havuzda ve `run`'da platform CSPRNG; `crypto.getRandomValues` yoksa fail-closed hata).
  Ölçülen: 180 km / 3 atlamada tohum 3614–3723 bit.
- **PE test alt kümesi (B3 ile aynı kök):** test bitlerinin seçimi de 32 bitlik, iletimden önce bilinen tohumdan
  geliyordu. Seçim önceden bilinirse dinleyici yalnız test edilmeyecek bitlere saldırarak QBER kontrolünden kaçabilir.
  Şimdi alt küme değerlendirme anında, entropiden, Floyd algoritmasıyla seçilir (`_sampleSubset`, sapmasız
  reddetmeli örnekleme). Havuz bloklarında Bernoulli seçimi platform CSPRNG akışıyla. `publicSeed` yalnız Cascade blok
  permütasyonlarında kalır (gizlilik gerektirmez).
- **UTF-8 (C4):** `t2b` her karakterin kod noktasının düşük 8 bitini alıyordu; 255'i aşan karakterler (ğ, ş, ı, İ,
  Ğ, Ş, —, emoji) kesiliyordu ("ğ" → 0x1F). Artık UTF-8 (TextEncoder/TextDecoder), kayıpsız. "Merhaba Dünya" 104 değil
  112 bit; OTP kapısı ℓ ≥ 112 ister.
- **KEY_BUDGET türü (C5):** uydu atlamasındaki bütçe iptali `budgetKind: "simulation-pulse-budget"` taşır ve gerekçe
  bunun simülasyon darbe bütçesi olduğunu, fiziksel sınır olmadığını söyler; fiber için `"link-loss"`.
- **Havuz rastgeleliği enjekte edilebilir:** `KeyPoolBuffer.randomSource` (varsayılan platform CSPRNG) PE seçimini ve
  Toeplitz tohumunu verir; `bb84/ldpc_async_offload.js` aynı kaynağı kullanır. İlk v5.1 koşusunda
  `ldpc_async_offload_test` kaldı: senkron ve iş parçacığına devredilmiş yolun bit-bit eşdeğerliğini denetliyor ve iki
  yol artık farklı rastgelelik çekiyordu. Test iki örneğe aynı tohumlu kaynağı veriyor.
- **Kanıt bağlama (B1):** `npm test` özeti koşu başındaki git HEAD'i, ağacın temiz olup olmadığını ve çekirdek
  SHA-256'sını kaydeder; 📈 SONUÇLAR sekmesi commit'i gösterir.
- Test: `bb84/core_v51_seed_encoding_test.js` (E1–E6). `PHOTONNET_CORE_VERSION` "v5.1".

## v5 (2026-11) — hibrit uydu + fiber anahtar oturumu, QBER erken uyarı bandı, olay akışı (TS-HYBRID-QKD-04)

**Algoritma eklendi.** `hopChannels` verilmeyen oturumlar v4.4 ile birebir aynı sonucu verir (bb84/hybrid_qkd_test.js Y8:
aynı tohumlarla aynı darbe sayısı, QBER ve OTP anahtarı).

- **LeoPassGeometry:** dairesel LEO yörüngesinde tek geçiş (Kepler, küresel Dünya; Dünya dönüşü ve kırılma ihmal).
  Görünürlük = sin(yükselti), anahtar için ≥ 0,1. 550 km / tepe 75°: periyot 95,5 dk, pencere ±285 s, Doppler kenarda
  ±23 ppm (1550 nm'de ±36 pm), TCA'da işaret değiştirir.
- **SatelliteDownlinkChannel:** η = Gauss ışın geometrisi (15 µrad, 1 m alıcı) × hava kütlesi (T_zenit 0,8) × izleme
  (PointingBudget) × optik 0,5 × log-normal sönüm (ScintillationModel, tur başına AR(1)). Ölçülen: tepe 25,9 dB, 645 km
  27,2 dB, 1200 km 34,2 dB — Micius'un bildirdiği ~22–35 dB aralığıyla kaba uyum. Parametreler varsayımdır.
- **SecureMessageSession:** `hopChannels` (atlama başına fiber / serbest uzay), `evesdrop` atlama dizisi (ör. `[0]` =
  yalnız uydu atlaması), `onEvent` (HOP_CHECK, QBER_WARNING, SESSION_ABORTED, KEY_DELIVERED). Yeni iptal kodu
  **SAT_NOT_VISIBLE**: uydu atlaması sırasında görünürlük < 0,1 → anahtar yok. Serbest-uzay atlamasında gökyüzü arka
  planı (gündüz 5 MHz) QBER'i ~%48'e çıkarır → HOP_QBER (gerçek uydu QKD'sinin gece çalışmasıyla tutarlı).
- **computeDynamicAlpha:** DCR'ye bağlı QBER erken uyarı bandı. Beklenen QBER = e_d(1−f) + f/2 (f: ölçülen algılama
  olasılığı ve fiziksel karanlık-click olasılığından hayalet click payı); uyarı eşiği Binom(k, beklenen)'in tam üst α
  kuantili (α = 10⁻³, sabit yanlış-alarm olasılığı). İlk sürüm normal yaklaşım kullanıyordu; %1,6 ve k = 850'de yanlış
  uyarı 2,7·α ölçüldü, tam kuantille 0,5·α. **İptal eşiği %11 bu banttan etkilenmez** — gürültü ile dinleme kanıt
  açısından ayırt edilemez; eşik gürültüye göre gevşetilirse dinleyici kendi hatasını o gürültüde saklayabilir.
- **deriveSiftedKey:** `detectorCtx.channelEta` verilirse fiber yayılımı yerine bu geçirgenlik ve aynı e_d kullanılır.
- **Arayüz:** 🛰 HİBRİT ANAHTAR anahtarı ve geçiş anı kaydırıcısı (yükselti, görünürlük, kayıp, Doppler canlı);
  hibrit kipte dinleme yalnız uydu atlamasına; güvenlik panelinde "Erken uyarı bandı" ve "Uydu görünürlüğü" satırları;
  atlama matrisinde 🛰 ve ▲ işaretleri; olaylar KAYIT'a "📡 OLAY" olarak düşer. Hibrit kipte darbe bütçesi 2²⁴
  (100 MHz kaynakta geçişin 0,17 s'si) — gerçek bir geçiş ~570 s anahtar toplar; düşük yükseltide KEY_BUDGET bu
  simülasyon bütçesinin sonucudur, fiziksel sınır değildir.
- **HAL:** `hal/hybrid_sync.py` (LeoPass, HybridSyncSimulator: Doppler'i zaman etiketlerine uygular),
  `hal/innovation_observer.py` (KalmanInnovationObserver: NIS χ² testi, sabit α), `correlate_tracked(observer=…)`.
  `hal/test_hybrid_sync.py`: senkron kipi geçişin 5 anında referans QBER'de, gözlemci yanlış alarm vermiyor, veri kipi
  uydu sayım hızında kilitlenmiyor (fail-closed), senkron kanalına 300 ps kaydırma alarm, 1500 ps sıçrama; yalnız
  dedektör tarafındaki kaydırma gözlemcide görünmez (anahtar kaybı olarak ortaya çıkar — belgelendi).
- `PHOTONNET_CORE_VERSION` "v5".

## v4.4 (2026-11) — gürültü kapısı fiziği düzeltildi; gürültü etkisi ve birleşik QBER arayüzde

**Algoritma değişti** (yalnız `NoiseGateMiddleware.effectivePhantomProbability`); nominal koşulda (sapma 0, sızıntı 0)
sonuç v4.3 ile aynı olasılığı verir.

- **Kusur:** Anahtar oturumu (`deriveSiftedKey`) dedektörde oluşan hayalet click olasılığını kalibrasyon TAHMİNİNDEN
  (`calibratedDarkRateHz`) hesaplıyordu. Bir tahmin gerçek karanlık sayımları yok edemez. Ölçüldü (5× ısıl dalgalanma
  + 3200 Hz fiber sızıntısı): enjeksiyon anında fiziksel gürültünün %0,2'si anahtara ulaşıyordu; 2,2 s'lik kalibrasyon
  turlarıyla gündüz kipinde ~26 s sonra bile yalnız %8–18'i. Arayüz tatbikatında gürültü enjeksiyonunun QBER'i
  değiştirmemesinin bir nedeni buydu (kullanıcı eleştirisiyle bulundu; önceki açıklama "kapı filtreledi" yanlıştı).
- **Düzeltme:** fiziksel olasılık = ham oran (sıcaklık sapması + sızıntı) × daraltılmış kapı. Kalibrasyon tahmini
  yalnız kapı denetleyicisini besler; yeni `estimatedPhantomProbability` tahmini gösterim için verir. Düzeltmeden
  sonra kullanılan/fiziksel oran her zaman %100. 60 km tek atlama: QBER_test %1,17 → gürültüyle %2,17.
- **Ölçek (değişmedi, artık görünür):** 150 km üstü rotalar ≤60 km atlamalara bölünür. 60 km'de enjekte edilen
  gürültünün QBER katkısı ~%0,25–1; %11'e varmak için çok daha uzun atlama gerekir, orada da anahtar bütçesi önce biter
  (120 km tek atlama + gürültü: QBER_test %5,4 iken KEY_BUDGET iptali).
- **🔬 GÜRÜLTÜ sekmesi:** yeni "ANAHTAR OTURUMUNA ETKİSİ" paneli (`NgmKeyImpact`): fiziksel ve tahmini karanlık-click
  olasılığı, son iletimde ölçülen katkı (hayalet click / elenmiş bit), şu anki gürültüyle aynı atlamada beklenen katkı ve
  %11 eşiği için gereken gürültü katı. `res.session` artık `lostCount`, `darkClicks`, `hopKm` taşıyor.
- **📈 SONUÇLAR:** çok atlamalı rotada QBER kutucuğu "en kötü atlama" olarak etiketlenir ve birleşik değeri gösterir
  (1842 km/31 atlama: en kötü %2,46, birleşik %1,57; k ≈ 860 test bitiyle atlama başına sapma ±0,4 puan).
- **Atmosferik sürgüler:** "yalnız uydu mesaj kanalı · fiber anahtar oturumunu etkilemez" notu (oturum freeSpace:false).
- `PHOTONNET_CORE_VERSION` "v4.4".

## v4.3 (2026-11) — canlı güvenlik kriterleri paneli, iptal kartı (yalnız arayüz)

Algoritma değişmedi; oturum, kanıt ve anahtar bitleri v4.2 ile aynı. Hash değiştiği için yeni satır açıldı.

- **Yeni panel:** 📈 SONUÇLAR'da "GÜVENLİK KRİTERLERİ — SERFLING / GLLP (CANLI)" (`ResSecurityCriteria`). Son iletim için
  `SecureMessageSession`'ın uyguladığı koşulları satır satır gösterir: her atlamada QBER_test < %11, test örneklemi
  k ≥ 64, sonlu-anahtar ℓ ≥ mesaj biti (Serfling μ + GLLP), Cascade yakınsaması, klasik kanal kimlik doğrulaması ve
  fail-closed sonucu. Oturum iptal edildiyse panel kırmızı çerçeve ve "ALARM — OTURUM İPTAL EDİLDİ (kod)" başlığı alır.
  Değerler `res.session.hopChecks`'ten okunur; panel kendi başına karar vermez.
- **İptal kartı:** iptal edilen iletimde başlık "Kısmi İletim" yerine "İletim İptal Edildi"; R_∞ ve Q_ph sonlu
  değilse "NaN" yerine "—".
- **Tatbikat:** `bb84/tools/ui_abort_drill.js` arayüzü Playwright ile sürer (taban → gürültü enjeksiyonu → dinleme →
  toparlanma) ve `bb84/reports/ui_abort_drill.json`'a yazar. npm test'e dahil değil (Chromium gerekir).
- `PHOTONNET_CORE_VERSION` "v4.3".

## v4.2 (2026-11) — 📈 SONUÇLAR sekmesi (yalnız arayüz)

Algoritma değişmedi; oturum, kanıt ve anahtar bitleri v4.1 ile aynı. Hash değiştiği için yeni satır açıldı.

- **Yeni sekme:** `ResultsDashboard` bileşeni. Yalnız ölçülen veriyi gösterir: bu oturumdaki iletimlerin QBER_test ve ℓ
  geçmişi, son iletimin atlama başına kanıt matrisi (`hopChecks`: n, k, QBER_test, Cascade sızıntısı, ℓ), derleme
  anında gömülen test raporu özeti ve README §6–§7'deki açık konular. Ölçülmeyen değer "—" olarak kalır.
- **Sonuç nesnesi:** `res.session` artık `hopChecks`, `leakEC`, `worstHopQber`, `endToEndKeyBits`, `relayPublicBits`,
  `ecDiscardedBlocks`, `totalKm` alanlarını taşıyor (iptal edilen oturumlarda da son kontrol).
- **Üst çubuk:** kendi içinde yatay kayıyor. Önceden dar ekranda kök kapsayıcı (overflow:hidden) kayıyor, sol panel
  kesiliyor ve 1366 px'te son sekmelere ulaşılamıyordu.
- **Rapor özeti:** `bb84/tools/build_reports_snapshot.js` `bb84/reports/*.json` ve son `npm test` özetini
  `bb84/reports/reports_snapshot.js` dosyasına yazar (`npm test` sonunda otomatik); HTML onu sabit bir `<script src>`
  etiketiyle yükler. İçerik HTML'e gömülmez: gömülü kopya her test koşusunda eskiyip `--check`'i bozuyordu (denendi).
- `PHOTONNET_CORE_VERSION` "v4.2".

## v4.1 (2026-10) — sonuç kartında ℓ etiketi (yalnız arayüz)

Algoritma değişmedi; oturum, kanıt ve anahtar bitleri v4 ile aynı. Hash değiştiği için yeni satır açıldı.

- **Kusur:** Sonuç kartındaki "ℓ=…bit kanıtlı" rozeti `finalSecureKeyLen` alanını gösteriyordu. Bu alan v2'den beri
  OTP'nin mesajı şifreledikten SONRA artan anahtarın uzunluğuydu (ℓ − mesaj biti). Aynı ekranda sağ paneldeki
  "KANITLI ANAHTAR ℓ" ile sonlu-anahtar satırı gerçek ℓ'yi gösterdiği için iki farklı sayı görünüyordu
  (ölçüldü: varsayılan iletimde 140 ve 244; 244 − 104 mesaj biti = 140). Vitrin ekran görüntüsü çekilirken bulundu.
- **Düzeltme:** `finalSecureKeyLen` artık gizlilik yükseltmesinden çıkan ℓ (zincirde en zayıf atlama); artan anahtar
  ayrı bir `spareKeyLen` alanında ve rozette "· N bit artan" olarak gösteriliyor.
- `PHOTONNET_CORE_VERSION` "v4.1" oldu (başlıkta görünür).

## v4 (2026-10) — mesaj oturumunda bağımsız kanal turları ve atlama başına sonlu-anahtar kanıtı

Gerekçe: katman puanlaması sırasında bulunan iki kusur. İkisi de v2'de eklenen `SecureMessageSession`'daydı.
Kabul testi: `bb84/core_v4_session_test.js`.

**K1. Turlar aynı kanal gerçekleşmesini tekrar ediyordu.**

- **Neden:** Oturum her turda aynı `QuantumKeyDistribution` örneğini kanal RNG'si vermeden çağırıyordu.
  `deriveSiftedKey` bu durumda kayıp ve hata olaylarını elenmiş bitin sırasına bağlı sabit bir tohumdan üretir.
- **Etki:** Hata konumları her turda birebir aynı çıkıyordu (ölçüldü: 3 turda aynı 8 konum). Zincir modunda
  elenmiş uzunluk da her turda aynıydı. Parametre kestiriminin varsaydığı bağımsız örnekleme bozuluyordu.
- **Düzeltme:** Her atlamanın kendi kanal RNG akışı var. Akış, entropi kaynağından tohumlanıyor ve turlar boyunca
  ilerliyor (`deriveSiftedKey`'e `historicalRng` olarak veriliyor).

**K2. Zincirde "kanıtlı ℓ" yalnız 0. atlamaya dayanıyordu.**

- **Neden:** 31 atlamalı demo rotasında uçtan uca anahtar 0. atlamanın anahtarıydı ve sonlu-anahtar hesabı yalnız
  ona yapılıyordu. Diğer atlamalar yalnızca tüm bitlerin karşılaştırılmasıyla (kâhin) bulunan QBER < %11 kontrolünden
  geçiyordu.
- **Düzeltme:** Her atlama kendi elenmiş havuzunu tutuyor ve kendi parametre kestirimini (test alt kümesi), Cascade
  uzlaşmasını, ℓ hesabını ve Toeplitz gizlilik yükseltmesini yapıyor.
- **Teslim koşulu:** Mesaj ancak her atlamada ℓ ≥ mesaj biti olunca gönderiliyor.
- **Röle:** Uçtan uca anahtar, düğümlerin açık kanaldan yayınladığı R_i = K_{i−1} ⊕ K_i değerleriyle gerçekten
  taşınıyor. Bob'un ulaştığı anahtarın Alice'inkiyle aynı olduğu denetleniyor.
- **Arayüz ve iptal mesajları:** Arayüzdeki ℓ artık en zayıf atlamanın ℓ'si ("EN ZAYIF ATLAMA"). HOP_QBER iptali
  kâhin QBER yerine o atlamanın test QBER'iyle ve doğru atlama numarasıyla raporlanıyor.

**Ek değişiklik — Cascade doğrulaması başarısız olursa:** Blok atılıp yeniden toplanıyor; bu bir güvenlik olayı
değil. Üç ardışık başarısızlıkta oturum EC_FAIL ile iptal ediliyor. Önceden ilk başarısızlıkta iptal ediliyordu ve
31 atlamada bu ~%10 oturum kaybına yol açıyordu.

**Ölçülen etki (varsayılan demo, 1842 km / 31 atlama):**

| Profil | v3 | v4 |
|---|---|---|
| SNSPD | teslim | 40/40 teslim |
| InGaAs | 12 denemede 5 KEY_BUDGET | 12/12 teslim |

Darbe ihtiyacı arttı: SNSPD'de ~0,2–0,4 M/link, InGaAs'ta ~1,5–3,1 M/link (bütçe 4,19 M). Bu, 30 atlamanın da
kanıtlanmasının dürüst bedeli.

**Diğer:** Uçtan uca artan kanıtlı anahtar (`spareKeyBits`) zincirde de röle ile taşınıyor.
`PHOTONNET_VERSION` / `PHOTONNET_CORE_VERSION` tek kaynak oldu; sayfa başlığı derleme sırasında eşitleniyor.

## v3 (2026-10) — dedektör profili tek `config.json`'dan, dinamik seçim

Gerekçe: v2 sonrası kalan tutarsızlık — çekirdek SNSPD (50 Hz, verim örtük 1), katmanlar InGaAs (Y0 = 10⁻⁵,
verim %10) varsayıyordu ve bu sayılar koda dağılmıştı. Tasarım: `bb84/docs/DETECTOR_PROFILE_DESIGN.md`.
Kabul testi: `bb84/detector_profile_config_test.js`.

**Çekirdek hash'i artık yapılandırmadan bağımsızdır:** `config.json` değişince `photonnet_core.js` değişmez;
profil değerleri çalışma anında okunur (Node: `config.json`, tarayıcı: derlemede gömülen
`window.__PHOTONNET_CONFIG__`).

Değişenler (çekirdek):

- **Kaldırıldı:** `DETECTOR_DARK_RATE_HZ`, `SOURCE_GATE_WIDTH_S` sabitleri. Değerleri `config.json` →
  `detector.profiles.snspd`'ye taşındı (50 Hz, 12,5 ns — v2 ile aynı).
- **Yeni:** `validateDetectorConfig`, `configureDetectorProfiles`, `listDetectorProfiles`, `activeDetectorProfile`,
  `setActiveDetectorProfile`, `onDetectorProfileChange`, `detectorProfileSource`, `DETECTOR_TECHNOLOGIES`.
  Bozuk/eksik yapılandırma, bilinmeyen anahtar ya da bilinmeyen profil kimliği → TypeError/RangeError
  (sessiz varsayılan yok). Türetme `expm1`/`log1p` ile (küçük değerlerde hassas).
- **`DetectorNoiseModel.phantomClickProbability(isNight, profileId?)`**: etkin profilin karanlık sayımı ve penceresi.
- **`NoiseGateMiddleware(profile?)`**: karanlık sayım ve pencere profilden; yeni `resetForProfile(p)` (profil
  değişince kalibrasyon/kapı sıfırlanır) ve `_p()` (yapılandırma hatalıysa her hesap aynı hatayı fırlatır;
  yapıcı çökmez ki arayüz hatayı gösterebilsin).
- **`QuantumKeyDistribution.deriveSiftedKey`**: `detectorCtx` verildiğinde profilin **verimi** uygulanır
  (v2'de örtük olarak 1'di) ve `detectorCtx.detectorProfile` ile çağrı başına profil seçilebilir.
  `detectorCtx` yoksa ideal dedektör — v2 ile aynı.

**Davranış değişikliği (bilinçli):** varsayılan profil SNSPD, verim %80. Dedektör modellenen yollarda
(SecureMessageSession, arayüz) v2'ye göre ~%20 daha az algılama olur.

Çekirdek dışı:

- `config.json` (yeni), `bb84/detector_profile.js` (Node köprüsü), `hal/detector_profile.py`
  (aynı kurallar, Python).
- `linkEta`, `AdaptiveShieldingMitigation`, `mesh_isolation`, `shield_sensor_hal`,
  `multinode_shielding_testbed`: verim/Y0 varsayılanları etkin profilden okunur.
- `hal/types.py` `AcquisitionConfig.dark_count_rate_hz` ve `SimulatedHardware` (verim) profilden.
- `build_photonnet_html.js`: `config.json`'u çekirdeğin doğrulayıcısıyla denetleyip HTML'e gömer;
  `--check` config değişikliğini de yakalar.
- Arayüz: metrik çubuğunda DEDEKTÖR seçicisi; `?detector=<kimlik>`; geçersiz yapılandırmada iletim reddedilir.

## v2 (2026-10) — "Çekirdeği aç" kararıyla yapılan kritik/yüksek hata düzeltmeleri

Değiştirme gerekçesi: EIC Pathfinder hazırlık testinde bulunan Hata 1–5. Bu hataların ikisi (QBER modeli,
%11 üstünde anahtar kullanımı) çekirdeğin içindeydi; çekirdeğe dokunmadan yalnızca belgelenebiliyordu.
Proje sahibi çekirdeğin yeni sürüme geçmesini onayladı. Tüm sabitlenmiş testler v2 hash'ine güncellendi
ve yeniden koşturuldu (`bb84/core_v2_fixes_test.js` bu sürümün kabul testidir).

### Hata 1 (Kritik) — varsayılan demo iletimi başarısızdı (BER %85–100)

Kök nedenler:

1. Mesaj bitleri foton kanalından gönderiliyordu; kayıp/saçılma mesajın kendisini bozuyordu.
2. Anahtar mesaj bitlerinden türetiliyordu (Alice'in ham bitleri gerçek rastgele değildi).
3. OTP anahtarı kısa kaldığında `mulberry32` ile "uzatılıyordu" (`deriveOtpKeyBits`) — OTP değil.
4. Gündüz gökyüzü arka planı (5·10⁶ Hz) fiber hatlarına da uygulanıyordu: 50 km'de QBER ≈ %20, 85 km'de ≈ %39.

Değişenler:

- **Yeni `class SecureMessageSession`** — mesajı kanıtlanmış anahtarla gönderen oturum:
  QRNG entropisinden Alice ham bitleri → 16 384 darbelik turlar (link başına darbe bütçesi 4 194 304) →
  rastgele %20 test alt kümesiyle parametre tahmini (en az 64 bit, test bitleri atılır) →
  `QBER_test ≥ %11` ise iptal → Cascade uzlaştırma → gerçek sızıntıyla sonlu-anahtar uzunluğu ℓ
  (iki parametreli Serfling, ε_PE = ε_PA = 10⁻¹⁰, ε_cor = 10⁻¹⁵, f_EC = 1,16) →
  ℓ ≥ mesaj biti olana kadar toplama → Toeplitz gizlilik yükseltme → OTP → Bob çözer.
  İptal kodları: `QBER_LIMIT`, `HOP_QBER` (güvenilir düğüm zincirinde en kötü atlama), `EC_FAIL`, `KEY_BUDGET`.
  `entropyBits` verilmezse `TypeError` (sahte rastgelelikle sessizce devam etmez).
  Mesaj klasik kanaldan gider; foton kanalı yalnız görselleştirmedir.
- **`PhotonNet()` → `transmit()`** (UI, çekirdeğe dahil değil): QKD+OTP bloğu `SecureMessageSession`
  döngüsüyle değiştirildi; 150 km üstü rotalar güvenilir düğüm zinciri (atlama = ⌈km/60⌉); entropi
  `crypto.getRandomValues`; anahtar havuzu yalnız teslim başarılıysa ayrı, bağımsız bir turla beslenir.
  Sonuç kartında "QBER (test)", "KANITLI ANAHTAR ℓ", "DARBE / LİNK", "FOTON KANALI KAYIP".
- **`NoiseGateMiddleware.rawPhantomProbability(isNight, freeSpace = true)`** ve
  **`effectivePhantomProbability(isNight, freeSpace = true)`**: `freeSpace === false` iken gökyüzü arka
  planı 0 (fiber karanlıktır). Varsayılan `true` — eski serbest uzay çağrıları aynı kalır.

### Hata 2 (Kritik) — fizik dışı doğrusal QBER ve %11 üstünde anahtar kullanımı

- **`propPhoton(…, channelOpts)`**: yeni isteğe bağlı 8. parametre. `channelOpts.fixedPhaseProb` sonlu
  ise faz hatası olasılığı odur; yoksa eski `0,012 + km/4000` (foton görselleştirmesi değişmez).
- **`const QKD_MISALIGNMENT_E_D = 0.015`**: anahtar kanalında sabit hizalama hatası (aktif polarizasyon
  takipli sistem varsayımı — ölçülmedi).
- **`QuantumKeyDistribution.deriveSiftedKey`**: `propPhoton`'u `{ fixedPhaseProb: QKD_MISALIGNMENT_E_D }`
  ile çağırır ve `detectorCtx.freeSpace`'i gürültü kapısına iletir. Sonuç: QBER mesafeyle düz kalır;
  artışı yalnız karanlık sayım getirir.

  Ölçüm (gündüz, fiber, 10 tohum × 40 000 darbe): 10 km %1,49 (125 524 elenmiş bit) · 50 km %1,50 (18 862) ·
  85 km %1,36 (3 606) · 110 km %2,06 (1 067) · 130 km %2,09 (383). Bu örneklemde hiç karanlık click çıkmadı;
  110–130 km'deki artış küçük örneklem içinde (±%0,4–0,7). 50 Hz SNSPD karanlık sayımı ve 12,5 ns kapıyla
  QBER'in %11'i geçtiği nokta tek hatta ~270 km'dir (analitik tahmin, ölçülmedi). Pratikte sınırı ondan çok
  önce darbe bütçesi ve tespit oranı koyar: 400 km tek hat `KEY_BUDGET` ile iptal olur.

  Bilinen fark: adaptif katmanın decoy modeli (`adaptive_shielding_mitigation.js`, InGaAs sınıfı Y0 = 10⁻⁵,
  %10 verim) anahtarı ~112 km'de sıfırlar; çekirdek SNSPD sınıfı (50 Hz) dedektör varsayar. İkisi farklı
  dedektör varsayımlarıdır, çelişki değildir; ama aynı ağ için tek bir dedektör profili seçilmesi gerekir.
- %11 kuralı artık `SecureMessageSession` içinde zorunlu: aşılırsa mesaj gönderilmez, anahtar kullanılmaz.

### Hata 3 (Yüksek) — geçersiz girdide sessiz NaN/Infinity

Yeni yardımcılar `MAX_LINK_KM = 1e6`, `MAX_REPEATERS = 100000`, `MAX_RECONCILE_BITS = 2²⁴`,
`_requireFiniteNumber(fn, name, v, min, max)`, `_requireBits(fn, bits)`. Geçersiz girdi artık
`TypeError`/`RangeError` fırlatır (kontrollü hata):

| Fonksiyon | Kural |
|---|---|
| `fiberT` | km sonlu, ≥ 0 |
| `satQ` | el sonlu; [5°, 90°] aralığına kırpılır |
| `poissonSample` | λ sonlu |
| `bb84Reconcile` | bitCount negatif olmayan tam sayı, ≤ 2²⁴ |
| `computeRepeaterGain`, `estimateLinkSurvival` | km ∈ [0, 10⁶], reps ∈ [0, 10⁵] |
| `propPhoton` | km ∈ [0, 10⁶], reps ∈ [0, 10⁵] (1e308 tekrarlayıcı döngüyü kilitliyordu) |
| `hEnc`, `hDec` | her eleman 0 ya da 1 |
| `eavesdropProbability` | `fiberT` üzerinden doğrulanır |

`chaos_fuzz_test.js`: v1'de 44 bulgu → v2'de 0 (zaman aşımı dahil).

### Hata 4 (Yüksek) — anahtar havuzu blok kapanışı ana iş parçacığını kilitliyordu

- **`KeyPoolBuffer`**: `static LDPC_SYNC_MAX_BITS = 8192`, `static ldpcOffload = null`.
  `_finalizeBlock` LDPC karşılaştırmasını yalnız `pe.n ≤ 8192` ise eşzamanlı çalıştırır. Daha büyük
  bloklarda kayıt `{status: "pending"}` (offload kancası tanımlıysa, söz tamamlanınca doldurulur) ya da
  `{status: "skipped", reason}` olur; eşzamanlı çalışma `{status: "done", …}` kaydeder.
  Kayıt yeri: `reconciliationComparison.ldpc`. UI ipucu `status === "done"` kontrol eder.
  Kanca, `bb84/ldpc_async_offload.js` içindeki `runLdpcOnWorker` ile doğrudan takılabilir
  (`KeyPoolBuffer.ldpcOffload = runLdpcOnWorker`); worker sonucunun `bpIterations` alanı da okunur.
  Ölçüm (n = 150 000, `ldpc_async_offload_test.js`): v1-eşdeğeri senkron dönüş ~9,7 s → kancasız ~0,23 s
  (`skipped`) ve kancalı ~0,21 s (`pending` → `done`, sonuç senkron referansla alan alan aynı).

### Hata 5 (Yüksek) — çevrimdışı sürüm güncel değildi

- **`bb84/tools/build_photonnet_html.js`** (çekirdek dışı): `PhotonNet.html` ve `PhotonNet_offline.html`
  aynı içerikle birlikte yazılır; `--check` iki dosyadan biri eskiyse çıkış kodu 1 verir.

### Çekirdek dışı ama ilgili

- `bb84/tools/extract_core.js` `EXPORT_MANIFEST`: `SecureMessageSession`, `QKD_MISALIGNMENT_E_D`,
  `MAX_LINK_KM`, `MAX_REPEATERS`, `MAX_RECONCILE_BITS` eklendi.
- `bb84/skr_distance_sweep_test.js`: `knownInconsistency` → `resolvedInconsistency` (v1 değerleri tarihsel).
