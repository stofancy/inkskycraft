extends RefCounted
## 审查「陈列室与外壳」时用来复现问题的演示脚本（--demo=revB:<名字>）。事件格式见 scripts/dev/demos.gd。
## 按键、鼠标都发真实事件；另挂一个小节点跑代码、打印状态，看日志里 [revB] 开头的行。
##   stay        配合 --fx：停在一项上不动 14 秒，每秒记一次敌机和自机
##   ship_keys   配合 --fx=stroke：在陈列室按方向键和 A/D，看自机动不动
##   muzzle_low  配合 --fx=muzzle：点战场下方，看铜风筝还开不开火
##   graze_top   配合 --fx=graze：点战场上方，看还有没有敌弹
##   hit_low     配合 --fx=shot_hit：点战场底部，看火羽还打不打得到铜风筝
##   hover       战斗里鼠标停在战场中间，按 Esc 暂停、再按回车，看选中的是哪一项
##   hover_over  坠机结算出来时鼠标停在菜单那一带，看选中的是哪一项
##   f11         战斗中和暂停中切换全屏，记窗口焦点通知和背景视口大小
##   monkey1..N  按当时的界面随机操作（真实按键、鼠标、手柄），每帧核对界面和全局状态对不对得上，不符就记一行

const GALLERY: String = "/root/Main/World/StageSlot/Gallery"
const R: String = "/root/RevB"


class Runner extends Node:
	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS

	func run(what: Callable) -> void:
		what.call()

	func _notification(what: int) -> void:
		if what == NOTIFICATION_WM_WINDOW_FOCUS_OUT or what == NOTIFICATION_WM_WINDOW_FOCUS_IN:
			print("[revB] t=%.2f 窗口%s焦点" % [Capture._t, "失去" if what == NOTIFICATION_WM_WINDOW_FOCUS_OUT else "得到"])


