extends RefCounted
## 第二轮试玩走查用的自动演示（--demo=qa2:<名字>）。输入一律走设备级事件（按键、鼠标、手柄），
## 记录节点沿用 demos_qa.gd 的 Rec，另外盯着侧栏文字、焦点、章节卡、提示、指针、无敌时间和引擎计数。

const QA = preload("res://scripts/dev/demos_qa.gd")
const R := "/root/Qa2Rec"


class Rec2:
	extends QA.Rec

	var _focus: String = "?"
	var _banner_on: bool = false
	var _hint_on: bool = false
	var _cursor: int = -1
	var _inv: bool = false
	var _ent: bool = false
	var _alive2: bool = true
	var _seen: Dictionary = {}
	var own_kills: int = 0
	var _bad: Dictionary = {}
	var _content_seen: int = 0
	var _overs: int = 0
	## 第几次进结算时做什么：[[方法, 参数, 结算后几秒], ...]
	var on_result: Array = []
	var on_death: Array = []
	var _d2: int = 0
	var auto_strokes: bool = false
	var _next_stroke: float = 0.0
	var _st2: StringName = &""
	var frame_max: float = 0.0
	var frame_sum: float = 0.0
	var frame_n: int = 0

	func _process(d: float) -> void:
		if not Capture._started:
			return
		super(d)
		var wall: float = Clock.real_delta
		frame_sum += wall
		frame_n += 1
		var f: Control = get_viewport().gui_get_focus_owner()
		var fname: String = String(f.name) if f != null else "-"
		if fname != _focus:
			note("焦点 %s -> %s" % [_focus, fname])
			_focus = fname
		var b: Control = _n("Banner")
		if b != null and b.is_visible_in_tree() != _banner_on:
			_banner_on = b.is_visible_in_tree()
			note("章节卡显示=%s 文字=%s/%s stage_t=%.2f" % [_banner_on, (_n("BannerTitle") as Label).text, (_n("BannerSub") as Label).text, Game.stage_time])
		var h: Control = _n("Hint")
		if h != null and h.is_visible_in_tree() != _hint_on:
			_hint_on = h.is_visible_in_tree()
			note("提示显示=%s stage_t=%.2f" % [_hint_on, Game.stage_time])
		if Input.mouse_mode != _cursor:
			_cursor = Input.mouse_mode
			note("指针模式=%d" % _cursor)
		if Game.state != _st2:
			_st2 = Game.state
			if _st2 == &"play":
				own_kills = 0
				_seen.clear()
				_d2 = 0
				_next_stroke = 4.0
			if (_st2 == &"over" or _st2 == &"clear") and _overs < on_result.size():
				for a: Array in on_result[_overs]:
					after(float(a[2]), a[0], a[1])
				_overs += 1
		if Game.deaths != _d2:
			_d2 = Game.deaths
			for a: Array in on_death:
				if int(a[3]) == _d2:
					after(float(a[2]), a[0], a[1])
		var p: Node = Game.player if is_instance_valid(Game.player) else null
		if Game.state == &"play" and p != null:
			if (p.invuln > 0.0) != _inv:
				_inv = p.invuln > 0.0
				note("无敌=%s invuln=%.2f stage_t=%.2f" % [_inv, p.invuln, Game.stage_time])
			if (p.entering > 0.0) != _ent:
				_ent = p.entering > 0.0
				note("入场中=%s" % _ent)
			if p.alive != _alive2:
				_alive2 = p.alive
				note("在场=%s lives=%d" % [_alive2, Game.lives])
			for e: Node2D in Game.stage.enemies:
				_seen[e.get_instance_id()] = true
			for id: int in _seen.keys():
				var o: Object = instance_from_id(id)
				if o == null:
					_seen.erase(id)
				elif not o.alive:
					if o.hp <= 0.0:
						own_kills += 1
					_seen.erase(id)
			if auto_strokes and Game.stage_time >= _next_stroke and p.alive:
				_next_stroke = Game.stage_time + 4.0
				if Game.stage.bullets.count > 12:
					cut_bullets(0.45)
				elif not Game.stage.enemies.is_empty():
					slash_enemies(0.35)
		if Game.state in [&"play", &"clear", &"over"] and not get_tree().paused:
			_check_hud()

	func _n(node_name: String) -> Control:
		return get_tree().root.find_child(node_name, true, false) as Control

	func _check_hud() -> void:
		var want: Dictionary = {
			"Score": str(Game.score), "ComboValue": str(Game.combo), "MultValue": "×%.1f" % Game.combo_mult(),
		}
		for k: String in want:
			var l: Label = _n(k) as Label
			_expect(k, l.text, want[k])
		var g: Control = _n("InkGauge")
		_expect("墨量", (g.get_node("Value") as Label).text, "%d%%" % floori(Game.ink * 100.0 + 0.001))
		var icons: int = 0
		for i: int in range(3):
			if (_n("Life%d" % i) as TextureRect).texture == preload("res://assets/ui/life.png"):
				icons += 1
		_expect("残机图标", str(icons), str(Game.lives))

	func _expect(what: String, got: String, want: String) -> void:
		if got != want:
			var n: int = int(_bad.get(what, 0)) + 1
			_bad[what] = n
			if n <= 5:
				note("!! 侧栏不符 %s 显示=%s 实际=%s" % [what, got, want])

	func hud_summary() -> void:
		note("侧栏不符次数 %s；自己数的击破=%d 游戏记的=%d" % [str(_bad), own_kills, Game.kills])

	func result_table(tag: String = "") -> void:
		var s: String = (_n("ResultHeading") as Label).text + " 分数=" + (_n("ResultScore") as Label).text
		for k: String in ["kills", "strokes", "bullets_cut", "max_combo", "deaths", "time"]:
			s += " %s=%s" % [k, (_n("Stat_" + k) as Label).text]
		note("结算页%s %s" % [tag, s])
		hud_summary()

	func mon(tag: String) -> void:
		note("计数 %s 对象=%d 节点=%d 孤儿=%d 资源=%d 内存=%.1fMB 显存=%.1fMB 绘制=%d" % [tag,
			Performance.get_monitor(Performance.OBJECT_COUNT), Performance.get_monitor(Performance.OBJECT_NODE_COUNT),
			Performance.get_monitor(Performance.OBJECT_ORPHAN_NODE_COUNT), Performance.get_monitor(Performance.OBJECT_RESOURCE_COUNT),
			Performance.get_monitor(Performance.MEMORY_STATIC) / 1048576.0,
			Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED) / 1048576.0,
			Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)])

	func env(tag: String) -> void:
		var t: Object = Audio._tracks[&"stage1"]
		var we: WorldEnvironment = get_node_or_null(^"/root/Main/Env") as WorldEnvironment
		note("环境 %s time_scale=%.3f extra=%.2f slow=%.2f brush_on=%s drawing=%s paused=%s 泛光=%s 配乐=%s 位置=%.1f 音量=%.1f 压低=%.2f 指针=%d 自机停=%s" % [
			tag, Engine.time_scale, Clock.extra_scale, Clock.slow_amount, Clock._brush_on, Game.drawing, get_tree().paused,
			we.environment.glow_enabled if we != null else "?", t.player.playing, t.player.get_playback_position(), t.player.volume_db, Audio._slow, Input.mouse_mode,
			Game.player.steering_brush if is_instance_valid(Game.player) else "-"])

	func win(tag: String) -> void:
		var w: Window = get_window()
		note("窗口 %s 模式=%d 大小=%s 位置=%s 可见区=%s" % [tag, w.mode, w.size, w.position, get_viewport().get_visible_rect().size])
		if Game.stage != null and is_instance_valid(Game.stage):
			var xf: Transform2D = get_viewport().get_final_transform() * Game.stage.get_global_transform_with_canvas()
			note("战场左上=%s 右下=%s（窗口像素）" % [xf * Vector2.ZERO, xf * Vector2(900, 1200)])

	## 侧栏和陈列室里的文字有没有伸出窗口、有没有互相压住。
	func text_bounds(tag: String) -> void:
		var vis: Rect2 = get_viewport().get_visible_rect()
		var n: int = 0
		var out: int = 0
		for l: Node in get_tree().root.find_children("*", "Label", true, false):
			var c: Label = l as Label
			if not c.is_visible_in_tree() or c.text == "":
				continue
			n += 1
			var font: Font = c.get_theme_font(&"font")
			var w: float = 0.0
			for line: String in c.text.split("\n"):
				w = maxf(w, font.get_string_size(line, HORIZONTAL_ALIGNMENT_LEFT, -1.0, c.get_theme_font_size(&"font_size")).x)
			var r: Rect2 = c.get_global_rect()
			if r.position.x < vis.position.x - 0.5 or r.end.x > vis.end.x + 0.5 or r.end.y > vis.end.y + 0.5 or r.position.y < vis.position.y - 0.5:
				out += 1
				note("!! 出界 %s「%s」%s 可见区 %s" % [c.name, c.text.left(12), r, vis])
			elif c.autowrap_mode == TextServer.AUTOWRAP_OFF and w > r.size.x + 1.0:
				out += 1
				note("!! 字比框宽 %s「%s」字宽 %.0f 框 %s" % [c.name, c.text.left(12), w, r])
		note("文字检查 %s 共 %d 条，有问题 %d 条" % [tag, n, out])

	func hover(node_name: String) -> void:
		var c: Control = _n(node_name)
		_motion(_wp(c), false)
		note("鼠标移到 %s" % node_name)

	func _wp(c: Control, at: Vector2 = Vector2(0.5, 0.5)) -> Vector2:
		return c.get_viewport().get_final_transform() * (c.get_global_transform_with_canvas() * (c.size * at))

	## 在窗口里按比例的位置点一下（空白处）。
	func click_at(u: float, v: float) -> void:
		var wp: Vector2 = Vector2(get_window().size) * Vector2(u, v)
		note("鼠标点窗口 (%.2f,%.2f)" % [u, v])
		_motion(wp, false)
		after(0.05, "_button", [wp, true])
		after(0.13, "_button", [wp, false])

	func move_at(u: float, v: float) -> void:
		_motion(Vector2(get_window().size) * Vector2(u, v), false)

	func row(i: int) -> void:
		var pan: Control = _n("Panel")
		var c: Control = pan._rows[i]
		var wp: Vector2 = _wp(c, Vector2(0.4, 0.5))
		_motion(wp, false)
		after(0.05, "_button", [wp, true])
		after(0.13, "_button", [wp, false])
		note("鼠标点列表第 %d 行 %s" % [i + 1, c.text])

	func item(tag: String = "") -> void:
		var g: Node = get_tree().root.find_child("Gallery", true, false)
		if g == null:
			note("不在陈列室 " + tag)
			return
		note("陈列室 %s 第 %d 项 %s 标题=%s 慢放=%s 下次=%.2f 敌机=%d 敌弹=%d at=%s" % [tag, g.index + 1, g.items[g.index].id, (_n("Panel").get_node("%Title") as Label).text, g.slow, g._next, g.enemies.size(), g.bullets.count, g.at])

	func field_click(x: float, y: float) -> void:
		var world: Node2D = get_node(^"/root/Main/World/StageSlot") as Node2D
		var wp: Vector2 = world.get_viewport().get_final_transform() * (world.get_global_transform_with_canvas() * Vector2(x, y))
		_motion(wp, false)
		_button(wp, true)
		after(0.08, "_button", [wp, false])

	func field_down(x: float, y: float, down: bool) -> void:
		var wp: Vector2 = Capture._to_window(Vector2(x, y))
		_motion(wp, not down)
		_button(wp, down)

	func seq(length: float, fps: float) -> void:
		seq_now(length, fps)

	## 在自机身上放一颗敌弹（布置坠毁用，判定走正常碰撞）。
	func shoot_me() -> void:
		if Game.stage != null and is_instance_valid(Game.player):
			Game.player.invuln = 0.0
			if Game.god_mode:
				# 只放开这一小会儿，坠毁后接着无敌。
				Game.god_mode = false
				after(0.4, "god_on")
			Game.stage.bullets.fire(Game.player.position, 0.0, 1.0, 0, Color.CYAN)
			note("自机身上放一颗敌弹")

	func god_on() -> void:
		Game.god_mode = true

	func set_lives(n: int) -> void:
		Game.set_lives(n)

	func set_ink(v: float) -> void:
		Game.set_ink(v)

	## 模拟切到别的窗口。截图工具接管时游戏不理会失焦，这里临时放开。
	func lose_focus() -> void:
		Capture.active = false
		Game.notification(MainLoop.NOTIFICATION_APPLICATION_FOCUS_OUT)
		Game.notification(Node.NOTIFICATION_WM_WINDOW_FOCUS_OUT)
		Capture.active = true
		note("失焦通知之后 paused=%s" % get_tree().paused)

	func ring_state(tag: String = "") -> void:
		var p: Node = Game.player
		note("护环 %s 可见=%s invuln=%.2f 机体透明=%.2f" % [tag, p._ring.visible, p.invuln, p._rig.modulate.a])

	func jump(s: float) -> void:
		Game.stage_time = s

	func many(from: float, step: float, count: int, m: String, a: Array) -> void:
		for i: int in range(count):
			after(from + step * float(i), m, a)


