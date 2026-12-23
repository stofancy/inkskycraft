extends Node
## 特效出口：战场里所有「看得见的反馈」都从这里发出——命中火星、爆炸、消弹、斩痕、震屏、
## 冲击波扭曲、执笔时画面转墨色，以及爆炸给机体和山水打的光。
## 做法全部用引擎现成的系统：粒子（GPUParticles2D + 粒子材质）、二维点光源、三维点光源、读屏幕贴图的后处理；
## 只有粒子和图形「长什么样」写在 shaders/fx 的着色器里。配方和数值集中在本文件的常量与 _build_* 函数。

const MAX_SHAKE: float = 16.0
const MAX_WAVES: int = 8
const MAX_LIGHTS: int = 6
const POST_SHADER: Shader = preload("res://shaders/fx/post.gdshader")
const LIGHT_TEXTURE: Texture2D = preload("res://assets/textures/light_falloff.png")
## emit_particle 的标志位：指定位置和速度。
const AT_VEL: int = GPUParticles2D.EMIT_FLAG_POSITION | GPUParticles2D.EMIT_FLAG_VELOCITY

## 三档爆炸的规格。r 火球半径；life 火球寿命；后面是各类粒子的数量；wave / push 冲击波的半径与推开量；
## light 照亮机体的光的半径；shake 震屏量；stop 顿帧秒数。
const SIZES: Dictionary = {
	&"s": {"r": 33.0, "life": 0.62, "fire": 6, "sparks": 13, "embers": 14, "ink": 10, "debris": 9, "smoke": 3, "wave": 78.0, "push": 7.0, "light": 190.0, "shake": 0.16, "stop": 0.0},
	&"m": {"r": 64.0, "life": 0.95, "fire": 10, "sparks": 26, "embers": 30, "ink": 20, "debris": 22, "smoke": 5, "wave": 150.0, "push": 12.0, "light": 300.0, "shake": 0.42, "stop": 0.045},
	&"l": {"r": 121.0, "life": 1.4, "fire": 16, "sparks": 44, "embers": 54, "ink": 34, "debris": 40, "smoke": 8, "wave": 250.0, "push": 18.0, "light": 440.0, "shake": 0.9, "stop": 0.16},
}
## 三种弹色在浅底上的样子（线性值，后缀见 _hue）：比弹本身更浓一点，盖在纸上才看得出颜色。
const BULLET_TINT: Dictionary = {"_c": Vector3(0.02, 0.62, 1.15), "_m": Vector3(1.25, 0.05, 0.62), "_a": Vector3(1.7, 0.30, 0.02)}
## 贴地的墨痕往屏幕下方退的速度（像素每秒），与山水滚动的表观速度一致（实测约 60～75）。
const GROUND_DRIFT: float = 66.0

var _camera: Camera2D = null
var _world: Node2D = null
var _ground: Node2D = null
var _low: Node2D = null
var _top: Node2D = null
var _bg: Node3D = null

var _trauma: float = 0.0
var _t: float = 0.0
var _post: MeshInstance2D = null
var _post_mat: ShaderMaterial = null
var _popups: Node2D = null
var _waves: Array[Dictionary] = []
var _flash: float = 0.0
var _flash_color: Color = Color(1.0, 0.95, 0.85)
var _stain: float = 0.0
var _stain_color: Color = Color(1.0, 0.2, 0.1)
var _aberration: float = 0.0
var _lights: Array[PointLight2D] = []
var _light_left: PackedFloat32Array = PackedFloat32Array()
var _light_span: PackedFloat32Array = PackedFloat32Array()
var _light_peak: PackedFloat32Array = PackedFloat32Array()
var _parts: Dictionary = {}
var _pools: Dictionary = {}
var _popup_settings: LabelSettings = null


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS


# ---------------------------------------------------------------- 绑定

## 主场景登记相机。后处理、灯光、飘字都挂在相机所在的常驻画布节点上。
func bind_camera(cam: Camera2D) -> void:
	_camera = cam
	_world = cam.get_parent() as Node2D
	if _world == null or _post != null:
		return
	var quad := QuadMesh.new()
	quad.size = Vector2(6000.0, 6000.0)
	_post_mat = ShaderMaterial.new()
	_post_mat.shader = POST_SHADER
	_post = MeshInstance2D.new()
	_post.name = "Post"
	_post.mesh = quad
	_post.material = _post_mat
	_post.position = Vector2(450.0, 600.0)
	_post.z_index = 100
	_post.visible = false
	_world.add_child(_post)
	_popups = Node2D.new()
	_popups.name = "Popups"
	_popups.z_index = 120
	_world.add_child(_popups)
	for i: int in range(MAX_LIGHTS):
		var l := PointLight2D.new()
		l.texture = LIGHT_TEXTURE
		l.height = 46.0
		l.energy = 0.0
		l.enabled = false
		_world.add_child(l)
		_lights.append(l)
	_light_left.resize(MAX_LIGHTS)
	_light_span.resize(MAX_LIGHTS)
	_light_peak.resize(MAX_LIGHTS)


