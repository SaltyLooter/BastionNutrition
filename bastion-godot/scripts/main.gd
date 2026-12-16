extends Control

const COL_BG := Color("0a0b10")
const COL_PANEL := Color("12151c")
const COL_PANEL2 := Color("1a1f28")
const COL_LINE := Color("3a4250")
const COL_TEXT := Color("e8e2d8")
const COL_MUTED := Color("a8b0bb")
const COL_AMBER := Color("d4893a")
const COL_TEAL := Color("3a9e96")
const COL_BLUE := Color("6ea8ef")
const COL_GREEN := Color("8fb84f")
const COL_ROSE := Color("b84f78")

var _screens: Dictionary = {}
var _day_label: Label
var _ember: TextureRect
var _res_labels: Dictionary = {}
var _log_label: Label
var _toast: PanelContainer
var _toast_title: Label
var _toast_body: Label
var _btn_resolve: Button
var _fog: TextureRect
var _shield: CanvasItem
var _crate: ColorRect
var _pulse_amber: ColorRect
var _pulse_teal: ColorRect
var _flash: ColorRect
var _hq: TextureRect
var _cargo: TextureRect
var _clean: TextureRect
var _fabricator_col: Control
var _foundry_col: Control
var _hq_label: Label
var _hq_pin: Control
var _boot: Control
var _confirm_name: Label
var _confirm_lead: Label
var _confirm_note: Label
var _confirm_chips: HFlowContainer
var _shop_hq: Label
var _shop_alloy: Label
var _shop_bonus: Label
var _upgrade_list: VBoxContainer
var _owned_list: Label
var _resolve_title: Label
var _resolve_band: Label
var _resolve_badges: HFlowContainer
var _resolve_lore: Label
var _resolve_list: VBoxContainer
var _meals_hint: Label
var _pop_layer: Control
var _world: Control
var _aura: CanvasItem
var _custom_vals: Dictionary = {"kcal": 600.0, "protein": 35.0, "fat": 20.0, "carb": 55.0}
var _custom_labels: Dictionary = {}
var _custom_preview: HFlowContainer
var _tex_hq: Texture2D
var _tex_cargo: Texture2D
var _tex_clean: Texture2D
var _tex_fabricator: Texture2D
var _tex_foundry: Texture2D
var _tex_ward: Texture2D
var _tex_ember: Texture2D
var _tex_key: Texture2D
var _tex_fog: Texture2D
var _tex_pulse: Texture2D
var _font_display: Font
var _font_body: Font
var _ui_root: VBoxContainer


func _ready() -> void:
	var win := get_window()
	win.size = Vector2i(900, 1600)
	win.min_size = Vector2i(720, 1280)
	win.content_scale_factor = 1.0
	_load_textures()
	_build_ui()
	GameState.state_changed.connect(_refresh)
	GameState.delivery_delight.connect(_on_delight)
	GameState.toast_requested.connect(_show_toast)
	GameState.log_requested.connect(_set_log)
	GameState.calendar_synced.connect(_on_calendar_synced)
	_refresh()
	_show_screen("home")
	_show_boot(true)
	_start_idle_motion()


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_IN or what == NOTIFICATION_WM_WINDOW_FOCUS_IN:
		GameState.sync_calendar()


func _on_calendar_synced(had_auto_resolve: bool) -> void:
	_refresh()
	if had_auto_resolve and GameState.has_pending_resolve_view() and (_boot == null or not _boot.visible):
		_present_resolve(GameState.consume_pending_resolve_view())


func _load_textures() -> void:
	_tex_hq = load("res://assets/buildings/sprite-hq.png")
	_tex_cargo = load("res://assets/buildings/sprite-warehouse.png")
	_tex_clean = load("res://assets/buildings/sprite-scrubber.png")
	_tex_fabricator = load("res://assets/buildings/sprite-fabricator.png")
	_tex_foundry = load("res://assets/buildings/sprite-foundry.png")
	_tex_ward = load("res://assets/buildings/sprite-ward.png")
	_tex_ember = load("res://assets/vfx/vfx-streak-ember.jpg")
	_tex_key = load("res://assets/key-art-bastion.jpg")
	_tex_fog = load("res://assets/vfx/vfx-corruption-fog.jpg")
	_tex_pulse = load("res://assets/vfx/vfx-delivery-pulse.jpg")
	_font_display = load("res://assets/fonts/PressStart2P-Regular.ttf")
	_font_body = load("res://assets/fonts/Manrope-Variable.ttf")


func _start_idle_motion() -> void:
	if _hq:
		var bob := create_tween()
		bob.set_loops()
		bob.tween_property(_hq, "modulate", Color(1.08, 1.04, 0.95, 1.0), 2.2).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		bob.tween_property(_hq, "modulate", Color(1.0, 1.0, 1.0, 1.0), 2.2).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	if _aura:
		var glow := create_tween()
		glow.set_loops()
		glow.tween_property(_aura, "modulate:a", 0.42, 2.0).set_trans(Tween.TRANS_SINE)
		glow.tween_property(_aura, "modulate:a", 0.24, 2.0).set_trans(Tween.TRANS_SINE)
	if _shield:
		var ring := create_tween()
		ring.set_loops()
		ring.tween_property(_shield, "modulate:a", 0.9, 2.6).set_trans(Tween.TRANS_SINE)
		ring.tween_property(_shield, "modulate:a", 0.5, 2.6).set_trans(Tween.TRANS_SINE)


func _build_ui() -> void:
	set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	_ui_root = VBoxContainer.new()
	_ui_root.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	_ui_root.add_theme_constant_override("separation", 0)
	add_child(_ui_root)
	_ui_root.add_child(_build_top())
	_ui_root.add_child(_build_resources())
	var stack := Control.new()
	stack.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_ui_root.add_child(stack)
	_screens["home"] = _build_home(stack)
	_screens["log"] = _build_log(stack)
	_screens["custom"] = _build_custom(stack)
	_screens["confirm"] = _build_confirm(stack)
	_screens["base"] = _build_base(stack)
	_screens["resolve"] = _build_resolve(stack)
	_boot = _build_boot()
	add_child(_boot)


