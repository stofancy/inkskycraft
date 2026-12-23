extends RefCounted
## 特效陈列室的验收脚本（--demo=galv:<名字>）。事件格式见 scripts/dev/demos.gd，看日志里 [galv] 开头的行。
##   glowab     配合 --fx=glow：0.7 秒火正旺时定格，再依次换设置，供同一帧画面对比。截图取 --shots=1.1,1.5,1.9,2.3,2.7,3.1,3.5，
##              依次是：原样、原样（对照）、关、开且强度 8；背景模式改成画布后：开、关、强度 8
##   spam       连按换项三圈，再对每一项连按重放，看节点有没有越堆越多
##   edge       先后点战场右上角、左下角，配合 --fx 看靠边时放得对不对
##   pause      暂停菜单开着时按方向键、点列表、点战场，陈列室都不该动
##   inkleave   配合 --fx=ink_tone：转墨色途中换项，看时间和画面强度是否恢复
##   glowleave  配合 --fx=glow：泛光关着时换项，再切回来、关着时经暂停菜单回标题，看开关是否复原
##   round      标题 → 陈列室（慢放、转墨色途中）→ 暂停菜单 → 标题 → 开一局

const Gal: Script = preload("res://scripts/dev/demos_gal.gd")
const GALLERY: String = "/root/Main/World/StageSlot/Gallery"


static func get_demo(demo_name: String) -> Array:
	match demo_name:
		"glowab":
			return [
				_run(0.7, func() -> void: _tree().paused = true),
				_run(1.7, func() -> void: _env().glow_enabled = false),
				_run(2.1, func() -> void:
					_env().glow_enabled = true
					_env().glow_intensity = 8.0),
				_run(2.5, func() -> void:
					_env().glow_intensity = 0.42
					_env().background_mode = Environment.BG_CANVAS),
				_run(2.9, func() -> void: _env().glow_enabled = false),
				_run(3.3, func() -> void:
					_env().glow_enabled = true
					_env().glow_intensity = 8.0),
			]
		"spam":
			var ev: Array = [_count(1.0, "开始")]
			for i: int in range(45):
				ev.append({"t": 1.2 + 0.034 * float(i), "do": "tap", "action": "ui_down"})
			ev.append(_count(2.8, "换项三圈后"))
			ev.append(_count(5.5, "再等几秒"))
			var t: float = 6.0
			for i: int in range(15):
				for k: int in range(20):
					ev.append({"t": t + 0.034 * float(k), "do": "tap", "action": "ui_accept"})
				ev.append(_count(t + 0.72, "连放 20 次"))
				ev.append({"t": t + 0.8, "do": "tap", "action": "ui_down"})
				t += 0.9
			ev.append(_count(t + 3.0, "收尾"))
			return ev
		"edge":
			return Gal._click(1.0, "field", Vector2(885.0, 60.0)) + Gal._click(3.0, "field", Vector2(15.0, 1185.0))
		"pause":
			return [_say(1.0)] + [{"t": 1.2, "do": "tap", "action": "pause"}, _say(1.8)] \
				+ Gal._click(2.0, "list", 9) + Gal._click(2.3, "field", Vector2(120.0, 1100.0)) + [_say(2.6)] \
				+ Gal._key(2.8, KEY_TAB) + [_say(3.0), {"t": 3.2, "do": "tap", "action": "pause"}, _say(3.8)] \
				+ Gal._key(4.0, KEY_S) + [_say(4.2)]
		"inkleave":
			return [_say(1.6), {"t": 1.7, "do": "tap", "action": "ui_up"}, _say(1.75), _say(2.8),
				{"t": 3.0, "do": "tap", "action": "ui_down"}, _say(4.2), {"t": 4.3, "do": "tap", "action": "pause"}, _say(4.6),
				{"t": 4.8, "do": "tap", "action": "pause"}, _say(5.0)]
		"glowleave":
			return [_say(1.0), _say(3.4), {"t": 3.6, "do": "tap", "action": "ui_down"}, _say(3.8),
				{"t": 4.0, "do": "tap", "action": "ui_up"}, _say(7.0), {"t": 7.2, "do": "tap", "action": "pause"},
				{"t": 7.8, "do": "tap", "action": "ui_down"}, {"t": 8.1, "do": "tap", "action": "ui_accept"}, _say(8.8)]
		"round":
			var back: Array = [{"t": 1.0, "do": "tap", "action": "ui_down"}, {"t": 1.3, "do": "tap", "action": "ui_accept"}, _say(1.8),
				{"t": 2.0, "do": "tap", "action": "ui_up"}, {"t": 2.2, "do": "tap", "action": "ui_up"}]
			back.append_array(Gal._key(2.4, KEY_TAB))
			back.append_array([_say(4.4), {"t": 4.5, "do": "tap", "action": "pause"}, {"t": 5.2, "do": "tap", "action": "ui_down"},
				{"t": 5.6, "do": "tap", "action": "ui_accept"}, _say(6.4), {"t": 7.0, "do": "tap", "action": "ui_accept"}, _say(7.8),
				{"t": 11.0, "do": "stroke", "dur": 0.22, "pts": [Vector2(250, 275), Vector2(650, 240)]}, _say(16.0)])
			return back
		_:
			push_warning("未知的验收演示：%s" % demo_name)
			return []


static func _run(t: float, what: Callable) -> Dictionary:
	return Gal._run(t, what)


static func _tree() -> SceneTree:
	return Engine.get_main_loop() as SceneTree


static func _env() -> Environment:
	return (_tree().root.get_node(^"Main/Env") as WorldEnvironment).environment


## 记下当前项、时间倍率、转墨色强度、泛光开关。
static func _say(t: float) -> Dictionary:
	return _run(t, func() -> void:
		var g: Node = _tree().root.get_node_or_null(GALLERY)
		print("[galv] %.2f state=%s 暂停=%s 项=%s 位置=%s 慢放=%s 倍率=%.3f extra=%.2f 墨色=%.2f 泛光=%s" % [t, Game.state, _tree().paused,
			g.items[g.index].title if g != null else "无", g.at if g != null else "无", g.slow if g != null else "无",
			Engine.time_scale, Clock.extra_scale, Clock.slow_amount, _env().glow_enabled]))


## 数一数陈列室下面和全场的节点。
static func _count(t: float, what: String) -> Dictionary:
	return _run(t, func() -> void:
		var g: Node = _tree().root.get_node(GALLERY)
		print("[galv] %.2f %s：%s 陈列室节点=%d 全场节点=%d 孤儿=%d 对象=%d 敌弹=%d 倍率=%.3f" % [t, what, g.items[g.index].title,
			g.find_children("*", "", true, false).size(), _tree().get_node_count(),
			int(Performance.get_monitor(Performance.OBJECT_ORPHAN_NODE_COUNT)), int(Performance.get_monitor(Performance.OBJECT_COUNT)),
			g.bullets.count, Engine.time_scale]))