## 随机操作：每隔一小会儿按当时的界面挑一个动作，每帧核对状态。
class Monkey extends Node:
	var rng := RandomNumberGenerator.new()
	var _next: float = 1.0
	var _releases: Array = []
	var _since_state: float = 0.0
	var _since_pause: float = 0.0
	var _state: StringName = &""
	var _paused: bool = false
	var _bad: Dictionary = {}
	var _counts: Dictionary = {}
	var _next_say: float = 5.0

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS
		process_priority = 600
		# 重开一局时状态从 play 到 play，只看值看不出来，所以按信号清零。
		Game.state_changed.connect(func(_s: StringName) -> void: _since_state = 0.0)
		Game.pause_changed.connect(func(_p: bool) -> void: _since_pause = 0.0)

	func _process(_d: float) -> void:
		if not Capture._started:
			return
		var t: float = Capture._t
		var dt: float = 1.0 / 60.0
		_since_state += dt
		_since_pause += dt
		if Game.state != _state:
			_state = Game.state
			_counts[_state] = int(_counts.get(_state, 0)) + 1
		if get_tree().paused != _paused:
			_paused = get_tree().paused
		# 先核对再发事件：没合并输入时事件当场派发，状态会在这一帧里变。
		_check(t)
		var keep: Array = []
		for r: Dictionary in _releases:
			if t >= float(r["t"]):
				(r["f"] as Callable).call()
			else:
				keep.append(r)
		_releases = keep
		if t >= _next:
			_next = t + rng.randf_range(0.03, 0.7)
			_act(t)
		if t >= _next_say:
			_next_say += 20.0
			print("[revB] t=%.0f 进入各界面次数=%s 全场节点=%d 孤儿=%d 对象=%d" % [t, _counts, get_tree().get_node_count(),
				int(Performance.get_monitor(Performance.OBJECT_ORPHAN_NODE_COUNT)), int(Performance.get_monitor(Performance.OBJECT_COUNT))])

	func _bad_once(t: float, what: String) -> void:
		var n: int = int(_bad.get(what, 0)) + 1
		_bad[what] = n
		if n == 1 or n == 30 or n == 300:
			print("[revB] 不符 t=%.2f %s（第 %d 帧）state=%s 暂停=%s" % [t, what, n, Game.state, _paused])

	func _check(t: float) -> void:
		var root: Node = get_tree().root
		var screens: Node = root.get_node("Main/ScreensLayer/Screens")
		var curtain: Control = root.get_node("Main/CurtainLayer/Curtain")
		var env: Environment = (root.get_node("Main/Env") as WorldEnvironment).environment
		var settled: bool = _since_state > 1.2 and _since_pause > 0.6
		var f: Control = get_viewport().gui_get_focus_owner()
		if _since_state > 0.7 and curtain.visible and Game.state != &"gallery":
			_bad_once(t, "换场遮罩没有收起")
		if Game.state == &"title" and settled:
			if not screens._title.visible or screens._title.modulate.a < 0.99:
				_bad_once(t, "标题没显示出来")
			if f == null:
				_bad_once(t, "标题没有焦点")
			if _paused:
				_bad_once(t, "标题仍在暂停")
		if _paused and settled and (not screens._pause.visible or f == null):
			_bad_once(t, "暂停菜单没有显示或没有焦点")
		if (Game.state == &"clear" or Game.state == &"over") and settled and (not screens._result.visible or f == null):
			_bad_once(t, "结算没有显示或没有焦点")
		if (Game.state == &"play" or Game.state == &"gallery") and not _paused and settled:
			if screens._title.visible or screens._pause.visible or screens._result.visible:
				_bad_once(t, "菜单没有收起")
			if f != null:
				_bad_once(t, "战场里还留着菜单焦点 %s" % f.name)
			if not (root.get_node("Main/FrameLayer/Frame/Field") as Control).visible:
				_bad_once(t, "战场文字没有放回来")
		if Game.state != &"gallery":
			if Clock.extra_scale != 1.0:
				_bad_once(t, "慢放没有还原")
			if not env.glow_enabled:
				_bad_once(t, "泛光没有还原")
			if Game.state != &"play" and _since_state > 1.2 and Clock.slow_amount > 0.0:
				_bad_once(t, "慢镜没有退掉")
		if (Game.state == &"title") == Fx._active():
			_bad_once(t, "特效登记不对")
		if Game.state == &"title" and _since_state > 1.5:
			if Audio._brush.playing or Audio._slow > 0.0:
				_bad_once(t, "回标题后运笔声或低通还在")
			for l: PointLight2D in Fx._lights:
				if l.enabled:
					_bad_once(t, "回标题后还有灯亮着")
			for l: OmniLight3D in root.get_node("Main/BgViewport/Stage1Bg")._lights:
				if l.visible:
					_bad_once(t, "回标题后背景里还有灯亮着")
			if Fx._popups.get_child_count() > 0:
				_bad_once(t, "回标题后还有飘字")
		var hidden: bool = Input.mouse_mode == Input.MOUSE_MODE_HIDDEN
		if hidden and (Game.state != &"play" or _paused):
			_bad_once(t, "菜单里系统指针没有放出来")

	func _key(code: Key, hold: float = 0.05) -> void:
		_send_key(code, true)
		_releases.append({"t": Capture._t + hold, "f": func() -> void: _send_key(code, false)})

	func _send_key(code: Key, down: bool) -> void:
		var e := InputEventKey.new()
		e.keycode = code
		e.physical_keycode = code
		e.pressed = down
		Input.parse_input_event(e)

	func _pad(b: JoyButton) -> void:
		for down: bool in [true, false]:
			var e := InputEventJoypadButton.new()
			e.button_index = b
			e.pressed = down
			Input.parse_input_event(e)

	func _to_win(p: Vector2) -> Vector2:
		var world: Node2D = get_tree().root.get_node("Main/World")
		return get_window().get_final_transform() * (world.get_global_transform_with_canvas() * p)

	func _move_mouse(p: Vector2, down: bool) -> void:
		var m := InputEventMouseMotion.new()
		m.position = _to_win(p)
		m.global_position = m.position
		m.button_mask = MOUSE_BUTTON_MASK_LEFT if down else 0
		Input.parse_input_event(m)

	func _button(p: Vector2, down: bool) -> void:
		var b := InputEventMouseButton.new()
		b.button_index = MOUSE_BUTTON_LEFT
		b.pressed = down
		b.position = _to_win(p)
		b.global_position = b.position
		Input.parse_input_event(b)

	func _act(t: float) -> void:
		var f: Control = get_viewport().gui_get_focus_owner()
		var r: float = rng.randf()
		if _paused or Game.state == &"title" or Game.state == &"clear" or Game.state == &"over":
			if r < 0.35:
				_key([KEY_UP, KEY_DOWN, KEY_W, KEY_S].pick_random())
			elif r < 0.5 and _paused:
				_key(KEY_ESCAPE)
			elif r < 0.6:
				_pad(JOY_BUTTON_DPAD_DOWN)
			elif f != null and f.name != &"TitleQuit":
				if r < 0.8:
					_key(KEY_ENTER)
				else:
					_pad(JOY_BUTTON_A)
			return
		if Game.state == &"gallery":
			if r < 0.45:
				_key([KEY_UP, KEY_DOWN].pick_random())
			elif r < 0.6:
				_key(KEY_SPACE)
			elif r < 0.7:
				_key(KEY_TAB)
			elif r < 0.88:
				var p := Vector2(rng.randf_range(0.0, 900.0), rng.randf_range(0.0, 1200.0))
				_button(p, true)
				_button(p, false)
			else:
				_key(KEY_ESCAPE)
			return
		if r < 0.55:
			var a := Vector2(rng.randf_range(0.0, 900.0), rng.randf_range(0.0, 1000.0))
			var b := Vector2(rng.randf_range(0.0, 900.0), rng.randf_range(0.0, 1000.0))
			_move_mouse(a, false)
			_button(a, true)
			for i: int in range(1, 13):
				var q: Vector2 = a.lerp(b, float(i) / 12.0)
				_releases.append({"t": t + 0.02 * float(i), "f": func() -> void: _move_mouse(q, true)})
			_releases.append({"t": t + 0.26, "f": func() -> void: _button(b, false)})
		elif r < 0.7:
			_key(KEY_C, rng.randf_range(0.1, 1.2))
			_key(KEY_LEFT, 0.5)
		elif r < 0.78:
			Game.player.hit()
		elif r < 0.82 and rng.randf() < 0.4:
			Game.finish_run(true)
		else:
			_key(KEY_ESCAPE)