static func _call(t: float, method: String, args: Array = []) -> Dictionary:
	return {"t": t, "do": "call", "node": R, "method": method, "args": args}


## 左右来回飞，用真实方向键。
static func _fly(from: float, until: float) -> Array:
	var ev: Array = []
	var t: float = from
	var keys: Array = [KEY_RIGHT, KEY_A, KEY_LEFT, KEY_D]
	var i: int = 0
	while t < until:
		ev.append(_call(t, "press", [keys[i % 4], 0.5]))
		t += 1.1
		i += 1
	return ev


static func get_demo(demo_name: String) -> Array:
	var rec := Rec2.new()
	rec.name = "Qa2Rec"
	rec.script_name = demo_name
	(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(rec)
	var ev: Array = []
	match demo_name:
		"title":
			ev = [
				_call(1.0, "status", ["标题"]), _call(1.0, "shot", ["title"]), _call(1.0, "win", ["标题"]), _call(1.0, "text_bounds", ["标题"]),
				# 键盘：W/S、方向键、Tab、左右、Esc
				_call(1.2, "press", [KEY_S]), _call(1.6, "press", [KEY_S]), _call(2.0, "press", [KEY_S]), _call(2.4, "press", [KEY_W]),
				_call(2.8, "press", [KEY_DOWN]), _call(3.2, "press", [KEY_LEFT]), _call(3.6, "press", [KEY_RIGHT]), _call(4.0, "press", [KEY_TAB]),
				_call(4.4, "press", [KEY_ESCAPE]), _call(4.8, "status", ["Esc 之后"]),
				# 鼠标：悬停、点空白处
				_call(5.0, "hover", ["TitleQuit"]), _call(5.4, "status", ["悬停退出"]), _call(5.4, "shot", ["hover_quit"]),
				_call(5.6, "press", [KEY_UP]), _call(6.0, "status", ["鼠标停着按上"]), _call(6.0, "shot", ["kb_over_mouse"]),
				_call(6.2, "move_at", [0.3, 0.3]), _call(6.5, "status", ["鼠标移开"]),
				_call(6.7, "click_at", [0.5, 0.2]), _call(7.0, "status", ["点空白处"]), _call(7.0, "press", [KEY_DOWN]), _call(7.4, "status", ["再按下"]),
				_call(7.6, "click_at", [0.1, 0.5]), _call(7.9, "status", ["点侧栏"]), _call(7.9, "shot", ["after_blank"]),
				# 手柄
				_call(8.0, "pad_tap", [JOY_BUTTON_DPAD_DOWN]), _call(8.4, "status", ["十字下"]),
				_call(8.6, "pad_axis", [JOY_AXIS_LEFT_Y, 0.6]), _call(8.9, "pad_axis", [JOY_AXIS_LEFT_Y, 1.0]), _call(9.6, "status", ["摇杆按住下 1 秒"]), _call(9.6, "pad_axis", [JOY_AXIS_LEFT_Y, 0.0]),
				_call(9.8, "pad_tap", [JOY_BUTTON_B]), _call(10.0, "pad_tap", [JOY_BUTTON_START]), _call(10.3, "status", ["B 和 Start 之后"]),
				# 选到陈列室，空格进去；Esc 菜单；回标题
				_call(10.4, "hover", ["TitleGallery"]), _call(10.7, "press", [KEY_SPACE]), _call(11.6, "status", ["空格"]), _call(11.6, "item", ["空格进入"]),
				_call(12.0, "press", [KEY_ESCAPE]), _call(12.5, "shot", ["gal_pause"]), _call(12.5, "status", ["陈列室菜单"]),
				_call(12.6, "press", [KEY_DOWN]), _call(13.0, "status", ["按下"]), _call(13.0, "press", [KEY_ENTER]), _call(13.6, "status", ["回标题"]), _call(13.8, "shot", ["back_title"]),
				# 手柄从陈列室回来
				_call(14.0, "pad_tap", [JOY_BUTTON_DPAD_DOWN]), _call(14.4, "pad_tap", [JOY_BUTTON_A]), _call(15.2, "item", ["A 进入"]),
				_call(15.4, "pad_tap", [JOY_BUTTON_START]), _call(15.9, "status", ["Start"]), _call(16.0, "pad_tap", [JOY_BUTTON_DPAD_UP]), _call(16.4, "pad_tap", [JOY_BUTTON_A]), _call(17.0, "status", ["回标题2"]),
				# 双击「开始」
				_call(17.2, "click", ["TitleStart"]), _call(17.6, "click", ["TitleStart"]), _call(18.6, "status", ["开始后"]), _call(18.6, "env", ["开始后"]), _call(19.0, "quit"),
			]
		"title_quit":
			# 键盘选「退出」确认，看进程是不是正常结束。
			ev = [_call(1.0, "press", [KEY_UP]), _call(1.4, "status", ["选中退出"]), _call(1.6, "press", [KEY_ENTER]), _call(3.0, "note", ["!! 按了退出却还在运行"]), _call(3.2, "quit")]
		"run":
			# 从标题进，键盘飞、鼠标画，打完一局；结算页等一会儿，按 Esc、点「再来一局」，再暂停回标题。
			rec.auto_strokes = true
			ev = [_call(1.0, "press", [KEY_ENTER])]
			ev.append_array(_fly(3.5, 68.0))
			for t: float in [1.5, 1.8, 2.2, 3.0, 4.2, 4.8, 12.2, 12.5, 13.0, 15.0, 20.0, 26.0, 34.0, 45.0, 55.0]:
				ev.append(_call(t, "shot", ["run"]))
			rec.on_result = [[
				["result_table", [], 0.05], ["shot", ["res0.05"], 0.05], ["press", [KEY_ENTER], 0.2], ["press", [KEY_ESCAPE], 0.3], ["shot", ["res0.4"], 0.4], ["status", ["结算中连按之后"], 0.7], ["shot", ["res1.5"], 1.5],
				["press", [KEY_ESCAPE], 1.6], ["status", ["结算页按 Esc"], 2.0], ["env", ["结算页"], 2.0], ["result_table", ["稍后"], 2.0],
				["press", [KEY_DOWN], 2.1], ["status", ["按下"], 2.4], ["press", [KEY_UP], 2.5], ["press", [KEY_ENTER], 2.9], ["status", ["再来一局后"], 3.2], ["shot", ["again"], 3.4], ["env", ["再来一局"], 3.4], ["shot", ["again2"], 4.4],
				["press", [KEY_ESCAPE], 5.0], ["press", [KEY_W], 5.4], ["status", ["暂停里按 W"], 5.8], ["press", [KEY_ENTER], 5.9], ["status", ["回标题"], 6.6], ["shot", ["title"], 6.8], ["env", ["标题"], 6.8], ["quit", [], 7.0],
			]]
		"clear_title":
			# 从 55 秒处接着打到通关，点「回到标题」，再开一局。
			ev = [_call(1.0, "jump", [55.0])]
			rec.on_result = [[
				["result_table", [], 0.1], ["shot", ["res1.2"], 1.2], ["click", ["ResultTitle"], 1.5], ["status", ["回标题"], 2.6], ["shot", ["title"], 2.6], ["env", ["标题"], 2.6],
				["click", ["TitleStart"], 2.8], ["status", ["再开"], 3.6], ["env", ["再开"], 3.6], ["shot", ["new"], 4.6], ["quit", [], 5.0],
			]]
		"death":
			# 不开无敌、不操作，一直到残机用完；记每次坠毁与复活。
			for d: int in [1, 2, 3, 4]:
				for k: float in [0.05, 0.3, 0.8, 1.3, 1.6, 2.2, 3.0, 4.0, 4.6]:
					rec.on_death.append(["shot", ["d%d+%.2f" % [d, k]], k, d])
				rec.on_death.append(["ring_state", ["d%d+3.0" % d], 3.0, d])
			rec.on_result = [[
				["result_table", [], 0.05], ["shot", ["over0.1"], 0.1], ["shot", ["over0.5"], 0.5], ["shot", ["over1.5"], 1.5], ["shot", ["over3.0"], 3.0], ["result_table", ["3秒后"], 3.0], ["status", ["失败结算"], 3.0],
				["pad_tap", [JOY_BUTTON_DPAD_DOWN], 3.1], ["status", ["十字下"], 3.4], ["pad_tap", [JOY_BUTTON_A], 3.5], ["status", ["A 之后"], 4.2], ["shot", ["title"], 4.4], ["env", ["标题"], 4.4],
				["pad_tap", [JOY_BUTTON_A], 4.6], ["status", ["再开"], 5.4], ["env", ["再开"], 5.4], ["shot", ["new"], 6.4], ["quit", [], 6.6],
			]]
		"brush_pad":
			ev = [_call(3.0, "status", ["X 之前"])]
			var btn: Array = [JOY_BUTTON_X, JOY_BUTTON_RIGHT_SHOULDER]
			for i: int in range(2):
				var t0: float = 3.2 + 2.6 * i
				ev.append_array([_call(t0, "set_ink", [1.0]), _call(t0, "pad_btn", [btn[i], true]), _call(t0 + 0.05, "pad_axis", [JOY_AXIS_LEFT_Y, -1.0]), _call(t0 + 0.6, "pad_axis", [JOY_AXIS_LEFT_X, 0.8]),
					_call(t0 + 0.9, "shot", ["pad%d" % i]), _call(t0 + 1.0, "status", ["推笔尖"]), _call(t0 + 1.1, "pad_btn", [btn[i], false]), _call(t0 + 1.2, "shot", ["pad%d_rel" % i]),
					_call(t0 + 1.1, "pad_axis", [JOY_AXIS_LEFT_X, 0.0]), _call(t0 + 1.1, "pad_axis", [JOY_AXIS_LEFT_Y, 0.0]), _call(t0 + 1.6, "status", ["收笔后"])])
			ev.append_array([
				_call(9.0, "set_ink", [1.0]), _call(9.0, "pad_axis", [JOY_AXIS_TRIGGER_RIGHT, 0.3]), _call(9.1, "status", ["RT 三成"]), _call(9.2, "pad_axis", [JOY_AXIS_TRIGGER_RIGHT, 1.0]), _call(9.25, "pad_axis", [JOY_AXIS_LEFT_X, -1.0]),
				_call(9.7, "shot", ["rt"]), _call(9.7, "status", ["RT"]), _call(9.8, "pad_axis", [JOY_AXIS_LEFT_X, 0.0]), _call(9.8, "pad_axis", [JOY_AXIS_TRIGGER_RIGHT, 0.0]), _call(10.3, "status", ["RT 松"]),
				# 执笔中按 Start 暂停，暂停里松开，再 Start 继续
				_call(11.0, "set_ink", [1.0]), _call(11.0, "pad_btn", [JOY_BUTTON_X, true]), _call(11.05, "pad_axis", [JOY_AXIS_LEFT_X, 1.0]), _call(11.4, "pad_tap", [JOY_BUTTON_START]),
				_call(11.6, "pad_btn", [JOY_BUTTON_X, false]), _call(11.6, "pad_axis", [JOY_AXIS_LEFT_X, 0.0]), _call(12.0, "status", ["暂停中"]), _call(12.0, "shot", ["pad_pause"]), _call(12.2, "pad_tap", [JOY_BUTTON_START]), _call(12.8, "status", ["继续后"]), _call(12.8, "env", ["继续后"]),
				# 执笔中按 Start，菜单里用 A 继续（A 同时是低速键）
				_call(13.5, "pad_tap", [JOY_BUTTON_START]), _call(14.0, "pad_tap", [JOY_BUTTON_A]), _call(14.5, "status", ["A 继续"]), _call(14.5, "env", ["A 继续"]),
				# 十字键推笔尖，A 加低速
				_call(15.0, "set_ink", [1.0]), _call(15.0, "pad_btn", [JOY_BUTTON_X, true]), _call(15.05, "pad_btn", [JOY_BUTTON_DPAD_UP, true]), _call(15.5, "status", ["十字上推笔"]), _call(15.5, "shot", ["dpad"]), _call(15.6, "pad_btn", [JOY_BUTTON_DPAD_UP, false]), _call(15.6, "pad_btn", [JOY_BUTTON_X, false]),
				_call(16.2, "quit"),
			])
		"brush_edge":
			# 短、长、墨不够、撞暂停、撞坠毁、右键、画到战场外、两笔连画、双设备同时。
			ev = [
				_call(2.5, "stroke", [0.12, [Vector2(420, 700), Vector2(440, 695)], "tiny20"]),
				_call(5.0, "field_down", [300.0, 500.0, true]), _call(5.1, "field_down", [300.0, 500.0, false]), _call(5.4, "status", ["只点一下"]),
				_call(6.0, "stroke", [0.8, [Vector2(200, 600), Vector2(1100, 500), Vector2(1100, 900), Vector2(500, 900)], "outside"]),
				_call(9.0, "set_ink", [0.10]), _call(9.05, "stroke", [0.5, [Vector2(200, 500), Vector2(600, 480)], "dry"]),
				# 墨不够时鼠标一直按着，等墨回够
				_call(12.0, "set_ink", [0.10]), _call(12.05, "field_down", [300.0, 700.0, true]), _call(13.0, "status", ["按住鼠标 1 秒"]), _call(16.0, "status", ["按住鼠标 4 秒"]), _call(16.0, "shot", ["mouse_wait"]), _call(16.1, "field_down", [500.0, 700.0, false]),
				# 执笔中坠毁
				_call(18.0, "set_ink", [1.0]), _call(18.0, "field_down", [300.0, 700.0, true]), {"t": 18.1, "do": "call", "node": R, "method": "_motion", "args": [Vector2(900, 600), true]}, _call(18.4, "shoot_me"), _call(18.6, "shot", ["die_mid"]), _call(18.6, "status", ["执笔中坠毁"]), _call(18.6, "env", ["执笔中坠毁"]),
				_call(19.2, "shot", ["die_mid2"]), _call(19.4, "env", ["坠毁后"]), _call(20.5, "status", ["鼠标还按着"]), _call(20.6, "field_down", [500.0, 700.0, false]), _call(23.0, "status", ["复活后"]), _call(23.0, "env", ["复活后"]),
				# 键鼠同时：按着 C 又点鼠标
				_call(25.0, "set_ink", [1.0]), _call(25.0, "key", [KEY_C, true]), _call(25.1, "key", [KEY_UP, true]), _call(25.3, "field_down", [200.0, 500.0, true]), _call(25.5, "status", ["C 加鼠标"]), _call(25.5, "shot", ["both"]), _call(25.6, "field_down", [400.0, 500.0, false]), _call(25.8, "status", ["松鼠标"]), _call(25.9, "key", [KEY_C, false]), _call(26.0, "key", [KEY_UP, false]), _call(26.5, "env", ["都松开"]),
				# 长笔画到墨尽
				_call(28.0, "set_ink", [1.0]), _call(28.0, "stroke", [2.4, [Vector2(60, 300), Vector2(840, 340), Vector2(60, 440), Vector2(840, 540), Vector2(60, 640), Vector2(840, 740)], "long"]),
				_call(32.0, "quit"),
			]
		"brush_fb":
			# 斩敌机、截敌弹、墨墙挡弹三种反馈连拍。
			rec.plan = [
				{"s": 3.9, "m": "slash_enemies", "a": [0.35]}, {"s": 3.9, "m": "seq", "a": [1.4, 15.0]},
				{"s": 16.5, "m": "cut_bullets", "a": [0.45]}, {"s": 16.5, "m": "seq", "a": [2.0, 12.0]},
				{"s": 24.5, "m": "stroke", "a": [0.4, [Vector2(150, 800), Vector2(750, 790)]]}, {"s": 24.5, "m": "seq", "a": [3.0, 8.0]},
				{"s": 28.0, "m": "quit", "a": []},
			]
		"pause":
			ev = [
				_call(3.0, "press", [KEY_ESCAPE]), _call(3.4, "status", ["P1"]), _call(3.4, "shot", ["p1"]), _call(3.4, "text_bounds", ["暂停"]), _call(5.0, "status", ["P1 1.6 秒后"]), _call(5.0, "env", ["暂停中"]),
				_call(5.1, "press", [KEY_ENTER]), _call(5.5, "status", ["回车继续"]),
				# 连按 Esc
				_call(6.0, "press", [KEY_ESCAPE, 0.03]), _call(6.07, "press", [KEY_ESCAPE, 0.03]), _call(6.14, "press", [KEY_ESCAPE, 0.03]), _call(6.6, "status", ["连按三次"]), _call(6.6, "shot", ["p_triple"]), _call(6.8, "press", [KEY_ESCAPE]), _call(7.2, "status", ["第四次"]),
				# 鼠标停在菜单位置上时暂停，默认焦点是谁
				_call(7.4, "field_click", [450.0, 640.0]), _call(7.8, "press", [KEY_ESCAPE]), _call(8.2, "status", ["鼠标停在菜单上暂停"]), _call(8.2, "shot", ["p_mouse"]), _call(8.4, "press", [KEY_ESCAPE]),
				# 失焦自动暂停
				_call(9.0, "lose_focus"), _call(9.5, "status", ["失焦后"]), _call(9.5, "shot", ["p_focus"]), _call(9.6, "press", [KEY_ESCAPE]), _call(10.0, "status", ["回来"]),
				# 坠毁演出中暂停
				_call(11.0, "shoot_me"), _call(11.15, "press", [KEY_ESCAPE]), _call(11.5, "status", ["坠毁中暂停"]), _call(11.5, "shot", ["p_die"]), _call(14.5, "status", ["坠毁中暂停 3 秒后"]), _call(14.5, "shot", ["p_die3"]), _call(14.6, "press", [KEY_ESCAPE]), _call(15.2, "shot", ["p_die_resume"]), _call(17.0, "status", ["应已复活"]), _call(17.0, "shot", ["p_die_back"]),
				# 执笔中暂停 → 重新开始
				_call(18.0, "field_down", [200.0, 600.0, true]), {"t": 18.15, "do": "call", "node": R, "method": "_motion", "args": [Vector2(900, 500), true]}, _call(18.4, "press", [KEY_ESCAPE]), _call(18.6, "field_down", [300.0, 500.0, false]), _call(19.0, "status", ["执笔中暂停"]),
				_call(19.1, "click", ["PauseRestart"]), _call(19.8, "status", ["重开"]), _call(19.8, "env", ["重开"]), _call(19.8, "shot", ["restart"]), _call(22.0, "status", ["重开 2.5 秒"]), _call(22.0, "shot", ["restart2"]),
				# 章节卡还在时暂停又继续
				_call(22.5, "press", [KEY_ESCAPE]), _call(22.9, "press", [KEY_UP]), _call(23.2, "status", ["按上到最后一项"]), _call(23.3, "press", [KEY_ENTER]), _call(24.0, "status", ["回标题"]), _call(24.0, "env", ["回标题"]),
				_call(24.2, "press", [KEY_ENTER]), _call(25.2, "press", [KEY_ESCAPE]), _call(25.6, "shot", ["p_banner"]), _call(27.0, "press", [KEY_ESCAPE]), _call(27.4, "shot", ["p_banner_back"]), _call(27.4, "status", ["章节卡继续"]), _call(27.4, "env", ["章节卡继续"]),
				_call(30.0, "quit"),
			]
		"pause_over":
			# 最后一架坠毁：坠毁演出中暂停、结算刚出来按 Esc、结算那一帧附近按 Esc。
			ev = [_call(3.0, "set_lives", [0]), _call(3.1, "shoot_me"), _call(3.5, "press", [KEY_ESCAPE]), _call(3.9, "status", ["末架坠毁中暂停"]), _call(3.9, "shot", ["po1"]), _call(6.0, "status", ["2 秒后"]), _call(6.1, "press", [KEY_ESCAPE]), _call(8.0, "status", ["应已结算"]), _call(8.0, "shot", ["po2"]),
				_call(8.2, "press", [KEY_ENTER]), _call(9.0, "status", ["再来一局"]), _call(9.0, "env", ["再来一局"]), _call(11.0, "set_lives", [0]), _call(11.05, "shoot_me")]
			for i: int in range(10):
				ev.append(_call(12.55 + 0.04 * i, "press", [KEY_ESCAPE, 0.02]))
			ev.append_array([_call(13.6, "status", ["结算前后连按 Esc"]), _call(13.6, "shot", ["po3"]), _call(13.6, "env", ["连按后"]), _call(14.6, "press", [KEY_ESCAPE]), _call(15.8, "status", ["再按一次"]), _call(15.8, "shot", ["po4"]), _call(16.0, "quit")])
		"gallery_all":
			# 每一项停 13 秒，只用下键换。每项拍 6 张。
			ev = [_call(0.5, "text_bounds", ["陈列室"])]
			for i: int in range(15):
				var t0: float = 0.3 + 13.0 * i
				if i > 0:
					ev.append(_call(t0, "press", [KEY_DOWN]))
				ev.append(_call(t0 + 0.6, "item", ["进入"]))
				for k: float in [1.0, 2.1, 3.0, 4.6, 7.3, 9.4, 12.2]:
					ev.append(_call(t0 + k, "shot", ["g%02d" % (i + 1)]))
				ev.append(_call(t0 + 12.4, "item", ["12 秒后"]))
				ev.append(_call(t0 + 12.4, "mon", ["第%d项" % (i + 1)]))
			ev.append_array([_call(195.5, "press", [KEY_DOWN]), _call(196.0, "item", ["末项再按下"]), _call(196.2, "press", [KEY_UP]), _call(196.6, "item", ["再按上"]), _call(197.0, "quit")])
		"gallery_ops":
			ev = [
				_call(1.0, "item", ["初始"]), _call(1.2, "press", [KEY_SPACE]), _call(1.3, "item", ["空格"]), _call(1.8, "press", [KEY_ENTER]), _call(1.9, "item", ["回车"]),
				_call(2.4, "field_click", [200.0, 300.0]), _call(2.5, "item", ["点战场"]), _call(2.7, "shot", ["click"]), _call(3.4, "press", [KEY_TAB]), _call(3.6, "item", ["Tab"]), _call(3.6, "env", ["Tab"]), _call(3.6, "shot", ["slow"]),
				_call(4.0, "row", [9]), _call(4.6, "item", ["点第 10 行"]), _call(5.5, "shot", ["slow_slash"]), _call(9.0, "shot", ["slow_slash2"]), _call(9.2, "env", ["慢放斩击"]),
				_call(9.4, "pad_tap", [JOY_BUTTON_Y]), _call(9.7, "item", ["Y"]), _call(9.9, "pad_tap", [JOY_BUTTON_A]), _call(10.0, "item", ["A"]), _call(10.4, "pad_tap", [JOY_BUTTON_DPAD_DOWN]), _call(10.8, "item", ["十字下"]), _call(11.0, "pad_tap", [JOY_BUTTON_DPAD_UP]), _call(11.3, "item", ["十字上"]),
				_call(11.5, "pad_axis", [JOY_AXIS_LEFT_Y, 1.0]), _call(11.9, "pad_axis", [JOY_AXIS_LEFT_Y, 0.0]), _call(12.1, "item", ["摇杆下"]),
				# 快速换项 40 次
				_call(12.5, "many", [0.0, 0.07, 45, "press", [KEY_DOWN, 0.03]]), _call(16.5, "item", ["快换 45 次"]), _call(16.6, "shot", ["fast"]), _call(16.6, "mon", ["快换后"]),
				# 点侧栏空白、点右侧
				_call(17.0, "click_at", [0.9, 0.9]), _call(17.4, "item", ["点右栏空白"]),
				# 到「执笔转墨色」，慢镜中开菜单、继续、回标题、开战
				_call(17.6, "row", [13]), _call(18.9, "env", ["墨色中"]), _call(18.9, "shot", ["tone"]), _call(19.0, "press", [KEY_ESCAPE]), _call(19.5, "shot", ["tone_menu"]), _call(19.5, "status", ["菜单"]), _call(19.6, "press", [KEY_ESCAPE]), _call(20.0, "env", ["继续"]),
				_call(20.2, "row", [14]), _call(20.8, "press", [KEY_TAB]), _call(21.4, "item", ["泛光慢放"]), _call(26.0, "shot", ["glow_a"]), _call(26.0, "env", ["泛光"]), _call(31.0, "env", ["泛光 5 秒后"]), _call(31.0, "shot", ["glow_b"]),
			]
			for i: int in range(20):
				ev.append(_call(31.5 + 0.5 * i, "env", ["泛光轮换"]))
			ev.append_array([
				_call(41.9, "press", [KEY_TAB]), _call(43.0, "env", ["关慢放"]), _call(43.05, "press", [KEY_TAB]),
				_call(43.4, "press", [KEY_ESCAPE]), _call(43.8, "shot", ["glow_menu"]), _call(43.8, "env", ["泛光菜单"]), _call(43.9, "click", ["PauseTitle"]), _call(44.8, "env", ["回标题"]), _call(44.8, "shot", ["title"]), _call(44.8, "status", ["回标题"]),
				_call(45.0, "click", ["TitleStart"]), _call(47.0, "env", ["开战"]), _call(47.0, "status", ["开战"]), _call(47.0, "shot", ["play"]), _call(50.0, "status", ["开战 5 秒"]), _call(50.0, "shot", ["play5"]), _call(50.0, "env", ["开战 5 秒"]), _call(50.2, "quit"),
			])
		"gallery_glow_off":
			# 泛光正关着时离开，回战斗看泛光有没有恢复；再进陈列室。
			ev = [_call(1.0, "row", [14])]
			for i: int in range(12):
				ev.append(_call(1.6 + 0.4 * i, "env", ["轮换"]))
			ev.append_array([_call(4.5, "press", [KEY_ESCAPE]), _call(5.0, "env", ["关着泛光开菜单"]), _call(5.0, "shot", ["menu"]), _call(5.2, "press", [KEY_UP]), _call(7.5, "press", [KEY_ENTER]), _call(7.5, "seq", [0.6, 30.0]), _call(8.2, "env", ["标题"]), _call(8.4, "press", [KEY_ENTER]), _call(9.4, "env", ["战斗"]), _call(9.4, "status", ["战斗"]), _call(11.0, "shot", ["play"]), _call(11.2, "quit")])
		"feel":
			# 补看：画到墨尽时的字；墨不够时按住鼠标不动与按住 C 不动的区别；入场时按着鼠标；提示亮着时暂停回标题。
			var zig: Array = []
			for i: int in range(9):
				zig.append(Vector2(120 if i % 2 == 0 else 780, 300 + i * 70))
			ev = [
				_call(0.3, "field_down", [300.0, 700.0, true]), _call(1.6, "status", ["入场时就按住鼠标"]), _call(1.7, "field_down", [300.0, 700.0, false]),
				_call(3.0, "stroke", [2.0, zig]), _call(3.0, "many", [1.0, 0.1, 20, "shot", ["dryout"]]),
				_call(6.0, "set_ink", [0.15]), _call(6.05, "field_down", [300.0, 700.0, true]), _call(6.3, "shot", ["mouse_dry"]), _call(8.5, "status", ["按住鼠标 2.5 秒"]), _call(8.6, "field_down", [300.0, 700.0, false]),
				_call(9.0, "set_ink", [0.15]), _call(9.05, "key", [KEY_C, true]), _call(9.3, "shot", ["key_dry"]), _call(11.5, "status", ["按住 C 2.5 秒"]), _call(11.6, "key", [KEY_C, false]),
				_call(15.0, "status", ["提示亮着"]), _call(15.0, "press", [KEY_ESCAPE]), _call(15.5, "press", [KEY_UP]), _call(15.8, "press", [KEY_ENTER]), _call(15.8, "seq", [0.6, 30.0]), _call(17.0, "quit"),
			]
		"window":
			ev = [_call(1.0, "win", ["初始"]), _call(1.0, "shot", ["w0"]), _call(1.2, "press", [KEY_F11]), _call(2.2, "win", ["F11 一次"]), _call(2.2, "shot", ["w1"]), _call(2.4, "press", [KEY_F11]), _call(3.4, "win", ["F11 两次"]), _call(3.4, "shot", ["w2"]),
				_call(3.6, "press", [KEY_ENTER]), _call(5.0, "win", ["战斗"]), _call(6.0, "press", [KEY_F11]), _call(7.0, "win", ["战斗中 F11"]), _call(7.0, "shot", ["w3"]), _call(7.2, "press", [KEY_ESCAPE]), _call(7.6, "press", [KEY_F11]), _call(8.6, "win", ["暂停中 F11"]), _call(8.6, "shot", ["w4"]), _call(8.7, "status", ["暂停中"]), _call(9.0, "press", [KEY_ESCAPE]),
				_call(9.6, "stroke", [0.4, [Vector2(200, 500), Vector2(700, 470)], "w_stroke"]), _call(11.5, "quit")]
		"ratio":
			# 各屏在这个窗口比例下的样子。
			ev = [_call(1.0, "win", ["标题"]), _call(1.0, "text_bounds", ["标题"]), _call(1.0, "shot", ["r_title"]), _call(1.2, "press", [KEY_ENTER]), _call(3.4, "shot", ["r_banner"]), _call(3.4, "text_bounds", ["章节卡"]), _call(3.4, "win", ["战斗"]),
				_call(5.0, "jump", [11.0]), _call(6.5, "shot", ["r_hint"]), _call(6.5, "text_bounds", ["提示"]), _call(7.0, "press", [KEY_ESCAPE]), _call(7.5, "shot", ["r_pause"]), _call(7.5, "text_bounds", ["暂停"]), _call(7.6, "press", [KEY_ESCAPE]),
				_call(8.0, "set_lives", [0]), _call(8.1, "shoot_me"), _call(11.5, "shot", ["r_over"]), _call(11.5, "text_bounds", ["结算"]), _call(11.6, "press", [KEY_DOWN]), _call(11.9, "press", [KEY_ENTER]),
				_call(12.8, "press", [KEY_DOWN]), _call(13.1, "press", [KEY_ENTER]), _call(14.0, "shot", ["r_gal1"]), _call(14.0, "text_bounds", ["陈列室 1"])]
			for i: int in range(14):
				ev.append(_call(14.2 + 0.6 * i, "press", [KEY_DOWN]))
				ev.append(_call(14.7 + 0.6 * i, "text_bounds", ["陈列室 %d" % (i + 2)]))
				if i in [1, 4, 9, 10, 12]:
					ev.append(_call(14.7 + 0.6 * i, "shot", ["r_gal%d" % (i + 2)]))
			ev.append(_call(23.2, "quit"))
		"three":
			# 连打三局不退出，每局结算后点「再来一局」；第三局后回标题。每局同一时刻记一次引擎计数。
			rec.auto_strokes = true
			ev = [_call(0.8, "mon", ["标题"]), _call(1.0, "press", [KEY_ENTER])]
			ev.append_array(_fly(3.5, 215.0))
			var tail: Array = [["mon", ["结算"], 0.5], ["result_table", [], 0.6], ["press", [KEY_ENTER], 2.0], ["mon", ["下一局 5 秒"], 7.0], ["env", ["下一局 5 秒"], 7.0], ["mon", ["下一局 30 秒"], 32.0]]
			rec.on_result = [tail, tail, [["mon", ["结算"], 0.5], ["result_table", [], 0.6], ["press", [KEY_DOWN], 1.6], ["press", [KEY_ENTER], 2.0], ["mon", ["回标题"], 4.0], ["env", ["回标题"], 4.0], ["quit", [], 4.2]]]
			ev.append_array([_call(6.0, "mon", ["第一局 5 秒"]), _call(31.0, "mon", ["第一局 30 秒"])])
		_:
			push_warning("未知的走查演示：%s" % demo_name)
	ev.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["t"]) < float(b["t"]))
	return ev
