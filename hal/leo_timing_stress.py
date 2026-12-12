"""
leo_timing_stress.py — LEO geçişi boyunca Doppler altında zaman kapısı (gating) stresi: HAL'in kendi saat izleyicisi
(hal/clock_tracker.py ClockKalman) ayrı bir senkron kanalıyla bütün geçiş boyunca, ve senkronun kesildiği derin
sönümlerde (100 ms – 2 s) sınanır. bb84/tools/leo_stress_matrix.js bu modülü çağırır (Katman 2b).

NEDEN AYRI: hal/test_hybrid_sync.py geçişin beş anında 40 ms'lik edinimleri darbe düzeyinde sınar. Darbe düzeyinde Python
simülasyonu saniyelere ölçeklenmez (80–100 MHz kaynak). Burada darbe üretilmez: gerçek ofset g(t) = taban + (ρ(t) − ρ(t_s))/c
geometriden (LeoPass, Python ↔ JS aynılığı H1'de doğrulanmış) hesaplanır; senkron ölçümü z = g(t) + N(0, σ_s²). İzleyicinin
her senkron darbesinden ÖNCEKİ öngörü hatası e = ĝ − g kaydedilir: iki senkron arasında kapı bu öngörüyle açılır, en kötü
hata aralığın sonundadır (temkinli).

Kapı içi oran (veri foton varış zamanı Gauss, σ_t = √(σ_det² + σ_darbe²)):
    P_in(e) = Φ((w/2 − e)/σ_t) − Φ((−w/2 − e)/σ_t)
Varsayımlar (ölçülmedi): darbe 100 ps FWHM (σ 42,5 ps), dedektör jitter'ı SNSPD 30 ps (config.json kaynağı "tipik < 30 ps"),
InGaAs 150 ps; senkron jitter'ı 30 ps (HAL varsayılanı); Kalman parametreleri correlate_tracked varsayılanları
(q = 1e-19 /ps, ilk kayma belirsizliği 50 ppm, sıçrama kapısı 6σ ve ±250 ps).

Üç izleyici: HAL varsayılanı (q = 1e-19 /ps), geçiş dinamiğine ayarlı Kalman (q = clock_tracker.q_for_delay_accel) ve
efemeris destekli (ClockKalman(feedforward=...) — HAL'in üretim yolu; Kalman yalnız kalıntıyı izler).
Efemeris destekli izleme: Bob gecikmenin geometrik kısmını yörünge tahmininden öngörür ve Kalman yalnız kalıntıyı izler.
Efemeris hatası, gerçekten farklı bir geçişle temsil edilir: irtifa +100 m, tepe yükseltisi +0,01° (varsayım; GNSS'li
LEO yörünge belirlemesinin metre mertebesi hatasından kaba). Kalıntının ivmesi gerçek ivmenin küçük bir kesridir.

Çalıştırma:  python3 -m hal.leo_timing_stress [--json]
"""
from __future__ import annotations

import json
import math
import random
import sys

from .clock_tracker import ClockKalman, q_for_delay_accel
from .hybrid_sync import LIGHT_SPEED_KM_S, PS_PER_KM, LeoPass, max_delay_accel_ps_per_s2

ALT_KM, MAX_EL = 500.0, 75.0
SYNC_SIGMA_PS = 30.0
Q = 1e-19
GATE_SIGMA, HALF_WINDOW_PS = 6.0, 250.0
PULSE_SIGMA_PS = 100.0 / 2.3548
JITTER_PS = {"snspd": 30.0, "ingaas": 150.0}
GATES_PS = [200, 500, 1000, 2000]
EPH_ERR = {"altitude_m": 100.0, "max_elevation_deg": 0.01}


def phi(x: float) -> float:
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def p_in(e: float, w: float, sig: float) -> float:
    return phi((w / 2 - e) / sig) - phi((-w / 2 - e) / sig)


def window(lp: LeoPass) -> float:
    lo, hi = 0.0, lp.period_s / 4
    for _ in range(60):
        mid = (lo + hi) / 2
        if lp.state(mid)["visible"]:
            lo = mid
        else:
            hi = mid
    return lo


