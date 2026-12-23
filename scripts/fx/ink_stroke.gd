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
## 前后各这么多个采样点算「就在附近」，定笔带宽度时逐个比较。
const NEAR: int = 40
## 采样点每这么多个编成一组、记一个包围盒，用来找出「笔路绕回来，隔得远却挨得近」的点。
const CHUNK: int = 16
## 附近的点如果走向相差不到这个余弦对应的角度就不比较：手抖出来的小弯不值得收窄笔带。
const SAME_DIR: float = 0.97
## 拐角外侧最多伸出半宽的这么多倍；折得越急伸得越少，原路折回时只剩 MITRE_SHARP 倍，免得笔带在折角外甩出一根长刺。
const MITRE: float = 1.25
const MITRE_SHARP: float = 0.75
## 离得比这更远的点不可能挤到这里的笔带（淡墨半宽上限的两倍多一点）。
const REACH: float = 310.0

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
## 各采样点的走向、横向（都是单位向量）和转角一半的余弦。
var _tan := PackedVector2Array()
var _nrm := PackedVector2Array()
var _cosh := PackedFloat32Array()
## 每个采样点两个数：笔带往两侧各自最多能伸多远，以及是哪个点卡住的（-1 表示没有）。
var _lim := PackedFloat32Array()
var _src := PackedInt32Array()
var _boxes: Array[Rect2] = []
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
	_tan.resize(n)
	_nrm.resize(n)
	_cosh.resize(n)
	_lim.resize(n * 2)
	_src.resize(n * 2)
	# 走向取前后两段的角平分线。from 前一个点的走向也跟着 from 变。
	var g0: int = maxi(0, from - 1)
	for i: int in range(g0, n):
		var a: Vector2 = _path[i] - _path[i - 1] if i > 0 else Vector2.ZERO
		var b: Vector2 = _path[i + 1] - _path[i] if i < n - 1 else Vector2.ZERO
		var al: float = a.length()
		var bl: float = b.length()
		a = a / al if al > 0.001 else Vector2.ZERO
		b = b / bl if bl > 0.001 else Vector2.ZERO
		if a == Vector2.ZERO:
			a = b
		if b == Vector2.ZERO:
			b = a
		if a == Vector2.ZERO:
			a = Vector2.RIGHT
			b = Vector2.RIGHT
		var t: Vector2 = a + b
		var tl: float = t.length()
		var nr: Vector2
		if tl > 0.35:
			t /= tl
			nr = Vector2(-t.y, t.x)
		else:
			# 几乎原路折回：前后两段方向相反，平分线就是折回去的方向。
			nr = (b - a).normalized() * (1.0 if a.cross(b) >= 0.0 else -1.0)
			t = Vector2(nr.y, -nr.x)
		_tan[i] = t
		_nrm[i] = nr
		_cosh[i] = clampf(tl * 0.5, 0.0, 1.0)
	_update_boxes(g0, n)
	var first: int = _update_limits(g0, n)
	for i: int in range(first, n):
		var nr: Vector2 = _nrm[i]
		var c: Vector2 = _path[i]
		var ch: float = _cosh[i]
		var w: float = _width[i]
		var ww: float = 1.65 * w + 12.0 * pools[i]
		# 拐角上顶点落在角平分线上：伸到 半宽÷cos(半转角) 才够着笔带的边；太急的角截短。
		var reach: float = 1.0 / ch if ch >= 0.8 else lerpf(MITRE_SHARP, MITRE, (ch / 0.8) * (ch / 0.8))
		var lp: float = _lim[i * 2]
		var lm: float = _lim[i * 2 + 1]
		var bp: float = minf(w * reach, lp)
		var bm: float = minf(w * reach, lm)
		var wp: float = minf(ww * reach, lp)
		var wm: float = minf(ww * reach, lm)
		var k: int = i * 2
		_bv[k] = c + nr * bp
		_bv[k + 1] = c - nr * bm
		_buv[k] = Vector2(_arc[i], -1.0)
		_buv[k + 1] = Vector2(_arc[i], 1.0)
		_wv[k] = c + nr * wp
		_wv[k + 1] = c - nr * wm
		# CUSTOM0：xy 是顶点离笔路的偏移；z 是它离笔路中线的带符号垂直距离；w 是这里笔带名义上的半宽。
		# 着色器用 z ÷ w 当横向位置，所以顶点被收回来时只是把笔带裁掉一块，纹理不跟着挤。
		var o: int = i * 8
		_bc[o] = nr.x * bp
		_bc[o + 1] = nr.y * bp
		_bc[o + 2] = -bp * ch
		_bc[o + 3] = w
		_bc[o + 4] = -nr.x * bm
		_bc[o + 5] = -nr.y * bm
		_bc[o + 6] = bm * ch
		_bc[o + 7] = w
		_wc[o] = nr.x * wp
		_wc[o + 1] = nr.y * wp
		_wc[o + 2] = -wp * ch
		_wc[o + 3] = ww
		_wc[o + 4] = -nr.x * wm
		_wc[o + 5] = -nr.y * wm
		_wc[o + 6] = wm * ch
		_wc[o + 7] = ww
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


