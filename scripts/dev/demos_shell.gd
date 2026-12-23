extends RefCounted
## 外壳（标题、暂停、结算、转场）的自动演示脚本（--demo=shell:<名字>）。事件格式见 scripts/dev/demos.gd。
##   keys / mouse / pad  分别用真实的键盘、鼠标、手柄事件走一遍全部界面
##   trans               依次切换各个状态，配合 --seq 看转场
##   focus               模拟窗口失去焦点，检查自动暂停
##   run                 真打一局到结算，再来一局，回标题（配合 --god，约 80 秒）
##   edge                山水卷到尽头附近，检查掉头
##   tour                标题画面依次跳到山水各段（每秒一段），检查标题字看不看得清
## 走查时每一步都在日志里写出当时的状态，对不上的写「不符」。

const DRIVER: String = "/root/ShellDriver"


static func get_demo(demo_name: String) -> Array:
	var d := Driver.new()
	d.name = "ShellDriver"
	(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(d)
	match demo_name:
		"keys":
			return _walk("key", {"ok": KEY_ENTER, "down": KEY_DOWN, "up": KEY_UP, "pause": KEY_ESCAPE, "brush": KEY_C, "right": KEY_D})
		"pad":
			return _walk("pad", {"ok": JOY_BUTTON_A, "down": JOY_BUTTON_DPAD_DOWN, "up": JOY_BUTTON_DPAD_UP, "pause": JOY_BUTTON_START, "brush": JOY_BUTTON_X, "right": JOY_BUTTON_DPAD_RIGHT})
		"mouse":
			return _walk_mouse()
		"trans":
			return [
				_game(1.0, "start_run"),
				_game(2.0, "finish_run", [true]),
				_game(3.5, "to_title"),
				_game(4.5, "open_gallery"),
				_game(5.5, "to_title"),
				_game(6.5, "start_run"),
				_game(7.5, "set_paused", [true]),
				_game(8.5, "set_paused", [false]),
			]
		"focus":
			return [
				_do(0.8, "lose_focus"), _expect(1.0, &"title", false),
				_game(1.2, "start_run"),
				_do(2.5, "lose_focus"), _expect(2.8, &"play", true),
				_do(3.5, "key", [KEY_ENTER]), _expect(3.8, &"play", false),
				_game(4.0, "open_gallery"),
				_do(5.0, "lose_focus"), _expect(5.2, &"gallery", false),
			]
		"run":
			return [
				_game(0.5, "start_run"),
				_do(72.0, "key", [KEY_ENTER]), _expect(72.5, &"play", false),
				_game(74.0, "finish_run", [false]), _expect(74.2, &"over", false),
				_do(76.0, "key", [KEY_DOWN]), _do(76.3, "key", [KEY_ENTER]), _expect(76.6, &"title", false),
			]
		"edge":
			return [_do(0.5, "jump_scroll", [5380.0]), _expect(4.5, &"title", false), _expect(6.0, &"title", false), _expect(14.0, &"title", false)]
		"tour":
			var ev: Array = []
			for i: int in range(6):
				ev.append(_do(0.5 + i, "jump_scroll", [900.0 * i]))
			return ev
		_:
			push_warning("未知的外壳演示：%s" % demo_name)
			return []


## 键盘和手柄走同一条路线，只是按的键不同。
static func _walk(kind: String, k: Dictionary) -> Array:
	return [
		_expect(0.8, &"title", false, "TitleStart"),
		_do(1.0, kind, [k["up"]]), _expect(1.2, &"title", false, "TitleQuit"),
		_do(1.4, kind, [k["down"]]), _expect(1.6, &"title", false, "TitleStart"),
		_do(1.8, kind, [k["ok"]]), _expect(1.9, &"play", false),
		# 执笔：等自机入场后按住，用方向推笔尖。
		_do(3.6, kind, [k["brush"], 0.8]), _do(3.7, kind, [k["right"], 0.5]),
		_do(4.0, "expect_drawing", [true]), _do(4.7, "expect_drawing", [false]),
		_do(5.0, kind, [k["pause"]]), _expect(5.3, &"play", true, "PauseResume"),
		_do(5.5, kind, [k["pause"]]), _expect(5.7, &"play", false),
		_do(6.0, kind, [k["pause"]]), _do(6.4, kind, [k["ok"]]), _expect(6.6, &"play", false),
		_do(7.0, kind, [k["pause"]]), _do(7.3, kind, [k["down"]]), _expect(7.5, &"play", true, "PauseRestart"),
		_do(7.7, kind, [k["ok"]]), _expect(7.9, &"play", false),
		_game(9.0, "finish_run", [true]),
		_do(9.3, kind, [k["ok"]]), _expect(9.5, &"clear", false),
		_expect(10.2, &"clear", false, "ResultAgain"),
		_do(10.5, kind, [k["ok"]]), _expect(10.7, &"play", false),
		_game(11.5, "finish_run", [false]),
		_do(12.8, kind, [k["down"]]), _expect(13.0, &"over", false, "ResultTitle"),
		_do(13.2, kind, [k["ok"]]), _expect(13.5, &"title", false, "TitleStart"),
		_do(13.8, kind, [k["down"]]), _expect(14.0, &"title", false, "TitleGallery"),
		_do(14.2, kind, [k["ok"]]), _expect(14.4, &"gallery", false),
		_do(15.5, kind, [k["pause"]]), _expect(15.8, &"gallery", true, "PauseResume"),
		_do(16.0, kind, [k["right"]]), _expect(16.2, &"gallery", true, "PauseResume"),
		_do(16.4, kind, [k["down"]]), _expect(16.6, &"gallery", true, "PauseTitle"),
		_do(16.8, kind, [k["ok"]]), _expect(17.1, &"title", false, "TitleStart"),
	]


static func _walk_mouse() -> Array:
	return [
		_do(1.0, "click", ["TitleStart"]), _expect(1.2, &"play", false),
		{"t": 3.6, "do": "stroke", "dur": 0.5, "pts": [Vector2(250, 620), Vector2(660, 600)]},
		_do(3.9, "expect_drawing", [true]), _do(4.4, "expect_drawing", [false]),
		_game(5.0, "set_paused", [true]),
		_do(5.5, "click", ["PauseResume"]), _expect(5.8, &"play", false),
		_game(6.2, "set_paused", [true]),
		_do(6.6, "click", ["PauseRestart"]), _expect(6.9, &"play", false),
		_game(8.0, "finish_run", [true]),
		_do(8.3, "click", ["ResultAgain"]), _expect(8.6, &"clear", false),
		_do(9.3, "click", ["ResultAgain"]), _expect(9.6, &"play", false),
		_game(10.5, "finish_run", [true]),
		_do(11.8, "click", ["ResultTitle"]), _expect(12.1, &"title", false),
		_do(12.5, "click", ["TitleGallery"]), _expect(12.8, &"gallery", false),
		_game(14.0, "set_paused", [true]),
		_do(14.4, "click", ["PauseResume"]), _expect(14.7, &"gallery", false),
		_game(15.5, "set_paused", [true]),
		_do(15.9, "click", ["PauseTitle"]), _expect(16.2, &"title", false),
	]


static func _do(t: float, method: String, args: Array = []) -> Dictionary:
	return {"t": t, "do": "call", "node": DRIVER, "method": method, "args": args}


static func _game(t: float, method: String, args: Array = []) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/Game", "method": method, "args": args}


static func _expect(t: float, state: StringName, paused: bool, focus: String = "") -> Dictionary:
	return _do(t, "expect", [state, paused, focus])


## 发真实按键事件、核对状态的小助手，演示开始时挂在根节点下。
class Driver extends Node:
	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS

	func key(code: Key, hold: float = 0.05) -> void:
		for on: bool in [true, false]:
			var e := InputEventKey.new()
			e.keycode = code
			e.physical_keycode = code
			e.pressed = on
			Input.parse_input_event(e)
			if on:
				await get_tree().create_timer(hold, true, false, true).timeout

	func pad(button: JoyButton, hold: float = 0.05) -> void:
		for on: bool in [true, false]:
			var e := InputEventJoypadButton.new()
			e.button_index = button
			e.pressed = on
			e.pressure = 1.0 if on else 0.0
			Input.parse_input_event(e)
			if on:
				await get_tree().create_timer(hold, true, false, true).timeout

	## 点一下某个菜单项的正中。
	func click(item: String) -> void:
		var b: Control = get_node("/root/Main/ScreensLayer/Screens").get_node("%" + item) as Control
		var at: Vector2 = get_viewport().get_final_transform() * (b.get_global_transform_with_canvas() * (b.size * 0.5))
		var m := InputEventMouseMotion.new()
		m.position = at
		m.global_position = at
		Input.parse_input_event(m)
		await get_tree().process_frame
		for on: bool in [true, false]:
			var e := InputEventMouseButton.new()
			e.button_index = MOUSE_BUTTON_LEFT
			e.pressed = on
			e.position = at
			e.global_position = at
			Input.parse_input_event(e)
			await get_tree().process_frame

	## 临时关掉截图标记，发一次系统的失焦通知，走和真实情况相同的代码。
	func lose_focus() -> void:
		Capture.active = false
		get_tree().root.propagate_notification(NOTIFICATION_WM_WINDOW_FOCUS_OUT)
		Capture.active = true

	func jump_scroll(to: float) -> void:
		get_node("/root/Main").set("_drift_pos", to)

	func expect_drawing(on: bool) -> void:
		_report("执笔=%s" % Game.drawing, Game.drawing == on)

	func expect(state: StringName, paused: bool, focus: String) -> void:
		var f: Control = get_viewport().gui_get_focus_owner()
		var fname: String = String(f.name) if f != null else ""
		var ok: bool = Game.state == state and get_tree().paused == paused and (focus == "" or fname == focus)
		_report("状态=%s 暂停=%s 焦点=%s 卷动=%.0f" % [Game.state, get_tree().paused, fname, Game.scroll], ok)

	func _report(text: String, ok: bool) -> void:
		print("[capture] 走查 %s %s" % ["相符" if ok else "不符", text])
