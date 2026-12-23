extends Node2D
## 战场：按编排生成敌机，每帧依次推进自机、敌机、子弹、笔画，再做碰撞和结算。
## 所有坐标都是 900×1200 的战场逻辑坐标，原点在左上。

const HORNET: PackedScene = preload("res://scenes/enemies/hornet.tscn")
const KITE: PackedScene = preload("res://scenes/enemies/kite.tscn")
const Waves: Script = preload("res://scripts/stage/waves.gd")

## 墨量：每秒自然回复、击破回复（贴近时更多）、擦弹回复。这一分钟的切片比网页版给得宽，方便多画几笔。
const INK_REGEN: float = 0.06
const INK_KILL: float = 0.02
const INK_KILL_NEAR: float = 0.04
const INK_GRAZE: float = 0.014
const NEAR_DISTANCE: float = 200.0
## 全部敌人出完后，战场清空再等这么久就结算。
const END_DELAY: float = 1.8
## 兜底：超过这个时间强制结算。
const HARD_END: float = 76.0

var enemies: Array[Enemy] = []

var _events: Array = []
var _event_i: int = 0
var _end_timer: float = -1.0
var _out_timer: float = -1.0

@onready var enemy_root: Node2D = $Enemies
@onready var shots: PlayerShots = $PlayerShots
@onready var player: Player = $Player
@onready var brush: Brush = $Brush
@onready var bullets: EnemyBullets = $EnemyBullets
@onready var fx_ground: Node2D = $FxGround
@onready var fx_low: Node2D = $FxLow
@onready var fx_top: Node2D = $FxTop
## 画过几笔像样的（跨度够成墨墙的）；执笔提示是否亮着。
var _real_strokes: int = 0
var _hint_on: bool = false


func _ready() -> void:
	Game.stage = self
	Game.player = player
	Game.scroll = 0.0
	player.stage = self
	brush.stage = self
	Fx.bind_stage(fx_ground, fx_low, fx_top)
	_events = Waves.build()
	Game.run_finished.connect(_on_run_finished)
	Audio.music(&"stage1", 0.6, true)


func _exit_tree() -> void:
	# 重开时旧战场比新战场晚退出，只有自己还是当前战场时才解绑。
	if Game.stage == self:
		Game.stage = null
		Game.player = null
	Fx.unbind_stage(fx_low)


func _process(delta: float) -> void:
	var playing: bool = Game.state == &"play"
	Game.scroll += Game.SCROLL_SPEED * delta
	if playing:
		Game.stage_time += delta
		_run_events()
		# 执笔时不回墨，墨量只减不增，看得出这一笔花了多少。
		if not brush.active:
			Game.add_ink(INK_REGEN * Clock.control_delta)
	player.tick(delta)
	for e: Enemy in enemies:
		if e.alive:
			e.tick(delta)
	shots.tick(delta, enemies)
	bullets.tick(delta)
	brush.tick(delta)
	if playing:
		_collide()
	enemies = enemies.filter(func(e: Enemy) -> bool: return is_instance_valid(e) and not e.gone)
	if playing:
		_check_end(delta)
	Audio.set_slowmo(Clock.slow_amount)


func _run_events() -> void:
	while _event_i < _events.size() and Game.stage_time >= float(_events[_event_i]["t"]):
		var e: Dictionary = _events[_event_i]
		_event_i += 1
		match String(e["kind"]):
			"hornet":
				var h: Enemy = _spawn(HORNET)
				h.call(&"setup", float(e["x"]))
			"kite_cross":
				var k: Enemy = _spawn(KITE)
				k.call(&"setup_cross", bool(e["left"]), float(e["y"]))
			"kite_hover":
				var k2: Enemy = _spawn(KITE)
				k2.call(&"setup_hover", float(e["x"]), float(e["y"]), float(e["stay"]))
			"banner":
				Game.show_banner(String(e["title"]), String(e.get("subtitle", "")), float(e.get("seconds", 3.0)))
			"hint":
				# 已经画过像样一笔的人不用再看执笔提示（无意点一下、拖一小段不算）。
				if String(e["text"]) == "":
					_hint_on = false
					Game.set_hint("")
				elif _real_strokes == 0:
					_hint_on = true
					Game.set_hint(String(e["text"]))


