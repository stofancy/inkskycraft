class_name InkStroke
extends Node2D
## 一笔墨迹的几何与外观。从落笔、收笔淡出到留成墨墙都是同一份网格，之后只改着色器参数。
## 三层依次画：底下的淡墨、起笔墨团与墨星、最上面的墨骨。
## 几何公式自网页版 src/gl/ink-stroke.ts 移植；运笔时每帧只重算笔尾几个点，不整笔重建。

const BODY: Shader = preload("res://shaders/ink/stroke_body.gdshader")
const WASH: Shader = preload("res://shaders/ink/stroke_wash.gdshader")
const DROP: Shader = preload("res://shaders/ink/ink_drop.gdshader")
const FMT_C0: int = Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT
const FMT_C01: int = (Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT) | (Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM1_SHIFT)
## 一个点的形状受前后各 3 个采样点影响，所以新点落下后要回头重算这么多个点。
const TAIL: int = 4

static var _materials: Dictionary = {}

## 采样点（判定用，不做平滑）。
var pts := PackedVector2Array()
## 各点的运笔速度（单位每秒）：快则细、慢则粗。
var speeds := PackedFloat32Array()
## 各点停笔积下的墨量 0..1。
var pools := PackedFloat32Array()
## 笔路总长。
var total_len: float = 0.0

var _seed: float = 0.0
var _press := PackedFloat32Array()
var _path := PackedVector2Array()
var _width := PackedFloat32Array()
var _arc := PackedFloat32Array()
var _bv := PackedVector2Array()
var _buv := PackedVector2Array()
var _bc := PackedFloat32Array()
var _wv := PackedVector2Array()
var _wc := PackedFloat32Array()
var _idx := PackedInt32Array()
var _star_c := PackedVector2Array()
var _star_t := PackedVector2Array()
var _star_seed := PackedFloat32Array()
var _star_i: int = 3
var _rand: int = 1
var _dirty_from: int = 0
var _dirty: bool = false
var _final: bool = false

var _wash: MeshInstance2D
var _drops: MeshInstance2D
var _body: MeshInstance2D
var _look: Array[float] = [1.0, 0.0, 0.0, 0.0, 1.0]
var _cut := Vector2(-100000.0, 0.0)


static func _material(shader: Shader) -> ShaderMaterial:
	if not _materials.has(shader):
		var m := ShaderMaterial.new()
		m.shader = shader
		_materials[shader] = m
	return _materials[shader]


func _init() -> void:
	_wash = _layer(WASH)
	_drops = _layer(DROP)
	_body = _layer(BODY)


func _layer(shader: Shader) -> MeshInstance2D:
	var n := MeshInstance2D.new()
	n.material = _material(shader)
	n.mesh = ArrayMesh.new()
	add_child(n)
	return n


## 落笔。
func begin(p: Vector2) -> void:
	pts = PackedVector2Array([p])
	speeds = PackedFloat32Array([0.0])
	pools = PackedFloat32Array([0.0])
	_seed = fposmod(p.x * 0.79 + p.y * 0.37, 512.0)
	_rand = int(floor(_seed * 4096.0)) | 1
	_star_i = 3
	_dirty_from = 0
	_dirty = true


## 接着画一个点。
func add_point(p: Vector2, speed: float) -> void:
	var n: int = pts.size()
	pts.append(p)
	speeds.append(speed)
	pools.append(0.0)
	_dirty_from = mini(_dirty_from, maxi(0, n - TAIL))
	_dirty = true


## 笔尖停在第 i 个点上积墨。
func set_pool(i: int, amount: float) -> void:
	if i < 0 or i >= pools.size() or is_equal_approx(pools[i], amount):
		return
	pools[i] = amount
	_dirty_from = mini(_dirty_from, maxi(0, i - 1))
	_dirty = true


## 收笔：把笔尾还没定下来的墨星补齐。
func finish() -> void:
	_final = true
	_dirty = true
	refresh()


