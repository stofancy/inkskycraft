extends ColorRect
## 换场遮罩：盖在所有界面之上。Game.state 变化的那一帧整个盖住，随后化开。
## 只管画面，不挡输入，也不推迟状态切换。暂停菜单不改 Game.state，所以不会触发。
## 盖的颜色跟着换场前的画面走：原来是亮的盖纸色；原来是压暗的（暂停、结算）盖同样暗的颜色，
## 免得从暗画面一下跳成一整块亮纸。
## 结算时战场和两侧栏都没有换内容：淡墨只在战场上半透明地漫上来，再化开露出结算表，免得画面突然一黑。

## 从盖住到全部揭开的真实秒数；结算多出来的漫上来那一段。
const REVEAL: float = 0.35
const RISE: float = 0.12
const PAPER: Color = Color(0.74, 0.725, 0.64)
const INK: Color = Color(0.05, 0.062, 0.056)
## 和暂停、结算压暗后的战场差不多深。
const VEIL: Color = Color(0.12, 0.128, 0.11)
## 结算淡墨最浓时的不透明度。
const RESULT_STRENGTH: float = 0.65

var _t: float = 0.0
var _rise: float = 0.0
## 刚触发的那一帧保持全盖住：新内容在这一帧里才建好。
var _fresh: bool = false
var _mat: ShaderMaterial
## 上一帧的暂停状态和上一次的 Game.state，用来判断换场前的画面是不是压暗的。
var _was_paused: bool = false
var _prev_state: StringName = &""


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_mat = material as ShaderMaterial
	resized.connect(_fit)
	_fit()
	hide()
	Game.state_changed.connect(_on_state_changed)


func _fit() -> void:
	_mat.set_shader_parameter("area", size)


func _on_state_changed(state: StringName) -> void:
	var result: bool = state == &"clear" or state == &"over"
	var dimmed: bool = _was_paused or _prev_state == &"clear" or _prev_state == &"over"
	_prev_state = state
	_rise = RISE if result else 0.0
	_t = 0.0
	_fresh = true
	_mat.set_shader_parameter("field_color", INK if result else (VEIL if dimmed else PAPER))
	_mat.set_shader_parameter("strength", RESULT_STRENGTH if result else 1.0)
	_mat.set_shader_parameter("offset", Vector2(randf(), randf()) * 40.0)
	_apply()
	show()


func _process(_delta: float) -> void:
	_was_paused = get_tree().paused
	if not visible:
		return
	if _fresh:
		_fresh = false
		return
	_t += Clock.real_delta
	if _t >= REVEAL + _rise * 0.5:
		hide()
		return
	_apply()


func _apply() -> void:
	var cover: float = 1.0
	if _t < _rise:
		cover = _t / _rise
	else:
		# 结算的总时长只比平时多一点点，揭开的那段相应加快。
		cover = 1.0 - (_t - _rise) / (REVEAL - _rise * 0.5)
	_mat.set_shader_parameter("cover", cover)
	# 两侧栏不整块盖黑：底图一直隐约看得见，只把换掉的小字压下去，很快让开。
	_mat.set_shader_parameter("side_cover", 0.0 if _rise > 0.0 else 0.72 * cover * cover)
