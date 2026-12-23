class_name Player
extends Node2D
## 自机「朱雀」（小满的笔形机）：机首 + 左右飞羽 + 肩甲 + 龙骨拼成的纸片骨架，随横移倾斜、收翅。
## 移动用真实时间（执笔慢镜时自机不变慢），开火和子弹属于战场时间。
## 拼装公式自网页版 src/game/player.ts 移植。

const SPEED: float = 420.0
const FOCUS_SPEED: float = 200.0
## 中弹判定半径与擦弹半径。
const HIT_RADIUS: float = 3.2
const GRAZE_RADIUS: float = 26.0
const MIN_X: float = 26.0
const MAX_X: float = 874.0
const MIN_Y: float = 50.0
const MAX_Y: float = 1164.0
const SPAWN := Vector2(450.0, 1050.0)
const ENTER_FROM := Vector2(450.0, 1260.0)
const ENTER_TIME: float = 0.9
const RESPAWN_DELAY: float = 1.4
const RESPAWN_INVULN: float = 3.2
const START_INVULN: float = 2.0
## 火羽：五发一轮，角度（度）与出膛横向偏移一一对应。低速时扇面收窄。
const FIRE_INTERVAL: float = 0.095
const SHOT_SPEED: float = 1500.0
const SHOT_DAMAGE: float = 1.25
const SHOT_ANGLES: Array[float] = [0.0, 5.0, -5.0, 11.0, -11.0]
const SHOT_OFFSETS: Array[float] = [0.0, 3.0, -3.0, 6.0, -6.0]
const FOCUS_SPREAD: float = 0.62
## 火力档位只影响飞羽根数和大小（3 档每侧 4 根）。
const POWER: int = 3
const QUILLS: int = 4
## 机首贴图在倾斜帧里自带的倾角，拼装时要抵掉。
const NOSE_ANGLE: Array[float] = [0.0, 0.0, 0.0, 0.0, -0.367, -0.434, -0.44, -0.434, 0.0, 0.0, 0.0, 0.0, 0.43, 0.42, 0.439, 0.44]
const TRAIL_W: Array[float] = [0.4, 1.1, 2.0, 3.0, 4.0, 5.0, 6.0, 7.5, 7.0, 5.5]
const FLAME := Color(2.2, 0.72, 0.16)

const TEX_HULL: Texture2D = preload("res://assets/sprites/player_hull.png")
const TEX_HULL_N: Texture2D = preload("res://assets/sprites/player_hull_n.png")
const TEX_QUILL: Texture2D = preload("res://assets/sprites/player_quill.png")
const TEX_QUILL_N: Texture2D = preload("res://assets/sprites/player_quill_n.png")
const TEX_SHOULDER: Texture2D = preload("res://assets/sprites/player_shoulder.png")
const TEX_SHOULDER_N: Texture2D = preload("res://assets/sprites/player_shoulder_n.png")
const TEX_KEEL: Texture2D = preload("res://assets/sprites/player_keel.png")
const TEX_KEEL_N: Texture2D = preload("res://assets/sprites/player_keel_n.png")
const TEX_SHADOW: Texture2D = preload("res://assets/sprites/player_shadow.png")
const TEX_FOCUS: Texture2D = preload("res://assets/sprites/player_focus.png")
const TEX_GLOW: Texture2D = preload("res://assets/textures/glow_dot.png")
const FLASH_SHADER: Shader = preload("res://shaders/sprite_flash.gdshader")

## 所在战场，由战场写入。
var stage: Node2D = null
var alive: bool = true
## 入场剩余秒数（大于 0 时不可操作、不会中弹）。
var entering: float = 0.0
## 无敌剩余秒数。
var invuln: float = START_INVULN
## 横移倾斜 -1..1。
var bank: float = 0.0
var yaw: float = 0.0
## 低速（或执笔）时收翅的程度 0..1。
var focus_vis: float = 0.0
var firing: bool = false
## 执笔时用键盘或手柄移动笔尖，自机暂停移动。
var steering_brush: bool = false

