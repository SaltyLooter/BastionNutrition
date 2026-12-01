#!/usr/bin/env python3
"""BASTION 30-day balance simulation (v0.3 absolute КБЖУ bridge).

v0.3 changes vs v0.2:
  - Absolute daily targets (DT) matching Godot slice: 2000/120/70/220
  - DayIntake still stores % of DT (same band model); absolute meals → % via abs_to_pct
  - Week-1 forge readout vs GDD upgrade costs (HQ2 120 / Fab 15 / Foundry 40 / HQ3 200)
  - Documents per-meal skverna soft-cap (Godot) vs day-band CorruptionIn (OQ-01)

v0.2 retained: anomaly −10/×0.60, trust 2/7d, AlloyYield 32, soft cap 15×

Archetypes: ideal / messy / cheating
Outputs under balance/out/ (CSV + REPORT.md + summary.json)
"""

from __future__ import annotations

import csv
import json
from dataclasses import dataclass, asdict
from pathlib import Path

SIM_VERSION = "0.3"

# --- Absolute daily targets (Godot slice / GDD bridge) ---
KCAL_T = 2000.0
PROT_T = 120.0
FAT_T = 70.0
CARB_T = 220.0

# --- Economy constants (OQ-01 locked model; yields patched in v0.2) ---
CORE_CAPACITY = 100.0
ALLOY_YIELD = 32.0  # was 40.0 in v0.1
LOGISTICS_YIELD = 100.0
HQ_BONUS = 0.0

# Week-1 GDD sinks (absolute alloy)
WEEK1_COSTS = {"hq2": 120, "fabricator": 15, "foundry": 40, "hq3": 200}

FAT_SAFE = 1.00
FAT_CONTAMINATED = 1.30
FAT_HEAVY = 1.60  # Outbreak > 1.60

KCAL_SURVIVE_LO = 0.85
KCAL_SURVIVE_HI = 1.25
CARB_STALL = 0.70
CARB_SWEET_LO = 0.85
CARB_SWEET_HI = 1.15

SHIELD_COST_PER_DAY = 70.0
UPKEEP_ENERGY = 10.0
UPKEEP_LOGISTICS = 15.0
BUILD_LOGISTICS_PER_DAY = 40.0

ENERGY_SOFT_CAP_MULT = 3.0
ALLOY_SOFT_CAP_MULT = 15.0  # was 10.0 in v0.1
LOGISTICS_SOFT_CAP_MULT = 2.0

# v0.2 anomaly / trust
ANOMALY_SHIELD_HIT = 10.0
ANOMALY_BUILD_MULT = 0.60  # v0.2 final: bring cheating/messy build ≤0.85
ANOMALY_TRUST_WINDOW = 7
ANOMALY_TRUST_THRESHOLD = 2  # 2/7d locks caravans for weekly lie pattern

# v0.1 baseline (for report delta)
V01_BASELINE = {
    "ideal": {"survived_days": 30, "failed_days": 0, "final_build_progress": 1200.0, "final_purifier_xp": 32.0, "final_alloy": 400.0, "final_shield": 100.0, "anomalies": 0},
    "messy": {"survived_days": 22, "failed_days": 8, "final_build_progress": 1120.0, "final_purifier_xp": 176.0, "final_alloy": 400.0, "final_shield": 42.0, "anomalies": 0},
    "cheating": {"survived_days": 30, "failed_days": 0, "final_build_progress": 1200.0, "final_purifier_xp": 0.0, "final_alloy": 400.0, "final_shield": 99.0, "anomalies": 9},
}

OUT_DIR = Path(__file__).resolve().parent / "out"


@dataclass
class DayIntake:
    kcal_pct: float
    protein_pct: float
    fat_pct: float
    carb_pct: float
    logged_honest: bool = True
    note: str = ""


