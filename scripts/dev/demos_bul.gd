extends RefCounted
## 看敌弹画法的演示（--demo=bul:<名字>）。事件格式见 scripts/dev/demos.gd。

const BULLETS: String = "/root/Main/World/StageSlot/Stage/EnemyBullets"


static func get_demo(demo_name: String) -> Array:
	match demo_name:
		"lanes":
			return _lanes()
		"nowash":
			# 同一批弹去掉墨晕，对照墨晕起了多大作用。
			return [{"t": 0.5, "do": "call", "node": BULLETS, "method": "set_indexed", "args": [^"material:shader_parameter/wash_depth", 0.0]}] + _lanes()
		"cover":
			return _cover()
		_:
			push_warning("未知的敌弹演示：%s" % demo_name)
			return []


## 第 1 秒起，每隔 0.5 秒在战场上沿横着放一排，两种弹交替往下飘，铺过河面、山石和雾。
static func _lanes() -> Array:
	var ev: Array = []
	for row: int in range(12):
		var rice: bool = row % 2 == 0
		for i: int in range(12):
			var p := Vector2(60.0 + 70.0 * float(i), -10.0)
			var angle: float = PI * 0.5 + (float(i) - 5.5) * 0.05
			var shape: int = EnemyBullets.RICE if rice else EnemyBullets.PETAL
			var color: Color = EnemyBullets.CYAN if rice else EnemyBullets.MAGENTA
			ev.append({"t": 1.0 + 0.5 * float(row), "do": "call", "node": BULLETS, "method": "fire", "args": [p, angle, 160.0, shape, color]})
	return ev


## 看前后遮挡：自机停在原地，两种弹缓缓穿过机身和悬停的笔杆。第 2 秒起过机身，笔杆停在 (450, 560)。
static func _cover() -> Array:
	var ev: Array = [{"t": 1.0, "do": "stroke", "dur": 0.3, "pts": [Vector2(250, 600), Vector2(450, 560)]}]
	for i: int in range(6):
		var rice: bool = i % 2 == 0
		var shape: int = EnemyBullets.RICE if rice else EnemyBullets.PETAL
		var color: Color = EnemyBullets.CYAN if rice else EnemyBullets.MAGENTA
		# 横穿机身的一排，和竖着落过笔杆的一排。
		ev.append({"t": 2.0, "do": "call", "node": BULLETS, "method": "fire", "args": [Vector2(360.0 + 36.0 * float(i), 860.0 + 18.0 * float(i % 3)), PI * 0.5, 60.0, shape, color]})
		ev.append({"t": 2.0, "do": "call", "node": BULLETS, "method": "fire", "args": [Vector2(430.0 + 14.0 * float(i), 420.0 + 14.0 * float(i)), PI * 0.5, 30.0, shape, color]})
		# 几乎重合的几对。
		ev.append({"t": 2.0, "do": "call", "node": BULLETS, "method": "fire", "args": [Vector2(120.0 + 9.0 * float(i / 2), 500.0 + 4.0 * float(i % 2) + 90.0 * float(i / 2)), PI * 0.5, 30.0, shape, color]})
		ev.append({"t": 2.0, "do": "call", "node": BULLETS, "method": "fire", "args": [Vector2(200.0 + 6.0 * float(i % 2), 500.0 + 90.0 * float(i / 2)), PI * 0.5 + 0.4 * float(i % 2), 30.0, shape if i < 4 else EnemyBullets.RICE, color if i < 4 else EnemyBullets.CYAN]})
	return ev