## 玩家画出了像样的一笔（跨度够成墨墙）。执笔提示亮着的话，稍等一下就收起。
func on_real_stroke() -> void:
	_real_strokes += 1
	if _hint_on:
		_hint_on = false
		get_tree().create_timer(1.2, false).timeout.connect(func() -> void:
			if not _hint_on:
				Game.set_hint(""))


func _spawn(scene: PackedScene) -> Enemy:
	var e: Enemy = scene.instantiate()
	e.stage = self
	enemy_root.add_child(e)
	enemies.append(e)
	return e


## 直接放一只敌机（陈列室和测试用）。kind：&"hornet" 或 &"kite"。
func spawn_enemy(kind: StringName) -> Enemy:
	return _spawn(KITE if kind == &"kite" else HORNET)


func _collide() -> void:
	if player.vulnerable():
		var down: bool = bullets.hit_circle(player.position, Player.HIT_RADIUS)
		if not down:
			for e: Enemy in enemies:
				if e.alive and e.hittable and e.position.distance_to(player.position) < e.radius * 0.55 + Player.HIT_RADIUS:
					down = true
					break
		if down:
			player.hit()
			return
	if player.alive and player.entering <= 0.0:
		var n: int = bullets.graze_circle(player.position, Player.GRAZE_RADIUS)
		if n > 0:
			Game.add_ink(INK_GRAZE * float(n))
			Game.add_score(20 * n)
			Fx.graze(player.position)
			Audio.play(&"graze", 1.0, player.position.x)


func _check_end(delta: float) -> void:
	if _out_timer >= 0.0:
		_out_timer -= Clock.real_delta
		if _out_timer < 0.0:
			Game.finish_run(false)
		return
	var all_out: bool = _event_i >= _events.size()
	if all_out and enemies.is_empty() and player.alive:
		if _end_timer < 0.0:
			_end_timer = END_DELAY
		_end_timer -= delta
		if _end_timer <= 0.0:
			Audio.play(&"clear")
			Game.finish_run(true)
	elif Game.stage_time > HARD_END and player.alive:
		Game.finish_run(true)


## 屏幕上还有没有可打的敌机（自机据此决定是否开火）。结算画面出来之后不再开火。
func has_target() -> bool:
	if Game.state != &"play":
		return false
	for e: Enemy in enemies:
		if e.alive and e.is_on_screen(20.0):
			return true
	return false


## 从 from 瞄向自机的角度；自机不在场时朝正下方。
func aim_angle(from: Vector2) -> float:
	if player.targetable():
		return (player.position - from).angle()
	return PI * 0.5


## 敌机开火。with_fx 为 false 时不放枪口闪光（一圈弹只放一次）。
func enemy_fire(p: Vector2, angle: float, speed: float, shape: int, color: Color, spin: float = 0.0, lifetime: float = 12.0, with_fx: bool = true) -> void:
	# 结算（通关或坠机）之后剩下的敌机只飞走，不再开火，免得敌弹从结算文字后面穿过。
	if Game.state != &"play":
		return
	bullets.fire(p, angle, speed, shape, color, spin, lifetime)
	if with_fx:
		Fx.enemy_muzzle(p, color)


func on_enemy_killed(e: Enemy, source: StringName) -> void:
	Game.kills += 1
	Game.add_combo()
	Game.add_score(int(round(float(e.score) * Game.combo_mult())))
	var near: bool = player.alive and player.position.distance_to(e.position) < NEAR_DISTANCE
	Game.add_ink(INK_KILL_NEAR if near else INK_KILL)
	Fx.explode(e.position, e.blast, source)


## 自机坠毁后重新入场：把场上的敌弹清掉，给一个喘息。
func on_player_respawn() -> void:
	var cut: Array = bullets.clear_all()
	Fx.bullets_cancelled(cut)


## 残机用尽。
func on_player_out() -> void:
	_out_timer = 1.6


## 一局结束（通关或坠毁）：清掉场上的敌弹，免得从结算文字后面穿过。
func _on_run_finished(_stats: Dictionary) -> void:
	Fx.bullets_cancelled(bullets.clear_all())
