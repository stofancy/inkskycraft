class_name Enemy
extends Node2D
## 敌机的共同部分：血量、受击反应（泛白、抖动、挤压）、序列帧、击破与离场。
## 具体飞法和开火写在子类的 _behave() 里。每帧由战场统一调用 tick()。

## 满血量。
@export var max_hp: float = 12.0
## 判定圆半径（逻辑单位）。
@export var radius: float = 10.0
## 击破得分。
@export var score: int = 200
## 受到火羽伤害时的倍率（小于 1 表示有装甲）。
@export var damage_scale: float = 1.0
## 击破时的爆炸规格：&"s" 小、&"m" 中。
@export var blast: StringName = &"s"
## 序列帧帧数与播放速度。
@export var frame_count: int = 16
@export var anim_fps: float = 10.0
## 影子贴图：和机体序列帧一格对一格的模糊剪影（tools/bake_shadows.py 生成）。留空就没有影子。
@export var shadow_texture: Texture2D

## 影子落在机体右下的纸面上，是一团淡墨；自机用同一套数。
const SHADOW_OFFSET: Vector2 = Vector2(15.0, 24.0)
const SHADOW_INK: Color = Color(0.05, 0.07, 0.10, 0.27)
## 影子的绝对层级：压在山水和地面墨迹上，垫在所有机体、子弹、笔迹底下。
const SHADOW_Z: int = -1

var hp: float = 1.0
var age: float = 0.0
var alive: bool = true
## 是否可以被击中（入场、离场演出时可以关掉）。
var hittable: bool = true
## 已被击破或飞出战场，等战场把它从名单里清掉。
var gone: bool = false
## 能不能自己飞离战场。陈列室里摆着的敌机关掉它：位置是外面摆的，它自己算的航线早就飞出去了。
var can_leave: bool = true
## 所在战场，由战场生成时写入。
var stage: Node2D = null
## 一笔斩过时记下笔画编号，保证同一笔只算一次伤害。
var last_stroke_id: int = -1

var _flash: float = 0.0
var _shake: float = 0.0
var _squash: float = 0.0
var _base_scale: Vector2 = Vector2.ONE
var _shadow: Sprite2D

@onready var sprite: Sprite2D = $Sprite


func _ready() -> void:
	hp = max_hp
	_base_scale = sprite.scale
	if shadow_texture != null:
		_shadow = Sprite2D.new()
		_shadow.texture = shadow_texture
		_shadow.hframes = frame_count
		_shadow.scale = _base_scale
		_shadow.modulate = SHADOW_INK
		_shadow.z_as_relative = false
		_shadow.z_index = SHADOW_Z
		_shadow.light_mask = 0
		add_child(_shadow)


func tick(delta: float) -> void:
	age += delta
	_behave(delta)
	sprite.frame = int(age * anim_fps) % frame_count
	if _shadow != null:
		# 机体会转向，影子的方向不跟着转：始终落在右下。
		_shadow.frame = sprite.frame
		_shadow.position = SHADOW_OFFSET.rotated(-rotation)
	# 受击反应：很快衰减，连续命中时叠加到上限。
	_flash *= exp(-16.0 * delta)
	_shake *= exp(-18.0 * delta)
	_squash *= exp(-16.0 * delta)
	sprite.set_instance_shader_parameter(&"flash", minf(_flash, 1.0) * 0.8)
	sprite.position = Vector2(randf_range(-1.0, 1.0), randf_range(-1.0, 1.0)) * _shake
	sprite.scale = _base_scale * Vector2(1.0 + 0.65 * _squash, 1.0 - 0.5 * _squash)


## 子类在这里写飞行和开火。
func _behave(_delta: float) -> void:
	pass


## 受伤。source：&"shot" 火羽、&"slash" 一笔斩、&"riposte" 反击墨矢。
func hurt(amount: float, at: Vector2, source: StringName) -> void:
	if not alive:
		return
	hp -= amount * (damage_scale if source == &"shot" else 1.0)
	_flash = 1.0
	_shake = minf(_shake + (2.6 if source == &"shot" else 5.0), 6.0)
	_squash = minf(_squash + (0.08 if source == &"shot" else 0.16), 0.2)
	if hp <= 0.0:
		die(source)
	else:
		Audio.play(&"hit", 1.0, at.x)


func die(source: StringName) -> void:
	if not alive:
		return
	alive = false
	gone = true
	if stage != null:
		stage.on_enemy_killed(self, source)
	queue_free()


## 飞出战场，不算击破。
func leave() -> void:
	if not can_leave:
		return
	alive = false
	gone = true
	queue_free()


func is_on_screen(margin: float = 0.0) -> bool:
	return position.x > -margin and position.x < Game.PLAY_W + margin and position.y > -margin and position.y < Game.PLAY_H + margin
