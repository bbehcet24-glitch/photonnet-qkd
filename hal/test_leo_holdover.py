"""
LEO geçişinde senkron kesintisi (derin sönüm) boyunca saat izleme: ClockKalman efemeris beslemesi (feedforward) ve geçiş
dinamiğinden süreç gürültüsü (q_for_delay_accel). Gerekçe: bb84/tools/leo_stress_matrix.js D2b — sabit-hızlı Kalman 0,1 s'lik
kesintide 1 ns'lik kapının dışına çıkıyordu; efemeris destekli öngörü yalnız test aracındaydı, artık HAL'in üretim yolunda.

Doğrulananlar:
  L0  feedforward / ephemeris verilmezse correlate_tracked bit bit öncekiyle aynı (senkron ve veri kipi Doppler altında, sıcaklık
      gezinmesi; özetler değişiklikten ÖNCE kaydedildi).
  L1  q_for_delay_accel: q = (a/1e12)²/1e12; 500 km / 75° geçişte gecikme ivmesi (sayısal) ~347 ns/s², tepede (TCA) en büyük.
  L2  Ölçüm düzeyinde, HAL API'siyle (hal/leo_timing_stress.track): TCA'da 0,1 / 0,5 / 2 s senkron kesintisinin sonunda efemeris
      beslemeli öngörü hatası eşleşme yarı-penceresinin (250 ps) içinde; aynı q'lu sabit-hızlı Kalman 0,1 s'de bile dışında.
  L3  Darbe düzeyinde (SimulatedHardware, 40 ms, TCA Doppler'i): senkron ve veri 15 ms kesilir; correlate_tracked(ephemeris=...)
      kesintiden sonra yeniden kilitlenir; QBER ve anahtar, kesinti dışındaki aynı click'lerin bozulmasız doğrudan
      korelasyonuyla aynı (±%0,1, ≥ %95). 15 ms'de beslemesiz izleyici de kilitte kalır (ivme payı ½·a·t² ≈ 40 ps); iki izleyiciyi
      ayıran uzun kesintiler (0,1–2 s) darbe düzeyinde Python'da koşturulamaz, L2'de ölçüm düzeyinde sınanır.
  L4  Efemeris hatalı (irtifa +100 m, tepe yükseltisi +0,01°): L3 ile aynı sonuç.

Çalıştırma:  python3 -m hal.test_leo_holdover
"""
from __future__ import annotations

import hashlib
import json
import sys

from .clock_tracker import ClockKalman, q_for_delay_accel
from .hybrid_sync import HybridSyncSimulator, LeoPass, max_delay_accel_ps_per_s2
from .leo_timing_stress import track
from .report_writer import Report
from .test_clock_tracker import session, sync_pulses, wander, warp
from .time_tag_correlator import TimeTagCorrelator

FAILURES: list[str] = []
REPORT = Report("hal_leo_holdover")


def check(name: str, condition: bool, detail: str = "") -> None:
    print(f"  [{'OK' if condition else 'FAIL'}] {name}{(' — ' + detail) if detail else ''}")
    REPORT.add(name, condition, detail)
    if not condition:
        FAILURES.append(name)


def digest(rep, res) -> str:
    o = {"found": rep.found, "lost": rep.lost, "seg": rep.segments, "good": rep.good_segments, "disc": rep.discarded_segments,
         "jumps": [[round(a), round(b, 6)] for a, b in rep.jumps], "slips": rep.slips,
         "traj": [[round(a), round(b, 6), round(c, 15), round(d, 6)] for a, b, c, d in rep.trajectory],
         "res": None if res is None else [res.sifted_key_bits, res.bob_key_bits, res.qber, res.detected_count, res.lost_count, res.dark_click_count]}
    return hashlib.sha256(json.dumps(o).encode()).hexdigest()


# Değişiklikten önce (clock_tracker.py, feedforward yok) kaydedilen özetler
BEFORE = {"sync": "1960736662af0dba564e52fa729146dd1d9dbeabf07369563dfe333fc3d63369",
          "data": "1359cf4d2495bab1a9125b3e8f9a64bbf3908c112bd2dd80419c11e4f8c8f526",
          "wander": "49782c831168163f2486fb77bcce3a2742217e7feeeae2bb9ede1c4320a1e1b9"}


