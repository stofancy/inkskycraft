extends RefCounted
## 自动操作脚本。每条事件：{"t": 秒, "do": 动作, ...}，按 t 升序。
## 动作：move(x,y) 按住方向；focus(on) 低速；stroke(dur, pts) 用鼠标画一笔（pts 为战场坐标）；
##       tap(action) 点按一个输入动作；god(on)；call(node, method, args)；log(text)。


static func get_demo(demo_name: String) -> Array:
	match demo_name:
		"idle":
			return []
		"weave":
			return _weave()
		"brush":
			var both: Array = _weave() + _brush()
			both.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["t"]) < float(b["t"]))
			return both
		_:
			push_warning("未知的演示脚本：%s" % demo_name)
			return []


static func _weave() -> Array:
	var ev: Array = []
	var t: float = 0.6
	var dir: float = 1.0
	while t < 80.0:
		ev.append({"t": t, "do": "move", "x": dir, "y": 0.0})
		ev.append({"t": t + 0.55, "do": "move", "x": 0.0, "y": 0.0})
		t += 1.1
		dir = -dir
	return ev


static func _brush() -> Array:
	var ev: Array = []
	for t: float in [6.0, 12.0, 19.0, 27.0, 36.0, 45.0, 54.0]:
		ev.append({"t": t, "do": "stroke", "dur": 0.45, "pts": [Vector2(250, 620), Vector2(450, 520), Vector2(660, 600)]})
	ev.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["t"]) < float(b["t"]))
	return ev
