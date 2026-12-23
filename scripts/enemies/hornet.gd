extends Enemy
## 飞蜂：小型杂兵。机头朝下略偏内侧直冲，途中朝自机打一发米粒弹，随后拐向对侧飞出战场。

const SPEED: float = 250.0
const FIRE_AT: float = 0.85
const TURN_FROM: float = 0.99
const TURN_FOR: float = 1.02
const TURN_RATE: float = 1.5
const BULLET_SPEED: float = 164.0

## 飞行方向（弧度，PI/2 朝下）。
var heading: float = PI * 0.5
var _inward: float = 1.0
var _fired: bool = false


## 从战场上方 x 处入场。
func setup(x: float) -> void:
	position = Vector2(x, -55.0)
	_inward = 1.0 if x < Game.PLAY_W * 0.5 else -1.0
	heading = PI * 0.5 - _inward * 0.14
	rotation = heading - PI * 0.5


func _behave(delta: float) -> void:
	if age >= TURN_FROM and age < TURN_FROM + TURN_FOR:
		heading -= _inward * TURN_RATE * delta
	position += Vector2.from_angle(heading) * SPEED * delta
	rotation = heading - PI * 0.5
	if not _fired and age >= FIRE_AT:
		_fired = true
		if is_on_screen():
			var muzzle: Vector2 = position + Vector2(0.0, 22.0).rotated(rotation)
			stage.enemy_fire(muzzle, stage.aim_angle(muzzle), BULLET_SPEED, EnemyBullets.RICE, EnemyBullets.CYAN)
	if age > 1.2 and not is_on_screen(70.0):
		leave()
