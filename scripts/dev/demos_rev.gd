extends RefCounted
## 审查用的复现脚本（--demo=rev:<名字>）。挂一个记录节点，按顺序操作并打印关键数值，结果看日志里的 [rev] 行。


class Rec:
	extends Node

	var which: String = ""
	## 逐帧发给游戏的鼠标事件：每帧发 per_frame 个，模拟高回报率鼠标。
	var _mouse_from: Vector2
	var _mouse_to: Vector2
	var _mouse_dur: float = 0.0
	var _mouse_t: float = -1.0
	var _per_frame: int = 1

	func _ready() -> void:
		process_mode = Node.PROCESS_MODE_ALWAYS
		process_priority = -950
		_run.call_deferred()

	func note(s: String) -> void:
		print("[rev] t=%.2f frame=%d %s" % [Clock.real_time, Engine.get_process_frames(), s])

	func wait(sec: float) -> void:
		var until: float = Clock.real_time + sec
		while Clock.real_time < until:
			await get_tree().process_frame

	func frames(n: int) -> void:
		for i: int in range(n):
			await get_tree().process_frame

	func stage_until(sec: float) -> void:
		while Game.state == &"play" and Game.stage_time < sec:
			await get_tree().process_frame

	func brief(tag: String) -> void:
		var st: Node2D = Game.stage
		var s: String = "%s | state=%s paused=%s ts=%.4f stage_t=%.3f score=%d lives=%d deaths=%d ink=%.4f combo=%d strokes=%d drawing=%s slow=%.2f" % [
			tag, Game.state, get_tree().paused, Engine.time_scale, Game.stage_time, Game.score, Game.lives, Game.deaths, Game.ink, Game.combo, Game.strokes, Game.drawing, Clock.slow_amount]
		if st != null:
			s += " enemies=%d bullets=%d player=%s alive=%s brush=%s" % [st.enemies.size(), st.bullets.count, st.player.position.round(), st.player.alive, st.brush.active]
		note(s)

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

	func key(code: Key, pressed: bool) -> void:
		var ev := InputEventKey.new()
		ev.keycode = code
		ev.physical_keycode = code
		ev.pressed = pressed
		Input.parse_input_event(ev)

	func _run() -> void:
		while Game.state != &"play":
			await get_tree().process_frame
		await call(StringName("t_" + which))
		note("完")
		Capture._quit_at = 0.0

	# ------------------------------------------------ 各项

	## 战斗中打开暂停菜单，看战场是不是真的停住。
	func t_pause() -> void:
		Game.god_mode = false
		await stage_until(15.5)
		brief("暂停前")
		Game.set_paused(true)
		for i: int in range(8):
			var e: Node2D = Game.stage.enemies[0] if not Game.stage.enemies.is_empty() else null
			brief("暂停中 第%d次 首敌=%s 首弹=%s" % [i, e.position if e != null else null, Game.stage.bullets.pos[0]])
			if i == 1 or i == 4 or i == 7:
				Capture._shoot("shot_pause_%d" % i)
			await wait(0.5)
		var guard: int = 0
		while Game.state == &"play" and guard < 60:
			await wait(1.0)
			guard += 1
			if guard % 5 == 0:
				brief("暂停中 +%d秒" % guard)
		brief("暂停结束时")

	## 暂停菜单里点「重新开始」后，鼠标事件是不是又被合并成每帧一个。
	func t_restart_input() -> void:
		await wait(1.0)
		note("第一局 use_accumulated_input=%s" % Input.use_accumulated_input)
		for i: int in range(3):
			Game.set_paused(true)
			await wait(0.3)
			Game.start_run()
			await wait(1.0)
			note("重开第%d次 use_accumulated_input=%s" % [i + 1, Input.use_accumulated_input])
		Game.to_title()
		await wait(0.5)
		note("回标题 use_accumulated_input=%s" % Input.use_accumulated_input)
		Game.start_run()
		await wait(1.0)
		note("从标题开局 use_accumulated_input=%s" % Input.use_accumulated_input)

	## 同一条线、同样的手速，只改鼠标每帧送来的事件数，看记下的笔速。
	func t_speed() -> void:
		Game.god_mode = true
		await wait(1.5)
		for n: int in [1, 4, 16]:
			Game.set_ink(1.0)
			var from := Vector2(150, 500 + 60 * n / 4)
			var to := Vector2(750, 500 + 60 * n / 4)
			var dur: float = 1.5
			motion(from, false)
			button(from, true)
			var t0: float = Clock.real_time
			var shot: bool = false
			while true:
				await get_tree().process_frame
				var u: float = (Clock.real_time - t0) / dur
				if u >= 0.9:
					break
				var du: float = Clock.real_delta / dur
				for k: int in range(n):
					motion(from.lerp(to, u + du * float(k + 1) / float(n)), true)
				if u > 0.8 and not shot:
					shot = true
					var s: Object = Game.stage.brush._stroke
					if s != null:
						var sum: float = 0.0
						for v: float in s.speeds:
							sum += v
						s.refresh()
						note("每帧%d个事件：真实笔速=%.0f 记下的平均笔速=%.0f 点数=%d 末端半宽=%.1f" % [n, 600.0 / dur, sum / float(s.speeds.size() - 1), s.pts.size(), s._width[s._width.size() - 6]])
					Capture._shoot("shot_speed_%02d" % n)
			button(to, false)
			await wait(2.2)

	## 画一条到墨尽，看墨量有没有变负、有没有卡在一点点墨上不收笔。
	func t_ink() -> void:
		Game.god_mode = true
		await wait(1.5)
		var lowest: float = 1.0
		var stuck: int = 0
		for i: int in range(40):
			Game.set_ink(0.24 + 0.0007 * i)
			motion(Vector2(100, 400), false)
			button(Vector2(100, 400), true)
			await frames(2)
			var k: int = 0
			while Game.drawing and k < 200:
				k += 1
				motion(Vector2(100.0 + fmod(k * 13.0, 700.0), 400.0 + (k / 54) * 40.0), true)
				lowest = minf(lowest, Game.ink)
				if Game.ink < 0.0005 and Game.drawing:
					stuck += 1
				await get_tree().process_frame
			button(Vector2(100, 400), false)
			await frames(3)
		note("最低墨量=%.7f 墨尽后仍在画的帧数=%d" % [lowest, stuck])

	## 通关、失败、暂停重开各走很多遍，看新的一局头几帧的状态。
	func t_restart_loop() -> void:
		Game.god_mode = false
		var bad: int = 0
		for i: int in range(120):
			var st: Node2D = Game.stage
			var mode: int = i % 4
			if mode == 0:
				# 打完：时间线走到头，场上清空。
				st._event_i = st._events.size()
				for e: Node in st.enemies:
					e.leave()
				var g: int = 0
				while Game.state == &"play" and g < 1000:
					g += 1
					await get_tree().process_frame
			elif mode == 1:
				# 最后一架坠毁。
				Game.set_lives(0)
				st.player.hit()
				var g2: int = 0
				while Game.state == &"play" and g2 < 1000:
					g2 += 1
					await get_tree().process_frame
			elif mode == 2:
				# 最后一架坠毁后 1.6 秒的空档里暂停、重开。
				Game.set_lives(0)
				st.player.hit()
				await wait(0.8 + randf() * 0.79)
				if Game.state == &"play":
					Game.set_paused(true)
					await frames(3)
			else:
				await wait(0.3)
				Game.set_paused(true)
				await frames(2)
			var before: StringName = Game.state
			Game.start_run()
			await frames(1 + i % 3)
			if Game.state != &"play" or Game.lives != Game.START_LIVES or Game.deaths != 0 or Game.score != 0 or get_tree().paused or Game.stage == null or Game.player == null or Game.stage == st:
				bad += 1
				brief("异常 mode=%d before=%s" % [mode, before])
			await wait(0.2)
			if Game.state != &"play" or Game.deaths != 0 or absf(Engine.time_scale - 1.0) > 0.01:
				bad += 1
				brief("异常(0.2s) mode=%d before=%s" % [mode, before])
				if Game.state != &"play":
					Game.start_run()
					await frames(2)
		note("共 120 次，异常 %d 次" % bad)

	## 整局数节点，看有没有越积越多。
	func t_nodes() -> void:
		Game.god_mode = true
		var peak: int = 0
		var next: float = 5.0
		note("开局 节点=%d 对象=%d" % [get_tree().get_node_count(), Performance.get_monitor(Performance.OBJECT_COUNT)])
		while Game.state == &"play":
			peak = maxi(peak, get_tree().get_node_count())
			if Game.stage_time >= next:
				note("stage_t=%.0f 节点=%d 对象=%d 特效节点=%d/%d/%d 笔画节点=%d" % [next, get_tree().get_node_count(), Performance.get_monitor(Performance.OBJECT_COUNT),
					Game.stage.fx_ground.get_child_count(), Game.stage.fx_low.get_child_count(), Game.stage.fx_top.get_child_count(), Game.stage.brush._strokes_root.get_child_count()])
				next += 5.0
			if randi() % 40 == 0 and not Game.drawing:
				Game.set_ink(1.0)
				var y: float = randf_range(200.0, 700.0)
				_sweep(Vector2(120, y), Vector2(780, y + 40.0), 0.3)
			await get_tree().process_frame
		await wait(3.0)
		brief("结束")
		note("峰值节点=%d 结束后节点=%d 对象=%d" % [peak, get_tree().get_node_count(), Performance.get_monitor(Performance.OBJECT_COUNT)])
		Game.to_title()
		await wait(1.0)
		note("回标题 节点=%d 对象=%d" % [get_tree().get_node_count(), Performance.get_monitor(Performance.OBJECT_COUNT)])

	func _sweep(a: Vector2, b: Vector2, dur: float) -> void:
		motion(a, false)
		button(a, true)
		var t0: float = Clock.real_time
		while Clock.real_time - t0 < dur:
			await get_tree().process_frame
			if Game.stage == null:
				return
			motion(a.lerp(b, clampf((Clock.real_time - t0) / dur, 0.0, 1.0)), true)
		button(b, false)

	## 不同帧率下同一段站位的结果。
	func t_fps() -> void:
		Game.god_mode = true
		var offscreen: int = 0
		var killed: int = 0
		var seen: Dictionary = {}
		var dir: float = 1.0
		while Game.state == &"play":
			for e: Node2D in Game.stage.enemies:
				seen[e.get_instance_id()] = e.position
			var k: int = Game.kills
			await get_tree().process_frame
			if Game.stage == null:
				break
			if Game.kills > k:
				killed += Game.kills - k
				for id: int in seen.keys():
					var o: Object = instance_from_id(id)
					if o == null or o.is_queued_for_deletion():
						var p: Vector2 = seen[id]
						if p.y < 0.0 and p.y > -65.0:
							offscreen += 1
							note("画面外击破 stage_t=%.2f 位置=%s" % [Game.stage_time, p.round()])
						seen.erase(id)
			# 左右来回走，按真实时间换向。
			var want: float = 1.0 if int(Clock.real_time / 0.9) % 2 == 0 else -1.0
			if want != dir:
				dir = want
				Input.action_release(&"move_left" if dir > 0.0 else &"move_right")
				Input.action_press(&"move_right" if dir > 0.0 else &"move_left")
		note("击破=%d 其中在画面上沿之外就被打掉=%d 得分=%d 最大连击=%d 用时=%.2f" % [Game.kills, offscreen, Game.score, Game.max_combo, Game.stage_time])

	## 自机以全速横穿一颗静止不动的敌弹，看会不会穿过去。
	func t_tunnel() -> void:
		await wait(1.5)
		var st: Node2D = Game.stage
		st._events.clear()
		var hits: int = 0
		for i: int in range(60):
			for e: Node in st.enemies:
				e.leave()
			st.bullets.clear_all()
			st.player.invuln = 0.0
			st.player.alive = true
			st.player.entering = 0.0
			Game.set_lives(3)
			st._end_timer = 99.0
			var x0: float = 300.0 + randf() * 14.0
			st.player.position = Vector2(x0, 800)
			st.bullets.fire(Vector2(400, 800), 0.0, 0.0, 1, Color.WHITE)
			Input.action_press(&"move_right")
			var d0: int = Game.deaths
			while st.player.alive and st.player.position.x < 460.0:
				await get_tree().process_frame
			Input.action_release(&"move_right")
			if Game.deaths > d0:
				hits += 1
				st.player._respawn = -1.0
				st.player._set_visible(true)
			await frames(2)
		note("正面撞上静止敌弹 60 次，判中 %d 次" % hits)

	## 按住不动：慢镜能不能不花墨一直续。
	func t_hold() -> void:
		Game.god_mode = true
		await wait(1.5)
		brief("开始")
		var slow: float = 0.0
		var total: float = 0.0
		for i: int in range(5):
			motion(Vector2(450, 300), false)
			button(Vector2(450, 300), true)
			var t0: float = Clock.real_time
			while Clock.real_time - t0 < 3.3:
				await get_tree().process_frame
				total += Clock.real_delta
				if Clock.slow_amount > 0.9:
					slow += Clock.real_delta
			button(Vector2(450, 300), false)
			await frames(2)
		brief("按住不动 5 次后")
		note("真实 %.1f 秒里有 %.1f 秒是慢镜" % [total, slow])

	## 反复截弹、让墨矢追击一碰就碎的敌机，专测墨矢目标被释放后的处理。
	func t_darts() -> void:
		Game.god_mode = true
		await wait(1.2)
		var st: Node2D = Game.stage
		st._events.clear()
		var t0: float = Clock.real_time
		var stale: int = 0
		var shots: int = 0
		var next: float = 0.0
		while Clock.real_time - t0 < 240.0:
			st._end_timer = 99.0
			# 统计：这一帧开始时，名单里最后一支墨矢的目标是不是已经被释放。
			var n: int = st.brush._dart_target.size()
			if n > 0 and not is_instance_valid(st.brush._dart_target[n - 1]) and st.brush._dart_target[n - 1] != null:
				stale += 1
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
				shots += 12
			if Engine.get_process_frames() % 1200 == 0:
				note("进行中 墨矢=%d 击破=%d 末位目标已释放的帧数=%d" % [shots, Game.kills, stale])
			await get_tree().process_frame
		note("共放墨矢 %d 支，击破 %d，末位目标已释放的帧数=%d" % [shots, Game.kills, stale])

	## 用真实按键走「Esc → 下 → 回车」重开，看旧战场会不会在新的一局里多走一帧。
	func t_restart_key() -> void:
		Game.god_mode = false
		var extra: int = 0
		for i: int in range(60):
			await wait(0.4 + randf() * 0.1)
			var old: Node2D = Game.stage
			var evs: Array = [KEY_ESCAPE, KEY_DOWN, KEY_ENTER]
			for k: Key in evs:
				key(k, true)
				await frames(2)
				key(k, false)
				if k == KEY_ENTER:
					break
				await frames(4)
			var g: int = 0
			while Game.stage == old and g < 30:
				g += 1
				await get_tree().process_frame
			if Game.stage == old:
				brief("没有重开成功")
				Game.set_paused(false)
				continue
			# process_frame 在各节点处理之前发出，此刻旧战场若还没删，这一帧就会再走一次。
			if is_instance_valid(old) and old.is_inside_tree():
				extra += 1
		note("按键重开 60 次，旧战场在新局里多走一帧的有 %d 次" % extra)

	## 坠机结算之后，场上剩下的敌机还在不在开火。
	func t_over_after() -> void:
		Game.god_mode = true
		await stage_until(52.5)
		Game.god_mode = false
		Game.set_lives(0)
		Game.stage.player.hit()
		while Game.state == &"play":
			await get_tree().process_frame
		for i: int in range(9):
			brief("结算后 %.1f 秒" % (i * 1.0))
			Capture._shoot("shot_over_%d" % i)
			await wait(1.0)

	## 在画面上沿之外被打掉的敌机，逐只记下位置。
	func t_offscreen() -> void:
		Game.god_mode = true
		var seen: Dictionary = {}
		var total: int = 0
		var off: int = 0
		while Game.state == &"play":
			for e: Node2D in Game.stage.enemies:
				seen[e.get_instance_id()] = [e.position, e.max_hp, e]
			await get_tree().process_frame
			if Game.stage == null:
				break
			for id: int in seen.keys():
				var o: Object = instance_from_id(id)
				if o == null or o.is_queued_for_deletion():
					var p: Vector2 = seen[id][0]
					if p.x > -40.0 and p.x < 940.0 and p.y > -65.0:
						total += 1
						if p.y < 0.0 and p.y > -65.0:
							off += 1
							note("画面外击破 stage_t=%.2f 位置=%s 血量=%.0f" % [Game.stage_time, p.round(), seen[id][1]])
					seen.erase(id)
			# 对着场上最靠下的敌机站位，是玩家最自然的打法。
			var best: Node2D = null
			for e: Node2D in Game.stage.enemies:
				if e.alive and e.position.y > 0.0 and (best == null or e.position.y > best.position.y):
					best = e
			Input.action_release(&"move_left")
			Input.action_release(&"move_right")
			if best != null:
				var dx: float = best.position.x - Game.stage.player.position.x
				if absf(dx) > 8.0:
					Input.action_press(&"move_right" if dx > 0.0 else &"move_left")
		note("共击破 %d，其中在上沿之外 %d" % [total, off])

	## 第一次爆炸、第一次斩击时有没有现编着色器管线、有没有卡顿（要用显卡跑）。
	func t_pipeline() -> void:
		Game.god_mode = true
		var st: Node2D = Game.stage
		st._events.clear()
		await wait(2.0)
		var acts: Array = [["静置", ""], ["小爆炸1", &"s"], ["小爆炸2", &"s"], ["中爆炸1", &"m"], ["中爆炸2", &"m"], ["大爆炸1", &"l"], ["大爆炸2", &"l"], ["斩击1", "slash"], ["斩击2", "slash"], ["画笔1", "stroke"], ["画笔2", "stroke"]]
		for a: Array in acts:
			st._end_timer = 99.0
			var c0: Array = _pipes()
			if a[1] is StringName:
				Fx.explode(Vector2(450, 500), a[1])
			elif a[1] == "slash":
				Fx.slash_hit(Vector2(450, 500), Vector2.RIGHT, 1.0)
			elif a[1] == "stroke":
				_sweep(Vector2(200, 600), Vector2(700, 560), 0.3)
			var worst: float = 0.0
			var last: int = Time.get_ticks_usec()
			for i: int in range(40):
				await get_tree().process_frame
				var now: int = Time.get_ticks_usec()
				worst = maxf(worst, float(now - last) / 1000.0)
				last = now
			var c1: Array = _pipes()
			note("%s 最慢一帧=%.1fms 新编管线(画布/网格/表面/绘制/特化)=%s" % [a[0], worst, [c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2], c1[3] - c0[3], c1[4] - c0[4]]])
			await wait(1.5)

	func _pipes() -> Array:
		return [
			RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_CANVAS),
			RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_MESH),
			RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_SURFACE),
			RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_DRAW),
			RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_PIPELINE_COMPILATIONS_SPECIALIZATION),
		]

	## 执笔时按暂停再继续：暂停这段时间有没有算进这一笔、墨和倍率对不对。
	func t_pause_draw() -> void:
		Game.god_mode = true
		await stage_until(15.0)
		motion(Vector2(150, 600), false)
		button(Vector2(150, 600), true)
		for i: int in range(20):
			await get_tree().process_frame
			motion(Vector2(150.0 + 12.0 * i, 600), true)
		brief("暂停前")
		Game.set_paused(true)
		await wait(0.5)
		button(Vector2(500, 600), false)
		await wait(0.5)
		brief("暂停1秒(中途松开鼠标)")
		await wait(3.0)
		brief("暂停4秒")
		Game.set_paused(false)
		await frames(2)
		brief("继续后2帧")
		await wait(1.0)
		brief("继续后1秒")


static func get_demo(demo_name: String) -> Array:
	var rec := Rec.new()
	rec.name = "RevRec"
	rec.which = demo_name
	(Engine.get_main_loop() as SceneTree).root.add_child.call_deferred(rec)
	return []