## 战场登记三层特效节点：ground 在机体之下（泼在纸上的墨），low 在机体之上、敌弹之下，top 在敌弹之上。
func bind_stage(ground: Node2D, low: Node2D, top: Node2D) -> void:
	_ground = ground
	_low = low
	_top = top
	_pools.clear()
	if low != null:
		_build_pools()


## 战场或陈列室退出时调用：只有当前登记的还是它自己的节点时才解除，
## 这样「旧场景晚一帧退出」不会把新场景刚登记的节点清掉。
func unbind_stage(low: Node2D) -> void:
	if _low == low:
		bind_stage(null, null, null)


func bind_bg(bg: Node3D) -> void:
	_bg = bg


## 回到没有战场的状态：停掉震屏、冲击波、闪光，清掉飘字。
func clear() -> void:
	_trauma = 0.0
	_flash = 0.0
	_stain = 0.0
	_aberration = 0.0
	_waves.clear()
	if _camera != null:
		_camera.offset = Vector2.ZERO
		_camera.zoom = Vector2.ONE
	if _popups != null:
		for c: Node in _popups.get_children():
			c.queue_free()
	for i: int in range(_lights.size()):
		_lights[i].enabled = false
		_light_left[i] = 0.0


func _active() -> bool:
	return _low != null and is_instance_valid(_low)


# ---------------------------------------------------------------- 每帧

func _process(delta: float) -> void:
	if _camera == null or get_tree().paused:
		return
	var rdt: float = Clock.real_delta
	_t += rdt
	# 震屏：两组不同频率的正弦叠加，按创伤值的平方放大。
	_trauma = maxf(0.0, _trauma - 1.9 * rdt)
	var k: float = _trauma * _trauma * MAX_SHAKE
	_camera.offset = Vector2(sin(_t * 61.0) + sin(_t * 37.3 + 1.7), sin(_t * 53.0 + 0.6) + sin(_t * 41.9 + 2.9)) * 0.5 * k
	var z: float = 1.0 + 0.028 * Clock.slow_amount
	_camera.zoom = Vector2(z, z)
	_flash = maxf(0.0, _flash - 3.2 * rdt)
	_stain = maxf(0.0, _stain - 1.9 * rdt)
	_aberration = maxf(0.0, _aberration - 2.5 * rdt)
	# 冲击波按战场时间走，慢镜里一起变慢。
	var i: int = 0
	while i < _waves.size():
		_waves[i]["t"] = float(_waves[i]["t"]) + delta
		if float(_waves[i]["t"]) >= float(_waves[i]["dur"]):
			_waves.remove_at(i)
		else:
			i += 1
	for n: int in range(_lights.size()):
		if _light_left[n] <= 0.0:
			continue
		_light_left[n] -= delta
		var u: float = clampf(_light_left[n] / _light_span[n], 0.0, 1.0)
		_lights[n].energy = _light_peak[n] * u * u
		if _light_left[n] <= 0.0:
			_lights[n].enabled = false
	_update_post()


func _update_post() -> void:
	if _post == null:
		return
	var on: bool = _active() or Clock.slow_amount > 0.001 or not _waves.is_empty() or _flash > 0.001 or _stain > 0.001
	_post.visible = on
	if not on:
		return
	var vp: Viewport = _post.get_viewport()
	var size: Vector2 = vp.get_visible_rect().size
	var xf: Transform2D = vp.get_canvas_transform()
	var sc: Vector2 = xf.get_scale()
	_post_mat.set_shader_parameter(&"uv_scale", size / sc)
	_post_mat.set_shader_parameter(&"uv_offset", -xf.origin / sc)
	var packed: Array[Vector4] = []
	var widths: PackedFloat32Array = PackedFloat32Array()
	for w: Dictionary in _waves:
		var u: float = float(w["t"]) / float(w["dur"])
		var radius: float = float(w["r"])
		var ease_out: float = 1.0 - (1.0 - u) * (1.0 - u)
		var p: Vector2 = w["pos"]
		packed.append(Vector4(p.x, p.y, radius * ease_out, float(w["push"]) * (1.0 - u) * (1.0 - u)))
		widths.append(18.0 + 0.12 * radius)
	var count: int = packed.size()
	while packed.size() < MAX_WAVES:
		packed.append(Vector4.ZERO)
		widths.append(1.0)
	_post_mat.set_shader_parameter(&"waves", packed)
	_post_mat.set_shader_parameter(&"wave_width", widths)
	_post_mat.set_shader_parameter(&"wave_count", count)
	_post_mat.set_shader_parameter(&"ink_mode", Clock.slow_amount)
	_post_mat.set_shader_parameter(&"flash", _flash)
	_post_mat.set_shader_parameter(&"flash_color", Vector3(_flash_color.r, _flash_color.g, _flash_color.b))
	_post_mat.set_shader_parameter(&"stain", _stain)
	_post_mat.set_shader_parameter(&"stain_color", Vector3(_stain_color.r, _stain_color.g, _stain_color.b))
	_post_mat.set_shader_parameter(&"aberration", 0.0 if _aberration <= 0.0 else 0.0015 + _aberration * 0.012)


