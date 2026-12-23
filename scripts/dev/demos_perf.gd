extends RefCounted
## 测性能用的自动演示（--demo=perf:<名字>）。事件格式见 scripts/dev/demos.gd。


static func get_demo(demo_name: String) -> Array:
	match demo_name:
		"dense":
			return _dense(100.0)
		"busy":
			# 和 mix:busy 同样的打法（见敌就画），但不挂录音节点：它收笔时要写文件，自己就会拖出长帧。
			var mix: Script = load("res://scripts/dev/demos_mix.gd")
			var painter: Node = (mix.get(&"Painter") as Script).new()
			(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(painter)
			return mix.call(&"_weave")
		"stress":
			return _sorted(_dense(100.0) + _bombs(100.0))
		"restart":
			return _sorted(_dense(130.0) + _restarts([66.0, 80.0, 94.0]))
		"gallery":
			# 从标题进陈列室，每一项停 4 秒，走完一圈（配合 --scene=title）。
			var ev: Array = [{"t": 1.5, "do": "tap", "action": "ui_down"}, {"t": 1.8, "do": "tap", "action": "ui_accept"}]
			for i: int in range(15):
				ev.append({"t": 6.0 + 4.0 * float(i), "do": "tap", "action": "ui_down"})
			return ev
		"menus":
			# 从标题开局，暂停再继续，不躲不画直到坠机结算，再来一局（配合 --scene=title，不加 --god）。
			return [
				{"t": 1.5, "do": "tap", "action": "ui_accept"},
				{"t": 6.0, "do": "tap", "action": "pause"}, {"t": 7.5, "do": "tap", "action": "ui_accept"},
				{"t": 9.0, "do": "call", "node": "/root/Game", "method": "set_lives", "args": [1]},
				{"t": 9.0, "do": "call", "node": "/root/Main/World/StageSlot/Stage/Player", "method": "hit"},
				{"t": 14.0, "do": "call", "node": "/root/Main/World/StageSlot/Stage/Player", "method": "hit"},
				{"t": 18.0, "do": "tap", "action": "ui_accept"},
				{"t": 24.0, "do": "call", "node": "/root/Game", "method": "finish_run", "args": [true]},
			]
		"first":
			# 开局先只飞不画，把第一次命中、第一次爆炸、第一次执笔分开看。
			return [
				{"t": 0.6, "do": "move", "x": -1.0, "y": 0.0}, {"t": 0.95, "do": "move", "x": 0.0, "y": 0.0},
				{"t": 9.0, "do": "stroke", "dur": 0.5, "pts": [Vector2(120, 330), Vector2(780, 260)]},
				{"t": 17.0, "do": "stroke", "dur": 0.5, "pts": [Vector2(150, 640), Vector2(750, 600)]},
			]
		_:
			push_warning("未知的性能演示：%s" % demo_name)
			return []


## 左右穿梭开火，每 1.7 秒补满墨画一笔，轮流扫过上、中、下三段。
static func _dense(until: float) -> Array:
	var ev: Array = []
	var t: float = 0.6
	var dir: float = 1.0
	while t < until:
		ev.append({"t": t, "do": "move", "x": dir, "y": 0.0})
		ev.append({"t": t + 0.8, "do": "move", "x": 0.0, "y": 0.0})
		t += 0.9
		dir = -dir
	var paths: Array = [
		[Vector2(80, 300), Vector2(450, 200), Vector2(820, 300)],
		[Vector2(820, 430), Vector2(450, 330), Vector2(80, 430)],
		[Vector2(100, 620), Vector2(450, 540), Vector2(800, 620)],
	]
	var i: int = 0
	t = 3.8
	while t < until:
		ev.append({"t": t - 0.05, "do": "call", "node": "/root/Game", "method": "set_ink", "args": [1.0]})
		ev.append({"t": t, "do": "stroke", "dur": 0.4, "pts": paths[i % paths.size()]})
		i += 1
		t += 1.7
	return _sorted(ev)


## 额外加压：每 2.5 秒在场上同时放四个中爆炸和一个大爆炸，比真实战斗更狠。
static func _bombs(until: float) -> Array:
	var ev: Array = []
	var t: float = 5.0
	while t < until:
		for p: Vector2 in [Vector2(200, 300), Vector2(700, 300), Vector2(250, 700), Vector2(650, 700)]:
			ev.append({"t": t, "do": "call", "node": "/root/Fx", "method": "explode", "args": [p, &"m", &"shot"]})
		ev.append({"t": t, "do": "call", "node": "/root/Fx", "method": "explode", "args": [Vector2(450, 480), &"l", &"shot"]})
		t += 2.5
	return ev


static func _restarts(times: Array) -> Array:
	var ev: Array = []
	for t: float in times:
		ev.append({"t": t, "do": "call", "node": "/root/Game", "method": "start_run", "args": []})
	return ev


static func _sorted(ev: Array) -> Array:
	ev.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["t"]) < float(b["t"]))
	return ev
