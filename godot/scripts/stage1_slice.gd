class_name Stage1Slice
extends Node2D

## 《墨空》第一幕 Godot 4 可玩垂直切片核心世界
## 完整包含：
## - 朱雀操控（键鼠/手柄、集中慢飞与机心判定、三色武器火羽/光束/雷弧、护身反弹、三羽擦弹、三色泼墨大招）
## - 阶段 1：横斩双炮（双金圈炮台 + 飞蜂护卫，一笔横斩破阵化金）
## - 阶段 2：断桥救援 + 吞桥兽（画桥、桥工过桥、拦截或接球展翼回击、失足拉绳）
## - 阶段 3：供墨盘断供 + 晓山编队实战（紫线相连供墨盘、纸鹤慢弹圈封、风筝与运甲车）

const PLAY_W := 900.0
const PLAY_H := 1200.0
const PLAYER_SPEED := 420.0
const FOCUS_SPEED := 205.0
const HIT_RADIUS := 3.5
const GRAZE_RADIUS := 28.0
const WEAPON_CYCLE := ["red", "blue", "purple"]
const WEAPON_COLORS := {
	"red": Color(2.2, 0.62, 0.20, 1.0),
	"blue": Color(0.18, 1.55, 1.35, 1.0),
	"purple": Color(1.35, 0.38, 2.05, 1.0),
}
const WEAPON_NAMES := {
	"red": "火羽",
	"blue": "光束",
	"purple": "雷弧",
}

signal hud_updated(state: Dictionary)

enum RunState { TITLE, PLAYING, PAUSED, CLEAR, GAMEOVER }

var run_state: RunState = RunState.TITLE
var phase := 1 # 1: 横斩双炮, 2: 断桥救援, 3: 供墨盘编队
var phase_names := {
	1: "一 · 横斩双炮",
	2: "二 · 断桥救援",
	3: "三 · 供墨盘断供",
}

var sprites := SpriteBank.new()
var bullets := BulletPool.new()
var brush := BrushSystem.new()
var bridge_raid := BridgeRaid.new()
var fluid: FluidSim
var audio: AudioDirector
var bg_rect: ColorRect
var bg_mat: ShaderMaterial

# World & player state
var scroll := 0.0
var world_time := 0.0
var real_time := 0.0
var phase_timer := 0.0
var auto_fire := true

var player_pos := Vector2(450.0, 980.0)
var player_bank := 0.0
var player_focus := false
var player_focus_vis := 0.0
var player_weapon := "red"
var player_power := 3
var player_lives := 3
var player_bombs := 3
var player_ink := 0.72
var player_invuln := 0.0
var player_guard_t := 0.0
var player_guard_cd := 0.0
var player_graze := 0
var player_feathers := 0
var _prev_focus_down := false

var score := 0
var chain := 0
var max_chain := 0
var chain_timer := 0.0
var mantra_t := 0.0
var mantra_color := "red"
var mantra_origin := Vector2(450.0, 700.0)
var flash_amt := 0.0
var flash_col := Color(1.0, 0.92, 0.78)
var shake_amt := 0.0
var ca_amt := 0.0

var _fire_cd := 0.0
var _beam_active := false
var _beam_end_y := -60.0
var _lightning_arcs: Array[PackedVector2Array] = []
var _subtitle_speaker := ""
var _subtitle_text := ""
var _subtitle_t := 0.0
var _phase_banner_text := ""
var _phase_banner_t := 0.0
var _wave3_sub := 0
var _wave3_timer := 0.0

var enemies: Array[Dictionary] = []

# Lightweight HUD/telemetry snapshot
var last_shake_uv := Vector2.ZERO
var _fps_acc := 0.0
var _fps_frames := 0
var avg_fps := 60.0
var frame_ms := 16.6


func setup(p_fluid: FluidSim, p_audio: AudioDirector, p_bg_rect: ColorRect) -> void:
	fluid = p_fluid
	audio = p_audio
	bg_rect = p_bg_rect
	bg_mat = bg_rect.material as ShaderMaterial
	sprites.load_all()
	enter_title()


func enter_title() -> void:
	run_state = RunState.TITLE
	enemies.clear()
	bullets.clear_all()
	brush.reset()
	bridge_raid.active = false
	bridge_raid.done = false
	player_pos = Vector2(450.0, 920.0)
	player_bank = 0.0
	if fluid != null:
		fluid.clear()
	if audio != null:
		audio.play_music("title", 0.6)
	_emit_hud()


func start_slice(start_phase: int = 1) -> void:
	run_state = RunState.PLAYING
	score = 0
	chain = 0
	max_chain = 0
	chain_timer = 0.0
	player_pos = Vector2(450.0, 990.0)
	player_bank = 0.0
	player_lives = 3
	player_bombs = 3
	player_power = 3
	player_weapon = "red"
	player_ink = 0.85
	player_invuln = 1.5
	player_graze = 0
	player_feathers = 0
	mantra_t = 0.0
	brush.reset()
	brush.sealed_total = 0
	bullets.clear_all()
	enemies.clear()
	bridge_raid.active = false
	bridge_raid.done = false
	if fluid != null:
		fluid.clear()
	enter_phase(clampi(start_phase, 1, 3))


func enter_phase(target_phase: int) -> void:
	phase = target_phase
	phase_timer = 0.0
	enemies.clear()
	bullets.clear_all()
	bridge_raid.active = false
	bridge_raid.done = false
	_wave3_sub = 0
	_wave3_timer = 0.0
	_phase_banner_text = phase_names.get(phase, "")
	_phase_banner_t = 2.6

	if phase == 1:
		audio.play_music("stage1", 0.7)
		_spawn_phase1_gate()
		_say("小满", "双炮封路！一笔横斩两座金圈，或用三色火力破阵！", 3.0)
	elif phase == 2:
		player_ink = 1.0
		bridge_raid.start(enemies, bullets, fluid, audio, Callable(self, "_say"))
	elif phase == 3:
		audio.play_music("stage1", 0.7)
		_spawn_phase3_supply()
		_say("小满", "看到紫线了吗？先打供墨盘，相连炮台立刻哑火！", 3.0)