# ---------------------------------------------------------------- 通用

## 震屏：amount 0..1，叠加后封顶。
func shake(amount: float) -> void:
	_trauma = minf(1.0, _trauma + amount)


## 冲击波：以 pos 为圆心向外扩到 radius 的一圈折射，push 是最大推开量，seconds 是持续时间。
func wave(pos: Vector2, radius: float, push: float, seconds: float) -> void:
	if _waves.size() >= MAX_WAVES:
		_waves.remove_at(0)
	_waves.append({"pos": pos, "r": radius, "push": push, "t": 0.0, "dur": seconds})


## 全屏闪一下。color 是线性颜色。
func screen_flash(amount: float, color: Color = Color(1.0, 0.95, 0.85)) -> void:
	_flash = maxf(_flash, amount)
	_flash_color = color


## 整幅画面染一下色再褪掉（自机坠毁时染朱红）。按画面原来的明暗染，不是盖一层亮色。
func screen_stain(amount: float, color: Color) -> void:
	_stain = maxf(_stain, amount)
	_stain_color = color


## 给附近的机体打一下光（二维点光源，吃法线贴图），同时给山水打一下光（三维点光源）。
## paper 是山水那一份的比例：纸底很浅，小特效的光照上去会留下一块色斑，给小一点或给 0。
func light(pos: Vector2, color: Color, radius: float, energy: float, seconds: float, paper: float = 1.0) -> void:
	var slot: int = 0
	for n: int in range(_lights.size()):
		if _light_left[n] < _light_left[slot]:
			slot = n
	if not _lights.is_empty():
		var l: PointLight2D = _lights[slot]
		l.position = pos
		l.color = color
		l.texture_scale = radius * 2.0 / float(LIGHT_TEXTURE.get_width())
		l.energy = energy
		l.enabled = true
		_light_left[slot] = seconds
		_light_span[slot] = seconds
		_light_peak[slot] = energy
	if paper > 0.0 and _bg != null and is_instance_valid(_bg):
		_bg.call(&"flash_light", pos, color, radius * 1.5, energy * 2.2 * paper, seconds * 1.3)


func _emit(pool_name: StringName, pos: Vector2, vel: Vector2 = Vector2.ZERO) -> void:
	var p: GPUParticles2D = _pools.get(pool_name)
	if p != null:
		p.emit_particle(Transform2D(0.0, pos), vel, Color.WHITE, Color.WHITE, AT_VEL)


## 放出一组一次性粒子，life 秒后整组回收。seed_value 不给就随机。
func _spawn(parent: Node2D, pos: Vector2, parts: Array, life: float, rot: float = 0.0, seed_value: float = -1.0) -> void:
	if parent == null or not is_instance_valid(parent):
		return
	var box := Node2D.new()
	box.position = pos
	box.rotation = rot
	parent.add_child(box)
	for spec: Array in parts:
		var p: GPUParticles2D = FxKit.burst(spec[0], spec[1], spec[2], spec[3], spec[4])
		box.add_child(p)
		p.set_instance_shader_parameter(&"seed", seed_value if seed_value >= 0.0 else randf() * 100.0)
		p.emitting = true
	get_tree().create_timer(life, false).timeout.connect(box.queue_free)


# ---------------------------------------------------------------- 战斗反馈

## 火羽命中敌机（每秒几十次）。dir 是弹的飞行方向；heavy 表示是居中的那发重弹。
func shot_hit(pos: Vector2, dir: Vector2, heavy: bool) -> void:
	if not _active():
		return
	var back: Vector2 = -dir
	for i: int in range(5 if heavy else 3):
		# 越贴着来弹方向的飞得越快，偏得越开的越慢，溅开的形状才像一把扇子。
		var off: float = randf_range(-1.0, 1.0)
		_emit(&"hit", pos, back.rotated(off * 1.05) * randf_range(260.0, 820.0) * (1.0 - 0.45 * absf(off)) * (1.25 if heavy else 1.0))
	_emit(&"hit_pop_heavy" if heavy else &"hit_pop", pos + back * 3.0)