var _fire_cd: float = 0.0
var _time: float = 0.0
var _respawn: float = -1.0
var _enter_from: Vector2 = ENTER_FROM
var _trail_ready: bool = false
var _trail_acc: float = 0.0
var _trail_l := PackedVector2Array()
var _trail_r := PackedVector2Array()

var _rig: Node2D
var _shadow: Sprite2D
var _hull: Sprite2D
var _keel: Sprite2D
var _quills: Array[Sprite2D] = []
var _shoulders: Array[Sprite2D] = []
var _focus_dot: Sprite2D
var _ring: Node2D
var _muzzle_glow: Sprite2D
var _lines: Array[Line2D] = []
var _cores: Array[Line2D] = []
var _light: PointLight2D


func _ready() -> void:
	_build_rig()
	position = ENTER_FROM
	entering = ENTER_TIME
	_enter_from = ENTER_FROM
	_trail_l.resize(TRAIL_W.size())
	_trail_r.resize(TRAIL_W.size())


func _lit(tex: Texture2D, nrm: Texture2D) -> CanvasTexture:
	var ct := CanvasTexture.new()
	ct.diffuse_texture = tex
	ct.normal_texture = nrm
	return ct


func _part(tex: Texture2D, offset_px: Vector2, z: int, parent: Node2D) -> Sprite2D:
	var s := Sprite2D.new()
	s.texture = tex
	s.offset = offset_px
	s.scale = Vector2(0.5, 0.5)
	s.z_index = z
	var m := ShaderMaterial.new()
	m.shader = FLASH_SHADER
	s.material = m
	parent.add_child(s)
	return s


func _build_rig() -> void:
	# 尾焰：两条随转向弯曲的色带 + 喷口的一截白热焰芯。点的坐标是战场坐标，所以挂成顶层节点。
	var curve := Curve.new()
	for i: int in range(TRAIL_W.size()):
		curve.add_point(Vector2(float(i) / float(TRAIL_W.size() - 1), TRAIL_W[i] / 7.5))
	var grad := Gradient.new()
	grad.offsets = PackedFloat32Array([0.0, 0.45, 1.0])
	# 这些颜色是想要的线性亮度，交给引擎前先编码（见 Hdr）。
	grad.colors = PackedColorArray([Hdr.enc(1.6, 0.30, 0.08, 0.0), Hdr.enc(FLAME.r, FLAME.g, FLAME.b, 0.75), Hdr.enc(2.6, 1.5, 0.5, 0.95)])
	for side: int in range(2):
		var line := Line2D.new()
		line.top_level = true
		line.z_index = 9
		line.width = 7.5
		line.width_curve = curve
		line.gradient = grad
		line.joint_mode = Line2D.LINE_JOINT_ROUND
		line.end_cap_mode = Line2D.LINE_CAP_ROUND
		add_child(line)
		_lines.append(line)
		var core := Line2D.new()
		core.top_level = true
		core.z_index = 9
		core.width = 3.5
		core.default_color = Hdr.enc(2.6, 2.2, 1.5, 0.92)
		core.begin_cap_mode = Line2D.LINE_CAP_ROUND
		core.end_cap_mode = Line2D.LINE_CAP_ROUND
		add_child(core)
		_cores.append(core)
	# 影子是一团落在纸面上的淡墨：贴图是模糊过的整机剪影（tools/bake_shadows.py），垫在所有机体和笔迹底下，不受灯光影响。
	_shadow = Sprite2D.new()
	_shadow.texture = TEX_SHADOW
	_shadow.offset = Vector2(0.0, -34.0)
	_shadow.scale = Vector2(0.5, 0.5)
	_shadow.position = Enemy.SHADOW_OFFSET
	_shadow.modulate = Enemy.SHADOW_INK
	_shadow.z_as_relative = false
	_shadow.z_index = Enemy.SHADOW_Z
	_shadow.light_mask = 0
	add_child(_shadow)
	_rig = Node2D.new()
	add_child(_rig)
	_hull = _part(_lit(TEX_HULL, TEX_HULL_N), Vector2(-91.0, -145.5), 1, _rig)
	_hull.centered = false
	_hull.hframes = 16
	# 飞羽从外到内依次叠放，肩甲压在羽根上，龙骨在最上面。
	for side: int in [-1, 1]:
		for i: int in range(QUILLS - 1, -1, -1):
			var q: Sprite2D = _part(_lit(TEX_QUILL, TEX_QUILL_N), Vector2(34.0, 16.0), 2, _rig)
			q.set_meta(&"side", side)
			q.set_meta(&"i", i)
			_quills.append(q)
		var sh: Sprite2D = _part(_lit(TEX_SHOULDER, TEX_SHOULDER_N), Vector2(22.0, 2.0), 3, _rig)
		sh.set_meta(&"side", side)
		_shoulders.append(sh)
	_keel = _part(_lit(TEX_KEEL, TEX_KEEL_N), Vector2(0.0, -24.0), 4, _rig)
	var add := CanvasItemMaterial.new()
	add.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	add.light_mode = CanvasItemMaterial.LIGHT_MODE_UNSHADED
	_muzzle_glow = Sprite2D.new()
	_muzzle_glow.texture = TEX_GLOW
	_muzzle_glow.material = add
	_muzzle_glow.position = Vector2(0.0, -62.0)
	_muzzle_glow.z_index = 5
	_muzzle_glow.visible = false
	_rig.add_child(_muzzle_glow)
	# 枪口的一盏小灯：开火时把机首和近处的敌机照亮。
	_light = PointLight2D.new()
	_light.texture = preload("res://assets/textures/light_falloff.png")
	_light.texture_scale = 1.1
	_light.color = Color(1.0, 0.62, 0.28)
	_light.energy = 0.0
	_light.height = 30.0
	_light.position = Vector2(0.0, -70.0)
	add_child(_light)
	# 判定点：低速或执笔时显示，画在敌弹之上。
	_focus_dot = Sprite2D.new()
	_focus_dot.texture = TEX_FOCUS
	_focus_dot.scale = Vector2(0.5, 0.5)
	_focus_dot.z_index = 30
	_focus_dot.visible = false
	add_child(_focus_dot)
	# 无敌护环：单独一个节点，画在机体上面。
	_ring = Node2D.new()
	_ring.visible = false
	_ring.draw.connect(_draw_ring)
	add_child(_ring)


