extends RefCounted
## 试玩走查用的自动演示（--demo=qa:<名字>）。只用玩家能做的操作（真实按键、鼠标点按与拖动），
## 另挂一个记录节点：打印状态变化、按事件自动截图、按战场时间安排动作。事件格式见 scripts/dev/demos.gd。

const R := "/root/QaRec"


class Rec:
	extends Node

	var script_name: String = ""
	var plan: Array = []   # [{"s": 战场秒, "m": 方法, "a": 参数}]
	var timers: Array = [] # [{"t": 截图秒, "m": 方法, "a": 参数}]
	var _state: StringName = &""
	var _deaths: int = 0
	var _lives: int = -1
	var _paused: bool = false
	var _alive: bool = true
	var _next_status: float = 0.0
	var _ring: Array = []
	var _frame: int = 0
	var _first_bullet: bool = false
	var _kills: int = 0
	var _strokes: int = 0
	var _drawing: bool = false
	var real_start: float = 0.0
	var idle_mode: bool = false
	var over_done: bool = false
	var ring_on: bool = false

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS
		process_priority = 500
		Game.hint_changed.connect(func(t: String) -> void: note("hint='%s' stage_t=%.2f" % [t, Game.stage_time]))
		Game.banner_requested.connect(func(a: String, b: String, s: float) -> void: note("banner %s %s %.1f" % [a, b, s]))
		Game.run_finished.connect(func(st: Dictionary) -> void: note("finished %s real=%.2f" % [str(st), Capture._t - real_start]))

	func now() -> float:
		return Capture._t

	func note(s: String) -> void:
		print("[qa] t=%.2f %s" % [Capture._t, s])

	func shot(tag: String) -> void:
		Capture._shoot("shot_%06.2f_%s" % [Capture._t, tag])

	func after(sec: float, m: String, a: Array = []) -> void:
		timers.append({"t": Capture._t + sec, "m": m, "a": a})

	func _process(_d: float) -> void:
		if not Capture._started:
			return
		_frame += 1
		var p: Node = Game.player if is_instance_valid(Game.player) else null
		if Game.state != _state:
			note("state %s -> %s" % [_state, Game.state])
			_state = Game.state
			if _state == &"play":
				real_start = Capture._t
				_deaths = 0
				_kills = 0
				_strokes = 0
				_lives = Game.lives
				status("开局")
			if _state == &"over" and idle_mode:
				for k: float in [0.05, 0.4, 0.75, 1.2, 2.0]:
					after(k, "shot", ["over%.2f" % k])
				if not over_done:
					over_done = true
					after(2.6, "status", ["点再来一局之前"])
					after(2.7, "click", ["ResultAgain"])
					after(3.0, "status", ["再来一局之后0.3s"])
					after(3.0, "shot", ["again0.3"])
					after(4.0, "shot", ["again1.3"])
					after(5.5, "status", ["再来一局之后2.8s"])
					after(5.6, "quit")
				else:
					after(3.0, "quit")
		if get_tree().paused != _paused:
			_paused = get_tree().paused
			note("paused=%s" % _paused)
		if Game.drawing != _drawing:
			_drawing = Game.drawing
			note("drawing=%s ink=%.3f strokes=%d stage_t=%.2f" % [_drawing, Game.ink, Game.strokes, Game.stage_time])
		if Game.state == &"play":
			if Game.deaths != _deaths:
				_deaths = Game.deaths
				note("中弹 deaths=%d lives=%d stage_t=%.2f pos=%s" % [Game.deaths, Game.lives, Game.stage_time, str(p.position) if p else "-"])
				if idle_mode:
					var i: int = 0
					for r: Array in _ring:
						var img: Image = r[1]
						if img.get_format() >= Image.FORMAT_RF:
							img.linear_to_srgb()
							img.convert(Image.FORMAT_RGB8)
						img.save_png(Capture._out.path_join("shot_%06.2f_before_death%d_%d.png" % [float(r[0]), _deaths, i]))
						i += 1
					_ring.clear()
					for k: float in [0.0, 0.1, 0.25, 0.5, 0.9, 1.5, 2.0, 2.7, 3.8]:
						after(k, "shot", ["death%d+%.2f" % [_deaths, k]])
			if Game.strokes != _strokes:
				_strokes = Game.strokes
				note("strokes=%d bullets_cut=%d kills=%d ink=%.3f" % [Game.strokes, Game.bullets_cut, Game.kills, Game.ink])
			if p != null and p.alive != _alive:
				_alive = p.alive
				note("自机 alive=%s" % _alive)
			if not _first_bullet and Game.stage != null and Game.stage.bullets.count > 0:
				_first_bullet = true
				note("第一颗敌弹 stage_t=%.2f" % Game.stage_time)
			if Game.kills != _kills:
				note("kills %d->%d combo=%d stage_t=%.2f" % [_kills, Game.kills, Game.combo, Game.stage_time])
				_kills = Game.kills
			if ring_on and _frame % 12 == 0 and p != null and p.alive:
				var im: Image = get_viewport().get_texture().get_image()
				if im != null and not im.is_empty():
					_ring.append([Capture._t, im])
					if _ring.size() > 6:
						_ring.pop_front()
			if Capture._t >= _next_status:
				_next_status = Capture._t + 2.0
				status("")
			while not plan.is_empty() and Game.stage_time >= float(plan[0]["s"]):
				var e: Dictionary = plan.pop_front()
				callv(String(e["m"]), e["a"])
		var due: Array = []
		var keep: Array = []
		for e: Dictionary in timers:
			(due if Capture._t >= float(e["t"]) else keep).append(e)
		timers = keep
		for e: Dictionary in due:
			callv(String(e["m"]), e["a"])

	func status(tag: String) -> void:
		var p: Node = Game.player if is_instance_valid(Game.player) else null
		var s: String = "%s state=%s stage_t=%.2f score=%d lives=%d deaths=%d ink=%.3f kills=%d strokes=%d cut=%d combo=%d max=%d" % [
			tag, Game.state, Game.stage_time, Game.score, Game.lives, Game.deaths, Game.ink, Game.kills, Game.strokes, Game.bullets_cut, Game.combo, Game.max_combo]
		if p != null and Game.stage != null:
			s += " pos=(%.0f,%.0f) enemies=%d bullets=%d" % [p.position.x, p.position.y, Game.stage.enemies.size(), Game.stage.bullets.count]
		var f: Control = get_viewport().gui_get_focus_owner()
		if f != null:
			s += " focus=%s" % f.name
		note(s)

	func quit() -> void:
		Capture._quit_at = Capture._t

	# —— 键盘：发真实的按键事件 ——
	func key(code: int, pressed: bool) -> void:
		var ev := InputEventKey.new()
		ev.keycode = code
		ev.physical_keycode = code
		ev.pressed = pressed
		Input.parse_input_event(ev)

	func press(code: int, hold: float = 0.08) -> void:
		key(code, true)
		after(hold, "key", [code, false])

	# —— 手柄：发真实的手柄事件（0 号手柄），走的是按键表到动作的同一条路 ——
	func pad_btn(button: int, pressed: bool) -> void:
		var ev := InputEventJoypadButton.new()
		ev.device = 0
		ev.button_index = button as JoyButton
		ev.pressed = pressed
		ev.pressure = 1.0 if pressed else 0.0
		Input.parse_input_event(ev)

	func pad_tap(button: int, hold: float = 0.08) -> void:
		pad_btn(button, true)
		after(hold, "pad_btn", [button, false])

	func pad_axis(axis: int, value: float) -> void:
		var ev := InputEventJoypadMotion.new()
		ev.device = 0
		ev.axis = axis as JoyAxis
		ev.axis_value = value
		Input.parse_input_event(ev)

	# —— 鼠标：点某个按钮（先移上去再按下松开） ——
	func click(node_name: String) -> void:
		var c: Control = get_tree().root.find_child(node_name, true, false) as Control
		if c == null:
			note("找不到按钮 %s" % node_name)
			return
		var wp: Vector2 = c.get_viewport().get_final_transform() * (c.get_global_transform_with_canvas() * (c.size * 0.5))
		note("鼠标点 %s 窗口坐标 %s 可见=%s" % [node_name, str(wp), str(c.is_visible_in_tree())])
		_motion(wp, false)
		after(0.15, "_button", [wp, true])
		after(0.25, "_button", [wp, false])

	func _motion(wp: Vector2, down: bool) -> void:
		var m := InputEventMouseMotion.new()
		m.position = wp
		m.global_position = wp
		m.button_mask = MOUSE_BUTTON_MASK_LEFT if down else 0
		Input.parse_input_event(m)

	func _button(wp: Vector2, pressed: bool) -> void:
		var b := InputEventMouseButton.new()
		b.button_index = MOUSE_BUTTON_LEFT
		b.pressed = pressed
		b.position = wp
		b.global_position = wp
		Input.parse_input_event(b)

	# —— 执笔 ——
	func stroke(dur: float, pts: Array, tag: String = "") -> void:
		Capture._strokes.append({"t0": Capture._t, "dur": dur, "pts": pts, "i": -1})
		note("画笔 %s dur=%.2f pts=%s ink=%.3f stage_t=%.2f" % [tag, dur, str(pts), Game.ink, Game.stage_time])
		if tag != "":
			shot(tag + "_a前")
			after(dur * 0.55, "shot", [tag + "_b中"])
			after(dur + 0.05, "shot", [tag + "_c松手"])
			after(dur + 0.2, "shot", [tag + "_d后0.2"])
			after(dur + 0.6, "shot", [tag + "_e后0.6"])
			after(dur + 1.3, "shot", [tag + "_f后1.3"])

	## 横着划过当前敌机最多的那一行。
	func slash_enemies(dur: float, tag: String = "") -> void:
		var best: Array = []
		for e: Node2D in Game.stage.enemies:
			if not e.alive or e.position.y < 40.0 or e.position.y > 900.0:
				continue
			var row: Array = []
			for o: Node2D in Game.stage.enemies:
				if o.alive and absf(o.position.y - e.position.y) < 30.0 and o.position.x > 0.0 and o.position.x < 900.0:
					row.append(o.position)
			if row.size() > best.size():
				best = row
		if best.is_empty():
			note("没有敌机可斩 " + tag)
			return
		best.sort_custom(func(a: Vector2, b: Vector2) -> bool: return a.x < b.x)
		var pts: Array = [best[0] + Vector2(-90, 8)]
		pts.append_array(best)
		pts.append(best[best.size() - 1] + Vector2(90, -8))
		note("斩目标 %s" % str(best))
		stroke(dur, pts, tag)

	## 横着划过敌弹最密的高度带。
	func cut_bullets(dur: float, tag: String = "") -> void:
		var b: Node = Game.stage.bullets
		var best_y: float = -1.0
		var best_n: int = 0
		for y: int in range(150, 1000, 40):
			var n: int = 0
			for i: int in range(b.count):
				if absf(b.pos[i].y - y) < 40.0:
					n += 1
			if n > best_n:
				best_n = n
				best_y = y
		if best_n == 0:
			note("场上没有敌弹 " + tag)
			return
		note("截弹目标 y=%.0f 附近 %d 颗" % [best_y, best_n])
		stroke(dur, [Vector2(100, best_y + 20), Vector2(450, best_y - 20), Vector2(800, best_y + 20)], tag)

	func seq_now(length: float, fps: float) -> void:
		Capture._seq_from = Capture._t
		Capture._seq_next = Capture._t
		Capture._seq_to = Capture._t + length
		Capture._seq_step = 1.0 / fps
		note("开始连拍 %.1f 秒 stage_t=%.2f" % [length, Game.stage_time])


