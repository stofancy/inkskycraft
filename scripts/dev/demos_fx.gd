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
		"hit":
			# 火羽命中：左边一串（实战的射速），中间单发一粒一粒看，右边单发重弹。
			var hits: Array = [_fx(1.0, "shot_hit", [Vector2(450, 700), Vector2(0, -1), false]), _fx(1.0, "shot_hit", [Vector2(650, 700), Vector2(0, -1), true])]
			for i: int in range(12):
				hits.append(_fx(1.0 + 0.08 * i, "shot_hit", [Vector2(244.0 + 12.0 * (i % 2), 700), Vector2(0, -1), i % 3 == 0]))
			return _sorted(hits)
		"muzzle":
			# 敌机开火：弹真的射出来，看闪光挡不挡弹。
			_helper()
			return [_live(1.0, "muzzle", [Vector2(300, 640), 0]), _live(1.0, "muzzle", [Vector2(450, 640), 1]), _live(1.0, "muzzle", [Vector2(600, 640), 2])]
		"cancel":
			# 消弹：先放一片敌弹，再一次消掉。左边零星三颗，右边密的一片。
			_helper()
			return [_live(0.7, "bullets", [Vector2(250, 700), 3, 50.0]), _live(0.7, "bullets", [Vector2(620, 700), 14, 95.0]), _live(1.0, "cancel", [])]
		"graze":
			# 擦弹：左边单次，右边连着触发（弹幕里贴着飞）。
			var gz: Array = [_fx(1.0, "graze", [Vector2(300, 700)])]
			for i: int in range(10):
				gz.append(_fx(1.0 + 0.07 * i, "graze", [Vector2(600, 700)]))
			return _sorted(gz)
		"slash":
			# 斩击：左边满力，右边轻的一笔，各带战斗里的顿帧。
			return [
				_fx(1.0, "slash_hit", [Vector2(270, 700), Vector2(1, -0.25).normalized(), 1.0]),
				_fx(1.0, "slash_hit", [Vector2(660, 820), Vector2(-0.6, -1.0).normalized(), 0.4]),
				{"t": 1.0, "do": "call", "node": "/root/Clock", "method": "hit_stop", "args": [0.06, 0.05]},
			]
		"riposte":
			return [_fx(1.0, "riposte_hit", [Vector2(300, 700), Vector2(0, -1)]), _fx(1.0, "riposte_hit", [Vector2(600, 700), Vector2(0.7, -0.7)]), _fx(1.06, "riposte_hit", [Vector2(620, 715), Vector2(0.7, -0.7)])]
		"stroke":
			# 起笔一下，停 0.3 秒，再像真的运笔那样沿弧线甩墨。
			var st: Array = [_fx(1.0, "stroke_started", [Vector2(200, 760)])]
			for i: int in range(13):
				var u: float = float(i) / 12.0
				st.append(_fx(1.3 + 0.4 * u, "ink_spray", [Vector2(200.0 + 500.0 * u, 760.0 - 90.0 * sin(u * PI)), Vector2(1.0, -0.56 * cos(u * PI)).normalized(), 1300.0]))
			return st
		"trail":
			# 刀口沿途的火星：刀口 0.16 秒扫过 600 长的一笔，每帧三粒。
			var tr: Array = []
			for i: int in range(30):
				tr.append(_fx(1.0 + 0.16 * float(i / 3) / 10.0, "slash_trail", [Vector2(150.0 + 20.0 * i, 720), Vector2(1, 0), 1.0]))
			return tr
		_:
			push_warning("未知的特效演示：%s" % demo_name)
			return []


static func _sorted(ev: Array) -> Array:
	ev.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["t"]) < float(b["t"]))
	return ev


static func _helper() -> void:
	var h := LiveFx.new()
	h.name = "FxLive"
	(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(h)


static func _live(t: float, method: String, args: Array) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/FxLive", "method": method, "args": args}


## 在战场上放真的敌弹，看特效和弹叠在一起的样子。
class LiveFx extends Node:
	const COLORS: Array[Color] = [EnemyBullets.CYAN, EnemyBullets.MAGENTA, EnemyBullets.AMBER]

	func _bullets() -> EnemyBullets:
		return Fx._low.get_parent().get(&"bullets") as EnemyBullets

	func muzzle(pos: Vector2, color: int) -> void:
		_bullets().fire(pos, PI * 0.5, 190.0, EnemyBullets.PETAL if color == 1 else EnemyBullets.RICE, COLORS[color])
		Fx.enemy_muzzle(pos, COLORS[color])

	func bullets(center: Vector2, n: int, spread: float) -> void:
		for i: int in range(n):
			var at: Vector2 = center + Vector2.from_angle(2.4 * i) * spread * sqrt((float(i) + 0.5) / float(n))
			_bullets().fire(at, PI * 0.5, 20.0, EnemyBullets.PETAL if i % 2 == 1 else EnemyBullets.RICE, COLORS[i % 2])

	func cancel() -> void:
		Fx.bullets_cancelled(_bullets().clear_all())


## 单独放出爆炸里的某一样零件。
class PartProbe extends Node:
	func show_part(pos: Vector2, size: StringName, layer: String, index: int) -> void:
		var spec: Array = Fx._explosion_parts(size)[layer][index]
		Fx._spawn(Fx._ground, pos, [spec], float(spec[1]) + 0.3)


static func _fx(t: float, method: String, args: Array) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/Fx", "method": method, "args": args}
