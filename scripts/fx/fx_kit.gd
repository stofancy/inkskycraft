class_name FxKit
## 搭特效用的小工具：粒子的运动交给引擎的粒子材质（ParticleProcessMaterial），
## 粒子的样子交给 shaders/fx 里的着色器。这里把两者的常用配置各包成一个函数，配方写起来短。

const P_GLOW: Shader = preload("res://shaders/fx/p_glow.gdshader")
const P_FIRE: Shader = preload("res://shaders/fx/p_fire.gdshader")
const P_INK: Shader = preload("res://shaders/fx/p_ink.gdshader")
const P_SMOKE: Shader = preload("res://shaders/fx/p_smoke.gdshader")
const P_DEBRIS: Shader = preload("res://shaders/fx/p_debris.gdshader")
const FLASH: Shader = preload("res://shaders/fx/flash.gdshader")
const RING: Shader = preload("res://shaders/fx/ring.gdshader")
const SPLAT: Shader = preload("res://shaders/fx/splat.gdshader")
const SLASH: Shader = preload("res://shaders/fx/slash.gdshader")
const P_EMBER: Shader = preload("res://shaders/fx/p_ember.gdshader")
const BLOT: Shader = preload("res://shaders/fx/blot.gdshader")
const BLAZE: Shader = preload("res://shaders/fx/blaze.gdshader")
const GUST: Shader = preload("res://shaders/fx/gust.gdshader")
const P_DROP: Shader = preload("res://shaders/fx/p_drop.gdshader")
const DAB: Shader = preload("res://shaders/fx/dab.gdshader")

static var _square: ImageTexture = null
static var _streak: ImageTexture = null


## 16×16 的白方块。粒子的大小 = 16 × 粒子缩放，形状由着色器画。
static func square() -> Texture2D:
	if _square == null:
		_square = _white(16, 16)
	return _square


## 4×16 的白竖条，给拉成一道的火星用。
static func streak() -> Texture2D:
	if _streak == null:
		_streak = _white(4, 16)
	return _streak


static func _white(w: int, h: int) -> ImageTexture:
	var img: Image = Image.create_empty(w, h, false, Image.FORMAT_RGBA8)
	img.fill(Color.WHITE)
	return ImageTexture.create_from_image(img)


## 曲线贴图。points 是 [位置 0..1, 值] 的列表。
static func curve(points: Array) -> CurveTexture:
	var c := Curve.new()
	var top: float = 1.0
	for p: Array in points:
		top = maxf(top, float(p[1]))
	c.max_value = top
	for p: Array in points:
		c.add_point(Vector2(float(p[0]), float(p[1])))
	var t := CurveTexture.new()
	t.width = 64
	t.curve = c
	return t


## 分轴的曲线贴图：x、y 各一条。
static func curve_xy(px: Array, py: Array) -> CurveXYZTexture:
	var t := CurveXYZTexture.new()
	t.width = 64
	t.curve_x = curve(px).curve
	t.curve_y = curve(py).curve
	t.curve_z = curve([[0.0, 1.0], [1.0, 1.0]]).curve
	return t