static func _call(t: float, method: String, args: Array = []) -> Dictionary:
	return {"t": t, "do": "call", "node": R, "method": method, "args": args}


static func _plan(s: float, method: String, args: Array = []) -> Dictionary:
	return {"s": s, "m": method, "a": args}


static func _weave(until: float = 90.0) -> Array:
	var ev: Array = []
	var t: float = 0.6
	var dir: float = 1.0
	while t < until:
		ev.append({"t": t, "do": "move", "x": dir, "y": 0.0})
		ev.append({"t": t + 0.55, "do": "move", "x": 0.0, "y": 0.0})
		t += 1.1
		dir = -dir
	return ev


static func _sorted(ev: Array) -> Array:
	ev.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["t"]) < float(b["t"]))
	return ev


static func get_demo(demo_name: String) -> Array:
	var rec := Rec.new()
	rec.name = "QaRec"
	rec.script_name = demo_name
	(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(rec)
	var ev: Array = []
	match demo_name:
		"title_keys":
			ev = [
				_call(1.0, "status", ["标题"]), _call(1.0, "shot", ["t1"]), _call(5.0, "shot", ["t5"]),
				_call(5.2, "press", [KEY_DOWN]), _call(5.6, "status", ["按下1"]), _call(5.6, "shot", ["down1"]),
				_call(5.8, "press", [KEY_DOWN]), _call(6.2, "status", ["按下2"]), _call(6.2, "shot", ["down2"]),
				_call(6.4, "press", [KEY_DOWN]), _call(6.8, "status", ["按下3"]),
				_call(7.0, "press", [KEY_UP]), _call(7.4, "status", ["按上1"]),
				_call(7.6, "press", [KEY_DOWN]), _call(8.0, "status", ["按下回到第一项"]),
				_call(8.2, "press", [KEY_S]), _call(8.6, "status", ["按S"]),
				_call(8.8, "press", [KEY_W]), _call(9.2, "status", ["按W"]), _call(9.2, "shot", ["after_ws"]),
				_call(9.6, "press", [KEY_ENTER]), _call(9.75, "shot", ["enter+0.15"]), _call(10.6, "status", ["回车后"]),
				_call(10.6, "shot", ["enter+1.0"]), _call(11.8, "shot", ["enter+2.2"]),
			]
		"title_mouse":
			ev = [
				_call(2.0, "click", ["TitleStart"]), _call(2.1, "shot", ["hover"]), _call(2.5, "shot", ["click+0.25"]),
				_call(3.3, "status", ["点开始后"]), _call(3.3, "shot", ["click+1.1"]), _call(4.5, "shot", ["click+2.3"]),
			]
		"idle":
			rec.idle_mode = true
			rec.ring_on = true
			for t: float in [1.0, 3.0, 8.0, 14.0, 20.0, 30.0, 40.0, 52.0, 60.0, 70.0]:
				ev.append(_call(t, "shot", ["idle"]))
		"full":
			ev = _weave()
			rec.plan = [
				_plan(3.9, "slash_enemies", [0.3, "s1"]),
				_plan(9.2, "slash_enemies", [0.35]),
				_plan(10.6, "slash_enemies", [0.35]),
				_plan(16.0, "cut_bullets", [0.45]),
				_plan(22.6, "slash_enemies", [0.35]),
				_plan(29.6, "slash_enemies", [0.5, "swarm"]),
				_plan(35.0, "cut_bullets", [0.45]),
				_plan(43.0, "cut_bullets", [0.45]),
				_plan(53.0, "slash_enemies", [0.5]),
				_plan(56.0, "cut_bullets", [0.45]),
			]
			for k: int in range(1, 9):
				ev.append(_call(k * 9.0, "shot", ["hud"]))
		"full_nobrush":
			ev = _weave()
		"brush_shapes":
			# 短笔、长笔（墨墙）、截弹、斩击。
			rec.plan = [
				_plan(1.5, "stroke", [0.15, [Vector2(420, 700), Vector2(465, 690)], "short_tiny"]),
				_plan(3.9, "slash_enemies", [0.4, "slash1"]),
				_plan(8.6, "stroke", [0.25, [Vector2(330, 600), Vector2(430, 560)], "short100"]),
				_plan(10.4, "slash_enemies", [0.45, "slash2"]),
				_plan(14.6, "cut_bullets", [0.6, "cut1"]),
				_plan(17.0, "stroke", [0.7, [Vector2(100, 760), Vector2(450, 720), Vector2(800, 760)], "wall"]),
				_plan(22.2, "cut_bullets", [0.6, "cut2"]),
				_plan(33.5, "cut_bullets", [0.6, "cut3"]),
				_plan(35.8, "slash_enemies", [0.5, "slash3"]),
				_plan(38.0, "quit"),
			]
		"ink_out":
			# 一笔画到墨尽，紧接着再按；墨没回够时用鼠标和 C 键各试一次。
			var zig: Array = []
			for i: int in range(9):
				zig.append(Vector2(120 if i % 2 == 0 else 780, 300 + i * 70))
			ev = [
				_call(2.6, "shot", ["ink_before"]),
				{"t": 3.0, "do": "stroke", "dur": 2.9, "pts": zig},
				_call(3.0, "status", ["长笔开始"]),
				_call(4.0, "shot", ["ink_mid1"]), _call(4.6, "shot", ["ink_mid2"]), _call(5.0, "shot", ["ink_mid3"]),
				_call(5.3, "shot", ["ink_mid4"]), _call(5.6, "shot", ["ink_mid5"]), _call(5.95, "shot", ["ink_end"]),
				_call(6.0, "status", ["长笔松手"]), _call(6.1, "shot", ["ink_after0.1"]),
				{"t": 6.3, "do": "stroke", "dur": 0.7, "pts": [Vector2(200, 800), Vector2(700, 760)]},
				_call(6.3, "status", ["墨尽后立刻再按鼠标"]),
				_call(6.34, "shot", ["noink_a"]), _call(6.5, "shot", ["noink_b"]), _call(6.8, "shot", ["noink_c"]), _call(7.1, "shot", ["noink_d"]),
				_call(7.3, "status", ["按C之前"]), _call(7.3, "key", [KEY_C, true]), _call(7.4, "shot", ["noinkC_a"]),
				_call(7.4, "key", [KEY_RIGHT, true]), _call(7.8, "shot", ["noinkC_b"]), _call(7.8, "status", ["墨不够时按住C+右"]),
				_call(8.0, "key", [KEY_RIGHT, false]), _call(8.0, "key", [KEY_C, false]),
				_call(8.3, "shot", ["ink_regen"]), _call(8.3, "status", ["回墨中"]),
				_call(9.3, "shot", ["ink_regen2"]), _call(9.3, "status", ["回墨中2"]),
				# 墨刚过起笔线时画一笔长的，看画到一半断墨
				_call(10.3, "status", ["刚够起笔"]),
				{"t": 10.35, "do": "stroke", "dur": 1.6, "pts": [Vector2(100, 650), Vector2(800, 600), Vector2(100, 500)]},
				_call(10.7, "shot", ["low_a"]), _call(11.0, "shot", ["low_b"]), _call(11.3, "shot", ["low_c"]), _call(11.7, "shot", ["low_d"]),
				_call(12.2, "status", ["低墨长笔之后"]),
			]
		"pad":
			# 只用手柄从标题页进战斗：十字键和摇杆选菜单、A 确认；摇杆移动、LB 低速；
			# X / RT / RB 各执一笔（摇杆挪笔尖）；Start 暂停，菜单里十字键选、A 继续。
			ev = [
				_call(1.0, "status", ["标题"]),
				_call(1.2, "pad_tap", [JOY_BUTTON_DPAD_DOWN]), _call(1.6, "status", ["十字下"]),
				_call(1.8, "pad_tap", [JOY_BUTTON_DPAD_UP]), _call(2.2, "status", ["十字上"]),
				_call(2.4, "pad_axis", [JOY_AXIS_LEFT_Y, 1.0]), _call(2.5, "pad_axis", [JOY_AXIS_LEFT_Y, 0.0]), _call(2.9, "status", ["摇杆下"]),
				_call(3.0, "pad_axis", [JOY_AXIS_LEFT_Y, -1.0]), _call(3.1, "pad_axis", [JOY_AXIS_LEFT_Y, 0.0]), _call(3.4, "status", ["摇杆上"]),
				_call(3.6, "pad_tap", [JOY_BUTTON_A]), _call(4.6, "status", ["A 之后"]),
				_call(6.0, "status", ["移动前"]),
				_call(6.0, "pad_axis", [JOY_AXIS_LEFT_X, 1.0]), _call(6.5, "status", ["摇杆右 0.5 秒"]), _call(6.5, "pad_axis", [JOY_AXIS_LEFT_X, 0.0]),
				_call(6.6, "pad_btn", [JOY_BUTTON_LEFT_SHOULDER, true]), _call(6.6, "pad_axis", [JOY_AXIS_LEFT_X, -1.0]),
				_call(7.1, "status", ["LB+摇杆左 0.5 秒"]), _call(7.1, "pad_axis", [JOY_AXIS_LEFT_X, 0.0]), _call(7.1, "pad_btn", [JOY_BUTTON_LEFT_SHOULDER, false]),
				_call(7.2, "pad_axis", [JOY_AXIS_LEFT_X, 0.5]), _call(7.7, "status", ["摇杆半推右 0.5 秒"]), _call(7.7, "pad_axis", [JOY_AXIS_LEFT_X, 0.0]),
				_call(7.9, "pad_btn", [JOY_BUTTON_X, true]), _call(7.95, "pad_axis", [JOY_AXIS_LEFT_Y, -1.0]),
				_call(8.5, "status", ["X+摇杆上"]), _call(8.5, "shot", ["pad_x_up"]),
				_call(8.6, "pad_axis", [JOY_AXIS_LEFT_Y, 0.0]), _call(8.6, "pad_axis", [JOY_AXIS_LEFT_X, 1.0]),
				_call(9.1, "shot", ["pad_x_right"]), _call(9.1, "pad_axis", [JOY_AXIS_LEFT_X, 0.0]), _call(9.15, "pad_btn", [JOY_BUTTON_X, false]),
				_call(9.5, "status", ["松 X 之后"]),
				_call(10.4, "pad_axis", [JOY_AXIS_TRIGGER_RIGHT, 1.0]), _call(10.45, "pad_axis", [JOY_AXIS_LEFT_X, -1.0]),
				_call(11.0, "status", ["RT+摇杆左"]), _call(11.0, "shot", ["pad_rt_left"]),
				_call(11.1, "pad_axis", [JOY_AXIS_LEFT_X, 0.0]), _call(11.15, "pad_axis", [JOY_AXIS_TRIGGER_RIGHT, 0.0]),
				_call(11.5, "status", ["松 RT 之后"]),
				_call(12.4, "pad_btn", [JOY_BUTTON_RIGHT_SHOULDER, true]), _call(12.45, "pad_axis", [JOY_AXIS_LEFT_Y, -1.0]),
				_call(13.0, "status", ["RB+摇杆上"]),
				_call(13.1, "pad_axis", [JOY_AXIS_LEFT_Y, 0.0]), _call(13.15, "pad_btn", [JOY_BUTTON_RIGHT_SHOULDER, false]),
				_call(13.5, "status", ["松 RB 之后"]),
				_call(14.0, "pad_tap", [JOY_BUTTON_START]), _call(14.5, "status", ["Start 之后"]), _call(14.5, "shot", ["pad_pause"]),
				_call(14.7, "pad_tap", [JOY_BUTTON_DPAD_DOWN]), _call(15.1, "status", ["暂停里十字下"]),
				_call(15.3, "pad_tap", [JOY_BUTTON_DPAD_UP]), _call(15.7, "status", ["暂停里十字上"]),
				_call(15.9, "pad_tap", [JOY_BUTTON_A]), _call(16.4, "status", ["A 继续之后"]),
				_call(16.8, "pad_tap", [JOY_BUTTON_START]), _call(17.2, "status", ["再按 Start"]),
				_call(17.4, "pad_tap", [JOY_BUTTON_START]), _call(17.8, "status", ["第三次 Start"]),
				_call(18.0, "pad_btn", [JOY_BUTTON_DPAD_LEFT, true]), _call(18.5, "status", ["十字左 0.5 秒"]), _call(18.5, "pad_btn", [JOY_BUTTON_DPAD_LEFT, false]),
				_call(19.0, "quit"),
			]
		"dry_key":
			# 墨见底时按住 C 加方向键：飞机不该动；一直按着，墨回够了应当就地起笔。
			ev = [
				{"t": 3.0, "do": "call", "node": "/root/Game", "method": "set_ink", "args": [0.02]},
				_call(3.05, "status", ["墨见底"]),
				_call(3.1, "key", [KEY_C, true]), _call(3.15, "key", [KEY_RIGHT, true]),
				_call(3.6, "status", ["按住C+右 0.5 秒"]),
				_call(4.5, "status", ["按住 1.4 秒"]), _call(6.0, "status", ["按住 2.9 秒"]),
				_call(7.5, "status", ["按住 4.4 秒"]), _call(9.0, "status", ["按住 5.9 秒"]),
				_call(9.1, "key", [KEY_RIGHT, false]), _call(9.1, "key", [KEY_C, false]),
				_call(9.6, "status", ["松开后"]),
				_call(9.7, "key", [KEY_RIGHT, true]), _call(10.2, "key", [KEY_RIGHT, false]),
				_call(10.3, "status", ["不按C只按右 0.5 秒"]),
			]
		"kb":
			# 键盘执笔：从自机处向上、再向右、再向左上。
			ev = [
				_call(3.6, "status", ["C之前"]), _call(3.6, "shot", ["kb0"]),
				_call(3.7, "key", [KEY_C, true]), _call(3.9, "shot", ["kb_hold_still"]), _call(3.9, "status", ["按住C未动"]),
				_call(4.0, "key", [KEY_UP, true]), _call(4.5, "shot", ["kb_up"]), _call(5.0, "key", [KEY_UP, false]),
				_call(5.0, "key", [KEY_LEFT, true]), _call(5.45, "key", [KEY_LEFT, false]),
				_call(5.45, "key", [KEY_RIGHT, true]), _call(5.9, "shot", ["kb_right_mid"]), _call(6.35, "key", [KEY_RIGHT, false]),
				_call(6.36, "status", ["松C之前"]), _call(6.4, "shot", ["kb_before_release"]),
				_call(6.45, "key", [KEY_C, false]), _call(6.5, "shot", ["kb_release"]), _call(6.7, "shot", ["kb_after0.25"]), _call(7.2, "shot", ["kb_after0.75"]),
				_call(7.2, "status", ["键盘一笔之后"]),
				# 松 C 时方向键还按着
				_call(9.0, "key", [KEY_C, true]), _call(9.05, "key", [KEY_UP, true]), _call(9.5, "status", ["第二笔中"]),
				_call(9.55, "key", [KEY_C, false]), _call(9.6, "status", ["松C但方向键仍按着"]), _call(10.0, "status", ["0.4s后"]), _call(10.05, "key", [KEY_UP, false]),
				# WASD 推笔尖、按住 Shift 慢推、L 键起笔
				_call(11.0, "key", [KEY_L, true]), _call(11.05, "key", [KEY_A, true]), _call(11.5, "status", ["L+A"]), _call(11.5, "shot", ["kb_L_A"]),
				_call(11.55, "key", [KEY_A, false]), _call(11.6, "key", [KEY_L, false]),
				_call(12.5, "key", [KEY_SHIFT, true]), _call(12.55, "key", [KEY_C, true]), _call(12.6, "key", [KEY_UP, true]),
				_call(13.6, "shot", ["kb_shift_up1s"]), _call(13.65, "key", [KEY_C, false]), _call(13.7, "key", [KEY_UP, false]), _call(13.75, "key", [KEY_SHIFT, false]),
				# 只点一下 C
				_call(15.0, "status", ["点一下C之前"]), _call(15.0, "press", [KEY_C]), _call(15.5, "status", ["点一下C之后"]),
				# 按住超过 3.2 秒
				_call(16.5, "key", [KEY_C, true]), _call(16.6, "key", [KEY_UP, true]), _call(16.9, "key", [KEY_UP, false]),
				_call(19.0, "status", ["按住C 2.5s"]), _call(19.0, "shot", ["kb_hold2.5"]),
				_call(20.2, "status", ["按住C 3.7s"]), _call(20.2, "shot", ["kb_hold3.7"]), _call(20.6, "key", [KEY_C, false]),
			]
		"mouse_same":
			# 与 kb 第一笔同样的路线和时长，用鼠标画（起点取自机出生点）。
			ev = [
				_call(3.6, "status", ["画之前"]),
				_call(3.7, "shot", ["ms0"]),
				{"t": 4.0, "do": "stroke", "dur": 2.4, "pts": [Vector2(450, 1050), Vector2(450, 350), Vector2(135, 350), Vector2(765, 350)]},
				_call(4.5, "shot", ["ms_up"]), _call(5.9, "shot", ["ms_right_mid"]),
				_call(6.38, "shot", ["ms_before_release"]), _call(6.5, "shot", ["ms_release"]), _call(6.7, "shot", ["ms_after0.25"]), _call(7.2, "shot", ["ms_after0.75"]),
				_call(7.2, "status", ["鼠标一笔之后"]),
			]
		"pause":
			ev = [
				# A：鼠标画到一半按 Esc，一直按着鼠标，再按 Esc 继续
				{"t": 4.0, "do": "stroke", "dur": 3.0, "pts": [Vector2(150, 700), Vector2(750, 650), Vector2(150, 550)]},
				_call(4.7, "status", ["暂停前"]), _call(4.7, "press", [KEY_ESCAPE]), _call(5.1, "shot", ["A_paused"]), _call(5.1, "status", ["暂停中"]),
				_call(5.8, "status", ["暂停中1.1s后"]), _call(5.9, "press", [KEY_ESCAPE]), _call(6.0, "shot", ["A_resume0.1"]), _call(6.5, "shot", ["A_resume0.6"]),
				_call(6.5, "status", ["继续后仍按着鼠标"]), _call(7.6, "status", ["松手后"]),
				# B：画到一半按 Esc，暂停期间松开鼠标
				{"t": 9.0, "do": "stroke", "dur": 0.9, "pts": [Vector2(150, 700), Vector2(750, 620)]},
				_call(9.45, "press", [KEY_ESCAPE]), _call(10.2, "shot", ["B_paused_released"]), _call(10.2, "status", ["暂停中已松手"]),
				_call(11.0, "press", [KEY_ESCAPE]), _call(11.1, "shot", ["B_resume0.1"]), _call(11.5, "status", ["继续后"]), _call(11.5, "shot", ["B_resume0.5"]),
				# C：按住 C 执笔中暂停，暂停期间松开 C
				_call(12.5, "key", [KEY_C, true]), _call(12.55, "key", [KEY_UP, true]), _call(13.0, "press", [KEY_ESCAPE]),
				_call(13.3, "key", [KEY_C, false]), _call(13.35, "key", [KEY_UP, false]), _call(13.8, "shot", ["C_paused"]),
				_call(14.2, "press", [KEY_ESCAPE]), _call(14.4, "shot", ["C_resume"]), _call(14.6, "status", ["C继续后"]),
				# D：暂停菜单用鼠标点「继续」
				_call(16.0, "press", [KEY_ESCAPE]), _call(16.6, "status", ["D暂停"]), _call(16.6, "click", ["PauseResume"]), _call(16.7, "shot", ["D_hover"]),
				_call(17.4, "status", ["点继续后"]), _call(17.4, "shot", ["D_resumed"]),
				# E：暂停菜单里按着鼠标在菜单外拖一下
				_call(18.0, "press", [KEY_ESCAPE]),
				{"t": 18.4, "do": "stroke", "dur": 0.5, "pts": [Vector2(100, 200), Vector2(300, 250)]},
				_call(19.2, "status", ["E暂停中拖鼠标后"]), _call(19.3, "press", [KEY_ESCAPE]), _call(19.8, "status", ["E继续后"]), _call(19.8, "shot", ["E_resumed"]),
				# F：暂停→重新开始（键盘）
				_call(24.0, "status", ["重开之前"]), _call(24.0, "press", [KEY_ESCAPE]), _call(24.5, "press", [KEY_DOWN]), _call(24.8, "status", ["选中重开"]), _call(24.8, "shot", ["F_menu"]),
				_call(25.0, "press", [KEY_ENTER]), _call(25.3, "status", ["重开后0.3s"]), _call(25.3, "shot", ["F_restart0.3"]), _call(26.5, "shot", ["F_restart1.5"]), _call(26.5, "status", ["重开后1.5s"]),
				# G：执笔中暂停→返回标题→开一局
				{"t": 30.0, "do": "stroke", "dur": 1.5, "pts": [Vector2(150, 700), Vector2(750, 620)]},
				_call(30.6, "press", [KEY_ESCAPE]), _call(32.0, "click", ["PauseTitle"]), _call(33.2, "status", ["回标题后"]), _call(33.2, "shot", ["G_title"]),
				_call(33.6, "click", ["TitleStart"]), _call(34.3, "status", ["再开一局0.4s"]), _call(34.3, "shot", ["G_new0.4"]),
				_call(35.3, "shot", ["G_new1.4"]), _call(36.5, "shot", ["G_new2.6"]), _call(36.5, "status", ["再开一局2.6s"]),
				_call(37.5, "stroke", [0.4, [Vector2(200, 500), Vector2(700, 470)], "G_stroke"]),
			]
		"pause_hold":
			# 不开无敌：第 5 秒按 Esc 暂停后什么都不做，看战场是不是真的停住。
			ev = [_call(5.0, "status", ["按Esc之前"]), _call(5.0, "shot", ["p_before"]), _call(5.05, "press", [KEY_ESCAPE])]
			for t: float in [5.6, 7.0, 9.0, 12.0, 16.0, 20.0, 25.0, 30.0, 35.0, 40.0, 45.0]:
				ev.append(_call(t, "shot", ["p"]))
				ev.append(_call(t, "status", ["暂停中"]))
		"start_seq":
			ev = [_call(2.0, "press", [KEY_ENTER]), _call(3.6, "status", ["开局后"])]
		"pause_title_clock":
			# 暂停时返回标题（顿帧/慢镜状态是否带到下一局）
			ev = [
				{"t": 3.0, "do": "stroke", "dur": 2.0, "pts": [Vector2(150, 700), Vector2(750, 620)]},
				_call(3.5, "press", [KEY_ESCAPE]), _call(4.0, "click", ["PauseTitle"]), _call(6.0, "click", ["TitleStart"]),
				_call(6.6, "status", ["新局"]), _call(8.6, "status", ["新局2s"]), _call(8.6, "shot", ["new2s"]),
			]
		"dense", "dense_brush":
			ev = _weave()
			rec.plan = [
				_plan(40.3, "seq_now", [6.0, 8.0]),
				_plan(49.8, "seq_now", [11.0 if demo_name == "dense" else 13.0, 10.0]),
			]
			if demo_name == "dense_brush":
				rec.plan.append_array([
					_plan(52.3, "cut_bullets", [0.55]),
					_plan(53.6, "slash_enemies", [0.5]),
					_plan(55.2, "stroke", [0.6, [Vector2(80, 760), Vector2(450, 700), Vector2(820, 760)]]),
					_plan(56.8, "cut_bullets", [0.5]),
					_plan(58.0, "slash_enemies", [0.5]),
				])
				rec.plan.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["s"]) < float(b["s"]))
			rec.plan.append(_plan(62.0, "quit"))
		"hint":
			# 一直不画，看提示出现到收起。
			ev = _weave()
			rec.plan = []
			for s: float in [12.6, 13.2, 14.0, 14.7, 15.0, 16.0, 18.0, 20.0, 22.0, 22.9, 23.4]:
				rec.plan.append(_plan(s, "shot", ["hint_s%.1f" % s]))
			rec.plan.append(_plan(24.0, "quit"))
		"hint_draw":
			# 看到提示后照着画第一笔。
			ev = _weave()
			rec.plan = [
				_plan(15.6, "shot", ["before"]),
				_plan(16.0, "stroke", [0.6, [Vector2(150, 330), Vector2(450, 260), Vector2(750, 330)], "first"]),
				_plan(19.5, "quit"),
			]
		"hint_early":
			# 提示出现前无意点了一下 / 画了一笔，之后还会不会提示。
			ev = _weave()
			rec.plan = [
				_plan(2.0, "stroke", [0.2, [Vector2(400, 700), Vector2(460, 690)]]),
				_plan(14.8, "shot", ["early_s14.8"]),
				_plan(15.5, "quit"),
			]
		"ratio":
			ev = _weave()
			for t: float in [1.0, 5.0, 10.0, 15.0, 20.0]:
				ev.append(_call(t, "shot", ["r"]))
			rec.plan = [_plan(4.0, "slash_enemies", [0.4]), _plan(16.0, "stroke", [0.8, [Vector2(30, 420), Vector2(450, 300), Vector2(870, 420)]])]
			ev.append(_call(16.6, "shot", ["r_brush"]))
		_:
			push_warning("未知的走查演示：%s" % demo_name)
	return _sorted(ev)
