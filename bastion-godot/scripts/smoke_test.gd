extends SceneTree

# Run: godot --headless --path . -s scripts/smoke_test.gd

func _init() -> void:
	call_deferred("_run")


func _run() -> void:
	var gs = load("res://autoload/game_state.gd").new()
	root.add_child(gs)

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

	print(
		"SMOKE_OK alloy=", gs.alloy,
		" hq=", gs.hq_level,
		" lunch_alloy=", g1.alloy,
		" cake_corr=", g_cake.corr,
		" band=", dirty.fat_band,
		" badge3=", gs.badges.audit_3
	)
	quit(0)
