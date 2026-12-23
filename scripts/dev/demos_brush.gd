extends RefCounted
## 执笔的自动演示脚本（--demo=brush:<名字>）。事件格式见 scripts/dev/demos.gd。


static func get_demo(demo_name: String) -> Array:
	match demo_name:
		"basic":
			return _basic()
		"wall":
			return _wall()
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
