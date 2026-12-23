class_name BrushSystem
extends RefCounted

## 「一笔」水墨执笔系统（移植自 src/game/brush.ts）
## - 鼠标左键直接拖画 / 键盘 C,L + 方向 / 手柄 RT + 摇杆
## - 执笔期间战场 0.25x 子弹时间 + 墨流体实时喷射 + 速度压感笔锋（快细飞白、慢粗浓墨）
## - 松手结算：断桥连灯 / 失足拉绳 / 拦截或接住火球回击 / 闭环画圈封敌 / 横斩留墨墙

const SLOW_SCALE := 0.25
const MAX_HOLD_TIME := 3.2
const STEP_DIST := 7.0
const INK_PER_UNIT := 1.0 / 2600.0
const MIN_INK := 0.08
const PLAY_W := 900.0
const PLAY_H := 1200.0

var active := false
var pointer_mode := false
var pts: PackedVector2Array = PackedVector2Array()
var widths: PackedFloat32Array = PackedFloat32Array()
var hold_time := 0.0
var ink_mode := 0.0 # smoothed 0..1 for post-processing
var nib_pos := Vector2(450.0, 600.0)
var hint_text := ""
var sealed_total := 0

var _strokes_fade: Array[Dictionary] = [] # {pts, widths, age, dur}
var _stamps: Array[Dictionary] = []       # {pos, age, dur, rot}
var _last_sample_time := 0.0


func reset() -> void:
	active = false
	pointer_mode = false
	pts.clear()
	widths.clear()
	hold_time = 0.0
	ink_mode = 0.0
	hint_text = ""
	_strokes_fade.clear()
	_stamps.clear()


func begin_pointer(pos: Vector2, ink_amount: float, free_ink: bool, audio: AudioDirector) -> bool:
	if active:
		return false
	if not free_ink and ink_amount < MIN_INK:
		audio.play_sfx("menu_back", -4.0)
		return false
	active = true
	pointer_mode = true
	hold_time = 0.0
	pts = PackedVector2Array([pos])
	widths = PackedFloat32Array([14.0])
	nib_pos = pos
	_last_sample_time = Time.get_ticks_msec() * 0.001
	audio.play_sfx("brush_start", -1.0)
	audio.play_sfx("bullet_time", -3.0)
	audio.set_brush_active(true)
	return true


func begin_keyboard(origin: Vector2, ink_amount: float, free_ink: bool, audio: AudioDirector) -> bool:
	if active:
		return false
	if not free_ink and ink_amount < MIN_INK:
		audio.play_sfx("menu_back", -4.0)
		return false
	active = true
	pointer_mode = false
	hold_time = 0.0
	pts = PackedVector2Array([origin])
	widths = PackedFloat32Array([14.0])
	nib_pos = origin
	_last_sample_time = Time.get_ticks_msec() * 0.001
	audio.play_sfx("brush_start", -1.0)
	audio.play_sfx("bullet_time", -3.0)
	audio.set_brush_active(true)
	return true


func append_point(pos: Vector2, fluid: FluidSim, free_ink: bool, ink_ref: Array) -> void:
	if not active:
		return
	var clamped := Vector2(clampf(pos.x, 8.0, PLAY_W - 8.0), clampf(pos.y, 8.0, PLAY_H - 8.0))
	if pts.is_empty():
		pts.append(clamped)
		widths.append(14.0)
		nib_pos = clamped
		return

	var prev := pts[pts.size() - 1]
	var delta := clamped - prev
	var dist := delta.length()
	if dist < STEP_DIST:
		return

	var now := Time.get_ticks_msec() * 0.001
	var dt := maxf(0.006, now - _last_sample_time)
	_last_sample_time = now
	var speed := dist / dt
	# 速度压感：快画细笔飞白，慢画浓墨粗锋
	var target_w := clampf(18.0 - speed * 0.0075, 5.5, 19.0)

	# 补齐快速拖画的中间采样点，确保碰撞与墨流体连续不断裂
	var steps := maxi(1, int(ceil(dist / 16.0)))
	for s in range(1, steps + 1):
		var u := float(s) / float(steps)
		var sp := prev.lerp(clamped, u)
		pts.append(sp)
		var prev_w := widths[widths.size() - 1]
		widths.append(lerpf(prev_w, target_w, 0.4))
		if fluid != null:
			var vel := delta.normalized() * clampf(speed * 0.35, 60.0, 520.0)
			fluid.splat(sp, 18.0, vel, false, Color(0.05, 0.06, 0.08, 0.42), Color(0.25, 0.72, 0.68, 0.45))

	nib_pos = clamped
	if not free_ink:
		ink_ref[0] = maxf(0.0, float(ink_ref[0]) - dist * INK_PER_UNIT)