func _spawn_phase1_gate() -> void:
	for sx in [-175.0, 175.0]:
		enemies.append({
			"id": "gate_turret_%d" % int(sx),
			"sprite": "e_turret",
			"name": "山门炮台",
			"pos": Vector2(450.0 + sx, -60.0),
			"target": Vector2(450.0 + sx, 265.0),
			"hp": 115.0,
			"max_hp": 115.0,
			"radius": 28.0,
			"cue": "gate",
			"ai": "turret",
			"age": 0.0,
			"fire_cd": 1.1,
			"dead": false,
			"hit_flash": 0.0,
			"score": 1800,
			"drop": "item_p",
		})
	for i in range(4):
		var side := -1.0 if i % 2 == 0 else 1.0
		enemies.append({
			"id": "gate_hornet_%d" % i,
			"sprite": "e_hornet",
			"pos": Vector2(450.0 + side * (110.0 + float(i) * 55.0), -110.0 - float(i) * 65.0),
			"vel": Vector2(-side * 30.0, 210.0),
			"hp": 22.0,
			"max_hp": 22.0,
			"radius": 18.0,
			"ai": "hornet",
			"age": 0.0,
			"fire_cd": 0.85 + float(i) * 0.25,
			"dead": false,
			"hit_flash": 0.0,
			"score": 400,
			"drop": "item_ink" if i == 3 else "item_medal",
		})


func _spawn_phase3_supply() -> void:
	var supply := {
		"id": "supply_disc",
		"sprite": "e_arraydisc",
		"name": "供墨盘",
		"pos": Vector2(720.0, -70.0),
		"hp": 140.0,
		"max_hp": 140.0,
		"radius": 34.0,
		"ai": "supply",
		"age": 0.0,
		"fire_cd": 1.4,
		"dead": false,
		"hit_flash": 0.0,
		"score": 3200,
		"drop": "item_ink",
	}
	enemies.append(supply)
	for sx in [-255.0, 255.0]:
		enemies.append({
			"id": "linked_turret_%d" % int(sx),
			"sprite": "e_turret",
			"name": "供墨炮台",
			"pos": Vector2(450.0 + sx, -50.0),
			"target": Vector2(450.0 + sx, 255.0),
			"link_to": "supply_disc",
			"disabled": false,
			"hp": 160.0,
			"max_hp": 160.0,
			"radius": 28.0,
			"ai": "turret",
			"age": 0.0,
			"fire_cd": 1.0,
			"dead": false,
			"hit_flash": 0.0,
			"score": 1500,
			"drop": "item_medal",
		})


func _spawn_phase3_cranes() -> void:
	for i in range(4):
		var side := -1.0 if i % 2 == 0 else 1.0
		var tx := 220.0 + float(i) * 155.0
		enemies.append({
			"id": "crane_%d" % i,
			"sprite": "e_crane",
			"pos": Vector2(-50.0 if side < 0 else 950.0, 175.0 + float(i % 2) * 85.0),
			"target": Vector2(tx, 215.0 + float(i % 2) * 70.0),
			"hp": 42.0,
			"max_hp": 42.0,
			"radius": 22.0,
			"ai": "crane",
			"age": 0.0,
			"fire_cd": 0.9 + float(i) * 0.2,
			"dead": false,
			"hit_flash": 0.0,
			"score": 900,
			"drop": "item_p" if i == 1 else "item_medal",
		})
	enemies.append({
		"id": "convoy_chariot",
		"sprite": "e_chariot",
		"name": "重甲运车",
		"pos": Vector2(450.0, -90.0),
		"target": Vector2(450.0, 320.0),
		"hp": 220.0,
		"max_hp": 220.0,
		"radius": 44.0,
		"ai": "chariot",
		"age": 0.0,
		"fire_cd": 1.4,
		"dead": false,
		"hit_flash": 0.0,
		"score": 4200,
		"drop": "item_bomb",
	})


func _say(speaker: String, text: String, duration: float = 2.4) -> void:
	_subtitle_speaker = speaker
	_subtitle_text = text
	_subtitle_t = duration


# ------------------------------------------------------------------ Pointer Input from MainController

func on_pointer_down(play_pos: Vector2) -> void:
	if run_state == RunState.TITLE:
		start_slice(1)
		return
	if run_state != RunState.PLAYING:
		return
	var free_ink := bridge_raid.active and (bridge_raid.waiting or bridge_raid.lifeline_active)
	if brush.begin_pointer(play_pos, player_ink, free_ink, audio):
		if bridge_raid.active:
			bridge_raid.inspect_brush(brush.pts)


func on_pointer_move(play_pos: Vector2) -> void:
	if run_state != RunState.PLAYING or not brush.active or not brush.pointer_mode:
		return
	var free_ink := bridge_raid.active and (bridge_raid.waiting or bridge_raid.lifeline_active)
	var ink_box := [player_ink]
	brush.append_point(play_pos, fluid, free_ink, ink_box)
	player_ink = float(ink_box[0])
	if bridge_raid.active:
		bridge_raid.inspect_brush(brush.pts)


func on_pointer_up(play_pos: Vector2) -> void:
	if run_state != RunState.PLAYING or not brush.active or not brush.pointer_mode:
		return
	on_pointer_move(play_pos)
	_finish_brush()


func _finish_brush() -> void:
	var res := brush.release(enemies, bullets, fluid, audio, bridge_raid, player_pos)
	for e in enemies:
		if not e["dead"] and not e.get("boss", false) and float(e["hp"]) <= 0.0:
			_kill_enemy(e)
	var gain := int(res["score_gain"])
	if gain > 0:
		score += gain
		_bump_chain(maxi(1, int(res["slashed_enemies"]) + int(res["sealed_enemies"])))
	if res["bridge_built"] or res["fireball_riposte"] or res["lifeline_saved"]:
		shake_amt = maxf(shake_amt, 0.35)
		flash_amt = maxf(flash_amt, 0.25)
		flash_col = Color(0.75, 1.0, 0.92)


func _keyboard_brush_origin(axis: Vector2) -> Vector2:
	if bridge_raid.active:
		if bridge_raid.waiting:
			return Vector2(BridgeRaid.RIGHT_BANK if axis.x < 0.0 else BridgeRaid.LEFT_BANK, BridgeRaid.DECK_Y)
		if bridge_raid.lifeline_active:
			return bridge_raid.lifeline_to if axis.x < 0.0 else bridge_raid.lifeline_from
		if not bridge_raid.attack.is_empty() and bridge_raid.attack.get("active", false):
			var mid: Vector2 = (Vector2(bridge_raid.attack["launch_pos"]) + Vector2(bridge_raid.attack["target_pos"])) * 0.5
			return Vector2(clampf(mid.x + (155.0 if axis.x < 0.0 else -155.0), 30.0, PLAY_W - 30.0), mid.y)
	for e in enemies:
		if not e["dead"] and e.get("cue", "") == "gate":
			return Vector2(float(e["pos"].x) + (68.0 if axis.x < 0.0 else -68.0), float(e["pos"].y))
	return player_pos