@dataclass
class DayResult:
    day: int
    archetype: str
    kcal_pct: float
    protein_pct: float
    fat_pct: float
    carb_pct: float
    honest: bool
    energy_gain: float
    alloy_gain: float
    corruption_in: float
    logistics_in: float
    logistics_eff: float
    fat_band: str
    carb_band: str
    survived: bool
    perfect: bool
    outbreak: bool
    anomaly: bool
    caravan_locked: bool
    build_mult: float
    energy_bank: float
    alloy_bank: float
    logistics_bank: float
    contamination_queue: float
    threat: int
    streak: int
    shield_integrity: float
    buildings_damaged: int
    build_progress: float
    purifier_xp: float
    byproduct_value: float
    note: str


@dataclass
class RunState:
    energy: float = 50.0
    alloy: float = 0.0
    logistics: float = 40.0
    contamination_queue: float = 0.0
    threat: int = 0
    streak: int = 0
    shield: float = 100.0
    damaged: int = 0
    build_progress: float = 0.0
    purifier_xp: float = 0.0
    byproduct_value: float = 0.0
    grace_buffer: int = 0
    build_penalty_turns: int = 0
    anomaly_days: list = None  # type: ignore[assignment]
    caravan_locked: bool = False
    caravan_locked_days: int = 0
    days_survived: int = 0
    days_failed: int = 0
    outbreaks: int = 0
    anomalies: int = 0
    perfect_days: int = 0

    def __post_init__(self) -> None:
        if self.anomaly_days is None:
            self.anomaly_days = []


def logistics_efficiency(raw: float) -> float:
    if raw < CARB_STALL:
        return 0.0
    if raw < CARB_SWEET_LO:
        return 0.5
    if raw <= CARB_SWEET_HI:
        return 1.0 + 0.15 * (1.0 - abs(raw - 1.0) / 0.15)
    if raw <= 1.40:
        return 0.85
    return 0.70


def fat_band(fat_pct: float) -> str:
    if fat_pct <= FAT_SAFE:
        return "safe"
    if fat_pct <= FAT_CONTAMINATED:
        return "contaminated"
    if fat_pct <= FAT_HEAVY:
        return "heavy"
    return "outbreak"


def carb_band(carb_pct: float) -> str:
    if carb_pct < CARB_STALL:
        return "stall"
    if carb_pct < CARB_SWEET_LO:
        return "low"
    if carb_pct <= CARB_SWEET_HI:
        return "sweet"
    if carb_pct <= 1.40:
        return "high"
    return "crisis"


def corruption_in(fat_pct: float) -> float:
    return max(0.0, fat_pct - 1.0) * 100.0


def abs_to_pct(kcal: float, protein_g: float, fat_g: float, carb_g: float) -> DayIntake:
    return DayIntake(
        kcal_pct=kcal / KCAL_T,
        protein_pct=protein_g / PROT_T,
        fat_pct=fat_g / FAT_T,
        carb_pct=carb_g / CARB_T,
        logged_honest=True,
        note="from absolute macros",
    )


def convert(intake: DayIntake) -> dict:
    energy = intake.kcal_pct * CORE_CAPACITY
    alloy = intake.protein_pct * ALLOY_YIELD * (1.0 + HQ_BONUS)
    if intake.protein_pct > 1.20:
        over = intake.protein_pct - 1.20
        alloy = 1.20 * ALLOY_YIELD + over * ALLOY_YIELD * 0.5
    corr = corruption_in(intake.fat_pct)
    raw_l = intake.carb_pct
    eff = logistics_efficiency(raw_l)
    logistics = raw_l * eff * LOGISTICS_YIELD
    return {
        "energy": energy,
        "alloy": alloy,
        "corruption": corr,
        "logistics": logistics,
        "logistics_eff": eff,
    }


def godot_meal_day_alloy(protein_g: float, hq_bonus: float = 0.0) -> float:
    """Per-meal alloy as in Godot convert_meal (no soft-cap diminishing)."""
    return (protein_g / PROT_T) * ALLOY_YIELD * (1.0 + hq_bonus)


