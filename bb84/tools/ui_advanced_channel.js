#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Behçet Büyükacar (photonicquantumcore)
// SPDX-License-Identifier: GPL-3.0-or-later OR LicenseRef-PhotonicQuantumCore-Commercial
/**
 * ui_advanced_channel.js — "Gelişmiş Kanal Ayarları" çekmecesi, GERÇEK arayüz üzerinde (çekirdek v5.5/v5.6 seçenekleri).
 *
 * PhotonNet.html gerçek Chromium'da (Playwright) açılır ve bir kullanıcı gibi sürülür:
 *   A1  Varsayılan: çekmece kapalı, düğme "varsayılan"; iletim teslim edilir ve kayıtta "GELİŞMİŞ KANAL" satırı yok
 *       (oturuma hiçbir isteğe bağlı seçenek geçmez).
 *   A2  Çekmece açılır; decoy kaynağı seçilince olay modu kendiliğinden işaretlenir ve kilitlenir; fiber 0,17 dB/km.
 *   A3  Decoy + 0,17 dB/km ile İstanbul → Adana iletimi (≈ 1070 km, tamamı 1550 nm; çekirdek v5.8'den beri varsayılan
 *       rotanın 1310 nm'lik GAZ–BAG bağlantısını kesen atlamalar çekmecenin 2²⁶ darbesiyle anahtar biriktiremiyor):
 *       teslim; güvenlik kriterlerinde "decoy + Lim 2014 φ_Z" satırı ve φ_Z değeri,
 *       kayıtta "GELİŞMİŞ KANAL: 0,17 dB/km · decoy". (İlk sürümde oturum sonrası günlük satırı decoy kanıtında olmayan
 *       compressionRatio alanını okuyup iletimi yarıda bırakıyordu; bu denetim onu yakalar.)
 *   A4  Sayfada JavaScript hatası yok.
 * Ekran görüntüleri: ci-reports/ui_advanced_channel/*.png. Rapor: bb84/reports/ui_advanced_channel.json.
 * Kullanım:  node bb84/tools/ui_advanced_channel.js     (Playwright + Chromium gerekir; npm test'e dahil değil)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const SHOTS = path.join(ROOT, "ci-reports", "ui_advanced_channel");
const REPORT = path.join(ROOT, "bb84", "reports", "ui_advanced_channel.json");
const out = { generatedAt: new Date().toISOString(), checks: [] };
const chk = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail }); console.log(`  [${ok ? "OK" : "FAIL"}] ${name} — ${detail}`); };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-gpu"] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("file://" + path.join(ROOT, "PhotonNet.html"), { waitUntil: "load" });
  await page.waitForTimeout(2000);
  const text = () => page.evaluate(() => document.body.innerText);
  // İletimin bittiği an: anahtar üretimi fazı kaybolur ve iletim sonucu satırı yazılır.
  const sendAndWait = async (doneRe) => {
    await page.locator("button", { hasText: "GÖNDER" }).first().click();
    await page.waitForTimeout(3000);
    await page.waitForFunction((src) => !/ANAHTAR ÜRETİMİ/.test(document.body.innerText) && new RegExp(src).test(document.body.innerText),
      doneRe.source, { timeout: 300000 });
    await page.waitForTimeout(1500);
  };

  // A1
  const btnText0 = (await page.locator("[data-testid=adv-channel-toggle]").innerText()).trim();
  await sendAndWait(/İLETİM BAŞARILI|İLETİM İPTAL/);
  const t1 = await text();
  chk("A1 Varsayılan: düğme 'varsayılan', iletim teslim, kayıtta GELİŞMİŞ KANAL satırı yok",
    /varsayılan/.test(btnText0) && /İLETİM BAŞARILI/.test(t1) && !/GELİŞMİŞ KANAL:/.test(t1), `düğme "${btnText0}"`);

  // A2
  await page.locator("[data-testid=adv-channel-toggle]").click();
  await page.waitForTimeout(300);
  await page.locator("[data-testid=adv-decoy]").check();
  await page.locator("[data-testid=adv-fiber-default]").uncheck();
  await page.locator("[data-testid=adv-fiber-dbkm]").fill("0.17");
  await page.waitForTimeout(300);
  const ev = page.locator("[data-testid=adv-event]");
  const evChecked = await ev.isChecked(), evDisabled = await ev.isDisabled();
  const btnText1 = (await page.locator("[data-testid=adv-channel-toggle]").innerText()).trim();
  await page.screenshot({ path: path.join(SHOTS, "01_drawer.png"), clip: { x: 0, y: 0, width: 1600, height: 360 } });
  chk("A2 Çekmece: decoy seçilince olay modu işaretli ve kilitli; düğme ayarları özetliyor",
    evChecked && evDisabled && /0,17 dB\/km · decoy/.test(btnText1), `olay modu ${evChecked ? "işaretli" : "işaretsiz"}/${evDisabled ? "kilitli" : "açık"}; düğme "${btnText1}"`);

  // A3
  await page.locator("select").nth(2).selectOption("ADA");
  await page.waitForTimeout(500);
  const t0 = Date.now();
  await sendAndWait(/decoy \+ Lim 2014|İLETİM İPTAL \(/);
  const ms = Date.now() - t0;
  await page.locator("button", { hasText: "📈 SONUÇLAR" }).first().click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(SHOTS, "02_results_decoy.png") });
  const t3 = await text();
  const crit = (t3.match(/Sonlu-anahtar ℓ ≥ mesaj biti — decoy \+ Lim 2014 φ_Z[^\n]*\n\s*ℓ = (\d+) bit \(en zayıf atlama\)\n\s*faz hatası φ_Z ≤ %([\d.]+)/) || []);
  chk("A3 Decoy + 0,17 dB/km: teslim; kriterde decoy + Lim 2014 φ_Z, ℓ > 0; kayıtta GELİŞMİŞ KANAL satırı",
    crit.length && Number(crit[1]) > 0 && /GÜVENLİ — anahtar kanıtlandı/.test(t3) && /GELİŞMİŞ KANAL: 0,17 dB\/km · decoy/.test(t3),
    crit.length ? `ℓ = ${crit[1]} bit, φ_Z ≤ %${crit[2]}, ${(ms / 1000).toFixed(1)} s` : "kriter satırı bulunamadı");

  // A4
  chk("A4 Sayfada JavaScript hatası yok", errors.length === 0, errors.length ? errors.slice(0, 2).join(" | ") : "0 hata");

  await browser.close();
  out.passed = out.checks.filter((c) => c.ok).length; out.total = out.checks.length;
  fs.writeFileSync(REPORT, JSON.stringify(out, null, 2));
  console.log(`\n${out.passed}/${out.total} kontrol geçti — rapor: bb84/reports/ui_advanced_channel.json`);
  process.exit(out.passed === out.total ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
