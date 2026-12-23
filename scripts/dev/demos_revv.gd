extends RefCounted
## 复核审查清单用的复现脚本（--demo=revv:<名字>）。打印 [revv] 开头的行。


class Rec:
	extends Node

	var which: String = ""

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS
		process_priority = -950
		_run.call_deferred()

	func note(s: String) -> void:
		print("[revv] t=%.2f frame=%d %s" % [Clock.real_time, Engine.get_process_frames(), s])

	func wait(sec: float) -> void:
		var until: float = Clock.real_time + sec
		while Clock.real_time < until:
			await get_tree().process_frame

	func frames(n: int) -> void:
		for i: int in range(n):
			await get_tree().process_frame

	func to_window(p: Vector2) -> Vector2:
		var ref: CanvasItem = Game.stage
		return ref.get_viewport().get_final_transform() * (ref.get_global_transform_with_canvas() * p)

	func motion(p: Vector2, down: bool) -> void:
		var m := InputEventMouseMotion.new()
		m.position = to_window(p)
		m.global_position = m.position
		m.button_mask = MOUSE_BUTTON_MASK_LEFT if down else 0
		Input.parse_input_event(m)

	func button(p: Vector2, pressed: bool) -> void:
		var b := InputEventMouseButton.new()
		b.button_index = MOUSE_BUTTON_LEFT
		b.pressed = pressed
		b.position = to_window(p)
		b.global_position = b.position
		Input.parse_input_event(b)

	func snap() -> String:
		var st: Node2D = Game.stage
		var e0: Variant = st.enemies[0].position if not st.enemies.is_empty() else null
		return "state=%s paused=%s ts=%.3f stage_t=%.3f 残机=%d 活着=%s 敌机=%d 首敌=%s 敌弹=%d 首弹=%s 墨=%.4f 执笔=%s 笔数=%d" % [
			Game.state, get_tree().paused, Engine.time_scale, Game.stage_time, Game.lives, st.player.alive, st.enemies.size(), e0,
			st.bullets.count, st.bullets.pos[0], Game.ink, st.brush.active, Game.strokes]

	func _run() -> void:
		while Game.state != &"play":
			await get_tree().process_frame
		await call(StringName("t_" + which))
		note("完")
		Capture._quit_at = 0.0

	## 第 15.5 秒暂停 10 秒，前后各记一次。随后继续，看战场接着走。
	func t_pause() -> void:
		Game.god_mode = true
		while Game.stage_time < 15.5:
			await get_tree().process_frame
		Game.god_mode = false
		Game.set_paused(true)
		await frames(2)
		note("暂停 " + snap())
		await wait(10.0)
		note("10秒后 " + snap())
		Game.set_paused(false)
		await wait(0.5)
		note("继续0.5秒 " + snap())

	## 最后一架坠毁后马上暂停，看结算会不会在暂停中弹出来。
	func t_pause_out() -> void:
		await wait(3.0)
		Game.set_lives(0)
		Game.stage.player.hit()
		await wait(0.3)
		Game.set_paused(true)
		await wait(3.0)
		note("坠毁后暂停3秒 " + snap())

	## 动过鼠标之后重开、回标题、进陈列室，看有没有脚本报错，输入设置和引用对不对。
	func t_restart() -> void:
		for i: int in range(6):
			await wait(0.6)
			motion(Vector2(400, 500), false)
			await frames(2)
			var drawing: bool = i % 2 == 1
			if drawing:
				await wait(0.8)
				button(Vector2(300, 500), true)
				await frames(3)
				motion(Vector2(500, 520), true)
				await frames(3)
			var old: Node2D = Game.stage
			var was: bool = old.brush.active
			Game.set_paused(true)
			await frames(3)
			Game.start_run()
			var synced: bool = is_instance_valid(old) and old.is_inside_tree()
			await frames(2)
			note("重开%d 执笔中=%s 旧战场仍在树上=%s 合并输入=%s stage有效=%s player有效=%s 画=%s ts=%.2f" % [
				i, was, synced, Input.use_accumulated_input, Game.stage != null and Game.stage != old, Game.player != null, Game.drawing, Engine.time_scale])
			button(Vector2(500, 520), false)
		motion(Vector2(400, 500), false)
		await frames(3)
		Game.to_title()
		await frames(3)
		note("回标题 stage=%s player=%s" % [Game.stage, Game.player])
		Game.start_run()
		await wait(1.0)
		motion(Vector2(400, 500), false)
		await frames(3)
		Game.open_gallery()
		await wait(1.0)
		note("进陈列室 stage=%s Fx可用=%s" % [Game.stage, Fx._active()])
		Game.start_run()
		await wait(0.5)
		note("回战斗 Fx可用=%s 合并输入=%s" % [Fx._active(), Input.use_accumulated_input])

	## 两支墨矢追同一只敌机，先到的把它打掉，看另一支的处理。数一数补位后目标是否正确。
	func t_darts() -> void:
		Game.god_mode = true
		await wait(1.2)
		var st: Node2D = Game.stage
		st._events.clear()
		var next: float = 0.0
		var t0: float = Clock.real_time
		var peak: int = 0
		while Clock.real_time - t0 < 30.0:
			st._end_timer = 99.0
			if Clock.real_time >= next:
				next = Clock.real_time + 0.12
				for k: int in range(3):
					var e: Node2D = st.spawn_enemy(&"hornet")
					e.setup(randf_range(100.0, 800.0))
					e.position.y = randf_range(80.0, 500.0)
				var cut: Array = []
				for k: int in range(12):
					cut.append(Vector2(randf_range(60.0, 840.0), randf_range(100.0, 900.0)))
					cut.append(Color.WHITE)
				st.brush._catch(cut)
			peak = maxi(peak, st.brush._dart_pos.size())
			await get_tree().process_frame
		note("击破=%d 墨矢峰值=%d 数组长度一致=%s" % [Game.kills, peak, st.brush._dart_pos.size() == st.brush._dart_target.size()])

	## 失败结算后，数敌弹。
	func t_over() -> void:
		Game.god_mode = true
		while Game.stage_time < 52.5:
			await get_tree().process_frame
		Game.god_mode = false
		Game.set_lives(0)
		Game.stage.player.hit()
		while Game.state == &"play":
			await get_tree().process_frame
		for i: int in range(5):
			note("结算后%d秒 敌机=%d 敌弹=%d" % [i * 2, Game.stage.enemies.size(), Game.stage.bullets.count])
			await wait(2.0)

	## 同样的真实笔速，改每帧事件数；step 大于 1 表示每隔几帧才来一个事件。
	func t_speed() -> void:
		Game.god_mode = true
		await wait(1.5)
		for v: float in [150.0, 260.0, 400.0, 900.0]:
			for mode: int in [1, 4, 16, -2]:
				Game.set_ink(1.0)
				var from := Vector2(100, 500)
				button(from, false)
				motion(from, false)
				button(from, true)
				await frames(2)
				var x: float = from.x
				var acc: int = 0
				for f: int in range(70):
					var dx: float = v / 60.0
					if x + dx > 850.0:
						break
					if mode > 0:
						for k: int in range(mode):
							motion(Vector2(x + dx * float(k + 1) / float(mode), 500), true)
					else:
						acc += 1
						if acc % 2 == 0:
							motion(Vector2(x + dx, 500), true)
					x += dx
					await get_tree().process_frame
				var s: Object = Game.stage.brush._stroke
				var sum: float = 0.0
				for q: float in s.speeds:
					sum += q
				note("真实笔速=%.0f 事件=%s 记下=%.0f" % [v, ("每帧%d个" % mode) if mode > 0 else "每2帧1个", sum / maxf(1.0, float(s.speeds.size() - 1))])
				button(Vector2(x, 500), false)
				await wait(0.3)


static func get_demo(demo_name: String) -> Array:
	var rec := Rec.new()
	rec.name = "RevvRec"
	rec.which = demo_name
	(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(rec)
	return []
