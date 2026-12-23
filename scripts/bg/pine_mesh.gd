extends RefCounted
## 水墨松的网格（自网页版 pineMesh() 移植）：一笔弯曲的树干、几根细枝，枝梢是放射状的针叶簇。
## 局部高度约 1，实例化时再放大。顶点的 UV.x 存「淡墨程度」：-1 是树干，0..0.8 是针叶。

var _verts := PackedVector3Array()
var _norms := PackedVector3Array()
var _uvs := PackedVector2Array()
var _seed: int = 12345


static func build() -> ArrayMesh:
	var b := new()
	return b._build()


func _rnd() -> float:
	_seed = (_seed * 1664525 + 1013904223) & 0xFFFFFFFF
	return float(_seed) / 4294967296.0


# 入参是「x 右、y 前、z 上」的坐标，这里换成 Godot 的 Y 向上。
func _v(p: Vector3, n: Vector3, aux: float) -> void:
	_verts.append(Vector3(p.x, p.z, -p.y))
	_norms.append(Vector3(n.x, n.z, -n.y))
	_uvs.append(Vector2(aux, 0.0))


# 一段细枝：a→b，用两片十字四边形。
func _stick(a: Vector3, b: Vector3, w0: float, w1: float) -> void:
	for o: Vector2 in [Vector2(1, 0), Vector2(0, 1)]:
		var a0 := Vector3(a.x - o.x * w0, a.y - o.y * w0, a.z)
		var a1 := Vector3(a.x + o.x * w0, a.y + o.y * w0, a.z)
		var b0 := Vector3(b.x - o.x * w1, b.y - o.y * w1, b.z)
		var b1 := Vector3(b.x + o.x * w1, b.y + o.y * w1, b.z)
		var n := Vector3(o.x * 0.5, o.y * 0.5, 1.0).normalized()
		_v(a0, n, -1.0)
		_v(a1, n, -1.0)
		_v(b0, n, -1.0)
		_v(a1, n, -1.0)
		_v(b1, n, -1.0)
		_v(b0, n, -1.0)


# 针簇：中心 c，半径 r，count 根针。
func _burst(c: Vector3, r: float, count: int, lift: float) -> void:
	for i: int in range(count):
		var th: float = (float(i) + _rnd() * 0.8) / float(count) * TAU
		var length: float = r * (0.55 + 0.45 * _rnd())
		var dx: float = cos(th)
		var dy: float = sin(th)
		var dz: float = lift * (_rnd() - 0.35) * length
		var w: float = 0.014 * (0.7 + 0.6 * _rnd())
		var tip := Vector3(c.x + dx * length, c.y + dy * length, c.z + dz)
		var b0 := Vector3(c.x - dy * w, c.y + dx * w, c.z)
		var b1 := Vector3(c.x + dy * w, c.y - dx * w, c.z)
		var nn := Vector3(dx * 0.35, dy * 0.35, 1.0).normalized()
		var dark: float = 0.55 if _rnd() < 0.3 else 0.0 # 少数针偏淡：飞白
		_v(b0, nn, dark)
		_v(b1, nn, dark)
		_v(tip, nn, dark + 0.25 * _rnd())


func _build() -> ArrayMesh:
	var trunk: Array[Vector3] = []
	for i: int in range(7):
		var t: float = float(i) / 6.0
		trunk.append(Vector3(0.10 * sin(t * 2.6) - 0.05 * t, 0.04 * sin(t * 4.0), t * 0.78))
	for i: int in range(6):
		_stick(trunk[i], trunk[i + 1], 0.034 * (1.0 - float(i) / 7.0), 0.034 * (1.0 - float(i + 1) / 7.0))
	# 枝：自树干不同高度伸出，交替左右，末端一簇针叶
	var branches: Array = [[2, -1, 0.26], [3, 1, 0.30], [4, -1, 0.24], [5, 1, 0.20], [6, 0, 0.12]]
	for br: Array in branches:
		var o: Vector3 = trunk[int(br[0])]
		var side: int = int(br[1])
		var length: float = float(br[2])
		var ang: float = 0.0
		if side != 0:
			ang = (PI if side < 0 else 0.0) + (_rnd() - 0.5) * 0.9
		var dx: float = cos(ang)
		var dy: float = sin(ang) * 0.6 + (_rnd() - 0.5) * 0.4
		var mid := Vector3(o.x + dx * length * 0.5, o.y + dy * length * 0.5, o.z + length * 0.08)
		var end := Vector3(o.x + dx * length, o.y + dy * length, o.z + length * (0.3 if side == 0 else 0.02))
		_stick(o, mid, 0.011, 0.008)
		_stick(mid, end, 0.008, 0.005)
		_burst(Vector3(end.x, end.y, end.z + 0.01), 0.22 * (0.75 + 0.5 * _rnd()) * (0.8 if side == 0 else 1.0), 44, 0.25)
		_burst(Vector3((o.x + end.x) / 2.0, (o.y + end.y) / 2.0, mid.z + 0.01), 0.13, 22, 0.2)
		_burst(Vector3(end.x, end.y, end.z - 0.01), 0.15, 14, -0.9)
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = _verts
	arrays[Mesh.ARRAY_NORMAL] = _norms
	arrays[Mesh.ARRAY_TEX_UV] = _uvs
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh
