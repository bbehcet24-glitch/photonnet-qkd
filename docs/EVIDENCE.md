# Test evidence by commit

Every full `npm test` run since core v5.1 records, at the start of the run, the git commit, whether the working
tree was clean and the SHA-256 of `bb84/photonnet_core.js` (`ci-reports/npm_test_summary.json`; the 📈 SONUÇLAR tab
shows the commit). This file lists the runs behind the v5.1–v6.7 revisions, newest first. Since core v5.3 every run also
records the SHA-256 of each test file and an aggregate (`testFilesSha256`), so "only the tests changed" can be
checked by comparing the core hash and the test-file hash of two runs. The `npm test` and UI runs are local (Linux, Node
22.23.4, Python 3.13.18); the GitHub Actions run is listed in its own section.

## GitHub Actions runs, 10–13 Dec 2026

Read from screenshots of the Actions pages sent by the repository owner on 2026-12-13. Workflow: `production-pipeline.yml`.

| Run | # | Event | Commit | Conclusion | Duration |
|---|---|---|---|---|---|
| — | 134 | workflow_dispatch (seal v1.1.0) | `6f09877` (EVIDENCE for #129–#133) | **success**; Gate 4 sealed tag `v1.1.0` (annotated, `d6981f2` → `6f09877`) and the GitHub Release; Zenodo archived it as [10.5281/zenodo.25154790](https://doi.org/10.5281/zenodo.25154790) (all versions: [10.5281/zenodo.25154789](https://doi.org/10.5281/zenodo.25154789)) | 22 m 47 s |
| — | 133 | push | `507565c` (evidence for `9664310`, seeded phase-buffer test) | **success** | 22 m 30 s |
| — | 132 | push | `d9f3fe1` (evidence for `81eb582`) | **failure** (Gate 5, see below) | 15 m 41 s |
| — | 131 | schedule | — | **success** | 21 m 43 s |
| — | 130 | schedule | — | **success** | 16 m 58 s |
| — | 129 | schedule | — | **success** | 17 m 5 s |

Run #132 (`d9f3fe1`), from the run page (run ID not visible in the screenshots). Gates 1, 2, 3a, 3b (ephemeral), 3c and 3d and
the mock IBM client job passed; 3b (external) and Gate 4 were skipped as configured. Gate 5 (`npm test`) failed with 121/122 after 15.0 min:
`chaos_quantum_phase_buffer_test.js` measured a drift variance of 0.3747 against σ²·T = 0.5 (25.1 % off, tolerance 25 %, 300 trials). The
test drew its randomness from `Math.random`, and the check is a statistical one: locally the 25 % band was crossed in 15 of 4000 repeats.
`9664310` seeds the test and derives the tolerance from the sampling distribution (full-suite run in the Core v6.0 table below); run #133 on `507565c` passed all gates.

## GitHub Actions runs, 23–29 Nov 2026

Read from the public Actions pages of the repository on 2026-11-29 (logged-out view; logs need sign-in, so per-step output was not
read). Workflow: `production-pipeline.yml`. Pushes that arrive while a run is in progress cancel it
(`concurrency: cancel-in-progress: true`); the newer run then covers the cancelled commit.

| Run | # | Event | Commit | Conclusion | Duration |
|---|---|---|---|---|---|
| 46295528785 | 118 | push | `5206493` (core v5.9 + reports) | in progress when read | — |
| 46283837384 | 117 | push | `5237a19` (Micius reproduction) | **success** | 16 m 10 s |
| 46282504613 | 116 | push | `980d6dd` (evidence for core v5.8) | cancelled (superseded by #117; `980d6dd` is an ancestor of `5237a19`) | 14 m 16 s |
| 46263868602 | 115 | push | `f6c40b9` (network planner prototype) | **success** | 18 m 27 s |
| 46260061601 | 114 | push | `4f8eae4` (evidence for core v5.7; core v5.7 itself is `8939607`, pushed with it) | **success** | 17 m 23 s |
| 46259867297 | 113 | schedule | — | cancelled (superseded by #114) | 2 m 32 s |
| 46254687687 | 112 | push | `51a6ae0` (Lim 2014 stress test) | **success** | 21 m 30 s |
| 46250315975 | 111 | push | `c1c8d59` (Lim 2014 reproduction) | **success** | 16 m 48 s |
| 46245375093 | 110 | push | `44c6573` (junit-report, setup-python → Node 24) | **success** | 16 m 35 s |
| 46239918486 | 109 | push | `fd2aa88` | **success** (see the v5.6 UI section) | 16 m 59 s |
| 46210170607 | 108 | workflow_dispatch | — | **success** | 17 m 53 s |
| 46207356658 | 107 | push | `2dac625` (Boaron reproduction wording) | **success** | 22 m 44 s |
| 45172596537 | 98 | push | `236a267` (product title) | **success** | 16 m 32 s |
| 45169091528 | 97 | push | `1054d48` (checkout, setup-node, upload-artifact → Node 24) | **success** | 21 m 50 s |
| 44897487726 | 94 | schedule (2026-11-21) | — | **failure**: `core_v4_session_test.js` (exit 1); fixed by `2ac75d4` (see below) | 17 m 57 s |

Run 110 (`44c6573`): gates 1, 2, 3a (3 m 57 s), 3b ephemeral, 3c, 3d and 5 (`npm test`, 16 m 8 s) green; gate 3b (external) and gate 4
skipped (`gh run watch` on the user's machine). The public run page shows no annotations, in particular no Node.js 20 deprecation
notice, after `44c6573` moved `action-junit-report` and `setup-python` to their Node 24 releases. `download-artifact@v4`, used only by
gate 4, was not exercised in this run. Scheduled runs #95–#106 (22–28 Nov) succeeded; #94 is the only failure on the first page of runs. Its failed-step log (`gh run view 44897487726 --log-failed`, read on the user's machine) shows `✗ core_v4_session_test.js (çıkış 1)` after 222 s. That run is one of the two named in `2ac75d4` (2026-11-23): T1–T5 drew session entropy from `crypto.randomBytes` and compared random outcomes with fixed thresholds (9 of 120 local runs failed); they now use a fixed-seed generator, pass conditions and core unchanged. The same log shows the Node.js 20 deprecation notice for `checkout@v4`, `setup-node@v4`, `setup-python@v5` and `upload-artifact@v4`, which `1054d48` and `44c6573` later moved to Node 24 releases.

## Core v6.7 (`7e9306c`: Cascade's two-way communication) and KME durability

New runner items: `core_v67_two_way_test.js` (5 checks) and `kme_power_loss_test.js` (4 checks). Changed pass conditions in
`hysteresis_band_test.js` and `sla_ceiling_test.js` and the re-measured tables of the entanglement layer: `docs/TEST_CHANGELOG.md`.
`kme_restart_rotation_test.js` gained G13 (keystore scrubbing). The run is on `9779747`, the head of `claude/open-issues`, which also holds
`e6671a7` (layer re-measurement), `da86406` (keystore scrubbing), `6b5eeaa` (power-loss test; durable `--retired-state`) and the soak tool.

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run started (UTC) |
|---|---|---|---|---|---|---|
| `9779747` | core v6.7 + KME durability | clean | `ba4a0d02…19dec7` | `e101ff08…` (130 files) | **132/132** | 2027-01-02 20:38:31 |

## Core v6.6 (`7ad13c8`: efficient Cascade)

New runner item: `core_v66_cascade_test.js` (7 checks). Sessions compared with recorded digests now select the old Cascade
(`ecProtocol: "cascade-1993"`); the digests are unchanged. Other changed conditions: `docs/TEST_CHANGELOG.md`. The branch also contains the
KME journal fixes `14de413` and `68fe020`, merged to `master` in `1ace34e`. `docs/PERFORMANCE_RELIABILITY.md` was not regenerated: its
leakage section describes the Cascade up to v6.5.

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run started (UTC) |
|---|---|---|---|---|---|---|
| `7ad13c8` | core v6.6 | clean | `4d5cf203…466e40` | `e30d1f45…` (128 files) | **130/130** | 2027-01-02 18:02:07 |

## Core v6.5 and KME fixes (`a73c9b3`)

New runner items: `core_v65_click_limit_test.js` (5 checks) and `kme_restart_rotation_test.js` (8 checks). No existing pass condition changed.
Measurements before and after: `docs/PERFORMANCE_RELIABILITY.md`.

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run started (UTC) |
|---|---|---|---|---|---|---|
| `a73c9b3` | core v6.5, KME journal, certificate reload | clean | `35a867b4…417c0c` | `33ccb0eb…` (127 files) | **129/129** | 2026-12-28 23:38:08 |

## Core v6.4 (`84c4c04`: opt-in chained afterpulses)

New runner item: `core_v64_afterpulse_chain_test.js` (9 checks). No existing pass condition changed. Consistency with measured counts:
`docs/AFTERPULSE_CHAIN.md`. The model is off by default, so the other tool reports were not regenerated.

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run started (UTC) |
|---|---|---|---|---|---|---|
| `84c4c04` | core v6.4 | clean | `02ca6cac…4db1fd` | `8e07b6d8…` (125 files) | **127/127** | 2026-12-28 22:33:53 |

## Core v6.3 (`f4e10da`: opt-in detector dead time)

New runner item: `core_v63_dead_time_test.js` (6 checks). No existing pass condition changed. Comparison with published experiments:
`docs/REPRODUCTION_DEAD_TIME.md`. Dead time is off by default, so the tool reports made on v6.2 were not regenerated.

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run started (UTC) |
|---|---|---|---|---|---|---|
| `f4e10da` | core v6.3 | clean | `b2b450d2…c0f022` | `bc692347…` (124 files) | **126/126** | 2026-12-27 14:58:45 |

## Core v6.2 (`34ba598`: leakage estimate from the measured Cascade curve)

New runner item: `core_v62_ec_leak_test.js` (6 checks). Changed pass conditions: `core_v55_channel_test` V1, `qber_abort_policy_test`
Q1 and Q6 (`docs/TEST_CHANGELOG.md`). Details: `bb84/docs/CORE_CHANGELOG.md`.

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run started (UTC) |
|---|---|---|---|---|---|---|
| `34ba598` | core v6.2 | source committed; report files from earlier partial runs were modified | `b2f7f71a…b93ee4` | `4ae45f0f…` (123 files) | **125/125** | 2026-12-27 14:26:58 |

Rerun on v6.2: `test_measured_cora.js`, `repro_blind_rates.js`, `ell_audit.js`, `network_planner.js`. With InGaAs detectors the default
İstanbul–Bağdat route now needs blocks of 2·10⁷ instead of 10⁷ bits (58.7 instead of 29.4 min); with SNSPD detectors its 2·10⁵ is unchanged.

## Core v6.1 (`2cc6ba2`: leakage accounting; KME key size) and `ec4d22a` (reference digest)

`2cc6ba2` subtracts the Cascade parities of every evaluation round from ℓ (up to v6.0 only the last round's) and makes the KME
hand out only keys of the requested size. New runner items: `core_v61_leak_accounting_test.js` (6 checks), `kme_key_size_test.js` (5);
A1, A2, A4 and all five KME checks fail on the previous code. Details: `bb84/docs/CORE_CHANGELOG.md`, `docs/TEST_CHANGELOG.md`.

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run started (UTC) |
|---|---|---|---|---|---|---|
| `ec4d22a` | 452 km reference digest of `core_v58_wavelength_test` re-recorded on v6.1 | clean | `28e9fe0f…2432f6` | `9a3cc4cc…` (122 files) | **124/124** | 2026-12-27 09:18:18 |
| `2cc6ba2` | core v6.1 + KME key size | clean | `28e9fe0f…2432f6` | — | 123/124: `core_v58_wavelength_test` W1 (old digest recorded the overstated ℓ) | 2026-12-27 |

Not yet rerun on v6.1: `ell_audit.js`, `repro_boaron2018.js`, `repro_micius2017.js`, `repro_lim2014.js`, `network_planner.js`,
`leo_stress_matrix.js`; their committed reports are from v6.0 or earlier.

## Core v6.0 (`a469678`: free-space gate and blackout; `27c7fac`: HAL ephemeris feed-forward; `9a9c570`: KME key lifetime; `ce21057`: KME live feeding; `0a24fdb`: retired-ID bound; `f880e90`/`81eb582`: public-data anchors and third-party interop)

`a469678` adds an opt-in detection gate and an opt-in blackout of faded rounds to the free-space hop; without them the core is
bit-identical to v5.9 (`core_v60_freespace_gate_test` G1, digests recorded on v5.9). `27c7fac` (HAL) and `9a9c570` (KME) do not touch
the core. They follow the LEO stress matrix (`5cae035`, docs/LEO_STRESS_MATRIX.md). Protocol fingerprint `e1611f14…812cac` →
`75d6dfcb…4af74b`; core file `66d3fc03…027c73` → `99fdfbb1…b488ef`.

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `9664310` | `chaos_quantum_phase_buffer_test.js` seeded (core `mulberry32`, root seed fixed, `QPB_SEED` override); variance check 3000 trials, 5σ band (±12.9 %); tests only | clean | `99fdfbb1…b488ef` | `d53ed69a…` (120 files) | **122/122** | 2026-12-13 11:14:37 → 11:31:47 |
| `81eb582` | third-party ETSI 014 interop + SGP4 anchor; `dec_keys` 401 for any caller but the named slave; test PKI `keyUsage`; `kme_live_feed_test.js` 6 checks | clean | `99fdfbb1…b488ef` | `ba86f1c7…` (120 files) | **122/122** | 2026-12-12 23:50:08 → 00:08:01 |
| `0a24fdb` | KME retired-`key_ID` bound (lifetime pruning, cap + import watermark, restart state); new runner item `kme_retired_bound_test.js` (5 checks) | clean | `99fdfbb1…b488ef` | `66eb677e…` (120 files) | **122/122** | 2026-12-12 22:49:13 → 23:08:17 |
| `ce21057` | KME live feeding (capacity, atomic import, replay guard, session bridge); new runner item `kme_live_feed_test.js` (4 checks); `buffer_starvation_test.js` gains a live-feeding phase | clean | `99fdfbb1…b488ef` | `b0eae9fd…` (119 files) | **121/121** | 2026-12-12 21:44:57 → 22:03:01 |
| `a469678` | core v6.0 + HAL feed-forward + KME key lifetime; new runner items `core_v60_freespace_gate_test.js` (6 checks), `kme_key_age_test.js` (4), `hal/test_leo_holdover.py` (5) | clean | `99fdfbb1…b488ef` | `0b919b22…` (118 files) | **120/120** | 2026-12-12 20:55:47 → 21:14:31 |

### UI scenarios and tools on the `a469678` build (Playwright, Chromium)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ui_advanced_channel.js` | 4/4; A3 IST→ADA decoy + 0.17 dB/km delivered (ℓ 2173, φ_Z ≤ 12.9 %, 8.4 s) |
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 118); S1 spec band observation: inside (1.31 % / 1.40 %) |
| `bb84/tools/ui_abort_drill.js` | all checks |
| `bb84/tools/leo_stress_matrix.js` | 5/5 integrity checks; C2 now holds with the v6.0 options (60 s cloud from 15°: QBER_LIMIT without options, delivered with blackout or a 1 ns gate) |
| `repro_micius2017.js`, `network_planner.js`, `repro_lim2014.js`, `repro_boaron2018.js` | rerun on v6.0: results identical to the committed reports apart from timestamps and wall-clock fields (not recommitted) |
| `ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 718/718 checks in 88 reports |
| `interop_thirdparty.py` on `81eb582` (qkdsec `d3edfc2117`, etsi-qkd-014-client `66674cbe3d`) | 4/4; doctor: 8 pass, 1 warn (404 not in V1.1.1), 1 fail (round trip with the master's certificate, refused with 401 per §5.4) |
| `anchor_public_data.js --sgp4` (python-sgp4 `8e234f81a9`) | 4/4 checks; A1/A1b hold (Doppler error ≤ 0.35 ppm), A2 within ×2.2, A3 fails on the safe side (no aperture averaging), A4 between bounds |

## Core v5.9 (`db8d79a`: satellite downlink options; `b16a0b0`: Micius rerun; `bb41078`: planner certificate)

`db8d79a` adds opt-in angular pointing and seeing-limited receiver coupling to `SatelliteDownlinkChannel` and a slant-path Fried
parameter; without the new options the downlink and a hybrid session are bit-identical to v5.8 (`core_v59_satellite_test` T1).
`b16a0b0` and `bb41078` change only tools and reports. Protocol fingerprint `62ca682b…374794` → `e1611f14…812cac`; core file
`4970cfde…5f98d1` → `66d3fc03…027c73`.

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `bb41078` | core v5.9 + Micius rerun + planner; new runner item `core_v59_satellite_test.js` (6 checks) | clean | `66d3fc03…027c73` | `6a1aee83…607c3a` (115 files) | **117/117** | 2026-11-29 16:35:27 → 16:54:23 |

### UI scenarios and tools on the `bb41078` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ui_advanced_channel.js` | 4/4; A3 IST→ADA decoy + 0.17 dB/km delivered (ℓ 1935, φ_Z ≤ 12.8 %, 8.7 s) |
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 124); S1 spec band observation: outside (1.65 % / 1.52 %) |
| `bb84/tools/ui_abort_drill.js` | all checks |
| `ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 698/698 checks in 84 reports |

## Core v5.8 (`f36d960`: link wavelength in the session; `f163303`: hop rule, UI only; `0ae2069`: planner)

`f36d960` adds `routeHopChannels`: each link's wavelength reaches the session (all-1550 nm routes bit-identical to v5.7,
`core_v58_wavelength_test` W1). `f163303` splits every route into hops of at most 60 km (UI only; protocol fingerprint unchanged).
`0ae2069` changes only the planner tool. Protocol fingerprint `f2fed409…f48efc` → `62ca682b…374794`; core file `d141cef6…534d19` →
`b5fd9cf5…3231ab` (`f36d960`) → `4970cfde…5f98d1` (`f163303`).

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `0ae2069` | core v5.8 + hop rule + planner; new runner item `core_v58_wavelength_test.js` (6 checks) | clean | `4970cfde…5f98d1` | `4c851a06…f9537d` (114 files) | **116/116** | 2026-11-29 13:16:42 → 13:37:05 |

### UI scenarios and tools on the `0ae2069` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ui_advanced_channel.js` | 4/4; A3 now IST→ADA (all 1550 nm): decoy + 0.17 dB/km delivered (ℓ 652, φ_Z ≤ 12.9 %, 9.4 s) |
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S3 terrestrial now IST→ADA (InGaAs delivered, ℓ 113); S6 ZAG→LJU with InGaAs → KEY_BUDGET; S1 spec band observation: outside (1.61 % / 1.49 %) |
| `bb84/tools/ui_abort_drill.js` | all checks; U5 ZAG→LJU with InGaAs → KEY_BUDGET (3/3 hops) |
| `ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 687/687 checks in 82 reports |

Why S3, A3, S6 and U5 changed: with v5.8 the default IST→BAG route's last 10 hops cross the 1310 nm GAZ–BAG link, where InGaAs
and the drawer's decoy budget no longer collect a key (fail-closed `KEY_BUDGET`, not a false alarm); with the new hop rule
ZAG→LJU (147 km, 1310 nm) runs as 3 × 49 km and delivers with SNSPDs. The criteria did not change; the routes or the detector
were chosen so that each check still tests what it was written for.

## Core v5.7 (`8939607`: class-independent afterpulses in the decoy sampler)

The Lim 2014 stress test (`docs/LIM2014_STRESS.md`) showed that the v5.6 decoy sampler drew afterpulses in proportion to the
click probability of the pulse's own intensity class, which breaks the decoy assumption. v5.7 draws them class-independently.
Protocol fingerprint `781b591b…be8227` → `f2fed409…f48efc`, core file `6596a516…841d3c` → `d141cef6…534d19`. With
`afterpulseProb` = 0 (the default) and outside the decoy path the session is bit-identical to v5.6 (`core_v57_afterpulse_test` A1).

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `8939607` | core v5.7; new runner item `core_v57_afterpulse_test.js` (5 checks); pinned tests moved to the new core hash | clean | `d141cef6…534d19` | `e9d718fe…25db4a` (113 files) | **114/115** | 2026-11-29 11:31:19 → 11:52:08 |
| (`8939607` content, before commit) | same files, uncommitted | dirty | `d141cef6…534d19` | — | **115/115** | 2026-11-29, 21.3 min |

The one failure in the clean run is a timing check in `state_poisoning_drill.js` ("old KME dec cost O(n)"): it requires the
old store's decryption time to grow at least 0.4× as fast as the store (60× store → ≥ 24×); under the parallel test load it
measured 22.2×. The drill does not use the core's decoy sampler, it passed in the pre-commit run, and it passed 3 of 3 times
when run alone on the same tree. The check is load-sensitive; it was not changed. `docs/TEST_INVENTORY.md` shows this run as it was.

### UI scenarios and tools on the `8939607` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ui_advanced_channel.js` | 4/4; decoy + 0.17 dB/km on the default 31-hop route delivered (ℓ 2111, φ_Z ≤ 13.0 %, 15.6 s) |
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 121); S1 spec band observation: inside (1.47 % / 1.46 %) |
| `bb84/tools/ui_abort_drill.js` | 9/9 |
| `ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 676/676 checks in 80 reports |

## Core v5.6, UI only (`4f13425`: advanced channel drawer, readable criteria cards, active route focus)

The v5.5/v5.6 session options can now be set from the UI (top bar → "GELİŞMİŞ KANAL"). The protocol fingerprint is
unchanged (`781b591b…be8227`); the core file hash moved `4ebd3330…ea769a` → `6596a516…841d3c` because the core is extracted
from the UI source.

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `4f13425` | UI drawer, criteria cards, map focus; pinned tests moved to the new core hash | clean | `6596a516…841d3c` | `df59b0ba…c6f3ce` (112 files) | **114/114** | 2026-11-29 01:42:37 → 02:03:51 |

### UI scenarios and tools on the `4f13425` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ui_advanced_channel.js` (new) | 4/4; decoy + 0.17 dB/km on the default 31-hop route delivered (ℓ 2017, φ_Z ≤ 13.0 %, 14.5 s); default send passes no option |
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 121); S1 spec band observation: outside (1.53 % / 1.41 %) |
| `bb84/tools/ui_abort_drill.js` | 9/9 |
| `ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 665/665 checks in 77 reports |

### GitHub Actions

| Run | Event | Commit | Conclusion |
|---|---|---|---|
| 46239918486 | push | `fd2aa88` | **success**: gates 1, 2, 3a (3 m 44 s), 3b ephemeral, 3c, 3d, 5 (`npm test`, 16 m 28 s) and Mock IBM Client green; gate 3b (external) and gate 4 skipped (they run only on `workflow_dispatch`) |

`fd2aa88` contains every change since `0aaefda` (Boaron reproduction, core v5.5, core v5.6, the v5.6 UI change). The run of
`2dac625` was not seen here. Node 20 deprecation notices remain only for `mikepenz/action-junit-report@v4` and
`actions/setup-python@v5`; `checkout`, `setup-node` and `upload-artifact` run on their Node 24 releases (`1054d48`). The
result was read from `gh run watch` on the user's machine (no API access here).

## Core v5.6 (`dbd3b24`: decoy states in the session, finite-size phase-error bound after Lim et al. 2014)

All new options are opt-in. `core_v56_decoy_test` D1 checks that without `opts.source` the session is bit-identical to v5.5;
`core_v55_channel_test` V1 still checks the v5.4 default path.

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `dbd3b24` | core v5.6; new runner item `core_v56_decoy_test.js` (7 checks) | clean | `4ebd3330…ea769a` | `db85c383…5f61a2` (112 files) | **114/114** | 2026-11-29 00:06:05 → 00:22:34 |

### UI scenarios and tools on the `dbd3b24` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 135); S1 spec band observation: outside (1.55 % / 1.59 %) |
| `bb84/tools/ui_abort_drill.js` | 9/9 |
| `ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 660/660 checks in 76 reports |

## Core v5.5 (`be44dcd`: per-link fiber attenuation, event-level long-distance mode, timing-error and afterpulse terms)

All new options are opt-in. `core_v55_channel_test` V1 checks that without them eight seeded sessions are bit-identical to
the v5.4 core (`ee56074`).

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `be44dcd` | core v5.5; new runner item `core_v55_channel_test.js` (8 checks) | clean | `00c03aec…a4b8b1` | `03c911a3…2414fb` (111 files) | **113/113** | 2026-11-28 23:06:51 → 23:23:08 |

### UI scenarios and tools on the `be44dcd` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 127); S1 spec band observation: outside (1.51 % / 1.57 %) |
| `bb84/tools/ui_abort_drill.js` | 9/9 |
| `ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 653/653 checks in 75 reports |

## Core v5.4, UI only (`ee56074`: the in-app header matches the product name)

The header text changed from "QUANTUM OPTICAL NETWORK" to "QKD NETWORK SIMULATOR · ETSI-014 KEY MANAGEMENT". The core
is extracted from the UI source, so its file hash changed (`4f664688…492b39` → `13b8bd0c…75316c`); the protocol
fingerprint is unchanged (`6b874b6c…197cfc`), so the version name stays v5.4 (`bb84/docs/CORE_CHANGELOG.md`).

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `ee56074` | UI header text; pinned tests moved to the new core hash | clean | `13b8bd0c…75316c` | `2e2d832a…4d01e4` (110 files) | **112/112** | 2026-11-23 20:01:28 → 20:17:27 |

### UI scenarios and tools on the `ee56074` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 128); S1 spec band observation: outside (1.50 % / 1.62 %) |
| `bb84/tools/ui_abort_drill.js` | 9/9 |
| Header | "QKD NETWORK SIMULATOR · ETSI-014 KEY MANAGEMENT v8.0 · ÇEKİRDEK v5.4" (`docs/screenshots/01_network_transmit.png`) |
| `ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 641/641 checks in 73 reports |

### GitHub Actions

`1054d48` and `236a267`: see "GitHub Actions runs, 23–29 Nov 2026" above (both success). A push run for `ee56074` does
not appear on the first page of runs; its evidence commit `676defe` ran as #100 (success, 16 m 40 s).

## Core v5.4 (reviewer, after v5.3: encrypt-then-MAC, ε of the MAC, inventory arithmetic)

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `7218829` | core v5.4: delivery stage (OTP ciphertext + relays) authenticated hop by hop; MAC forgery bound in ε | clean | `4f664688…492b39` | `cdee455f…868649` (110 files) | **112/112** | 2026-11-20 13:47:00 → 14:06:04 |

### UI scenarios and tools on the `7218829` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 139); S1 spec band observation: outside (1.46 % / 1.59 %) |
| `bb84/tools/ui_abort_drill.js` | 9/9 |
| Security criteria panel | "31/31 atlama · 93 etiket doğrulandı"; ℓ row "ε uçtan uca ≤ 2.0e-10 (kimlik doğrulama dahil)" (`docs/screenshots/06_results.png`) |
| `ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 641/641 checks in 73 reports |

### GitHub Actions

| Run | Event | Commit | Conclusion |
|---|---|---|---|
| 44752188129 | push | `8e98b59` | failure: `core_v4_session_test` T5 (gate 5) |
| 44897487726 | schedule | `8e98b59` | failure: `core_v4_session_test` (gate 5) |
| 45017457898 | schedule | `8e98b59` | success |
| 45150371635 | push | `2ac75d4` | **success**; gate 3b (external) and gate 4 skipped (they run only on `workflow_dispatch`) |

The two failures were sampling against fixed thresholds in T1–T5, not a code fault (`docs/TEST_CHANGELOG.md`).
`2ac75d4` differs from `8e98b59` only in `bb84/core_v4_session_test.js` (T1–T5 seeded) and that changelog row; the
core is unchanged. Run 45150371635 is the CI result for the newest pushed commit. The result was read from
`gh run watch` on the user's machine (no API access here).

## Core v5.3 (reviewer rubric: authentication, key lifecycle, evidence chain)

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Test files SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|---|
| `2325e7a` | core v5.3: Wegman–Carter authentication in the session, KME zeroization + half-open TTL | clean | `f8c93cbb…f0008f` | `5b35dd45…abd163` (110 files) | **112/112** | 2026-11-20 11:47:04 → 12:04:17 |

### Which core each v5.2 run tested

`git show <commit>:bb84/photonnet_core.js | sha256sum` for every v5.2 commit gives the same core: `3d615e2`, `24d010d`,
`e8fb0e7` and `400a907` all have `6a5effd3…e91c6b`. `git diff --stat 3d615e2 24d010d` lists only
`bb84/k3_qber_validation_test.js`, `bb84/tools/test_inventory.js` and `hal/test_qrng_health_tests.py`, so the
110/110 run on `24d010d` tested the same core as the 108/110 run on `3d615e2`. Test-file hashes were not recorded
before v5.3; from `2325e7a` on they are.

### UI scenarios and tools on the `2325e7a` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 113); S1 spec band observation: outside (1.53 % / 1.47 %) |
| `bb84/tools/ui_abort_drill.js` | 9/9 |
| Security criteria panel | "Klasik kanal kimlik doğrulaması (Wegman–Carter, iki yön) — 31/31 atlama · 62 etiket doğrulandı" (`docs/screenshots/06_results.png`) |
| `bb84/tools/ell_audit.js`, `test_inventory.js`, `capture_screenshots.js` | regenerated; 641/641 checks in 73 reports |

Test pass-condition changes and their reasons: [`docs/TEST_CHANGELOG.md`](TEST_CHANGELOG.md).

### GitHub Actions on `400a907`

Not seen (superseded: `432d84f` contains it).

## Core v5.2 (referee report 2)

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|
| `24d010d` | core v5.2 + test fixes, final code | clean | `6a5effd3…e91c6b` | **110/110** | 2026-11-17 21:07:37 → 21:28:09 |
| `3d615e2` | core v5.2, first commit | clean | `6a5effd3…e91c6b` | 108/110 — `k3_qber_validation_test`, `hal/test_qrng_health_tests.py` failed (see below) | 2026-11-17, ≈ 21 min |
| `603cb1d` | core v5.2 before the budget-end fix (amended, never pushed) | clean | `4af9ec35…af2199` | 110/110; the UI scenario then failed S2 at t = −60 s (see below) | 2026-11-17 20:12:28 → 20:33:13 |

`603cb1d` → `3d615e2`: with ε split over 32 hops, the t = −60 s satellite hop of the hybrid session sometimes ended
in `KEY_BUDGET` (TS-HYBRID-QKD-04 S2 failed; 3 of 3 probe sessions). The doubling target left the last part of the
pulse budget unevaluated. `3d615e2` evaluates every unfinished hop once more with all its bits when the budget runs
out; 16 of 16 probe sessions then delivered, 4 of them through that final evaluation. `603cb1d` was amended into
`3d615e2` before any push.

`3d615e2` → `24d010d`: both failures were test-design faults, not code faults. K3 required the 95 % CI of the mean z
to contain 0, which fails 5 % of runs of a correct model (that run: mean z +0.30, CI 0.04…0.56, KS p 0.007); 1,500
single-hop first evaluations give mean z 0.02 ± 0.03, so the model is unbiased. K3 now uses a fixed-seed generator
(seed 20261117, chosen once) and 3σ gates, with the 95 % CI reported. The QRNG health check "good source passes"
used `os.urandom`; the repetition-count test's α = 2⁻²⁰ per sample gives ≈ 0.2 % false alarms on 4,096 bits
(measured 3 of 2,000). It now uses a fixed-seed stream.

What `24d010d` counts is reconciled in [`docs/TEST_INVENTORY.md`](TEST_INVENTORY.md): 110 runner items, 630/630
checks in 71 reports, 91 report files; the 19 ETSI-014/mTLS tests of CI gate 3b are outside `npm test`.

### GitHub Actions (`production-pipeline.yml`, push of `e8fb0e7`)

Read from a screenshot of the run page (no GitHub API access here).

| Job | Result |
|---|---|
| Kapı 1, 2, 3a, 3b (ephemeral), 3c, 3d, Mock IBM client | passed |
| Kapı 3b (external, real certificates), Kapı 4 (milestone seal) | skipped: manual `workflow_dispatch` only |
| Kapı 5 — `npm test` | **failed, 109/110** (20.9 min): `core_v4_session_test` T6 |

T6 required the InGaAs sessions on the 31-hop default route to finish *below* the 4,194,304-pulse budget. Since v5.2
splits ε across hops, about 1 InGaAs session in 20 delivers at the budget end, through the final evaluation added
in `3d615e2` (20 local sessions: 20 delivered, 1 at the budget end; before that evaluation existed such a session
would have ended in `KEY_BUDGET`). The CI run hit one of those (6/6 delivered, max 4,194,304). The gate now asks for
all sessions delivered, no session above the budget and a median below 90 % of it, and reports how many delivered at
the budget end. Test-only change; `core_v4_session_test` re-run locally 7/7 (median 3,162,112 pulses, 0 at the budget
end). `protocol_fingerprint_test` passed in CI with full git history, so the version ↔ commit table check ran there.

### UI scenarios and tools on the `24d010d` build (Playwright, Chromium 153)

| Scenario / tool | Result |
|---|---|
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S2 at t = −60 s delivered (ℓ 114); S1 spec band observation: inside (1.50 % / 1.33 %) |
| `bb84/tools/ui_abort_drill.js` | 9/9 |
| `bb84/tools/ell_audit.js` | terms sum to the core's ℓ in every row → [`docs/ELL_AUDIT.md`](ELL_AUDIT.md) |
| `bb84/tools/capture_screenshots.js` | `docs/screenshots/*.png` regenerated |

The report files committed after `24d010d` are the outputs of these runs; the commit that adds them changes no code.

## Core v5.1 (referee report 1)

### Full suite (`npm test`)

| Commit | What it is | Tree | Core SHA-256 | Result | Run (UTC) |
|---|---|---|---|---|---|
| `9a07e62` | core v5.1, final code | clean | `11bf0015…651f79` | **105/105** | 2026-11-17 18:14:55 → 18:33:35 |
| `6aa3efe` | core v5.1, first commit | clean | `905987d7…9650e4` | 104/105 — `ldpc_async_offload_test` failed (see below) | 2026-11-17, 18.8 min |
| `f391152` | core v5 as pushed to GitHub | clean worktree | `528321cb…130cc1` | **104/104** | 2026-11-17, ends 17:52:41 |

The `f391152` run used a fresh `git worktree` of that commit, so it tests exactly what is on GitHub. Its runner
predates the commit-recording change, so the commit comes from the worktree, not from the summary file.

`6aa3efe` → `9a07e62`: `ldpc_async_offload_test` checks that the synchronous and the worker-offloaded key-pool
block finalisation give bit-identical results. After v5.1 drew the parameter-estimation subset and the Toeplitz
seed from the CSPRNG, the two paths drew different randomness. `9a07e62` makes the pool's random source injectable
(`KeyPoolBuffer.randomSource`, default CSPRNG), moves the offload layer to it, and gives both compared instances the
same seeded source in the test.

### UI scenarios on the `9a07e62` build (Playwright, Chromium 153)

| Scenario | Result |
|---|---|
| `bb84/tools/ts_hybrid_qkd_04.js` | 17/17; S1 spec band (1.17–1.50 %) recorded as an observation: inside (1.39 % / 1.33 %) |
| `bb84/tools/ui_abort_drill.js` | 9/9 |

Reports: `bb84/reports/ts_hybrid_qkd_04.json`, `bb84/reports/ui_abort_drill.json`. The report files committed after
`9a07e62` are the outputs of these runs; the commit that adds them changes no code.

### GitHub Actions (`production-pipeline.yml`, push of `0611390`)

Read from a screenshot of the run page; this environment has no GitHub API access, so the run number is not recorded.

| Job | Result |
|---|---|
| Kapı 1 — CA private key leak protection | passed |
| Kapı 2 — `extract_core.js` sync check | passed |
| Kapı 3a — mTLS/KME certificate rotation and revocation scenarios (S1–S6) | passed |
| Kapı 3b — IBM integration test (ephemeral PKI) | passed |
| Kapı 3b — IBM integration test (external, real certificates) | skipped: runs only on manual `workflow_dispatch` with `kme_mode: external` |
| Kapı 3c — software HSM (SoftHSM2) + Node-PKCS11 bridge | passed |
| Kapı 5 — all self-tests (`npm test`: JS + Python HAL) | passed |
| Kapı 3d — production build: demo/bypass code removed | passed |
| Kapı 4 — production milestone seal | skipped: runs only on manual `workflow_dispatch` with `seal_production_milestone: true` |
| Mock IBM client — ETSI 014 / mTLS results | passed |

`0611390` changes no code relative to `9a07e62`, so this run covers the v5.1 code.
