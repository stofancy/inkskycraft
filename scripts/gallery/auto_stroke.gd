class_name AutoStroke
extends Node2D
## 沿预设路线自己写一笔，收笔后交给战斗里的 Brush 结算。笔迹就是战斗里的 InkStroke；
## 补点间距、每三点甩一次散墨，照 scripts/player/brush.gd。

## 收笔后由它结算。
var brush: Brush = null
var _stroke: InkStroke = null
var _tip: Sprite2D = null
var _curve: Curve2D = null
## 沿路线均匀分布的笔速（单位每秒），中间按直线过渡。
var _speeds: PackedFloat32Array = PackedFloat32Array()
var _dwell: float = 0.0
var _t: float = 0.0
var _dist: float = 0.0
var _laid: float = 0.0
var _count: int = 0
var _writing: bool = false


func _init() -> void:
	_tip = Sprite2D.new()
	_tip.texture = Brush.TIP_TEXTURE
	_tip.offset = Vector2(0.0, -78.0)
	_tip.scale = Vector2(0.45, 0.45)
	_tip.rotation = 0.51
	_tip.z_index = 1
	_tip.visible = false
	add_child(_tip)


## 起笔。dwell 是落笔后停多久积墨（秒）。
func write(curve: Curve2D, speeds: Array, dwell: float = 0.0) -> void:
	_drop()
	_curve = curve
	_speeds = PackedFloat32Array(speeds)
	_dwell = dwell
	_t = 0.0
	_dist = 0.0
	_laid = 0.0
	_count = 0
	_writing = true
	_stroke = InkStroke.new()
	add_child(_stroke)
	var p: Vector2 = _at(0.0)
	_stroke.begin(p)
	_stroke.set_look(1.0, 0.0)
	_tip.position = p
	_tip.visible = true
	Audio.play(&"brush_start")
	Fx.stroke_started(p)


func tick(delta: float) -> void:
	if _writing:
		_write(delta)


func _write(delta: float) -> void:
	_t += delta
	if _t < _dwell:
		_stroke.set_pool(0, 1.0 - exp(-_t * 6.5))
		_stroke.refresh()
		return
	var total: float = _curve.get_baked_length()
	var speed: float = _speed_at(_dist / total)
	_dist = minf(total, _dist + speed * delta)
	Audio.brush_loop(speed)
	while _laid + Brush.FILL <= _dist:
		var last: Vector2 = _at(_laid)
		_laid += Brush.FILL
		var q: Vector2 = _at(_laid)
		_stroke.add_point(q, speed)
		_count += 1
		if _count % 3 == 0:
			Fx.ink_spray(q, (q - last).normalized(), speed)
	_stroke.refresh()
	_tip.position = _stroke.pts[_stroke.pts.size() - 1]
	if _dist >= total:
		_release()


## 收笔：把这一笔交给战斗里的执笔去结算。刀光、斩、墨墙都由它接着管。
func _release() -> void:
	_writing = false
	_tip.visible = false
	_stroke.finish()
	var done: InkStroke = _stroke
	_stroke = null
	brush.call(&"_resolve", done)


func _drop() -> void:
	if _stroke != null:
		_stroke.queue_free()
		_stroke = null
	_writing = false
	_tip.visible = false


func _speed_at(u: float) -> float:
	var x: float = clampf(u, 0.0, 1.0) * float(_speeds.size() - 1)
	var i: int = mini(int(x), _speeds.size() - 2)
	return lerpf(_speeds[i], _speeds[i + 1], x - float(i))


func _at(dist: float) -> Vector2:
	var p: Vector2 = _curve.sample_baked(dist, true)
	return Vector2(clampf(p.x, Brush.EDGE, Game.PLAY_W - Brush.EDGE), clampf(p.y, Brush.EDGE, Game.PLAY_H - Brush.EDGE))