func _build_top() -> PanelContainer:
	var wrap := _bar_panel()
	var inner := HBoxContainer.new()
	inner.alignment = BoxContainer.ALIGNMENT_CENTER
	var logo := _make_label("БАСТИОН", 14, COL_AMBER, true)
	logo.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	inner.add_child(logo)
	var day_box := HBoxContainer.new()
	day_box.add_theme_constant_override("separation", 10)
	_ember = TextureRect.new()
	_ember.texture = _tex_ember
	_ember.custom_minimum_size = Vector2(28, 34)
	_ember.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_ember.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_ember.modulate.a = 0.0
	day_box.add_child(_ember)
	_day_label = _make_label("День 1", 18, COL_MUTED)
	day_box.add_child(_day_label)
	inner.add_child(day_box)
	wrap.add_child(_margin(inner, 14, 24))
	return wrap


func _build_resources() -> PanelContainer:
	var wrap := _bar_panel()
	var grid := HBoxContainer.new()
	grid.add_theme_constant_override("separation", 8)
	var keys := [
		["energy", "Энергия", COL_AMBER],
		["alloy", "Сплав", COL_BLUE],
		["logi", "Логистика", COL_GREEN],
		["corr", "Скверна", COL_ROSE],
	]
	for item in keys:
		var cell := PanelContainer.new()
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var sb := StyleBoxFlat.new()
		sb.bg_color = Color("1a1f28")
		sb.border_color = Color(item[2].r, item[2].g, item[2].b, 0.5)
		sb.set_border_width_all(1)
		sb.set_corner_radius_all(10)
		cell.add_theme_stylebox_override("panel", sb)
		var v := VBoxContainer.new()
		v.alignment = BoxContainer.ALIGNMENT_CENTER
		v.add_theme_constant_override("separation", 2)
		var val := _make_label("0", 26, item[2])
		val.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		var cap := _make_label(item[1], 14, COL_MUTED)
		cap.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		v.add_child(val)
		v.add_child(cap)
		cell.add_child(_margin(v, 10, 6))
		grid.add_child(cell)
		_res_labels[item[0]] = val
	wrap.add_child(_margin(grid, 10, 16))
	return wrap


func _bar_panel() -> PanelContainer:
	var wrap := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.05, 0.06, 0.08, 0.94)
	sb.border_width_bottom = 1
	sb.border_color = Color(0.83, 0.54, 0.23, 0.22)
	wrap.add_theme_stylebox_override("panel", sb)
	return wrap


