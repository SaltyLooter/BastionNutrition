extends SceneTree

# Run: godot --headless --path . -s scripts/smoke_test.gd

func _init() -> void:
	call_deferred("_run")


func _run() -> void:
	var gs = load("res://autoload/game_state.gd").new()
	root.add_child(gs)
	gs.persist_enabled = false
	gs.save_path_override = "user://bastion_smoke_save.json"
	gs.clear_save()
	gs.calendar_day = gs.local_today()

	var lunch: Dictionary = gs.MEALS[1]
	var cake: Dictionary = gs.MEALS[3]
	var g1: Dictionary = gs.convert_meal(lunch)
	assert(int(lunch.kcal) >= 100)
	assert(int(g1.energy) > 0)
	assert(int(g1.alloy) > 0)
	# Absolute: ~45g protein / 120 DT * 32 ≈ 12 alloy
	assert(int(g1.alloy) >= 8 and int(g1.alloy) <= 20)

	gs.set_pending(lunch)
	gs.accept_pending()
	assert(gs.meals_today == 1)
	assert(gs.alloy > 0)
	assert(gs.day_fat > 0.0)

	var g_cake: Dictionary = gs.convert_meal(cake)
	assert(int(g_cake.corr) > 0)
	gs.set_pending(cake)
	gs.accept_pending()
	assert(gs.corr > 0)
	assert(gs.contaminated_today)
	# Lunch 18 + cake 26 = 44g fat → still Safe day-band; meal soft still fires.
	assert(gs.day_fat < gs.FAT_T)

	gs.energy = 80.0
	gs.logi = 50.0
	var resolved: Dictionary = gs.resolve_day()
	assert(not resolved.is_empty())
	assert(resolved.has("fat_band"))
	assert(str(resolved.fat_band) == "safe")
	assert(gs.day_closed)
	assert(gs.streak == 1)

	gs.next_day()
	assert(gs.day == 2)
	assert(not gs.day_closed)
	assert(is_equal_approx(gs.day_fat, 0.0))
	assert(gs.calendar_day == gs.add_calendar_days(gs.local_today(), 1))

	gs.alloy = 120.0
	assert(gs.buy_upgrade("hq2"))
	assert(gs.hq_level == 2)

	# Contaminated day-band: 3× cake = 78g fat / 70 DT ≈ 111%.
	for _i in 3:
		gs.set_pending(cake)
		gs.accept_pending()
	assert(gs.fat_band_id() == "contaminated")
	gs.energy = 80.0
	gs.logi = 50.0
	var dirty: Dictionary = gs.resolve_day()
	assert(str(dirty.fat_band) == "contaminated")
	assert(float(dirty.corruption_in) > 0.0)
	assert(gs.streak == 2)

	gs.next_day()
	# Unlock Аудит 3 on next survived resolve.
	gs.streak = 2
	gs.set_pending(lunch)
	gs.accept_pending()
	gs.energy = 80.0
	gs.logi = 50.0
	var badge_day: Dictionary = gs.resolve_day()
	assert(gs.streak == 3)
	assert(bool(gs.badges.audit_3))
	assert(badge_day.new_badges.size() >= 1)

	var custom = gs.make_custom_meal(650.0, 40.0, 22.0, 60.0)
	assert("ккал" in str(custom.blurb))
	var gc = gs.convert_meal(custom)
	assert(int(gc.alloy) > 0)

	# --- Persist ---
	gs.persist_enabled = true
	assert(gs.save_game())
	var alloy_saved: float = gs.alloy
	var hq_saved: int = gs.hq_level
	var streak_saved: int = gs.streak
	var cal_saved: String = gs.calendar_day

	var gs2 = load("res://autoload/game_state.gd").new()
	root.add_child(gs2)
	gs2.persist_enabled = false
	gs2.save_path_override = "user://bastion_smoke_save.json"
	assert(gs2.load_game())
	assert(is_equal_approx(gs2.alloy, alloy_saved))
	assert(gs2.hq_level == hq_saved)
	assert(gs2.streak == streak_saved)
	assert(gs2.calendar_day == cal_saved)
	assert(bool(gs2.badges.audit_3))

	# --- Calendar catch-up: yesterday open with meals → auto resolve + roll to today ---
	gs2.calendar_day = gs2.add_calendar_days(gs2.local_today(), -1)
	gs2.day_closed = false
	gs2.meals_today = 1
	gs2.day_kcal = 700.0
	gs2.day_fat = 40.0
	gs2.day_protein = 45.0
	gs2.day_carb = 70.0
	gs2.contaminated_today = false
	gs2.energy = 80.0
	gs2.logi = 50.0
	gs2.pending_resolve_view = {}
	var day_before: int = gs2.day
	gs2.sync_calendar(true)
	assert(gs2.calendar_day == gs2.local_today())
	assert(gs2.day == day_before + 1)
	assert(gs2.has_pending_resolve_view())
	var auto_card: Dictionary = gs2.consume_pending_resolve_view()
	assert(bool(auto_card.get("auto", false)))
	assert(not gs2.has_pending_resolve_view())

	# Empty missed day breaks streak.
	gs2.calendar_day = gs2.add_calendar_days(gs2.local_today(), -1)
	gs2.day_closed = false
	gs2.meals_today = 0
	gs2.streak = 4
	gs2.sync_calendar(true)
	assert(gs2.calendar_day == gs2.local_today())
	assert(gs2.streak == 0)

	gs.clear_save()
	print(
		"SMOKE_OK alloy=", gs.alloy,
		" hq=", gs.hq_level,
		" lunch_alloy=", g1.alloy,
		" cake_corr=", g_cake.corr,
		" band=", dirty.fat_band,
		" badge3=", gs.badges.audit_3,
		" persist=1 calendar=1"
	)
	quit(0)
