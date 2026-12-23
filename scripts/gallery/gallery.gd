class_name Gallery
extends Node2D
## 特效陈列室：一次看一种特效，能选、能重放、能慢放，旁边写明是什么、怎么做的、业内叫什么。
## 放的都是战斗里那套东西：特效走 Fx，敌弹、自机弹、机体、笔迹用战斗里的类和场景。
## 本节点顺带充当机体的「战场」：自机开火、敌机开火时来问的几个方法在这里有对应实现。

const HORNET: PackedScene = preload("res://scenes/enemies/hornet.tscn")
const KITE: PackedScene = preload("res://scenes/enemies/kite.tscn")
const PLAYER: PackedScene = preload("res://scenes/player/player.tscn")
const GLOW_TEXTURE: Texture2D = preload("res://assets/textures/glow_dot.png")
const Exhibits: Script = preload("res://scripts/gallery/exhibits.gd")
## 慢放倍率。
const SLOW: float = 0.25
## 刚进来时换场遮罩要化开一会儿，第一次重放等它散了再开始。
const CURTAIN: float = 0.45

var items: Array[Exhibit] = []
var index: int = -1
var slow: bool = false
## 当前这一项放在哪里：点过战场后就留在点的位置，换一项时复原。
var at: Vector2 = Vector2.ZERO

## 自机要不要开火、敌机要不要开火，由当前这一项决定。
var player_fires: bool = false
var enemies_fire: bool = false

## 场上的敌机和自机。名字与战场一致，执笔结算时按这两个名字来取。
var enemies: Array[Enemy] = []
var player: Player = null

var _next: float = 0.0
## 钉在原地的敌机和它的位置。
var _pinned: Dictionary[Enemy, Vector2] = {}

@onready var bullets: EnemyBullets = $EnemyBullets
@onready var shots: PlayerShots = $PlayerShots
@onready var actors: Node2D = $Actors
@onready var strokes: Node2D = $Strokes
@onready var brush: Brush = $Brush
@onready var _ground: Node2D = $FxGround
@onready var _low: Node2D = $FxLow
@onready var _top: Node2D = $FxTop
@onready var _panel: Control = $Ui/Panel


func _ready() -> void:
	Fx.bind_stage(_ground, _low, _top)
	add_child(SlowClock.new())
	brush.stage = self
	# 执笔在这里不听鼠标，只结算自动写出来的笔迹。
	brush.set_process_unhandled_input(false)
	items = Exhibits.build()
	for it: Exhibit in items:
		it.g = self
	_panel.call(&"setup", self)
	var first: int = 0
	for i: int in range(items.size()):
		if String(items[i].id) == Capture.fx_name:
			first = i
	select(first)
	_next += CURTAIN


func _exit_tree() -> void:
	if index >= 0:
		items[index].leave()
	Clock.extra_scale = 1.0
	Clock.set_brush_slow(false)
	Fx.unbind_stage(_low)


# ---------------------------------------------------------------- 操作

func _unhandled_input(event: InputEvent) -> void:
	# 摇杆每动一点就来一个事件，列表只认十字键。
	if event is InputEventJoypadMotion or Game.state != &"gallery":
		return
	if event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.pressed and mb.button_index == MOUSE_BUTTON_LEFT:
			var p: Vector2 = (make_input_local(mb) as InputEventMouseButton).position
			if Rect2(0.0, 0.0, Game.PLAY_W, Game.PLAY_H).has_point(p):
				var room: Vector2 = items[index].room
				at = p.clamp(room, Vector2(Game.PLAY_W, Game.PLAY_H) - room)
				replay()
	elif event.is_action_pressed(&"ui_up", true):
		step(-1)
	elif event.is_action_pressed(&"ui_down", true):
		step(1)
	elif event.is_action_pressed(&"ui_accept"):
		replay()
	elif _is_slow_key(event):
		toggle_slow()
	else:
		return
	get_viewport().set_input_as_handled()


func _is_slow_key(event: InputEvent) -> bool:
	if event is InputEventKey:
		var k: InputEventKey = event
		return k.pressed and not k.echo and k.keycode == KEY_TAB and not k.alt_pressed
	if event is InputEventJoypadButton:
		var b: InputEventJoypadButton = event
		return b.pressed and b.button_index == JOY_BUTTON_Y
	return false


func step(d: int) -> void:
	Audio.play(&"menu_move")
	select(posmod(index + d, items.size()))


## 换到第 i 项：清掉上一项留下的东西，布置新的。
func select(i: int) -> void:
	if index >= 0:
		items[index].leave()
		_sweep()
	index = i
	var it: Exhibit = items[i]
	at = it.home
	it.enter()
	_next = it.lead
	_panel.call(&"show_item", i)


## 立刻再放一次。
func replay() -> void:
	var it: Exhibit = items[index]
	_next = it.period
	it.play(at)


func toggle_slow() -> void:
	slow = not slow
	Clock.extra_scale = SLOW if slow else 1.0
	Audio.play(&"menu_move")
	_panel.call(&"show_slow", slow)