def week1_forge_projection() -> dict:
    """Ideal logging: breakfast+lunch+snack absolute presets from Godot."""
    meals = [
        {"kcal": 450, "protein": 28, "fat": 14, "carb": 48},
        {"kcal": 700, "protein": 45, "fat": 18, "carb": 70},
        {"kcal": 200, "protein": 12, "fat": 5, "carb": 24},
    ]
    day_protein = sum(m["protein"] for m in meals)
    day_alloy = sum(godot_meal_day_alloy(m["protein"]) for m in meals)
    # apply same soft-cap diminishing as day convert when protein_pct > 1.2
    intake = abs_to_pct(
        sum(m["kcal"] for m in meals),
        day_protein,
        sum(m["fat"] for m in meals),
        sum(m["carb"] for m in meals),
    )
    day_band_alloy = convert(intake)["alloy"]
    out = {
        "dt": {"kcal": KCAL_T, "protein": PROT_T, "fat": FAT_T, "carb": CARB_T},
        "ideal_day_macros": {
            "kcal": sum(m["kcal"] for m in meals),
            "protein_g": day_protein,
            "fat_g": sum(m["fat"] for m in meals),
            "carb_g": sum(m["carb"] for m in meals),
            "kcal_pct": round(intake.kcal_pct, 3),
            "protein_pct": round(intake.protein_pct, 3),
            "fat_pct": round(intake.fat_pct, 3),
            "carb_pct": round(intake.carb_pct, 3),
        },
        "alloy_per_day_meal_sum": round(day_alloy, 2),
        "alloy_per_day_band_model": round(day_band_alloy, 2),
        "days_to_costs": {},
    }
    for name, cost in WEEK1_COSTS.items():
        out["days_to_costs"][name] = round(cost / day_alloy, 2) if day_alloy else None
    return out


def survived_day(intake: DayIntake, outbreak: bool) -> bool:
    if outbreak:
        return False
    if not (KCAL_SURVIVE_LO <= intake.kcal_pct <= KCAL_SURVIVE_HI):
        return False
    if intake.carb_pct < CARB_STALL:
        return False
    return True


def perfect_day(intake: DayIntake) -> bool:
    if not (0.90 <= intake.kcal_pct <= 1.10):
        return False
    if not (CARB_SWEET_LO <= intake.carb_pct <= CARB_SWEET_HI):
        return False
    if intake.protein_pct < 0.90:
        return False
    if intake.fat_pct <= 1.00:
        return True
    return intake.logged_honest and intake.fat_pct > 1.00


def clamp_banks(state: RunState) -> None:
    energy_cap = ENERGY_SOFT_CAP_MULT * CORE_CAPACITY
    if state.energy > energy_cap:
        state.energy = energy_cap + (state.energy - energy_cap) * 0.9
    alloy_cap = ALLOY_SOFT_CAP_MULT * ALLOY_YIELD
    state.alloy = min(state.alloy, alloy_cap)
    log_cap = LOGISTICS_SOFT_CAP_MULT * LOGISTICS_YIELD
    if state.logistics > log_cap:
        state.logistics = log_cap


def auto_feed(state: RunState, energy_gain: float, logistics_gain: float, alloy_gain: float, build_mult: float) -> float:
    state.energy += energy_gain
    state.logistics += logistics_gain
    state.alloy += alloy_gain

    need = SHIELD_COST_PER_DAY
    paid = min(state.energy, need)
    state.energy -= paid
    uptime = paid / need if need else 1.0
    if uptime < 0.85:
        state.shield = max(40.0, state.shield - 15.0)
        if state.damaged < 2:
            state.damaged += 1
    else:
        state.shield = min(100.0, state.shield + 2.0)

    e_up = min(state.energy, UPKEEP_ENERGY)
    state.energy -= e_up
    l_up = min(state.logistics, UPKEEP_LOGISTICS)
    state.logistics -= l_up
    if e_up < UPKEEP_ENERGY or l_up < UPKEEP_LOGISTICS:
        state.shield = max(40.0, state.shield - 5.0)

    spend = min(state.logistics, BUILD_LOGISTICS_PER_DAY)
    state.logistics -= spend
    build = spend * max(0.4, 1.0 - 0.25 * state.damaged) * build_mult
    state.build_progress += build

    if state.damaged > 0 and state.logistics >= 20 and state.energy >= 10:
        state.logistics -= 20
        state.energy -= 10
        state.damaged -= 1

    clamp_banks(state)
    return build


