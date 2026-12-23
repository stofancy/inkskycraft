extends Enemy
## 铜风筝：中型敌机。交替打两种弹：一圈六瓣的洋红花瓣弹（整圈缓慢旋转），和朝自机的两发青色米粒弹。
## 两种飞法：横穿（从一侧平飞到另一侧）和悬停（从上方降下、停一阵、再升走）。

const SPEED: float = 120.0
const FIRST_FIRE: float = 1.75
const FIRE_GAP: float = 0.95
const RING_COUNT: int = 6
const RING_SPEED: float = 93.5
const RING_SPIN: float = 0.25
const RING_LIFE: float = 6.0
const FAN_SPEED: float = 172.0
const FAN_SPREAD: float = 0.32
const ENTER_TIME: float = 1.3

var mode: StringName = &"cross"
var _dir: float = 1.0
var _base: Vector2 = Vector2.ZERO
var _stay: float = 7.0
var _next_fire: float = FIRST_FIRE
var _volley: int = 0


## 横穿：from_left 为 true 时从左侧入场向右飞。
func setup_cross(from_left: bool, y: float) -> void:
	mode = &"cross"
	_dir = 1.0 if from_left else -1.0
	_base = Vector2(-60.0 if from_left else Game.PLAY_W + 60.0, y)
	position = _base


## 悬停：从上方降到 (x, y)，停 stay 秒后升走。
func setup_hover(x: float, y: float, stay: float) -> void:
	mode = &"hover"
	_base = Vector2(x, y)
	_stay = stay
	position = Vector2(x, -70.0)


func _behave(delta: float) -> void:
	if mode == &"cross":
		_base.x += _dir * SPEED * delta
		position = _base + Vector2(0.0, sin(age * 1.7) * 6.0)
		rotation = _dir * -0.05
		if age > 2.0 and not is_on_screen(90.0):
			leave()
	else:
		if age < ENTER_TIME:
			var u: float = age / ENTER_TIME
			u = 1.0 - (1.0 - u) * (1.0 - u) * (1.0 - u)
			position = Vector2(_base.x, lerpf(-70.0, _base.y, u))
		elif age < ENTER_TIME + _stay:
			var h: float = age - ENTER_TIME
			position = _base + Vector2(sin(h * 0.9) * 42.0, sin(h * 1.6) * 5.0)
			rotation = cos(h * 0.9) * 0.05
		else:
			var out: float = age - ENTER_TIME - _stay
			position.y -= (50.0 + out * 280.0) * delta
			if position.y < -90.0:
				leave()
	if age >= _next_fire:
		_next_fire += FIRE_GAP
		if position.x > 30.0 and position.x < Game.PLAY_W - 30.0 and position.y > 20.0 and position.y < 700.0:
			_fire()


func _fire() -> void:
	var muzzle: Vector2 = position + Vector2(0.0, 28.0)
	if _volley % 2 == 0:
		var spin: float = RING_SPIN if (_volley / 2) % 2 == 0 else -RING_SPIN
		var start: float = randf() * TAU
		for i: int in range(RING_COUNT):
			stage.enemy_fire(muzzle, start + TAU * float(i) / float(RING_COUNT), RING_SPEED, EnemyBullets.PETAL, EnemyBullets.MAGENTA, spin, RING_LIFE, i == 0)
	else:
		var aim: float = stage.aim_angle(muzzle)
		stage.enemy_fire(muzzle, aim - FAN_SPREAD * 0.5, FAN_SPEED, EnemyBullets.RICE, EnemyBullets.CYAN)
		stage.enemy_fire(muzzle, aim + FAN_SPREAD * 0.5, FAN_SPEED, EnemyBullets.RICE, EnemyBullets.CYAN, 0.0, 12.0, false)
	_volley += 1
