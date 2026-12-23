class_name EnemyBullets
extends MultiMeshInstance2D
## 全部敌弹：数据放在几个数组里，一次批量画出（MultiMesh），画法见 shaders/enemy_bullet.gdshader。

const MAX_BULLETS: int = 600
## 形状编号（与着色器一致）。
const RICE: int = 1
const PETAL: int = 5
## 每颗弹的方片范围（逻辑单位，局部 +x 是飞行方向）：中心沿 x 的偏移、半长、半宽。
## 往后偏是给尾巴留地方；要装得下辉光和墨晕。着色器从材质参数拿同一份数。
const RICE_BOX := Vector3(-5.0, 26.5, 19.5)
const PETAL_BOX := Vector3(-1.5, 25.5, 22.0)
## 判定圆半径。
const HIT_RADIUS: float = 4.2
## 每颗弹分几层画：墨晕、色身、白芯。
const LAYERS: int = 3
## 前后次序：盖过机身（最高 32）、尾焰（36）、特效（40）和笔杆（55），只让自机的判定点（57）在它上面。
const DRAW_Z: int = 56
const CYAN := Color(0.2, 1.0, 1.25)
const MAGENTA := Color(1.35, 0.18, 0.95)
const AMBER := Color(1.45, 0.62, 0.1)
## 出界多远后回收。
const OUT_MARGIN: float = 48.0

var count: int = 0
var pos := PackedVector2Array()
var vel := PackedVector2Array()
var age := PackedFloat32Array()
var life := PackedFloat32Array()
var omega := PackedFloat32Array()
var seeds := PackedFloat32Array()
var kind := PackedInt32Array()
var tint := PackedColorArray()
var grazed := PackedByteArray()


func _ready() -> void:
	pos.resize(MAX_BULLETS)
	vel.resize(MAX_BULLETS)
	age.resize(MAX_BULLETS)
	life.resize(MAX_BULLETS)
	omega.resize(MAX_BULLETS)
	seeds.resize(MAX_BULLETS)
	kind.resize(MAX_BULLETS)
	tint.resize(MAX_BULLETS)
	grazed.resize(MAX_BULLETS)
	var quad := QuadMesh.new()
	quad.size = Vector2(1.0, 1.0)
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_2D
	mm.use_colors = true
	mm.use_custom_data = true
	mm.mesh = quad
	# 每颗弹三个实例：先是全部墨晕，再是全部色身，最后全部白芯。同一次绘制里按先后叠，
	# 密集时一颗弹的墨晕和色身就不会盖住旁边那颗的亮芯。
	mm.instance_count = MAX_BULLETS * LAYERS
	mm.visible_instance_count = 0
	multimesh = mm
	z_index = DRAW_Z
	var mat := material as ShaderMaterial
	mat.set_shader_parameter(&"rice_box", RICE_BOX)
	mat.set_shader_parameter(&"petal_box", PETAL_BOX)
	mat.set_shader_parameter(&"hit_radius", HIT_RADIUS)


## 发一颗子弹。angle 为飞行方向（弧度，0 朝右，PI/2 朝下）；spin 是方向每秒转多少弧度。
func fire(p: Vector2, angle: float, speed: float, shape: int, color: Color, spin: float = 0.0, lifetime: float = 12.0) -> void:
	if count >= MAX_BULLETS:
		return
	var i: int = count
	count += 1
	pos[i] = p
	vel[i] = Vector2.from_angle(angle) * speed
	age[i] = 0.0
	life[i] = lifetime
	omega[i] = spin
	seeds[i] = randf()
	kind[i] = shape
	tint[i] = color
	grazed[i] = 0


func tick(delta: float) -> void:
	var i: int = 0
	while i < count:
		age[i] += delta
		if omega[i] != 0.0:
			vel[i] = vel[i].rotated(omega[i] * delta)
		var p: Vector2 = pos[i] + vel[i] * delta
		pos[i] = p
		if age[i] > life[i] or p.x < -OUT_MARGIN or p.x > Game.PLAY_W + OUT_MARGIN or p.y < -OUT_MARGIN or p.y > Game.PLAY_H + OUT_MARGIN:
			_remove(i)
		else:
			i += 1
	_draw_all()


