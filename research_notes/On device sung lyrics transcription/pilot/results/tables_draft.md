
T1

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I (% of ref) | RTF |
|---|---|---|---|---|---|---|---|
| small_app_vocals_greedy | 10 | 3151 | 45.4% [24.9, 71.9] | 45.9% | 29.9% | 20.5 / 10.5 / 14.4 | 0.19 |
| small_app_mix_greedy | 10 | 3151 | 53.2% [29.7, 85.6] | 52.3% | 42.0% | 17.6 / 13.9 / 21.6 | 0.16 |
| small_app_vocals_greedy+derep | 10 | 3151 | 37.0% [23.7, 50.0] | 37.1% | 29.9% | 14.9 / 15.2 / 6.9 | 0.19 |

T2all

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I (% of ref) | RTF |
|---|---|---|---|---|---|---|---|
| base_app_vocals_greedy | 10 | 3151 | 57.6% [40.7, 78.1] | 57.5% | 56.0% | 29.3 / 6.5 / 21.8 | 0.05 |
| small_app_vocals_greedy | 10 | 3151 | 45.4% [24.9, 71.9] | 45.9% | 29.9% | 20.5 / 10.5 / 14.4 | 0.19 |
| turbo_app_vocals_greedy | 10 | 3151 | 29.2% [19.5, 40.1] | 29.9% | 28.8% | 12.8 / 6.5 / 9.9 | 0.43 |

T3small sub5

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I (% of ref) | RTF |
|---|---|---|---|---|---|---|---|
| small_app_vocals_greedy | 5 | 1444 | 55.4% [15.4, 113.3] | 55.8% | 31.4% | 25.9 / 4.0 / 25.5 | 0.21 |
| small_app_vocals_fallback | 5 | 1444 | 26.5% [13.5, 36.6] | 26.7% | 29.1% | 13.0 / 9.3 / 4.2 | 0.28 |
| small_app_vocals_beam5 | 5 | 1444 | 50.3% [14.2, 93.8] | 52.0% | 24.4% | 23.1 / 2.8 / 24.4 | 0.18 |
| small_app_vocals_prompt_generic | 5 | 1444 | 48.6% [16.2, 82.2] | 50.1% | 27.9% | 21.7 / 5.5 / 21.5 | 0.13 |
| small_fw_vocals_cond1 | 5 | 1444 | 29.4% [21.8, 35.8] | 29.3% | 29.1% | 11.2 / 11.8 / 6.3 | 0.16 |
| small_fw_vocals_cond0 | 5 | 1444 | 26.4% [19.4, 31.7] | 26.5% | 28.5% | 12.5 / 10.3 / 3.5 | 0.19 |
| small_fw_vocals_vad_cond1 | 5 | 1444 | 30.0% [25.2, 33.6] | 30.0% | 32.3% | 13.1 / 13.8 / 3.1 | 0.14 |
| small_app_mix_greedy | 5 | 1444 | 28.1% [20.6, 36.9] | 28.0% | 28.9% | 11.1 / 13.4 / 3.5 | 0.14 |

T3turbo sub5

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I (% of ref) | RTF |
|---|---|---|---|---|---|---|---|
| turbo_app_vocals_greedy | 5 | 1444 | 30.6% [15.1, 51.8] | 31.4% | 27.4% | 10.1 / 5.9 / 14.6 | 0.47 |
| turbo_app_mix_greedy | 5 | 1444 | 21.9% [15.3, 27.7] | 21.6% | 24.0% | 7.8 / 11.2 / 2.8 | 0.26 |
| turbo_fw_vocals_cond1 | 5 | 1444 | 37.5% [25.5, 58.3] | 36.6% | 30.1% | 9.8 / 17.3 / 10.4 | 0.36 |
| turbo_fw_vocals_cond0 | 5 | 1444 | 18.0% [12.5, 21.6] | 18.1% | 18.6% | 6.5 / 10.1 / 1.4 | 0.24 |

T3all10

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I (% of ref) | RTF |
|---|---|---|---|---|---|---|---|
| small_app_vocals_greedy | 10 | 3151 | 45.4% [24.9, 71.9] | 45.9% | 29.9% | 20.5 / 10.5 / 14.4 | 0.19 |
| small_app_vocals_fallback | 10 | 3151 | 37.4% [23.2, 51.6] | 38.1% | 29.4% | 15.7 / 13.0 / 8.8 | 0.25 |
| small_app_vocals_beam5 | 10 | 3151 | 38.8% [22.0, 61.1] | 40.0% | 26.9% | 20.3 / 4.3 / 14.2 | 0.17 |
| small_fw_vocals_cond1 | 10 | 3151 | 28.4% [22.6, 33.1] | 28.3% | 29.4% | 13.4 / 10.0 / 5.0 | 0.22 |
| turbo_app_vocals_greedy | 10 | 3151 | 29.2% [19.5, 40.1] | 29.9% | 28.8% | 12.8 / 6.5 / 9.9 | 0.43 |
| turbo_fw_vocals_cond1 | 10 | 3151 | 47.3% [32.0, 67.7] | 46.8% | 43.9% | 13.1 / 24.5 / 9.6 | 0.38 |
| turbo_fw_vocals_cond0 | 10 | 3151 | 22.9% [16.3, 28.8] | 22.7% | 21.0% | 10.8 / 9.2 / 3.0 | 0.27 |
| parakeet_v2_app_vocals | 10 | 3151 | 26.2% [19.2, 31.5] | 26.4% | 29.5% | 12.0 / 12.7 / 1.4 | 0.06 |
| parakeet_v3_app_vocals | 10 | 3151 | 40.4% [32.3, 49.4] | 40.9% | 45.0% | 15.8 / 23.7 / 0.9 | 0.05 |

