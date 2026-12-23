class_name BridgeRaid
extends RefCounted

## 第一幕标志性机制 · 断桥救援与吞桥兽（移植自 src/game/bridge-raid.ts + src/art/rescue-bridge.ts）
## - 吞桥兽俯冲砸断旧桥 -> 玩家一笔连接两岸金灯搭起墨桥
## - 三名桥工沿玩家画出的桥面曲线过桥，吞桥兽红线金圈瞄准桥工发射火球与紫弹扇
## - 玩家可横划留墨墙挡火球，或按住笔接住火球（「接住了！」）松手展翼回击击退吞桥兽
## - 漏接火球导致桥工失足时，可用一笔连起桥工手灯与右岸绳头把人拽回桥面

const LEFT_BANK := 235.0
const RIGHT_BANK := 665.0
const DECK_Y := 760.0
const BREAK_TIME := 0.36
const BUILD_TIME := 0.85
const CROSS_TIME := 11.5
const WINDUP_TIME := 1.25
const FLIGHT_TIME := 1.75

var active := false
var done := false
var elapsed := 0.0
var resolved := -1.0 # < 0: waiting for bridge, >= 0: bridge built & crossing
var leaving := 0.0

var waiting: bool:
	get: return active and not done and resolved < 0.0 and leaving <= 0.0

var construction: float:
	get: return clampf(resolved / BUILD_TIME, 0.0, 1.0) if resolved >= 0.0 else 0.0

var crossing: float:
	get: return clampf((resolved - BUILD_TIME) / CROSS_TIME, 0.0, 1.0) if resolved >= BUILD_TIME else 0.0

var bridge_path: PackedVector2Array = PackedVector2Array()
var left_lit := false
var right_lit := false
var hint_text := ""
var rescued_count := 0
var riposte_count := 0

# Devourer entity reference in Stage1Slice
var beast: Dictionary = {}
var exposed_until := 0.0
var recoil := 0.0
var dive := 0.0
var _broke_bridge := false
var _splashed := false
var _called_cross := false
var _roared := false

# Workers: {index, progress, landed, slipping, slip_t, lost, saved_by_line}
var workers: Array[Dictionary] = []
var lifeline_active := false
var lifeline_worker := -1
var lifeline_from := Vector2.ZERO
var lifeline_to := Vector2(RIGHT_BANK + 28.0, DECK_Y - 12.0)

# Active fireball attack
var attack: Dictionary = {} # {active, windup, elapsed, target_worker, target_pos, launch_pos, bullet, caught, ward}
var _next_attack_t := 999.0
var _next_fan_t := 999.0
var _attack_seq := 0

# Winged riposte fireball flying back to Devourer
var rebound: Dictionary = {} # {active, pos, from, target, age, dur}

var _audio: AudioDirector
var _bullets: BulletPool
var _fluid: FluidSim
var _say_cb: Callable


func start(enemies: Array[Dictionary], bullets: BulletPool, fluid: FluidSim, audio: AudioDirector, say_cb: Callable) -> void:
	_audio = audio
	_bullets = bullets
	_fluid = fluid
	_say_cb = say_cb

	active = true
	done = false
	elapsed = 0.0
	resolved = -1.0
	leaving = 0.0
	bridge_path.clear()
	left_lit = false
	right_lit = false
	rescued_count = 0
	riposte_count = 0
	exposed_until = 0.0
	recoil = 0.0
	dive = 0.0
	_broke_bridge = false
	_splashed = false
	_called_cross = false
	_roared = false
	lifeline_active = false
	lifeline_worker = -1
	attack = {}
	rebound = {}
	_next_attack_t = 999.0
	_next_fan_t = 999.0
	_attack_seq = 0

	workers.clear()
	for i in range(3):
		workers.append({
			"idx": i,
			"landed": false,
			"slipping": false,
			"slip_t": 0.0,
			"lost": false,
			"x": LEFT_BANK - 48.0 - i * 32.0,
			"y": DECK_Y,
		})

	fluid.clear()
	beast = {
		"id": "devourer",
		"sprite": "b_devourer",
		"name": "吞桥兽",
		"pos": Vector2(450.0, -180.0),
		"hp": 900.0,
		"max_hp": 900.0,
		"radius": 115.0,
		"boss": true,
		"decorative": true,
		"dead": false,
		"hit_flash": 0.0,
		"score": 30000,
		"alpha": 0.6,
		"jaw_off": 126.0,
		"paw_l": Vector2(-150.0, 72.0),
		"paw_r": Vector2(150.0, 72.0),
		"eye_glow": 1.0,
	}
	enemies.append(beast)
	hint_text = "三人困在左岸：按住左键或 C，一笔连起两盏金灯"
	_audio.play_music("raid", 0.7)
	_audio.play_voice("xiaoman-bridge", 2.4)
	_say_cb.call("小满", "桥断了！先一笔把两岸灯连起来！", 2.6)


