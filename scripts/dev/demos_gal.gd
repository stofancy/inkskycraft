extends RefCounted
## 特效陈列室的自动演示脚本（--demo=gal:<名字>）。事件格式见 scripts/dev/demos.gd。
##   tour   每 1.6 秒往下翻一项，走完整个列表
##   keys   真实键盘事件：选、重放、切慢放、再切回来
##   pad    真实手柄事件：同上
##   mouse  点列表第 5 行、点战场左下
##   slow   一进来就切慢放，配合 --fx 看某一项的慢放
##   click  2 秒时点一下战场右上，配合 --fx 看重放位置
##   round  从标题进陈列室，换几项，切慢放，经暂停菜单回标题，再开一局并画两笔
## 只看某一项不用演示脚本：--scene=gallery --fx=<编号>，编号见 scripts/gallery/exhibits.gd。

const GALLERY: String = "/root/Main/World/StageSlot/Gallery"


static func get_demo(demo_name: String) -> Array:
	match demo_name:
		"tour":
			var ev: Array = []
			for i: int in range(15):
				ev.append({"t": 1.6 * float(i + 1), "do": "tap", "action": "ui_down"})
			return ev
		"keys":
			return _key(0.6, KEY_DOWN) + _key(0.8, KEY_S) + _key(1.0, KEY_DOWN) + _key(1.2, KEY_W) + _key(1.4, KEY_UP) \
				+ _state(1.6) + _key(1.8, KEY_ENTER) + _key(2.6, KEY_SPACE) + _key(3.0, KEY_TAB) + _state(3.2) + _key(4.0, KEY_TAB) + _state(4.2)
		"pad":
			return _pad(0.6, JOY_BUTTON_DPAD_DOWN) + _pad(0.8, JOY_BUTTON_DPAD_DOWN) + _pad(1.0, JOY_BUTTON_DPAD_UP) \
				+ _state(1.2) + _pad(1.6, JOY_BUTTON_A) + _pad(2.0, JOY_BUTTON_Y) + _state(2.2) + _pad(3.0, JOY_BUTTON_Y) + _state(3.2)
		"mouse":
			return _click(0.8, "list", 4) + _state(1.0) + _click(1.6, "field", Vector2(250.0, 820.0)) + _state(1.8)
		"slow":
			return _key(0.3, KEY_TAB)
		"click":
			return _click(2.0, "field", Vector2(640.0, 330.0))
		"round":
			return [
				{"t": 1.0, "do": "tap", "action": "ui_down"},
				{"t": 1.3, "do": "tap", "action": "ui_accept"},
			] + _state(1.8) + [
				{"t": 2.0, "do": "tap", "action": "ui_up"},
			] + _state(2.8) + _key(3.0, KEY_TAB) + _state(3.3) + [
				{"t": 4.0, "do": "tap", "action": "pause"},
				{"t": 5.0, "do": "tap", "action": "ui_down"},
				{"t": 5.4, "do": "tap", "action": "ui_accept"},
			] + _state(6.0) + [
				{"t": 6.6, "do": "tap", "action": "ui_accept"},
			] + _state(7.2) + [
				{"t": 10.4, "do": "stroke", "dur": 0.22, "pts": [Vector2(250, 275), Vector2(650, 240)]},
				{"t": 13.6, "do": "stroke", "dur": 0.6, "pts": [Vector2(200, 430), Vector2(350, 320), Vector2(500, 440), Vector2(650, 320)]},
			] + _state(14.0)
		_:
			push_warning("未知的陈列室演示：%s" % demo_name)
			return []


static func _key(t: float, code: Key) -> Array:
	var out: Array = []
	for down: bool in [true, false]:
		var e := InputEventKey.new()
		e.keycode = code
		e.physical_keycode = code
		e.pressed = down
		out.append(_run(t, func() -> void: Input.parse_input_event(e)))
	return out


static func _pad(t: float, button: JoyButton) -> Array:
	var out: Array = []
	for down: bool in [true, false]:
		var e := InputEventJoypadButton.new()
		e.button_index = button
		e.pressed = down
		out.append(_run(t, func() -> void: Input.parse_input_event(e)))
	return out


## 用鼠标点一下。where 为 "list" 时 what 是第几行，为 "field" 时 what 是战场坐标。
static func _click(t: float, where: String, what: Variant) -> Array:
	return [_run(t, func() -> void:
		var gallery: Node2D = _node(GALLERY)
		var root: Window = gallery.get_window()
		var p: Vector2
		if where == "list":
			var row: Control = gallery.get_node(^"Ui/Panel/Left/List").get_child(what)
			p = row.get_global_transform_with_canvas() * (row.size * 0.5)
		else:
			p = gallery.get_global_transform_with_canvas() * (what as Vector2)
		p = root.get_final_transform() * p
		for down: bool in [true, false]:
			var b := InputEventMouseButton.new()
			b.button_index = MOUSE_BUTTON_LEFT
			b.pressed = down
			b.position = p
			b.global_position = p
			Input.parse_input_event(b))]


## 在日志里写出当时的状态，供对照。
static func _state(t: float) -> Array:
	return [_run(t, func() -> void:
		var g: Node = _node(GALLERY)
		var what: String = "无"
		if g != null:
			what = "%s 位置=%s 慢放=%s" % [g.items[g.index].title, g.at, g.slow]
		print("[gal] state=%s paused=%s time_scale=%.3f extra=%.2f 陈列室=%s 特效层=%s" % [
			Game.state, g != null and g.get_tree().paused, Engine.time_scale, Clock.extra_scale, what, Fx._active()]))]


static func _node(path: String) -> Node:
	return (Engine.get_main_loop() as SceneTree).root.get_node_or_null(path)


## 到点执行一段代码：借事件表的 call，叫一个挂在根节点下的小帮手去跑。
static func _run(t: float, what: Callable) -> Dictionary:
	if _node("/root/GalRunner") == null and not _made:
		_made = true
		var r := Runner.new()
		r.name = "GalRunner"
		(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(r)
	return {"t": t, "do": "call", "node": "/root/GalRunner", "method": "run", "args": [what]}


static var _made: bool = false


class Runner extends Node:
	func run(what: Callable) -> void:
		what.call()