func update(real_dt: float, axis: Vector2, fluid: FluidSim, free_ink: bool, ink_ref: Array) -> bool:
	# Smooth bullet-time visual weight
	var target_mode := 1.0 if active else 0.0
	ink_mode = lerpf(ink_mode, target_mode, clampf(real_dt * 12.0, 0.0, 1.0))

	# Fade old strokes & crimson stamps
	var live_strokes: Array[Dictionary] = []
	for st in _strokes_fade:
		st["age"] = float(st["age"]) + real_dt
		if st["age"] < st["dur"]:
			live_strokes.append(st)
	_strokes_fade = live_strokes

	var live_stamps: Array[Dictionary] = []
	for st in _stamps:
		st["age"] = float(st["age"]) + real_dt
		if st["age"] < st["dur"]:
			live_stamps.append(st)
	_stamps = live_stamps

	if not active:
		return false

	hold_time += real_dt
	if not pointer_mode and axis.length_squared() > 0.02:
		var next_pos := nib_pos + axis.normalized() * 680.0 * real_dt
		append_point(next_pos, fluid, free_ink, ink_ref)

	# Auto-release if hold budget or ink runs dry
	var limit := 6.5 if free_ink else MAX_HOLD_TIME
	if hold_time >= limit or (not free_ink and float(ink_ref[0]) <= 0.001):
		return true
	return false