func _build_home(parent: Control) -> Control:
	var screen := VBoxContainer.new()
	screen.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	screen.add_theme_constant_override("separation", 0)
	parent.add_child(screen)

	_world = Control.new()
	_world.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_world.clip_contents = true
	screen.add_child(_world)

	# Flat calm stage — contrast comes from lifted sprites, not stacked washes
	var sky := ColorRect.new()
	sky.color = Color("1c222c")
	sky.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	_world.add_child(sky)

	var ground := ColorRect.new()
	ground.color = Color("171c24")
	ground.anchor_left = 0.0
	ground.anchor_right = 1.0
	ground.anchor_top = 0.72
	ground.anchor_bottom = 1.0
	_world.add_child(ground)

	var ground_line := ColorRect.new()
	ground_line.color = Color(0.83, 0.54, 0.23, 0.2)
	ground_line.anchor_left = 0.12
	ground_line.anchor_right = 0.88
	ground_line.anchor_top = 0.72
	ground_line.anchor_bottom = 0.724
	ground_line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_world.add_child(ground_line)

	_aura = null

	# Hollow ward ring (border only, low contrast)
	var shield_panel := Panel.new()
	var shield_sb := StyleBoxFlat.new()
	shield_sb.bg_color = Color(0.23, 0.62, 0.59, 0.015)
	shield_sb.border_color = Color(0.55, 0.85, 0.82, 0.28)
	shield_sb.set_border_width_all(2)
	shield_sb.set_corner_radius_all(999)
	shield_panel.add_theme_stylebox_override("panel", shield_sb)
	shield_panel.anchor_left = 0.1
	shield_panel.anchor_right = 0.9
	shield_panel.anchor_top = 0.04
	shield_panel.anchor_bottom = 0.7
	shield_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_world.add_child(shield_panel)
	_shield = shield_panel

	_fog = TextureRect.new()
	_fog.texture = _tex_fog
	_fog.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_fog.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_fog.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	_fog.modulate = Color(1.0, 0.7, 0.85, 0.0)
	_fog.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_world.add_child(_fog)

	var city := Control.new()
	city.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	city.anchor_bottom = 0.82
	_world.add_child(city)

	var cargo_box := _building_pin(_tex_cargo, "Склад", Vector2(0.0, 0.18), Vector2(0.36, 0.92))
	_cargo = cargo_box.get_meta("sprite")
	city.add_child(cargo_box)

	var hq_box := _building_pin(_tex_hq, "Ядро 1", Vector2(0.26, 0.0), Vector2(0.74, 0.96), true)
	_hq_pin = hq_box
	_hq = hq_box.get_meta("sprite")
	_hq.pivot_offset = Vector2(120, 220)
	_hq_label = hq_box.get_meta("label")
	city.add_child(hq_box)

	var clean_box := _building_pin(_tex_clean, "Очистка", Vector2(0.64, 0.18), Vector2(1.0, 0.92))
	_clean = clean_box.get_meta("sprite")
	city.add_child(clean_box)

	_fabricator_col = _building_pin(_tex_fabricator, "Фабрикатор", Vector2(0.1, 0.7), Vector2(0.38, 1.0))
	_fabricator_col.visible = false
	city.add_child(_fabricator_col)

	_foundry_col = _building_pin(_tex_foundry, "Плавильня", Vector2(0.62, 0.7), Vector2(0.9, 1.0))
	_foundry_col.visible = false
	city.add_child(_foundry_col)

	_crate = ColorRect.new()
	_crate.color = Color("c98736")
	_crate.size = Vector2(56, 46)
	_crate.modulate.a = 0.0
	_crate.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_world.add_child(_crate)

	_pulse_amber = ColorRect.new()
	_pulse_amber.color = Color(0.83, 0.54, 0.23, 0.0)
	_pulse_amber.size = Vector2(120, 120)
	_pulse_amber.pivot_offset = Vector2(60, 60)
	_pulse_amber.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_world.add_child(_pulse_amber)

	_pulse_teal = ColorRect.new()
	_pulse_teal.color = Color(0.23, 0.62, 0.59, 0.0)
	_pulse_teal.size = Vector2(120, 120)
	_pulse_teal.pivot_offset = Vector2(60, 60)
	_pulse_teal.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_world.add_child(_pulse_teal)

	_flash = ColorRect.new()
	_flash.color = Color(0.83, 0.54, 0.23, 0.0)
	_flash.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	_flash.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_world.add_child(_flash)

	_pop_layer = Control.new()
	_pop_layer.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	_pop_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_world.add_child(_pop_layer)

	_log_label = _make_label("Бортжурнал: ядро ждёт первую поставку.", 20, COL_MUTED)
	_log_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	var log_panel := PanelContainer.new()
	var lsb := StyleBoxFlat.new()
	lsb.bg_color = Color(0.12, 0.14, 0.18, 0.92)
	lsb.border_color = Color(0.83, 0.54, 0.23, 0.28)
	lsb.set_border_width_all(1)
	lsb.set_corner_radius_all(12)
	log_panel.add_theme_stylebox_override("panel", lsb)
	log_panel.anchor_left = 0.04
	log_panel.anchor_right = 0.96
	log_panel.anchor_top = 0.84
	log_panel.anchor_bottom = 0.98
	log_panel.add_child(_margin(_log_label, 12, 14))
	_world.add_child(log_panel)

	_toast = _styled_panel(Color("12151c"))
	_toast.visible = false
	var tsb: StyleBoxFlat = _toast.get_theme_stylebox("panel").duplicate()
	tsb.border_color = COL_AMBER
	tsb.set_border_width_all(3)
	_toast.add_theme_stylebox_override("panel", tsb)
	_toast.anchor_left = 0.08
	_toast.anchor_right = 0.92
	_toast.anchor_top = 0.32
	_toast.anchor_bottom = 0.48
	var tv := VBoxContainer.new()
	_toast_title = _make_label("ПОСТАВКА", 20, COL_AMBER)
	_toast_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_body = _make_label("Принята.", 26, COL_TEXT)
	_toast_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tv.add_child(_toast_title)
	tv.add_child(_toast_body)
	_toast.add_child(_margin(tv, 24, 26))
	_world.add_child(_toast)

	var dock_wrap := _make_dock()
	var dock: VBoxContainer = dock_wrap.get_meta("box")
	_meals_hint = _make_label("Сегодня поставок: 0", 16, COL_MUTED)
	_meals_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	dock.add_child(_meals_hint)
	var supply := _main_button("ПОСТАВКА", "Занести приём пищи")
	supply.pressed.connect(_on_supply_pressed)
	dock.add_child(supply)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	var base_btn := _quiet_button("Смотреть базу")
	base_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	base_btn.pressed.connect(func () -> void:
		_refresh()
		_show_screen("base")
	)
	_btn_resolve = _quiet_button("Итог дня")
	_btn_resolve.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_btn_resolve.pressed.connect(_open_resolve)
	row.add_child(base_btn)
	row.add_child(_btn_resolve)
	dock.add_child(row)
	screen.add_child(dock_wrap)
	return screen


func _building_pin(tex: Texture2D, caption: String, top_left: Vector2, bottom_right: Vector2, hero: bool = false) -> Control:
	var pin := Control.new()
	pin.anchor_left = top_left.x
	pin.anchor_top = top_left.y
	pin.anchor_right = bottom_right.x
	pin.anchor_bottom = bottom_right.y

	var shadow := ColorRect.new()
	shadow.color = Color(0, 0, 0, 0.28)
	shadow.anchor_left = 0.2
	shadow.anchor_right = 0.8
	shadow.anchor_top = 0.82
	shadow.anchor_bottom = 0.9
	shadow.mouse_filter = Control.MOUSE_FILTER_IGNORE
	pin.add_child(shadow)

	var sprite := TextureRect.new()
	sprite.texture = tex
	sprite.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	sprite.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	sprite.anchor_left = 0.0
	sprite.anchor_right = 1.0
	sprite.anchor_top = 0.0
	sprite.anchor_bottom = 0.8
	sprite.pivot_offset = Vector2(100, 200)
	sprite.modulate = Color(1.02, 1.01, 1.0)
	pin.add_child(sprite)

	var label_wrap := PanelContainer.new()
	label_wrap.anchor_left = 0.1
	label_wrap.anchor_right = 0.9
	label_wrap.anchor_top = 0.8
	label_wrap.anchor_bottom = 0.98
	var lsb := StyleBoxFlat.new()
	lsb.bg_color = Color(0.12, 0.14, 0.18, 0.92)
	lsb.border_color = Color(0.83, 0.54, 0.23, 0.35)
	lsb.set_border_width_all(1)
	lsb.set_corner_radius_all(8)
	label_wrap.add_theme_stylebox_override("panel", lsb)
	var label := _make_label(caption, 18 if hero else 16, COL_TEXT)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label_wrap.add_child(_margin(label, 6, 8))
	pin.add_child(label_wrap)

	pin.set_meta("sprite", sprite)
	pin.set_meta("label", label)
	return pin