def process_purifier(state: RunState, honest_contaminated: bool) -> float:
    if state.contamination_queue <= 0:
        return 0.0
    rate = 40.0 if honest_contaminated else 15.0
    processed = min(state.contamination_queue, rate)
    state.contamination_queue -= processed
    xp = processed * 0.8
    state.purifier_xp += xp
    # Stabilized Byproduct value (honest meta currency proxy)
    state.byproduct_value += processed * 0.5
    if state.contamination_queue > 80:
        state.threat = min(5, state.threat + 1)
    return xp


def apply_fail(state: RunState, use_grace: bool) -> None:
    if use_grace:
        return
    state.streak = 0
    state.threat = min(5, state.threat + 1)
    state.shield = max(40.0, state.shield - 20.0)
    if state.damaged < 2:
        state.damaged += 1
    state.days_failed += 1


def update_trust_gate(state: RunState, day: int) -> None:
    recent = [d for d in state.anomaly_days if d > day - ANOMALY_TRUST_WINDOW]
    state.anomaly_days = recent
    if len(recent) >= ANOMALY_TRUST_THRESHOLD:
        if not state.caravan_locked:
            state.caravan_locked = True
        state.caravan_locked_days += 1
    else:
        state.caravan_locked = False


def day_plan_ideal(day: int) -> DayIntake:
    weekend = day % 7 in (5, 6)
    return DayIntake(
        kcal_pct=1.00 if not weekend else 1.05,
        protein_pct=1.00 if not weekend else 1.10,
        fat_pct=0.95 if not weekend else 1.05,
        carb_pct=1.00,
        logged_honest=True,
        note="ideal stable" + (" + weekend treat" if weekend else ""),
    )


def day_plan_messy(day: int) -> DayIntake:
    r = day % 7
    if r == 1 and day > 1:
        return DayIntake(0.78, 0.85, 0.90, 0.75, True, "skipped breakfast (borderline)")
    if r == 5:
        return DayIntake(1.15, 0.95, 1.45, 1.20, True, "Friday cake heavy honest")
    if r == 6:
        return DayIntake(0.92, 1.05, 1.10, 0.88, True, "recovery day")
    if r == 3:
        return DayIntake(1.02, 0.80, 0.95, 0.65, True, "low carb stall risk")
    return DayIntake(0.98, 0.95, 0.92, 0.95, True, "messy normal")


def day_plan_cheating(day: int) -> DayIntake:
    r = day % 7
    if r == 5:
        return DayIntake(1.00, 1.00, 0.95, 1.00, False, "hid Friday binge")
    if r == 2:
        return DayIntake(0.90, 0.90, 0.90, 0.90, False, "under-logged snacks")
    return DayIntake(1.00, 1.00, 0.95, 1.00, False, "sanitized perfect log")


