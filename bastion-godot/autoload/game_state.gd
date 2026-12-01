extends Node

signal state_changed
signal delivery_delight(gain: Dictionary)
signal toast_requested(title: String, text: String)
signal log_requested(text: String, hot: bool)
signal calendar_synced(had_auto_resolve: bool)

## Absolute КБЖУ → ресурсы (v0.3). Week-1 costs = GDD (120/15/40/200).
## DT = дневные нормы; meal даёт долю от дневного yield.
## OQ-04: календарный день = local YYYY-MM-DD; авто Night Resolve на 00:00.
const KCAL_T := 2000.0
const PROT_T := 120.0
const FAT_T := 70.0
const CARB_T := 220.0
const CORE_CAPACITY := 100.0
const ALLOY_YIELD := 32.0
const LOGISTICS_YIELD := 100.0
## Per-meal soft: жир выше порога даёт «пакет скверны» (delight).
## Night Resolve: OQ-01 day-band CorruptionIn = max(0, day_fat/FAT_T - 1)*100.
const FAT_MEAL_SOFT := 18.0
const CORR_PER_FAT_G := 2.0
const FAT_SAFE := 1.00
const FAT_CONTAMINATED := 1.30
const FAT_HEAVY := 1.60
const ENERGY_UPKEEP := 8.0
const LOGI_UPKEEP := 6.0
const BADGE_STREAKS: Array[int] = [3, 7]
const SAVE_PATH := "user://bastion_save.json"
const SAVE_VERSION := 1

const MEALS: Array[Dictionary] = [
	{
		"name": "Завтрак",
		"blurb": "Овсянка, яйца, кофе",
		"kcal": 450.0, "protein": 28.0, "fat": 14.0, "carb": 48.0,
		"note": "Стабильная утренняя поставка.",
		"tag": "обычный",
	},
	{
		"name": "Обед",
		"blurb": "Курица, рис, овощи",
		"kcal": 700.0, "protein": 45.0, "fat": 18.0, "carb": 70.0,
		"note": "Хороший белок — сплав прибыл.",
		"tag": "обычный",
	},
	{
		"name": "Перекус",
		"blurb": "Йогурт или фрукт",
		"kcal": 200.0, "protein": 12.0, "fat": 5.0, "carb": 24.0,
		"note": "Маленькая, но полезная доставка.",
		"tag": "обычный",
	},
	{
		"name": "Торт",
		"blurb": "Честно заносим угощение",
		"kcal": 480.0, "protein": 6.0, "fat": 26.0, "carb": 58.0,
		"note": "Скверна в контейнере. Очистители будут рады.",
		"tag": "угощение",
		"treat": true,
	},
]

var day: int = 1
var calendar_day: String = ""
var streak: int = 0
var energy: float = 50.0
var alloy: float = 0.0
var logi: float = 40.0
var corr: float = 0.0
var meals_today: int = 0
var day_closed: bool = false
var contaminated_today: bool = false
var day_kcal: float = 0.0
var day_protein: float = 0.0
var day_fat: float = 0.0
var day_carb: float = 0.0
var pending: Dictionary = {}
var hq_level: int = 1
var hq_bonus: float = 0.0
var owned: Dictionary = {"fabricator": false, "foundry": false}
var badges: Dictionary = {"audit_3": false, "audit_7": false}
## Shown once after midnight auto-resolve (or boot catch-up).
var pending_resolve_view: Dictionary = {}
var persist_enabled: bool = false
## Tests can redirect save file.
var save_path_override: String = ""
var _save_timer: Timer


func _ready() -> void:
	# Autoload is named GameState; smoke instantiates an anonymous copy.
	if name == "GameState":
		persist_enabled = true
		bootstrap()
		_save_timer = Timer.new()
		_save_timer.wait_time = 60.0
		_save_timer.autostart = true
		_save_timer.timeout.connect(func () -> void: sync_calendar())
		add_child(_save_timer)
		state_changed.connect(_autosave)


