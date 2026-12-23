class_name BulletPool
extends RefCounted

## 零 GC 对象池弹幕、墨墙与掉落系统（对应原版 src/game/bullets.ts + riposte.ts + items.ts）

const PLAY_W := 900.0
const PLAY_H := 1200.0

var enemy_bullets: Array[Dictionary] = []
var player_shots: Array[Dictionary] = []
var ink_walls: Array[Dictionary] = []
var items: Array[Dictionary] = []
var particles: Array[Dictionary] = []
var shockwaves: Array[Dictionary] = [] # {pos, radius, max_r, life, max_life, strength}


func clear_all() -> void:
	enemy_bullets.clear()
	player_shots.clear()
	ink_walls.clear()
	items.clear()
	particles.clear()
	shockwaves.clear()


func spawn_enemy_bullet(
	pos: Vector2,
	vel: Vector2,
	shape: String = "orb",
	color_id: String = "magenta",
	radius: float = 7.0,
	extra: Dictionary = {}
) -> Dictionary:
	var b := {
		"pos": pos,
		"vel": vel,
		"shape": shape, # rice | orb | crystal | fireball
		"color": color_id, # cyan | magenta | amber | fire
		"radius": radius,
		"age": 0.0,
		"dead": false,
		"grazed": false,
		"hard": extra.get("hard", false),
		"tag": extra.get("tag", ""),
		"target": extra.get("target", Vector2.ZERO),
		"flight": extra.get("flight", 0.0),
		"origin": pos,
		"caught": false,
	}
	enemy_bullets.append(b)
	return b


func spawn_player_shot(
	pos: Vector2,
	vel: Vector2,
	dmg: float,
	kind: String = "red", # red | arrow | feather
	radius: float = 10.0,
	homing: bool = false
) -> void:
	player_shots.append({
		"pos": pos,
		"prev": pos,
		"vel": vel,
		"dmg": dmg,
		"kind": kind,
		"radius": radius,
		"homing": homing,
		"age": 0.0,
		"dead": false,
	})


func spawn_ink_wall(pts: PackedVector2Array, duration: float = 1.65) -> void:
	if pts.size() < 2:
		return
	ink_walls.append({
		"pts": pts,
		"age": 0.0,
		"dur": duration,
		"hits": 0,
	})


func spawn_item(kind: String, pos: Vector2, vel: Vector2 = Vector2(0.0, -90.0)) -> void:
	items.append({
		"kind": kind, # item_p | item_medal | item_ink | item_bomb
		"pos": pos,
		"vel": vel,
		"age": 0.0,
		"magnet": false,
		"dead": false,
	})


func spawn_burst(pos: Vector2, count: int, speed: float, col: Color, life: float = 0.45, size: float = 4.5) -> void:
	for i in range(count):
		var a := randf() * TAU
		var sp := speed * randf_range(0.35, 1.15)
		particles.append({
			"pos": pos,
			"vel": Vector2(cos(a), sin(a)) * sp,
			"col": col,
			"life": life * randf_range(0.6, 1.2),
			"age": 0.0,
			"size": size * randf_range(0.6, 1.4),
			"drag": 2.4,
		})


func spawn_shockwave(pos: Vector2, max_radius: float = 280.0, strength: float = 1.0, duration: float = 0.42) -> void:
	if shockwaves.size() >= 8:
		shockwaves.pop_front()
	shockwaves.append({
		"pos": pos,
		"radius": 10.0,
		"max_r": max_radius,
		"age": 0.0,
		"dur": duration,
		"strength": strength,
	})


func clear_enemy_bullets(to_medals: bool = true, skip_fireball: bool = false) -> int:
	var cleared := 0
	for b in enemy_bullets:
		if b["dead"]:
			continue
		if skip_fireball and b["shape"] == "fireball":
			continue
		b["dead"] = true
		cleared += 1
		if to_medals:
			spawn_item("item_medal", b["pos"], Vector2(randf_range(-40, 40), randf_range(-110, -40)))
			spawn_burst(b["pos"], 4, 120.0, Color(1.6, 1.25, 0.42), 0.3, 3.2)
	return cleared


