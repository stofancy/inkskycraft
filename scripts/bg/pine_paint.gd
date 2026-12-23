extends Node2D
## 水墨松的画稿：启动时一笔一笔画进一张图（ATLAS_COLS × ATLAS_ROWS 棵不同的松），读回后带上多级缩小图，
## 山上的每棵松就是其中一格。笔画的边由抗锯齿和缩小图化开，远看是一团淡墨，凑近看有针、有枝、有鳞皴。
## 一棵树从后往前画：根下的苔地 → 背后的松盘 → 树干和枝 → 前面的松盘。
##
## 图里存的不是颜色，而是墨的浓淡，上色在 shaders/bg/pine.gdshader：
##   R 墨的浓淡（0 淡 1 浓），G 赭石的多少（树干），B 受光，A 盖住多少。颜色已乘过 A。

const ATLAS_COLS: int = 4
const ATLAS_ROWS: int = 2
## 每格的像素。
const CELL: int = 512
## 每格画面覆盖的范围（一棵树的高度约为 1）：横向 -HALF_W..HALF_W，纵向 BOTTOM..BOTTOM+2*HALF_W。
const HALF_W: float = 0.70
const BOTTOM: float = -0.16

## 八种树形：高、倾斜、弯、枝数、枝长、松盘大小、最低一枝在多高、墨重。
const FORMS: Array = [
	[0.98, 0.10, 0.05, 6, 0.46, 0.155, 0.42, 1.00], # 迎客：左侧一枝伸得远
	[1.00, -0.04, 0.03, 8, 0.34, 0.120, 0.34, 0.95], # 挺直，层层平盘
	[0.80, 0.20, 0.08, 5, 0.42, 0.170, 0.55, 1.00], # 斜出的伞盖
	[1.00, -0.12, 0.06, 5, 0.30, 0.105, 0.50, 0.85], # 高而疏
	[0.62, 0.06, 0.05, 5, 0.40, 0.150, 0.36, 0.95], # 矮壮
	[0.74, -0.30, 0.09, 5, 0.40, 0.140, 0.46, 1.00], # 探身
	[0.92, 0.02, 0.07, 7, 0.40, 0.135, 0.38, 0.90], # 枝多盘小
	[0.70, 0.16, 0.05, 4, 0.34, 0.125, 0.48, 0.80], # 小而淡
]

var _pts := PackedVector2Array()
var _cols := PackedColorArray()
var _rng := RandomNumberGenerator.new()
var _origin := Vector2.ZERO


static func atlas_size() -> Vector2i:
	return Vector2i(ATLAS_COLS * CELL, ATLAS_ROWS * CELL)


func _draw() -> void:
	_pts.clear()
	_cols.clear()
	for i: int in range(ATLAS_COLS * ATLAS_ROWS):
		_rng.seed = 7301 + i * 97
		_origin = Vector2(i % ATLAS_COLS, i / ATLAS_COLS) * float(CELL)
		_tree(FORMS[i], i)
	var idx := PackedInt32Array()
	idx.resize(_pts.size())
	for i: int in range(idx.size()):
		idx[i] = i
	RenderingServer.canvas_item_add_triangle_array(get_canvas_item(), idx, _pts, _cols)


func _r(a: float, b: float) -> float:
	return _rng.randf_range(a, b)


# 树的坐标（y 向上，根在原点）→ 图上的像素。
func _px(p: Vector2) -> Vector2:
	var s: float = float(CELL) / (HALF_W * 2.0)
	return _origin + Vector2((p.x + HALF_W) * s, float(CELL) - (p.y - BOTTOM) * s)


func _tri(a: Vector2, b: Vector2, c: Vector2, ca: Color, cb: Color, cc: Color) -> void:
	_pts.append(_px(a)); _pts.append(_px(b)); _pts.append(_px(c))
	_cols.append(ca); _cols.append(cb); _cols.append(cc)