func bootstrap() -> void:
	load_game()
	sync_calendar(true)
	if calendar_day == "":
		calendar_day = local_today()
	save_game()


func _autosave() -> void:
	if persist_enabled:
		save_game()


func _save_path() -> String:
	return save_path_override if save_path_override != "" else SAVE_PATH


func local_today() -> String:
	var t: Dictionary = Time.get_datetime_dict_from_system()
	return "%04d-%02d-%02d" % [int(t.year), int(t.month), int(t.day)]


func add_calendar_days(key: String, delta: int) -> String:
	if key == "":
		key = local_today()
	var parts: PackedStringArray = key.split("-")
	if parts.size() != 3:
		return local_today()
	var unix: int = Time.get_unix_time_from_datetime_dict({
		"year": int(parts[0]),
		"month": int(parts[1]),
		"day": int(parts[2]),
		"hour": 12,
		"minute": 0,
		"second": 0,
	})
	unix += delta * 86400
	var t: Dictionary = Time.get_datetime_dict_from_unix_time(unix)
	return "%04d-%02d-%02d" % [int(t.year), int(t.month), int(t.day)]


func calendar_label() -> String:
	if calendar_day == "":
		return local_today()
	return calendar_day


func to_dict() -> Dictionary:
	return {
		"version": SAVE_VERSION,
		"day": day,
		"calendar_day": calendar_day,
		"streak": streak,
		"energy": energy,
		"alloy": alloy,
		"logi": logi,
		"corr": corr,
		"meals_today": meals_today,
		"day_closed": day_closed,
		"contaminated_today": contaminated_today,
		"day_kcal": day_kcal,
		"day_protein": day_protein,
		"day_fat": day_fat,
		"day_carb": day_carb,
		"hq_level": hq_level,
		"hq_bonus": hq_bonus,
		"owned": owned.duplicate(true),
		"badges": badges.duplicate(true),
		"pending_resolve_view": pending_resolve_view.duplicate(true),
	}


func apply_dict(data: Dictionary) -> void:
	day = int(data.get("day", 1))
	calendar_day = str(data.get("calendar_day", ""))
	streak = int(data.get("streak", 0))
	energy = float(data.get("energy", 50.0))
	alloy = float(data.get("alloy", 0.0))
	logi = float(data.get("logi", 40.0))
	corr = float(data.get("corr", 0.0))
	meals_today = int(data.get("meals_today", 0))
	day_closed = bool(data.get("day_closed", false))
	contaminated_today = bool(data.get("contaminated_today", false))
	day_kcal = float(data.get("day_kcal", 0.0))
	day_protein = float(data.get("day_protein", 0.0))
	day_fat = float(data.get("day_fat", 0.0))
	day_carb = float(data.get("day_carb", 0.0))
	hq_level = int(data.get("hq_level", 1))
	hq_bonus = float(data.get("hq_bonus", 0.0))
	var o: Dictionary = data.get("owned", {})
	owned = {
		"fabricator": bool(o.get("fabricator", false)),
		"foundry": bool(o.get("foundry", false)),
	}
	var b: Dictionary = data.get("badges", {})
	badges = {
		"audit_3": bool(b.get("audit_3", false)),
		"audit_7": bool(b.get("audit_7", false)),
	}
	pending_resolve_view = data.get("pending_resolve_view", {}).duplicate(true)
	pending = {}


func save_game() -> bool:
	var path := _save_path()
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		push_warning("BASTION save failed: %s" % path)
		return false
	f.store_string(JSON.stringify(to_dict(), "\t"))
	return true


func load_game() -> bool:
	var path := _save_path()
	if not FileAccess.file_exists(path):
		return false
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		return false
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	if typeof(parsed) != TYPE_DICTIONARY:
		return false
	apply_dict(parsed)
	return true