# ------------------------------------------------------------------ Fixed 60 Hz Step & Visual Update

func step_simulation(real_dt: float, synthetic_input: Dictionary = {}) -> void:
	real_time += real_dt
	frame_ms = lerpf(frame_ms, real_dt * 1000.0, 0.12)
	_fps_acc += real_dt
	_fps_frames += 1
	if _fps_acc >= 0.4:
		avg_fps = float(_fps_frames) / _fps_acc
		_fps_acc = 0.0
		_fps_frames = 0

	if _subtitle_t > 0.0:
		_subtitle_t = maxf(0.0, _subtitle_t - real_dt)
	if _phase_banner_t > 0.0:
		_phase_banner_t = maxf(0.0, _phase_banner_t - real_dt)

	flash_amt = maxf(0.0, flash_amt - real_dt * 2.4)
	ca_amt = maxf(0.0, ca_amt - real_dt * 3.0)
	shake_amt = maxf(0.0, shake_amt - real_dt * 2.8)
	last_shake_uv = Vector2(randf_range(-1, 1), randf_range(-1, 1)) * shake_amt * 0.014 if shake_amt > 0.005 else Vector2.ZERO

	if run_state == RunState.TITLE:
		scroll += 110.0 * real_dt
		world_time += real_dt
		player_pos = Vector2(450.0 + sin(world_time * 1.1) * 42.0, 880.0 + sin(world_time * 2.2) * 14.0)
		if fluid != null:
			fluid.splat(player_pos + Vector2(0.0, 44.0), 18.0, Vector2(0.0, 200.0), false, Color(0.06, 0.04, 0.05, 0.18), Color(1.4, 0.48, 0.14, 0.35))
			fluid.step(real_dt)
		_update_bg_shader()
		queue_redraw()
		_emit_hud()
		return

	if run_state != RunState.PLAYING:
		_update_bg_shader()
		queue_redraw()
		return

	# Read input (keyboard + gamepad, or synthetic test input)
	var axis := Vector2(
		synthetic_input.get("axis_x", Input.get_axis(&"move_left", &"move_right")),
		synthetic_input.get("axis_y", Input.get_axis(&"move_up", &"move_down"))
	)
	if axis.length() > 1.0:
		axis = axis.normalized()

	var focus_down: bool = synthetic_input.get("focus", Input.is_action_pressed(&"focus"))
	var brush_down: bool = synthetic_input.get("brush", Input.is_action_pressed(&"brush"))
	var brush_just: bool = synthetic_input.get("brush_just", Input.is_action_just_pressed(&"brush"))
	var shoot_down: bool = synthetic_input.get("shoot", auto_fire or Input.is_action_pressed(&"shoot"))
	var bomb_just: bool = synthetic_input.get("bomb_just", Input.is_action_just_pressed(&"bomb"))
	var guard_just: bool = synthetic_input.get("guard_just", Input.is_action_just_pressed(&"guard"))

	# Weapon selection
	if synthetic_input.has("weapon"):
		_set_weapon(String(synthetic_input["weapon"]))
	elif Input.is_action_just_pressed(&"weapon_red"):
		_set_weapon("red")
	elif Input.is_action_just_pressed(&"weapon_blue"):
		_set_weapon("blue")
	elif Input.is_action_just_pressed(&"weapon_purple"):
		_set_weapon("purple")
	elif Input.is_action_just_pressed(&"weapon_next"):
		var idx := (WEAPON_CYCLE.find(player_weapon) + 1) % WEAPON_CYCLE.size()
		_set_weapon(WEAPON_CYCLE[idx])

	# Keyboard / Gamepad brush lifecycle
	var free_ink := bridge_raid.active and (bridge_raid.waiting or bridge_raid.lifeline_active)
	if not brush.active and brush_just:
		if brush.begin_keyboard(_keyboard_brush_origin(axis), player_ink, free_ink, audio):
			if bridge_raid.active:
				bridge_raid.inspect_brush(brush.pts)

	var ink_box := [player_ink]
	var auto_release := brush.update(real_dt, axis, fluid, free_ink, ink_box)
	player_ink = float(ink_box[0])
	if brush.active:
		if bridge_raid.active:
			bridge_raid.inspect_brush(brush.pts)
		if auto_release or (not brush.pointer_mode and not brush_down):
			_finish_brush()

	# Combat clock (0.25x bullet time while brush is held!)
	var time_scale := BrushSystem.SLOW_SCALE if brush.active else 1.0
	var dt := real_dt * time_scale
	world_time += dt
	phase_timer += dt
	scroll += (45.0 if bridge_raid.active else 145.0) * dt

	# Passive ink regen
	if not brush.active:
		player_ink = minf(1.0, player_ink + (0.14 if bridge_raid.active else 0.085) * dt)

	# Focus slow-fly + 3-feather graze burst release on tap
	if focus_down and not _prev_focus_down and player_feathers >= 3:
		_trigger_graze_burst()
	_prev_focus_down = focus_down
	player_focus = focus_down
	player_focus_vis = lerpf(player_focus_vis, 1.0 if player_focus else 0.0, clampf(real_dt * 12.0, 0.0, 1.0))

	# Player flight (keyboard steers brush when keyboard-brushing, otherwise flies Zhuque)
	if not (brush.active and not brush.pointer_mode):
		var spd := FOCUS_SPEED if player_focus else PLAYER_SPEED
		player_pos += axis * spd * real_dt
		player_pos.x = clampf(player_pos.x, 34.0, PLAY_W - 34.0)
		player_pos.y = clampf(player_pos.y, 44.0, PLAY_H - 44.0)
		player_bank = lerpf(player_bank, axis.x, clampf(real_dt * 10.0, 0.0, 1.0))

	if player_invuln > 0.0:
		player_invuln = maxf(0.0, player_invuln - dt)
	if player_guard_t > 0.0:
		player_guard_t = maxf(0.0, player_guard_t - real_dt)
	if player_guard_cd > 0.0:
		player_guard_cd = maxf(0.0, player_guard_cd - real_dt)
	if chain_timer > 0.0:
		chain_timer = maxf(0.0, chain_timer - dt)
		if chain_timer <= 0.0:
			chain = 0

	# Guard parry (E / L3)
	if guard_just and player_guard_cd <= 0.0 and player_ink >= 0.14:
		_trigger_guard()

	# Mantra / Assist Bridge (X / K / B)
	if bomb_just:
		if bridge_raid.active and bridge_raid.waiting and bridge_raid.elapsed >= 4.0:
			bridge_raid.assist_build()
		elif player_bombs > 0 and mantra_t <= 0.0:
			_trigger_mantra()

	if mantra_t > 0.0:
		_step_mantra(dt)

	# Engine ink slipstream splat
	if fluid != null and fmod(real_time, 0.032) < real_dt:
		var wc: Color = WEAPON_COLORS[player_weapon]
		fluid.splat(player_pos + Vector2(0.0, 38.0), 14.0, Vector2(-player_bank * 60.0, 210.0), false, Color(0.05, 0.05, 0.07, 0.14), Color(wc.r * 0.45, wc.g * 0.45, wc.b * 0.45, 0.6))

	# Player 3-color weapons
	_step_player_weapons(dt, shoot_down)

	# Update enemies & bridge raid
	if bridge_raid.active:
		bridge_raid.update(dt, brush.active)
	_step_enemies(dt)

	# Update bullets, ink walls, items & collisions
	var bstats := bullets.update(dt, enemies, player_pos, fluid)
	if int(bstats["wall_blocks"]) > 0:
		audio.play_sfx("ricochet", -3.0)
		score += int(bstats["wall_blocks"]) * 180
	if bstats["wall_fireball"]:
		audio.play_sfx("counter_success", 0.5)
		score += 3500
		_bump_chain(3)

	_resolve_combat_collisions(dt)
	_check_phase_progression(dt)

	if fluid != null:
		fluid.step(real_dt)

	_update_bg_shader()
	queue_redraw()
	_emit_hud()