## 包住整笔的矩形。
func bounds() -> Rect2:
	if pts.is_empty():
		return Rect2()
	var r := Rect2(pts[0], Vector2.ZERO)
	for p: Vector2 in pts:
		r = r.expand(p)
	return r


## 外观参数。alpha 浓度；spread 洇开 0..1；wall 是否墨墙；flash 墨墙矿色的亮度 0..1；shrink 整体收窄的比例。
func set_look(alpha: float, spread: float, wall: bool = false, flash: float = 0.0, shrink: float = 1.0) -> void:
	_look = [alpha, spread, 1.0 if wall else 0.0, flash, shrink]
	_apply_look()


func _apply_look() -> void:
	for n: MeshInstance2D in [_wash, _drops, _body]:
		n.set_instance_shader_parameter(&"alpha", _look[0])
		n.set_instance_shader_parameter(&"shrink", _look[4])
	for n: MeshInstance2D in [_wash, _body]:
		n.set_instance_shader_parameter(&"seed", _seed)
		n.set_instance_shader_parameter(&"spread", _look[1])
		n.set_instance_shader_parameter(&"total_len", total_len)
	_body.set_instance_shader_parameter(&"wall", _look[2])
	_body.set_instance_shader_parameter(&"flash", _look[3])
	_body.set_instance_shader_parameter(&"cut", _cut)


## 斩的刀光。head 是刀口走到的笔程（战场单位，0 在起笔端），glow 是强度 0..1，0 表示关掉。
func set_cut(head: float, glow: float) -> void:
	_cut = Vector2(head, glow)
	_body.set_instance_shader_parameter(&"cut", _cut)


## 第 i 个采样点往后 f（0..1）处的笔程。
func arc_at(i: int, f: float) -> float:
	var n: int = _arc.size()
	if n == 0:
		return 0.0
	var a: int = clampi(i, 0, n - 1)
	return lerpf(_arc[a], _arc[mini(a + 1, n - 1)], clampf(f, 0.0, 1.0))


## 笔程 s 处的位置和走向。返回 [位置, 单位方向]。
func point_at(s: float) -> Array:
	var n: int = _arc.size()
	if n < 2:
		return [pts[0] if not pts.is_empty() else Vector2.ZERO, Vector2.RIGHT]
	var lo: int = 0
	var hi: int = n - 1
	while hi - lo > 1:
		var mid: int = (lo + hi) / 2
		if _arc[mid] <= s:
			lo = mid
		else:
			hi = mid
	var seg: float = _arc[hi] - _arc[lo]
	var d: Vector2 = _path[hi] - _path[lo]
	var dir: Vector2 = d.normalized() if d != Vector2.ZERO else Vector2.RIGHT
	return [_path[lo].lerp(_path[hi], clampf((s - _arc[lo]) / maxf(seg, 0.001), 0.0, 1.0)), dir]


## 把这一帧新增的点算进网格。没有变化时什么都不做。
func refresh() -> void:
	if not _dirty:
		return
	_dirty = false
	var n: int = pts.size()
	if n == 0:
		return
	_path.resize(n)
	_width.resize(n)
	_press.resize(n)
	_arc.resize(n)
	var from: int = clampi(_dirty_from, 0, n - 1)
	_dirty_from = n
	for i: int in range(from, n):
		var p: Vector2 = pts[i]
		var is_end: bool = i == 0 or i == n - 1
		var a: Vector2 = Vector2.ZERO if is_end else p - pts[i - 1]
		var b: Vector2 = Vector2.ZERO if is_end else pts[i + 1] - p
		# 折锋处笔腹跟着毫尖略走内侧；首尾两点始终落在指下。
		var d: Vector2 = 0.21 * (b - a) + 0.13 * (pts[maxi(0, i - 2)] + pts[mini(n - 1, i + 2)] - 2.0 * p) + 0.055 * (pts[maxi(0, i - 3)] + pts[mini(n - 1, i + 3)] - 2.0 * p)
		var dl: float = d.length()
		var smooth: float = 0.0 if is_end else minf(1.0, 6.0 / (dl if dl > 0.0 else 1.0))
		_path[i] = p + d * smooth
		# 转弯时铺毫；行笔横过笔腹时宽，顺着笔锋时细。
		var la: float = a.length() * b.length()
		var bend: float = 0.0 if is_end else 1.0 - a.dot(b) / (la if la > 0.0 else 1.0)
		var ab: Vector2 = a + b
		var lab: float = ab.length()
		var face: float = absf(0.45 * ab.x + 0.89 * ab.y) / (lab if lab > 0.0 else 1.0)
		var sp: float = speeds[i] / 680.0
		var prev: float = 1.0 if i == 0 else _press[i - 1]
		var pressure: float = prev + (1.0 / (1.0 + sp * sp) - prev) * 0.38
		_press[i] = pressure
		_width[i] = 27.0 + 23.0 * pressure + 4.0 * bend + 9.0 * face + 7.0 * pools[i]
	for i: int in range(from, n):
		_arc[i] = 0.0 if i == 0 else _arc[i - 1] + _path[i].distance_to(_path[i - 1])
	total_len = _arc[n - 1]
	_build_strips(maxi(0, from - 1), n)
	_grow_stars(n)
	_build_drops(n)
	_apply_look()


