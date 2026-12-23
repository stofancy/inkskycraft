extends RefCounted
## 录音量混音用的演示脚本（--demo=mix:<名字>），配合 tools/mix.sh。每个都会挂上 mix_tap.gd 录下各条总线。
##   busy    一整局：左右移动，见敌就画，斩敌、截弹、爆炸尽量多（配合 --scene=play --god）
##   basic   一整局：执笔演示 brush:basic 的五笔（配合 --scene=play --god）
##   crash   一整局：不躲不画，中弹、坠毁、结算（配合 --scene=play，不加 --god）
##   rest    前三种里碰不到的声音：墨不够时起笔、警报（目前没有代码会放它，直接点名播放）
##   menu    标题停 10 秒，上下移动菜单，进特效陈列室翻几页（配合 --scene=title）

const Tap: Script = preload("res://scripts/dev/mix_tap.gd")
const BrushDemos: Script = preload("res://scripts/dev/demos_brush.gd")
const ShellDemos: Script = preload("res://scripts/dev/demos_shell.gd")


static func get_demo(demo_name: String) -> Array:
	var root: Window = (Engine.get_main_loop() as SceneTree).root
	var tap: Node = Tap.new()
	tap.name = "MixTap"
	root.add_child.call_deferred(tap)
	match demo_name:
		"busy":
			var painter := Painter.new()
			painter.name = "MixPainter"
			root.add_child.call_deferred(painter)
			return _weave()
		"basic":
			return BrushDemos.call(&"get_demo", "basic")
		"crash":
			return []
		"rest":
			return _rest()
		"menu":
			return _menu(root)
		_:
			push_warning("未知的录音演示：%s" % demo_name)
			return []


static func _weave() -> Array:
	var ev: Array = []
	var t: float = 1.2
	var dir: float = 1.0
	while t < 100.0:
		ev.append({"t": t, "do": "move", "x": dir, "y": 0.0})
		ev.append({"t": t + 0.7, "do": "move", "x": 0.0, "y": 0.0})
		t += 1.4
		dir = -dir
	return ev


## 先画两长笔把墨用光，再连着点四次落笔；之后每隔两秒点名放一次警报。
static func _rest() -> Array:
	var ev: Array = []
	for t: float in [3.0, 5.0]:
		ev.append({"t": t, "do": "stroke", "dur": 1.2, "pts": [Vector2(60, 700), Vector2(840, 640), Vector2(60, 580), Vector2(840, 520)]})
	for i: int in range(4):
		ev.append({"t": 6.6 + 0.6 * i, "do": "stroke", "dur": 0.1, "pts": [Vector2(400, 700), Vector2(430, 700)]})
	for i: int in range(3):
		ev.append({"t": 14.0 + 3.0 * i, "do": "call", "node": "/root/Audio", "method": "play", "args": [&"warning"]})
	return ev


static func _menu(root: Window) -> Array:
	var d: Node = (ShellDemos.get(&"Driver") as Script).new()
	d.name = "ShellDriver"
	root.add_child.call_deferred(d)
	var ev: Array = []
	# 标题停 10 秒；慢慢移三次，再快速连移四次；最后停在「特效陈列室」上按下。
	for k: Array in [[10.0, KEY_DOWN], [10.6, KEY_DOWN], [11.2, KEY_UP], [11.8, KEY_UP],
			[12.4, KEY_DOWN], [12.52, KEY_UP], [12.64, KEY_DOWN], [13.5, KEY_ENTER],
			[17.0, KEY_RIGHT], [20.0, KEY_RIGHT], [23.0, KEY_RIGHT], [26.0, KEY_RIGHT],
			[29.0, KEY_ESCAPE], [30.0, KEY_DOWN], [31.0, KEY_ENTER]]:
		ev.append({"t": k[0], "do": "call", "node": "/root/ShellDriver", "method": "key", "args": [k[1]]})
	return ev


## 见敌就画：每隔一阵挑场上最多三架敌机，从左到右一笔穿过去。
class Painter extends Node:
	const GAP: float = 2.1
	var _wait: float = 3.0

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS
		process_priority = -950

	func _process(_delta: float) -> void:
		var stage: Node2D = Game.stage
		if stage == null or Game.state != &"play":
			return
		_wait -= Clock.real_delta
		if _wait > 0.0 or Game.ink < 0.45 or Game.drawing:
			return
		var at: Array[Vector2] = []
		for e: Node2D in stage.get(&"enemies"):
			if e.get(&"alive") and e.position.y > 60.0 and e.position.y < 800.0 and e.position.x > 60.0 and e.position.x < 840.0:
				at.append(e.position)
		if at.is_empty():
			return
		at.sort_custom(func(a: Vector2, b: Vector2) -> bool: return a.y > b.y)
		at = at.slice(0, 3)
		at.sort_custom(func(a: Vector2, b: Vector2) -> bool: return a.x < b.x)
		var pts: Array = [at[0] + Vector2(-90.0, 30.0)]
		pts.append_array(at)
		pts.append(at[at.size() - 1] + Vector2(90.0, 30.0))
		Capture.get(&"_strokes").append({"t0": Capture.get(&"_t"), "dur": 0.32, "pts": pts, "i": -1})
		_wait = GAP