## 每帧由战场调用。delta 是战场时间；移动另取真实时间。
func tick(delta: float) -> void:
	var rdt: float = Clock.control_delta
	_time += rdt
	if not alive:
		_tick_respawn(rdt)
		return
	if entering > 0.0:
		entering -= rdt
		var u: float = clampf(1.0 - entering / ENTER_TIME, 0.0, 1.0)
		u = 1.0 - (1.0 - u) * (1.0 - u)
		position = _enter_from.lerp(SPAWN, u)
		bank = 0.0
	else:
		_move(rdt)
	if invuln > 0.0:
		invuln -= rdt
	var want_focus: bool = Input.is_action_pressed(&"focus") or Game.drawing
	focus_vis += ((1.0 if want_focus else 0.0) - focus_vis) * (1.0 - exp(-16.0 * rdt))
	yaw = bank * (0.19 - focus_vis * 0.09)
	_fire(delta)
	_trail(rdt)
	_pose()


func _move(rdt: float) -> void:
	var v: Vector2 = Vector2.ZERO
	if not steering_brush:
		v = Input.get_vector(&"move_left", &"move_right", &"move_up", &"move_down")
	var speed: float = FOCUS_SPEED if Input.is_action_pressed(&"focus") else SPEED
	position += v * speed * rdt
	position.x = clampf(position.x, MIN_X, MAX_X)
	position.y = clampf(position.y, MIN_Y, MAX_Y)
	bank += (v.x - bank) * (1.0 - exp(-11.0 * rdt))


func _fire(delta: float) -> void:
	firing = entering <= 0.0 and stage != null and stage.has_target()
	_fire_cd -= delta
	if firing and _fire_cd <= 0.0:
		_fire_cd = FIRE_INTERVAL
		var spread: float = FOCUS_SPREAD if Input.is_action_pressed(&"focus") else 1.0
		var muzzle: Vector2 = position + Vector2(0.0, -38.0).rotated(yaw)
		for i: int in range(SHOT_ANGLES.size()):
			var a: float = -PI * 0.5 + deg_to_rad(SHOT_ANGLES[i]) * spread
			stage.shots.fire(muzzle + Vector2(SHOT_OFFSETS[i], 0.0), a, SHOT_SPEED, SHOT_DAMAGE, i == 0)
		Audio.play(&"shot", 1.0, position.x)
	elif _fire_cd < 0.0:
		_fire_cd = 0.0