func _build_strips(from: int, n: int) -> void:
	_bv.resize(n * 2)
	_buv.resize(n * 2)
	_bc.resize(n * 8)
	_wv.resize(n * 2)
	_wc.resize(n * 8)
	for i: int in range(from, n):
		var t: Vector2 = _path[mini(n - 1, i + 1)] - _path[maxi(0, i - 1)]
		var tl: float = t.length()
		t = t / tl if tl > 0.0 else Vector2.RIGHT
		var nrm := Vector2(-t.y, t.x)
		var c: Vector2 = _path[i]
		var w: float = _width[i]
		var ww: float = 1.65 * w + 12.0 * pools[i]
		var k: int = i * 2
		_bv[k] = c + nrm * w
		_bv[k + 1] = c - nrm * w
		_buv[k] = Vector2(_arc[i], -1.0)
		_buv[k + 1] = Vector2(_arc[i], 1.0)
		_wv[k] = c + nrm * ww
		_wv[k + 1] = c - nrm * ww
		var o: int = i * 8
		_bc[o] = nrm.x * w
		_bc[o + 1] = nrm.y * w
		_bc[o + 4] = -nrm.x * w
		_bc[o + 5] = -nrm.y * w
		_wc[o] = nrm.x * ww
		_wc[o + 1] = nrm.y * ww
		_wc[o + 4] = -nrm.x * ww
		_wc[o + 5] = -nrm.y * ww
	var want: int = maxi(0, n - 1) * 6
	var have: int = _idx.size()
	if have < want:
		_idx.resize(want)
		for s: int in range(have / 6, n - 1):
			var q: int = s * 6
			var v: int = s * 2
			_idx[q] = v
			_idx[q + 1] = v + 1
			_idx[q + 2] = v + 2
			_idx[q + 3] = v + 1
			_idx[q + 4] = v + 3
			_idx[q + 5] = v + 2
	_set_mesh(_wash, _wv, _buv, _wc, PackedFloat32Array(), _idx, n > 1)
	_set_mesh(_body, _bv, _buv, _bc, PackedFloat32Array(), _idx, n > 1)


## 墨星带着行笔的惯性甩在笔路两侧。位置只取决于已经落下的笔路，不逐帧重抽。
func _grow_stars(n: int) -> void:
	# 笔尾几个点的平滑位置还会变，等它们定下来再落墨星；收笔时一次补齐。
	var limit: int = n - 1 if _final else n - TAIL - 1
	while _star_i < limit:
		_rand = (_rand * 1664525 + 1013904223) & 0xFFFFFFFF
		var i: int = _star_i
		var v: Vector2 = _path[i] - _path[i - 1]
		var vl: float = v.length()
		v = v / vl if vl > 0.0 else Vector2.RIGHT
		var side: float = 1.0 if ((_rand >> 8) & 1) == 1 else -1.0
		var edge: float = side * _width[i] * (0.76 + float(_rand >> 16) / 95000.0)
		var r: float = 2.0 + float((_rand >> 9) & 31) * 0.16
		_star_c.append(_path[i] + Vector2(-v.y, v.x) * edge)
		_star_t.append(v * r)
		_star_seed.append(_seed + float(i))
		_star_i += 4 + (_rand & 7)