## 粒子怎么动。c 里可用的键（都可省略）：
##   spread 散开角度（度，180 是四面八方）、dir 朝向、vel [最小, 最大] 初速、damp [最小, 最大] 减速、
##   gravity 重力（Vector2）、size [最小, 最大] 粒子大小（像素）、base 贴图边长（默认 16）、
##   scale_curve 大小随寿命的曲线、angle [最小, 最大] 初始角度（度）、spin [最小, 最大] 自转（度每秒）、
##   radius 出生范围半径、life_rand 寿命随机 0..1、align 是否让 Y 轴对齐速度、
##   stretch [最大速度, 拉长倍数] 飞得快时沿速度方向拉长、turbulence [强度, 尺度] 扰流、
##   turb_influence [最小, 最大] 扰流能把速度带偏多少（默认 0.05～0.2）、
##   drift [最小, 最大] 向屏幕下方的漂移速度（像素每秒）：单独叠加，不受减速影响，初速耗尽后仍被甩向身后。
static func motion(c: Dictionary) -> ParticleProcessMaterial:
	var m := ParticleProcessMaterial.new()
	m.particle_flag_disable_z = true
	var g: Vector2 = c.get("gravity", Vector2.ZERO)
	m.gravity = Vector3(g.x, g.y, 0.0)
	var dir: Vector2 = c.get("dir", Vector2.RIGHT)
	m.direction = Vector3(dir.x, dir.y, 0.0)
	m.spread = float(c.get("spread", 180.0))
	var vel: Array = c.get("vel", [0.0, 0.0])
	m.initial_velocity_min = float(vel[0])
	m.initial_velocity_max = float(vel[1])
	var damp: Array = c.get("damp", [0.0, 0.0])
	m.damping_min = float(damp[0])
	m.damping_max = float(damp[1])
	var size: Array = c.get("size", [16.0, 16.0])
	var base: float = float(c.get("base", 16.0))
	m.scale_min = float(size[0]) / base
	m.scale_max = float(size[1]) / base
	if c.has("scale_curve"):
		m.scale_curve = curve(c["scale_curve"])
	var angle: Array = c.get("angle", [0.0, 0.0])
	m.angle_min = float(angle[0])
	m.angle_max = float(angle[1])
	var spin: Array = c.get("spin", [0.0, 0.0])
	m.angular_velocity_min = float(spin[0])
	m.angular_velocity_max = float(spin[1])
	if c.has("radius"):
		m.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
		m.emission_sphere_radius = float(c["radius"])
	m.lifetime_randomness = float(c.get("life_rand", 0.0))
	m.particle_flag_align_y = bool(c.get("align", false))
	if c.has("stretch"):
		var st: Array = c["stretch"]
		m.scale_over_velocity_min = 0.0
		m.scale_over_velocity_max = float(st[0])
		m.scale_over_velocity_curve = curve_xy([[0.0, 1.0], [1.0, 1.0]], [[0.0, 1.0], [1.0, float(st[1])]])
	if c.has("turbulence"):
		var tb: Array = c["turbulence"]
		m.turbulence_enabled = true
		m.turbulence_noise_strength = float(tb[0])
		m.turbulence_noise_scale = float(tb[1])
		var ti: Array = c.get("turb_influence", [0.05, 0.2])
		m.turbulence_influence_min = float(ti[0])
		m.turbulence_influence_max = float(ti[1])
	if c.has("drift"):
		var dr: Array = c["drift"]
		m.directional_velocity_min = float(dr[0])
		m.directional_velocity_max = float(dr[1])
		m.directional_velocity_curve = curve_xy([[0.0, 0.0], [1.0, 0.0]], [[0.0, 1.0], [1.0, 1.0]])
	return m


## 粒子长什么样：一个着色器加它的参数。
static func look(shader: Shader, params: Dictionary = {}) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = shader
	for k: String in params:
		m.set_shader_parameter(k, params[k])
	return m


## 一次性喷发的粒子：出现时全部同时放出，放完即止。
static func burst(amount: int, life: float, move: ParticleProcessMaterial, draw: ShaderMaterial, tex: Texture2D = null) -> GPUParticles2D:
	var p := GPUParticles2D.new()
	p.amount = maxi(1, amount)
	p.lifetime = life
	p.one_shot = true
	p.explosiveness = 1.0
	p.emitting = false
	p.fixed_fps = 0
	p.process_material = move
	p.material = draw
	p.texture = tex if tex != null else square()
	p.visibility_rect = Rect2(-700.0, -700.0, 1400.0, 1400.0)
	return p


## 常驻的粒子池：不自己发射，由代码逐粒放出（命中火星这类每秒几十次的小特效用）。
static func pool(amount: int, life: float, move: ParticleProcessMaterial, draw: ShaderMaterial, tex: Texture2D = null) -> GPUParticles2D:
	var p := GPUParticles2D.new()
	p.amount = amount
	p.lifetime = life
	p.one_shot = false
	p.explosiveness = 0.0
	p.emitting = false
	p.fixed_fps = 0
	p.process_material = move
	p.material = draw
	p.texture = tex if tex != null else square()
	# 池子挂在战场原点，粒子在整个战场范围内都要画。
	p.visibility_rect = Rect2(-200.0, -200.0, 1300.0, 1600.0)
	return p


## 单张的程序化图形（火球、闪光、冲击环、泼墨）：当成只有一个粒子的喷发，寿命进度由引擎推进。
## size 是边长（像素），grow 是大小随寿命的曲线（可省）。
static func sheet(shader: Shader, size: float, life: float, params: Dictionary = {}, grow: Array = [], spin: bool = true) -> GPUParticles2D:
	var c: Dictionary = {"size": [size, size]}
	if spin:
		c["angle"] = [0.0, 360.0]
	if not grow.is_empty():
		c["scale_curve"] = grow
	var p: GPUParticles2D = burst(1, life, motion(c), look(shader, params))
	return p