func _remove(i: int) -> void:
	count -= 1
	if i != count:
		pos[i] = pos[count]
		vel[i] = vel[count]
		age[i] = age[count]
		life[i] = life[count]
		omega[i] = omega[count]
		seeds[i] = seeds[count]
		kind[i] = kind[count]
		tint[i] = tint[count]
		grazed[i] = grazed[count]


func _draw_all() -> void:
	var mm: MultiMesh = multimesh
	mm.visible_instance_count = count * LAYERS
	for i: int in range(count):
		var a: float = age[i]
		# 出膛时略大、略淡，随后收实；寿命到头才很快淡掉，还有判定的弹不能看着像已经没了。
		var born: float = minf(a / 0.14, 1.0)
		var grow: float = lerpf(1.5, 1.0, born * born)
		var alpha: float = lerpf(0.35, 1.0, born) * clampf((life[i] - a) / 0.12, 0.0, 1.0)
		var box: Vector3 = RICE_BOX if kind[i] == RICE else PETAL_BOX
		var angle: float = vel[i].angle()
		var at: Vector2 = pos[i] + Vector2.from_angle(angle) * (box.x * grow)
		var xf := Transform2D(angle, Vector2(box.y, box.z) * (2.0 * grow), 0.0, at)
		var c: Color = tint[i]
		c.a = alpha
		var ph: float = seeds[i] * TAU + a * 11.0
		var data := Color(cos(ph), sin(ph), float(kind[i]), 0.0)
		for layer: int in range(LAYERS):
			var at_index: int = count * layer + i
			data.a = float(layer)
			mm.set_instance_transform_2d(at_index, xf)
			mm.set_instance_color(at_index, c)
			mm.set_instance_custom_data(at_index, data)


## 有没有子弹碰到以 center 为圆心、r 为半径的圆。碰到的那颗会被移除。
func hit_circle(center: Vector2, r: float) -> bool:
	var rr: float = (r + HIT_RADIUS) * (r + HIT_RADIUS)
	for i: int in range(count):
		if pos[i].distance_squared_to(center) <= rr:
			_remove(i)
			return true
	return false


## 擦弹：返回这一帧新擦到的子弹数（每颗只算一次）。
func graze_circle(center: Vector2, r: float) -> int:
	var n: int = 0
	var rr: float = (r + HIT_RADIUS) * (r + HIT_RADIUS)
	for i: int in range(count):
		if grazed[i] == 0 and pos[i].distance_squared_to(center) <= rr:
			grazed[i] = 1
			n += 1
	return n


## 消掉圆内的子弹，返回 [位置, 颜色, 位置, 颜色, ...] 供特效用。
func cancel_circle(center: Vector2, r: float) -> Array:
	var out: Array = []
	var rr: float = (r + HIT_RADIUS) * (r + HIT_RADIUS)
	var i: int = 0
	while i < count:
		if pos[i].distance_squared_to(center) <= rr:
			out.append(pos[i])
			out.append(tint[i])
			_remove(i)
		else:
			i += 1
	return out


## 消掉离折线 points 不超过 r 的子弹（一笔斩过去、墨墙挡住）。返回格式同 cancel_circle。
func cancel_polyline(points: PackedVector2Array, r: float, box: Rect2) -> Array:
	var out: Array = []
	if points.size() < 2:
		return out
	var rr: float = (r + HIT_RADIUS) * (r + HIT_RADIUS)
	# 先用包住整条折线的矩形粗筛，绝大多数敌弹不用逐段比。
	var near: Rect2 = box.grow(r + HIT_RADIUS)
	var i: int = 0
	while i < count:
		var p: Vector2 = pos[i]
		if not near.has_point(p):
			i += 1
			continue
		var hit: bool = false
		for k: int in range(points.size() - 1):
			var q: Vector2 = Geometry2D.get_closest_point_to_segment(p, points[k], points[k + 1])
			if q.distance_squared_to(p) <= rr:
				hit = true
				break
		if hit:
			out.append(p)
			out.append(tint[i])
			_remove(i)
		else:
			i += 1
	return out


func clear_all() -> Array:
	var out: Array = []
	for i: int in range(count):
		out.append(pos[i])
		out.append(tint[i])
	count = 0
	multimesh.visible_instance_count = 0
	return out