func inspect_brush(pts: PackedVector2Array) -> void:
	if not active or done:
		return
	if waiting:
		left_lit = false
		right_lit = false
		for p in pts:
			if p.distance_to(Vector2(LEFT_BANK, DECK_Y)) <= 70.0:
				left_lit = true
			if p.distance_to(Vector2(RIGHT_BANK, DECK_Y)) <= 70.0:
				right_lit = true
		if left_lit and right_lit:
			hint_text = "两灯都亮了！松手铺桥"
		elif left_lit:
			hint_text = "左岸亮了，继续拖到右岸灯"
		elif right_lit:
			hint_text = "右岸亮了，继续拖到左岸灯"
		else:
			hint_text = "从一盏灯起笔，拉到对岸再松手"
		return

	if lifeline_active:
		var hit_w := false
		var hit_r := false
		for p in pts:
			if p.distance_to(lifeline_from) <= 58.0:
				hit_w = true
			if p.distance_to(lifeline_to) <= 58.0:
				hit_r = true
		if hit_w and hit_r:
			hint_text = "套住了！松手把桥工拉回桥面"
		else:
			hint_text = "一笔连起失足桥工的手灯和右岸绳头！"
		return

	# Check fireball intercept / catch preview while holding brush
	if not attack.is_empty() and attack.get("active", false):
		var b: Dictionary = attack.get("bullet", {})
		if not b.is_empty() and not b["dead"]:
			if BulletPool._segment_polyline_dist(b["pos"], pts) <= 44.0:
				b["caught"] = true
				attack["caught"] = true
				hint_text = "接住了！松手展翼回击吞桥兽"
				return
		# Crossing the aim trajectory line previews wall/catch
		if pts.size() >= 2:
			var a0: Vector2 = attack["launch_pos"]
			var a1: Vector2 = attack["target_pos"]
			if _polyline_crosses_segment(pts, a0, a1):
				attack["ward"] = "shield"
				hint_text = "已划过火线：松手留墨墙，或等火球落入笔锋接住回击"


func try_build_bridge(pts: PackedVector2Array) -> bool:
	var li := -1
	var ri := -1
	for i in range(pts.size()):
		if li < 0 and pts[i].distance_to(Vector2(LEFT_BANK, DECK_Y)) <= 72.0:
			li = i
		if ri < 0 and pts[i].distance_to(Vector2(RIGHT_BANK, DECK_Y)) <= 72.0:
			ri = i
	if li < 0 or ri < 0:
		_audio.play_sfx("counter_fail", -2.0)
		hint_text = "只点亮一岸，请一笔连过两盏灯"
		return false

	# Conform bridge deck to player's actual stroke between LEFT_BANK and RIGHT_BANK
	var built := PackedVector2Array()
	built.append(Vector2(LEFT_BANK, DECK_Y))
	var step := 1 if li < ri else -1
	var idx := li
	var last_x := LEFT_BANK
	while true:
		var pt := pts[idx]
		if pt.x > last_x + 8.0 and pt.x < RIGHT_BANK - 8.0:
			var limit := minf(74.0, minf((pt.x - LEFT_BANK) * 0.6, (RIGHT_BANK - pt.x) * 0.6))
			built.append(Vector2(pt.x, DECK_Y + clampf(pt.y - DECK_Y, -limit, limit)))
			last_x = pt.x
		if idx == ri:
			break
		idx += step
	built.append(Vector2(RIGHT_BANK, DECK_Y))
	bridge_path = built

	resolved = 0.0
	left_lit = true
	right_lit = true
	beast["decorative"] = false
	_next_attack_t = elapsed + BUILD_TIME + 0.65
	_next_fan_t = elapsed + 0.75
	_audio.play_sfx("plank", 0.5)
	_audio.play_sfx("counter_success", 0.0)
	_bullets.spawn_shockwave(Vector2(450.0, DECK_Y), 320.0, 1.0, 0.45)
	if _fluid != null:
		for p in bridge_path:
			_fluid.splat(p, 26.0, Vector2(0.0, -90.0), false, Color(0.06, 0.08, 0.10, 0.55), Color(0.42, 1.45, 1.25, 0.85))
	hint_text = "墨桥成！红线尽头是火球落点，横划拦火或接球回击"
	return true


func assist_build() -> bool:
	if not waiting:
		return false
	var auto_pts := PackedVector2Array([
		Vector2(LEFT_BANK, DECK_Y),
		Vector2(360.0, DECK_Y - 12.0),
		Vector2(450.0, DECK_Y - 18.0),
		Vector2(540.0, DECK_Y - 12.0),
		Vector2(RIGHT_BANK, DECK_Y),
	])
	_say_cb.call("老盾", "抓稳了，我来替你架桥！", 2.0)
	return try_build_bridge(auto_pts)


func try_lifeline(pts: PackedVector2Array) -> bool:
	if not lifeline_active:
		return false
	var hit_w := false
	var hit_r := false
	for p in pts:
		if p.distance_to(lifeline_from) <= 62.0:
			hit_w = true
		if p.distance_to(lifeline_to) <= 62.0:
			hit_r = true
	if not (hit_w and hit_r):
		return false
	var w := workers[lifeline_worker]
	w["slipping"] = false
	w["slip_t"] = 0.0
	lifeline_active = false
	lifeline_worker = -1
	_audio.play_sfx("safe", 0.5)
	_audio.play_sfx("plank", 0.0)
	_bullets.spawn_burst(lifeline_from, 16, 220.0, Color(0.45, 1.85, 1.45), 0.45, 4.5)
	_say_cb.call("桥工", "拉上来了！多谢姑娘！", 1.8)
	hint_text = "已拉回桥面！继续护送过桥"
	return true


func try_release_caught_fireball(pts: PackedVector2Array) -> bool:
	if attack.is_empty() or not attack.get("caught", false):
		return false
	var b: Dictionary = attack.get("bullet", {})
	if b.is_empty() or b["dead"]:
		return false
	b["dead"] = true
	var from_pos: Vector2 = b["pos"]
	attack = {}
	riposte_count += 1
	rebound = {
		"active": true,
		"pos": from_pos,
		"from": from_pos,
		"age": 0.0,
		"dur": 0.48,
	}
	# Winged riposte clears the purple fan too!
	_bullets.clear_enemy_bullets(true, true)
	_audio.play_sfx("counter_success", 1.0)
	_audio.play_sfx("rush", 0.5)
	_audio.trigger_focus_cue("action", 0.5)
	_bullets.spawn_shockwave(from_pos, 320.0, 1.2, 0.45)
	if _fluid != null:
		_fluid.splat(from_pos, 64.0, Vector2(0.0, -520.0), false, Color(0.08, 0.05, 0.04, 0.65), Color(2.2, 1.35, 0.35, 1.0))
	hint_text = "展翼回击！火球反打吞桥兽，紫弹尽散！"
	return true


func update(dt: float, brush_active: bool) -> void:
	if not active or done:
		return

	elapsed += dt

	# Opening strike smashing the old bridge
	if not _broke_bridge and elapsed >= BREAK_TIME:
		_broke_bridge = true
		_audio.play_sfx("bridge_break", 1.0)
		_bullets.spawn_burst(Vector2(320.0, DECK_Y), 18, 220.0, Color(1.6, 0.72, 0.22), 0.42, 4.5)
		_bullets.spawn_burst(Vector2(580.0, DECK_Y), 18, 220.0, Color(1.6, 0.72, 0.22), 0.42, 4.5)
		_bullets.spawn_shockwave(Vector2(450.0, DECK_Y), 260.0, 0.9, 0.4)
	if not _splashed and elapsed >= BREAK_TIME + 0.75 and construction < 0.6:
		_splashed = true
		_audio.play_sfx("water", -3.0)

	if resolved >= 0.0:
		if not _roared and resolved >= 0.35:
			_roared = true
			_audio.play_sfx("roar", 0.0)
		if not _called_cross and resolved >= BUILD_TIME and elapsed >= 2.0:
			_called_cross = true
			_audio.play_voice("xiaoman-cross", 2.0)
			_say_cb.call("小满", "快过桥！我来挡！", 2.1)
		resolved += dt

	# Animate Devourer
	if not beast["dead"]:
		var t := elapsed
		if waiting and not brush_active and t < BREAK_TIME + 0.14:
			dive = smoothstep(0.0, BREAK_TIME, t)
		else:
			dive = maxf(0.0, dive - dt * (2.5 if waiting else 6.5))

		recoil = maxf(0.0, recoil - dt)
		var rec := sin(minf(1.0, (0.6 - recoil) / 0.18) * PI * 0.5) * (recoil / 0.6)
		var emerge := clampf(resolved / 1.1, 0.0, 1.0) if resolved >= 0.0 else 0.0
		var bx := lerpf(450.0 + 58.0 * sin(t * 0.87), 450.0, dive)
		var by := 215.0 + 12.0 * sin(t * 2.4) - 150.0 * pow(maxf(0.0, 1.0 - t), 2.0) - 250.0 * pow(1.0 - emerge, 3.0) - 70.0 * rec - pow(leaving, 2.0) * 260.0
		by = lerpf(by, 465.0, dive)
		beast["pos"] = Vector2(bx, by)
		beast["alpha"] = 0.52 + 0.48 * maxf(emerge, dive)
		var exposed := t < exposed_until
		beast["eye_glow"] = 0.8 + (1.6 if exposed else 0.0) + 1.2 * dive
		beast["jaw_off"] = 124.0 + (52.0 if exposed else 0.0) + 18.0 * rec + 24.0 * dive
		beast["paw_l"] = Vector2(-lerpf(162.0, 132.0, dive), lerpf(70.0 + sin(t * 4.0) * 11.0, 174.0, dive))
		beast["paw_r"] = Vector2(lerpf(162.0, 132.0, dive), lerpf(70.0 + sin(t * 4.0 + PI) * 11.0, 174.0, dive))

	# Update crossing workers
	if resolved >= BUILD_TIME and leaving <= 0.0:
		var cr := crossing
		for w in workers:
			if w["landed"] or w["lost"]:
				continue
			var idx: int = w["idx"]
			if w["slipping"]:
				w["slip_t"] = float(w["slip_t"]) + dt
				lifeline_from = Vector2(w["x"], float(w["y"]) + 42.0)
				if w["slip_t"] >= 4.2:
					w["lost"] = true
					w["slipping"] = false
					lifeline_active = false
					lifeline_worker = -1
					_audio.play_sfx("water", 0.0)
					_say_cb.call("桥工", "抓不住了——我退回左岸！", 2.0)
				continue

			var arr := 0.72 + 0.12 * float(idx)
			var u := clampf((cr - float(idx) * 0.12) / (arr - float(idx) * 0.12), 0.0, 1.0)
			if cr < float(idx) * 0.12:
				w["x"] = LEFT_BANK - 32.0 - float(idx) * 24.0
				w["y"] = DECK_Y
			else:
				var wx := lerpf(LEFT_BANK, RIGHT_BANK + 28.0, u)
				w["x"] = wx
				w["y"] = sample_deck_y(wx)
				if u >= 1.0:
					w["landed"] = true
					rescued_count += 1
					_audio.play_sfx("safe", 0.5)
					_bullets.spawn_burst(Vector2(RIGHT_BANK + 24.0, DECK_Y - 12.0), 12, 160.0, Color(0.55, 2.0, 1.45), 0.4, 4.0)

		# Launch fireball attacks at crossing workers
		if elapsed >= _next_attack_t and attack.is_empty() and not beast["dead"] and not lifeline_active:
			var target_w := _pick_crossing_worker()
			if target_w >= 0:
				_attack_seq += 1
				var w_data := workers[target_w]
				var aim_x := clampf(float(w_data["x"]) + 65.0, LEFT_BANK + 55.0, RIGHT_BANK - 45.0)
				var aim_pos := Vector2(aim_x, sample_deck_y(aim_x))
				var launch := Vector2(beast["pos"]) + Vector2(0.0, 108.0)
				attack = {
					"active": true,
					"windup": WINDUP_TIME,
					"elapsed": 0.0,
					"target_worker": target_w,
					"target_pos": aim_pos,
					"launch_pos": launch,
					"bullet": {},
					"caught": false,
					"ward": "aim",
				}
				_audio.play_sfx("warning", -2.0)
				hint_text = "红线金圈锁定桥工！横划留墨墙，或按住笔接住火球回击"

		# Launch purple fan waves (great for brush-sealing!)
		if elapsed >= _next_fan_t and not beast["dead"] and elapsed > exposed_until:
			_next_fan_t = elapsed + 2.35
			var origin := Vector2(beast["pos"]) + Vector2(0.0, 90.0)
			for k in range(-3, 4):
				var ang := PI * 0.5 + float(k) * 0.16
				_bullets.spawn_enemy_bullet(origin, Vector2(cos(ang), sin(ang)) * 185.0, "orb", "magenta", 8.0, {"tag": "bridgeFan"})
			_audio.play_sfx("shot_purple", -4.0)

	# Update active fireball attack
	if not attack.is_empty() and attack.get("active", false):
		attack["elapsed"] = float(attack["elapsed"]) + dt
		var b: Dictionary = attack.get("bullet", {})
		if b.is_empty():
			# Track moving mouth while winding up
			attack["launch_pos"] = Vector2(beast["pos"]) + Vector2(0.0, 108.0)
			if float(attack["elapsed"]) >= float(attack["windup"]):
				var start_p: Vector2 = attack["launch_pos"]
				var end_p: Vector2 = attack["target_pos"]
				var vel := (end_p - start_p) / FLIGHT_TIME
				b = _bullets.spawn_enemy_bullet(start_p, vel, "fireball", "fire", 19.0, {"tag": "fireball", "target": end_p, "flight": FLIGHT_TIME})
				attack["bullet"] = b
				_audio.play_sfx("shot_red", 0.5)
		else:
			if b["dead"]:
				# Blocked by ink wall!
				attack = {}
				_next_attack_t = elapsed + 2.1
				hint_text = "墨墙挡下火球！继续护送桥工过桥"
			elif not b["caught"]:
				var end_p: Vector2 = attack["target_pos"]
				if Vector2(b["pos"]).distance_to(end_p) <= 22.0 or float(b["age"]) >= FLIGHT_TIME:
					# Fireball hit the bridge! Trigger worker slip lifeline rescue
					b["dead"] = true
					var tw_idx: int = attack["target_worker"]
					attack = {}
					_next_attack_t = elapsed + 3.2
					_bullets.spawn_shockwave(end_p, 240.0, 1.1, 0.4)
					_bullets.spawn_burst(end_p, 22, 260.0, Color(2.0, 0.55, 0.15), 0.5, 5.0)
					_audio.play_sfx("explode_m", 0.5)
					if tw_idx >= 0 and tw_idx < workers.size() and not workers[tw_idx]["landed"] and not workers[tw_idx]["lost"]:
						workers[tw_idx]["slipping"] = true
						workers[tw_idx]["slip_t"] = 0.0
						lifeline_active = true
						lifeline_worker = tw_idx
						lifeline_from = Vector2(workers[tw_idx]["x"], float(workers[tw_idx]["y"]) + 42.0)
						_say_cb.call("桥工", "桥板松了！快拉住我的灯！", 2.2)
						hint_text = "桥工失足！立刻一笔连起他手里的灯和右岸绳头！"

	# Update winged riposte rebound
	if not rebound.is_empty() and rebound.get("active", false):
		rebound["age"] = float(rebound["age"]) + dt
		var u := clampf(float(rebound["age"]) / float(rebound["dur"]), 0.0, 1.0)
		var target := Vector2(beast["pos"]) + Vector2(0.0, 80.0)
		rebound["pos"] = Vector2(rebound["from"]).lerp(target, u * u)
		if _fluid != null:
			_fluid.splat(rebound["pos"], 32.0, Vector2(0.0, -400.0), false, Color(0.08, 0.05, 0.03, 0.4), Color(2.4, 1.35, 0.35, 1.0))
		if u >= 1.0:
			rebound = {}
			recoil = 0.6
			exposed_until = elapsed + 3.6
			beast["hp"] = maxf(60.0, float(beast["hp"]) - 280.0)
			beast["hit_flash"] = 1.0
			_next_attack_t = elapsed + 3.0
			_audio.play_sfx("explode_l", 1.0)
			_bullets.spawn_shockwave(target, 360.0, 1.3, 0.5)
			_bullets.spawn_burst(target, 32, 340.0, Color(2.4, 1.15, 0.3), 0.6, 6.0)

	# Finish when all 3 workers landed/lost (or Devourer defeated)
	var all_done := true
	for w in workers:
		if not w["landed"] and not w["lost"]:
			all_done = false
			break
	if (all_done and resolved >= BUILD_TIME) or beast["dead"]:
		if leaving <= 0.0:
			leaving = 0.001
			attack = {}
			_bullets.clear_enemy_bullets(true, false)
			_audio.play_voice("xiaoman-clear", 2.2)
			_say_cb.call("小满", "三名桥工护送到岸！" if rescued_count == 3 else "护桥结束，收笔进山！", 2.4)
		leaving += dt
		if leaving >= 1.8:
			beast["dead"] = true
			active = false
			done = true