func _build_boot() -> Control:
	var overlay := ColorRect.new()
	overlay.color = Color("0a0b10")
	overlay.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	overlay.mouse_filter = Control.MOUSE_FILTER_STOP
	overlay.z_index = 100

	var art := TextureRect.new()
	art.texture = _tex_key
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	art.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	art.modulate = Color(1, 1, 1, 0.92)
	overlay.add_child(art)

	var veil := ColorRect.new()
	veil.color = Color(0.04, 0.04, 0.06, 0.45)
	veil.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	veil.mouse_filter = Control.MOUSE_FILTER_IGNORE
	overlay.add_child(veil)

	var box := VBoxContainer.new()
	box.anchor_left = 0.08
	box.anchor_right = 0.92
	box.anchor_top = 0.62
	box.anchor_bottom = 0.92
	box.add_theme_constant_override("separation", 16)
	overlay.add_child(box)

	var title := _make_label("БАСТИОН", 22, COL_AMBER, true)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(title)
	var sub := _make_label("Каждый приём пищи — ход выживания крепости.", 22, COL_TEXT)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(sub)
	var start := _main_button("ВХОД", "Начать снабжение")
	start.pressed.connect(func () -> void:
		_show_boot(false)
		GameState.sync_calendar()
		if GameState.has_pending_resolve_view():
			_present_resolve(GameState.consume_pending_resolve_view())
	)
	box.add_child(start)
	return overlay


func _show_boot(show_it: bool) -> void:
	if _boot == null:
		return
	_boot.visible = show_it
	_ui_root.modulate.a = 0.35 if show_it else 1.0


func _build_log(parent: Control) -> Control:
	var screen := VBoxContainer.new()
	screen.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	parent.add_child(screen)
	var body := _scroll_body()
	var box: VBoxContainer = body.get_meta("box")
	box.add_child(_make_label("Новая поставка", 34, COL_TEXT))
	box.add_child(_make_label("Пресеты с реальными КБЖУ или свой ввод в граммах/ккал.", 20, COL_MUTED))
	for meal in GameState.MEALS:
		var m: Dictionary = meal
		box.add_child(_meal_card(m))
	var custom_btn := _quiet_button("+ Свой приём (ккал / Б / Ж / У)")
	custom_btn.custom_minimum_size = Vector2(0, 72)
	custom_btn.pressed.connect(func () -> void:
		_sync_custom_labels()
		_refresh_custom_preview()
		_show_screen("custom")
	)
	box.add_child(custom_btn)
	screen.add_child(body)
	var dock_wrap := _make_dock()
	var dock: VBoxContainer = dock_wrap.get_meta("box")
	var back := _quiet_button("Назад")
	back.pressed.connect(func () -> void: _show_screen("home"))
	dock.add_child(back)
	screen.add_child(dock_wrap)
	return screen


func _meal_card(meal: Dictionary) -> PanelContainer:
	var card := _styled_panel(COL_PANEL2)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	var head := HBoxContainer.new()
	var title := _make_label(str(meal.name), 24, COL_TEXT)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var tag := _make_label(str(meal.tag), 16, COL_MUTED)
	head.add_child(title)
	head.add_child(tag)
	v.add_child(head)
	v.add_child(_make_label(str(meal.blurb), 18, COL_MUTED))
	v.add_child(_make_label(GameState.meal_macros_line(meal), 16, COL_AMBER))
	var chips := HFlowContainer.new()
	chips.add_theme_constant_override("h_separation", 8)
	chips.add_theme_constant_override("v_separation", 8)
	var g: Dictionary = GameState.convert_meal(meal)
	chips.add_child(_chip("+%d эн" % int(g.energy), COL_AMBER))
	chips.add_child(_chip("+%d спл" % int(g.alloy), COL_BLUE))
	chips.add_child(_chip("+%d лог" % int(g.logi), COL_GREEN))
	if int(g.corr) > 0:
		chips.add_child(_chip("+%d скв" % int(g.corr), COL_ROSE))
	v.add_child(chips)
	var go := _quiet_button("Выбрать")
	go.pressed.connect(_open_confirm.bind(meal))
	v.add_child(go)
	card.add_child(_margin(v, 16, 16))
	return card


func _build_custom(parent: Control) -> Control:
	var screen := VBoxContainer.new()
	screen.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	parent.add_child(screen)
	var body := _scroll_body()
	var box: VBoxContainer = body.get_meta("box")
	box.add_child(_make_label("Свой приём", 34, COL_TEXT))
	box.add_child(_make_label("Фактические значения: ккал и граммы. Норма дня в срезе: 2000 / Б120 / Ж70 / У220.", 18, COL_MUTED))
	var titles := {"kcal": "Ккал", "protein": "Белок, г", "fat": "Жир, г", "carb": "Углеводы, г"}
	for key in ["kcal", "protein", "fat", "carb"]:
		box.add_child(_custom_stepper(str(key), str(titles[key])))
	var preview_card := _styled_panel(COL_PANEL)
	var pv := VBoxContainer.new()
	pv.add_child(_make_label("Что получит база", 20, COL_TEXT))
	_custom_preview = HFlowContainer.new()
	_custom_preview.add_theme_constant_override("h_separation", 8)
	_custom_preview.add_theme_constant_override("v_separation", 8)
	pv.add_child(_custom_preview)
	preview_card.add_child(_margin(pv, 14, 14))
	box.add_child(preview_card)
	screen.add_child(body)
	var dock_wrap := _make_dock()
	var dock: VBoxContainer = dock_wrap.get_meta("box")
	var accept := _main_button("ДАЛЬШЕ", "К карточке поставки")
	accept.pressed.connect(func () -> void:
		var meal := GameState.make_custom_meal(
			float(_custom_vals.kcal),
			float(_custom_vals.protein),
			float(_custom_vals.fat),
			float(_custom_vals.carb)
		)
		_open_confirm(meal)
	)
	dock.add_child(accept)
	var back := _quiet_button("К пресетам")
	back.pressed.connect(func () -> void: _show_screen("log"))
	dock.add_child(back)
	screen.add_child(dock_wrap)
	return screen


