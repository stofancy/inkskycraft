extends RefCounted
## 外壳验收用的演示脚本（--demo=shellv:<名字>）。事件格式见 scripts/dev/demos.gd。
##   tr_play / tr_result / tr_again / tr_title / tr_restart / tr_gallery  各处转场，配合 --seq 连拍
##   spam    转场中连按确认键和 Esc，检查状态和界面是否对得上
##   reset   打坏各项数值后重开，检查复位；残机用尽走真实的坠机流程
##   focus   各状态下发失焦通知，含执笔中途失焦
##   realfocus 让系统真的拿走焦点（最小化、别的窗口、切全屏）
##   drift   标题背景长时间卷动、进战斗后从 0 开始
##   screens 各界面各截一张（看版式）
##   pad2    手柄摇杆、RT、RB，键盘 L
## 全程逐帧检查：界面和状态对得上、遮罩按时撤掉、卷动不跳变；对不上的写「不符」。

const DRIVER: String = "/root/ShellvDriver"


static func get_demo(demo_name: String) -> Array:
	var d := Driver.new()
	d.name = "ShellvDriver"
	(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(d)
	match demo_name:
		"tr_play":
			return [_do(1.0, "key", [KEY_ENTER])]
		"tr_result":
			return [_game(0.5, "start_run"), _game(4.0, "finish_run", [true])]
		"tr_again":
			return [_game(0.5, "start_run"), _game(2.0, "finish_run", [false]), _do(3.5, "key", [KEY_ENTER])]
		"tr_title":
			return [_game(0.5, "start_run"), _do(3.0, "key", [KEY_ESCAPE]), _do(3.3, "key", [KEY_DOWN]),
				_do(3.5, "key", [KEY_DOWN]), _do(4.0, "key", [KEY_ENTER])]
		"tr_restart":
			return [_game(0.5, "start_run"), _do(3.0, "key", [KEY_ESCAPE]), _do(3.3, "key", [KEY_DOWN]), _do(4.0, "key", [KEY_ENTER])]
		"tr_gallery":
			return [_game(1.0, "open_gallery"), _do(2.5, "key", [KEY_ESCAPE]), _do(2.8, "key", [KEY_DOWN]), _do(3.5, "key", [KEY_ENTER])]
			return [
				# 标题上连按确认：应进战斗并停在战斗里。
				_do(1.0, "burst", [[KEY_ENTER], 12]), _do(2.0, "expect", [&"play", false]),
				# 开局瞬间连按 Esc 偶数次 / 奇数次。
				_game(2.5, "start_run"), _do(2.52, "burst", [[KEY_ESCAPE], 8]), _do(3.3, "expect", [&"play", false]),
				_game(3.5, "start_run"), _do(3.52, "burst", [[KEY_ESCAPE], 7]), _do(4.3, "expect", [&"play", true]),
				_do(4.5, "key", [KEY_ESCAPE]), _do(5.0, "expect", [&"play", false]),
				# 结算锁定期内连按确认和 Esc：停在结算。
				_game(5.5, "finish_run", [true]), _do(5.52, "burst", [[KEY_ENTER, KEY_ESCAPE], 8]),
				_do(6.3, "expect", [&"clear", false]),
				# 解锁后连按确认：再来一局，不卡住。
				_do(7.0, "burst", [[KEY_ENTER], 12]), _do(7.9, "expect", [&"play", false]),
				# 暂停 → 返回标题，转场里混按。
				_do(8.5, "key", [KEY_ESCAPE]), _do(8.8, "key", [KEY_DOWN]), _do(9.0, "key", [KEY_DOWN]),
				_do(9.4, "key", [KEY_ENTER]), _do(9.55, "burst", [[KEY_ESCAPE], 6]), _do(10.2, "expect", [&"title", false]),
				# 返回标题后立刻确认：开一局。
				_game(10.5, "start_run"), _game(11.0, "to_title"), _do(11.05, "key", [KEY_ENTER]),
				_do(11.6, "expect", [&"play", false]),
				# 确认和 Esc 紧挨着：开局并暂停。
				_game(12.0, "to_title"), _do(12.6, "burst", [[KEY_ENTER, KEY_ESCAPE], 2]), _do(13.3, "expect", [&"play", true]),
				_do(13.5, "key", [KEY_ENTER]), _do(14.0, "expect", [&"play", false]),
				# 暂停里「重新开始」连按。
				_do(14.2, "key", [KEY_ESCAPE]), _do(14.5, "key", [KEY_DOWN]), _do(14.8, "burst", [[KEY_ENTER], 10]),
				_do(15.6, "expect", [&"play", false]),
			]
		"reset":
			return [
				_game(0.5, "start_run"),
				# 弄脏数值后从暂停菜单重开。
				{"t": 2.6, "do": "stroke", "dur": 0.5, "pts": [Vector2(250, 620), Vector2(660, 600)]},
				_do(3.5, "dirty"), _do(3.8, "stats", ["重开前"]),
				_do(4.0, "key", [KEY_ESCAPE]), _do(4.3, "key", [KEY_DOWN]), _do(4.6, "key", [KEY_ENTER]),
				_do(4.62, "expect_reset", ["暂停重开"]),
				# 画到一半暂停再重开：慢镜和执笔状态不能带进下一局。
				_do(6.8, "key", [KEY_C, 2.0]), _do(7.1, "expect_drawing", [true, "重开前按住 C"]),
				_do(7.3, "key", [KEY_ESCAPE]), _do(7.6, "key", [KEY_DOWN]), _do(7.9, "key", [KEY_ENTER]),
				_do(8.9, "expect_time", ["执笔中重开"]),
				# 真实的坠机流程：反复中弹直到残机用尽。
				_do(11.0, "die"), _do(16.0, "die"), _do(21.0, "die"), _do(26.0, "die"),
				_do(31.0, "expect", [&"over", false]), _do(31.2, "stats", ["坠机"]),
				_do(31.5, "key", [KEY_ENTER]), _do(31.52, "expect_reset", ["结算再来"]),
				# 打一局脏数据，回标题再开。
				_do(32.5, "dirty"), _game(33.0, "to_title"), _do(33.5, "key", [KEY_ENTER]),
				_do(33.52, "expect_reset", ["回标题再开"]),
			]
		"realfocus":
			# 不发模拟通知，靠最小化窗口和弹出另一个窗口让系统真的把焦点拿走。
			return [
				_game(0.5, "start_run"), _do(2.0, "real_focus", ["minimize"]), _do(3.5, "note", ["最小化后"]),
				_game(4.0, "set_paused", [false]), _do(4.5, "real_focus", ["window"]), _do(6.0, "note", ["弹出别的窗口后"]),
				_game(6.5, "set_paused", [false]), _do(7.0, "real_focus", ["fullscreen"]), _do(8.5, "note", ["切全屏后"]),
				_do(9.0, "real_focus", ["fullscreen"]), _do(10.5, "note", ["切回窗口后"]),
			]
		"focus":
			return [
				_do(0.8, "lose_focus"), _do(1.0, "expect", [&"title", false]),
				_game(1.2, "start_run"), _do(2.5, "lose_focus"), _do(2.8, "expect", [&"play", true]),
				# 已暂停时再失焦，仍是暂停。
				_do(3.0, "lose_focus"), _do(3.2, "expect", [&"play", true]),
				_do(3.5, "key", [KEY_ENTER]), _do(3.8, "expect", [&"play", false]),
				# 鼠标执笔中途失焦，继续后不能一直停在慢镜里。
				{"t": 4.2, "do": "stroke", "dur": 1.2, "pts": [Vector2(250, 620), Vector2(660, 600)]},
				_do(4.6, "lose_focus"), _do(4.8, "expect", [&"play", true]),
				_do(6.0, "key", [KEY_ENTER]), _do(7.0, "expect_time", ["执笔中失焦后继续"]),
				_game(7.5, "finish_run", [true]), _do(9.0, "lose_focus"), _do(9.2, "expect", [&"clear", false]),
				_game(9.5, "open_gallery"), _do(10.5, "lose_focus"), _do(10.7, "expect", [&"gallery", false]),
				_do(10.9, "focus_probe"),
			]
		"drift":
			return [
				_do(1.0, "note", ["起"]), _do(21.0, "note", ["20 秒后"]),
				_do(21.2, "jump_scroll", [5370.0]), _do(23.0, "note", ["近尽头"]), _do(27.0, "note", ["掉头"]),
				_do(31.0, "note", ["回走"]),
				_do(31.5, "key", [KEY_ENTER]), _do(31.6, "note", ["开局"]), _do(33.6, "note", ["开局两秒后"]),
				# 陈列室也卷；回标题接着卷。
				_game(34.0, "open_gallery"), _do(36.0, "note", ["陈列室"]), _game(36.5, "to_title"),
				_do(38.0, "note", ["回标题"]),
			]
		"screens":
			return [
				_game(1.5, "start_run"),
				{"t": 3.2, "do": "stroke", "dur": 0.4, "pts": [Vector2(250, 620), Vector2(660, 600)]},
				_do(4.5, "big_numbers"),
				_do(6.0, "key", [KEY_ESCAPE]),
				_do(7.2, "key", [KEY_ESCAPE]),
				_game(8.0, "finish_run", [true]),
				_game(10.5, "start_run"), _game(11.5, "finish_run", [false]),
				_game(14.0, "open_gallery"), _do(15.5, "key", [KEY_ESCAPE]),
			]
		"pad2":
			return [
				# 摇杆在菜单里推一次（数值逐步变大，像真手柄那样连着发多个事件），焦点应只挪一格。
				_do(1.0, "stick", [JOY_AXIS_LEFT_Y, [0.3, 0.6, 0.75, 0.9, 1.0, 0.9, 0.6, 0.2, 0.0]]),
				_do(1.6, "expect_focus", ["TitleGallery", "摇杆下推一次"]),
				_do(2.0, "stick", [JOY_AXIS_LEFT_Y, [-0.3, -0.7, -1.0, -0.6, 0.0]]),
				_do(2.6, "expect_focus", ["TitleStart", "摇杆上推一次"]),
				_do(2.8, "pad", [JOY_BUTTON_A]), _do(3.0, "expect", [&"play", false]),
				# RT 起笔，左摇杆推笔尖。
				_do(5.0, "axis", [JOY_AXIS_TRIGGER_RIGHT, 1.0]), _do(5.2, "axis", [JOY_AXIS_LEFT_X, 1.0]),
				_do(5.5, "expect_drawing", [true, "RT"]), _do(5.7, "axis", [JOY_AXIS_LEFT_X, 0.0]),
				_do(5.8, "axis", [JOY_AXIS_TRIGGER_RIGHT, 0.0]), _do(6.2, "expect_drawing", [false, "RT 松开"]),
				# RB 起笔。
				_do(7.0, "pad", [JOY_BUTTON_RIGHT_SHOULDER, 0.8]), _do(7.3, "expect_drawing", [true, "RB"]),
				_do(8.2, "expect_drawing", [false, "RB 松开"]),
				# 键盘 L 起笔。
				_do(9.0, "key", [KEY_L, 0.8]), _do(9.3, "expect_drawing", [true, "L"]),
				_do(10.2, "expect_drawing", [false, "L 松开"]),
				# LB 低速。
				_do(10.5, "pad", [JOY_BUTTON_LEFT_SHOULDER, 0.6]), _do(10.8, "expect_action", [&"focus", "LB"]),
				_do(12.0, "pad", [JOY_BUTTON_START]), _do(12.3, "expect", [&"play", true]),
				_do(12.6, "stick", [JOY_AXIS_LEFT_Y, [0.6, 0.8, 1.0, 0.0]]),
				_do(13.0, "expect_focus", ["PauseRestart", "暂停菜单摇杆下推一次"]),
				_do(13.2, "pad", [JOY_BUTTON_B]), _do(13.4, "note", ["按 B"]),
			]
		_:
			push_warning("未知的验收演示：%s" % demo_name)
			return []


static func _do(t: float, method: String, args: Array = []) -> Dictionary:
	return {"t": t, "do": "call", "node": DRIVER, "method": method, "args": args}


static func _game(t: float, method: String, args: Array = []) -> Dictionary:
	return {"t": t, "do": "call", "node": "/root/Game", "method": method, "args": args}


class Driver extends Node:
	var _last_scroll: float = 0.0
	var _last_state: StringName = &""
	var _max_step: float = 0.0
	var _since_change: float = 0.0
	var _bad: int = 0
	var _curtain_stuck: bool = false

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS
		process_priority = 500
		Game.state_changed.connect(_on_state)

	func _on_state(s: StringName) -> void:
		_since_change = 0.0
		print("[capture] 状态变为 %s 帧=%d" % [s, Engine.get_process_frames()])

	func _screens() -> Node:
		return get_node("/root/Main/ScreensLayer/Screens")

	func _curtain() -> CanvasItem:
		return get_node("/root/Main/CurtainLayer/Curtain") as CanvasItem

	## 逐帧核对。
	func _process(_delta: float) -> void:
		_since_change += Clock.real_delta
		if _since_change > 0.8 and _curtain().visible and not _curtain_stuck:
			_curtain_stuck = true
			_fail("遮罩超过 0.8 秒没撤")
		var cur: Variant = _screens().get("_current")
		var cname: String = String((cur as Node).name) if cur != null else ""
		var want: String = ""
		if get_tree().paused:
			want = "Pause"
		elif Game.state == &"title":
			want = "Title"
		elif Game.state == &"clear" or Game.state == &"over":
			want = "Result"
		if Game.state != &"boot" and cname != want:
			_fail("界面与状态不一致 state=%s paused=%s 当前屏=%s" % [Game.state, get_tree().paused, cname])
		var drifting: bool = Game.state == &"title" or Game.state == &"gallery"
		if drifting and Game.state == _last_state:
			var step: float = absf(Game.scroll - _last_scroll)
			_max_step = maxf(_max_step, step)
			if step > 2.0:
				_fail("卷动跳变 %.1f -> %.1f" % [_last_scroll, Game.scroll])
		_last_scroll = Game.scroll
		_last_state = Game.state

	func _fail(text: String) -> void:
		_bad += 1
		if _bad <= 8:
			print("[capture] 不符 %s 帧=%d" % [text, Engine.get_process_frames()])

	func _exit_tree() -> void:
		print("[capture] 逐帧核对：不符 %d 帧，卷动单帧最大变化 %.2f" % [_bad, _max_step])

	func _report(text: String, ok: bool) -> void:
		print("[capture] 验收 %s %s" % ["相符" if ok else "不符", text])

	func _summary() -> String:
		var f: Control = get_viewport().gui_get_focus_owner()
		return "状态=%s 暂停=%s 焦点=%s 卷动=%.0f 遮罩=%s 时间倍率=%.2f" % [Game.state, get_tree().paused,
			String(f.name) if f != null else "", Game.scroll, _curtain().visible, Engine.time_scale]

	func note(tag: String) -> void:
		print("[capture] 记录 %s %s（逐帧不符 %d，单帧最大卷动 %.2f）" % [tag, _summary(), _bad, _max_step])

	func expect(state: StringName, paused: bool) -> void:
		_report(_summary(), Game.state == state and get_tree().paused == paused)

	func expect_focus(item: String, tag: String) -> void:
		var f: Control = get_viewport().gui_get_focus_owner()
		var n: String = String(f.name) if f != null else ""
		_report("%s 焦点=%s" % [tag, n], n == item)

	func expect_drawing(on: bool, tag: String) -> void:
		_report("%s 执笔=%s" % [tag, Game.drawing], Game.drawing == on)

	func expect_action(action: StringName, tag: String) -> void:
		_report("%s 动作 %s 按下=%s" % [tag, action, Input.is_action_pressed(action)], Input.is_action_pressed(action))

	func expect_time(tag: String) -> void:
		_report("%s 执笔=%s %s" % [tag, Game.drawing, _summary()],
			not Game.drawing and Engine.time_scale > 0.99 and Clock.slow_amount < 0.01)

	func stats(tag: String) -> void:
		print("[capture] 数值 %s 分=%d 命=%d 墨=%.2f 连击=%d/%d 击破=%d 笔=%d 截弹=%d 坠=%d 用时=%.2f 卷动=%.0f" % [tag,
			Game.score, Game.lives, Game.ink, Game.combo, Game.max_combo, Game.kills, Game.strokes,
			Game.bullets_cut, Game.deaths, Game.stage_time, Game.scroll])

	func expect_reset(tag: String) -> void:
		# 菜单项在按键松开时才触发，等按键松开、换场完成再看。
		for i: int in 8:
			await get_tree().process_frame
		stats(tag)
		var ok: bool = Game.state == &"play" and Game.score == 0 and Game.lives == Game.START_LIVES \
				and Game.ink > 0.999 and Game.combo == 0 and Game.max_combo == 0 and Game.kills == 0 \
				and Game.strokes == 0 and Game.bullets_cut == 0 and Game.deaths == 0 \
				and Game.stage_time < 0.3 and Game.scroll < 20.0 and not Game.drawing
		_report("%s 复位" % tag, ok)

	func dirty() -> void:
		Game.add_score(12345)
		Game.add_combo(27)
		Game.set_lives(1)
		Game.set_ink(0.1)
		Game.kills += 5
		Game.bullets_cut += 9
		Game.deaths += 2

	func big_numbers() -> void:
		Game.add_score(98765430)
		Game.add_combo(999)
		Game.strokes += 999
		Game.kills += 999
		Game.bullets_cut += 9999

	func die() -> void:
		var p: Node = Game.player
		if Game.state == &"play" and p != null:
			Game.god_mode = false
			p.set("invuln", 0.0)
			p.call(&"hit")
			stats("中弹后")

	func lose_focus() -> void:
		Capture.active = false
		get_tree().root.propagate_notification(NOTIFICATION_WM_WINDOW_FOCUS_OUT)
		Capture.active = true

	## 隐藏桌面上能不能拿到焦点；能拿到就顺带试一下切全屏会不会发失焦通知。
	func focus_probe() -> void:
		var w: Window = get_window()
		print("[capture] 记录 窗口有焦点=%s 模式=%d" % [w.has_focus(), w.mode])
		w.focus_exited.connect(func() -> void: print("[capture] 记录 收到失焦"))
		Game.toggle_fullscreen()
		await get_tree().create_timer(0.5, true, false, true).timeout
		print("[capture] 记录 切全屏后 有焦点=%s 模式=%d" % [w.has_focus(), w.mode])

	## 关掉截图标记不再打开，让游戏按正常游玩时的条件处理系统发来的失焦。
	func real_focus(how: String) -> void:
		Capture.active = false
		var w: Window = get_window()
		print("[capture] 记录 %s 前 有焦点=%s 暂停=%s" % [how, w.has_focus(), get_tree().paused])
		match how:
			"minimize":
				w.mode = Window.MODE_MINIMIZED
				await get_tree().create_timer(0.6, true, false, true).timeout
				print("[capture] 记录 最小化中 有焦点=%s 暂停=%s" % [w.has_focus(), get_tree().paused])
				w.mode = Window.MODE_WINDOWED
			"window":
				get_tree().root.gui_embed_subwindows = false
				var other := Window.new()
				other.size = Vector2i(200, 200)
				other.position = w.position + Vector2i(40, 40)
				add_child(other)
				other.grab_focus()
				await get_tree().create_timer(0.6, true, false, true).timeout
				print("[capture] 记录 弹窗中 有焦点=%s 暂停=%s" % [w.has_focus(), get_tree().paused])
				other.queue_free()
			"fullscreen":
				Game.toggle_fullscreen()

	func jump_scroll(to: float) -> void:
		get_node("/root/Main").set("_drift_pos", to)
		_last_state = &""

	func key(code: Key, hold: float = 0.05) -> void:
		for on: bool in [true, false]:
			var e := InputEventKey.new()
			e.keycode = code
			e.physical_keycode = code
			e.pressed = on
			Input.parse_input_event(e)
			if on:
				await get_tree().create_timer(hold, true, false, true).timeout

	## 每两帧按一个键，连按 times 次。
	func burst(codes: Array, times: int) -> void:
		for i: int in times:
			for on: bool in [true, false]:
				var e := InputEventKey.new()
				e.keycode = codes[i % codes.size()]
				e.physical_keycode = e.keycode
				e.pressed = on
				Input.parse_input_event(e)
				await get_tree().process_frame

	func pad(button: JoyButton, hold: float = 0.05) -> void:
		for on: bool in [true, false]:
			var e := InputEventJoypadButton.new()
			e.button_index = button
			e.pressed = on
			e.pressure = 1.0 if on else 0.0
			Input.parse_input_event(e)
			if on:
				await get_tree().create_timer(hold, true, false, true).timeout

	func axis(which: JoyAxis, value: float) -> void:
		var e := InputEventJoypadMotion.new()
		e.axis = which
		e.axis_value = value
		Input.parse_input_event(e)

	func stick(which: JoyAxis, values: Array) -> void:
		for v: float in values:
			axis(which, v)
			await get_tree().process_frame