func _set_weapon(w: String) -> void:
	if w == player_weapon:
		return
	player_weapon = w
	audio.play_sfx("slash", -4.0, 0.06)


func _trigger_guard() -> void:
	player_guard_t = 0.34
	player_guard_cd = 0.85
	player_ink = maxf(0.0, player_ink - 0.14)
	audio.play_sfx("guard", 0.0)
	audio.play_voice("xiaoman-guard", 1.2)
	bullets.spawn_shockwave(player_pos, 150.0, 0.7, 0.28)
	var reflected := 0
	var close_parry := false
	for b in bullets.enemy_bullets:
		if b["dead"] or b["hard"] or b["shape"] == "fireball":
			continue
		var d := Vector2(b["pos"]).distance_to(player_pos)
		if d <= 105.0:
			if d <= 48.0:
				close_parry = true
			b["dead"] = true
			reflected += 1
			var aim := (Vector2(b["pos"]) - player_pos).normalized()
			bullets.spawn_player_shot(b["pos"], aim * 780.0, 26.0, "arrow", 12.0, true)
			bullets.spawn_burst(b["pos"], 5, 160.0, Color(0.5, 1.9, 1.6), 0.3, 3.5)
	if close_parry:
		player_ink = minf(1.0, player_ink + 0.08) # 擦身反弹返墨
	if reflected > 0:
		audio.play_sfx("counter_success", 0.0)
		score += reflected * 350
		_bump_chain(reflected)


func _trigger_graze_burst() -> void:
	player_feathers = 0
	audio.play_sfx("counter", 0.5)
	bullets.spawn_shockwave(player_pos, 190.0, 0.85, 0.32)
	for i in range(-2, 3):
		var ang := -PI * 0.5 + float(i) * 0.22
		bullets.spawn_player_shot(player_pos + Vector2(0, -24), Vector2(cos(ang), sin(ang)) * 960.0, 38.0, "feather", 14.0, true)
	if fluid != null:
		fluid.splat(player_pos, 48.0, Vector2(0.0, -360.0), false, Color(0.08, 0.06, 0.04, 0.4), Color(2.3, 1.8, 0.45, 1.0))


func _trigger_mantra() -> void:
	player_bombs -= 1
	mantra_t = 1.85
	mantra_color = player_weapon
	mantra_origin = player_pos
	player_invuln = maxf(player_invuln, 2.2)
	shake_amt = 0.65
	flash_amt = 0.42
	flash_col = WEAPON_COLORS[mantra_color]
	ca_amt = 0.5
	audio.play_sfx("mantra_start", 1.0)
	audio.play_sfx("bomb_" + mantra_color, 0.5)
	audio.trigger_focus_cue("spell", 1.9)
	bullets.clear_enemy_bullets(true, true)
	bullets.spawn_shockwave(player_pos, 520.0, 1.5, 0.65)
	if fluid != null:
		var wc: Color = WEAPON_COLORS[mantra_color]
		fluid.splat(player_pos, 110.0, Vector2(680.0, 0.0), true, Color(0.05, 0.06, 0.08, 0.82), Color(wc.r * 1.1, wc.g * 1.1, wc.b * 1.1, 1.0))


func _step_mantra(dt: float) -> void:
	mantra_t = maxf(0.0, mantra_t - dt)
	bullets.clear_enemy_bullets(true, true)
	var wc: Color = WEAPON_COLORS[mantra_color]
	if fluid != null and fmod(mantra_t, 0.08) < dt:
		var p := Vector2(randf_range(160.0, 740.0), randf_range(180.0, 920.0))
		fluid.splat(p, 65.0, Vector2(0.0, -320.0), false, Color(0.05, 0.05, 0.07, 0.35), Color(wc.r * 0.9, wc.g * 0.9, wc.b * 0.9, 0.9))
	for e in enemies:
		if e["dead"] or e.get("decorative", false):
			continue
		e["hp"] = float(e["hp"]) - 110.0 * dt
		e["hit_flash"] = 0.7