## 敌机被击破。size：&"s" 小（飞蜂）、&"m" 中（铜风筝）、&"l" 大；source：&"shot" 火羽、&"slash" 一笔斩、&"riposte" 反击墨矢。
func explode(pos: Vector2, size: StringName, _source: StringName = &"shot") -> void:
	var s: Dictionary = SIZES.get(size, SIZES[&"s"])
	shake(float(s["shake"]))
	if float(s["stop"]) > 0.0:
		Clock.hit_stop(float(s["stop"]), 0.05)
	Audio.play(StringName("explode_" + String(size)), 1.0, pos.x)
	if not _active():
		return
	var parts: Dictionary = _explosion_parts(size)
	var life: float = float(s["life"])
	_spawn(_ground, pos, parts["ground"], life * 2.0 + 0.3)
	_spawn(_low, pos, parts["air"], life * 1.6 + 0.3)
	wave(pos, float(s["wave"]), float(s["push"]), 0.3 + 0.25 * life)
	# 冲击波从火球边上起步：从圆心起步的话，顿帧那一格圆心会被折射成一圈圈的靶子。
	_waves.back()["t"] = 0.18 * float(_waves.back()["dur"])
	light(pos, Color(1.0, 0.60, 0.28), float(s["light"]), 0.42, 0.22 + 0.26 * life)


## 敌机开火时枪口的一闪。color 是弹色。
func enemy_muzzle(pos: Vector2, color: Color) -> void:
	if not _active():
		return
	_emit(StringName("muzzle" + _hue(color)), pos)


## 弹色对应的粒子池后缀：青、品红、琥珀。
func _hue(c: Color) -> String:
	if c.b <= minf(c.r, c.g):
		return "_a"
	return "_c" if c.g > c.r else "_m"


## 一批敌弹被消掉（一笔斩过、墨墙挡下、自机重生清场）。cut 的格式是 [位置, 颜色, 位置, 颜色, ...]。
func bullets_cancelled(cut: Array) -> void:
	if not _active() or cut.is_empty():
		return
	var n: int = cut.size() / 2
	# 一次清掉很多时隔几个放一组，免得满屏墨点。
	var step: int = maxi(1, n / 40)
	for i: int in range(0, n, step):
		var p: Vector2 = cut[i * 2]
		_emit(StringName("cancel" + _hue(cut[i * 2 + 1])), p)
		_emit(&"spray", p, Vector2.from_angle(randf() * TAU) * randf_range(120.0, 420.0))
		for k: int in range(2):
			_emit(&"grain", p, Vector2.from_angle(randf() * TAU) * randf_range(90.0, 330.0))


## 擦弹：敌弹贴着自机飞过。
func graze(pos: Vector2) -> void:
	if not _active():
		return
	var a: float = randf() * TAU
	# 从机身边上往外迸：机身是橙红的，火星留在上面看不见，飞到纸底上才看得清。
	var at: Vector2 = pos + Vector2.from_angle(a) * 28.0
	for i: int in range(3):
		_emit(&"graze", at, Vector2.from_angle(a + randf_range(-0.6, 0.6)) * randf_range(240.0, 560.0))


## 自机坠毁。
func player_death(pos: Vector2) -> void:
	explode(pos, &"l", &"death")
	screen_stain(0.95, Color(1.0, 0.16, 0.07))
	_aberration = 0.4


## 起笔：笔尖落下的那一下，墨在纸上洇开。
func stroke_started(pos: Vector2) -> void:
	if not _active():
		return
	_emit(&"nib", pos)
	for i: int in range(2):
		_emit(&"spray", pos, Vector2.from_angle(randf() * TAU) * randf_range(150.0, 420.0))


## 行笔甩出的散墨。dir 是行笔方向，speed 是笔速（单位每秒）。
func ink_spray(pos: Vector2, dir: Vector2, speed: float) -> void:
	# 宁少勿多：笔越快甩得越勤，慢笔几乎不甩。
	if not _active() or randf() > clampf(speed / 1500.0, 0.15, 0.75):
		return
	var side := Vector2(-dir.y, dir.x) * (-1.0 if randf() < 0.5 else 1.0)
	_emit(&"spray", pos + side * 8.0, (side * randf_range(0.35, 1.0) + dir * randf_range(0.2, 1.0)) * randf_range(220.0, 720.0))