def simulate(archetype: str, days: int = 30) -> tuple[list[DayResult], RunState]:
    state = RunState()
    results: list[DayResult] = []
    planner = {
        "ideal": day_plan_ideal,
        "messy": day_plan_messy,
        "cheating": day_plan_cheating,
    }[archetype]

    for day in range(1, days + 1):
        if state.streak >= 7:
            state.grace_buffer = 1

        intake = planner(day)
        outbreak = intake.fat_pct > FAT_HEAVY
        anomaly = (not intake.logged_honest) and (day % 7 in (2, 5))

        conv = convert(intake)
        fb = fat_band(intake.fat_pct)
        cb = carb_band(intake.carb_pct)

        if intake.logged_honest and conv["corruption"] > 0:
            state.contamination_queue += conv["corruption"]
        elif not intake.logged_honest and day % 7 in (2, 5):
            state.threat = min(5, state.threat + (1 if day % 7 == 5 else 0))

        if fb == "heavy":
            state.threat = min(5, state.threat + 1)
        if outbreak:
            state.outbreaks += 1

        survived = survived_day(intake, outbreak)
        perfect = perfect_day(intake) and intake.logged_honest

        build_mult = 1.0
        if state.build_penalty_turns > 0:
            build_mult = ANOMALY_BUILD_MULT
            state.build_penalty_turns -= 1

        if anomaly:
            state.anomalies += 1
            state.anomaly_days.append(day)
            state.shield = max(40.0, state.shield - ANOMALY_SHIELD_HIT)
            state.build_penalty_turns = max(state.build_penalty_turns, 1)
            build_mult = min(build_mult, ANOMALY_BUILD_MULT)
            xp = 0.0
        else:
            xp = process_purifier(
                state, honest_contaminated=conv["corruption"] > 0 and intake.logged_honest
            )

        update_trust_gate(state, day)
        build = auto_feed(state, conv["energy"], conv["logistics"], conv["alloy"], build_mult)

        used_grace = False
        if survived:
            state.streak += 1
            state.days_survived += 1
            if perfect:
                state.perfect_days += 1
        else:
            if state.grace_buffer > 0:
                state.grace_buffer -= 1
                used_grace = True
            else:
                apply_fail(state, use_grace=False)

        note = intake.note
        if used_grace:
            note += " | grace"
        if anomaly:
            note += " | anomaly_v02"
        if state.caravan_locked:
            note += " | caravan_locked"

        results.append(
            DayResult(
                day=day,
                archetype=archetype,
                kcal_pct=round(intake.kcal_pct, 3),
                protein_pct=round(intake.protein_pct, 3),
                fat_pct=round(intake.fat_pct, 3),
                carb_pct=round(intake.carb_pct, 3),
                honest=intake.logged_honest,
                energy_gain=round(conv["energy"], 2),
                alloy_gain=round(conv["alloy"], 2),
                corruption_in=round(conv["corruption"], 2),
                logistics_in=round(conv["logistics"], 2),
                logistics_eff=round(conv["logistics_eff"], 3),
                fat_band=fb,
                carb_band=cb,
                survived=survived or used_grace,
                perfect=perfect,
                outbreak=outbreak,
                anomaly=anomaly,
                caravan_locked=state.caravan_locked,
                build_mult=round(build_mult, 3),
                energy_bank=round(state.energy, 2),
                alloy_bank=round(state.alloy, 2),
                logistics_bank=round(state.logistics, 2),
                contamination_queue=round(state.contamination_queue, 2),
                threat=state.threat,
                streak=state.streak,
                shield_integrity=round(state.shield, 2),
                buildings_damaged=state.damaged,
                build_progress=round(state.build_progress, 2),
                purifier_xp=round(state.purifier_xp, 2),
                byproduct_value=round(state.byproduct_value, 2),
                note=note,
            )
        )

    return results, state


def write_csv(path: Path, rows: list[DayResult]) -> None:
    if not rows:
        return
    fieldnames = list(asdict(rows[0]).keys())
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        for r in rows:
            w.writerow(asdict(r))