func _update_boxes(from: int, n: int) -> void:
	var count: int = (n + CHUNK - 1) / CHUNK
	_boxes.resize(count)
	for cb: int in range(from / CHUNK, count):
		var s: int = cb * CHUNK
		var r := Rect2(_path[s], Vector2.ZERO)
		for k: int in range(s + 1, mini(n, s + CHUNK)):
			r = r.expand(_path[k])
		_boxes[cb] = r


## 笔带是沿笔路两侧各伸出半宽的一条带子。拐弯比半宽还急的地方，内侧的带子会越过拐角叠到另一段上，
## 半透明的墨被画两三遍，拐角处就出现一块块折面。这里给每个采样点的两侧各算一个上限：
## 伸到「离别的采样点和离自己一样近」的地方为止，过了那里就归另一段画。
## from 起的点是这一帧变过的。返回需要重写顶点的最小下标。
func _update_limits(from: int, n: int) -> int:
	var lo: int = maxi(0, from - NEAR)
	var first: int = lo
	# 变过的这一段的包围盒：只有挨着它的远处的点才可能受影响。
	var dirty := Rect2(_path[from], Vector2.ZERO)
	for k: int in range(from + 1, n):
		dirty = dirty.expand(_path[k])
	dirty = dirty.grow(REACH)
	for cb: int in range(_boxes.size()):
		var s: int = cb * CHUNK
		if s >= lo:
			break
		if not _boxes[cb].intersects(dirty):
			continue
		first = mini(first, s)
		for i: int in range(s, mini(lo, s + CHUNK)):
			_limit_point(i, from, n)
	for i: int in range(lo, n):
		_limit_point(i, from, n)
	return first


func _limit_point(i: int, from: int, n: int) -> void:
	var o: int = i * 2
	if i < from and _src[o] < from and _src[o + 1] < from:
		# 这个点没动，原来卡住它的点也没动：只跟变过的点再比一遍。
		for k: int in range(from, n):
			_consider(i, k)
		return
	_lim[o] = INF
	_lim[o + 1] = INF
	_src[o] = -1
	_src[o + 1] = -1
	var k0: int = maxi(0, i - NEAR)
	var k1: int = mini(n - 1, i + NEAR)
	for k: int in range(k0, k1 + 1):
		if k != i:
			_consider(i, k)
	# 笔路绕回来、挨到这个点附近的那些点。
	var c: Vector2 = _path[i]
	for cb: int in range(_boxes.size()):
		var s: int = cb * CHUNK
		var e: int = mini(n, s + CHUNK)
		if s >= k0 and e - 1 <= k1:
			continue
		if not _boxes[cb].grow(REACH).has_point(c):
			continue
		for k: int in range(s, e):
			if k < k0 or k > k1:
				_consider(i, k)


## 第 k 个点会不会把第 i 个点某一侧的笔带卡得更短。
func _consider(i: int, k: int) -> void:
	var rel: Vector2 = _path[k] - _path[i]
	var dp: float = rel.dot(_nrm[i])
	if absf(dp) < 0.5:
		return
	if absi(k - i) <= NEAR and _tan[i].dot(_tan[k]) > SAME_DIR:
		return
	# 沿横向走出多远，离第 k 个点就和离自己一样近。
	var reach: float = rel.length_squared() / (2.0 * absf(dp))
	var o: int = i * 2 + (0 if dp > 0.0 else 1)
	if reach < _lim[o]:
		_lim[o] = reach
		_src[o] = k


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
