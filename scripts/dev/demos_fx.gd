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
		"blots":
			# 只放溅墨，三档各几滩，看墨落下、干掉、褪尽的全过程（爆炸里它大半被火和烟挡着）。
			var probe := PartProbe.new()
			probe.name = "FxPartProbe"
			(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(probe)
			var out: Array = []
			for i: int in range(6):
				var at := Vector2(200.0 + 250.0 * (i % 3), 250.0 + 260.0 * (i / 3))
				out.append({"t": 1.0, "do": "call", "node": "/root/FxPartProbe", "method": "show_part", "args": [at, &"m", "ground", 0]})
			for i: int in range(2):
				out.append({"t": 1.0, "do": "call", "node": "/root/FxPartProbe", "method": "show_part", "args": [Vector2(230.0 + 430.0 * i, 900.0), &"l", "ground", 0]})
			return out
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


## 单独放出爆炸里的某一样零件。
class PartProbe extends Node:
	func show_part(pos: Vector2, size: StringName, layer: String, index: int) -> void:
		var spec: Array = Fx._explosion_parts(size)[layer][index]
		Fx._spawn(Fx._ground, pos, [spec], float(spec[1]) + 0.3)


static func _fx(t: float, method: String, args: Array) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/Fx", "method": method, "args": args}