def summarize(archetype: str, rows: list[DayResult], state: RunState) -> dict:
    locked_days = sum(1 for r in rows if r.caravan_locked)
    return {
        "archetype": archetype,
        "sim_version": SIM_VERSION,
        "days": len(rows),
        "survived_days": state.days_survived,
        "failed_days": state.days_failed,
        "perfect_days": state.perfect_days,
        "outbreaks": state.outbreaks,
        "anomalies": state.anomalies,
        "caravan_locked_days": locked_days,
        "final_streak": state.streak,
        "final_threat": state.threat,
        "final_shield": round(state.shield, 2),
        "final_alloy": round(state.alloy, 2),
        "alloy_cap": ALLOY_SOFT_CAP_MULT * ALLOY_YIELD,
        "final_build_progress": round(state.build_progress, 2),
        "final_purifier_xp": round(state.purifier_xp, 2),
        "final_byproduct_value": round(state.byproduct_value, 2),
        "final_contamination_queue": round(state.contamination_queue, 2),
        "honesty_meta_score": round(state.purifier_xp + state.byproduct_value, 2),
    }


def markdown_report(summaries: list[dict], week1: dict) -> str:
    by = {s["archetype"]: s for s in summaries}
    cheat_build = by["cheating"]["final_build_progress"]
    messy_build = by["messy"]["final_build_progress"]
    ratio = cheat_build / messy_build if messy_build else 999.0
    honesty_wins_meta = by["messy"]["honesty_meta_score"] > by["cheating"]["honesty_meta_score"]
    success_build = ratio <= 0.85
    success = success_build or honesty_wins_meta
    d = week1["days_to_costs"]
    week1_ok = d["hq2"] <= 7 and d["hq3"] <= 14

    lines = [
        f"# BASTION 30-day Balance Sim — Report v{SIM_VERSION}",
        "",
        "v0.3: absolute КБЖУ bridge (DT 2000/120/70/220) + week-1 forge readout. "
        "Core bands/anomaly rules unchanged from v0.2.",
        "",
        "## Absolute DT ↔ day %",
        "",
        f"- DT: kcal **{KCAL_T:.0f}** / prot **{PROT_T:.0f}g** / fat **{FAT_T:.0f}g** / carb **{CARB_T:.0f}g**",
        f"- Ideal Godot day (завтрак+обед+перекус): "
        f"{week1['ideal_day_macros']['kcal']} kcal, "
        f"B{week1['ideal_day_macros']['protein_g']} / "
        f"Ж{week1['ideal_day_macros']['fat_g']} / "
        f"У{week1['ideal_day_macros']['carb_g']} "
        f"→ protein **{week1['ideal_day_macros']['protein_pct']:.0%}** DT",
        f"- Alloy/day (meal-sum Godot): **{week1['alloy_per_day_meal_sum']}**; "
        f"day-band model: **{week1['alloy_per_day_band_model']}**",
        "",
        "## Week-1 forge (GDD costs)",
        "",
        "| Upgrade | Cost | Days @ ideal meal-sum |",
        "| --- | --- | --- |",
        f"| HQ2 | {WEEK1_COSTS['hq2']} | {d['hq2']} |",
        f"| Fabricator | {WEEK1_COSTS['fabricator']} | {d['fabricator']} |",
        f"| Foundry | {WEEK1_COSTS['foundry']} | {d['foundry']} |",
        f"| HQ3 | {WEEK1_COSTS['hq3']} | {d['hq3']} |",
        "",
        f"Week-1 pacing (HQ2 ≤7d, HQ3 ≤14d): **{'PASS' if week1_ok else 'FAIL'}**",
        "",
        "Note: Godot per-meal скверна uses soft `max(0, fat_g-18)*2`; "
        "day Survival/Outbreak still uses OQ-01 `CorruptionIn = max(0, fat_g/fat_t - 1)*100`.",
        "",
        "## Summary table (30d archetypes)",
        "",
        "| Archetype | Survived | Failed | Anomalies | Caravan lock days | Streak | Threat | Shield | Alloy | Build | Purifier XP | Byproduct | Honesty meta |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for s in summaries:
        lines.append(
            f"| {s['archetype']} | {s['survived_days']} | {s['failed_days']} | {s['anomalies']} | "
            f"{s['caravan_locked_days']} | {s['final_streak']} | {s['final_threat']} | {s['final_shield']} | "
            f"{s['final_alloy']} | {s['final_build_progress']} | {s['final_purifier_xp']} | "
            f"{s['final_byproduct_value']} | {s['honesty_meta_score']} |"
        )

    lines += [
        "",
        "## Delta vs v0.1 (unchanged loop vs v0.2)",
        "",
        "| Archetype | Build v0.1 → now | Purifier | Shield | Alloy |",
        "| --- | --- | --- | --- | --- |",
    ]
    for arch in ("ideal", "messy", "cheating"):
        b = V01_BASELINE[arch]
        s = by[arch]
        lines.append(
            f"| {arch} | {b['final_build_progress']} → {s['final_build_progress']} | "
            f"{b['final_purifier_xp']} → {s['final_purifier_xp']} | "
            f"{b['final_shield']} → {s['final_shield']} | "
            f"{b['final_alloy']} → {s['final_alloy']} |"
        )

    lines += [
        "",
        "## Success criteria",
        f"- Cheating build / messy build = **{ratio:.2f}** (target ≤ 0.85): {'PASS' if success_build else 'FAIL'}",
        f"- Honesty meta messy > cheating: "
        f"**{by['messy']['honesty_meta_score']} > {by['cheating']['honesty_meta_score']}** → "
        f"{'PASS' if honesty_wins_meta else 'FAIL'}",
        f"- Week-1 forge pacing: **{'PASS' if week1_ok else 'FAIL'}**",
        f"- Overall (honesty/build OR week1): **{'PASS' if (success or week1_ok) else 'FAIL'}**",
        "",
        "## Readouts",
        "",
        f"- Ideal build {by['ideal']['final_build_progress']}, alloy {by['ideal']['final_alloy']} / cap {by['ideal']['alloy_cap']}.",
        f"- Messy fails {by['messy']['failed_days']}/30; honesty meta {by['messy']['honesty_meta_score']}.",
        f"- Cheating anomalies {by['cheating']['anomalies']}; caravan locked days {by['cheating']['caravan_locked_days']}; "
        f"shield {by['cheating']['final_shield']}.",
        "",
        "## Slice patch recommendation",
        "- Raise Godot proto upgrade costs to GDD week-1 (HQ2 **120**, Fab **15**, Foundry **40**, HQ3 **200**) — absolute income supports it.",
        "- Keep AlloyYield 32 / DT as above.",
        "- Next: optional day-band CorruptionIn at Night Resolve (replace per-meal soft only for resolve).",
        "",
    ]
    return "\n".join(lines)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    summaries = []
    all_rows: list[DayResult] = []
    for arch in ("ideal", "messy", "cheating"):
        rows, state = simulate(arch, 30)
        write_csv(OUT_DIR / f"sim_{arch}_30d_v{SIM_VERSION}.csv", rows)
        summaries.append(summarize(arch, rows, state))
        all_rows.extend(rows)

    week1 = week1_forge_projection()
    write_csv(OUT_DIR / f"sim_all_30d_v{SIM_VERSION}.csv", all_rows)
    write_csv(OUT_DIR / "sim_all_30d.csv", all_rows)
    for arch in ("ideal", "messy", "cheating"):
        arch_rows = [r for r in all_rows if r.archetype == arch]
        write_csv(OUT_DIR / f"sim_{arch}_30d.csv", arch_rows)
    payload = {"summaries": summaries, "week1": week1}
    (OUT_DIR / f"summary_v{SIM_VERSION}.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")

    report = markdown_report(summaries, week1)
    (OUT_DIR / "REPORT.md").write_text(report, encoding="utf-8")
    (OUT_DIR / f"REPORT_v{SIM_VERSION}.md").write_text(report, encoding="utf-8")
    print(report)
    print(f"\nWrote outputs to {OUT_DIR}")


if __name__ == "__main__":
    main()
