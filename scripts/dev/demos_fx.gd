extends RefCounted
## 特效的自动演示脚本（--demo=fx:<名字>）。事件格式见 scripts/dev/demos.gd。
## 这些演示直接调用特效出口，不依赖敌机编排，方便逐帧截图检查。


static func get_demo(demo_name: String) -> Array:
	match demo_name:
		"explode":
			return [
				_fx(1.0, "explode", [Vector2(190, 800), &"s", &"shot"]),
				_fx(1.0, "explode", [Vector2(450, 780), &"m", &"shot"]),
				_fx(1.0, "explode", [Vector2(720, 960), &"s", &"shot"]),
				_fx(3.0, "explode", [Vector2(450, 800), &"l", &"shot"]),
			]
		"small":
			var ev: Array = []
			for i: int in range(12):
				ev.append(_fx(1.0 + 0.05 * i, "shot_hit", [Vector2(300, 500), Vector2(0, -1), i % 5 == 0]))
			ev.append(_fx(1.0, "enemy_muzzle", [Vector2(200, 300), Color(0.2, 1.0, 1.25)]))
			ev.append(_fx(1.0, "enemy_muzzle", [Vector2(260, 300), Color(1.35, 0.18, 0.95)]))
			ev.append(_fx(1.0, "bullets_cancelled", [[Vector2(480, 380), Color.WHITE, Vector2(540, 400), Color.WHITE, Vector2(600, 380), Color.WHITE]]))
			ev.append(_fx(1.0, "graze", [Vector2(450, 620)]))
			ev.append(_fx(1.0, "riposte_hit", [Vector2(650, 520), Vector2(0, -1)]))
			ev.append(_fx(1.0, "slash_hit", [Vector2(450, 800), Vector2(1, -0.2).normalized(), 1.0]))
			ev.append(_fx(1.0, "popup", [Vector2(450, 740), "斩 ×2"]))
			ev.append(_fx(1.0, "stroke_started", [Vector2(200, 800)]))
			for i: int in range(10):
				ev.append(_fx(1.0 + 0.02 * i, "ink_spray", [Vector2(200.0 + 14.0 * i, 900), Vector2(1, 0), 900.0]))
			ev.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["t"]) < float(b["t"]))
			return ev
		_:
			push_warning("未知的特效演示：%s" % demo_name)
			return []


static func _fx(t: float, method: String, args: Array) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/Fx", "method": method, "args": args}