func _step_player_weapons(dt: float, shooting: bool) -> void:
	_beam_active = false
	_lightning_arcs.clear()
	_fire_cd = maxf(0.0, _fire_cd - dt)
	if not shooting:
		return

	var muzzle := player_pos + sprites.get_anchor("player", "gun", Vector2(0.0, -38.0))
	if player_weapon == "red":
		# 火羽：横排扇面散射，集中时收拢
		if _fire_cd <= 0.0:
			_fire_cd = 0.095
			var count := 5 if player_power >= 3 else 3
			var spread_mul := 0.56 if player_focus else 1.0
			var angles := [0.0, 0.09, -0.09, 0.19, -0.19]
			for i in range(count):
				var a := -PI * 0.5 + float(angles[i]) * spread_mul
				bullets.spawn_player_shot(muzzle + Vector2(float(angles[i]) * 26.0, 0.0), Vector2(cos(a), sin(a)) * 1240.0, 11.5 + float(player_power) * 1.4, "red", 11.0, false)
			audio.play_sfx("shot_red", -11.0, 0.07, 65)

	elif player_weapon == "blue":
		# 青龙光束：高穿深持续主炮，集中时加粗增伤
		_beam_active = true
		var beam_r := 14.0 + float(player_power) * 2.5 + (6.0 if player_focus else 0.0)
		var dps := (145.0 + float(player_power) * 18.0) * (1.25 if player_focus else 1.0)
		_beam_end_y = -60.0
		for e in enemies:
			if e["dead"] or e.get("decorative", false):
				continue
			var ep: Vector2 = e["pos"]
			if ep.y < muzzle.y and absf(ep.x - muzzle.x) <= beam_r + float(e.get("radius", 24.0)):
				e["hp"] = float(e["hp"]) - dps * dt
				e["hit_flash"] = 0.5
				if fmod(world_time, 0.07) < dt:
					bullets.spawn_burst(Vector2(muzzle.x, ep.y + 12.0), 3, 140.0, Color(0.25, 1.85, 1.65), 0.2, 3.0)
		if _fire_cd <= 0.0:
			_fire_cd = 0.14
			audio.play_sfx("shot_blue", -12.0, 0.04, 110)

	elif player_weapon == "purple":
		# 紫微雷弧：追踪链式闪电，最多连跳 3..5 个敌机
		var max_chain_n := mini(5, 2 + int(player_power / 2))
		var live: Array[Dictionary] = []
		for e in enemies:
			if not e["dead"] and not e.get("decorative", false):
				live.append(e)
		if live.is_empty():
			# 未锁定时放出三束短雷
			for ox in [-58.0, 0.0, 58.0]:
				_lightning_arcs.append(_build_jagged_arc(muzzle, muzzle + Vector2(ox, -240.0), 7))
		else:
			var cur_pos := muzzle
			var visited := {}
			var dps := 115.0 + float(player_power) * 14.0
			for hop in range(max_chain_n):
				var best_e: Dictionary = {}
				var best_d := 760.0 * 760.0
				for e in live:
					if visited.has(e["id"]):
						continue
					var d := cur_pos.distance_squared_to(e["pos"])
					if d < best_d:
						best_d = d
						best_e = e
				if best_e.is_empty():
					break
				visited[best_e["id"]] = true
				_lightning_arcs.append(_build_jagged_arc(cur_pos, best_e["pos"], 9))
				best_e["hp"] = float(best_e["hp"]) - dps * pow(0.84, float(hop)) * dt
				best_e["hit_flash"] = 0.55
				cur_pos = best_e["pos"]
		if _fire_cd <= 0.0:
			_fire_cd = 0.16
			audio.play_sfx("shot_purple", -11.0, 0.08, 120)


func _build_jagged_arc(a: Vector2, b: Vector2, segs: int) -> PackedVector2Array:
	var arr := PackedVector2Array()
	var dir := b - a
	var perp := Vector2(-dir.y, dir.x).normalized()
	for i in range(segs + 1):
		var u := float(i) / float(segs)
		var jitter := 0.0 if (i == 0 or i == segs) else sin(u * 19.0 + real_time * 42.0 + float(i) * 2.7) * 14.0 * sin(u * PI)
		arr.append(a.lerp(b, u) + perp * jitter)
	return arr


func _step_enemies(dt: float) -> void:
	for e in enemies:
		if e["dead"]:
			continue
		e["hit_flash"] = maxf(0.0, float(e["hit_flash"]) - dt * 5.0)
		if e.get("boss", false):
			continue

		e["age"] = float(e["age"]) + dt
		var ai: String = e.get("ai", "")

		if ai == "turret":
			var target: Vector2 = e["target"]
			e["pos"] = Vector2(e["pos"]).lerp(target, clampf(dt * 4.2, 0.0, 1.0))
			if e.get("disabled", false):
				continue
			e["fire_cd"] = float(e["fire_cd"]) - dt
			if e["fire_cd"] <= 0.0 and float(e["pos"].y) > 120.0:
				e["fire_cd"] = 1.45
				var aim := (player_pos - Vector2(e["pos"])).normalized()
				for k in range(-1, 2):
					var v := aim.rotated(float(k) * 0.22) * 225.0
					bullets.spawn_enemy_bullet(e["pos"], v, "crystal", "amber", 8.0)
				audio.play_sfx("shot_blue", -9.0)

		elif ai == "hornet":
			var v: Vector2 = e["vel"]
			e["pos"] = Vector2(e["pos"]) + v * dt
			e["fire_cd"] = float(e["fire_cd"]) - dt
			if e["fire_cd"] <= 0.0 and float(e["pos"].y) > 40.0 and float(e["pos"].y) < 760.0:
				e["fire_cd"] = 1.8
				var aim := (player_pos - Vector2(e["pos"])).normalized()
				bullets.spawn_enemy_bullet(e["pos"], aim * 245.0, "rice", "cyan", 7.0)
			if float(e["pos"].y) > PLAY_H + 80.0:
				e["dead"] = true

		elif ai == "supply":
			var age: float = e["age"]
			var tx := 450.0 + sin(age * 1.15 + 0.6) * 260.0
			var ty := lerpf(165.0, 315.0, clampf(age / 1.5, 0.0, 1.0)) + cos(age * 2.1) * 22.0
			e["pos"] = Vector2(e["pos"]).lerp(Vector2(tx, ty), clampf(dt * 3.5, 0.0, 1.0))
			e["fire_cd"] = float(e["fire_cd"]) - dt
			if e["fire_cd"] <= 0.0:
				e["fire_cd"] = 1.85
				for k in range(8):
					var a := float(k) * TAU / 8.0 + age * 0.5
					bullets.spawn_enemy_bullet(e["pos"], Vector2(cos(a), sin(a)) * 155.0, "orb", "magenta", 8.0)

		elif ai == "crane":
			var target: Vector2 = e["target"]
			e["pos"] = Vector2(e["pos"]).lerp(target, clampf(dt * 3.0, 0.0, 1.0))
			e["fire_cd"] = float(e["fire_cd"]) - dt
			if e["fire_cd"] <= 0.0:
				e["fire_cd"] = 1.65
				for k in range(9):
					var a := float(k) * TAU / 9.0 + float(e["age"]) * 0.4
					bullets.spawn_enemy_bullet(e["pos"], Vector2(cos(a), sin(a)) * 145.0, "orb", "magenta", 7.5)

		elif ai == "chariot":
			var target: Vector2 = e["target"]
			e["pos"] = Vector2(e["pos"]).lerp(target, clampf(dt * 2.4, 0.0, 1.0))
			e["fire_cd"] = float(e["fire_cd"]) - dt
			if e["fire_cd"] <= 0.0:
				e["fire_cd"] = 1.35
				var aim := (player_pos - Vector2(e["pos"])).normalized()
				for k in range(-2, 3):
					bullets.spawn_enemy_bullet(e["pos"] + Vector2(0, 26), aim.rotated(float(k) * 0.18) * 210.0, "crystal", "amber", 8.5)

		if float(e["hp"]) <= 0.0:
			_kill_enemy(e)