# 一团边缘化开的淡墨。
func _blot(c: Vector2, rx: float, ry: float, col: Color) -> void:
	var rim := Color(col, 0.0)
	var mid := Color(col, col.a * 0.62)
	var n: int = 18
	var wob: PackedFloat32Array = []
	for i: int in range(n):
		wob.append(_r(0.80, 1.18))
	for i: int in range(n):
		var j: int = (i + 1) % n
		var d0 := Vector2(cos(TAU * i / n) * rx, sin(TAU * i / n) * ry) * wob[i]
		var d1 := Vector2(cos(TAU * j / n) * rx, sin(TAU * j / n) * ry) * wob[j]
		_tri(c, c + d0 * 0.5, c + d1 * 0.5, col, mid, mid)
		_tri(c + d0 * 0.5, c + d0, c + d1, mid, rim, rim)
		_tri(c + d0 * 0.5, c + d1, c + d1 * 0.5, mid, rim, mid)


# 几个控制点连成一条顺滑的线。
func _curve(ctrl: PackedVector2Array, per: int) -> PackedVector2Array:
	var line: PackedVector2Array = []
	var n: int = ctrl.size()
	for i: int in range(n - 1):
		for k: int in range(per):
			line.append(ctrl[i].cubic_interpolate(ctrl[i + 1], ctrl[maxi(i - 1, 0)], ctrl[mini(i + 2, n - 1)], float(k) / float(per)))
	line.append(ctrl[n - 1])
	return line


func _at(line: PackedVector2Array, t: float) -> Vector2:
	var f: float = clampf(t, 0.0, 1.0) * float(line.size() - 1)
	var i: int = mini(int(f), line.size() - 2)
	return line[i].lerp(line[i + 1], f - float(i))


# 沿线的一笔，宽度从 w0 收到 w1，边缘略有粗细，墨色时干时湿。
# side 不为 0 时只画靠那一侧的一条边，占半宽的 cover，用来勾轮廓。
func _stroke(line: PackedVector2Array, w0: float, w1: float, col: Color, side: float = 0.0, cover: float = 1.0, dry: float = 0.12) -> void:
	var n: int = line.size()
	var l: PackedVector2Array = []
	var r: PackedVector2Array = []
	var c: PackedColorArray = []
	for i: int in range(n):
		var t: Vector2 = (line[mini(i + 1, n - 1)] - line[maxi(i - 1, 0)]).normalized()
		var nn := Vector2(t.y, -t.x)
		var w: float = lerpf(w0, w1, float(i) / float(n - 1))
		if side == 0.0:
			l.append(line[i] - nn * w * _r(0.90, 1.10))
			r.append(line[i] + nn * w * _r(0.90, 1.10))
		else:
			l.append(line[i] + nn * w * side * (1.0 - cover * _r(0.45, 1.25)))
			r.append(line[i] + nn * w * side * _r(0.98, 1.12))
		c.append(Color(clampf(col.r + _r(-dry, dry), 0.0, 1.0), col.g, col.b, clampf(col.a * (1.0 - dry * _r(0.0, 2.6)), 0.0, 1.0)))
	for i: int in range(n - 1):
		_tri(l[i], r[i], l[i + 1], c[i], c[i], c[i + 1])
		_tri(r[i], r[i + 1], l[i + 1], c[i], c[i + 1], c[i + 1])


# 一簇松针：从簇心向上、向外撒开的一扇，根粗梢细。
func _fan(c: Vector2, r: float, out: float, tone: float, lit: float, alpha: float) -> void:
	var n: int = _rng.randi_range(15, 21)
	for i: int in range(n):
		var a: float = deg_to_rad(90.0 - out * 38.0 + (float(i) / float(n - 1) - 0.5) * 205.0 + _r(-6.0, 6.0))
		var d := Vector2(cos(a), sin(a) * 0.86)
		var reach: float = r * _r(0.72, 1.08)
		var w: float = 0.0030 * _r(0.75, 1.35)
		var q := Vector2(-d.y, d.x) * w
		var k: float = clampf(tone + _r(-0.16, 0.16), 0.0, 1.0)
		var base := Color(k, 0.0, lit, alpha)
		var tip := Color(k * 0.82, 0.0, lit, alpha * 0.75)
		var m: Vector2 = c + d * reach * 0.55
		_tri(c - q * 0.7, c + q * 0.7, m + q, base, base, base)
		_tri(c - q * 0.7, m + q, m - q, base, base, base)
		_tri(m - q, m + q, c + d * reach, base, base, tip)