func _custom_stepper(key: String, title: String) -> PanelContainer:
	var card := _styled_panel(COL_PANEL)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	var name_l := _make_label(title, 20, COL_TEXT)
	name_l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(name_l)
	var minus := _quiet_button("−")
	minus.custom_minimum_size = Vector2(64, 56)
	var val := _make_label(_format_custom(key), 22, COL_AMBER)
	val.custom_minimum_size = Vector2(96, 0)
	val.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_custom_labels[key] = val
	var plus := _quiet_button("+")
	plus.custom_minimum_size = Vector2(64, 56)
	minus.pressed.connect(func () -> void: _nudge_custom(key, -1.0))
	plus.pressed.connect(func () -> void: _nudge_custom(key, 1.0))
	row.add_child(minus)
	row.add_child(val)
	row.add_child(plus)
	card.add_child(_margin(row, 12, 12))
	return card


func _custom_step(key: String) -> float:
	match key:
		"kcal":
			return 50.0
		"carb":
			return 5.0
		_:
			return 1.0


func _custom_limits(key: String) -> Vector2:
	match key:
		"kcal":
			return Vector2(50.0, 2000.0)
		"protein":
			return Vector2(0.0, 120.0)
		"fat":
			return Vector2(0.0, 100.0)
		_:
			return Vector2(0.0, 200.0)


func _format_custom(key: String) -> String:
	var v: float = float(_custom_vals[key])
	if key == "kcal":
		return "%d" % int(round(v))
	return "%d г" % int(round(v))


func _sync_custom_labels() -> void:
	for key in _custom_labels.keys():
		(_custom_labels[key] as Label).text = _format_custom(str(key))


func _nudge_custom(key: String, dir: float) -> void:
	var limits: Vector2 = _custom_limits(key)
	var step: float = _custom_step(key) * dir
	_custom_vals[key] = clampf(float(_custom_vals[key]) + step, limits.x, limits.y)
	(_custom_labels[key] as Label).text = _format_custom(key)
	_refresh_custom_preview()


func _refresh_custom_preview() -> void:
	if _custom_preview == null:
		return
	for c in _custom_preview.get_children():
		c.queue_free()
	var meal := GameState.make_custom_meal(
		float(_custom_vals.kcal),
		float(_custom_vals.protein),
		float(_custom_vals.fat),
		float(_custom_vals.carb)
	)
	var g: Dictionary = GameState.convert_meal(meal)
	_custom_preview.add_child(_chip("+%d энергия" % int(g.energy), COL_AMBER))
	_custom_preview.add_child(_chip("+%d сплав" % int(g.alloy), COL_BLUE))
	_custom_preview.add_child(_chip("+%d логистика" % int(g.logi), COL_GREEN))
	if int(g.corr) > 0:
		_custom_preview.add_child(_chip("+%d скверна" % int(g.corr), COL_ROSE))


func _build_confirm(parent: Control) -> Control:
	var screen := VBoxContainer.new()
	screen.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	parent.add_child(screen)
	var body := _scroll_body()
	var box: VBoxContainer = body.get_meta("box")
	box.add_child(_make_label("Карточка поставки", 16, COL_AMBER, true))
	_confirm_lead = _make_label("—", 20, COL_MUTED)
	box.add_child(_confirm_lead)
	var card := _styled_panel(COL_PANEL, Color(0.83, 0.54, 0.23, 0.4))
	var cv := VBoxContainer.new()
	_confirm_name = _make_label("Еда", 28, COL_TEXT)
	_confirm_chips = HFlowContainer.new()
	_confirm_chips.add_theme_constant_override("h_separation", 10)
	_confirm_chips.add_theme_constant_override("v_separation", 10)
	cv.add_child(_confirm_name)
	cv.add_child(_confirm_chips)
	card.add_child(_margin(cv, 20, 20))
	box.add_child(card)
	_confirm_note = _make_label("", 20, COL_MUTED)
	_confirm_note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(_confirm_note)
	screen.add_child(body)
	var dock_wrap := _make_dock()
	var dock: VBoxContainer = dock_wrap.get_meta("box")
	var accept := _main_button("ПРИНЯТЬ", "Отправить на базу")
	accept.pressed.connect(func () -> void:
		GameState.accept_pending()
		_show_screen("home")
	)
	dock.add_child(accept)
	var change := _quiet_button("Изменить")
	change.pressed.connect(func () -> void: _show_screen("log"))
	dock.add_child(change)
	screen.add_child(dock_wrap)
	return screen


func _build_base(parent: Control) -> Control:
	var screen := VBoxContainer.new()
	screen.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	parent.add_child(screen)
	var body := _scroll_body()
	var box: VBoxContainer = body.get_meta("box")
	box.add_child(_make_label("База", 18, COL_AMBER, true))
	box.add_child(_make_label("Сплав из белка идёт в рост крепости.", 20, COL_MUTED))
	var card := _styled_panel(COL_PANEL, COL_TEAL)
	var cv := VBoxContainer.new()
	var row := HBoxContainer.new()
	_shop_hq = _make_label("Уровень ядра: 1", 22, COL_TEXT)
	_shop_hq.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_shop_alloy = _make_label("Сплав: 0", 22, COL_BLUE)
	row.add_child(_shop_hq)
	row.add_child(_shop_alloy)
	_shop_bonus = _make_label("Бонус к добыче сплава: +0%", 20, COL_MUTED)
	_owned_list = _make_label("На базе: Ядро 1", 18, COL_MUTED)
	_owned_list.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	cv.add_child(row)
	cv.add_child(_shop_bonus)
	cv.add_child(_owned_list)
	card.add_child(_margin(cv, 18, 18))
	box.add_child(card)
	box.add_child(_make_label("Доступно купить", 22, COL_TEXT))
	_upgrade_list = VBoxContainer.new()
	_upgrade_list.add_theme_constant_override("separation", 12)
	box.add_child(_upgrade_list)
	screen.add_child(body)
	var dock_wrap := _make_dock()
	var dock: VBoxContainer = dock_wrap.get_meta("box")
	var back := _quiet_button("К базе")
	back.pressed.connect(func () -> void: _show_screen("home"))
	dock.add_child(back)
	screen.add_child(dock_wrap)
	return screen


