extends RefCounted


class Fuzz:
	extends Node
	var rng := RandomNumberGenerator.new()
	var next: float = 0.0
	var keys: Dictionary = {}
	var mouse: bool = false
	var quiet: float = 0.0
	var calm_until: float = 0.0
	var last_state: StringName = &""
	var bad: Dictionary = {}
	var stat: Dictionary = {}
	var idle: float = 0.0
	const KEYS := [KEY_C, KEY_C, KEY_C, KEY_L, KEY_W, KEY_A, KEY_S, KEY_D, KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_SHIFT]
	const PADS := [JOY_BUTTON_X, JOY_BUTTON_RIGHT_SHOULDER, JOY_BUTTON_A, JOY_BUTTON_DPAD_LEFT, JOY_BUTTON_DPAD_UP]

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS
		process_priority = 500
		var seed_v: int = 1
		for a: String in OS.get_cmdline_user_args():
			if a.begins_with("--rseed="):
				seed_v = a.trim_prefix("--rseed=").to_int()
		rng.seed = seed_v

	func flag(k: String, s: String) -> void:
		bad[k] = int(bad.get(k, 0)) + 1
		if int(bad[k]) <= 4:
			print("[fuzz] !! %s t=%.2f %s" % [k, Capture._t, s])

	func count(k: String) -> void:
		stat[k] = int(stat.get(k, 0)) + 1

	func key(code: int, on: bool) -> void:
		var ev := InputEventKey.new()
		ev.keycode = code
		ev.physical_keycode = code
		ev.pressed = on
		Input.parse_input_event(ev)
		if on: keys[code] = true
		else: keys.erase(code)

	func pad(b: int, on: bool) -> void:
		var ev := InputEventJoypadButton.new()
		ev.device = 0
		ev.button_index = b as JoyButton
		ev.pressed = on
		ev.pressure = 1.0 if on else 0.0
		Input.parse_input_event(ev)
		if on: keys["p%d" % b] = b
		else: keys.erase("p%d" % b)

	func wpos(p: Vector2) -> Vector2:
		return Capture._to_window(p)

	func move(p: Vector2) -> void:
		var m := InputEventMouseMotion.new()
		m.position = wpos(p)
		m.global_position = m.position
		m.button_mask = MOUSE_BUTTON_MASK_LEFT if mouse else 0
		Input.parse_input_event(m)

	func btn(p: Vector2, on: bool) -> void:
		var b := InputEventMouseButton.new()
		b.button_index = MOUSE_BUTTON_LEFT
		b.pressed = on
		b.position = wpos(p)
		b.global_position = b.position
		mouse = on
		Input.parse_input_event(b)

	func release_all() -> void:
		for k: Variant in keys.keys():
			if k is String: pad(keys[k], false)
			else: key(k, false)
		if mouse:
			btn(Vector2(400, 400), false)

	func rp() -> Vector2:
		return Vector2(rng.randf_range(-200, 1100), rng.randf_range(-50, 1250))

	func act() -> void:
		var r: float = rng.randf()
		if r < 0.40:
			var k: int = KEYS[rng.randi() % KEYS.size()]
			key(k, not keys.has(k))
		elif r < 0.50:
			var b: int = PADS[rng.randi() % PADS.size()]
			pad(b, not keys.has("p%d" % b))
		elif r < 0.62:
			btn(rp(), not mouse)
		elif r < 0.85:
			move(rp())
		elif r < 0.88:
			key(KEY_ESCAPE, true); key(KEY_ESCAPE, false); count("esc")
		elif r < 0.91 and (get_tree().paused or Game.state != &"play"):
			var fo: Control = get_viewport().gui_get_focus_owner()
			if fo != null and fo.name == &"TitleQuit":
				return
			key(KEY_ENTER, true); key(KEY_ENTER, false); count("enter")
		elif r < 0.94:
			Game.set_ink(rng.randf())
		elif r < 0.95 and Game.state == &"play" and not get_tree().paused:
			Game.stage_time += rng.randf_range(0.0, 8.0)
		elif r < 0.955 and Game.state == &"play":
			Game.lives = 0
			count("last_life")
		elif r < 0.975:
			release_all()
			calm_until = Capture._t + 1.6
			count("calm")

	func _process(_d: float) -> void:
		if not Capture._started:
			return
		var q: Control = get_tree().root.find_child("TitleQuit", true, false) as Control
		if q != null and not (q as Button).disabled:
			(q as Button).pressed.disconnect(Game.quit_game)
			(q as Button).disabled = true
		if Game.state != last_state:
			count("state_" + String(Game.state))
			last_state = Game.state
			if Game.state == &"play":
				pass
		if Capture._t >= next and Capture._t >= calm_until:
			next = Capture._t + rng.randf_range(0.0, 0.25) * (1.0 if rng.randf() < 0.9 else 4.0)
			act()
		check()

	func check() -> void:
		var any_brush: bool = Input.is_action_pressed(&"brush")
		var st: Node = Game.stage
		if Game.ink < 0.0 or Game.ink > 1.0 or is_nan(Game.ink): flag("ink", str(Game.ink))
		if Game.lives < 0: flag("lives", str(Game.lives))
		if get_tree().paused or st == null:
			quiet = 0.0
			return
		var br: Brush = st.brush
		if br.active != Game.drawing: flag("drawing", "%s %s state=%s" % [br.active, Game.drawing, Game.state])
		if br.active and Game.state != &"play": flag("active_out", String(Game.state))
		if br.active: count("frames_drawing")
		var live: int = 0
		for c: Node in br._strokes_root.get_children():
			if not c.is_queued_for_deletion(): live += 1
		if live != br._fading.size() + br._walls.size() + (1 if br.active else 0): flag("strokes", "%d f=%d w=%d a=%s" % [live, br._fading.size(), br._walls.size(), br.active])
		for e: Variant in st.enemies:
			if not is_instance_valid(e): flag("enemy_freed", "")
		if keys.is_empty() and not mouse and not any_brush:
			quiet += Clock.real_delta
		else:
			quiet = 0.0
		if quiet > 0.12 and br.active: flag("stuck_draw", "ptr=%s down=%s" % [br._by_pointer, br._pointer_down])
		if quiet > 0.12 and st.player.steering_brush: flag("stuck_steer", "")
		if quiet > 1.2 and Clock.brush_factor < 1.0: flag("stuck_slow", str(Clock.brush_factor))
		if quiet > 1.2 and Clock._stop_left <= -0.05 and absf(Engine.time_scale - 1.0) > 0.01: flag("time_scale", str(Engine.time_scale))
		if Game.state == &"play" and Game.stage_time < 0.05:
			if Game.score != 0 or Game.combo != 0 or Game.lives != Game.START_LIVES or Game.kills != 0 or Game.strokes != 0: flag("new_run", "score=%d combo=%d lives=%d kills=%d strokes=%d stage_time=%.3f" % [Game.score, Game.combo, Game.lives, Game.kills, Game.strokes, Game.stage_time])

	func report() -> void:
		print("[fuzz] 完 bad=%s stat=%s nodes=%d" % [bad, stat, Performance.get_monitor(Performance.OBJECT_NODE_COUNT)])
		Capture._quit_at = Capture._t