func _trail(rdt: float) -> void:
	# 尾迹按 60 分之一秒一步推进，帧率变化时长度不变。
	var sn: float = sin(yaw)
	var cs: float = cos(yaw)
	var c: Vector2 = position + Vector2(-sn * 22.0, cs * 22.0)
	var last: int = TRAIL_W.size() - 1
	if _trail_ready:
		var mid: Vector2 = (_trail_l[last] + _trail_r[last]) * 0.5
		if mid.distance_squared_to(c) > 64.0 * 64.0:
			_trail_ready = false
	_trail_acc = minf(_trail_acc + rdt, 0.1)
	var steps: int = int(_trail_acc * 60.0)
	_trail_acc -= float(steps) / 60.0
	var speed: float = 510.0 - focus_vis * 220.0
	for side: int in range(2):
		var sgn: float = -1.0 if side == 0 else 1.0
		var trail: PackedVector2Array = _trail_l if side == 0 else _trail_r
		var e: Vector2 = c + Vector2(cs * sgn * 8.0, sn * sgn * 8.0)
		if not _trail_ready:
			for j: int in range(last):
				trail[j] = e + Vector2(0.0, float(last - j) * 6.0)
		else:
			for s: int in range(steps):
				var dy: float = e.y - trail[last].y
				var drift: float = speed / 60.0 + dy * 0.55
				for j: int in range(last):
					trail[j] = trail[j + 1] + Vector2(-sn * drift * 0.45, drift)
		trail[last] = e
		if side == 0:
			_trail_l = trail
		else:
			_trail_r = trail
		_lines[side].points = trail
		var length: float = 28.0 - focus_vis * 9.0 + 3.0 * sin(_time * 31.0 + sgn)
		_cores[side].points = PackedVector2Array([e, e + Vector2(-sn * length, cs * length)])
	_trail_ready = true


func _pose() -> void:
	var pulse: float = 0.0
	if firing:
		pulse = clampf(_fire_cd / FIRE_INTERVAL, 0.0, 1.0)
		pulse *= pulse
	var beat: int = int(_time * 10.0)
	var row: int = (4 if bank < 0.0 else 12) if absf(bank) > 0.48 else (beat & 4) * 2
	var frame: int = row + (beat & 3)
	var sx: float = 1.0 - absf(bank) * 0.036
	var sy: float = 1.0 - pulse * 0.038
	_rig.rotation = yaw
	_hull.frame = frame
	_hull.rotation = -NOSE_ANGLE[frame]
	_hull.scale = Vector2(sx, sy) * 0.5
	_keel.scale = Vector2(sx, 1.0) * 0.5
	_shadow.rotation = yaw
	var fold: float = focus_vis
	var breath: float = sin(_time * 3.8) * fold
	var spread: float = pulse * 0.06
	for q: Sprite2D in _quills:
		var side: float = float(q.get_meta(&"side"))
		var i: int = q.get_meta(&"i")
		var t: float = float(i) / float(QUILLS - 1)
		# 转弯时内侧收翅，外侧承风；每根飞羽前后错开。
		var roll: float = side * bank
		var span: float = 1.0 - 0.19 * maxf(0.0, roll) - 0.09 * roll
		var tilt: float = 0.13 * roll - spread
		var close: float = fold + (1.0 - 2.0 * t) * fold * (1.0 - fold)
		var flutter: float = 0.044 * sin(_time * 6.0 - float(i) * 0.65) * (1.0 - fold * 0.5)
		var sweep: float = close * (0.65 - 0.55 * t) + breath * 0.051 * (1.0 - t)
		q.rotation = side * (tilt * (1.0 - 0.84 * t) + t * 0.91 + sweep + flutter)
		q.scale = Vector2(side * span * (0.91 + 0.026 * float(POWER) - 0.16 * t * t - 0.08 * close), 1.0 - 0.12 * close + 0.04 * sin(_time * 4.0 - float(i))) * 0.5
		q.position = Vector2((16.0 - 2.0 * t) * side, -16.0 + 21.0 * t)
	for sh: Sprite2D in _shoulders:
		var side: float = float(sh.get_meta(&"side"))
		var roll: float = side * bank
		var span: float = 1.0 - 0.19 * maxf(0.0, roll) - 0.09 * roll
		var tilt: float = 0.13 * roll - spread
		sh.position = Vector2(14.0 * side, -15.0)
		sh.rotation = side * (tilt * 0.72 + 0.43 * fold + breath * 0.025)
		sh.scale = Vector2(side * span, 1.0) * 0.5
	# 枪口火光
	_muzzle_glow.visible = pulse > 0.02
	_muzzle_glow.scale = Vector2(0.20 + 0.22 * pulse, 0.30 + 0.42 * pulse)
	_muzzle_glow.modulate = Hdr.enc(3.0, 1.5, 0.5, pulse)
	_light.energy = 0.9 * pulse
	# 无敌时整机明显闪烁，快结束的半秒里闪得更急
	var alpha: float = 1.0
	if invuln > 0.0:
		alpha = 0.72 + 0.28 * cos(_time * (44.0 if invuln < 0.5 else 26.0))
	_rig.modulate.a = alpha
	_ring.visible = alive and invuln > 0.0
	if _ring.visible:
		_ring.queue_redraw()
	_focus_dot.visible = focus_vis > 0.02
	_focus_dot.modulate = Hdr.enc(1.5, 1.5, 1.5, focus_vis)