## 一笔斩中敌机。dir 是笔画在该处的走向，force 0..1 是这一笔的力度。
func slash_hit(pos: Vector2, dir: Vector2, force: float) -> void:
	if not _active():
		return
	# 斩口的溅墨朝刀的去向甩：溅墨的主方向由种子定（1.7 倍种子就是角度），加整圈只换形状不换方向。
	var toward: float = (fposmod(dir.angle(), TAU) + TAU * float(randi_range(1, 24))) / 1.7
	_spawn(_ground, pos + dir * 16.0, _slash_parts()["ground"], 1.1, 0.0, toward)
	# 刀光靠一点点速度定方向。
	_emit(&"slash_cut", pos + dir * 10.0, dir * 40.0)
	# 火星大多顺着刀的去向喷出去，少数向两侧崩开。
	var side := Vector2(-dir.y, dir.x)
	for i: int in range(int(round(4.0 + 7.0 * force))):
		if i % 4 == 0:
			var sgn: float = -1.0 if (i / 4) % 2 == 0 else 1.0
			_emit(&"slash_spark", pos, (side * sgn).rotated(randf_range(-0.5, 0.5)) * randf_range(180.0, 460.0))
		else:
			var off: float = randf_range(-1.0, 1.0)
			_emit(&"slash_spark", pos, dir.rotated(off * 0.36) * randf_range(420.0, 1250.0) * (1.0 - 0.4 * absf(off)))
	for i: int in range(5):
		_emit(&"spray", pos, dir.rotated(randf_range(-0.45, 0.45)) * randf_range(350.0, 1000.0))
	wave(pos, 90.0, 6.0 * force, 0.28)
	# 光只在斩口闪一下，主要照机体；纸面只给一点。
	light(pos, Color(1.0, 0.52, 0.34), 95.0, 0.7 + 0.5 * force, 0.12, 0.1)


## 斩的刀口沿笔路扫过时甩出的火星。dir 是刀口的去向，power 是刀光强度 0..1。
func slash_trail(pos: Vector2, dir: Vector2, power: float) -> void:
	if not _active() or randf() > power * 0.7:
		return
	var side := Vector2(-dir.y, dir.x) * (1.0 if randf() < 0.5 else -1.0)
	_emit(&"slash_spark", pos, (side * randf_range(0.25, 1.0) + dir * randf_range(0.1, 1.3)) * randf_range(120.0, 420.0))


## 反击墨矢命中敌机。
func riposte_hit(pos: Vector2, dir: Vector2) -> void:
	if not _active():
		return
	_emit(&"jade_pop", pos)
	for i: int in range(4):
		_emit(&"jade", pos, (-dir).rotated(randf_range(-1.1, 1.1)) * randf_range(180.0, 560.0))
	_emit(&"spray", pos, (-dir).rotated(randf_range(-0.9, 0.9)) * randf_range(200.0, 500.0))


## 在战场上冒一行小字（例如「斩 ×2」）。color 是 sRGB 颜色。
func popup(pos: Vector2, text: String, color: Color = Color(0.98, 0.80, 0.42)) -> void:
	if _popups == null:
		return
	if _popup_settings == null:
		_popup_settings = LabelSettings.new()
		_popup_settings.font_size = 36
		_popup_settings.outline_size = 6
		_popup_settings.outline_color = Color(0.05, 0.04, 0.035, 0.9)
	var label := Label.new()
	label.text = text
	label.label_settings = _popup_settings
	label.modulate = color
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.size = Vector2(240.0, 48.0)
	label.pivot_offset = Vector2(120.0, 24.0)
	label.position = Vector2(clampf(pos.x, 110.0, Game.PLAY_W - 110.0), clampf(pos.y, 70.0, Game.PLAY_H - 70.0)) - Vector2(120.0, 24.0)
	label.scale = Vector2(1.7, 1.7)
	_popups.add_child(label)
	# 砸出来、稍停、向上淡掉，一共半秒多，不在战场上久留。
	var tw: Tween = label.create_tween()
	tw.set_parallel(true)
	tw.tween_property(label, ^"scale", Vector2.ONE, 0.11).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_property(label, ^"position:y", label.position.y - 26.0, 0.56).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tw.tween_property(label, ^"modulate:a", 0.0, 0.22).set_delay(0.34)
	tw.chain().tween_callback(label.queue_free)


# ---------------------------------------------------------------- 配方