func _build_resolve(parent: Control) -> Control:
	var screen := VBoxContainer.new()
	screen.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	parent.add_child(screen)
	var body := _scroll_body()
	var box: VBoxContainer = body.get_meta("box")
	box.add_child(_make_label("Итог дня", 18, COL_AMBER, true))
	box.add_child(_make_label("Вечерняя открытка бастиона — не проверка и не стыд.", 20, COL_MUTED))
	var card := _styled_panel(COL_PANEL, Color(0.83, 0.54, 0.23, 0.55))
	var cv := VBoxContainer.new()
	cv.add_theme_constant_override("separation", 12)
	_resolve_title = _make_label("День снабжения", 28, COL_TEXT)
	_resolve_band = _make_label("Жир дня · Чисто", 22, COL_GREEN)
	_resolve_band.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_resolve_badges = HFlowContainer.new()
	_resolve_badges.add_theme_constant_override("h_separation", 8)
	_resolve_badges.add_theme_constant_override("v_separation", 8)
	_resolve_list = VBoxContainer.new()
	_resolve_list.add_theme_constant_override("separation", 10)
	cv.add_child(_resolve_title)
	cv.add_child(_resolve_band)
	cv.add_child(_resolve_badges)
	cv.add_child(_resolve_list)
	card.add_child(_margin(cv, 18, 18))
	box.add_child(card)
	_resolve_lore = _make_label("", 20, COL_MUTED)
	_resolve_lore.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(_resolve_lore)
	screen.add_child(body)
	var dock_wrap := _make_dock()
	var dock: VBoxContainer = dock_wrap.get_meta("box")
	var nxt := _main_button("ДАЛЬШЕ", "Новый день")
	nxt.pressed.connect(func () -> void:
		GameState.next_day()
		_show_screen("home")
	)
	dock.add_child(nxt)
	screen.add_child(dock_wrap)
	return screen


func _on_supply_pressed() -> void:
	if GameState.day_closed:
		_set_log("День уже закрыт. Нажми «Дальше» в итоге дня.", false)
		return
	_show_screen("log")


func _open_confirm(meal: Dictionary) -> void:
	GameState.set_pending(meal)
	var g: Dictionary = GameState.convert_meal(meal)
	_confirm_name.text = str(meal.name)
	_confirm_lead.text = "%s\n%s" % [str(meal.blurb), GameState.meal_macros_line(meal)]
	_confirm_note.text = str(meal.note)
	for c in _confirm_chips.get_children():
		c.queue_free()
	_confirm_chips.add_child(_chip("+%d энергия" % int(g.energy), COL_AMBER))
	_confirm_chips.add_child(_chip("+%d сплав" % int(g.alloy), COL_BLUE))
	_confirm_chips.add_child(_chip("+%d логистика" % int(g.logi), COL_GREEN))
	if int(g.corr) > 0:
		_confirm_chips.add_child(_chip("+%d скверна" % int(g.corr), COL_ROSE))
	_show_screen("confirm")


func _open_resolve() -> void:
	var data: Dictionary = GameState.resolve_day()
	if data.is_empty():
		return
	_present_resolve(data)


func _present_resolve(data: Dictionary) -> void:
	if data.is_empty():
		return
	var title := str(data.title)
	if bool(data.get("auto", false)):
		title = "Ночь закрыла день · " + title
	_resolve_title.text = title
	_resolve_lore.text = str(data.lore)
	var band: String = str(data.get("fat_band", "safe"))
	var band_color: Color = COL_GREEN
	match band:
		"contaminated":
			band_color = COL_AMBER
		"heavy", "outbreak":
			band_color = COL_ROSE
	var corr_in: int = int(round(float(data.get("corruption_in", 0.0))))
	if corr_in > 0:
		_resolve_band.text = "%s · Ж%d / %dг · +%d скверны" % [
			str(data.get("fat_band_label", "Чисто")),
			int(round(float(data.get("day_fat", 0.0)))),
			int(GameState.FAT_T),
			corr_in,
		]
	else:
		_resolve_band.text = "%s · Ж%d / %dг" % [
			str(data.get("fat_band_label", "Чисто")),
			int(round(float(data.get("day_fat", 0.0)))),
			int(GameState.FAT_T),
		]
	_resolve_band.add_theme_color_override("font_color", band_color)
	for c in _resolve_badges.get_children():
		c.queue_free()
	var new_ids: Dictionary = {}
	for b in data.get("new_badges", []):
		new_ids[str(b.id)] = true
	if bool(GameState.badges.get("audit_3", false)):
		_resolve_badges.add_child(_chip("Аудит 3", COL_AMBER if new_ids.get("audit_3", false) else COL_MUTED))
	if bool(GameState.badges.get("audit_7", false)):
		_resolve_badges.add_child(_chip("Аудит 7", COL_AMBER if new_ids.get("audit_7", false) else COL_MUTED))
	for c in _resolve_list.get_children():
		c.queue_free()
	for row in data.rows:
		var line := HBoxContainer.new()
		var left := _make_label(str(row[0]), 20, COL_TEXT)
		left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var right := _make_label(str(row[1]), 20, COL_ROSE if bool(row[2]) else COL_GREEN)
		right.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		right.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		line.add_child(left)
		line.add_child(right)
		var panel := _styled_panel(Color("0d1016"))
		panel.add_child(_margin(line, 12, 14))
		_resolve_list.add_child(panel)
	if band == "outbreak" or band == "heavy":
		_ember.modulate = COL_ROSE
	elif GameState.streak > 0:
		_ember.modulate = Color.WHITE
	_show_screen("resolve")