static func get_demo(demo_name: String) -> Array:
	var r := Runner.new()
	r.name = "RevB"
	_tree().root.add_child.call_deferred(r)
	var ev: Array = []
	match demo_name:
		"stay":
			for i: int in range(14):
				ev.append(_say(float(i + 1)))
		"ship_keys":
			ev = [_say(1.0), _key(1.1, KEY_D, true), _say(1.7), _key(1.75, KEY_D, false), _say(2.0), _shot(2.0, "after_D"),
				_key(2.2, KEY_DOWN, true), _key(2.32, KEY_DOWN, false), _say(2.5), _shot(3.2, "after_down"), _say(3.2)]
		"muzzle_low":
			ev = [_say(1.0), _say(4.0), _click(4.1, Vector2(450.0, 900.0))]
			for i: int in range(8):
				ev.append(_say(4.2 + i))
		"graze_top":
			ev = [_say(1.0), _say(2.0), _click(2.1, Vector2(450.0, 250.0))]
			for i: int in range(6):
				ev.append(_say(2.2 + i))
		"hit_low":
			ev = [_say(1.0), _say(2.0), _click(2.1, Vector2(450.0, 1150.0)), _hits(2.2), _hits(7.0), _shot(3.0, "low")]
		"hover":
			ev = [
				{"t": 3.0, "do": "stroke", "dur": 0.3, "pts": [Vector2(200.0, 640.0), Vector2(450.0, 592.0)]},
				_focus(3.9), _key(4.0, KEY_ESCAPE, true), _key(4.06, KEY_ESCAPE, false), _focus(4.05), _focus(4.5), _shot(4.5, "paused"),
				_key(4.6, KEY_ENTER, true), _key(4.66, KEY_ENTER, false), _focus(5.2), _shot(5.2, "after_enter")]
		"hover_over":
			ev = [
				{"t": 3.0, "do": "stroke", "dur": 0.3, "pts": [Vector2(200.0, 900.0), Vector2(450.0, 880.0)]},
				_run(4.0, func() -> void: Game.finish_run(true)), _focus(4.5), _focus(5.2), _shot(5.4, "result")]
		"f11":
			ev = [_view(2.0)]
			for i: int in range(6):
				ev.append(_key(2.5 + i, KEY_F11, true))
				ev.append(_key(2.55 + i, KEY_F11, false))
				ev.append(_view(3.2 + i))
				ev.append(_shot(3.2 + i, "f11_%d" % i))
			ev.append(_key(5.8, KEY_ESCAPE, true))
			ev.append(_key(5.85, KEY_ESCAPE, false))
		_:
			if demo_name.begins_with("monkey"):
				var m := Monkey.new()
				m.rng.seed = 1000 + demo_name.trim_prefix("monkey").to_int()
				_tree().root.add_child.call_deferred(m)
			else:
				push_warning("未知的审查演示：%s" % demo_name)
	ev.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["t"]) < float(b["t"]))
	return ev


