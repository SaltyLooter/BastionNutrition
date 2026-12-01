extends Node

signal state_changed
signal delivery_delight(gain: Dictionary)
signal toast_requested(title: String, text: String)
signal log_requested(text: String, hot: bool)

## Absolute КБЖУ → ресурсы (v0.3). Week-1 costs = GDD (120/15/40/200).
## DT = дневные нормы; meal даёт долю от дневного yield.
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
	day += 1
	meals_today = 0
	day_closed = false
	contaminated_today = false
	day_kcal = 0.0
	day_protein = 0.0
	day_fat = 0.0
	day_carb = 0.0
	pending = {}
	state_changed.emit()
	if streak > 0:
		log_requested.emit("Доброе утро. Серия %d. Ядро ждёт завтрак." % streak, false)
	else:
		log_requested.emit("Доброе утро, командир. Ядро ждёт завтрак.", false)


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