# ---------------------------------------------------------------- 每帧

func _process(delta: float) -> void:
	if Game.state != &"gallery":
		return
	_next -= delta
	if _next <= 0.0:
		replay()
	items[index].tick(delta)
	if player != null:
		_tick_player(delta)
	for e: Enemy in enemies:
		e.tick(delta)
		if _pinned.has(e):
			e.position = _pinned[e]
			e.rotation = 0.0
	shots.tick(delta, enemies)
	bullets.tick(delta)
	for s: AutoStroke in strokes.get_children():
		s.tick(delta)
	brush.tick(delta)
	Audio.set_slowmo(Clock.slow_amount)


## 自机只在战斗状态下开火（见 player.gd 的 _fire）。推进它的这一下把状态记成战斗，随即改回，
## 不发状态切换的信号，别处看不到。
func _tick_player(delta: float) -> void:
	Game.state = &"play"
	player.tick(delta)
	Game.state = &"gallery"


## 换项时清场。粒子池留着，只收走一次性的那些；开场在画面外预热的不动它。
func _sweep() -> void:
	for layer: Node2D in [_ground, _low, _top]:
		for c: Node in layer.get_children():
			if c is GPUParticles2D or (c as Node2D).position.x < -1000.0:
				continue
			c.queue_free()
	Fx.clear()
	brush.clear_all()
	bullets.clear_all()
	shots.clear_all()
	for c: Node in actors.get_children() + strokes.get_children():
		c.get_parent().remove_child(c)
		c.queue_free()
	enemies.clear()
	_pinned.clear()
	player = null
	player_fires = false
	enemies_fire = false


# ---------------------------------------------------------------- 给各项用的布景

## 放一架钉在原地的敌机。
func add_enemy(scene: PackedScene, p: Vector2) -> Enemy:
	var e: Enemy = scene.instantiate()
	e.stage = self
	e.position = p
	actors.add_child(e)
	# 陈列用的敌机打不坏。
	e.hp = 1.0e9
	enemies.append(e)
	_pinned[e] = p
	return e


## 挪动钉住的敌机。
func pin(e: Enemy, p: Vector2) -> void:
	_pinned[e] = p
	e.position = p


## 不再钉住，让敌机按自己的飞法动。
func unpin(e: Enemy) -> void:
	_pinned.erase(e)


## 放一架自机。它不听方向键，位置由当前这一项摆。
func add_player(p: Vector2) -> Player:
	player = PLAYER.instantiate()
	player.stage = self
	player.steering_brush = true
	actors.add_child(player)
	player.entering = 0.0
	player.invuln = 0.0
	# 前后次序与战场里的自机相同（stage.tscn）。
	player.z_index = 27
	player.position = p
	return player


func add_stroke() -> AutoStroke:
	var s := AutoStroke.new()
	s.brush = brush
	strokes.add_child(s)
	return s


## 一个亮点，标出灯在哪里。
func add_lamp() -> Node2D:
	var add := CanvasItemMaterial.new()
	add.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	add.light_mode = CanvasItemMaterial.LIGHT_MODE_UNSHADED
	var dot := Sprite2D.new()
	dot.texture = GLOW_TEXTURE
	dot.material = add
	dot.scale = Vector2(0.42, 0.42)
	dot.modulate = Hdr.enc(3.2, 1.9, 0.7)
	# 要盖过机体，绕到机身上方时也看得见。
	dot.z_index = 35
	actors.add_child(dot)
	return dot


## 一圈绕着 p 慢慢转、不会飞走的敌弹：每颗的转向速度正好等于线速度除以半径。
func orbit_bullets(p: Vector2, radius: float, count: int, speed: float, shape: int, color: Color) -> void:
	for i: int in range(count):
		var a: float = TAU * float(i) / float(count)
		bullets.fire(p + Vector2.from_angle(a) * radius, a + PI * 0.5, speed, shape, color, speed / radius, 1.0e9)


# ---------------------------------------------------------------- 机体来问战场的事

func has_target() -> bool:
	return player_fires


func aim_angle(_from: Vector2) -> float:
	return PI * 0.5


## 与 Stage.enemy_fire 相同：出弹，并在枪口放一下闪光。
func enemy_fire(p: Vector2, angle: float, speed: float, shape: int, color: Color, spin: float = 0.0, lifetime: float = 12.0, with_fx: bool = true) -> void:
	if not enemies_fire:
		return
	bullets.fire(p, angle, speed, shape, color, spin, lifetime)
	if with_fx:
		Fx.enemy_muzzle(p, color)


## 刀光、震屏、染色这些按真实时间走，慢放本来管不到它们。这个小节点每帧排在 Clock 和截图工具之后、
## 其余脚本之前，把这一帧的真实时间按慢放倍率打折，它们就跟着一起慢下来。
class SlowClock extends Node:
	func _init() -> void:
		process_priority = -800

	func _process(_delta: float) -> void:
		Clock.real_delta *= Clock.extra_scale
		Clock.control_delta *= Clock.extra_scale