static func _tree() -> SceneTree:
	return Engine.get_main_loop() as SceneTree


static func _node(path: String) -> Node:
	return _tree().root.get_node_or_null(path)


static func _run(t: float, what: Callable) -> Dictionary:
	return {"t": t, "do": "call", "node": R, "method": "run", "args": [what]}


static func _shot(t: float, tag: String) -> Dictionary:
	return _run(t, func() -> void: Capture._shoot("shot_%06.2f_%s" % [Capture._t, tag]))


static func _key(t: float, code: Key, pressed: bool) -> Dictionary:
	return _run(t, func() -> void:
		var e := InputEventKey.new()
		e.keycode = code
		e.physical_keycode = code
		e.pressed = pressed
		Input.parse_input_event(e))


## 点一下战场坐标 p。
static func _click(t: float, p: Vector2) -> Dictionary:
	return _run(t, func() -> void:
		var world: Node2D = _node("/root/Main/World") as Node2D
		var wp: Vector2 = world.get_window().get_final_transform() * (world.get_global_transform_with_canvas() * p)
		for down: bool in [true, false]:
			var b := InputEventMouseButton.new()
			b.button_index = MOUSE_BUTTON_LEFT
			b.pressed = down
			b.position = wp
			b.global_position = wp
			Input.parse_input_event(b))


static func _say(t: float) -> Dictionary:
	return _run(t, func() -> void:
		var g: Node = _node(GALLERY)
		var s: String = "[revB] t=%.2f state=%s 暂停=%s 倍率=%.3f 墨色=%.2f" % [Capture._t, Game.state, _tree().paused, Engine.time_scale, Clock.slow_amount]
		if g != null:
			s += " 项=%s 敌弹=%d 敌机=[" % [g.items[g.index].title, g.bullets.count]
			var list: Array = g.enemies
			for i: int in range(list.size()):
				var raw: Variant = list[i]
				s += "已释放 " if not is_instance_valid(raw) else "alive=%s age=%.2f pos=%s " % [raw.alive, raw.age, raw.position]
			s += "]"
			if g.player != null:
				s += " 自机=%s steering_brush=%s" % [g.player.position, g.player.steering_brush]
		print(s))


## 铜风筝的受击闪白和场上自机弹，看有没有打中。
static func _hits(t: float) -> Dictionary:
	return _run(t, func() -> void:
		var g: Node = _node(GALLERY)
		var e: Variant = g.enemies[0] if not g.enemies.is_empty() else null
		if is_instance_valid(e):
			print("[revB] t=%.2f 铜风筝 pos=%s 已掉血=%.1f 自机=%s 自机弹=%d" % [Capture._t, e.position, 1.0e9 - e.hp, g.player.position, g.shots.count]))


static func _focus(t: float) -> Dictionary:
	return _run(t, func() -> void:
		var f: Control = _tree().root.gui_get_focus_owner()
		print("[revB] t=%.2f state=%s 暂停=%s 选中=%s 战场秒=%.2f" % [Capture._t, Game.state, _tree().paused, f.name if f != null else &"无", Game.stage_time]))


static func _view(t: float) -> Dictionary:
	return _run(t, func() -> void:
		var w: Window = _tree().root
		var vp: SubViewport = _node("/root/Main/BgViewport")
		print("[revB] t=%.2f 窗口=%s 模式=%d 有焦点=%s 逻辑视口=%s 背景视口=%s state=%s 暂停=%s" % [Capture._t, w.size, w.mode, w.has_focus(),
			w.get_visible_rect().size, vp.size, Game.state, _tree().paused]))