def main() -> int:
    c = TimeTagCorrelator(coincidence_window_ps=500)

    print("=== L0) Beslemesiz davranış değişmedi ===")
    hs550 = HybridSyncSimulator(LeoPass(550.0, 75.0))
    a, cl = session(140.0, False, 0.04, 3)
    f = hs550.clock_warp(-100)
    sh = warp(a, cl, f)
    got = {"sync": digest(*c.correlate_tracked(a, sh, sync=sync_pulses(a, f))), "data": digest(*c.correlate_tracked(a, sh))}
    a2, cl2 = session(25.0, False, 0.004, 3)
    got["wander"] = digest(*c.correlate_tracked(a2, warp(a2, cl2, wander(800, 0.002))))
    check("feedforward verilmezse senkron, veri ve gezinme senaryolarında çıktı bit bit aynı", got == BEFORE,
          ", ".join(f"{k} {'aynı' if got[k] == BEFORE[k] else 'FARKLI'} ({got[k][:10]}…)" for k in BEFORE))

    print("=== L1) Süreç gürültüsü geçiş dinamiğinden ===")
    lp = LeoPass(500.0, 75.0)
    acc = max_delay_accel_ps_per_s2(lp)
    h = 0.01
    tca = abs((lp.state(h)["range_rate_km_s"] - lp.state(-h)["range_rate_km_s"]) / (2 * h)) * 1e12 / 299792.458
    q = q_for_delay_accel(acc)
    check("q_for_delay_accel = (a/1e12)²/1e12; 500 km / 75° geçişte ivme 300–400 ns/s² ve tepede en büyük",
          abs(q / ((acc / 1e12) ** 2 / 1e12) - 1) < 1e-12 and 300e3 < acc < 400e3 and abs(tca / acc - 1) < 1e-3,
          f"en büyük ivme {acc / 1e3:.1f} ns/s² (TCA {tca / 1e3:.1f}), q {q:.3e} /ps (HAL varsayılanı 1e-19)")

    print("=== L2) Ölçüm düzeyinde holdover (TCA, 1 kHz senkron) ===")
    eph = LeoPass(500.1, 75.01)
    q_eph = max(q_for_delay_accel(max_delay_accel_ps_per_s2(lp, eph)), 1e-36)
    rows, ok = [], True
    for dur in (0.1, 0.5, 2.0):
        _, e_ff, _ = track(lp, -30, dur + 3, 1000.0, fades=[(0.0, dur)], eph=eph, seed=11, q=q_eph)
        _, e_cv, _ = track(lp, -30, dur + 3, 1000.0, fades=[(0.0, dur)], eph=None, seed=11, q=q)
        ff, cv = abs(e_ff[0]["coast_error_ps"]), abs(e_cv[0]["coast_error_ps"])
        ok = ok and ff < 250 and cv > 250 and abs(e_ff[0]["error_after_first_sync_ps"]) < 100
        rows.append(f"{dur} s: efemeris {ff:.0f} ps, sabit-hızlı {cv / 1e3:.1f} ns")
    check("efemeris beslemeli ClockKalman 0,1–2 s kesintide 250 ps içinde; sabit-hızlı model 0,1 s'de bile dışında", ok, "; ".join(rows))

    print("=== L3/L4) Darbe düzeyinde kesinti ve yeniden kilit (TCA, 40 ms) ===")
    hs = HybridSyncSimulator(lp)
    a, cl = session(140.0, False, 0.04, 5)
    t0 = a[0].timestamp_ps
    f = hs.clock_warp(0.0)
    sh = warp(a, cl, f)
    sp = sync_pulses(a, f)
    lo, hi = t0 + 15_000_000_000, t0 + 30_000_000_000       # 15–30 ms: senkron ve veri yok
    in_gap = lambda t: lo <= t < hi
    shf = [x for x in sh if not in_gap(x.timestamp_ps)]
    spf = [x for x in sp if not in_gap(x[0])]
    outside = sum(1 for x in cl if not in_gap(x.timestamp_ps))
    # Referans: kesinti DIŞINDAKİ aynı click'lerin bozulmasız (Doppler'siz) doğrudan korelasyonu
    ref = c.correlate(a, [x for x in cl if not in_gap(x.timestamp_ps)])
    res_ok = []
    for label, eph_pass in (("kusursuz efemeris", None), ("hatalı efemeris (+100 m, +0,01°)", eph)):
        rep, res = c.correlate_tracked(a, shf, sync=spf, ephemeris=hs.ephemeris(0.0, t0, eph_pass))
        good = (res is not None and not rep.lost and abs(res.qber - ref.qber) <= 0.001
                and res.detected_count >= 0.95 * ref.detected_count)
        res_ok.append((label, good, rep, res))
    _, nores = c.correlate_tracked(a, shf, sync=spf)
    for i, (label, good, rep, res) in enumerate(res_ok):
        check(f"{'L3' if i == 0 else 'L4'} {label}: 15 ms kesintiden sonra yeniden kilit; QBER ve anahtar kesinti dışı click'lerin doğrudan korelasyonunda",
              good, f"referans QBER %{ref.qber * 100:.2f}, anahtar {ref.detected_count}; kesintili QBER "
              f"%{res.qber * 100 if res else float('nan'):.2f}, anahtar {res.detected_count if res else '—'} "
              f"(kesinti dışı {outside}/{len(cl)} click); atılan parça {rep.discarded_segments}; "
              f"beslemesiz karşılaştırma: anahtar {nores.detected_count if nores else '—'}")

    REPORT.write()
    print()
    if FAILURES:
        print(f"SONUÇ: {len(FAILURES)} kontrol BAŞARISIZ: {FAILURES}")
        return 1
    print("SONUÇ: tüm kontroller BAŞARILI — efemeris beslemesi HAL'de, beslemesiz davranış değişmedi.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