func sample_deck_y(x: float) -> float:
	if bridge_path.size() < 2:
		return DECK_Y
	for i in range(bridge_path.size() - 1):
		var a := bridge_path[i]
		var b := bridge_path[i + 1]
		if x >= a.x and x <= b.x and b.x > a.x:
			return lerpf(a.y, b.y, (x - a.x) / (b.x - a.x))
	return DECK_Y


func _pick_crossing_worker() -> int:
	for w in workers:
		if not w["landed"] and not w["lost"] and not w["slipping"]:
			if float(w["x"]) > LEFT_BANK + 15.0 and float(w["x"]) < RIGHT_BANK - 65.0:
				return int(w["idx"])
	return -1


func draw_backdrop(canvas: CanvasItem, sprites: SpriteBank, time: float) -> void:
	if not active:
		return
	var alpha := clampf(minf(elapsed * 3.5, (1.8 - leaving) * 2.0), 0.0, 1.0)
	var landscape := sprites.get_extra("bridge_landscape.png")
	if landscape != null:
		canvas.draw_texture_rect(landscape, Rect2(0.0, 450.0, 900.0, 640.0), false, Color(1, 1, 1, alpha))

	# Animated river glints under the gorge
	for i in range(18):
		var phase := fmod(time * 0.27 + float(i) * 0.382, 1.0)
		var gx := 640.0 - sin(float(i) * 3.7 + phase) * 55.0 - 150.0 * phase
		var gy := 855.0 + 130.0 * phase
		var gw := (10.0 + sin(float(i) * 7.8) * 6.0) * sin(phase * PI)
		canvas.draw_line(Vector2(gx - gw, gy), Vector2(gx + gw, gy), Color(1.0, 0.90, 0.62, 0.32 * alpha), 2.0, true)

	# Drawn ink bridge planks & suspension ropes
	if bridge_path.size() >= 2 and resolved >= 0.0:
		var prog := construction
		var vis_count := maxi(2, int(ceil(float(bridge_path.size()) * prog)))
		var sub := bridge_path.slice(0, vis_count)
		# Suspension cables
		var top_rope := PackedVector2Array()
		for p in sub:
			top_rope.append(p + Vector2(0.0, -24.0))
		canvas.draw_polyline(top_rope, Color(0.14, 0.11, 0.09, 0.9 * alpha), 4.0, true)
		canvas.draw_polyline(sub, Color(0.08, 0.07, 0.06, 0.95 * alpha), 22.0, true)
		canvas.draw_polyline(sub, Color(0.56, 0.39, 0.23, 0.95 * alpha), 15.0, true)
		canvas.draw_polyline(sub, Color(0.45, 1.55, 1.32, 0.55 * alpha), 3.0, true)
		# Plank slats & vertical rope ties
		for i in range(0, sub.size() - 1):
			var p := sub[i]
			canvas.draw_line(p + Vector2(0, -24), p + Vector2(0, -6), Color(0.75, 0.62, 0.42, 0.7 * alpha), 1.8, true)

	# Bank lanterns (glowing gold when waiting, jade-cyan when lit)
	var show_anchors := waiting or (resolved >= 0.0 and resolved < 0.45)
	if show_anchors:
		var anc_a := alpha * (1.0 if waiting else clampf(1.0 - resolved / 0.45, 0.0, 1.0))
		var tex_l := sprites.get_extra("bridge_anchor_left_lit.png" if left_lit else "bridge_anchor_left.png")
		var tex_r := sprites.get_extra("bridge_anchor_right_lit.png" if right_lit else "bridge_anchor_right.png")
		if tex_l != null:
			canvas.draw_texture_rect(tex_l, Rect2(LEFT_BANK - 120.0, DECK_Y - 130.0, 240.0, 240.0), false, Color(1, 1, 1, anc_a))
		if tex_r != null:
			canvas.draw_texture_rect(tex_r, Rect2(RIGHT_BANK - 120.0, DECK_Y - 130.0, 240.0, 240.0), false, Color(1, 1, 1, anc_a))
		if waiting:
			# Subtle dashed ink guide curve between the two lanterns
			var guide_a := 0.45 + 0.25 * sin(time * 5.0)
			for seg in range(14):
				var u0 := float(seg) / 14.0
				var u1 := (float(seg) + 0.55) / 14.0
				var p0 := Vector2(lerpf(LEFT_BANK + 45.0, RIGHT_BANK - 45.0, u0), DECK_Y - sin(u0 * PI) * 14.0)
				var p1 := Vector2(lerpf(LEFT_BANK + 45.0, RIGHT_BANK - 45.0, u1), DECK_Y - sin(u1 * PI) * 14.0)
				canvas.draw_line(p0, p1, Color(1.0, 0.88, 0.50, guide_a), 3.0, true)

	# Bridge workers
	for w in workers:
		if w["lost"]:
			continue
		var idx: int = w["idx"]
		var wtex := sprites.get_extra("bridge_worker_%d.png" % idx)
		var bob := sin(time * 12.0 + float(idx) * 1.9) * (3.5 if resolved >= BUILD_TIME and not w["landed"] else 0.6)
		var wx := float(w["x"])
		var wy := float(w["y"]) + (42.0 if w["slipping"] else -22.0) + bob
		if wtex != null:
			canvas.draw_texture_rect(wtex, Rect2(wx - 28.0, wy - 44.0, 56.0, 74.0), false, Color(1, 1, 1, alpha))
		if w["slipping"]:
			# Glowing lifeline circles (worker's lantern + right bank rope)
			var pulse := 1.0 + 0.14 * sin(time * 14.0)
			canvas.draw_arc(lifeline_from, 34.0 * pulse, 0.0, TAU, 28, Color(1.8, 0.92, 0.28, 0.95), 4.0, true)
			canvas.draw_arc(lifeline_to, 34.0 * pulse, 0.0, TAU, 28, Color(0.45, 1.9, 1.5, 0.95), 4.0, true)
			canvas.draw_line(lifeline_from, lifeline_to, Color(1.0, 0.85, 0.45, 0.45), 2.5, true)