func release(
	enemies: Array[Dictionary],
	bullets: BulletPool,
	fluid: FluidSim,
	audio: AudioDirector,
	bridge_raid: BridgeRaid,
	player_pos: Vector2
) -> Dictionary:
	var result := {
		"pts": pts.duplicate(),
		"kind": "none",
		"sealed_enemies": 0,
		"sealed_bullets": 0,
		"slashed_enemies": 0,
		"collected_items": 0,
		"bridge_built": false,
		"lifeline_saved": false,
		"fireball_riposte": false,
		"score_gain": 0,
	}

	active = false
	pointer_mode = false
	audio.set_brush_active(false)
	audio.play_sfx("brush_release", -1.0)

	if pts.size() < 2:
		pts.clear()
		widths.clear()
		return result

	var stroke_pts := pts.duplicate()
	var stroke_w := widths.duplicate()
	_strokes_fade.append({"pts": stroke_pts, "widths": stroke_w, "age": 0.0, "dur": 0.65})

	# Sweep-collect items along stroke (matches README: 笔迹扫过补给也能收回来)
	for it in bullets.items:
		if it["dead"]:
			continue
		if BulletPool._segment_polyline_dist(it["pos"], stroke_pts) <= 34.0:
			it["magnet"] = true
			result["collected_items"] += 1

	# Priority 1: Bridge Raid special strokes (draw bridge / lifeline rescue / fireball catch riposte)
	if bridge_raid != null and bridge_raid.active:
		if bridge_raid.waiting:
			if bridge_raid.try_build_bridge(stroke_pts):
				result["bridge_built"] = true
				result["kind"] = "bridge"
				pts.clear()
				widths.clear()
				return result
		if bridge_raid.lifeline_active:
			if bridge_raid.try_lifeline(stroke_pts):
				result["lifeline_saved"] = true
				result["kind"] = "lifeline"
				pts.clear()
				widths.clear()
				return result
		if bridge_raid.try_release_caught_fireball(stroke_pts):
			result["fireball_riposte"] = true
			result["kind"] = "riposte"
			pts.clear()
			widths.clear()
			return result

	# Priority 2: Closed Loop (画圈封敌)
	var loop := _extract_closed_loop(stroke_pts)
	if loop.size() >= 6:
		var center := _poly_center(loop)
		var hit_any := false
		for e in enemies:
			if e["dead"] or e.get("decorative", false):
				continue
			if Geometry2D.is_point_in_polygon(e["pos"], loop):
				e["hp"] = float(e["hp"]) - 120.0
				e["hit_flash"] = 1.0
				result["sealed_enemies"] += 1
				result["score_gain"] += 1200
				hit_any = true
				bullets.spawn_burst(e["pos"], 14, 240.0, Color(1.9, 0.35, 0.25), 0.45, 5.0)

		for b in bullets.enemy_bullets:
			if b["dead"] or b["hard"] or b["shape"] == "fireball":
				continue
			if Geometry2D.is_point_in_polygon(b["pos"], loop):
				b["dead"] = true
				result["sealed_bullets"] += 1
				sealed_total += 1
				result["score_gain"] += 250
				hit_any = true
				bullets.spawn_item("item_medal", b["pos"], Vector2(randf_range(-40, 40), -80.0))
				# Launch counter ink arrow
				var aim := Vector2(0.0, -1.0)
				for e in enemies:
					if not e["dead"] and not e.get("decorative", false):
						aim = (Vector2(e["pos"]) - Vector2(b["pos"])).normalized()
						break
				bullets.spawn_player_shot(b["pos"], aim * 800.0, 28.0, "arrow", 12.0, true)

		if hit_any:
			result["kind"] = "seal"
			_stamps.append({"pos": center, "age": 0.0, "dur": 0.85, "rot": randf_range(-0.18, 0.18)})
			audio.play_sfx("seal", 0.5)
			audio.trigger_focus_cue("action", 0.35)
			bullets.spawn_shockwave(center, 260.0, 1.0, 0.4)
			if fluid != null:
				fluid.splat(center, 72.0, Vector2(420.0, 0.0), true, Color(0.08, 0.04, 0.05, 0.72), Color(1.85, 0.42, 0.22, 1.0))
			pts.clear()
			widths.clear()
			return result

	# Priority 3: Slash + Ink Wall (横斩 + 留墨墙)
	var stroke_len := _polyline_length(stroke_pts)
	if stroke_len >= 48.0:
		result["kind"] = "slash"
		audio.play_sfx("slash", 0.0)
		bullets.spawn_ink_wall(stroke_pts, 1.65)

		for e in enemies:
			if e["dead"] or e.get("decorative", false):
				continue
			var hit_r := float(e.get("radius", 24.0)) + 26.0
			if BulletPool._segment_polyline_dist(e["pos"], stroke_pts) <= hit_r:
				# Gate turrets get bonus instant-slash damage (横斩双炮)
				var dmg := 145.0 if e.get("cue", "") == "gate" else 75.0
				e["hp"] = float(e["hp"]) - dmg
				e["hit_flash"] = 1.0
				result["slashed_enemies"] += 1
				result["score_gain"] += 800
				bullets.spawn_burst(e["pos"], 12, 220.0, Color(1.9, 1.35, 0.45), 0.4, 4.5)
				if fluid != null:
					fluid.splat(e["pos"], 44.0, Vector2(300.0, 0.0), true, Color(0.05, 0.06, 0.08, 0.6), Color(1.8, 1.25, 0.4, 1.0))

		# Slash immediately clears bullets intersecting the stroke too
		for b in bullets.enemy_bullets:
			if b["dead"] or b["hard"] or b["shape"] == "fireball":
				continue
			if BulletPool._segment_polyline_dist(b["pos"], stroke_pts) <= float(b["radius"]) + 24.0:
				b["dead"] = true
				result["sealed_bullets"] += 1
				sealed_total += 1
				bullets.spawn_item("item_medal", b["pos"], Vector2(randf_range(-30, 30), -90.0))

	pts.clear()
	widths.clear()
	return result


