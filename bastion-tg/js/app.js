(function () {
  const G = window.BastionGame;
  const S = window.BastionSocial;
  const Api = window.BastionApi;
  const tg = window.Telegram?.WebApp;

  const custom = { kcal: 600, protein: 35, fat: 20, carb: 55 };
  let pendingMeal = null;
  let toastTimer = null;
  let awaitingFirstDelight = false;
  let resolveBrief = false;
  let lastResolveCard = null;
  let fireteamCache = null; // { fireteam, members } | null

  function $(sel) { return document.querySelector(sel); }
  function $all(sel) { return [...document.querySelectorAll(sel)]; }

  function needsOnboarding() {
    return !G.state.onboarding?.done;
  }

  function syncSafeArea() {
    if (!tg) return;
    document.documentElement.style.setProperty("--tg-vh", (tg.viewportStableHeight || window.innerHeight) + "px");
    const inset = tg.contentSafeAreaInset || tg.safeAreaInset;
    if (inset) {
      if (inset.top != null) {
        document.documentElement.style.setProperty("--safe-top", `${inset.top}px`);
      }
      if (inset.bottom != null) {
        document.documentElement.style.setProperty("--safe-bottom", `${inset.bottom}px`);
      }
    }
  }

  function initTelegram() {
    if (!tg) return;
    tg.ready();
    tg.expand();
    try { tg.requestFullscreen?.(); } catch (_) { /* optional */ }
    tg.setHeaderColor?.("#e7dccf");
    tg.setBackgroundColor?.("#f3ebe0");
    tg.disableVerticalSwipes?.();
    syncSafeArea();
    tg.onEvent?.("viewportChanged", () => syncSafeArea());
    tg.onEvent?.("safeAreaChanged", () => syncSafeArea());
    tg.onEvent?.("contentSafeAreaChanged", () => syncSafeArea());
    tg.BackButton?.onClick(() => {
      const active = document.querySelector(".screen.active")?.dataset.screen;
      if (active === "ob-disclaimer" || active === "ob-norms" || active === "ob-first" || active === "ob-delight") {
        return;
      }
      const backEl = document.querySelector(`.screen.active[data-screen="${active}"] [data-back]`);
      if (backEl?.dataset.back) {
        showScreen(backEl.dataset.back);
        return;
      }
      if (active && active !== "home" && active !== "resolve") showScreen("home");
      else tg.close?.();
    });
    // Bind once — syncMainButtonHome only shows/hides/text
    tg.MainButton?.onClick(() => {
      if (needsOnboarding() || G.state.dayClosed) return;
      renderMeals();
      showScreen("log");
      haptic("light");
    });
  }

  function syncBackButton(screen) {
    if (!tg?.BackButton) return;
    const hide = ["home", "resolve", "ob-disclaimer", "ob-norms", "ob-first", "ob-delight", "scrub-peek"].includes(screen);
    if (hide) tg.BackButton.hide();
    else tg.BackButton.show();
  }

  function haptic(type) {
    try {
      if (type === "success") tg?.HapticFeedback?.notificationOccurred("success");
      else if (type === "warn") tg?.HapticFeedback?.notificationOccurred("warning");
      else tg?.HapticFeedback?.impactOccurred("light");
    } catch (_) { /* browser preview */ }
  }

  function showToast(title, body) {
    const el = $("#toast");
    $("#toast-title").textContent = title;
    $("#toast-body").textContent = body;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 1600);
  }

  function pulseBaseDelight() {
    const stage = document.querySelector(".stage");
    const flash = $("#stage-flash");
    const log = $("#log-card");
    const hq = document.querySelector(".pin.hq");
    stage?.classList.remove("delight-pulse");
    flash?.classList.remove("show");
    void stage?.offsetWidth;
    stage?.classList.add("delight-pulse");
    flash?.classList.add("show");
    log?.classList.add("hot");
    hq?.classList.add("pin-spark");
    setTimeout(() => {
      stage?.classList.remove("delight-pulse");
      flash?.classList.remove("show");
      log?.classList.remove("hot");
      hq?.classList.remove("pin-spark");
    }, 1400);
  }

  let fireteamPoll = null;

  function stopFireteamPoll() {
    if (fireteamPoll) {
      clearInterval(fireteamPoll);
      fireteamPoll = null;
    }
  }

  function startFireteamPoll() {
    stopFireteamPoll();
    if (!Api?.enabled() || needsOnboarding()) return;
    fireteamPoll = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (!document.querySelector('.screen.active[data-screen="home"]')) return;
      refreshFireteam();
    }, 45000);
  }

  function showScreen(name) {
    $all(".screen").forEach((s) => s.classList.toggle("active", s.dataset.screen === name));
    syncBackButton(name);
    if (name === "home") {
      syncMainButtonHome();
      startFireteamPoll();
    } else {
      if (tg?.MainButton) tg.MainButton.hide();
      stopFireteamPoll();
    }
    refresh();
  }

  function syncMainButtonHome() {
    const supply = $("#btn-supply");
    if (!tg?.MainButton) {
      supply?.classList.remove("tg-dup-hide");
      document.documentElement.style.setProperty("--tg-mainbutton", "0px");
      return;
    }
    const s = G.state;
    if (s.dayClosed || needsOnboarding()) {
      tg.MainButton.hide();
      supply?.classList.remove("tg-dup-hide");
      document.documentElement.style.setProperty("--tg-mainbutton", "0px");
      return;
    }
    tg.MainButton.setText("ПОСТАВКА");
    tg.MainButton.color = "#c9843a";
    tg.MainButton.textColor = "#2a1a0c";
    tg.MainButton.show();
    supply?.classList.add("tg-dup-hide");
    document.documentElement.style.setProperty("--tg-mainbutton", "56px");
  }

  function renderRes() {
    const s = G.state;
    $("#res-bar").innerHTML = [
      ["energy", "Энергия", Math.round(s.energy)],
      ["alloy", "Сплав", Math.round(s.alloy)],
      ["logi", "Логистика", Math.round(s.logi)],
      ["corr", "Скверна", Math.round(s.corr)],
    ].map(([k, cap, v]) => `
      <div class="cell"><div class="val ${k}">${v}</div><div class="cap">${cap}</div></div>
    `).join("");
  }

  function renderDtBars() {
    const s = G.state;
    const DT = G.DT;
    const collapsed = !!s.ui?.dtCollapsed;
    const panel = $("#dt-panel");
    const toggle = $("#dt-toggle");
    panel?.classList.toggle("collapsed", collapsed);
    if (toggle) {
      toggle.textContent = collapsed
        ? "Норма дня · развернуть"
        : "Норма дня · ориентир, не оценка";
    }
    if (collapsed) {
      const k = Math.round(s.dayKcal);
      if (toggle) {
        toggle.textContent = `Норма дня · ${k}/${DT.kcal} · развернуть`;
      }
      $("#dt-bars").innerHTML = "";
      return;
    }
    const rows = [
      { key: "kcal", label: "Ккал", cur: s.dayKcal, max: DT.kcal, tone: "energy" },
      { key: "protein", label: "Белок", cur: s.dayProtein, max: DT.protein, tone: "alloy" },
      { key: "fat", label: "Жир", cur: s.dayFat, max: DT.fat, tone: "corr" },
      { key: "carb", label: "Углеводы", cur: s.dayCarb, max: DT.carb, tone: "logi" },
    ];
    $("#dt-bars").innerHTML = rows.map((r) => {
      const ratio = r.max > 0 ? r.cur / r.max : 0;
      const fill = Math.min(100, Math.round(ratio * 100));
      const over = ratio > 1.01;
      const hint = over
        ? (r.key === "fat" ? "выше ориентира · материал для очистки" : "выше ориентира · база всё равно приняла")
        : `${Math.round(r.cur)} / ${r.max}`;
      return `
        <div class="dt-row ${over ? "over" : ""}" data-k="${r.key}">
          <div class="dt-meta">
            <span class="dt-label">${r.label}</span>
            <span class="dt-hint">${hint}</span>
          </div>
          <div class="dt-track" role="progressbar" aria-valuenow="${Math.round(r.cur)}" aria-valuemax="${r.max}" aria-label="${r.label}">
            <div class="dt-fill ${r.tone}" style="width:${fill}%"></div>
          </div>
        </div>
      `;
    }).join("");
  }

  function refresh() {
    const s = G.state;
    $("#day-label").textContent = `День ${s.day} · ${s.calendarDay} · ядро ${s.hqLevel}`;
    $("#hq-label").textContent = `Ядро ${s.hqLevel}`;
    $("#log-card").textContent = `Бортжурнал: ${s.log}`;
    document.querySelector(".stage")?.classList.toggle("has-garden", !!s.owned.moss_garden);
    $("#pin-fabricator")?.classList.toggle("hidden", !s.owned.fabricator);
    $("#pin-foundry")?.classList.toggle("hidden", !s.owned.foundry);
    $("#pin-garden")?.classList.toggle("hidden", !s.owned.moss_garden);
    $("#pin-cargo")?.classList.toggle("hidden", !s.owned.cargo_bay);
    $("#pin-repair")?.classList.toggle("hidden", !s.owned.repair_dock);
    document.querySelector(".pin.scrubber")?.classList.toggle("pin-hot", G.scrubberHot() && !s.scrubbedToday);
    renderEmber();

    const canResolve = s.mealsToday > 0 && !s.dayClosed;
    const readyPostcard = s.mealsToday >= 2 && !s.dayClosed;
    let statusMeals = "";
    if (s.dayClosed) {
      statusMeals = "День закрыт · «Дальше» в итоге";
    } else if (readyPostcard) {
      statusMeals = `Поставок: ${s.mealsToday} · открытка готова`;
    } else if (!s.onboarding?.resolveIntroSeen) {
      statusMeals = `Поставок: ${s.mealsToday} · ещё лог — и открытка`;
    } else {
      statusMeals = `Поставок: ${s.mealsToday} · потом «Итог»`;
    }
    const homeStatus = $("#home-status");
    const goal = G.nextAlloyGoal();
    let statusGoal = "";
    if (goal && !needsOnboarding()) {
      const have = Math.round(s.alloy);
      statusGoal = have >= goal.cost
        ? `можно «${goal.name}»`
        : `сплав ${have}/${goal.cost} → ${goal.name}`;
    }
    if (homeStatus) {
      homeStatus.textContent = statusGoal
        ? `${statusMeals} · ${statusGoal}`
        : statusMeals;
      homeStatus.classList.toggle("tappable", !!statusGoal && !needsOnboarding());
    }

    const shareBtn = $("#btn-home-share");
    if (shareBtn) {
      const canShare = !needsOnboarding() && !!(s.lastPostcard || lastResolveCard);
      shareBtn.classList.toggle("hidden", !canShare);
    }

    const titles = s.titles || [];
    const titleChip = $("#home-titles");
    if (titleChip) {
      if (titles.length && !needsOnboarding()) {
        titleChip.classList.remove("hidden");
        titleChip.textContent = `Титул: ${titles[titles.length - 1]}`;
      } else {
        titleChip.classList.add("hidden");
      }
    }
    renderFireteam();
    const aboutTitles = $("#about-titles");
    if (aboutTitles) {
      aboutTitles.textContent = titles.length
        ? `Титулы: ${titles.join(" · ")}`
        : "Титулы: пока нет — появятся от недели на посту и дальше.";
    }
    $("#about-norms-later")?.classList.toggle(
      "hidden",
      s.onboarding?.normsMode !== "later"
    );
    const homeNorms = $("#btn-home-norms");
    if (homeNorms) {
      homeNorms.classList.toggle(
        "hidden",
        needsOnboarding() || s.onboarding?.normsMode !== "later"
      );
    }

    const resolveBtn = $("#btn-resolve");
    resolveBtn.disabled = !canResolve;
    resolveBtn.classList.toggle("pulse-soft", readyPostcard && !s.onboarding?.resolveIntroSeen);
    $("#btn-supply").disabled = !!s.dayClosed;
    const baseBtn = $("#btn-base");
    if (baseBtn) baseBtn.disabled = needsOnboarding();
    renderRepeat();
    renderRes();
    renderDtBars();
    const homeActions = document.querySelector(".home-actions");
    if (homeActions) {
      const anyChip = !!homeActions.querySelector(".home-chip:not(.hidden)");
      homeActions.classList.toggle("is-empty", !anyChip);
    }
    renderShop();
    if (document.querySelector('.screen.active[data-screen="diary"]')) renderDiary();
    if (document.querySelector('.screen.active[data-screen="home"]')) {
      syncMainButtonHome();
      maybeShowHomeNudges();
    }
  }

  function renderDiary() {
    const s = G.state;
    const todayLine = s.mealsToday > 0
      ? `${s.mealsToday} поставок · ${Math.round(s.dayKcal)} ккал · Б${Math.round(s.dayProtein)} · Ж${Math.round(s.dayFat)} · У${Math.round(s.dayCarb)}`
      : "Пока пусто — первая поставка зажжёт строку.";
    $("#diary-today-line").textContent = todayLine;
    const list = s.diary || [];
    if (!list.length) {
      $("#diary-list").innerHTML = `<p class="lead">Записи появятся после поставок. Это дневник базы, не аудит.</p>`;
      return;
    }
    $("#diary-list").innerHTML = list.map((e, i) => {
      const on = G.isFavorite(e);
      return `
      <div class="diary-row">
        <div class="diary-top">
          <strong>${e.name}</strong>
          <span class="diary-day">${e.calendarDay || "—"}</span>
        </div>
        <div class="diary-macros">${G.macrosLine(e)}</div>
        <div class="diary-note">${e.note || ""}</div>
        <div class="diary-actions">
          <button class="diary-fav" type="button" data-diary-fav="${i}">${on ? "★ В избранном" : "☆ В избранное"}</button>
          <button class="diary-fav diary-repeat" type="button" data-diary-repeat="${i}" ${s.dayClosed ? "disabled" : ""}>Ещё раз</button>
        </div>
      </div>`;
    }).join("");
    $all("[data-diary-fav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const entry = list[Number(btn.dataset.diaryFav)];
        if (!entry) return;
        const on = G.toggleFavorite(entry);
        showToast(on ? "ИЗБРАННОЕ" : "УБРАНО", on ? "Будет в Поставке." : "Убрано из избранного.");
        haptic("light");
        renderDiary();
        renderMeals();
      });
    });
    $all("[data-diary-repeat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (G.state.dayClosed) return;
        const entry = list[Number(btn.dataset.diaryRepeat)];
        if (!entry) return;
        openConfirm({
          name: entry.name,
          blurb: entry.blurb || "Повтор из дневника",
          kcal: entry.kcal,
          protein: entry.protein,
          fat: entry.fat,
          carb: entry.carb,
          note: entry.note || "Поставка принята.",
          tag: entry.tag || "повтор",
          treat: !!entry.treat,
        }, "diary");
      });
    });
  }

  function renderEmber() {
    const el = $("#streak-ember");
    if (!el) return;
    const n = G.state.streak || 0;
    const level = G.emberLevel();
    el.dataset.level = String(level);
    $("#ember-n").textContent = String(n);
    el.title = n > 0 ? `Серия ${n} — огонёк возвращения` : "Серия пока спит — завтра можно зажечь";
    el.setAttribute("aria-label", n > 0 ? `Серия ${n}` : "Серия 0");
  }

  function renderRepeat() {
    const btn = $("#btn-repeat");
    if (!btn) return;
    const meal = G.state.lastMeal;
    const show = meal && !G.state.dayClosed && !needsOnboarding();
    btn.classList.toggle("hidden", !show);
    if (show) {
      const short = (meal.name || "приём").slice(0, 18);
      btn.textContent = `Ещё · ${short}`;
      btn.title = `${meal.name} · ${G.macrosLine(meal)}`;
    }
  }

  function chipsHtml(gain) {
    const parts = [
      `<span class="chip energy">+${gain.energy} энергия</span>`,
      `<span class="chip alloy">+${gain.alloy} сплав</span>`,
      `<span class="chip logi">+${gain.logi} логистика</span>`,
    ];
    if (gain.corr > 0) parts.push(`<span class="chip corr">+${gain.corr} скверна</span>`);
    return parts.join("");
  }

  function syncFavButton() {
    const btn = $("#btn-fav-toggle");
    if (!btn || !pendingMeal) return;
    const on = G.isFavorite(pendingMeal);
    btn.textContent = on ? "★ В избранном" : "☆ В избранное";
  }

  function renderMeals() {
    const favs = G.state.favorites || [];
    const favEl = $("#fav-meals");
    if (favs.length && !G.state.dayClosed) {
      favEl.innerHTML = `<p class="recent-label">Избранное</p>` + favs.map((m, i) => `
        <button class="meal-btn meal-hero" type="button" data-fav="${i}">
          <strong>★ ${m.name}</strong>
          <span>${G.macrosLine(m)}</span>
        </button>
      `).join("");
      $all("[data-fav]").forEach((btn) => {
        btn.addEventListener("click", () => openConfirm(favs[Number(btn.dataset.fav)]));
      });
      favEl.classList.remove("hidden");
    } else {
      favEl.innerHTML = "";
      favEl.classList.add("hidden");
    }

    const recent = G.state.recentMeals || [];
    const recentEl = $("#recent-meals");
    const favKeys = new Set(favs.map((m) => `${m.name}|${m.kcal}|${m.protein}|${m.fat}|${m.carb}`));
    const recentOnly = recent.filter((m) => !favKeys.has(`${m.name}|${m.kcal}|${m.protein}|${m.fat}|${m.carb}`));
    if (recentOnly.length && !G.state.dayClosed) {
      recentEl.innerHTML = `<p class="recent-label">Быстрый повтор</p>` + recentOnly.map((m, i) => `
        <button class="meal-btn meal-hero" type="button" data-recent="${i}">
          <strong>Ещё раз · ${m.name}</strong>
          <span>${G.macrosLine(m)}</span>
        </button>
      `).join("");
      $all("[data-recent]").forEach((btn) => {
        btn.addEventListener("click", () => openConfirm(recentOnly[Number(btn.dataset.recent)]));
      });
      recentEl.classList.remove("hidden");
    } else {
      recentEl.innerHTML = "";
      recentEl.classList.add("hidden");
    }

    $("#meal-list").innerHTML = G.MEALS.map((m, i) => `
      <button class="meal-btn" type="button" data-meal="${i}">
        <strong>${m.name}</strong>
        <span>${m.blurb} · ${G.macrosLine(m)}</span>
      </button>
    `).join("");
    $all("[data-meal]").forEach((btn) => {
      btn.addEventListener("click", () => openConfirm(G.MEALS[Number(btn.dataset.meal)]));
    });
  }

  function openConfirm(meal, backTo) {
    pendingMeal = { ...meal };
    const gain = G.convertMeal(pendingMeal);
    $("#confirm-name").textContent = pendingMeal.name;
    $("#confirm-lead").textContent = `${pendingMeal.blurb}\n${G.macrosLine(pendingMeal)}`;
    $("#confirm-note").textContent = pendingMeal.note;
    $("#confirm-chips").innerHTML = chipsHtml(gain);
    const back = $('[data-screen="confirm"] [data-back]');
    if (back) back.dataset.back = backTo || "log";
    syncFavButton();
    showScreen("confirm");
    haptic("light");
  }

  function renderCustom() {
    const fields = [
      ["kcal", "Ккал", 50],
      ["protein", "Белок, г", 1],
      ["fat", "Жир, г", 1],
      ["carb", "Углеводы, г", 1],
    ];
    $("#custom-grid").innerHTML = fields.map(([key, label, step]) => `
      <label>${label}</label>
      <div class="stepper">
        <button type="button" data-c="${key}" data-d="-${step}">−</button>
        <div class="n" id="c-${key}">${custom[key]}</div>
        <button type="button" data-c="${key}" data-d="${step}">+</button>
      </div>
    `).join("");
    $all("#custom-grid button").forEach((b) => {
      b.addEventListener("click", () => {
        const key = b.dataset.c;
        custom[key] = Math.max(0, custom[key] + Number(b.dataset.d));
        $(`#c-${key}`).textContent = custom[key];
        updateCustomPreview();
      });
    });
    updateCustomPreview();
  }

  function updateCustomPreview() {
    const meal = { name: "Свой приём", kcal: custom.kcal, protein: custom.protein, fat: custom.fat, carb: custom.carb, note: "Своя поставка принята.", tag: "свой", blurb: "" };
    meal.blurb = G.macrosLine(meal);
    $("#custom-preview").innerHTML = chipsHtml(G.convertMeal(meal));
  }

  function renderShop() {
    const s = G.state;
    $("#shop-hq").textContent = `Уровень ядра: ${s.hqLevel}`;
    $("#shop-alloy").textContent = `Сплав: ${Math.round(s.alloy)}`;
    $("#shop-bonus").textContent = `Бонус добычи: +${Math.round(s.hqBonus * 100)}%`;
    const owned = [`Ядро ${s.hqLevel}`];
    if (s.owned.fabricator) owned.push("Фабрикатор");
    if (s.owned.foundry) owned.push("Плавильня");
    if (s.owned.cargo_bay) owned.push("Грузовой отсек");
    if (s.owned.repair_dock) owned.push("Дрон-ремонт");
    if (s.owned.moss_garden) owned.push("Сад мха");
    const titles = (s.titles || []).join(", ");
    $("#shop-owned").textContent = titles
      ? `На базе: ${owned.join(", ")} · ${titles}`
      : `На базе: ${owned.join(", ")}`;

    const goal = G.nextAlloyGoal();
    const goalEl = $("#alloy-goal");
    if (goal) {
      goalEl.classList.remove("hidden");
      const have = Math.round(s.alloy);
      const need = goal.cost;
      const pct = Math.min(100, Math.round((have / need) * 100));
      $("#alloy-goal-label").textContent = `К «${goal.name}» · белок → сплав`;
      $("#alloy-goal-nums").textContent = have >= need ? "можно строить" : `${have} / ${need}`;
      $("#alloy-goal-fill").style.width = `${pct}%`;
    } else {
      goalEl.classList.add("hidden");
    }

    const ups = G.availableUpgrades();
    const emptyLead = s.hqLevel >= 3
      ? "Постоянные слоты заняты. Можно лампу в руинах или смену очистителей при скверне."
      : "Пока всё построено на этом этапе.";
    $("#upgrade-list").innerHTML = ups.length ? ups.map((u) => `
      <button class="upgrade-btn ${u.repeatable ? "upgrade-soft" : ""}" type="button" data-up="${u.id}" ${s.alloy < u.cost ? "disabled" : ""}>
        <strong>${u.name} · ${u.cost} сплава</strong>
        <span>${u.desc}</span>
      </button>
    `).join("") : `<p class="lead">${emptyLead}</p>`;
    $all("[data-up]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.up;
        if (G.buyUpgrade(id)) {
          haptic("success");
          if (id === "scrub_shift") {
            showToast("ОЧИСТКА", "Смена отработала. Скверна — материал, не вина.");
            showScreen("home");
          } else if (id === "ruin_lamp") {
            showToast("УЮТ", "Лампа в руинах. Просто светло и тепло.");
            showScreen("home");
          } else {
            showToast("УЛУЧШЕНИЕ", "Установлено на базе.");
            showScreen("home");
          }
        }
      });
    });
  }

  function sharePostcard(card) {
    if (!S) return;
    const text = S.postcardText(G.state, card || G.state.lastPostcard || lastResolveCard);
    const mode = S.openShare(text);
    if (mode === "tg") showToast("ОТКРЫТКА", "Выбери чат — без цифр еды.");
    else if (mode === "clipboard") showToast("СКОПИРОВАНО", "Вставь другу в Telegram.");
    else showToast("ОТКРЫТКА", text.split("\n")[0] || "БАСТИОН");
    haptic("light");
  }

  async function shareInvite() {
    if (!S) return;
    // Phase B: real invite token when API flag on; else fantasy Phase A link
    if (Api?.enabled()) {
      try {
        const inv = await Api.createInvite();
        if (inv.ok && inv.data?.startapp) {
          const text = [
            "БАСТИОН — уютная огневая группа без рейтингов и без цифр еды.",
            S.inviteDeepLink(inv.data.startapp),
          ].join("\n");
          const mode = S.openShare(text);
          if (mode === "tg") showToast("ОГНЕВАЯ", "Ссылка-приглашение · без КБЖУ.");
          else if (mode === "clipboard") showToast("СКОПИРОВАНО", "Invite для друга.");
          else showToast("ОГНЕВАЯ", "Открой в Telegram, чтобы поделиться.");
          haptic("light");
          return;
        }
      } catch (_) { /* fall through to Phase A */ }
    }
    const mode = S.openShare(S.inviteText());
    if (mode === "tg") showToast("ПРИГЛАШЕНИЕ", "Без рейтингов и без КБЖУ.");
    else if (mode === "clipboard") showToast("СКОПИРОВАНО", "Ссылка на БАСТИОН.");
    else showToast("ПРИГЛАШЕНИЕ", "Открой в Telegram, чтобы поделиться.");
    haptic("light");
  }

  async function syncPresence(partial) {
    if (!Api?.enabled()) return;
    try {
      await Api.presence({
        calendarDay: G.state.calendarDay,
        ...partial,
      });
    } catch (_) { /* presence is best-effort */ }
  }

  function memberStatus(m) {
    if (m.dayClosed) return { text: "открытка", state: "closed" };
    if (m.loggedToday) return { text: "огонёк", state: "lit" };
    return { text: "тихо", state: "quiet" };
  }

  function memberInitial(m) {
    const raw = (m.displayName || m.username || "?").trim();
    const ch = raw.charAt(0).toUpperCase();
    return /[A-ZА-ЯЁ0-9]/i.test(ch) ? ch : "?";
  }

  function shortName(m, you) {
    if (you) return "Ты";
    const raw = (m.displayName || m.username || "Друг").trim();
    return raw.split(/\s+/)[0].slice(0, 10);
  }

  function renderFireteam() {
    const panel = $("#fireteam-panel");
    if (!panel) return;
    if (!Api?.enabled() || needsOnboarding()) {
      panel.classList.add("hidden");
      return;
    }
    panel.classList.remove("hidden");
    const box = $("#fireteam-members");
    const hint = $("#fireteam-hint");
    const title = $("#fireteam-title");
    const members = fireteamCache?.members || [];
    const meId = S?.readTgUser()?.id;

    panel.classList.toggle("is-solo", !members.length);

    if (!members.length) {
      if (title) title.textContent = "У огонька";
      if (hint) hint.textContent = "Позвать друзей · без цифр еды";
      if (box) box.innerHTML = "";
      return;
    }

    if (title) title.textContent = "Огневая группа";
    if (hint) hint.textContent = `${members.length} из 5 · только присутствие`;
    box.innerHTML = members.map((m, i) => {
      const st = memberStatus(m);
      const you = meId != null && m.tgId === meId;
      const name = shortName(m, you);
      return `<div class="ft-card tone-${i % 5} state-${st.state}${you ? " you" : ""}" title="${name}: ${st.text}">
        <div class="ft-avatar" aria-hidden="true">
          <span>${memberInitial(m)}</span>
          <span class="ft-dot"></span>
        </div>
        <span class="ft-name">${name}</span>
        <span class="ft-status">${st.text}</span>
      </div>`;
    }).join("");
  }

  async function refreshFireteam() {
    if (!Api?.enabled()) return;
    try {
      const res = await Api.getFireteam();
      if (res.ok) {
        fireteamCache = {
          fireteam: res.data?.fireteam || null,
          members: res.data?.members || [],
        };
      }
    } catch (_) { /* ignore */ }
    renderFireteam();
  }

  async function bootFireteamApi() {
    if (!Api?.enabled()) {
      fireteamCache = null;
      renderFireteam();
      return;
    }
    try {
      const sess = await Api.session(tg?.initData || "");
      if (Api.isPreview?.() && sess.ok) {
        // quiet once per session
        try {
          if (!sessionStorage.getItem("bastion_ft_preview_toast")) {
            sessionStorage.setItem("bastion_ft_preview_toast", "1");
            showToast("ОГНЕВАЯ", "Превью группы (без сервера). Выкл. в «О игре».");
          }
        } catch (_) { /* ignore */ }
      }
      const param = S?.readStartParam() || "";
      if (!Api.isPreview?.() && (/^ft_/i.test(param) || /^inv_/i.test(param))) {
        const joined = await Api.join(param);
        if (joined.ok) {
          showToast("ОГНЕВАЯ", "Ты в группе. Без рейтингов и без цифр еды.");
          fireteamCache = {
            fireteam: { id: joined.data?.fireteamId },
            members: joined.data?.members || [],
          };
        }
      }
      await syncPresence({ logged: G.state.mealsToday > 0, dayClosed: !!G.state.dayClosed });
      await refreshFireteam();
    } catch (_) {
      renderFireteam();
    }
  }

  let scrubLeft = 0;

  function hideScrubPlay() {
    $("#scrub-play")?.classList.add("hidden");
    $("#scrub-field")?.classList.remove("done");
  }

  function finishScrubPlay() {
    const field = $("#scrub-field");
    field?.classList.add("done");
    const result = G.completeScrubberPlay();
    hideScrubPlay();
    if (result && result.trimmed > 0) {
      showToast("ОЧИСТКА", `−${result.trimmed} скверны · пакеты в контейнерах.`);
    } else {
      showToast("ОЧИСТКА", "Крыло сверкнуло — уже спокойно.");
    }
    haptic("success");
    refresh();
  }

  function updateScrubHint() {
    const hint = $("#scrub-play-hint");
    if (!hint) return;
    hint.textContent = scrubLeft > 0 ? `Осталось: ${scrubLeft}` : "Чисто. Спасибо.";
  }

  function openScrubPlay() {
    if (needsOnboarding()) return;
    if (!G.canPlayScrubber()) {
      if (G.state.scrubbedToday) {
        showToast("ОЧИСТКА", "Сегодня крыло уже спокойно. Завтра снова.");
      } else {
        showToast("ОЧИСТКА", "Сейчас тихо — угощение или скверна зажгут смену.");
      }
      haptic("light");
      return;
    }
    const field = $("#scrub-field");
    if (!field) return;
    field.innerHTML = "";
    field.classList.remove("done");
    const spots = [
      { left: "12%", top: "18%" },
      { left: "58%", top: "22%" },
      { left: "28%", top: "52%" },
      { left: "64%", top: "58%" },
      { left: "42%", top: "34%" },
    ];
    scrubLeft = spots.length;
    spots.forEach((pos, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scrub-blob";
      btn.style.left = pos.left;
      btn.style.top = pos.top;
      btn.setAttribute("aria-label", `Пакет ${i + 1}`);
      btn.addEventListener("click", () => {
        if (btn.classList.contains("cleared")) return;
        btn.classList.add("cleared");
        scrubLeft = Math.max(0, scrubLeft - 1);
        updateScrubHint();
        haptic("light");
        if (scrubLeft === 0) {
          setTimeout(finishScrubPlay, 220);
        }
      });
      field.appendChild(btn);
    });
    updateScrubHint();
    $("#scrub-play")?.classList.remove("hidden");
    haptic("light");
  }

  function presentResolve(card, opts) {
    if (!card) return;
    lastResolveCard = card;
    G.rememberPostcard(card);
    resolveBrief = !!(opts && opts.brief);
    const firstResolve = !G.state.onboarding?.resolveIntroSeen;
    const streakNow = G.state.streak;
    $("#resolve-lead").textContent = firstResolve
      ? "Первая вечерняя открытка: коротко, тепло, без стыда."
      : (resolveBrief ? "Краткая открытка — и дальше жить." : "Открытка дня, не аудит.");
    $("#resolve-title").textContent = card.auto ? `Ночь дописала · ${card.title}` : card.title;
    $("#resolve-date").textContent = card.calendarDay
      ? `${card.calendarDay} · день ${G.state.day}`
      : `День ${G.state.day}`;
    $("#resolve-stamp-n").textContent = String(streakNow);
    const band = $("#resolve-band");
    if (card.corruptionIn > 0) {
      band.textContent = `${card.bandLabel} · жир дня в работе у очистителей`;
    } else {
      band.textContent = `${card.bandLabel} · день без лишней скверны`;
    }
    band.className = `band ${card.band}`;
    $("#resolve-badges").innerHTML = (card.newBadges || []).map((b) => `<span class="chip energy">${b.name}</span>`).join("");

    const seriesText = card.survived
      ? (streakNow >= 2 ? `Огонёк серии · ${streakNow}` : "Огонёк жив")
      : "Огонёк можно зажечь снова — без стыда";
    const fullRows = [
      ["Снабжение", `${card.mealsToday} поставок · тепло на базе`, false],
      ["Щит", card.energyOk ? "Держал поле" : "Тихий день на посту", !card.energyOk],
      ["Склады", card.logiOk ? "В ритме" : "Чуть просели — ок", !card.logiOk],
      ["Очистка", card.corruptionIn > 0 ? "Контейнеры ушли в смену" : "Без дневной скверны", false],
      ["Угощения", card.mealSoft ? "Честно приняты" : "Без мягких пакетов", false],
      ["Серия", seriesText, !card.survived],
    ];
    const rows = resolveBrief
      ? [
          ["Снабжение", `${card.mealsToday} поставок`, false],
          ["Серия", seriesText, !card.survived],
        ]
      : fullRows;
    $("#resolve-rows").innerHTML = rows.map(([k, v, soft]) => `
      <div class="row ${k === "Серия" && card.survived ? "row-ember" : ""}"><div class="k">${k}</div><div class="v ${soft ? "soft" : "ok"}">${v}</div></div>
    `).join("");
    $("#resolve-lore").textContent = firstResolve
      ? `${card.lore} Завтра можно снова просто логировать — стройка не обязательна.`
      : card.lore;
    $("#btn-resolve-brief").classList.toggle("hidden", resolveBrief);
    const postcard = $("#resolve-postcard");
    postcard?.classList.remove("arrive");
    void postcard?.offsetWidth;
    postcard?.classList.add("arrive");
    G.markResolveIntroSeen();
    hideD1Nudge();
    showScreen("resolve");
    haptic(card.survived ? "success" : "warn");
  }

  function hideD1Nudge() {
    $("#d1-nudge").classList.add("hidden");
  }

  function hideStreakTeach() {
    $("#d3-ember-nudge").classList.add("hidden");
  }

  function hideScrubTeach() {
    $("#d4-scrub-nudge").classList.add("hidden");
  }

  function hideBaseTeach() {
    $("#d5-base-nudge").classList.add("hidden");
  }

  function hideWeekCelebrate() {
    $("#d7-week-nudge").classList.add("hidden");
  }

  function hideSocialTeach() {
    $("#d6-social-nudge").classList.add("hidden");
  }

  function maybeShowHomeNudges() {
    hideD1Nudge();
    hideStreakTeach();
    hideScrubTeach();
    hideBaseTeach();
    hideSocialTeach();
    hideWeekCelebrate();
    // One at a time: D1 → D4 → D3 → D5 → D6 → D7
    if (G.shouldShowD1Nudge()) {
      $("#d1-nudge").classList.remove("hidden");
      return;
    }
    if (G.shouldShowScrubTeach()) {
      $("#d4-scrub-nudge").classList.remove("hidden");
      return;
    }
    if (G.shouldShowStreakTeach()) {
      $("#d3-ember-nudge").classList.remove("hidden");
      return;
    }
    if (G.shouldShowBaseTeach()) {
      $("#d5-base-nudge").classList.remove("hidden");
      return;
    }
    if (G.shouldShowSocialTeach()) {
      $("#d6-social-nudge").classList.remove("hidden");
      return;
    }
    if (G.shouldShowWeekCelebrate()) {
      $("#d7-week-nudge").classList.remove("hidden");
    }
  }

  function showDelight(mealName) {
    const fromBreakfast = /завтрак/i.test(mealName || "");
    $("#delight-title").textContent = fromBreakfast ? "Ядро зажглось от завтрака" : "Ядро зажглось";
    $("#delight-body").textContent = fromBreakfast
      ? "Первая поставка согрела щит. Дальше — столько логов, сколько удобно."
      : "Поставка принята. Щит теплее — можно жить в дневнике дальше.";
    const delight = document.querySelector('[data-screen="ob-delight"]');
    delight?.classList.remove("pulse");
    void delight?.offsetWidth;
    delight?.classList.add("pulse");
    showScreen("ob-delight");
    haptic("success");
  }

  function enterApp({ quiet } = {}) {
    $("#boot").classList.add("hidden");
    G.syncCalendar();
    const pending = G.consumePendingResolve();
    if (pending) presentResolve(pending);
    else showScreen("home");
    if (!quiet) haptic("success");
  }

  function startOnboarding() {
    $("#boot").classList.add("hidden");
    awaitingFirstDelight = true;
    const ob = G.state.onboarding;
    if (!ob.disclaimerOk) showScreen("ob-disclaimer");
    else if (!ob.normsChosen) showScreen("ob-norms");
    else showScreen("ob-first");
  }

  function finishOnboardingToHome() {
    awaitingFirstDelight = false;
    G.completeOnboarding();
    showScreen("home");
    showToast("ПОСТАВКА", "Дневник открыт. Когда удобно — ещё одна.");
    haptic("success");
  }

  function wire() {
    $("#boot-start").addEventListener("click", () => enterApp());

    $("#ob-disclaimer-ok").addEventListener("click", () => {
      G.acceptDisclaimer();
      showScreen("ob-norms");
      haptic("light");
    });

    $("#ob-norms-preset").addEventListener("click", () => {
      G.chooseNorms("preset");
      showScreen("ob-first");
      haptic("light");
    });
    $("#ob-norms-later").addEventListener("click", () => {
      G.chooseNorms("later");
      showScreen("ob-first");
      haptic("light");
    });

    $("#ob-meal-breakfast").addEventListener("click", () => {
      openConfirm(G.MEALS[0], "ob-first");
    });
    $("#ob-meal-other").addEventListener("click", () => {
      const back = $('[data-screen="log"] [data-back]');
      if (back) back.dataset.back = "ob-first";
      showScreen("log");
      haptic("light");
    });
    $("#ob-delight-go").addEventListener("click", () => finishOnboardingToHome());

    $("#btn-supply").addEventListener("click", () => {
      if (G.state.dayClosed) return;
      const back = $('[data-screen="log"] [data-back]');
      if (back) back.dataset.back = "home";
      renderMeals();
      showScreen("log");
      haptic("light");
    });
    $("#btn-repeat").addEventListener("click", () => {
      if (!G.state.lastMeal || G.state.dayClosed) return;
      openConfirm({ ...G.state.lastMeal }, "home");
      haptic("light");
    });
    $("#btn-base").addEventListener("click", () => {
      if (needsOnboarding()) return;
      if (!G.state.onboarding?.baseTeachDone) G.markBaseTeachSeen();
      hideBaseTeach();
      showScreen("base");
      haptic("light");
    });
    $("#btn-diary").addEventListener("click", () => {
      if (needsOnboarding()) return;
      renderDiary();
      showScreen("diary");
      haptic("light");
    });
    $("#btn-home-norms")?.addEventListener("click", () => {
      G.chooseNorms("preset");
      showToast("НОРМЫ", "Пресет 2000 / Б120 / Ж70 / У220 — ориентир, не оценка.");
      haptic("success");
      refresh();
    });
    $("#btn-fireteam-invite")?.addEventListener("click", () => {
      shareInvite();
    });
    const openBaseFromGoal = () => {
      if (needsOnboarding()) return;
      if (!G.state.onboarding?.baseTeachDone) G.markBaseTeachSeen();
      hideBaseTeach();
      showScreen("base");
      haptic("light");
    };
    $("#home-status")?.addEventListener("click", () => {
      if (!$("#home-status")?.classList.contains("tappable")) return;
      openBaseFromGoal();
    });
    $("#dt-toggle").addEventListener("click", () => {
      G.setDtCollapsed(!G.state.ui?.dtCollapsed);
      renderDtBars();
      haptic("light");
    });
    $("#btn-home-share").addEventListener("click", () => {
      sharePostcard(G.state.lastPostcard || lastResolveCard);
    });
    $("#d5-base-peek").addEventListener("click", () => {
      G.markBaseTeachSeen();
      hideBaseTeach();
      showScreen("base");
      showToast("БАЗА", "Игрушка, не задание.");
      haptic("light");
    });
    $("#d5-base-skip").addEventListener("click", () => {
      G.skipBaseTeach();
      hideBaseTeach();
      showToast("БОРТЖУРНАЛ", "Ок. Лог важнее стройки.");
      haptic("light");
      maybeShowHomeNudges();
    });
    $("#d7-week-ok").addEventListener("click", () => {
      G.celebrateWeek();
      hideWeekCelebrate();
      showToast("НЕДЕЛЯ", "Титул «Неделя на посту» · +8 сплава.");
      haptic("success");
      refresh();
    });
    $("#d7-week-share").addEventListener("click", () => {
      G.celebrateWeek();
      hideWeekCelebrate();
      sharePostcard({ title: "Неделя на посту", lore: G.state.log });
      refresh();
    });
    $("#d6-social-invite").addEventListener("click", () => {
      G.markSocialTeachSeen();
      hideSocialTeach();
      shareInvite();
      maybeShowHomeNudges();
    });
    $("#d6-social-skip").addEventListener("click", () => {
      G.skipSocialTeach();
      hideSocialTeach();
      showToast("БОРТЖУРНАЛ", "Ок. Соло тоже крепость.");
      haptic("light");
      maybeShowHomeNudges();
    });
    const scrubPin = $("#pin-scrubber");
    scrubPin?.addEventListener("click", () => openScrubPlay());
    scrubPin?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openScrubPlay();
      }
    });
    $("#scrub-play-skip")?.addEventListener("click", () => {
      hideScrubPlay();
      showToast("ОЧИСТКА", "Можно вернуться, когда будет охота.");
      haptic("light");
    });
    $("#btn-share-postcard").addEventListener("click", () => {
      sharePostcard(lastResolveCard || G.state.lastPostcard);
    });
    $("#btn-about").addEventListener("click", () => {
      showScreen("about");
      haptic("light");
    });
    $("#btn-accept-norms")?.addEventListener("click", () => {
      G.chooseNorms("preset");
      showToast("НОРМЫ", "Пресет 2000 / Б120 / Ж70 / У220 — ориентир, не оценка.");
      haptic("success");
      refresh();
    });
    $("#btn-ft-preview")?.addEventListener("click", () => {
      try {
        const on = localStorage.getItem("bastion_ft_preview") === "1";
        if (on) localStorage.removeItem("bastion_ft_preview");
        else localStorage.setItem("bastion_ft_preview", "1");
        showToast(
          "ОГНЕВАЯ",
          on ? "Превью выкл." : "Превью вкл. — фейковые друзья на home, без сервера."
        );
      } catch (_) {
        showToast("ОГНЕВАЯ", "localStorage недоступен.");
      }
      haptic("light");
      bootFireteamApi();
      showScreen("home");
    });
    $("#btn-reset-save").addEventListener("click", () => {
      const ok = window.confirm("Сбросить локальный прогресс БАСТИОН? Онбординг начнётся снова.");
      if (!ok) return;
      G.reset();
      awaitingFirstDelight = false;
      lastResolveCard = null;
      showToast("СБРОС", "Сейв очищен.");
      haptic("warn");
      startOnboarding();
    });
    $("#btn-resolve").addEventListener("click", () => {
      const card = G.resolveDay();
      presentResolve(card);
      haptic("light");
      if (card) syncPresence({ logged: true, dayClosed: true }).then(() => refreshFireteam());
    });
    $("#d1-nudge-go").addEventListener("click", () => {
      hideD1Nudge();
      const card = G.resolveDay();
      presentResolve(card);
      if (card) syncPresence({ logged: true, dayClosed: true }).then(() => refreshFireteam());
    });
    $("#d1-nudge-later").addEventListener("click", () => {
      G.dismissD1Nudge();
      hideD1Nudge();
      haptic("light");
    });
    $("#d3-ember-ok").addEventListener("click", () => {
      G.markStreakEmberSeen();
      hideStreakTeach();
      showToast("ОГОНЁК", "Пусть горит сколько удобно.");
      haptic("success");
      maybeShowHomeNudges();
    });
    $("#d4-scrub-peek").addEventListener("click", () => {
      hideScrubTeach();
      G.markScrubTeachSeen();
      showScreen("scrub-peek");
      haptic("light");
    });
    $("#d4-scrub-skip").addEventListener("click", () => {
      G.skipScrubTeach();
      hideScrubTeach();
      showToast("БОРТЖУРНАЛ", "Пропуск ок. Очистители никуда не торопят.");
      haptic("light");
      maybeShowHomeNudges();
    });
    $("#scrub-peek-ok").addEventListener("click", () => {
      showToast("ОЧИСТКА", "Скверна в контейнере. Можно просто жить дальше.");
      showScreen("home");
      haptic("success");
    });
    $("#streak-ember").addEventListener("click", () => {
      const n = G.state.streak || 0;
      showToast(
        n > 0 ? `СЕРИЯ ${n}` : "ОГОНЁК СПИТ",
        n > 0 ? "Приятно возвращаться — без долга и стыда." : "Занеси день и закрой открытку — огонёк зажжётся."
      );
      haptic("light");
    });
    $("#btn-next-day").addEventListener("click", () => {
      G.nextDay();
      showScreen("home");
      haptic("light");
    });
    $("#btn-resolve-brief").addEventListener("click", () => {
      G.nextDay();
      showToast("УТРО", "Краткий итог принят. База дышит.");
      showScreen("home");
      haptic("light");
    });
    $("#btn-custom").addEventListener("click", () => {
      renderCustom();
      showScreen("custom");
    });
    $("#btn-custom-go").addEventListener("click", () => {
      openConfirm({
        name: "Свой приём",
        blurb: G.macrosLine(custom),
        kcal: custom.kcal,
        protein: custom.protein,
        fat: custom.fat,
        carb: custom.carb,
        note: "Своя поставка принята. База учитывает честные цифры.",
        tag: "свой",
      });
    });
    $("#btn-fav-toggle").addEventListener("click", () => {
      if (!pendingMeal) return;
      const on = G.toggleFavorite(pendingMeal);
      syncFavButton();
      showToast(on ? "ИЗБРАННОЕ" : "УБРАНО", on ? "До 3 слотов · быстрый повтор в Поставке." : "Больше не в избранном.");
      haptic("light");
      renderMeals();
    });
    $("#btn-accept").addEventListener("click", () => {
      if (!pendingMeal) return;
      const mealName = pendingMeal.name;
      const gain = G.acceptMeal(pendingMeal);
      pendingMeal = null;
      if (awaitingFirstDelight || needsOnboarding()) {
        showDelight(mealName);
        return;
      }
      showToast("ПОСТАВКА ПРИНЯТА", G.toastBody(gain));
      haptic("success");
      renderMeals();
      showScreen("home");
      pulseBaseDelight();
      syncPresence({ logged: true }).then(() => refreshFireteam());
    });

    $all("[data-back]").forEach((b) => {
      b.addEventListener("click", () => showScreen(b.dataset.back));
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        if (needsOnboarding()) return;
        const had = G.syncCalendar();
        if (had) {
          const card = G.consumePendingResolve();
          if (card) presentResolve(card);
        }
        refresh();
        syncPresence({
          logged: G.state.mealsToday > 0,
          dayClosed: !!G.state.dayClosed,
        }).then(() => refreshFireteam());
      }
    });

    // Stage pins → base toy (scrubber stays dedicated)
    $all(".pin").forEach((pin) => {
      if (pin.id === "pin-scrubber") return;
      pin.setAttribute("role", "button");
      pin.tabIndex = 0;
      const openBase = () => {
        if (needsOnboarding()) return;
        if (!G.state.onboarding?.baseTeachDone) G.markBaseTeachSeen();
        hideBaseTeach();
        showScreen("base");
        haptic("light");
      };
      pin.addEventListener("click", openBase);
      pin.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openBase();
        }
      });
    });
  }

  function noteIncomingInvite() {
    if (!S) return;
    const param = S.readStartParam();
    if (!param) return;
    // Phase A ack; Phase B join happens in bootFireteamApi when flag on.
    if (!/^ft_/i.test(param) && param !== "fire" && !/^pc_/i.test(param) && !/^inv_/i.test(param)) return;
    if (Api?.enabled() && (/^ft_/i.test(param) || /^inv_/i.test(param))) return;
    G.state.log = "Кто-то махнул открыткой из Telegram. Пока соло-база — можно просто логировать.";
    G.save();
    try {
      const key = `bastion_invite_toast_${param}`;
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        showToast("ПРИВЕТ", "Открытка дошла. Группа появится позже — без рейтингов.");
      }
    } catch (_) { /* sessionStorage optional */ }
  }

  function boot() {
    initTelegram();
    G.load();
    wire();
    renderMeals();
    refresh();

    let settled = false;
    const settle = (hydrated) => {
      if (settled) return;
      settled = true;
      noteIncomingInvite();
      G.syncCalendar();
      renderMeals();
      refresh();
      if (needsOnboarding()) {
        startOnboarding();
        bootFireteamApi();
        return;
      }
      // Returning player: straight into home (boot splash only for first tap via «ВОЙТИ»)
      enterApp({ quiet: true });
      if (hydrated) {
        showToast("СЕЙВ", "Подтянули прогресс из Telegram Cloud.");
      }
      bootFireteamApi();
    };

    if (tg?.CloudStorage?.getItem && G.loadCloud) {
      G.loadCloud((ok) => settle(!!ok));
      setTimeout(() => settle(false), 900);
    } else {
      settle(false);
    }
  }

  boot();
})();