func _kill_enemy(e: Dictionary) -> void:
	if e["dead"]:
		return
	e["dead"] = true
	score += int(e.get("score", 500)) * maxi(1, mini(chain, 8))
	_bump_chain(1)
	var p: Vector2 = e["pos"]
	audio.play_sfx("explode_m" if float(e.get("max_hp", 40.0)) >= 100.0 else "explode_s", -1.0)
	bullets.spawn_burst(p, 18, 240.0, Color(1.9, 0.95, 0.28), 0.48, 5.0)
	bullets.spawn_shockwave(p, 190.0, 0.85, 0.34)
	if fluid != null:
		fluid.splat(p, 48.0, Vector2(360.0, 0.0), true, Color(0.06, 0.07, 0.09, 0.65), Color(1.9, 0.9, 0.25, 0.95))

	var drop: String = e.get("drop", "")
	if not drop.is_empty():
		bullets.spawn_item(drop, p)

	# 供墨盘被击破：立刻断开紫线、清弹化金、令相连炮台哑火！
	if e.get("id", "") == "supply_disc":
		bullets.clear_enemy_bullets(true, false)
		bullets.spawn_shockwave(p, 360.0, 1.2, 0.5)
		audio.play_sfx("counter_success", 0.5)
		for other in enemies:
			if not other["dead"] and other.get("link_to", "") == "supply_disc":
				other["disabled"] = true
				other["hp"] = minf(float(other["hp"]), 20.0)
				bullets.spawn_burst(other["pos"], 14, 180.0, Color(0.35, 1.85, 1.65), 0.4, 4.5)
		_say("小满", "供墨盘断了！两侧炮台全部哑火！", 2.4)


func _resolve_combat_collisions(_dt: float) -> void:
	# 1. Player shots -> Enemies (using baked 4px pixel collision masks!)
	for s in bullets.player_shots:
		if s["dead"]:
			continue
		for e in enemies:
			if e["dead"] or e.get("decorative", false):
				continue
			if sprites.hit_test_mask(e["sprite"], e["pos"], s["pos"], float(s["radius"])):
				s["dead"] = true
				e["hp"] = float(e["hp"]) - float(s["dmg"])
				e["hit_flash"] = 0.8
				bullets.spawn_burst(s["pos"], 4, 140.0, Color(2.0, 1.2, 0.45), 0.22, 3.0)
				audio.play_sfx("hit", -11.0, 0.08, 45)
				if float(e["hp"]) <= 0.0 and not e.get("boss", false):
					_kill_enemy(e)
				break

	# 2. Enemy bullets -> Player graze & hitbox
	for b in bullets.enemy_bullets:
		if b["dead"] or b["caught"] or b["shape"] == "fireball":
			continue
		var d := Vector2(b["pos"]).distance_to(player_pos)
		if not b["grazed"] and d <= GRAZE_RADIUS + float(b["radius"]):
			b["grazed"] = true
			player_graze += 1
			player_feathers = mini(3, player_feathers + 1)
			player_ink = minf(1.0, player_ink + 0.025)
			score += 150
			audio.play_sfx("graze", -4.0, 0.1, 45)
			bullets.spawn_burst(player_pos.lerp(b["pos"], 0.5), 4, 120.0, Color(2.2, 1.85, 0.55), 0.25, 3.0)

		if player_invuln <= 0.0 and player_guard_t <= 0.0 and d <= HIT_RADIUS + float(b["radius"]) * 0.68:
			b["dead"] = true
			_damage_player()
			break

	# 3. Item pickup
	for it in bullets.items:
		if it["dead"]:
			continue
		if Vector2(it["pos"]).distance_to(player_pos) <= 38.0:
			it["dead"] = true
			var kind: String = it["kind"]
			if kind == "item_p":
				player_power = mini(8, player_power + 1)
				score += 1000
				audio.play_sfx("extend", -2.0)
			elif kind == "item_ink":
				player_ink = minf(1.0, player_ink + 0.35)
				score += 400
				audio.play_sfx("water", -4.0)
			elif kind == "item_bomb":
				player_bombs = mini(5, player_bombs + 1)
				score += 1200
				audio.play_sfx("item", 0.0)
			else:
				score += 500
				audio.play_sfx("medal", -4.0)


func _damage_player() -> void:
	player_lives -= 1
	player_invuln = 2.4
	chain = 0
	shake_amt = 0.75
	ca_amt = 0.6
	flash_amt = 0.45
	flash_col = Color(1.0, 0.28, 0.20)
	audio.play_sfx("explode_l", 0.5)
	bullets.clear_enemy_bullets(false, true)
	bullets.spawn_shockwave(player_pos, 320.0, 1.3, 0.48)
	if fluid != null:
		fluid.splat(player_pos, 84.0, Vector2(540.0, 0.0), true, Color(0.14, 0.03, 0.03, 0.75), Color(2.0, 0.38, 0.18, 1.0))
	if player_lives <= 0:
		run_state = RunState.GAMEOVER
		_emit_hud()