func clear_save() -> void:
	var path := _save_path()
	if FileAccess.file_exists(path):
		DirAccess.remove_absolute(path)


func sync_calendar(quiet: bool = false) -> void:
	var today := local_today()
	if calendar_day == "":
		calendar_day = today
		state_changed.emit()
		return
	var had_auto := false
	while calendar_day < today:
		if not day_closed:
			if meals_today > 0:
				var data: Dictionary = resolve_day()
				if not data.is_empty():
					data["auto"] = true
					pending_resolve_view = data
					had_auto = true
			else:
				# Пустой день без поставок — тихий Lost Day (серия гаснет).
				streak = 0
				day_closed = true
		_roll_to_next_calendar_day()
	if had_auto and not quiet:
		toast_requested.emit("НОЧЬ ПРОШЛА", "Итог прошлого дня закрыт автоматически.")
	elif not quiet and had_auto == false and calendar_day == today:
		pass
	calendar_synced.emit(had_auto)
	state_changed.emit()


func _roll_to_next_calendar_day() -> void:
	calendar_day = add_calendar_days(calendar_day if calendar_day != "" else local_today(), 1)
	day += 1
	meals_today = 0
	day_closed = false
	contaminated_today = false
	day_kcal = 0.0
	day_protein = 0.0
	day_fat = 0.0
	day_carb = 0.0
	pending = {}


func has_pending_resolve_view() -> bool:
	return not pending_resolve_view.is_empty()


func consume_pending_resolve_view() -> Dictionary:
	var out: Dictionary = pending_resolve_view.duplicate(true)
	pending_resolve_view = {}
	save_game()
	return out


func convert_meal(meal: Dictionary) -> Dictionary:
	var kcal: float = float(meal.kcal)
	var protein_g: float = float(meal.protein)
	var fat_g: float = float(meal.fat)
	var carb_g: float = float(meal.carb)
	var energy_gain: int = int(round((kcal / KCAL_T) * CORE_CAPACITY))
	var alloy_gain: int = int(round((protein_g / PROT_T) * ALLOY_YIELD * (1.0 + hq_bonus)))
	var logi_gain: int = int(round((carb_g / CARB_T) * LOGISTICS_YIELD))
	var corr_gain: int = int(round(maxf(0.0, fat_g - FAT_MEAL_SOFT) * CORR_PER_FAT_G))
	return {
		"energy": energy_gain,
		"alloy": alloy_gain,
		"logi": logi_gain,
		"corr": corr_gain,
	}


func day_fat_pct() -> float:
	return day_fat / FAT_T


func corruption_in_day() -> float:
	return maxf(0.0, day_fat_pct() - 1.0) * 100.0


func fat_band_id() -> String:
	var p: float = day_fat_pct()
	if p > FAT_HEAVY:
		return "outbreak"
	if p > FAT_CONTAMINATED:
		return "heavy"
	if p > FAT_SAFE:
		return "contaminated"
	return "safe"


func fat_band_label(band: String = "") -> String:
	var id: String = band if band != "" else fat_band_id()
	match id:
		"contaminated":
			return "Загрязнение"
		"heavy":
			return "Тяжёлая скверна"
		"outbreak":
			return "Вспышка"
		_:
			return "Чисто"


func meal_macros_line(meal: Dictionary) -> String:
	return "%d ккал · Б%d · Ж%d · У%d" % [
		int(round(float(meal.kcal))),
		int(round(float(meal.protein))),
		int(round(float(meal.fat))),
		int(round(float(meal.carb))),
	]


