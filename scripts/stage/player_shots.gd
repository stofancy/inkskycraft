class_name PlayerShots
extends MultiMeshInstance2D
## 自机的火羽弹：批量绘制，逐发做扫掠碰撞（按这一帧走过的线段判断，快弹不会穿过小敌机）。

const MAX_SHOTS: int = 256
## 弹的判定半径。
const HIT_RADIUS: float = 7.0
const COLOR_CENTER := Color(2.4, 0.62, 0.10)
const COLOR_SIDE := Color(2.0, 0.42, 0.07)

var count: int = 0
var pos := PackedVector2Array()
var vel := PackedVector2Array()
var age := PackedFloat32Array()
var dmg := PackedFloat32Array()
var heavy := PackedByteArray()


func _ready() -> void:
	pos.resize(MAX_SHOTS)
	vel.resize(MAX_SHOTS)
	age.resize(MAX_SHOTS)
	dmg.resize(MAX_SHOTS)
	heavy.resize(MAX_SHOTS)
	var quad := QuadMesh.new()
	quad.size = Vector2(1.0, 1.0)
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_2D
	mm.use_colors = true
	mm.use_custom_data = true
	mm.mesh = quad
	mm.instance_count = MAX_SHOTS
	mm.visible_instance_count = 0
	multimesh = mm


func fire(p: Vector2, angle: float, speed: float, damage: float, center: bool) -> void:
	if count >= MAX_SHOTS:
		return
	var i: int = count
	count += 1
	pos[i] = p
	vel[i] = Vector2.from_angle(angle) * speed
	age[i] = 0.0
	dmg[i] = damage
	heavy[i] = 1 if center else 0


## 前进一帧并与敌机碰撞。命中时调用 enemy.hurt() 并播放命中特效。
func tick(delta: float, enemies: Array[Enemy]) -> void:
	var i: int = 0
	while i < count:
		var p0: Vector2 = pos[i]
		var p1: Vector2 = p0 + vel[i] * delta
		age[i] += delta
		var hit_enemy: Enemy = null
		var hit_point: Vector2 = p1
		var best: float = INF
		for e: Enemy in enemies:
			if not e.alive or not e.hittable:
				continue
			var q: Vector2 = Geometry2D.get_closest_point_to_segment(e.position, p0, p1)
			var r: float = e.radius + HIT_RADIUS
			if q.distance_squared_to(e.position) <= r * r:
				var along: float = q.distance_squared_to(p0)
				if along < best:
					best = along
					hit_enemy = e
					hit_point = q
		if hit_enemy != null:
			var dir: Vector2 = vel[i].normalized()
			hit_enemy.hurt(dmg[i], hit_point, &"shot")
			Fx.shot_hit(hit_point, dir, heavy[i] == 1)
			_remove(i)
			continue
		pos[i] = p1
		if p1.y < -60.0 or p1.x < -60.0 or p1.x > Game.PLAY_W + 60.0 or p1.y > Game.PLAY_H + 60.0:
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
		dmg[i] = dmg[count]
		heavy[i] = heavy[count]


func _draw_all() -> void:
	var mm: MultiMesh = multimesh
	mm.visible_instance_count = count
	for i: int in range(count):
		var big: bool = heavy[i] == 1
		# 出膛后弹体迅速拉长到全长。
		var stretch: float = minf(age[i] / 0.045, 1.0)
		var length: float = lerpf(22.0, 62.0 if big else 50.0, stretch)
		var width: float = 22.0 if big else 17.0
		var center: Vector2 = pos[i] - vel[i].normalized() * (length * 0.5 - 10.0)
		mm.set_instance_transform_2d(i, Transform2D(vel[i].angle(), Vector2(length, width), 0.0, center))
		mm.set_instance_color(i, COLOR_CENTER if big else COLOR_SIDE)
		mm.set_instance_custom_data(i, Color(age[i], 0.0, 0.0, 0.0))


func clear_all() -> void:
	count = 0
	multimesh.visible_instance_count = 0