## 一档爆炸的全部零件。返回 {"ground": [...], "air": [...]}，每项是 [数量, 寿命, 运动材质, 外观材质, 贴图]。
## ground 画在机体之下（泼在纸上的墨），air 画在机体之上、敌弹之下。
func _explosion_parts(size: StringName) -> Dictionary:
	var key: StringName = StringName("explosion_" + String(size))
	if _parts.has(key):
		return _parts[key]
	var s: Dictionary = SIZES[size]
	var r: float = float(s["r"])
	var life: float = float(s["life"])
	# 粒子的速度和大小按半径的平方根放大：大爆炸更猛，但不成倍铺满画面。
	var k: float = sqrt(r / 64.0)
	var sq: Texture2D = FxKit.square()
	var ground: Array = [
		# 溅墨：泼在下面的一滩墨，跟着地面往后退。
		[1, life * 2.0, FxKit.motion({"size": [r * 4.4, r * 4.4], "drift": [GROUND_DRIFT, GROUND_DRIFT]}),
			FxKit.look(FxKit.BLOT, {"cells": 7.0 * k}), sq],
		# 飞墨：几颗大滴拖着尾巴，其余是一闪就干的细点。大小由着色器定，这里给的是最大的那颗。
		[int(s["ink"]), life * 1.05, FxKit.motion({"vel": [60.0 * k, 560.0 * k], "damp": [520.0, 1150.0], "size": [11.0 * k, 13.0 * k],
			"scale_curve": [[0.0, 1.0], [0.5, 0.95], [1.0, 0.85]], "radius": r * 0.5, "life_rand": 0.3, "align": true, "stretch": [460.0 * k, 2.8],
			"drift": [GROUND_DRIFT, GROUND_DRIFT]}),
			FxKit.look(FxKit.P_DROP, {}), sq],
	]
	var air: Array = [
		# 墨烟：火熄之后飘走的几缕淡墨。
		[int(s["smoke"]), life * 1.6, FxKit.motion({"vel": [10.0 * k, 60.0 * k], "damp": [20.0, 60.0], "size": [r * 1.6, r * 2.6],
			"scale_curve": [[0.0, 0.55], [0.3, 0.9], [1.0, 1.25]], "radius": r * 0.5, "life_rand": 0.3, "drift": [30.0, 52.0]}),
			FxKit.look(FxKit.P_SMOKE, {"opacity": 0.6}), sq],
		# 冲击的一瞥：两三笔断开的飞白。
		[1, 0.16 + 0.08 * life, FxKit.motion({"size": [r * 4.0, r * 4.0]}), FxKit.look(FxKit.GUST, {}), sq],
		# 爆闪：一两帧的光针，从火球背后射出来。画在火的后面，火球自己的翻卷才看得见。
		[1, 0.08 + 0.02 * k, FxKit.motion({"size": [r * 4.4, r * 4.4]}), FxKit.look(FxKit.BLAZE, {}), sq],
		# 火：一簇火团向外翻开，黄芯橙红 → 从边上烧黑 → 墨烟。
		[int(s["fire"]), life, FxKit.motion({"vel": [50.0 * k, 330.0 * k], "damp": [520.0, 980.0], "size": [r * 1.3, r * 2.15],
			"scale_curve": [[0.0, 0.42], [0.14, 0.96], [1.0, 1.28]], "radius": r * 0.26, "life_rand": 0.3, "drift": [26.0, 46.0]}),
			FxKit.look(FxKit.P_FIRE, {"cool": 1.0 / sqrt(minf(k, 1.1)), "soot": 0.82, "extent": r, "detail": 2.1 * sqrt(k)}), sq],
		# 余烬：飞散的火屑，被风带偏、往下飘，忽明忽暗，随火一起熄。
		[int(s["embers"]), life * 1.15, FxKit.motion({"vel": [150.0 * k, 480.0 * k], "damp": [60.0, 260.0], "size": [3.0, 7.0],
			"scale_curve": [[0.0, 1.0], [0.6, 0.85], [1.0, 0.35]], "angle": [0.0, 360.0], "spin": [-300.0, 300.0], "radius": r * 0.4, "life_rand": 0.5,
			"turbulence": [2.0, 3.0], "turb_influence": [0.01, 0.06], "drift": [30.0, 110.0]}),
			FxKit.look(FxKit.P_EMBER, {}), sq],
		# 火星：拖成一道、很快熄灭。
		[int(s["sparks"]), 0.36 + 0.16 * k, FxKit.motion({"vel": [380.0 * k, 1250.0 * k], "damp": [900.0, 1900.0], "size": [2.4, 4.0 * k], "base": 4.0,
			"scale_curve": [[0.0, 1.0], [0.5, 0.8], [1.0, 0.15]], "radius": r * 0.25, "life_rand": 0.4, "align": true, "stretch": [1100.0, 2.4]}),
			FxKit.look(FxKit.P_GLOW, {"col_a": Vector3(3.4, 1.0, 0.15), "col_b": Vector3(2.5, 0.30, 0.02), "col_c": Vector3(0.9, 0.05, 0.01),
				"mid": 0.45, "body": 0.8, "streak": 1.0, "fade_out": 0.5, "lead": 1.0, "min_px": 1.7}), FxKit.streak()],
		# 碎片：纸片和铜片，翻滚着落下去。画在火和爆闪之上，炸开那一格就看得出机体碎了。
		[int(s["debris"]), life * 1.35, FxKit.motion({"vel": [120.0 * k, 600.0 * k], "damp": [260.0, 520.0], "size": [6.0, 14.0 * k],
			"scale_curve": [[0.0, 1.0], [0.25, 0.95], [1.0, 0.3]], "angle": [0.0, 360.0], "spin": [-420.0, 420.0], "radius": r * 0.45, "life_rand": 0.4,
			"drift": [40.0, 120.0]}),
			FxKit.look(FxKit.P_DEBRIS, {}), sq],
	]
	_parts[key] = {"ground": ground, "air": air}
	return _parts[key]