func available_upgrades() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if hq_level == 1:
		out.append({
			"id": "hq2",
			"name": "Ядро → уровень 2",
			"desc": "Главный прогресс за белок. +5% к добыче сплава.",
			"cost": 120,
		})
	if not owned.fabricator:
		out.append({
			"id": "fabricator",
			"name": "Фабрикатор",
			"desc": "Здание логистики. Стройка базы ощущается быстрее.",
			"cost": 15,
		})
	if hq_level >= 2 and not owned.foundry:
		out.append({
			"id": "foundry",
			"name": "Плавильня сплава",
			"desc": "Доступна с ядра 2. Ещё +10% к добыче сплава.",
			"cost": 40,
		})
	if hq_level == 2:
		out.append({
			"id": "hq3",
			"name": "Ядро → уровень 3",
			"desc": "Стретч-цель недели. Склады шире, база «взрослее».",
			"cost": 200,
		})
	return out


func buy_upgrade(upgrade_id: String) -> bool:
	var found: Dictionary = {}
	for u in available_upgrades():
		if u.id == upgrade_id:
			found = u
			break
	if found.is_empty():
		return false
	var cost: int = int(found.cost)
	if alloy < cost:
		return false
	alloy -= cost
	match upgrade_id:
		"hq2":
			hq_level = 2
			hq_bonus = 0.05
		"fabricator":
			owned.fabricator = true
		"foundry":
			owned.foundry = true
			hq_bonus += 0.10
		"hq3":
			hq_level = 3
			hq_bonus += 0.05
	state_changed.emit()
	toast_requested.emit("УЛУЧШЕНИЕ", "%s установлено." % found.name)
	log_requested.emit("%s: сплав из белка пошёл в рост базы." % found.name, true)
	return true


func set_pending(meal: Dictionary) -> void:
	pending = meal.duplicate(true)


func accept_pending() -> void:
	if pending.is_empty() or day_closed:
		return
	var meal: Dictionary = pending
	var gain: Dictionary = convert_meal(meal)
	energy += float(gain.energy)
	alloy += float(gain.alloy)
	logi += float(gain.logi)
	corr += float(gain.corr)
	day_kcal += float(meal.kcal)
	day_protein += float(meal.protein)
	day_fat += float(meal.fat)
	day_carb += float(meal.carb)
	meals_today += 1
	if int(gain.corr) > 0:
		contaminated_today = true
	energy = maxf(0.0, energy - ENERGY_UPKEEP)
	logi = maxf(0.0, logi - LOGI_UPKEEP)
	pending = {}
	state_changed.emit()
	delivery_delight.emit(gain)
	var parts: PackedStringArray = []
	if int(gain.energy) > 0:
		parts.append("ядро вспыхнуло")
	if int(gain.alloy) > 0:
		parts.append("сплав принят")
	if int(gain.logi) > 0:
		parts.append("склад пополнился")
	if int(gain.corr) > 0:
		parts.append("скверна ушла в очистку")
	toast_requested.emit("ПОСТАВКА ПРИНЯТА", " · ".join(parts) if parts.size() > 0 else "База отозвалась.")
	log_requested.emit(str(meal.note) + " Смотри: здания кратко подсвечиваются.", true)