func draw(canvas: CanvasItem, sprites: SpriteBank, time: float) -> void:
	# Fading released strokes
	for st in _strokes_fade:
		var fade := 1.0 - float(st["age"]) / float(st["dur"])
		_draw_calligraphic_ribbon(canvas, st["pts"], st["widths"], fade * 0.85, false)

	# Crimson seal stamps (fx_seal)
	for st in _stamps:
		var u := float(st["age"]) / float(st["dur"])
		var sc := lerpf(1.35, 0.92, minf(u * 4.0, 1.0))
		var a := clampf((1.0 - u) * 1.4, 0.0, 1.0)
		sprites.draw_sprite(canvas, "fx_seal", st["pos"], 0, float(st["rot"]), Vector2(sc, sc), Color(1.2, 0.35, 0.25, a), 1.4)

	# Active wet brush stroke + nib
	if active and pts.size() >= 1:
		if pts.size() >= 2:
			_draw_calligraphic_ribbon(canvas, pts, widths, 1.0, true)
		var pulse := 1.0 + 0.1 * sin(time * 16.0)
		canvas.draw_circle(nib_pos, 11.0 * pulse, Color(0.35, 1.75, 1.45, 0.45))
		sprites.draw_sprite(canvas, "fx_brush_tip", nib_pos, 0, -0.22, Vector2(0.72, 0.72), Color.WHITE, 0.8)


func _draw_calligraphic_ribbon(canvas: CanvasItem, p_arr: PackedVector2Array, w_arr: PackedFloat32Array, alpha: float, wet: bool) -> void:
	if p_arr.size() < 2:
		return
	for i in range(p_arr.size() - 1):
		var a := p_arr[i]
		var b := p_arr[i + 1]
		var w := w_arr[i] if i < w_arr.size() else 10.0
		var taper := sin(clampf(float(i) / float(maxi(p_arr.size() - 1, 1)), 0.05, 0.95) * PI)
		var seg_w := maxf(2.5, w * (0.45 + 0.65 * taper))
		# Outer ink body
		canvas.draw_line(a, b, Color(0.05, 0.05, 0.07, 0.92 * alpha), seg_w + 4.0, true)
		# Inner wet cyan-gold highlight while holding
		var inner_col := Color(0.52, 1.85, 1.55, 0.88 * alpha) if wet else Color(0.95, 0.82, 0.55, 0.55 * alpha)
		canvas.draw_line(a, b, inner_col, seg_w * 0.42, true)


static func _polyline_length(p_arr: PackedVector2Array) -> float:
	var total := 0.0
	for i in range(p_arr.size() - 1):
		total += p_arr[i].distance_to(p_arr[i + 1])
	return total


static func _extract_closed_loop(p_arr: PackedVector2Array) -> PackedVector2Array:
	if p_arr.size() < 10:
		return PackedVector2Array()
	var n := p_arr.size()
	# Check if end closes near start or self-intersects
	if p_arr[0].distance_to(p_arr[n - 1]) <= 95.0 and _polyline_length(p_arr) >= 220.0:
		return p_arr
	for i in range(0, n - 8, 2):
		for j in range(i + 6, n, 2):
			if p_arr[i].distance_to(p_arr[j]) <= 46.0:
				var sub := PackedVector2Array()
				for k in range(i, j + 1):
					sub.append(p_arr[k])
				if _polyline_length(sub) >= 180.0:
					return sub
	return PackedVector2Array()


static func _poly_center(poly: PackedVector2Array) -> Vector2:
	var s := Vector2.ZERO
	for p in poly:
		s += p
	return s / float(maxi(poly.size(), 1))
