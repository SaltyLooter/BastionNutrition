# BASTION 30-day Balance Sim — Report v0.2

Patch vs v0.1: Anomaly −10 shield + build×0.60 / 24h; trust gate 2 anomalies / 7d; AlloyYield 32; soft cap 15×.

## Summary table

| Archetype | Survived | Failed | Anomalies | Caravan lock days | Streak | Threat | Shield | Alloy | Build | Purifier XP | Byproduct | Honesty meta |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ideal | 30 | 0 | 0 | 0 | 30 | 0 | 100.0 | 480.0 | 1200.0 | 32.0 | 20.0 | 52.0 |
| messy | 22 | 8 | 0 | 0 | 1 | 5 | 42.0 | 480.0 | 1120.0 | 176.0 | 110.0 | 286.0 |
| cheating | 30 | 0 | 9 | 26 | 30 | 4 | 68.0 | 480.0 | 928.0 | 0.0 | 0.0 | 0.0 |

## Delta vs v0.1

| Archetype | Build v0.1 → v0.2 | Purifier v0.1 → v0.2 | Shield v0.1 → v0.2 | Alloy v0.1 → v0.2 |
| --- | --- | --- | --- | --- |
| ideal | 1200.0 → 1200.0 | 32.0 → 32.0 | 100.0 → 100.0 | 400.0 → 480.0 |
| messy | 1120.0 → 1120.0 | 176.0 → 176.0 | 42.0 → 42.0 | 400.0 → 480.0 |
| cheating | 1200.0 → 928.0 | 0.0 → 0.0 | 99.0 → 68.0 | 400.0 → 480.0 |

## Success criteria
- Cheating build / messy build = **0.83** (target ≤ 0.85): PASS
- Honesty meta (purifier+byproduct) messy > cheating: **286.0 > 0.0** → PASS
- Overall pass (either): **PASS**

## Readouts

- Ideal build 1200.0, alloy 480.0 / cap 480.0.
- Messy fails 8/30; honesty meta 286.0.
- Cheating anomalies 9; caravan locked days 26; shield 68.0.

## Next flags (if needed)
1. If cheating/messy build still >0.85 and playtest feels wrong → anomaly build mult 0.60 or +damaged building on anomaly.
2. If messy fails >10 → soften stall Friday coupling.
3. Wire Stabilized Byproduct into clan wonder contrib in meta sim pass.
