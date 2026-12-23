extends RefCounted
## 执笔的自动演示脚本（--demo=brush:<名字>）。事件格式见 scripts/dev/demos.gd。


static func get_demo(demo_name: String) -> Array:
	match demo_name:
		"basic":
			return _basic()
		"wall":
			return _wall()
		"shapes":
			return _shapes()
		"short":
			return _short()
		_:
			push_warning("未知的执笔演示：%s" % demo_name)
			return []


## 快斩飞蜂、弧线截弹、慢笔、折笔各一次。
static func _basic() -> Array:
	return [
		{"t": 3.8, "do": "stroke", "dur": 0.22, "pts": [Vector2(250, 275), Vector2(650, 240)]},
		{"t": 7.0, "do": "stroke", "dur": 0.6, "pts": [Vector2(200, 430), Vector2(350, 320), Vector2(500, 440), Vector2(650, 320)]},
		{"t": 15.5, "do": "stroke", "dur": 0.5, "pts": [Vector2(200, 640), Vector2(330, 560), Vector2(450, 540), Vector2(570, 560), Vector2(700, 640)]},
		{"t": 17.6, "do": "stroke", "dur": 1.3, "pts": [Vector2(300, 800), Vector2(600, 790)]},
		{"t": 20.5, "do": "stroke", "dur": 0.3, "pts": [Vector2(150, 300), Vector2(750, 260)]},
	]


## 在铜风筝的弹幕前留一道墨墙。
static func _wall() -> Array:
	return [
		{"t": 15.0, "do": "stroke", "dur": 0.35, "pts": [Vector2(180, 700), Vector2(720, 690)]},
		{"t": 17.5, "do": "stroke", "dur": 0.35, "pts": [Vector2(180, 600), Vector2(720, 610)]},
	]


## 各种难画的笔路：尖折、原路折回、绕圈、急弯、自己交叉。用来看拐弯处笔带有没有叠出折面。
static func _shapes() -> Array:
	var loop: Array = []
	for k: int in range(0, 29):
		var a: float = -2.2 + float(k) * 0.3
		loop.append(Vector2(450.0 + cos(a) * (60.0 + float(k) * 2.0), 760.0 + sin(a) * (60.0 + float(k) * 2.0)))
	var wave: Array = []
	for k: int in range(0, 41):
		wave.append(Vector2(150.0 + float(k) * 15.0, 1010.0 + sin(float(k) * 0.9) * 26.0))
	var slow: Array = []
	for k: int in range(0, 25):
		var a2: float = float(k) / 24.0
		slow.append(Vector2(180.0 + a2 * 540.0, 470.0 + sin(a2 * TAU) * 70.0))
	var refill: Dictionary = {"do": "call", "node": "/root/Game", "method": "set_ink", "args": [1.0]}
	var out: Array = [
		{"t": 1.0, "do": "stroke", "dur": 0.5, "pts": [Vector2(120, 330), Vector2(300, 200), Vector2(420, 340), Vector2(560, 200), Vector2(760, 320)]},
		{"t": 2.6, "do": "stroke", "dur": 0.5, "pts": [Vector2(140, 470), Vector2(700, 440), Vector2(260, 500)]},
		{"t": 4.2, "do": "stroke", "dur": 0.5, "pts": [Vector2(200, 560), Vector2(480, 640), Vector2(260, 640), Vector2(520, 540)]},
		{"t": 5.8, "do": "stroke", "dur": 0.9, "pts": loop},
		{"t": 7.6, "do": "stroke", "dur": 0.8, "pts": wave},
		{"t": 9.4, "do": "stroke", "dur": 2.2, "pts": slow},
	]
	for t2: float in [0.5, 2.4, 4.0, 5.6, 7.4, 9.2]:
		var e: Dictionary = refill.duplicate()
		e["t"] = t2
		out.append(e)
	out.sort_custom(func(x: Dictionary, y: Dictionary) -> bool: return float(x["t"]) < float(y["t"]))
	return out


## 长短不同的几笔直线，看多短的一笔还值得留成墨墙。
static func _short() -> Array:
	var out: Array = []
	var lens: Array[float] = [50.0, 70.0, 90.0, 110.0, 140.0, 180.0]
	for i: int in range(lens.size()):
		var y: float = 300.0 + float(i) * 110.0
		out.append({"t": 0.8 + float(i) * 0.02, "do": "call", "node": "/root/Game", "method": "set_ink", "args": [1.0]})
	for i: int in range(lens.size()):
		var y2: float = 300.0 + float(i % 3) * 150.0
		var x2: float = 200.0 + float(i / 3) * 300.0
		out.append({"t": 1.0 + float(i) * 0.9, "do": "call", "node": "/root/Game", "method": "set_ink", "args": [1.0]})
		out.append({"t": 1.05 + float(i) * 0.9, "do": "stroke", "dur": 0.12, "pts": [Vector2(x2, y2), Vector2(x2 + lens[i], y2 - lens[i] * 0.2)]})
	out.sort_custom(func(x: Dictionary, y: Dictionary) -> bool: return float(x["t"]) < float(y["t"]))
	return out
