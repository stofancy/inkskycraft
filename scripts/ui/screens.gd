extends Control
## 标题、暂停、结算三屏。本节点始终处理（process_mode = ALWAYS），暂停时也能操作。
## Esc 的暂停开关由 Game 处理，这里只跟着信号显示。

const FADE_IN: float = 0.25
const FADE_OUT: float = 0.15
## 结算出现后隔多久才接受确认，避免战斗中的连按误触。
const RESULT_LOCK: float = 0.8

@onready var _title: Control = %Title
@onready var _pause: Control = %Pause
@onready var _result: Control = %Result
@onready var _result_heading: Label = %ResultHeading
@onready var _pause_restart: Button = %PauseRestart

var _current: Control = null
var _tween: Tween = null


func _ready() -> void:
	_bind_gamepad_accept()
	(%TitleStart as Button).pressed.connect(Game.start_run)
	(%TitleGallery as Button).pressed.connect(Game.open_gallery)
	(%TitleQuit as Button).pressed.connect(Game.quit_game)
	(%PauseResume as Button).pressed.connect(Game.set_paused.bind(false))
	_pause_restart.pressed.connect(Game.start_run)
	(%PauseTitle as Button).pressed.connect(Game.to_title)
	(%ResultAgain as Button).pressed.connect(Game.start_run)
	(%ResultTitle as Button).pressed.connect(Game.to_title)
	Game.state_changed.connect(_on_state_changed)
	Game.pause_changed.connect(_on_pause_changed)
	Game.run_finished.connect(_on_run_finished)
	for s: Control in [_title, _pause, _result]:
		_set_operable(s, false)
	if Game.state == &"title":
		_show(_title)


## 引擎自带的 ui_accept 没有绑手柄键，这里补上 A 键。
func _bind_gamepad_accept() -> void:
	var a := InputEventJoypadButton.new()
	a.button_index = JOY_BUTTON_A
	a.device = -1
	if not InputMap.action_has_event(&"ui_accept", a):
		InputMap.action_add_event(&"ui_accept", a)
	# 菜单也认 W/S/A/D：操作表上写着移动用 WASD，菜单里只认方向键会让人以为按键失灵。
	for pair: Array in [[&"move_up", &"ui_up"], [&"move_down", &"ui_down"], [&"move_left", &"ui_left"], [&"move_right", &"ui_right"]]:
		for ev: InputEvent in InputMap.action_get_events(pair[0]):
			if ev is InputEventKey and not InputMap.action_has_event(pair[1], ev):
				InputMap.action_add_event(pair[1], ev)


func _on_state_changed(state: StringName) -> void:
	match state:
		&"title":
			_show(_title)
		&"clear", &"over":
			pass  # 等 run_finished 带着数据来再显示。
		_:
			_hide_current()


func _on_pause_changed(paused: bool) -> void:
	if paused and (Game.state == &"play" or Game.state == &"gallery"):
		_pause_restart.visible = Game.state == &"play"
		_show(_pause)
	elif not paused and _current == _pause:
		_hide_current()


func _on_run_finished(stats: Dictionary) -> void:
	_result_heading.text = "第一幕 开场 · 完" if bool(stats["cleared"]) else "坠机"
	(%ResultScore as Label).text = str(int(stats["score"]))
	for key: String in ["kills", "strokes", "bullets_cut", "max_combo", "deaths"]:
		(get_node("%Stat_" + key) as Label).text = str(int(stats[key]))
	var secs: int = floori(float(stats["time"]))
	@warning_ignore("integer_division")
	(%Stat_time as Label).text = "%d:%02d" % [secs / 60, secs % 60]
	_show(_result, RESULT_LOCK)


## 换到某一屏。lock 是真实秒数，这段时间内菜单不显示也不接受操作。
func _show(screen: Control, lock: float = 0.0) -> void:
	if _current != null and _current != screen:
		_current.hide()
		_set_operable(_current, false)
	_kill_tween()
	_current = screen
	screen.modulate.a = 0.0
	screen.show()
	_set_operable(screen, false)
	var menu: Control = screen.get_node("Field/Menu") as Control
	_tween = create_tween().set_ignore_time_scale(true)
	_tween.tween_property(screen, ^"modulate:a", 1.0, FADE_IN)
	if lock > 0.0:
		menu.modulate.a = 0.0
		_tween.tween_interval(maxf(0.0, lock - FADE_IN))
		_tween.tween_callback(_open_menu.bind(screen))
		_tween.tween_property(menu, ^"modulate:a", 1.0, FADE_IN)
	else:
		menu.modulate.a = 1.0
		_open_menu(screen)


func _hide_current() -> void:
	if _current == null:
		return
	_kill_tween()
	var screen: Control = _current
	_current = null
	_set_operable(screen, false)
	_tween = create_tween().set_ignore_time_scale(true)
	_tween.tween_property(screen, ^"modulate:a", 0.0, FADE_OUT)
	_tween.tween_callback(screen.hide)


func _kill_tween() -> void:
	if _tween != null:
		_tween.kill()
		_tween = null
	for s: Control in [_title, _pause, _result]:
		if s != _current:
			s.hide()


## 菜单开始接受操作：首尾相连，焦点放在第一项。左右键不动，免得焦点跑到菜单外面去。
func _open_menu(screen: Control) -> void:
	_set_operable(screen, true)
	var items: Array[Button] = []
	for c: Node in screen.get_node("Field/Menu").get_children():
		if c is Button and (c as Button).visible:
			items.append(c as Button)
	for i: int in items.size():
		var b: Button = items[i]
		b.focus_neighbor_top = b.get_path_to(items[(i - 1 + items.size()) % items.size()])
		b.focus_neighbor_bottom = b.get_path_to(items[(i + 1) % items.size()])
		b.focus_previous = b.focus_neighbor_top
		b.focus_next = b.focus_neighbor_bottom
		b.focus_neighbor_left = ^"."
		b.focus_neighbor_right = ^"."
	items[0].call(&"focus_silently")


## 收起中的屏不再接受焦点和鼠标；整屏的鼠标拦截只在能操作时有效。
func _set_operable(screen: Control, on: bool) -> void:
	screen.mouse_behavior_recursive = Control.MOUSE_BEHAVIOR_INHERITED if on else Control.MOUSE_BEHAVIOR_DISABLED
	screen.focus_behavior_recursive = Control.FOCUS_BEHAVIOR_INHERITED if on else Control.FOCUS_BEHAVIOR_DISABLED
	if not on:
		var f: Control = get_viewport().gui_get_focus_owner()
		if f != null and screen.is_ancestor_of(f):
			f.release_focus()