func _bump_chain(amount: int) -> void:
	chain += amount
	max_chain = maxi(max_chain, chain)
	chain_timer = 2.6


func _check_phase_progression(dt: float) -> void:
	var live_count := 0
	for e in enemies:
		if not e["dead"]:
			live_count += 1

	if phase == 1:
		if live_count == 0 or phase_timer > 18.0:
			bullets.clear_enemy_bullets(true, false)
			bullets.spawn_item("item_p", Vector2(player_pos.x, maxf(180.0, player_pos.y - 90.0)))
			enter_phase(2)
	elif phase == 2:
		if bridge_raid.done:
			enter_phase(3)
	elif phase == 3:
		if _wave3_sub == 0 and (live_count == 0 or phase_timer > 12.0):
			_wave3_sub = 1
			_wave3_timer = 0.0
			_spawn_phase3_cranes()
			_say("小满", "纸鹤放慢弹了，画圈封敌或切三色火力收官！", 2.8)
		elif _wave3_sub == 1:
			_wave3_timer += dt
			if live_count == 0 or _wave3_timer > 22.0:
				run_state = RunState.CLEAR
				audio.play_music("clear", 0.8)
				_emit_hud()


# ------------------------------------------------------------------ Dynamic Lighting & Drawing

func _update_bg_shader() -> void:
	if bg_mat == null:
		return
	bg_mat.set_shader_parameter("u_scroll", scroll)
	bg_mat.set_shader_parameter("u_time", world_time)
	bg_mat.set_shader_parameter("u_morning", clampf(0.32 + scroll / 9000.0, 0.32, 0.85))
	bg_mat.set_shader_parameter("u_corrupt", 0.55 if bridge_raid.active else 0.0)

	var lpos: Array[Vector4] = []
	var lcol: Array[Vector4] = []
	# Player weapon glow
	var wc: Color = WEAPON_COLORS[player_weapon]
	lpos.append(Vector4(player_pos.x, player_pos.y - 24.0, 145.0, 0.48))
	lcol.append(Vector4(wc.r, wc.g, wc.b, 1.0))

	# Bridge lanterns & fireball
	if bridge_raid.active:
		lpos.append(Vector4(BridgeRaid.LEFT_BANK, BridgeRaid.DECK_Y, 155.0, 0.72))
		lcol.append(Vector4(0.35, 1.5, 1.2, 1.0) if bridge_raid.left_lit else Vector4(1.6, 1.05, 0.32, 1.0))
		lpos.append(Vector4(BridgeRaid.RIGHT_BANK, BridgeRaid.DECK_Y, 155.0, 0.72))
		lcol.append(Vector4(0.35, 1.5, 1.2, 1.0) if bridge_raid.right_lit else Vector4(1.6, 1.05, 0.32, 1.0))
		if not bridge_raid.attack.is_empty():
			var b: Dictionary = bridge_raid.attack.get("bullet", {})
			if not b.is_empty() and not b["dead"]:
				lpos.append(Vector4(b["pos"].x, b["pos"].y, 185.0, 0.95))
				lcol.append(Vector4(2.1, 0.82, 0.22, 1.0))

	# Sample active player shots / enemy explosions up to 16 lights
	for i in range(0, bullets.player_shots.size(), 4):
		if lpos.size() >= 12:
			break
		var s := bullets.player_shots[i]
		lpos.append(Vector4(s["pos"].x, s["pos"].y, 68.0, 0.16))
		lcol.append(Vector4(wc.r, wc.g, wc.b, 1.0))

	var count := lpos.size()
	while lpos.size() < 16:
		lpos.append(Vector4.ZERO)
		lcol.append(Vector4.ZERO)
	bg_mat.set_shader_parameter("u_light_count", count)
	bg_mat.set_shader_parameter("u_light_pos", lpos)
	bg_mat.set_shader_parameter("u_light_col", lcol)


