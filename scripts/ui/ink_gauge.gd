extends Control
## 墨量盘：水位表示墨量，横线是起笔门槛；低于门槛时墨色变灰，门槛线和「起笔」变朱红。

const GOLD: Color = Color(0.788, 0.643, 0.361)
const RED: Color = Color(0.824, 0.29, 0.196)
const PAPER: Color = Color(0.925, 0.902, 0.824)
const PAPER_LOW: Color = Color(0.56, 0.545, 0.5)

@onready var _dish: ColorRect = $Dish
@onready var _value: Label = $Value
@onready var _gate: Label = $Gate

var _mat: ShaderMaterial
var _shown: float = 1.0
var _low: float = 0.0
var _flow: float = 0.0


func _ready() -> void:
	_mat = _dish.material as ShaderMaterial
	_mat.set_shader_parameter("min_level", Game.MIN_INK)
	Game.ink_changed.connect(_on_ink_changed)
	_shown = Game.ink
	_on_ink_changed(Game.ink)


func _process(_delta: float) -> void:
	var dt: float = Clock.real_delta
	var want_low: float = 1.0 if Game.ink < Game.MIN_INK else 0.0
	_shown = lerpf(_shown, Game.ink, 1.0 - exp(-18.0 * dt))
	_low = move_toward(_low, want_low, dt * 8.0)
	_flow = fmod(_flow + dt, TAU * 10.0)
	_mat.set_shader_parameter("level", _shown)
	_mat.set_shader_parameter("low", _low)
	_mat.set_shader_parameter("flow", _flow)
	_value.self_modulate = PAPER.lerp(PAPER_LOW, _low)
	_gate.self_modulate = GOLD.lerp(RED, _low)


func _on_ink_changed(ink: float) -> void:
	# 向下取整：显示 24% 时一定已经过了门槛。
	_value.text = "%d%%" % floori(ink * 100.0 + 0.001)