## 无敌时的金色护环：两段弧绕着机体转，画在机体上面，圈在机体轮廓外。剩余时间越少弧越短。
func _draw_ring() -> void:
	var fade: float = minf(1.0, invuln * 2.5)
	var rad: float = 52.0 + sin(_time * 12.0) * 2.0
	var span: float = PI * clampf(0.35 + invuln * 0.3, 0.35, 0.85)
	var col: Color = Hdr.enc(2.2, 1.7, 0.7, fade * (0.75 + 0.2 * sin(_time * 18.0)))
	var soft: Color = Hdr.enc(1.6, 1.2, 0.5, fade * 0.22)
	for k: int in range(2):
		var a0: float = _time * 5.0 + PI * float(k)
		_ring.draw_arc(Vector2.ZERO, rad, a0, a0 + span, 28, soft, 9.0, true)
		_ring.draw_arc(Vector2.ZERO, rad, a0, a0 + span, 28, col, 3.0, true)


## 现在能不能被击中。
func vulnerable() -> bool:
	return alive and entering <= 0.0 and invuln <= 0.0 and not Game.god_mode


## 敌人能不能瞄准（坠毁等待重生时敌弹朝正下方打）。
func targetable() -> bool:
	return alive


func hit() -> void:
	if not alive:
		return
	alive = false
	firing = false
	_set_visible(false)
	Game.deaths += 1
	Game.break_combo()
	Fx.player_death(position)
	Audio.play(&"player_hit", 1.0, position.x)
	if Game.lives > 0:
		Game.set_lives(Game.lives - 1)
		_respawn = RESPAWN_DELAY
	else:
		_respawn = -1.0
		if stage != null:
			stage.on_player_out()


func _tick_respawn(rdt: float) -> void:
	if _respawn < 0.0:
		return
	_respawn -= rdt
	if _respawn <= 0.0:
		_respawn = -1.0
		alive = true
		position = ENTER_FROM
		_enter_from = ENTER_FROM
		entering = ENTER_TIME
		invuln = RESPAWN_INVULN
		bank = 0.0
		_trail_ready = false
		_set_visible(true)
		if stage != null:
			stage.on_player_respawn()


func _set_visible(v: bool) -> void:
	_rig.visible = v
	_shadow.visible = v
	_focus_dot.visible = v and focus_vis > 0.02
	_light.energy = 0.0
	for l: Line2D in _lines:
		l.visible = v
	for l: Line2D in _cores:
		l.visible = v
	if not v:
		_ring.visible = false