func update(dt: float, enemies: Array[Dictionary], player_pos: Vector2, fluid: FluidSim) -> Dictionary:
	var stats := {"wall_blocks": 0, "wall_fireball": false, "counter_arrows": 0}

	# Update ink walls
	var live_walls: Array[Dictionary] = []
	for w in ink_walls:
		w["age"] = float(w["age"]) + dt
		if w["age"] < w["dur"]:
			live_walls.append(w)
	ink_walls = live_walls

	# Update enemy bullets + check ink walls
	var live_eb: Array[Dictionary] = []
	for b in enemy_bullets:
		if b["dead"]:
			continue
		if b["caught"]:
			live_eb.append(b)
			continue
		b["age"] = float(b["age"]) + dt
		b["pos"] = Vector2(b["pos"]) + Vector2(b["vel"]) * dt
		var p: Vector2 = b["pos"]

		if b["shape"] == "fireball" and fluid != null:
			fluid.splat(p, 24.0, -Vector2(b["vel"]) * 0.25, false, Color(0.22, 0.04, 0.01, 0.28), Color(1.4, 0.48, 0.08, 1.0))

		# Ink wall interception
		var blocked := false
		if not b["hard"]:
			for w in ink_walls:
				if _segment_polyline_dist(p, w["pts"]) <= float(b["radius"]) + 16.0:
					blocked = true
					w["hits"] = int(w["hits"]) + 1
					break
		if blocked:
			b["dead"] = true
			stats["wall_blocks"] += 1
			if b["shape"] == "fireball":
				stats["wall_fireball"] = true
				spawn_shockwave(p, 240.0, 1.1, 0.4)
				spawn_burst(p, 22, 260.0, Color(1.8, 0.92, 0.28), 0.55, 5.5)
				if fluid != null:
					fluid.splat(p, 58.0, Vector2(360.0, 0.0), true, Color(0.06, 0.07, 0.08, 0.65), Color(1.8, 1.1, 0.3, 1.0))
			else:
				spawn_item("item_medal", p, Vector2(randf_range(-30, 30), -90.0))
				spawn_burst(p, 6, 150.0, Color(0.55, 1.5, 1.35), 0.32, 3.4)
				# Launch counter ink arrow toward nearest enemy
				var aim := Vector2(0.0, -1.0)
				var best_d := 1e12
				for e in enemies:
					if e["dead"] or e.get("decorative", false):
						continue
					var d := p.distance_squared_to(e["pos"])
					if d < best_d:
						best_d = d
						aim = (Vector2(e["pos"]) - p).normalized()
				spawn_player_shot(p, aim * 780.0, 26.0, "arrow", 12.0, true)
				stats["counter_arrows"] += 1
			continue

		if p.x < -80.0 or p.x > PLAY_W + 80.0 or p.y < -120.0 or p.y > PLAY_H + 120.0:
			b["dead"] = true
			continue
		live_eb.append(b)
	enemy_bullets = live_eb

	# Update player shots
	var live_ps: Array[Dictionary] = []
	for s in player_shots:
		if s["dead"]:
			continue
		s["age"] = float(s["age"]) + dt
		s["prev"] = s["pos"]
		if s["homing"]:
			var best_e: Dictionary = {}
			var best_d := 1e12
			for e in enemies:
				if e["dead"] or e.get("decorative", false):
					continue
				var d := Vector2(s["pos"]).distance_squared_to(e["pos"])
				if d < best_d:
					best_d = d
					best_e = e
			if not best_e.is_empty():
				var desired := (Vector2(best_e["pos"]) - Vector2(s["pos"])).normalized()
				var vel: Vector2 = s["vel"]
				var spd := vel.length()
				s["vel"] = vel.normalized().lerp(desired, clampf(dt * 9.5, 0.0, 1.0)).normalized() * spd
		s["pos"] = Vector2(s["pos"]) + Vector2(s["vel"]) * dt
		var p: Vector2 = s["pos"]
		if p.x < -60.0 or p.x > PLAY_W + 60.0 or p.y < -80.0 or p.y > PLAY_H + 80.0:
			s["dead"] = true
			continue
		live_ps.append(s)
	player_shots = live_ps

	# Update items
	var live_items: Array[Dictionary] = []
	for it in items:
		if it["dead"]:
			continue
		it["age"] = float(it["age"]) + dt
		var p: Vector2 = it["pos"]
		var v: Vector2 = it["vel"]
		if p.distance_to(player_pos) < 135.0 or player_pos.y < 320.0:
			it["magnet"] = true
		if it["magnet"]:
			var dir := (player_pos - p).normalized()
			v = v.lerp(dir * 680.0, clampf(dt * 12.0, 0.0, 1.0))
		else:
			v.y = minf(v.y + 320.0 * dt, 210.0)
			v.x *= exp(-2.5 * dt)
		it["vel"] = v
		it["pos"] = p + v * dt
		if it["pos"].y > PLAY_H + 50.0:
			it["dead"] = true
			continue
		live_items.append(it)
	items = live_items

	# Update particles
	var live_parts: Array[Dictionary] = []
	for pt in particles:
		pt["age"] = float(pt["age"]) + dt
		if pt["age"] >= pt["life"]:
			continue
		pt["vel"] = Vector2(pt["vel"]) * exp(-float(pt["drag"]) * dt)
		pt["pos"] = Vector2(pt["pos"]) + Vector2(pt["vel"]) * dt
		live_parts.append(pt)
	particles = live_parts

	# Update shockwaves
	var live_sw: Array[Dictionary] = []
	for sw in shockwaves:
		sw["age"] = float(sw["age"]) + dt
		if sw["age"] >= sw["dur"]:
			continue
		var u := float(sw["age"]) / float(sw["dur"])
		sw["radius"] = lerpf(12.0, float(sw["max_r"]), 1.0 - pow(1.0 - u, 2.2))
		live_sw.append(sw)
	shockwaves = live_sw

	return stats