func _refresh() -> void:
	_res_labels.energy.text = str(int(round(GameState.energy)))
	_res_labels.alloy.text = str(int(round(GameState.alloy)))
	_res_labels.logi.text = str(int(round(GameState.logi)))
	_res_labels.corr.text = str(int(round(GameState.corr)))
	_day_label.text = "День %d · %s · серия %d · ядро %d" % [
		GameState.day,
		GameState.calendar_label(),
		GameState.streak,
		GameState.hq_level,
	]
	_ember.modulate.a = 1.0 if GameState.streak > 0 else 0.0
	_btn_resolve.disabled = not GameState.can_resolve()
	if _meals_hint:
		if GameState.day_closed:
			_meals_hint.text = "День закрыт · «Дальше» = раннее утро / или ждать 00:00"
		else:
			_meals_hint.text = "Сегодня (%s) поставок: %d · потом «Итог дня»" % [
				GameState.calendar_label(),
				GameState.meals_today,
			]
	if _owned_list:
		_owned_list.text = "На базе: " + ", ".join(GameState.owned_summary())
	var weak: bool = GameState.energy < 40.0 or GameState.corr >= 40.0
	if _shield:
		_shield.modulate = Color(1.0, 0.65, 0.8, 1.0) if weak else Color(1, 1, 1, 1)
	if _fog:
		_fog.modulate.a = 0.55 if GameState.corr > 0.0 else 0.0
	_hq_label.text = "Ядро %d" % GameState.hq_level
	_hq.scale = Vector2.ONE * (1.0 + float(GameState.hq_level - 1) * 0.06)
	if _fabricator_col:
		var was_fab: bool = _fabricator_col.visible
		_fabricator_col.visible = bool(GameState.owned.fabricator)
		if _fabricator_col.visible and not was_fab:
			_pop_build(_fabricator_col)
	if _foundry_col:
		var was_foundry: bool = _foundry_col.visible
		_foundry_col.visible = bool(GameState.owned.foundry)
		if _foundry_col.visible and not was_foundry:
			_pop_build(_foundry_col)
	_shop_hq.text = "Уровень ядра: %d" % GameState.hq_level
	_shop_alloy.text = "Сплав: %d" % int(round(GameState.alloy))
	_shop_bonus.text = "Бонус к добыче сплава: +%d%%" % int(round(GameState.hq_bonus * 100.0))
	_rebuild_upgrades()


func _pop_build(col: Control) -> void:
	col.pivot_offset = col.size * 0.5
	col.scale = Vector2(0.75, 0.75)
	col.modulate.a = 0.0
	var tw := create_tween()
	tw.tween_property(col, "modulate:a", 1.0, 0.25)
	tw.parallel().tween_property(col, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


func _appear_line(name: String) -> String:
	if name.begins_with("Плавильня"):
		return "%s появилась на базе." % name
	if name.begins_with("Ядро"):
		return "%s усилилось." % name
	return "%s появился на базе." % name


func _rebuild_upgrades() -> void:
	for c in _upgrade_list.get_children():
		c.queue_free()
	var ups: Array[Dictionary] = GameState.available_upgrades()
	if ups.is_empty():
		_upgrade_list.add_child(_make_label("На сейчас всё куплено из плана первой недели.", 20, COL_MUTED))
		return
	for u in ups:
		var upgrade: Dictionary = u
		var can: bool = GameState.alloy >= float(upgrade.cost)
		var btn := _list_button("%s\n%s" % [upgrade.name, upgrade.desc], "%d сплава" % int(upgrade.cost))
		btn.disabled = not can
		btn.pressed.connect(func () -> void:
			if GameState.buy_upgrade(str(upgrade.id)):
				_show_screen("home")
				_set_log(_appear_line(str(upgrade.name)), true)
		)
		_upgrade_list.add_child(btn)


func _node_center_in_world(node: Control) -> Vector2:
	var g := node.get_global_rect().get_center()
	return _world.get_global_transform_with_canvas().affine_inverse() * g


func _on_delight(gain: Dictionary) -> void:
	await get_tree().process_frame
	var hq_c := _node_center_in_world(_hq)
	_crate.position = hq_c + Vector2(-28, -260)
	_crate.modulate.a = 1.0
	var tw := create_tween()
	tw.tween_property(_crate, "position", hq_c + Vector2(-28, -20), 0.55).set_ease(Tween.EASE_IN)
	tw.parallel().tween_property(_crate, "modulate:a", 0.0, 0.55).set_delay(0.35)

	_pulse_amber.position = hq_c - Vector2(60, 60)
	_pulse_teal.position = hq_c - Vector2(60, 60)
	_pulse_amber.scale = Vector2.ONE
	_pulse_teal.scale = Vector2.ONE
	_flash.color.a = 0.16
	_pulse_amber.color.a = 0.75
	_pulse_teal.color.a = 0.55
	var tw2 := create_tween()
	tw2.tween_property(_flash, "color:a", 0.0, 0.35)
	tw2.parallel().tween_property(_pulse_amber, "scale", Vector2(3.4, 3.4), 0.85)
	tw2.parallel().tween_property(_pulse_amber, "color:a", 0.0, 0.85)
	tw2.parallel().tween_property(_pulse_teal, "scale", Vector2(3.1, 3.1), 0.9)
	tw2.parallel().tween_property(_pulse_teal, "color:a", 0.0, 0.9)

	if int(gain.energy) > 0:
		_hq.modulate = Color(1.35, 1.2, 0.9)
		_spawn_pop("+%d энергия" % int(gain.energy), COL_AMBER, hq_c + Vector2(-40, -120))
	if int(gain.alloy) > 0:
		_spawn_pop("+%d сплав" % int(gain.alloy), COL_BLUE, hq_c + Vector2(20, -60))
	if int(gain.logi) > 0:
		_cargo.modulate = Color(1.2, 1.35, 1.1)
		_spawn_pop("+%d склад" % int(gain.logi), COL_GREEN, _node_center_in_world(_cargo) + Vector2(-30, -80))
	if int(gain.corr) > 0:
		_fog.modulate.a = 0.8
		_clean.modulate = Color(1.35, 1.0, 1.2)
		_spawn_pop("+%d скверна" % int(gain.corr), COL_ROSE, _node_center_in_world(_clean) + Vector2(-30, -80))

	await get_tree().create_timer(1.1).timeout
	_hq.modulate = Color.WHITE
	_cargo.modulate = Color.WHITE
	_clean.modulate = Color.WHITE
	_fog.modulate.a = 0.65 if GameState.corr > 0.0 else 0.0
	_pulse_amber.scale = Vector2.ONE
	_pulse_teal.scale = Vector2.ONE


func _spawn_pop(text: String, color: Color, pos: Vector2) -> void:
	var lab := _make_label(text, 24, color)
	lab.position = pos
	_pop_layer.add_child(lab)
	var tw := create_tween()
	tw.tween_property(lab, "position:y", pos.y - 90.0, 0.95)
	tw.parallel().tween_property(lab, "modulate:a", 0.0, 0.95)
	tw.tween_callback(lab.queue_free)


func _show_toast(title: String, text: String) -> void:
	_toast_title.text = title
	_toast_body.text = text
	_toast.visible = true
	await get_tree().create_timer(1.6).timeout
	_toast.visible = false


func _set_log(text: String, hot: bool) -> void:
	_log_label.text = "Бортжурнал: " + text
	_log_label.add_theme_color_override("font_color", COL_TEXT if hot else COL_MUTED)


func _show_screen(name: String) -> void:
	for k in _screens.keys():
		(_screens[k] as Control).visible = (k == name)


func _styled_panel(color: Color, accent: Color = COL_LINE) -> PanelContainer:
	var p := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = color
	sb.border_color = accent
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(14)
	sb.shadow_color = Color(0, 0, 0, 0.35)
	sb.shadow_size = 8
	sb.shadow_offset = Vector2(0, 3)
	p.add_theme_stylebox_override("panel", sb)
	return p


func _margin(child: Control, v: int, h: int) -> MarginContainer:
	var m := MarginContainer.new()
	m.add_theme_constant_override("margin_left", h)
	m.add_theme_constant_override("margin_right", h)
	m.add_theme_constant_override("margin_top", v)
	m.add_theme_constant_override("margin_bottom", v)
	m.add_child(child)
	return m


func _scroll_body() -> MarginContainer:
	var margin := MarginContainer.new()
	margin.size_flags_vertical = Control.SIZE_EXPAND_FILL
	margin.add_theme_constant_override("margin_left", 28)
	margin.add_theme_constant_override("margin_right", 28)
	margin.add_theme_constant_override("margin_top", 24)
	margin.add_theme_constant_override("margin_bottom", 12)
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var box := VBoxContainer.new()
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	box.add_theme_constant_override("separation", 14)
	scroll.add_child(box)
	margin.add_child(scroll)
	margin.set_meta("box", box)
	return margin


func _make_dock() -> PanelContainer:
	var bg := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.05, 0.06, 0.08, 0.97)
	sb.border_width_top = 2
	sb.border_color = Color(0.83, 0.54, 0.23, 0.35)
	sb.shadow_color = Color(0, 0, 0, 0.4)
	sb.shadow_size = 12
	sb.shadow_offset = Vector2(0, -4)
	bg.add_theme_stylebox_override("panel", sb)
	var dock := VBoxContainer.new()
	dock.add_theme_constant_override("separation", 10)
	bg.add_child(_margin(dock, 14, 18))
	bg.set_meta("box", dock)
	return bg