# 一盘松叶：平底、拱顶，先罩一层淡墨，再由上到下、由淡到浓地撒针。
func _pad(c: Vector2, pw: float, tone: float) -> void:
	var ph: float = pw * _r(0.34, 0.50)
	_blot(c + Vector2(0.0, ph * 0.55), pw * 1.12, ph * 1.45, Color(tone * 0.55, 0.0, 0.5, 0.42))
	var n: int = int(round(pw * 135.0)) + 3
	var spots: Array[Vector3] = []
	for i: int in range(n):
		var u: float = _r(-1.0, 1.0)
		var v: float = _r(0.0, 1.0) * (1.0 - u * u * 0.85)
		spots.append(Vector3(u, v, _r(0.0, 1.0)))
	spots.sort_custom(func(a: Vector3, b: Vector3) -> bool: return a.y > b.y)
	for s: Vector3 in spots:
		var r: float = lerpf(0.040, 0.078, s.z * s.z) * lerpf(1.1, 0.75, absf(s.x)) * (0.75 + pw * 2.0)
		var low: float = 1.0 - s.y
		_fan(c + Vector2(s.x * pw * 0.92, s.y * ph), r, s.x, tone * lerpf(0.42, 1.0, low) * _r(0.80, 1.12), lerpf(1.0, 0.15, low), 0.86)
	# 盘底压几笔重的，和枝条接上
	for i: int in range(int(pw * 34.0)):
		var u2: float = _r(-0.75, 0.75)
		_fan(c + Vector2(u2 * pw, _r(-0.006, 0.008)), _r(0.022, 0.036), u2, minf(tone * 1.2, 1.0), 0.0, 0.85)