Tderep

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I (% of ref) | RTF |
|---|---|---|---|---|---|---|---|
| small_app_vocals_greedy+derep | 10 | 3151 | 37.0% [23.7, 50.0] | 37.1% | 29.9% | 14.9 / 15.2 / 6.9 | 0.19 |
| small_app_vocals_fallback+derep | 10 | 3151 | 32.1% [21.8, 40.4] | 32.4% | 28.3% | 14.6 / 14.4 / 3.0 | 0.25 |
| small_app_vocals_beam5+derep | 10 | 3151 | 27.8% [20.0, 34.5] | 27.9% | 26.9% | 13.7 / 10.8 / 3.3 | 0.17 |
| small_fw_vocals_cond1+derep | 10 | 3151 | 28.2% [22.4, 33.0] | 28.1% | 29.4% | 13.4 / 10.0 / 4.8 | 0.22 |
| small_app_mix_greedy+derep | 10 | 3151 | 42.0% [27.8, 62.8] | 42.4% | 42.0% | 15.5 / 16.2 / 10.4 | 0.16 |
| turbo_app_vocals_greedy+derep | 10 | 3151 | 21.2% [13.7, 27.2] | 21.2% | 20.5% | 10.7 / 8.9 / 1.7 | 0.43 |
| turbo_fw_vocals_cond1+derep | 10 | 3151 | 44.4% [28.2, 65.5] | 44.4% | 31.5% | 9.0 / 28.7 / 6.7 | 0.38 |
| turbo_fw_vocals_cond0+derep | 10 | 3151 | 22.7% [16.2, 28.6] | 22.5% | 20.1% | 10.7 / 9.3 / 2.8 | 0.27 |
| parakeet_v2_app_vocals+derep | 10 | 3151 | 26.2% [19.2, 31.5] | 26.4% | 29.5% | 12.0 / 12.7 / 1.4 | 0.06 |

Trover

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I (% of ref) | RTF |
|---|---|---|---|---|---|---|---|
| rover3_turboD_parakeetv2_smallbeam5D | 10 | 3151 | 21.3% [13.9, 27.1] | 21.3% | 19.9% | 10.4 / 9.6 / 1.3 | - |
| rover3_turboD_parakeetv2_smallfwD | 10 | 3151 | 21.2% [13.8, 27.0] | 21.2% | 20.9% | 10.0 / 10.1 / 1.1 | - |
| rover3_turboFWc0_turboAppD_parakeetv2 | 10 | 3151 | 20.2% [12.7, 26.4] | 20.1% | 20.4% | 9.9 / 8.9 / 1.4 | - |

| small_app_vocals_beam5 vs small_app_vocals_greedy | 10 | 45.4 -> 38.8 | -6.6 [-15.3, +3.0] | 6/10 |
| small_app_vocals_fallback vs small_app_vocals_greedy | 10 | 45.4 -> 37.4 | -7.9 [-39.1, +14.6] | 5/10 |
| small_fw_vocals_cond1 vs small_app_vocals_fallback | 10 | 37.4 -> 28.4 | -9.0 [-22.6, +3.1] | 6/10 |
| small_fw_vocals_cond0 vs small_fw_vocals_cond1 | 5 | 29.4 -> 26.4 | -3.0 [-8.7, +3.4] | 3/5 |
| small_fw_vocals_vad_cond1 vs small_fw_vocals_cond1 | 5 | 29.4 -> 30.0 | +0.6 [-4.9, +7.8] | 2/5 |
| small_app_vocals_prompt_generic vs small_app_vocals_greedy | 5 | 55.4 -> 48.6 | -6.8 [-34.4, +7.0] | 2/5 |
| small_app_mix_greedy vs small_app_vocals_greedy | 10 | 45.4 -> 53.2 | +7.8 [-27.8, +45.4] | 3/10 |
| turbo_app_mix_greedy vs turbo_app_vocals_greedy | 5 | 30.6 -> 21.9 | -8.7 [-26.0, +2.2] | 3/5 |
| turbo_app_vocals_greedy vs small_app_vocals_greedy | 10 | 45.4 -> 29.2 | -16.1 [-37.4, +1.3] | 7/10 |
| turbo_app_vocals_greedy+derep vs turbo_app_vocals_greedy | 10 | 29.2 -> 21.2 | -8.0 [-19.1, +0.0] | 3/10 |
| small_app_vocals_greedy+derep vs small_app_vocals_greedy | 10 | 45.4 -> 37.0 | -8.3 [-24.5, +0.0] | 3/10 |
| rover3_turboFWc0_turboAppD_parakeetv2 vs turbo_app_vocals_greedy+derep | 10 | 21.2 -> 20.2 | -1.0 [-3.9, +1.4] | 6/10 |
| parakeet_v2_app_vocals vs small_app_vocals_greedy | 10 | 45.4 -> 26.2 | -19.2 [-45.1, -2.3] | 7/10 |
| parakeet_v3_app_vocals vs parakeet_v2_app_vocals | 10 | 26.2 -> 40.4 | +14.2 [+7.6, +20.8] | 1/10 |