def track(lp: LeoPass, t_s: float, t_e: float, f_sync: float, *, fades=(), eph: LeoPass | None = None, seed: int = 1,
          skip_s: float = 1.0, q: float = Q):
    """[t_s, t_e] boyunca senkron izleme. fades: [(a, b)] senkron yok. Dönüş: öngörü hataları ve sönüm sonu kayıtları."""
    rng = random.Random(seed)
    r0 = lp.range_km(t_s)
    r0e = eph.range_km(t_s) if eph else 0.0
    base = 777_000.0

    def g_true(t):
        return base + (lp.range_km(t) - r0) * PS_PER_KM

    ff = (lambda t_ps: (eph.range_km(t_ps * 1e-12) - r0e) * PS_PER_KM) if eph else None   # HAL ClockKalman feedforward

    n = int(round((t_e - t_s) * f_sync))
    kf = None
    errs, ends, jumps = [], [], 0
    in_fade_prev = False
    for k in range(n + 1):
        t = t_s + k / f_sync
        tp = t * 1e12
        fading = any(a <= t < b for a, b in fades)
        if fading:
            in_fade_prev = True
            continue
        z = g_true(t) + rng.gauss(0, SYNC_SIGMA_PS)
        if kf is None:
            kf = ClockKalman(tp, z, 0.0, SYNC_SIGMA_PS ** 2, (50e-6) ** 2, q, feedforward=ff)
            continue
        kf.predict(tp)
        e = kf.offset_at(tp) - g_true(t)
        if t - t_s >= skip_s:
            errs.append((t, e))
        nu, s = kf.innovation(z, SYNC_SIGMA_PS ** 2)
        jumped = abs(nu) > GATE_SIGMA * math.sqrt(s) and abs(nu) > HALF_WINDOW_PS
        if jumped:
            jumps += 1
            kf.reset_offset(z, SYNC_SIGMA_PS ** 2)
        else:
            kf.update(z, SYNC_SIGMA_PS ** 2)
        if in_fade_prev:
            ends.append({"t": t, "coast_error_ps": e, "reacquired_by_jump": jumped,
                         "error_after_first_sync_ps": kf.offset_at(tp) - g_true(t)})
            in_fade_prev = False
    return errs, ends, jumps


def gate_stats(errs):
    out = {}
    for det, jit in JITTER_PS.items():
        sig = math.hypot(jit, PULSE_SIGMA_PS)
        out[det] = {str(w): {"mean_in_gate": sum(p_in(e, w, sig) for _, e in errs) / len(errs),
                             "worst_in_gate": min(p_in(e, w, sig) for _, e in errs)} for w in GATES_PS}
    return out