func _tree(form: Array, index: int) -> void:
	var h: float = form[0]
	var lean: float = form[1]
	var bend: float = form[2]
	var count: int = form[3]
	var reach: float = form[4]
	var pad_w: float = form[5]
	var low: float = form[6]
	var ink: float = form[7]
	# 树干：下段稳、上段有几处折
	var ctrl: PackedVector2Array = []
	var phase: float = _r(0.0, TAU)
	for i: int in range(8):
		var t: float = float(i) / 7.0
		var kink: float = _r(-0.026, 0.026) * smoothstep(0.05, 0.4, t)
		ctrl.append(Vector2(lean * pow(t, 1.35) + bend * (sin(t * 5.6 + phase) - sin(phase)) * smoothstep(0.0, 0.5, t) + kink, h * t * 0.94))
	var trunk: PackedVector2Array = _curve(ctrl, 5)
	# 根下的苔地：一片淡墨、几条露根、几点苔
	_blot(Vector2(0.02, -0.012), 0.26, 0.060, Color(0.50, 0.12, 0.3, 0.40))
	_blot(Vector2(-0.03, -0.020), 0.13, 0.032, Color(0.72, 0.10, 0.2, 0.45))
	# 枝：交替左右，越往上越短；每枝带一到三盘叶
	var back: Array = []
	var front: Array = []
	var limbs: Array[PackedVector2Array] = []
	var side: float = -1.0 if index % 2 == 0 else 1.0
	for b: int in range(count):
		var t0: float = lerpf(low, 0.95, float(b) / float(maxi(count - 1, 1)))
		var o: Vector2 = _at(trunk, t0)
		var length: float = reach * lerpf(1.0, 0.36, (t0 - low) / maxf(0.96 - low, 0.01)) * _r(0.72, 1.12)
		if index == 0 and b == 1:
			length = reach * 1.18
		length = minf(length, HALF_W - 0.13 - absf(o.x + side * pad_w * 0.2))
		var bones: PackedVector2Array = []
		var rise: float = _r(0.02, 0.34)
		for i: int in range(5):
			var u: float = float(i) / 4.0
			bones.append(o + Vector2(side * length * u, length * (rise * sin(u * 2.6) - 0.05 * u) + (_r(-0.016, 0.016) if i > 0 else 0.0)))
		var limb: PackedVector2Array = _curve(bones, 4)
		limbs.append(limb)
		var pads: int = 1 + int(length > reach * 0.45) + int(length > reach * 0.85)
		for p: int in range(pads):
			var u3: float = lerpf(1.0, 0.42, float(p) / float(maxi(pads, 1)))
			var spot: Vector2 = _at(limb, u3) + Vector2(0.0, _r(0.004, 0.022))
			var w: float = pad_w * _r(0.62, 1.30) * lerpf(1.0, 0.72, t0) * (1.0 if p == 0 else 0.80)
			if _rng.randf() < 0.38:
				back.append([spot + Vector2(_r(-0.04, 0.04), 0.030), w * 0.95, 0.50 * ink])
			else:
				front.append([spot, w, _r(0.72, 1.0) * ink])
		side = -side
	front.append([_at(trunk, 1.0) + Vector2(0.0, 0.0), pad_w * _r(0.66, 0.92), 0.86 * ink])
	back.append([_at(trunk, 0.86) + Vector2(_r(-0.08, 0.08), 0.02), pad_w * 0.8, 0.48 * ink])

	for p: Array in back:
		_pad(p[0], p[1], p[2])
	for limb: PackedVector2Array in limbs:
		_stroke(limb, 0.0100, 0.0028, Color(0.66, 0.66, 0.4, 0.95))
		_stroke(limb, 0.0100, 0.0028, Color(1.0, 0.35, 0.0, 0.90), 1.0, 0.80, 0.25)
		# 枝上的小杈
		for k: int in range(3):
			var from: Vector2 = _at(limb, _r(0.35, 0.95))
			_stroke(PackedVector2Array([from, from + Vector2(_r(-0.03, 0.03), _r(0.012, 0.022)), from + Vector2(_r(-0.05, 0.05), _r(0.026, 0.044))]), 0.0034, 0.0014, Color(0.90, 0.45, 0.1, 0.85))
	# 干：赭色的身子，背光一侧焦墨时断时续，几道鳞皴
	var w0: float = 0.026 * (0.75 + 0.35 * h)
	for root: Vector2 in [Vector2(-0.085, -0.018), Vector2(0.080, -0.026), Vector2(0.030, -0.042), Vector2(-0.040, -0.034)]:
		_stroke(PackedVector2Array([Vector2(root.x * 0.10, 0.060), Vector2(root.x * 0.32, 0.016), Vector2(root.x * 0.66, root.y * 0.35), root * _r(0.9, 1.25)]), 0.013, 0.0016, Color(0.78, 0.50, 0.2, 0.92))
	_stroke(trunk, w0, 0.005, Color(0.38, 0.85, 0.6, 0.96), 0.0, 1.0, 0.16)
	_stroke(trunk, w0, 0.005, Color(0.72, 0.62, 0.2, 0.55), 1.0, 1.10, 0.25)
	_stroke(trunk, w0, 0.005, Color(1.0, 0.35, 0.0, 0.92), 1.0, 0.42, 0.30)
	_stroke(trunk, w0, 0.005, Color(0.95, 0.45, 0.2, 0.80), -1.0, 0.20, 0.34)
	for i: int in range(38):
		var t2: float = pow(_rng.randf(), 1.3) * 0.86
		var q0: Vector2 = _at(trunk, t2)
		var ww: float = lerpf(w0, 0.005, t2)
		var x0: float = _r(-0.9, 0.5) * ww
		_stroke(PackedVector2Array([q0 + Vector2(x0, 0.0), q0 + Vector2(x0 + ww * 0.30, -0.007), q0 + Vector2(x0 + ww * 0.62, 0.002)]), 0.0018, 0.0008, Color(0.95, 0.4, 0.2, 0.75))
	# 干上的节疤和枯杈
	for i: int in range(2):
		var stub: Vector2 = _at(trunk, _r(0.22, 0.42))
		var way: float = -1.0 if _rng.randf() < 0.5 else 1.0
		_stroke(PackedVector2Array([stub, stub + Vector2(0.030 * way, 0.012), stub + Vector2(0.052 * way, 0.030)]), 0.0060, 0.0012, Color(0.88, 0.45, 0.1, 0.90))
	front.sort_custom(func(a: Array, b: Array) -> bool: return (a[0] as Vector2).y > (b[0] as Vector2).y)
	for p: Array in front:
		_pad(p[0], p[1], p[2])
	for i: int in range(15):
		var m := Vector2(_r(-0.21, 0.23), _r(-0.045, 0.004))
		_blot(m, _r(0.007, 0.015), _r(0.005, 0.009), Color(_r(0.6, 1.0), 0.05, 0.2, 0.85))