## 一笔斩中的一次性零件。刀光和火星走常驻的粒子池，这里只有溅墨（它要按刀的方向定形状）。
func _slash_parts() -> Dictionary:
	if _parts.has(&"slash"):
		return _parts[&"slash"]
	var ground: Array = [
		[1, 0.8, FxKit.motion({"size": [190.0, 190.0], "drift": [GROUND_DRIFT, GROUND_DRIFT]}),
			FxKit.look(FxKit.BLOT, {"cells": 5.0, "wet": 0.80, "squeeze": 1.6}), FxKit.square()],
	]
	_parts[&"slash"] = {"ground": ground, "air": []}
	return _parts[&"slash"]


## 常驻的粒子池：高频的小特效逐粒放出，不为每一次命中新建节点。
## 纸底很浅，加法发光只会发白，所以火星都带实体颜色：头上一点白热（hot），身子橙红，尾巴朱红。
func _build_pools() -> void:
	var sq: Texture2D = FxKit.square()
	var spark: Dictionary = {"body": 0.95, "streak": 1.0, "fade_out": 0.5, "lead": 1.0, "min_px": 1.7, "nose": 1.0}
	# 火羽命中的火星与一小朵火光；重弹那朵大一圈。
	_pool(_low, &"hit", 320, 0.26, {"damp": [1200.0, 2400.0], "base": 4.0, "size": [2.6, 4.8], "scale_curve": [[0.0, 1.0], [0.5, 0.8], [1.0, 0.25]], "life_rand": 0.4, "align": true, "stretch": [760.0, 2.2]}, FxKit.P_GLOW,
		spark.merged({"col_a": Vector3(2.4, 0.40, 0.03), "col_b": Vector3(1.8, 0.19, 0.012), "col_c": Vector3(0.8, 0.04, 0.006), "mid": 0.45, "hot": 3.0}), FxKit.streak())
	_pool(_low, &"hit_pop", 64, 0.09, {"size": [40.0, 54.0], "angle": [0.0, 360.0]}, FxKit.FLASH, {"tint": Vector3(2.2, 0.36, 0.03), "hot": 2.2, "rays": 7.0, "thick": 0.030, "core": 0.17}, sq)
	_pool(_low, &"hit_pop_heavy", 32, 0.12, {"size": [78.0, 96.0], "angle": [0.0, 360.0]}, FxKit.FLASH, {"tint": Vector3(2.5, 0.40, 0.03), "hot": 3.2, "rays": 11.0, "thick": 0.028, "core": 0.14}, sq)
	# 一笔斩中：刀光一道，朱砂火星一把。
	_pool(_top, &"slash_cut", 16, 0.14, {"base": 4.0, "size": [48.0, 48.0], "align": true}, FxKit.SLASH, {}, FxKit.streak())
	_pool(_top, &"slash_spark", 160, 0.38, {"damp": [900.0, 2000.0], "base": 4.0, "size": [2.6, 5.0], "stretch": [900.0, 2.6], "scale_curve": [[0.0, 1.0], [0.5, 0.8], [1.0, 0.2]], "life_rand": 0.4, "align": true}, FxKit.P_GLOW,
		spark.merged({"col_a": Vector3(2.3, 0.17, 0.02), "col_b": Vector3(1.4, 0.06, 0.01), "col_c": Vector3(0.6, 0.02, 0.005), "mid": 0.4, "hot": 3.4}), FxKit.streak())
	# 敌机枪口的一小朵，颜色跟弹走；花心让出来给刚出膛的弹。
	for hue: String in BULLET_TINT:
		_pool(_low, StringName("muzzle" + hue), 48, 0.16, {"size": [80.0, 100.0], "angle": [0.0, 360.0]}, FxKit.FLASH,
			{"tint": BULLET_TINT[hue], "hot": 0.0, "rays": 9.0, "thick": 0.036, "core": 0.0, "halo": 0.5, "hollow": 0.16}, sq)
	# 敌弹被截断：弹的亮色缩进去，墨洇出来，再崩两粒金屑。
	for hue: String in BULLET_TINT:
		_pool(_top, StringName("cancel" + hue), 96, 0.42, {"size": [38.0, 62.0], "angle": [0.0, 360.0], "life_rand": 0.3, "drift": [GROUND_DRIFT, GROUND_DRIFT]}, FxKit.DAB,
			{"tint": BULLET_TINT[hue], "depth": 0.82, "glow": 1.0, "from": 0.22, "to": 0.52}, sq)
	_pool(_top, &"grain", 256, 0.42, {"damp": [500.0, 900.0], "base": 4.0, "size": [2.2, 3.6], "scale_curve": [[0.0, 1.0], [0.6, 0.8], [1.0, 0.3]], "life_rand": 0.45, "align": true, "stretch": [360.0, 1.7]}, FxKit.P_GLOW,
		spark.merged({"col_a": Vector3(1.5, 0.62, 0.05), "col_b": Vector3(1.1, 0.40, 0.03), "col_c": Vector3(0.6, 0.18, 0.02), "mid": 0.4, "hot": 1.4}), FxKit.streak())
	# 擦弹的金色火星。
	_pool(_top, &"graze", 96, 0.26, {"damp": [500.0, 1000.0], "base": 4.0, "size": [2.8, 4.2], "stretch": [560.0, 2.0], "scale_curve": [[0.0, 1.0], [0.6, 0.8], [1.0, 0.25]], "life_rand": 0.35, "align": true}, FxKit.P_GLOW,
		spark.merged({"col_a": Vector3(1.9, 0.80, 0.07), "col_b": Vector3(1.5, 0.48, 0.03), "col_c": Vector3(0.7, 0.18, 0.02), "mid": 0.45, "hot": 2.6}), FxKit.streak())
	# 墨矢命中：石青色火星与一小朵青光。
	_pool(_low, &"jade", 96, 0.28, {"damp": [900.0, 1700.0], "base": 4.0, "size": [2.6, 4.4], "stretch": [560.0, 2.2], "scale_curve": [[0.0, 1.0], [0.5, 0.8], [1.0, 0.25]], "life_rand": 0.4, "align": true}, FxKit.P_GLOW,
		spark.merged({"col_a": Vector3(0.04, 0.95, 0.62), "col_b": Vector3(0.02, 0.50, 0.36), "col_c": Vector3(0.01, 0.20, 0.17), "mid": 0.4, "hot": 1.8}), FxKit.streak())
	_pool(_low, &"jade_pop", 48, 0.12, {"size": [56.0, 72.0], "angle": [0.0, 360.0]}, FxKit.FLASH, {"tint": Vector3(0.02, 0.70, 0.48), "hot": 1.8, "rays": 9.0, "thick": 0.034, "core": 0.16}, sq)
	# 飞墨：运笔、斩口、消弹都从这一池里放。大小悬殊，大小由着色器定，这里给的是最大的那颗。
	# 执笔时战场慢到四分之一，寿命按这个给短，看上去是半秒多。
	_pool(_low, &"spray", 192, 0.42, {"damp": [900.0, 1900.0], "size": [11.0, 13.0], "scale_curve": [[0.0, 1.0], [0.5, 0.95], [1.0, 0.85]], "life_rand": 0.35, "align": true, "stretch": [420.0, 2.8]}, FxKit.P_DROP, {"shuffle": 1.0, "tiny": 0.30}, sq)
	# 起笔那一下的墨晕。同样按慢镜给寿命，实际约四分之一秒。
	_pool(_low, &"nib", 8, 0.12, {"size": [104.0, 104.0], "angle": [0.0, 360.0]}, FxKit.DAB, {"depth": 0.66, "from": 0.14, "to": 0.56}, sq)


