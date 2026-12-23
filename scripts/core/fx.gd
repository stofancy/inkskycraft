extends Node
## 特效出口：战场里所有「看得见的反馈」都从这里发出（命中、爆炸、消弹、震屏、顿帧、给山水打光）。
## 目前是第一版占位实现，接口已定。

const MAX_SHAKE: float = 16.0

var _camera: Camera2D = null
var _low: Node2D = null
var _top: Node2D = null
var _bg: Node3D = null
var _trauma: float = 0.0
var _t: float = 0.0


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS


func bind_camera(cam: Camera2D) -> void:
	_camera = cam


## 战场登记两层特效节点：low 在敌弹之下，top 在敌弹之上。
func bind_stage(low: Node2D, top: Node2D) -> void:
	_low = low
	_top = top


func bind_bg(bg: Node3D) -> void:
	_bg = bg


func clear() -> void:
	_trauma = 0.0
	if _camera != null:
		_camera.offset = Vector2.ZERO
		_camera.zoom = Vector2.ONE


func _process(_delta: float) -> void:
	if _camera == null or get_tree().paused:
		return
	var rdt: float = Clock.real_delta
	_t += rdt
	_trauma = maxf(0.0, _trauma - 1.9 * rdt)
	var k: float = _trauma * _trauma * MAX_SHAKE
	_camera.offset = Vector2(sin(_t * 61.0) + sin(_t * 37.3 + 1.7), sin(_t * 53.0 + 0.6) + sin(_t * 41.9 + 2.9)) * 0.5 * k
	var z: float = 1.0 + 0.028 * Clock.slow_amount
	_camera.zoom = Vector2(z, z)


## 震屏：amount 0..1，叠加后封顶。
func shake(amount: float) -> void:
	_trauma = minf(1.0, _trauma + amount)


## 火羽命中敌机（每秒几十次）。dir 是弹的飞行方向；heavy 表示是居中的那发重弹。
func shot_hit(_pos: Vector2, _dir: Vector2, _heavy: bool) -> void:
	pass


## 敌机被击破。size：&"s" 小（飞蜂）、&"m" 中（铜风筝）；source：&"shot" 火羽、&"slash" 一笔斩、&"riposte" 反击墨矢。
func explode(pos: Vector2, size: StringName, _source: StringName = &"shot") -> void:
	shake(0.18 if size == &"s" else 0.42)
	Audio.play(&"explode_s" if size == &"s" else &"explode_m", 1.0, pos.x)
	if _bg != null:
		_bg.call(&"flash_light", pos, Color(1.0, 0.55, 0.2), 260.0 if size == &"s" else 420.0, 6.0, 0.5)


## 敌机开火时枪口的一闪。color 是弹色。
func enemy_muzzle(_pos: Vector2, _color: Color) -> void:
	pass


## 一批敌弹被消掉（一笔斩过、墨墙挡下、自机重生清场）。cut 的格式是 [位置, 颜色, 位置, 颜色, ...]。
func bullets_cancelled(_cut: Array) -> void:
	pass


## 擦弹：敌弹贴着自机飞过。
func graze(_pos: Vector2) -> void:
	pass


## 自机坠毁。
func player_death(pos: Vector2) -> void:
	shake(0.9)
	Clock.hit_stop(0.16, 0.05)
	if _bg != null:
		_bg.call(&"flash_light", pos, Color(1.0, 0.6, 0.3), 520.0, 10.0, 0.8)


## 起笔：笔尖落下的那一下。
func stroke_started(_pos: Vector2) -> void:
	pass


## 行笔甩出的散墨。dir 是行笔方向，speed 是笔速（单位每秒）。
func ink_spray(_pos: Vector2, _dir: Vector2, _speed: float) -> void:
	pass


## 一笔斩中敌机。dir 是笔画在该处的走向，force 0..1 是这一笔的力度。
func slash_hit(_pos: Vector2, _dir: Vector2, _force: float) -> void:
	pass


## 反击墨矢命中敌机。
func riposte_hit(_pos: Vector2, _dir: Vector2) -> void:
	pass


## 在战场上冒一行小字（例如「斩 ×2」）。
func popup(_pos: Vector2, _text: String, _color: Color = Color(1.6, 1.25, 0.55)) -> void:
	pass