func draw_foreground(canvas: CanvasItem, sprites: SpriteBank, time: float) -> void:
	if not active:
		return

	# Draw Devourer multi-part articulated boss (matching src/game/bridge-raid.ts)
	if not beast.is_empty() and not beast["dead"]:
		var bp: Vector2 = beast["pos"]
		var a: float = beast["alpha"]
		var flash := float(beast["hit_flash"])
		var mod := Color(1.0 + flash * 1.1, 1.0 + flash * 0.9, 1.0 + flash * 0.6, a)
		var wf := int(time * 6.0)
		sprites.draw_sprite(canvas, "b_devourer_whisker", bp + Vector2(-95.0, 26.0), wf, 0.0, Vector2(1.0, 1.0), mod)
		sprites.draw_sprite(canvas, "b_devourer_whisker", bp + Vector2(95.0, 26.0), wf, 0.0, Vector2(-1.0, 1.0), mod)
		sprites.draw_sprite(canvas, "b_devourer_jaw", bp + Vector2(0.0, float(beast["jaw_off"])), 0, 0.0, Vector2.ONE, mod)
		sprites.draw_sprite(canvas, "b_devourer", bp, 0, 0.0, Vector2.ONE, mod)
		sprites.draw_sprite(canvas, "b_devourer_glow", bp, 0, 0.0, Vector2.ONE, Color(1, 1, 1, a), float(beast["eye_glow"]))
		sprites.draw_sprite(canvas, "b_devourer_paw", bp + Vector2(beast["paw_l"]), 0, 0.0, Vector2(1.0, 1.0), mod)
		sprites.draw_sprite(canvas, "b_devourer_paw", bp + Vector2(beast["paw_r"]), 0, 0.0, Vector2(-1.0, 1.0), mod)

	# Aiming red trajectory line & gold landing ring for fireball
	if not attack.is_empty() and attack.get("active", false):
		var p0: Vector2 = attack["launch_pos"]
		var p1: Vector2 = attack["target_pos"]
		var b: Dictionary = attack.get("bullet", {})
		if not b.is_empty() and not b["dead"]:
			p0 = b["pos"]
		var shielded: bool = attack.get("ward", "") == "shield" or attack.get("caught", false)
		var line_col := Color(0.45, 1.85, 1.45, 0.82) if shielded else Color(2.0, 0.28, 0.22, 0.85)
		canvas.draw_line(p0, p1, line_col, 4.0, true)
		var ring_r := 30.0 + 4.0 * sin(time * 12.0)
		canvas.draw_arc(p1, ring_r, 0.0, TAU, 32, Color(2.1, 1.65, 0.42, 0.95), 4.0, true)
		canvas.draw_circle(p1, 9.0, Color(2.2, 0.45, 0.22, 0.65))

	# Winged riposte fireball flying back!
	if not rebound.is_empty() and rebound.get("active", false):
		var rp: Vector2 = rebound["pos"]
		canvas.draw_circle(rp, 34.0, Color(2.2, 1.15, 0.25, 0.45))
		canvas.draw_circle(rp, 18.0, Color(2.8, 2.2, 1.1, 1.0))
		# Ink phoenix wings
		canvas.draw_line(rp + Vector2(-48.0, 18.0), rp, Color(2.4, 0.95, 0.22, 0.95), 7.0, true)
		canvas.draw_line(rp + Vector2(48.0, 18.0), rp, Color(2.4, 0.95, 0.22, 0.95), 7.0, true)


static func _polyline_crosses_segment(pts: PackedVector2Array, c: Vector2, d: Vector2) -> bool:
	for i in range(pts.size() - 1):
		if Geometry2D.segment_intersects_segment(pts[i], pts[i + 1], c, d) != null:
			return true
	return false
