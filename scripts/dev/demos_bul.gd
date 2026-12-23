extends RefCounted
## 看敌弹画法的演示（--demo=bul:<名字>）。事件格式见 scripts/dev/demos.gd。


static func get_demo(demo_name: String) -> Array:
	match demo_name:
		"lanes":
			return _lanes()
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
			ev.append({"t": 1.0 + 0.5 * float(row), "do": "call", "node": "/root/Main/World/StageSlot/Stage/EnemyBullets", "method": "fire", "args": [p, angle, 160.0, shape, color]})
	return ev