func resolve_day() -> Dictionary:
	if meals_today == 0 or day_closed:
		return {}
	var energy_ok: bool = energy >= 35.0
	var logi_ok: bool = logi >= 20.0
	var band: String = fat_band_id()
	var corr_in: float = corruption_in_day()
	var meal_soft: bool = contaminated_today
	var outbreak: bool = band == "outbreak"
	var survived: bool = energy_ok and logi_ok and not outbreak
	var rows: Array = [
		["Снабжение", "%d поставок · %d ккал" % [meals_today, int(round(day_kcal))], false],
		["Щит", "Держал поле" if energy_ok else "Слабый день", not energy_ok],
		["Логистика", "В норме" if logi_ok else "Склады просели", not logi_ok],
		[
			"Очистка",
			"Контейнеры ушли очистителям" if corr_in > 0.0 else "Без дневной скверны",
			corr_in > 0.0,
		],
		[
			"Пакеты",
			"Угощения за день — контейнеры приняты" if meal_soft else "Мягких пакетов не было",
			meal_soft,
		],
		["Серия", "Огонёк жив" if survived else "Завтра начнём снова", not survived],
	]
	var title: String
	var lore: String
	if outbreak:
		title = "Вспышка скверны"
		lore = "Жир ушёл далеко за норму дня. Бастион держит периметр — завтра спокойнее. Это не стыд, это шторм."
	elif not survived:
		title = "День на посту"
		lore = "Вчерашняя буря прошла. Командир ещё на посту."
	elif band == "heavy":
		title = "Тяжёлая очистка"
		lore = "День закрыт. Очистители переработают тяжёлую скверну — честный лог уже помог базе."
	elif band == "contaminated":
		title = "День очистки"
		lore = "Скверна дня — не стыд. Это работа для очистителей. Бастион дышит спокойнее."
	elif meal_soft:
		title = "День снабжения"
		lore = "Пакеты скверны с приёмов ушли в контейнер. По дню — всё чисто. Бастион доволен честностью."
	else:
		title = "День снабжения"
		lore = "День закрыт. Бастион дышит спокойнее."

	streak = streak + 1 if survived else 0
	var new_badges: Array[Dictionary] = _unlock_streak_badges()
	# Align bank toward day CorruptionIn, then night purification pass.
	corr = maxf(corr, corr_in)
	match band:
		"outbreak":
			corr = maxf(0.0, corr - 10.0)
		"heavy":
			corr = maxf(0.0, corr - 18.0)
		"contaminated":
			corr = maxf(0.0, corr - 28.0)
		_:
			corr = maxf(0.0, corr - (20.0 if meal_soft else 8.0))
	day_closed = true
	state_changed.emit()
	if new_badges.size() > 0:
		var names: PackedStringArray = []
		for b in new_badges:
			names.append(str(b.name))
		toast_requested.emit("ЗНАК СЕРИИ", " · ".join(names))
	return {
		"title": title,
		"lore": lore,
		"rows": rows,
		"survived": survived,
		"fat_band": band,
		"fat_band_label": fat_band_label(band),
		"corruption_in": corr_in,
		"day_fat": day_fat,
		"new_badges": new_badges,
		"calendar_day": calendar_day,
		"auto": false,
	}


func _unlock_streak_badges() -> Array[Dictionary]:
	var unlocked: Array[Dictionary] = []
	for n in BADGE_STREAKS:
		var key := "audit_%d" % n
		if streak >= n and not bool(badges.get(key, false)):
			badges[key] = true
			var badge := {
				"id": key,
				"name": "Аудит %d" % n,
				"desc": "Серия %d дней снабжения" % n,
			}
			unlocked.append(badge)
			log_requested.emit("Знак «%s»: %s." % [badge.name, badge.desc], true)
	return unlocked


func next_day() -> void:
	## После итога: раннее «утро» следующего календарного дня (slice QoL / OQ-04 close early).
	if not day_closed:
		return
	_roll_to_next_calendar_day()
	state_changed.emit()
	if streak > 0:
		log_requested.emit("Доброе утро (%s). Серия %d. Ядро ждёт завтрак." % [calendar_day, streak], false)
	else:
		log_requested.emit("Доброе утро (%s), командир. Ядро ждёт завтрак." % calendar_day, false)


func can_resolve() -> bool:
	return meals_today > 0 and not day_closed


func make_custom_meal(kcal: float, protein: float, fat: float, carb: float) -> Dictionary:
	var meal := {
		"name": "Свой приём",
		"kcal": kcal,
		"protein": protein,
		"fat": fat,
		"carb": carb,
		"note": "Своя поставка принята. База учитывает честные цифры.",
		"tag": "свой",
	}
	meal["blurb"] = meal_macros_line(meal)
	return meal


func owned_summary() -> Array[String]:
	var out: Array[String] = ["Ядро %d" % hq_level]
	if owned.fabricator:
		out.append("Фабрикатор")
	if owned.foundry:
		out.append("Плавильня")
	return out