func draw(canvas: CanvasItem, sprites: SpriteBank, time: float) -> void:
	# Ink walls
	for w in ink_walls:
		var pts: PackedVector2Array = w["pts"]
		var fade := 1.0 - clampf(float(w["age"]) / float(w["dur"]), 0.0, 1.0)
		var outer := Color(0.06, 0.08, 0.10, 0.85 * fade)
		var core := Color(0.42, 1.55, 1.32, 0.85 * fade)
		canvas.draw_polyline(pts, outer, 14.0 * fade + 4.0, true)
		canvas.draw_polyline(pts, core, 4.0 * fade + 1.5, true)

	# Items
	for it in items:
		var pulse := 1.0 + 0.08 * sin(time * 8.0 + float(it["age"]) * 3.0)
		sprites.draw_sprite(canvas, it["kind"], it["pos"], 0, 0.0, Vector2(pulse, pulse), Color.WHITE, 1.2)

	# Player shots
	for s in player_shots:
		var p: Vector2 = s["pos"]
		var v: Vector2 = s["vel"]
		var ang := v.angle() + PI * 0.5
		if s["kind"] == "red":
			canvas.draw_set_transform(p, ang, Vector2.ONE)
			canvas.draw_colored_polygon(PackedVector2Array([
				Vector2(0, -18), Vector2(6.5, 4), Vector2(0, 14), Vector2(-6.5, 4)
			]), Color(2.2, 0.68, 0.20, 0.95))
			canvas.draw_colored_polygon(PackedVector2Array([
				Vector2(0, -13), Vector2(3.0, 2), Vector2(0, 8), Vector2(-3.0, 2)
			]), Color(2.6, 2.1, 1.35, 1.0))
			canvas.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		elif s["kind"] == "arrow":
			var dir := v.normalized()
			canvas.draw_line(p - dir * 32.0, p + dir * 10.0, Color(0.08, 0.12, 0.14, 0.92), 7.0, true)
			canvas.draw_line(p - dir * 24.0, p + dir * 12.0, Color(0.55, 1.85, 1.55, 1.0), 3.2, true)
		else: # graze golden feather
			var dir := v.normalized()
			canvas.draw_line(p - dir * 26.0, p + dir * 12.0, Color(2.1, 1.65, 0.45, 0.95), 6.0, true)
			canvas.draw_line(p - dir * 18.0, p + dir * 12.0, Color(2.8, 2.5, 1.8, 1.0), 2.5, true)

	# Enemy bullets (crisp dark-ink outline + luminous HDR core for instant bullet readability!)
	for b in enemy_bullets:
		var p: Vector2 = b["pos"]
		var r: float = b["radius"]
		var shape: String = b["shape"]
		var col_id: String = b["color"]

		if shape == "fireball":
			var pulse := 1.0 + 0.12 * sin(time * 18.0)
			canvas.draw_circle(p, r * 1.65 * pulse, Color(1.4, 0.35, 0.08, 0.35))
			canvas.draw_circle(p, r * 1.15 * pulse, Color(0.14, 0.05, 0.04, 0.92))
			canvas.draw_circle(p, r * 0.95 * pulse, Color(2.4, 0.72, 0.14, 1.0))
			canvas.draw_circle(p, r * 0.52 * pulse, Color(2.8, 2.35, 1.35, 1.0))
			if b["caught"]:
				canvas.draw_arc(p, r * 1.9, 0.0, TAU, 28, Color(0.45, 2.0, 1.6, 0.95), 3.5, true)
			continue

		var outer := Color(0.09, 0.07, 0.10, 0.92)
		var rim := Color(1.9, 0.35, 1.35, 1.0)
		if col_id == "cyan":
			rim = Color(0.28, 1.65, 2.0, 1.0)
		elif col_id == "amber":
			rim = Color(2.1, 1.25, 0.25, 1.0)

		if shape == "rice" or shape == "crystal":
			var ang := Vector2(b["vel"]).angle() + PI * 0.5
			canvas.draw_set_transform(p, ang, Vector2.ONE)
			var w := r * 0.78
			var h := r * 1.75
			canvas.draw_colored_polygon(PackedVector2Array([
				Vector2(0, -h - 2.5), Vector2(w + 2.5, 0), Vector2(0, h + 2.5), Vector2(-w - 2.5, 0)
			]), outer)
			canvas.draw_colored_polygon(PackedVector2Array([
				Vector2(0, -h), Vector2(w, 0), Vector2(0, h), Vector2(-w, 0)
			]), rim)
			canvas.draw_colored_polygon(PackedVector2Array([
				Vector2(0, -h * 0.55), Vector2(w * 0.45, 0), Vector2(0, h * 0.55), Vector2(-w * 0.45, 0)
			]), Color(2.4, 2.4, 2.4, 1.0))
			canvas.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		else: # orb
			canvas.draw_circle(p, r + 2.6, outer)
			canvas.draw_circle(p, r, rim)
			canvas.draw_circle(p, r * 0.52, Color(2.5, 2.4, 2.5, 1.0))

	# Particles
	for pt in particles:
		var fade := 1.0 - float(pt["age"]) / float(pt["life"])
		var c: Color = pt["col"]
		canvas.draw_circle(pt["pos"], float(pt["size"]) * (0.4 + 0.6 * fade), Color(c.r, c.g, c.b, fade))


static func _segment_polyline_dist(p: Vector2, pts: PackedVector2Array) -> float:
	var best := 1e12
	for i in range(pts.size() - 1):
		var d := _point_seg_dist(p, pts[i], pts[i + 1])
		if d < best:
			best = d
	return best


static func _point_seg_dist(p: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-6:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)