def run() -> dict:
    lp = LeoPass(ALT_KM, MAX_EL)
    eph = LeoPass(ALT_KM + EPH_ERR["altitude_m"] / 1000, MAX_EL + EPH_ERR["max_elevation_deg"])
    half = window(lp)
    # Geometri: en büyük Doppler, en büyük ivme (sayısal türev), izlemesiz kapıdan çıkış süresi
    ts = [-half + i * 0.5 for i in range(int(2 * half / 0.5) + 1)]
    rr = [lp.state(t)["range_rate_km_s"] for t in ts]
    acc = [(lp.state(t + 0.01)["range_rate_km_s"] - lp.state(t - 0.01)["range_rate_km_s"]) / 0.02 for t in ts]
    rr_max = max(abs(x) for x in rr)
    acc_max = max(abs(x) for x in acc)
    geo = {"altitude_km": ALT_KM, "max_elevation_deg": MAX_EL, "visible_half_window_s": half,
           "max_doppler_ppm": rr_max / LIGHT_SPEED_KM_S * 1e6, "max_delay_rate_ps_per_s": rr_max * PS_PER_KM,
           "max_delay_accel_ps_per_s2": acc_max * PS_PER_KM, "accel_at_tca": abs(acc[len(acc) // 2]) >= 0.99 * acc_max,
           "untracked_exit_us": {str(w): (w / 2) / (rr_max * PS_PER_KM) * 1e6 for w in GATES_PS},
           # sabit kayma (doğrusal) modelin Δ süre sonra ivmeden kalıntısı ½·a·Δ² = w/2 olduğu Δ
           "linear_hold_ms": {str(w): math.sqrt(w / (acc_max * PS_PER_KM)) * 1e3 for w in GATES_PS}}
    # Kalman süreç gürültüsü: HAL varsayılanı (q = 1e-19 /ps, ms edinimleri için sıkıştırılmış sıcaklık gezinmesine göre ayarlı) ve
    # geçişin kendi dinamiğine göre: kayma d = ρ̇/c en çok a_d = ρ̈_max/c (1/s) hızla değişir; 1 s'de (a_d·1 s)² varyans → q = a_d²·1 s / 1e12 ps.
    # Efemeris destekli: Kalman yalnız kalıntıyı izler; kalıntının ivmesi aynı yolla (alt sınır: osilatör, (1e-12)²/1e12).
    # Süreç gürültüsü HAL'in q_for_delay_accel'i ile (hal/clock_tracker.py); ivmeler hybrid_sync.max_delay_accel_ps_per_s2'den
    acc_ps, res_ps = max_delay_accel_ps_per_s2(lp), max_delay_accel_ps_per_s2(lp, eph)
    METHODS = {"hal-default": (None, Q), "kalman-tuned": (None, q_for_delay_accel(acc_ps)), "ephemeris": (eph, max(q_for_delay_accel(res_ps), 1e-36))}
    geo["residual_accel_ps_per_s2"] = res_ps
    geo["q_per_ps"] = {k: v[1] for k, v in METHODS.items()}
    # Bütün geçiş boyunca izleme
    full = {}
    for f in (100.0, 1000.0):
        for name, (e, q) in METHODS.items():
            errs, _, jumps = track(lp, -half, half, f, eph=e, seed=int(f) + len(name), q=q)
            a = [abs(x) for _, x in errs]
            full[f"{name}@{int(f)}Hz"] = {"sync_hz": f, "method": name, "samples": len(errs), "rms_ps": math.sqrt(sum(x * x for x in a) / len(a)),
                                          "max_ps": max(a), "jumps": jumps, "gate": gate_stats(errs)}
    # 10 kHz, TCA ± 30 s (en büyük ivme)
    errs, _, jumps = track(lp, -30, 30, 10_000.0, seed=10_000)
    a = [abs(x) for _, x in errs]
    full["hal-default@10000Hz(TCA±30s)"] = {"sync_hz": 10_000.0, "method": "hal-default", "samples": len(errs), "rms_ps": math.sqrt(sum(x * x for x in a) / len(a)),
                                       "max_ps": max(a), "jumps": jumps, "gate": gate_stats(errs)}
    # Derin sönüm: senkron T_f boyunca yok; TCA'da (en büyük ivme) ve t = −200 s'de
    fades = []
    for tf in (0.0, -200.0):
        for dur in (0.1, 0.5, 2.0):
            for name, (e, q) in METHODS.items():
                _, ends, jumps = track(lp, tf - 30, tf + dur + 3, 1000.0, fades=[(tf, tf + dur)], eph=e, seed=int(1000 * dur) + int(abs(tf)), q=q)
                end = ends[0]
                fades.append({"t_fade_s": tf, "duration_s": dur, "method": name, "coast_error_ps": end["coast_error_ps"],
                              "reacquired_by_jump": end["reacquired_by_jump"], "error_after_first_sync_ps": end["error_after_first_sync_ps"],
                              "in_gate_at_end": {det: {str(w): p_in(end["coast_error_ps"], w, math.hypot(j, PULSE_SIGMA_PS)) for w in GATES_PS}
                                                 for det, j in JITTER_PS.items()}})
    return {"assumptions": {"sync_sigma_ps": SYNC_SIGMA_PS, "q_per_ps": Q, "pulse_fwhm_ps": 100.0, "jitter_ps": JITTER_PS, "gates_ps": GATES_PS,
                            "ephemeris_error": EPH_ERR, "jump_gate": f"{GATE_SIGMA}σ and ±{HALF_WINDOW_PS} ps"},
            "geometry": geo, "full_pass": full, "fades": fades}


def main() -> int:
    r = run()
    if "--json" in sys.argv:
        print(json.dumps(r))
        return 0
    g = r["geometry"]
    print(f"Doppler en çok ±{g['max_doppler_ppm']:.2f} ppm, gecikme hızı {g['max_delay_rate_ps_per_s'] / 1e6:.2f} µs/s, "
          f"ivme {g['max_delay_accel_ps_per_s2'] / 1e3:.1f} ns/s²")
    for k, v in r["full_pass"].items():
        print(f"  {k}: rms {v['rms_ps']:.1f} ps, en çok {v['max_ps']:.1f} ps, sıçrama {v['jumps']}")
    for f in r["fades"]:
        print(f"  sönüm t={f['t_fade_s']:+.0f} s {f['duration_s']} s {f['method']}: kıyı hatası {f['coast_error_ps']:.0f} ps, "
              f"sıçrama {f['reacquired_by_jump']}, sonra {f['error_after_first_sync_ps']:.1f} ps")
    return 0


if __name__ == "__main__":
    sys.exit(main())