func _make_label(text: String, size: int, color: Color, display: bool = false) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	if display and _font_display:
		l.add_theme_font_override("font", _font_display)
	elif _font_body:
		l.add_theme_font_override("font", _font_body)
	return l


func _main_button(eyebrow: String, title: String) -> Button:
	var b := Button.new()
	b.text = "%s\n%s" % [eyebrow, title]
	b.custom_minimum_size = Vector2(0, 108)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color("c98736")
	sb.border_color = Color("e0b56a")
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(14)
	sb.content_margin_top = 18
	sb.content_margin_bottom = 18
	sb.content_margin_left = 20
	sb.content_margin_right = 20
	sb.shadow_color = Color(0.83, 0.54, 0.23, 0.35)
	sb.shadow_size = 10
	sb.shadow_offset = Vector2(0, 4)
	b.add_theme_stylebox_override("normal", sb)
	var sbh := sb.duplicate() as StyleBoxFlat
	sbh.bg_color = Color("d4893a")
	b.add_theme_stylebox_override("hover", sbh)
	b.add_theme_stylebox_override("pressed", sbh)
	b.add_theme_color_override("font_color", Color("1a1208"))
	b.add_theme_font_size_override("font_size", 26)
	if _font_body:
		b.add_theme_font_override("font", _font_body)
	return b


func _quiet_button(title: String) -> Button:
	var b := Button.new()
	b.text = title
	b.custom_minimum_size = Vector2(0, 68)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.1, 0.12, 0.16, 0.9)
	sb.border_color = COL_LINE
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(12)
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	b.add_theme_stylebox_override("normal", sb)
	var sbh := sb.duplicate() as StyleBoxFlat
	sbh.border_color = COL_AMBER
	sbh.bg_color = Color(0.14, 0.16, 0.2, 0.95)
	b.add_theme_stylebox_override("hover", sbh)
	b.add_theme_color_override("font_color", COL_TEXT)
	b.add_theme_font_size_override("font_size", 22)
	if _font_body:
		b.add_theme_font_override("font", _font_body)
	return b


func _list_button(body: String, tag: String) -> Button:
	var b := Button.new()
	b.text = "%s    [%s]" % [body, tag]
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.custom_minimum_size = Vector2(0, 100)
	var sb := StyleBoxFlat.new()
	sb.bg_color = COL_PANEL2
	sb.border_color = COL_LINE
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(14)
	sb.content_margin_left = 18
	sb.content_margin_right = 18
	sb.content_margin_top = 16
	sb.content_margin_bottom = 16
	b.add_theme_stylebox_override("normal", sb)
	var sbh := sb.duplicate() as StyleBoxFlat
	sbh.bg_color = Color("222833")
	sbh.border_color = Color(0.83, 0.54, 0.23, 0.45)
	b.add_theme_stylebox_override("hover", sbh)
	b.add_theme_color_override("font_color", COL_TEXT)
	b.add_theme_font_size_override("font_size", 22)
	if _font_body:
		b.add_theme_font_override("font", _font_body)
	return b


func _chip(text: String, color: Color) -> PanelContainer:
	var p := _styled_panel(Color("0d1016"), Color(color.r, color.g, color.b, 0.45))
	p.add_child(_margin(_make_label(text, 18, color), 8, 12))
	return p
