# BASTION 30-day Balance Sim — Report v0.3

v0.3: absolute КБЖУ bridge (DT 2000/120/70/220) + week-1 forge readout. Core bands/anomaly rules unchanged from v0.2.

## Absolute DT ↔ day %

- DT: kcal **2000** / prot **120g** / fat **70g** / carb **220g**
- Ideal Godot day (завтрак+обед+перекус): 1350 kcal, B85 / Ж37 / У142 → protein **71%** DT
- Alloy/day (meal-sum Godot): **22.67**; day-band model: **22.67**

## Week-1 forge (GDD costs)

| Upgrade | Cost | Days @ ideal meal-sum |
| --- | --- | --- |
| HQ2 | 120 | 5.29 |
| Fabricator | 15 | 0.66 |
| Foundry | 40 | 1.76 |
| HQ3 | 200 | 8.82 |

Week-1 pacing (HQ2 ≤7d, HQ3 ≤14d): **PASS**

Note: Godot per-meal скверна uses soft `max(0, fat_g-18)*2`; day Survival/Outbreak still uses OQ-01 `CorruptionIn = max(0, fat_g/fat_t - 1)*100`.

## Summary table (30d archetypes)

| Archetype | Survived | Failed | Anomalies | Caravan lock days | Streak | Threat | Shield | Alloy | Build | Purifier XP | Byproduct | Honesty meta |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ideal | 30 | 0 | 0 | 0 | 30 | 0 | 100.0 | 480.0 | 1200.0 | 32.0 | 20.0 | 52.0 |
| messy | 22 | 8 | 0 | 0 | 1 | 5 | 42.0 | 480.0 | 1120.0 | 176.0 | 110.0 | 286.0 |
| cheating | 30 | 0 | 9 | 26 | 30 | 4 | 68.0 | 480.0 | 928.0 | 0.0 | 0.0 | 0.0 |

## Delta vs v0.1 (unchanged loop vs v0.2)

| Archetype | Build v0.1 → now | Purifier | Shield | Alloy |
| --- | --- | --- | --- | --- |
| ideal | 1200.0 → 1200.0 | 32.0 → 32.0 | 100.0 → 100.0 | 400.0 → 480.0 |
| messy | 1120.0 → 1120.0 | 176.0 → 176.0 | 42.0 → 42.0 | 400.0 → 480.0 |
| cheating | 1200.0 → 928.0 | 0.0 → 0.0 | 99.0 → 68.0 | 400.0 → 480.0 |

## Success criteria
- Cheating build / messy build = **0.83** (target ≤ 0.85): PASS
- Honesty meta messy > cheating: **286.0 > 0.0** → PASS
- Week-1 forge pacing: **PASS**
- Overall (honesty/build OR week1): **PASS**

## Readouts

- Ideal build 1200.0, alloy 480.0 / cap 480.0.
- Messy fails 8/30; honesty meta 286.0.
- Cheating anomalies 9; caravan locked days 26; shield 68.0.

## Slice patch recommendation
- Raise Godot proto upgrade costs to GDD week-1 (HQ2 **120**, Fab **15**, Foundry **40**, HQ3 **200**) — absolute income supports it.
- Keep AlloyYield 32 / DT as above.
- Next: optional day-band CorruptionIn at Night Resolve (replace per-meal soft only for resolve).