func _draw() -> void:
	# 1. Bridge landscape & workers (behind aircraft & bullets)
	if bridge_raid.active:
		bridge_raid.draw_backdrop(self, sprites, world_time)

	# 2. Supply disc purple energy links (供墨盘紫线)
	var supply_pos := Vector2.ZERO
	var has_supply := false
	for e in enemies:
		if not e["dead"] and e.get("id", "") == "supply_disc":
			supply_pos = e["pos"]
			has_supply = true
			break
	if has_supply:
		for e in enemies:
			if not e["dead"] and e.get("link_to", "") == "supply_disc" and not e.get("disabled", false):
				var arc := _build_jagged_arc(supply_pos, e["pos"], 10)
				draw_polyline(arc, Color(0.14, 0.04, 0.24, 0.85), 9.0, true)
				draw_polyline(arc, Color(1.55, 0.45, 2.2, 0.95), 3.4, true)

	# 3. Enemies (normal + gate golden slash rings)
	for e in enemies:
		if e["dead"] or e.get("boss", false):
			continue
		var ep: Vector2 = e["pos"]
		var flash := float(e["hit_flash"])
		var alpha := 0.45 if e.get("disabled", false) else 1.0
		var mod := Color(1.0 + flash * 1.2, 1.0 + flash * 1.0, 1.0 + flash * 0.7, alpha)
		var frame := int(world_time * 8.0)
		sprites.draw_sprite(self, e["sprite"], ep, frame, 0.0, Vector2.ONE, mod, 1.1)
		if e.get("cue", "") == "gate":
			var r := 42.0 + 4.0 * sin(world_time * 7.0)
			draw_arc(ep, r, 0.0, TAU, 32, Color(2.1, 1.65, 0.42, 0.92), 3.5, true)
		if float(e["hp"]) < float(e["max_hp"]) and not e.get("disabled", false):
			var bw := 48.0
			var ratio := clampf(float(e["hp"]) / float(e["max_hp"]), 0.0, 1.0)
			draw_rect(Rect2(ep.x - bw * 0.5, ep.y - 36.0, bw, 4.5), Color(0.08, 0.07, 0.08, 0.85))
			draw_rect(Rect2(ep.x - bw * 0.5, ep.y - 36.0, bw * ratio, 4.5), Color(1.85, 0.45, 0.25, 0.95))

	# 4. Devourer foreground boss & fireball aim line
	if bridge_raid.active:
		bridge_raid.draw_foreground(self, sprites, world_time)

	# 5. Player beams & purple chaining lightning
	var muzzle := player_pos + sprites.get_anchor("player", "gun", Vector2(0.0, -38.0))
	if _beam_active:
		var bw := 16.0 + float(player_power) * 2.4 + (7.0 if player_focus else 0.0)
		draw_line(muzzle, Vector2(muzzle.x, _beam_end_y), Color(0.08, 0.55, 0.65, 0.55), bw * 1.6, true)
		draw_line(muzzle, Vector2(muzzle.x, _beam_end_y), Color(0.22, 1.75, 1.55, 0.92), bw * 0.85, true)
		draw_line(muzzle, Vector2(muzzle.x, _beam_end_y), Color(2.2, 2.6, 2.5, 1.0), bw * 0.32, true)
	for arc in _lightning_arcs:
		draw_polyline(arc, Color(0.75, 0.18, 1.55, 0.65), 11.0, true)
		draw_polyline(arc, Color(1.65, 0.65, 2.4, 0.98), 4.2, true)
		draw_polyline(arc, Color(2.5, 2.2, 2.7, 1.0), 1.8, true)

	# 6. Mantra 3-color burst spectacle
	if mantra_t > 0.0:
		var u := 1.0 - mantra_t / 1.85
		var wc: Color = WEAPON_COLORS[mantra_color]
		var rad := lerpf(60.0, 560.0, u)
		var ma := sin(u * PI)
		draw_arc(mantra_origin, rad, 0.0, TAU, 48, Color(wc.r, wc.g, wc.b, ma * 0.9), 12.0 * (1.0 - u) + 3.0, true)
		draw_arc(mantra_origin, rad * 0.68, 0.0, TAU, 36, Color(2.4, 2.2, 1.7, ma * 0.7), 4.0, true)

	# 7. Player Zhuque aircraft + focus hitbox + guard shield + graze feathers
	var inv_blink := player_invuln <= 0.0 or fmod(real_time * 20.0, 2.0) < 1.3
	if inv_blink:
		# Shadow
		sprites.draw_sprite(self, "player_shadow", player_pos + Vector2(18.0, 24.0), 0, player_bank * 0.15, Vector2(0.82, 0.82), Color(0, 0, 0, 0.38))
		# Pick bank row frame from 16-frame Zhuque sheet (row 0 = straight, row 1 = left, row 3 = right)
		var base_f := 0
		if player_bank < -0.25:
			base_f = 4
		elif player_bank > 0.25:
			base_f = 12
		var pf := base_f + (int(real_time * 10.0) % 4)
		sprites.draw_sprite(self, "player", player_pos, pf, player_bank * 0.08, Vector2(0.86, 0.86), Color.WHITE, 0.6)

		# Focus glowing hitbox core (always razor-clear!)
		if player_focus_vis > 0.04:
			sprites.draw_sprite(self, "player_focus", player_pos, 0, real_time * 2.2, Vector2.ONE, Color(1, 1, 1, player_focus_vis), 1.4)
			draw_circle(player_pos, HIT_RADIUS + 1.5, Color(0.15, 0.95, 1.0, player_focus_vis))
			draw_circle(player_pos, HIT_RADIUS * 0.6, Color(2.5, 2.5, 2.5, player_focus_vis))

		# Guard parry ink ring
		if player_guard_t > 0.0:
			var ga := clampf(player_guard_t / 0.34, 0.0, 1.0)
			draw_arc(player_pos, 96.0 * (1.1 - 0.2 * ga), 0.0, TAU, 36, Color(0.42, 1.95, 1.65, ga), 6.0, true)

		# Floating golden graze feathers orbiting Zhuque
		for fi in range(player_feathers):
			var fa := real_time * 3.4 + float(fi) * TAU / 3.0
			var fp := player_pos + Vector2(cos(fa) * 34.0, sin(fa) * 24.0)
			draw_circle(fp, 5.5, Color(2.4, 1.85, 0.45, 0.95))
			draw_circle(fp, 2.6, Color(2.8, 2.6, 2.0, 1.0))

	# 8. Bullets, ink walls, items & particles
	bullets.draw(self, sprites, world_time)

	# 9. Active & fading calligraphy brush strokes + brush tip
	brush.draw(self, sprites, real_time)


func _emit_hud() -> void:
	var boss_info := {}
	if bridge_raid.active and not bridge_raid.beast.is_empty() and not bridge_raid.beast["dead"]:
		boss_info = {
			"name": "吞桥兽",
			"hp": clampf(float(bridge_raid.beast["hp"]) / float(bridge_raid.beast["max_hp"]), 0.0, 1.0),
			"rescued": bridge_raid.rescued_count,
			"ripostes": bridge_raid.riposte_count,
		}
	var hint := bridge_raid.hint_text if bridge_raid.active else (
		"一笔横斩两座金圈炮台，或用 1/2/3 切换三色火力" if phase == 1 else
		"优先击破紫线相连的供墨盘；纸鹤慢弹可用画圈封敌反击"
	)
	hud_updated.emit({
		"state": run_state,
		"phase": phase,
		"phase_name": phase_names.get(phase, ""),
		"score": score,
		"chain": chain,
		"max_chain": max_chain,
		"lives": player_lives,
		"bombs": player_bombs,
		"power": player_power,
		"weapon": player_weapon,
		"weapon_name": WEAPON_NAMES[player_weapon],
		"ink": player_ink,
		"graze": player_graze,
		"feathers": player_feathers,
		"rescued": bridge_raid.rescued_count,
		"ripostes": bridge_raid.riposte_count,
		"sealed": brush.sealed_total,
		"boss": boss_info,
		"hint": hint,
		"subtitle_speaker": _subtitle_speaker if _subtitle_t > 0.0 else "",
		"subtitle_text": _subtitle_text if _subtitle_t > 0.0 else "",
		"banner": _phase_banner_text if _phase_banner_t > 0.0 else "",
		"fps": avg_fps,
		"frame_ms": frame_ms,
		"bullets": bullets.enemy_bullets.size() + bullets.player_shots.size(),
		"fluid_backend": fluid.backend_label if fluid != null else "None",
		"fluid_sleep": fluid.is_sleeping if fluid != null else true,
		"fluid_ms": fluid.active_gpu_ms if fluid != null else 0.0,
		"sprites_loaded": sprites.loaded_count,
		"quality": fluid.quality if fluid != null else "ultra",
	})