func _build_drops(n: int) -> void:
	var v := PackedVector2Array()
	var uv := PackedVector2Array()
	var c0 := PackedFloat32Array()
	var c1 := PackedFloat32Array()
	var idx := PackedInt32Array()
	# 起笔的墨团：顺着第一段笔路拉长，停得越久越大。
	var p0: Vector2 = pts[0]
	var dir: Vector2 = (pts[1] - p0).normalized() if n > 1 else Vector2.RIGHT
	if dir == Vector2.ZERO:
		dir = Vector2.RIGHT
	var size: float = (1.0 if n > 1 else 0.62) + 0.47 * pools[0]
	_drop(v, uv, c0, c1, idx, p0 - dir * 24.0 * size, p0 + dir * 39.0 * size, 36.0 * size, _seed, pools[0], 1.0)
	if n > 1:
		for i: int in range(1, n):
			var hold: float = pools[i]
			if hold <= 0.0:
				continue
			var r: float = 6.0 + 34.0 * hold
			_drop(v, uv, c0, c1, idx, pts[i] - Vector2(r, r * 0.3), pts[i] + Vector2(r, r * 0.3), r * 0.92, _seed + float(i), hold, 1.0)
		for s: int in range(_star_c.size()):
			_drop(v, uv, c0, c1, idx, _star_c[s] - _star_t[s], _star_c[s] + _star_t[s], _star_t[s].length() * 0.8, _star_seed[s], 0.0, 0.86)
	_set_mesh(_drops, v, uv, c0, c1, idx, true)


## 一个墨点：从 a 到 b 的一截短线，half 是半宽。
func _drop(v: PackedVector2Array, uv: PackedVector2Array, c0: PackedFloat32Array, c1: PackedFloat32Array, idx: PackedInt32Array, a: Vector2, b: Vector2, half: float, sd: float, hold: float, strength: float) -> void:
	var t: Vector2 = b - a
	var tl: float = t.length()
	if tl < 0.0001:
		return
	var nrm: Vector2 = Vector2(-t.y, t.x) / tl * half
	var mid: Vector2 = (a + b) * 0.5
	var base: int = v.size()
	var corners: Array[Vector2] = [a + nrm, a - nrm, b + nrm, b - nrm]
	var coords: Array[Vector2] = [Vector2(-1.0, -1.0), Vector2(-1.0, 1.0), Vector2(1.0, -1.0), Vector2(1.0, 1.0)]
	for k: int in range(4):
		v.append(corners[k])
		uv.append(coords[k])
		var off: Vector2 = corners[k] - mid
		c0.append_array(PackedFloat32Array([off.x, off.y, sd, hold]))
		c1.append_array(PackedFloat32Array([strength, 0.0, 0.0, 0.0]))
	idx.append_array(PackedInt32Array([base, base + 1, base + 2, base + 1, base + 3, base + 2]))


func _set_mesh(node: MeshInstance2D, v: PackedVector2Array, uv: PackedVector2Array, c0: PackedFloat32Array, c1: PackedFloat32Array, idx: PackedInt32Array, enabled: bool) -> void:
	var mesh: ArrayMesh = node.mesh
	mesh.clear_surfaces()
	if not enabled or v.size() < 3 or idx.is_empty():
		return
	var arr: Array = []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_TEX_UV] = uv
	arr[Mesh.ARRAY_CUSTOM0] = c0
	arr[Mesh.ARRAY_INDEX] = idx
	if c1.is_empty():
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr, [], {}, FMT_C0)
	else:
		arr[Mesh.ARRAY_CUSTOM1] = c1
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr, [], {}, FMT_C01)
