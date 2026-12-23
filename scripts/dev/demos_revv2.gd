extends RefCounted
## 复核用的自动演示（--demo=revv2:<名字>）：用真实按键和鼠标点按复现陈列室、指针和笔迹的几处问题，并打印状态。


class Probe:
	extends Node

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS
		process_priority = 500

	func gal() -> Gallery:
		return get_tree().root.find_child("Gallery", true, false) as Gallery

	func key(code: int, on: bool) -> void:
		var ev := InputEventKey.new()
		ev.keycode = code as Key
		ev.physical_keycode = code as Key
		ev.pressed = on
		Input.parse_input_event(ev)

	## 在陈列室的战场坐标 p 处点一下左键。
	func click(p: Vector2) -> void:
		var g: Gallery = gal()
		var wp: Vector2 = g.get_viewport().get_final_transform() * (g.get_global_transform_with_canvas() * p)
		for on: bool in [true, false]:
			var b := InputEventMouseButton.new()
			b.button_index = MOUSE_BUTTON_LEFT
			b.pressed = on
			b.position = wp
			b.global_position = wp
			Input.parse_input_event(b)

	func say(tag: String) -> void:
		var s: String = "[revv2] t=%.2f %s state=%s 指针=%s" % [Capture._t, tag, Game.state,
			"显示" if Input.mouse_mode == Input.MOUSE_MODE_VISIBLE else "隐藏"]
		var p: Player = Game.player
		var g: Gallery = gal()
		if g != null:
			p = g.player
			s += " 项=%s at=%s 敌弹=%d" % [g.items[g.index].id, g.at, g.bullets.count]
			for e: Enemy in g.enemies:
				s += " 敌机%s 掉血=%.1f" % [e.position, 1.0e9 - e.hp]
		if p != null:
			s += " 自机=%s steering=%s" % [p.position, p.steering_brush]
		print(s)


static func _k(t: float, code: int, on: bool) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/Revv2", "method": "key", "args": [code, on]}


static func _say(t: float, tag: String) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/Revv2", "method": "say", "args": [tag]}


static func _click(t: float, p: Vector2) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/Revv2", "method": "click", "args": [p]}


## 依次点几个位置，每个位置停 6 秒，中间每 2 秒打印一次。
static func _tour(points: Array) -> Array:
	var ev: Array = [_say(1.9, "点之前")]
	var t: float = 2.0
	for p: Vector2 in points:
		ev.append(_click(t, p))
		for k: float in [2.0, 4.0, 5.9]:
			ev.append(_say(t + k, "点%s后%.1f秒" % [p, k]))
		t += 6.0
	return ev


static func _strokes(shapes: Array, dur: float) -> Array:
	var ev: Array = []
	var t: float = 1.5
	for pts: Array in shapes:
		ev.append({"t": t - 0.1, "do": "call", "node": "/root/Game", "method": "set_ink", "args": [1.0]})
		ev.append({"t": t, "do": "stroke", "dur": dur, "pts": pts})
		t += 3.0
	return ev


static func _loops() -> Array:
	var eight: Array = []
	for k: int in range(0, 41):
		var a: float = float(k) / 40.0 * TAU
		eight.append(Vector2(450.0 + sin(a) * 250.0, 560.0 + sin(a * 2.0) * 130.0))
	# 很扁的 8 字：两笔以约 30 度斜着交叉。
	var flat: Array = []
	for k: int in range(0, 41):
		var a2: float = float(k) / 40.0 * TAU
		flat.append(Vector2(450.0 + sin(a2) * 330.0, 560.0 + sin(a2 * 2.0) * 62.0))
	# 小圈后穿过起笔：一圈不到 40 个采样点。
	var small: Array = [Vector2(250, 600)]
	for k: int in range(0, 25):
		var a3: float = PI * 0.5 - float(k) / 24.0 * TAU
		small.append(Vector2(450.0 + cos(a3) * 60.0, 540.0 + sin(a3) * 60.0))
	small.append(Vector2(650, 600))
	# 圈的收尾慢慢并到起笔旁边：夹角从大变小，看上限会不会突然跳变。
	var spiral: Array = []
	for k: int in range(0, 61):
		var a4: float = float(k) / 60.0 * TAU * 1.5
		spiral.append(Vector2(450.0 + cos(a4) * (170.0 - float(k) * 1.4), 580.0 + sin(a4) * (170.0 - float(k) * 1.4)))
	return [eight, flat, small, spiral]


static func _scrubs() -> Array:
	var scrub: Array = []
	for k: int in range(0, 7):
		scrub.append(Vector2(300.0 if k % 2 == 0 else 620.0, 560.0 + float(k) * 16.0))
	var back: Array = [Vector2(200, 600), Vector2(700, 600), Vector2(200, 606)]
	var hook: Array = [Vector2(250, 700), Vector2(600, 560), Vector2(330, 620)]
	return [scrub, back, hook]


static func get_demo(demo_name: String) -> Array:
	var root: Node = (Engine.get_main_loop() as SceneTree).root
	var p := Probe.new()
	p.name = "Revv2"
	root.add_child.call_deferred(p)
	match demo_name:
		"cursor":
			# 配 --scene=play：先用鼠标画一笔，再改用键盘按 C 画一笔。
			return [_say(1.4, "没碰过鼠标"),
				{"t": 2.0, "do": "stroke", "dur": 0.3, "pts": [Vector2(300, 700), Vector2(600, 700)]}, _say(3.0, "鼠标画过之后"),
				{"t": 4.9, "do": "call", "node": "/root/Game", "method": "set_ink", "args": [1.0]},
				_k(5.0, KEY_C, true), _k(5.05, KEY_UP, true), _say(5.4, "键盘执笔中"), _k(5.5, KEY_UP, false), _k(5.6, KEY_C, false),
				_say(8.0, "键盘执笔之后")]
		"ship":
			# 配 --scene=gallery：按住 D，再用下键换一项。
			return [_say(1.0, "按键之前"), _k(1.1, KEY_D, true), _k(1.8, KEY_D, false), _say(1.9, "按住 D 0.7 秒后"),
				_k(6.0, KEY_DOWN, true), _k(6.12, KEY_DOWN, false), _say(6.5, "换到下一项后"), _say(10.0, "又过几秒")]
		"steer_end":
			# 配 --scene=play：墨不够时按住 C（起不成笔），这时结算出现，再松开 C 按左。看结算后自机还听不听方向键。
			return [{"t": 2.0, "do": "call", "node": "/root/Game", "method": "set_ink", "args": [0.0]},
				_k(2.1, KEY_C, true), _say(2.3, "墨空按住 C"),
				{"t": 2.4, "do": "call", "node": "/root/Game", "method": "finish_run", "args": [true]},
				_k(2.8, KEY_C, false), _say(3.0, "结算后松开 C"), _k(3.1, KEY_A, true), _k(3.5, KEY_A, false), _say(3.6, "结算后按左 0.4 秒")]
		"graze":
			return _tour([Vector2(450, 250), Vector2(450, 700), Vector2(450, 20), Vector2(450, 1150), Vector2(5, 600)])
		"muzzle":
			return _tour([Vector2(450, 900), Vector2(450, 300), Vector2(5, 430), Vector2(895, 5), Vector2(450, 1190)])
		"hit":
			return _tour([Vector2(450, 1150), Vector2(450, 300), Vector2(450, 1060), Vector2(5, 1190), Vector2(450, 60)])
		"loops":
			return _strokes(_loops(), 0.9)
		"scrubs":
			return _strokes(_scrubs(), 0.8)
	return []