## 按时间安排真实按键，打印自机位置和系统指针状态。
class Keys:
	extends Node

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS

	func key(code: int, on: bool) -> void:
		var ev := InputEventKey.new()
		ev.keycode = code
		ev.physical_keycode = code
		ev.pressed = on
		Input.parse_input_event(ev)

	func say(tag: String) -> void:
		var p: Player = Game.player
		if p == null and get_tree().root.find_child("Gallery", true, false) != null:
			p = (get_tree().root.find_child("Gallery", true, false) as Gallery).player
		print("[revA] t=%.2f %s state=%s 自机=%s steering_brush=%s 系统指针=%s" % [Capture._t, tag, Game.state,
			p.position if p != null else Vector2.INF, p.steering_brush if p != null else false,
			"显示" if Input.mouse_mode == Input.MOUSE_MODE_VISIBLE else "隐藏"])


static func _k(t: float, code: int, on: bool) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/RevKeys", "method": "key", "args": [code, on]}


static func _say(t: float, tag: String) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/RevKeys", "method": "say", "args": [tag]}


## 记录每架敌机被打掉时的位置，和结算前后分数有没有再变。
class Kills:
	extends Node
	var seen: Dictionary = {}
	var off: int = 0
	var all: int = 0
	var fin: Dictionary = {}
	var fin_t: float = -1.0

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS
		process_priority = 500
		Game.run_finished.connect(func(st: Dictionary) -> void:
			fin = st
			fin_t = Capture._t
			print("[revA] 结算 %s" % [st]))

	func _process(_d: float) -> void:
		if Game.stage == null:
			return
		for e: Enemy in Game.stage.enemies:
			if not seen.has(e.get_instance_id()):
				seen[e.get_instance_id()] = true
				e.tree_exiting.connect(func() -> void:
					if e.hp <= 0.0:
						all += 1
						if e.position.y < 0.0 or e.position.x < 0.0 or e.position.x > 900.0:
							off += 1
							print("[revA] 画面外被打掉 stage_t=%.2f pos=%s player=%s age=%.2f" % [Game.stage_time, e.position, Game.player.position if Game.player else Vector2.ZERO, e.age]))
		if fin_t >= 0.0 and Capture._t > fin_t + 3.0:
			print("[revA] 结算表 %d 分，3 秒后侧栏 %d 分；笔数 %d / %d；画面外击破 %d / %d" % [fin["score"], Game.score, fin["strokes"], Game.strokes, off, all])
			fin_t = -1.0
			Capture._quit_at = Capture._t