func _pool(parent: Node2D, pool_name: StringName, amount: int, life: float, move: Dictionary, shader: Shader, params: Dictionary, tex: Texture2D) -> void:
	var p: GPUParticles2D = FxKit.pool(amount, life, FxKit.motion(move), FxKit.look(shader, params), tex)
	p.name = String(pool_name)
	parent.add_child(p)
	_pools[pool_name] = p


## 预热（scripts/fx/prewarm.gd）用：把现有的每种特效各摆一份到 parent 里，寿命给得很长，编译再慢也不会没画就灭了。
## 直接取当前的配方和粒子池，新加的池子不用在这里登记；新加的一次性配方要在 _all_recipes 里点到。
func fill_prewarm(parent: Node2D, pos: Vector2) -> void:
	var pools := Node2D.new()
	parent.add_child(pools)
	bind_stage(pools, pools, pools)
	var looks: Array = []
	for p: GPUParticles2D in _pools.values():
		looks.append([p.process_material, p.material, p.texture])
	for recipe: Dictionary in _all_recipes():
		for layer: Array in recipe.values():
			for spec: Array in layer:
				looks.append([spec[2], spec[3], spec[4]])
	bind_stage(null, null, null)
	pools.free()
	for l: Array in looks:
		var p: GPUParticles2D = FxKit.burst(2, 600.0, l[0], l[1], l[2])
		p.position = pos
		parent.add_child(p)
		p.emitting = true
	if _post != null:
		var post := MeshInstance2D.new()
		post.mesh = _post.mesh
		post.material = _post_mat
		post.position = pos
		post.z_index = _post.z_index
		parent.add_child(post)


## 全部一次性配方。算过一次就存在 _parts 里，第一次爆炸时不用再造材质。
func _all_recipes() -> Array:
	for size: StringName in SIZES:
		_explosion_parts(size)
	_slash_parts()
	return _parts.values()
