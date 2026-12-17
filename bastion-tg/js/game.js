/** BASTION — game state for Telegram Mini App (absolute КБЖУ v0.3 + OQ-04 calendar). */
(function (global) {
  const DT = { kcal: 2000, protein: 120, fat: 70, carb: 220 };
  const CORE_CAPACITY = 100;
  const ALLOY_YIELD = 32;
  const LOGISTICS_YIELD = 100;
  const FAT_MEAL_SOFT = 18;
  const CORR_PER_FAT_G = 2;
  const FAT_SAFE = 1.0;
  const FAT_CONTAMINATED = 1.3;
  const FAT_HEAVY = 1.6;
  const ENERGY_UPKEEP = 8;
  const LOGI_UPKEEP = 6;
  const SAVE_KEY = "bastion_tg_save_v1";

  const MEALS = [
    { name: "Завтрак", blurb: "Овсянка, яйца, кофе", kcal: 450, protein: 28, fat: 14, carb: 48, note: "Утренняя поставка согрела ядро.", tag: "обычный" },
    { name: "Обед", blurb: "Курица, рис, овощи", kcal: 700, protein: 45, fat: 18, carb: 70, note: "Белок ушёл в сплав крепости.", tag: "обычный" },
    { name: "Перекус", blurb: "Йогурт или фрукт", kcal: 200, protein: 12, fat: 5, carb: 24, note: "Лёгкая, но нужная доставка.", tag: "обычный" },
    { name: "Торт", blurb: "Честно заносим угощение", kcal: 480, protein: 6, fat: 26, carb: 58, note: "Скверна в контейнере — очистители уже улыбаются.", tag: "угощение", treat: true },
  ];

  const COSTS = {
    hq2: 120,
    fabricator: 15,
    foundry: 40,
    hq3: 200,
    // Post-HQ3 QoL sinks (alloy spend, not anti-cheat)
    cargo_bay: 25,
    repair_dock: 35,
    moss_garden: 40,
    scrub_shift: 20,
    ruin_lamp: 10,
  };
  const SCRUB_SHIFT_CORR = 18;
  // Free delight scrubber play: small corr trim, not a paid sink replacement
  const SCRUB_PLAY_CORR = 3;

  // Safe copy bank (03 / Habit Pleasure) — no shame, no body talk
  const DELIGHT_LINES = [
    "Поставка принята. Щит теплее.",
    "Ядро вспыхнуло от честной записи.",
    "Склад кивнул. Можно жить дальше.",
    "База отозвалась мягко и сразу.",
  ];
  const TREAT_LINES = [
    "Скверна в контейнере. Очистители на смене.",
    "Угощение принято без драмы — материал для очистки.",
    "Честный торт кормит историю базы, не стыд.",
  ];
  const MORNING_STREAK = [
    (d, n) => `Доброе утро (${d}). Огонёк серии ${n} ещё тёплый.`,
    (d, n) => `Утро (${d}). Серия ${n} — приятно, что вернулся.`,
    (d, n) => `Рассвет (${d}). База помнит твои ${n} дня на посту.`,
  ];
  const MORNING_FRESH = [
    (d) => `Доброе утро (${d}). Ядро ждёт завтрак, без давления.`,
    (d) => `Утро (${d}). Когда будет удобно — первая поставка.`,
    (d) => `Рассвет (${d}). Командир на месте — база дышит.`,
  ];

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function delightLine(meal, gain) {
    if ((gain && gain.corr > 0) || meal.treat) return pick(TREAT_LINES);
    return meal.note || pick(DELIGHT_LINES);
  }

  function toastBody(gain) {
    const bits = [
      gain.energy && "ядро теплее",
      gain.alloy && "сплав принят",
      gain.logi && "склад пополнился",
      gain.corr && "скверна ушла в очистку",
    ].filter(Boolean);
    if (bits.length) return bits.join(" · ");
    return pick(DELIGHT_LINES);
  }

  function todayKey() {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
  }

  function addDays(key, delta) {
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    dt.setDate(dt.getDate() + delta);
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    return `${dt.getFullYear()}-${mm}-${dd}`;
  }

  function freshState() {
    return {
      day: 1,
      calendarDay: todayKey(),
      streak: 0,
      energy: 50,
      alloy: 0,
      logi: 40,
      corr: 0,
      mealsToday: 0,
      dayClosed: false,
      contaminatedToday: false,
      scrubbedToday: false,
      dayKcal: 0,
      dayProtein: 0,
      dayFat: 0,
      dayCarb: 0,
      hqLevel: 1,
      hqBonus: 0,
      owned: {
        fabricator: false,
        foundry: false,
        cargo_bay: false,
        repair_dock: false,
        moss_garden: false,
      },
      badges: { audit_3: false, audit_7: false },
      pendingResolve: null,
      lastMeal: null,
      recentMeals: [],
      favorites: [],
      diary: [],
      log: "Ядро ждёт первую поставку в тёплых руинах.",
      onboarding: {
        done: false,
        disclaimerOk: false,
        normsChosen: false,
        resolveIntroSeen: false,
        d1NudgeDismissed: false,
        streakEmberSeen: false,
        scrubTeachDone: false,
        pendingScrubTeach: false,
        scrubberSeen: false,
        scrubberSkipped: false,
        baseTeachDone: false,
        baseSkipped: false,
        weekCelebrateSeen: false,
        socialTeachDone: false,
        socialSkipped: false,
      },
      titles: [],
      lastPostcard: null,
      ui: { dtCollapsed: true },
    };
  }

  function migrateOnboarding(data) {
    const ob = Object.assign(
      {
        done: false,
        disclaimerOk: false,
        normsChosen: false,
        resolveIntroSeen: false,
        d1NudgeDismissed: false,
        streakEmberSeen: false,
        scrubTeachDone: false,
        pendingScrubTeach: false,
        scrubberSeen: false,
        scrubberSkipped: false,
        baseTeachDone: false,
        baseSkipped: false,
        weekCelebrateSeen: false,
        socialTeachDone: false,
        socialSkipped: false,
      },
      data.onboarding || {}
    );
    // Existing saves from before D0: skip re-onboarding.
    if (data.onboarding == null) {
      const progressed =
        (data.day || 1) > 1 ||
        (data.mealsToday || 0) > 0 ||
        (data.alloy || 0) > 0 ||
        (data.streak || 0) > 0 ||
        data.dayClosed === true ||
        (data.hqLevel || 1) > 1;
      if (progressed) {
        ob.done = true;
        ob.disclaimerOk = true;
        ob.normsChosen = true;
      }
    }
    return ob;
  }

  function completeOnboarding() {
    state.onboarding.done = true;
    state.onboarding.disclaimerOk = true;
    state.onboarding.normsChosen = true;
    save();
  }

  function acceptDisclaimer() {
    state.onboarding.disclaimerOk = true;
    save();
  }

  function chooseNorms(mode) {
    // Locked absolute DT stays; mode is UX acknowledgement only.
    state.onboarding.normsChosen = true;
    state.onboarding.normsMode = mode === "later" ? "later" : "preset";
    save();
  }

  let state = freshState();

  function convertMeal(meal) {
    const energy = Math.round((meal.kcal / DT.kcal) * CORE_CAPACITY);
    const alloy = Math.round((meal.protein / DT.protein) * ALLOY_YIELD * (1 + state.hqBonus));
    let logi = Math.round((meal.carb / DT.carb) * LOGISTICS_YIELD);
    if (state.owned.fabricator) logi = Math.round(logi * 1.08);
    if (state.hqLevel >= 3) logi = Math.round(logi * 1.1); // HQ3 soft caps +10%
    const corr = Math.round(Math.max(0, meal.fat - FAT_MEAL_SOFT) * CORR_PER_FAT_G);
    return { energy, alloy, logi, corr };
  }

  function macrosLine(meal) {
    return `${Math.round(meal.kcal)} ккал · Б${Math.round(meal.protein)} · Ж${Math.round(meal.fat)} · У${Math.round(meal.carb)}`;
  }

  function fatBandId() {
    const p = state.dayFat / DT.fat;
    if (p > FAT_HEAVY) return "outbreak";
    if (p > FAT_CONTAMINATED) return "heavy";
    if (p > FAT_SAFE) return "contaminated";
    return "safe";
  }

  function fatBandLabel(id) {
    return ({ contaminated: "Загрязнение", heavy: "Тяжёлая скверна", outbreak: "Вспышка" }[id] || "Чисто");
  }

  function corruptionInDay() {
    return Math.max(0, state.dayFat / DT.fat - 1) * 100;
  }

  function nextAlloyGoal() {
    const ups = availableUpgrades().filter((u) => !u.repeatable);
    if (ups.length) {
      // Week-1 north: highlight HQ upgrade when available, else cheapest permanent
      const hq = ups.find((u) => u.id === "hq2" || u.id === "hq3");
      if (hq) return hq;
      return ups.slice().sort((a, b) => a.cost - b.cost)[0];
    }
    // Post-HQ3 soft sinks so home meter doesn't die
    const soft = availableUpgrades().filter((u) => u.repeatable);
    if (!soft.length) return null;
    const scrub = soft.find((u) => u.id === "scrub_shift");
    if (scrub) return scrub;
    return soft.slice().sort((a, b) => a.cost - b.cost)[0];
  }

  function availableUpgrades() {
    const out = [];
    if (state.hqLevel === 1) out.push({ id: "hq2", name: "Ядро → 2", desc: "+5% к добыче сплава", cost: COSTS.hq2 });
    if (!state.owned.fabricator) out.push({ id: "fabricator", name: "Фабрикатор", desc: "+8% логистики с поставок", cost: COSTS.fabricator });
    if (state.hqLevel >= 2 && !state.owned.foundry) out.push({ id: "foundry", name: "Плавильня", desc: "+10% к добыче сплава", cost: COSTS.foundry });
    if (state.hqLevel === 2) out.push({ id: "hq3", name: "Ядро → 3", desc: "Стретч недели · soft caps +10% логистики", cost: COSTS.hq3 });

    // After HQ3: QoL sinks so alloy keeps feeling spent
    if (state.hqLevel >= 3) {
      if (!state.owned.cargo_bay) {
        out.push({ id: "cargo_bay", name: "Грузовой отсек", desc: "Каждое утро +8 логистики", cost: COSTS.cargo_bay });
      }
      if (!state.owned.repair_dock) {
        out.push({ id: "repair_dock", name: "Дрон-ремонт", desc: "После удачного дня +4 энергии", cost: COSTS.repair_dock });
      }
      if (!state.owned.moss_garden) {
        out.push({ id: "moss_garden", name: "Сад мха", desc: "Уют базы · косметика руин", cost: COSTS.moss_garden });
      }
      if (state.corr >= 8) {
        out.push({
          id: "scrub_shift",
          name: "Смена очистителей",
          desc: `−${SCRUB_SHIFT_CORR} скверны · без стыда, просто работа`,
          cost: COSTS.scrub_shift,
          repeatable: true,
        });
      }
      out.push({
        id: "ruin_lamp",
        name: "Лампа в руинах",
        desc: "Косметика · тёплый свет, без долга",
        cost: COSTS.ruin_lamp,
        repeatable: true,
      });
    }
    return out;
  }

  function buyUpgrade(id) {
    const u = availableUpgrades().find((x) => x.id === id);
    if (!u || state.alloy < u.cost) return false;
    state.alloy -= u.cost;
    if (id === "hq2") { state.hqLevel = 2; state.hqBonus = 0.05; }
    if (id === "fabricator") state.owned.fabricator = true;
    if (id === "foundry") { state.owned.foundry = true; state.hqBonus += 0.1; }
    if (id === "hq3") { state.hqLevel = 3; state.hqBonus += 0.05; }
    if (id === "cargo_bay") state.owned.cargo_bay = true;
    if (id === "repair_dock") state.owned.repair_dock = true;
    if (id === "moss_garden") state.owned.moss_garden = true;
    if (id === "scrub_shift") {
      state.corr = Math.max(0, state.corr - SCRUB_SHIFT_CORR);
      state.log = "Очистители отработали смену. Скверна ушла в контейнеры — это материал, не вина.";
      save();
      return true;
    }
    if (id === "ruin_lamp") {
      state.log = "Лампа зажглась в тёплых руинах. Просто уют — без задания.";
      save();
      return true;
    }
    state.log = `${u.name}: сплав ушёл в рост базы.`;
    save();
    return true;
  }

  function mealKey(meal) {
    return [meal.name, meal.kcal, meal.protein, meal.fat, meal.carb].join("|");
  }

  function rememberMeal(meal) {
    const snap = {
      name: meal.name,
      blurb: meal.blurb || "",
      kcal: meal.kcal,
      protein: meal.protein,
      fat: meal.fat,
      carb: meal.carb,
      note: meal.note || "Поставка принята.",
      tag: meal.tag || "повтор",
      treat: !!meal.treat,
    };
    state.lastMeal = snap;
    const key = mealKey(snap);
    const rest = (state.recentMeals || []).filter((m) => mealKey(m) !== key);
    state.recentMeals = [snap, ...rest].slice(0, 3);
    const entry = {
      ...snap,
      calendarDay: state.calendarDay,
      day: state.day,
      at: Date.now(),
    };
    state.diary = [entry, ...(state.diary || [])].slice(0, 40);
  }

  function mealSnap(meal) {
    return {
      name: meal.name,
      blurb: meal.blurb || "",
      kcal: meal.kcal,
      protein: meal.protein,
      fat: meal.fat,
      carb: meal.carb,
      note: meal.note || "Поставка принята.",
      tag: meal.tag || "повтор",
      treat: !!meal.treat,
    };
  }

  function isFavorite(meal) {
    const key = mealKey(meal);
    return (state.favorites || []).some((m) => mealKey(m) === key);
  }

  function toggleFavorite(meal) {
    const key = mealKey(meal);
    const list = state.favorites || [];
    const idx = list.findIndex((m) => mealKey(m) === key);
    if (idx >= 0) {
      state.favorites = list.filter((_, i) => i !== idx);
      save();
      return false;
    }
    state.favorites = [mealSnap(meal), ...list.filter((m) => mealKey(m) !== key)].slice(0, 3);
    save();
    return true;
  }

  function acceptMeal(meal) {
    if (state.dayClosed) return null;
    const gain = convertMeal(meal);
    state.energy += gain.energy;
    state.alloy += gain.alloy;
    state.logi += gain.logi;
    state.corr += gain.corr;
    state.dayKcal += meal.kcal;
    state.dayProtein += meal.protein;
    state.dayFat += meal.fat;
    state.dayCarb += meal.carb;
    state.mealsToday += 1;
    if (gain.corr > 0) state.contaminatedToday = true;
    state.energy = Math.max(0, state.energy - ENERGY_UPKEEP);
    state.logi = Math.max(0, state.logi - LOGI_UPKEEP);
    state.log = delightLine(meal, gain);
    rememberMeal(meal);
    queueScrubTeach(meal, gain);
    save();
    return gain;
  }

  function queueScrubTeach(meal, gain) {
    const ob = state.onboarding;
    if (!ob || ob.scrubTeachDone || ob.pendingScrubTeach) return;
    if ((gain && gain.corr > 0) || meal.treat) {
      ob.pendingScrubTeach = true;
    }
  }

  function shouldShowScrubTeach() {
    const ob = state.onboarding || {};
    return !!ob.done && !!ob.pendingScrubTeach && !ob.scrubTeachDone;
  }

  function markScrubTeachSeen() {
    state.onboarding.scrubTeachDone = true;
    state.onboarding.pendingScrubTeach = false;
    state.onboarding.scrubberSeen = true;
    save();
  }

  function skipScrubTeach() {
    state.onboarding.scrubTeachDone = true;
    state.onboarding.pendingScrubTeach = false;
    state.onboarding.scrubberSkipped = true;
    save();
  }

  function scrubberHot() {
    return !!state.contaminatedToday || (state.corr || 0) > 0;
  }

  function canPlayScrubber() {
    return scrubberHot() && !state.scrubbedToday;
  }

  /** Short free delight clean — never shame, skip OK from UI. */
  function completeScrubberPlay() {
    if (!canPlayScrubber()) return null;
    const before = state.corr || 0;
    const trimmed = Math.min(SCRUB_PLAY_CORR, before);
    state.corr = Math.max(0, before - trimmed);
    state.contaminatedToday = false;
    state.scrubbedToday = true;
    if (!state.onboarding.scrubberSeen) state.onboarding.scrubberSeen = true;
    state.log = trimmed > 0
      ? "Крыло очистки вспыхнуло бирюзой. Скверна ушла в контейнеры — материал, не вина."
      : "Крыло очистки сверкнуло. Уже чисто — просто приятно провести рукой.";
    save();
    return { trimmed, corr: state.corr };
  }

  function shouldShowBaseTeach() {
    const ob = state.onboarding || {};
    return (
      !!ob.done &&
      !!ob.resolveIntroSeen &&
      !ob.baseTeachDone &&
      (state.day >= 2 || state.streak >= 1)
    );
  }

  function markBaseTeachSeen() {
    state.onboarding.baseTeachDone = true;
    save();
  }

  function skipBaseTeach() {
    state.onboarding.baseTeachDone = true;
    state.onboarding.baseSkipped = true;
    save();
  }

  function shouldShowWeekCelebrate() {
    const ob = state.onboarding || {};
    if (!ob.done || ob.weekCelebrateSeen) return false;
    return state.day >= 7 || state.streak >= 5;
  }

  function celebrateWeek() {
    if (state.onboarding.weekCelebrateSeen) return false;
    state.onboarding.weekCelebrateSeen = true;
    if (!state.titles) state.titles = [];
    if (!state.titles.includes("Неделя на посту")) state.titles.push("Неделя на посту");
    state.alloy += 8;
    state.log = "Спасибо, что вернулся. Неделя на посту — маленький праздник без экзамена.";
    save();
    return true;
  }

  function shouldShowSocialTeach() {
    const ob = state.onboarding || {};
    return (
      !!ob.done &&
      !!ob.resolveIntroSeen &&
      !!ob.baseTeachDone &&
      !ob.socialTeachDone
    );
  }

  function markSocialTeachSeen() {
    state.onboarding.socialTeachDone = true;
    save();
  }

  function skipSocialTeach() {
    state.onboarding.socialTeachDone = true;
    state.onboarding.socialSkipped = true;
    save();
  }

  function rememberPostcard(card) {
    if (!card) return;
    state.lastPostcard = {
      title: card.title,
      lore: card.lore,
      survived: !!card.survived,
      streak: state.streak,
      calendarDay: state.calendarDay,
    };
    save();
  }

  function markResolveIntroSeen() {
    state.onboarding.resolveIntroSeen = true;
    state.onboarding.d1NudgeDismissed = true;
    save();
  }

  function dismissD1Nudge() {
    state.onboarding.d1NudgeDismissed = true;
    save();
  }

  function shouldShowD1Nudge() {
    const ob = state.onboarding || {};
    return (
      !!ob.done &&
      !ob.resolveIntroSeen &&
      !ob.d1NudgeDismissed &&
      !state.dayClosed &&
      state.mealsToday >= 2
    );
  }

  function markStreakEmberSeen() {
    state.onboarding.streakEmberSeen = true;
    save();
  }

  function shouldShowStreakTeach() {
    const ob = state.onboarding || {};
    return !!ob.done && !ob.streakEmberSeen && state.streak >= 2;
  }

  function emberLevel() {
    const n = state.streak || 0;
    if (n >= 7) return 3;
    if (n >= 3) return 2;
    if (n >= 1) return 1;
    return 0;
  }

  function unlockBadges() {
    const unlocked = [];
    [3, 7].forEach((n) => {
      const key = `audit_${n}`;
      if (state.streak >= n && !state.badges[key]) {
        state.badges[key] = true;
        unlocked.push({ id: key, name: `Аудит ${n}` });
      }
    });
    return unlocked;
  }

  function resolveDay() {
    if (state.mealsToday === 0 || state.dayClosed) return null;
    const energyOk = state.energy >= 35;
    const logiOk = state.logi >= 20;
    const band = fatBandId();
    const corrIn = corruptionInDay();
    const outbreak = band === "outbreak";
    const survived = energyOk && logiOk && !outbreak;
    const mealSoft = state.contaminatedToday;
    const prevStreak = state.streak;
    let title = "День снабжения";
    let lore = "День закрыт. Руины дышат спокойнее.";
    if (outbreak) {
      title = "Вспышка скверны";
      lore = "Жир ушёл далеко за норму. Это шторм, не стыд — завтра светлее.";
    } else if (!survived) {
      title = prevStreak > 0 ? "Пауза серии" : "День на посту";
      lore = prevStreak > 0
        ? "Вчерашняя буря прошла. Командир ещё на посту — огонёк можно зажечь снова."
        : "База всё ещё держится. Командир на месте.";
    } else if (band === "heavy") {
      title = "Тяжёлая очистка";
      lore = "Очистители переработают скверну. Честный лог уже помог.";
    } else if (band === "contaminated") {
      title = "День очистки";
      lore = "Скверна дня — работа для очистителей, не приговор.";
    } else if (mealSoft) {
      lore = "Пакеты с приёмов ушли в контейнер. По дню — чисто.";
    }

    state.streak = survived ? state.streak + 1 : 0;
    if (survived && state.owned.repair_dock) state.energy += 4;
    const newBadges = unlockBadges();
    state.corr = Math.max(state.corr, corrIn);
    if (band === "outbreak") state.corr = Math.max(0, state.corr - 10);
    else if (band === "heavy") state.corr = Math.max(0, state.corr - 18);
    else if (band === "contaminated") state.corr = Math.max(0, state.corr - 28);
    else state.corr = Math.max(0, state.corr - (mealSoft ? 20 : 8));

    state.dayClosed = true;
    const card = {
      title,
      lore,
      band,
      bandLabel: fatBandLabel(band),
      dayFat: state.dayFat,
      corruptionIn: corrIn,
      mealsToday: state.mealsToday,
      dayKcal: state.dayKcal,
      survived,
      mealSoft,
      energyOk,
      logiOk,
      newBadges,
      auto: false,
      calendarDay: state.calendarDay,
    };
    save();
    return card;
  }

  function rollNextDay() {
    state.calendarDay = addDays(state.calendarDay || todayKey(), 1);
    state.day += 1;
    state.mealsToday = 0;
    state.dayClosed = false;
    state.contaminatedToday = false;
    state.scrubbedToday = false;
    state.dayKcal = 0;
    state.dayProtein = 0;
    state.dayFat = 0;
    state.dayCarb = 0;
    if (state.owned.cargo_bay) state.logi += 8;
  }

  function nextDay() {
    if (!state.dayClosed) return;
    rollNextDay();
    state.log = state.streak > 0
      ? pick(MORNING_STREAK)(state.calendarDay, state.streak)
      : pick(MORNING_FRESH)(state.calendarDay);
    save();
  }

  function syncCalendar() {
    const today = todayKey();
    if (!state.calendarDay) state.calendarDay = today;
    let hadAuto = false;
    while (state.calendarDay < today) {
      if (!state.dayClosed) {
        if (state.mealsToday > 0) {
          const card = resolveDay();
          if (card) {
            card.auto = true;
            state.pendingResolve = card;
            hadAuto = true;
          }
        } else {
          const hadStreak = state.streak > 0;
          state.streak = 0;
          state.dayClosed = true;
          if (hadStreak) {
            state.log = "Вчера без поставки — огонёк уснул. База ждёт, когда будет удобно.";
          }
        }
      }
      rollNextDay();
    }
    save();
    return hadAuto;
  }

  function applySaveData(data) {
    const base = freshState();
    state = Object.assign(base, data, {
      onboarding: migrateOnboarding(data),
      owned: Object.assign({}, base.owned, data.owned || {}),
      ui: Object.assign({}, base.ui, data.ui || {}),
    });
    // one-shot: pack home denser — DT starts collapsed until user expands
    if (!state.ui.homePackedV1) {
      state.ui.dtCollapsed = true;
      state.ui.homePackedV1 = true;
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      } catch (_) { /* ignore */ }
    }
  }

  function save() {
    state.savedAt = Date.now();
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (_) { /* ignore quota */ }
    if (global.Telegram?.WebApp?.CloudStorage) {
      try {
        global.Telegram.WebApp.CloudStorage.setItem(SAVE_KEY, JSON.stringify(state));
      } catch (_) { /* optional */ }
    }
  }

  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      applySaveData(JSON.parse(raw));
      return true;
    } catch (_) {
      return false;
    }
  }

  /** Prefer CloudStorage when newer or when local is empty progress. Async TG callback. */
  function loadCloud(done) {
    const cs = global.Telegram?.WebApp?.CloudStorage;
    if (!cs?.getItem) {
      done?.(false);
      return;
    }
    try {
      cs.getItem(SAVE_KEY, (err, value) => {
        if (err || !value) {
          done?.(false);
          return;
        }
        try {
          const data = JSON.parse(value);
          const cloudAt = Number(data.savedAt) || 0;
          const localAt = Number(state.savedAt) || 0;
          const localThin = !state.onboarding?.done && state.day <= 1 && !state.alloy && state.mealsToday === 0;
          const cloudRich = !!(data.onboarding?.done || data.day > 1 || (data.alloy || 0) > 0);
          if (cloudAt > localAt || (localThin && cloudRich)) {
            applySaveData(data);
            try {
              localStorage.setItem(SAVE_KEY, JSON.stringify(state));
            } catch (_) { /* ignore */ }
            done?.(true);
            return;
          }
        } catch (_) { /* ignore */ }
        done?.(false);
      });
    } catch (_) {
      done?.(false);
    }
  }

  function setDtCollapsed(collapsed) {
    if (!state.ui) state.ui = { dtCollapsed: true };
    state.ui.dtCollapsed = !!collapsed;
    save();
  }

  function reset() {
    state = freshState();
    save();
  }

  function snapshot() {
    return JSON.parse(JSON.stringify(state));
  }

  function consumePendingResolve() {
    const card = state.pendingResolve;
    state.pendingResolve = null;
    save();
    return card;
  }

  global.BastionGame = {
    DT,
    MEALS,
    convertMeal,
    macrosLine,
    acceptMeal,
    resolveDay,
    nextDay,
    syncCalendar,
    availableUpgrades,
    nextAlloyGoal,
    buyUpgrade,
    load,
    loadCloud,
    save,
    reset,
    snapshot,
    consumePendingResolve,
    completeOnboarding,
    acceptDisclaimer,
    chooseNorms,
    markResolveIntroSeen,
    dismissD1Nudge,
    shouldShowD1Nudge,
    markStreakEmberSeen,
    shouldShowStreakTeach,
    emberLevel,
    shouldShowScrubTeach,
    markScrubTeachSeen,
    skipScrubTeach,
    scrubberHot,
    canPlayScrubber,
    completeScrubberPlay,
    shouldShowBaseTeach,
    markBaseTeachSeen,
    skipBaseTeach,
    shouldShowWeekCelebrate,
    celebrateWeek,
    shouldShowSocialTeach,
    markSocialTeachSeen,
    skipSocialTeach,
    rememberPostcard,
    isFavorite,
    toggleFavorite,
    toastBody,
    delightLine,
    setDtCollapsed,
    fatBandLabel,
    get state() { return state; },
  };
})(window);