static func weave(until: float, step: float) -> Array:
	var ev: Array = []
	var t: float = 0.6
	var dir: float = 1.0
	while t < until:
		ev.append({"t": t, "do": "move", "x": dir, "y": 0.0})
		ev.append({"t": t + step * 0.5, "do": "move", "x": 0.0, "y": 0.0})
		t += step
		dir = -dir
	return ev


## 玩家常画的几种难笔：八字、来回涂抹、小圈、压着原路折回、十字交叉。
static func crossings() -> Array:
	var eight: Array = []
	for k: int in range(0, 41):
		var a: float = float(k) / 40.0 * TAU
		eight.append(Vector2(450.0 + sin(a) * 250.0, 500.0 + sin(a * 2.0) * 130.0))
	var scrub: Array = []
	for k: int in range(0, 9):
		scrub.append(Vector2(300.0 if k % 2 == 0 else 600.0, 640.0 + float(k) * 12.0))
	var ring: Array = []
	for k: int in range(0, 33):
		var a2: float = float(k) / 32.0 * TAU * 2.0
		ring.append(Vector2(450.0 + cos(a2) * 45.0, 600.0 + sin(a2) * 45.0))
	var cross: Array = [Vector2(200, 600), Vector2(700, 600), Vector2(700, 420), Vector2(450, 420), Vector2(450, 850)]
	var back: Array = [Vector2(150, 600), Vector2(750, 600), Vector2(150, 604), Vector2(750, 610)]
	var out: Array = []
	var t: float = 1.0
	for pts: Array in [eight, scrub, ring, cross, back]:
		out.append({"t": t - 0.1, "do": "call", "node": "/root/Game", "method": "set_ink", "args": [1.0]})
		out.append({"t": t, "do": "stroke", "dur": 1.0, "pts": pts})
		t += 3.0
	return out


## 折返和绕圈：两折的来回一笔、尖角、收笔回到起笔处的一个圈、从自己中间穿过去的一笔。
static func folds() -> Array:
	var ring: Array = []
	for k: int in range(0, 41):
		var a: float = float(k) / 40.0 * TAU * 1.03 - PI * 0.5
		ring.append(Vector2(450.0 + cos(a) * 170.0, 700.0 + sin(a) * 170.0))
	var shapes: Array = [
		[Vector2(200, 620), Vector2(700, 600), Vector2(220, 700), Vector2(700, 760)],
		[Vector2(200, 800), Vector2(450, 560), Vector2(560, 860), Vector2(700, 600)],
		ring,
		[Vector2(200, 700), Vector2(650, 760), Vector2(650, 560), Vector2(400, 560), Vector2(430, 900)],
	]
	var out: Array = []
	var t: float = 5.0
	for pts: Array in shapes:
		out.append({"t": t - 0.1, "do": "call", "node": "/root/Game", "method": "set_ink", "args": [1.0]})
		out.append({"t": t, "do": "stroke", "dur": 0.8, "pts": pts})
		t += 3.0
	return out


static func get_demo(demo_name: String) -> Array:
	var root: Node = (Engine.get_main_loop() as SceneTree).root
	var ev: Array = []
	match demo_name:
		"fuzz":
			var f := Fuzz.new()
			f.name = "RevFuzz"
			root.add_child.call_deferred(f)
			ev = [{"t": 600.0, "do": "call", "node": "/root/RevFuzz", "method": "report", "args": []}]
		"kills", "kills2":
			var k := Kills.new()
			k.name = "RevKills"
			root.add_child.call_deferred(k)
			ev = weave(90.0, 1.1 if demo_name == "kills" else 1.9)
		"gal_steer":
			# 配 --scene=gallery --fx=slash：按住右方向键一秒，自机本该钉在原位。
			var g := Keys.new()
			g.name = "RevKeys"
			root.add_child.call_deferred(g)
			ev = [_say(1.0, "按键之前"), _k(1.1, KEY_RIGHT, true), _k(2.1, KEY_RIGHT, false), _say(2.2, "按住右键一秒之后"), _say(8.0, "过了两轮重放")]
		"kb_only":
			# 从标题页只用键盘开局、移动、执笔，看系统鼠标指针有没有收起。
			var g2 := Keys.new()
			g2.name = "RevKeys"
			root.add_child.call_deferred(g2)
			ev = [_say(1.0, "标题"), _k(1.5, KEY_ENTER, true), _k(1.6, KEY_ENTER, false), _k(4.0, KEY_RIGHT, true), _k(4.4, KEY_RIGHT, false),
				_say(4.5, "移动之后"), _k(5.0, KEY_C, true), _k(5.05, KEY_UP, true), _say(5.5, "执笔中"), _k(5.6, KEY_UP, false), _k(5.7, KEY_C, false),
				_say(7.0, "收笔之后"), _say(12.0, "十二秒，鼠标还没碰过"),
				{"t": 13.0, "do": "stroke", "dur": 0.3, "pts": [Vector2(300, 700), Vector2(600, 700)]}, _say(14.0, "碰过鼠标之后")]
		"cross":
			ev = crossings()
		"folds":
			ev = folds()
	return ev
