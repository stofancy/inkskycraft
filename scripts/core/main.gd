extends Node
## 主场景：把三维背景、战场、界面叠在一起，并按 Game.state 切换内容。
##
## 画面合成（由下到上）：
##   BgViewport  三维山水，单独一个视口渲染，结果当作一张贴图
##   World       二维战场（画布层 0），带高亮溢出（Glow）；Camera 负责震屏和执笔时的微推近
##   Frame/Hud   两侧栏和战斗界面（画布层 1），不吃战场的泛光
##   Screens     标题、暂停、结算（画布层 2）
##   Curtain     换场遮罩（画布层 10）

const STAGE_SCENE: PackedScene = preload("res://scenes/stage/stage.tscn")
const GALLERY_PATH: String = "res://scenes/gallery/gallery.tscn"
const BACKDROP_SHADER: Shader = preload("res://shaders/bg/backdrop.gdshader")

## 背景视口比战场多画一圈，震屏时边缘不露底。单位：逻辑单位。
const BG_MARGIN: float = 32.0
## 背景渲染高度上限（像素）。6K 屏上不必按原生分辨率画山水。
const BG_MAX_HEIGHT: int = 2400
## 标题和陈列室里山水自己缓慢卷动：速度（单位每秒）、两头掉头时的减速度。
const DRIFT_SPEED: float = 18.0
const DRIFT_ACCEL: float = 4.0

@onready var bg_viewport: SubViewport = $BgViewport
@onready var bg: Node3D = $BgViewport/Stage1Bg
@onready var world: Node2D = $World
@onready var camera: Camera2D = $World/Camera
@onready var backdrop: Sprite2D = $World/Backdrop
@onready var slot: Node2D = $World/StageSlot

var _content: Node = null
var _backdrop_mat: ShaderMaterial
var _drifting: bool = false
var _drift_pos: float = 0.0
var _drift_v: float = 0.0
var _drift_dir: float = 1.0


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	backdrop.texture = bg_viewport.get_texture()
	_backdrop_mat = ShaderMaterial.new()
	_backdrop_mat.shader = BACKDROP_SHADER
	_backdrop_mat.set_shader_parameter("margin", BG_MARGIN)
	backdrop.material = _backdrop_mat
	get_window().size_changed.connect(_fit_bg_viewport)
	_fit_bg_viewport()
	Fx.bind_camera(camera)
	Fx.bind_bg(bg)
	Game.state_changed.connect(_on_state_changed)
	await Prewarm.run(self, backdrop)
	if not Capture.take_over():
		Game.to_title()


func _process(delta: float) -> void:
	if _drifting and not get_tree().paused:
		_drift(delta)
	bg.scroll = Game.scroll
	bg.slow_amount = Clock.slow_amount
	_backdrop_mat.set_shader_parameter("scroll", Game.scroll)
	_backdrop_mat.set_shader_parameter("dawn", bg.dawn)


func _fit_bg_viewport() -> void:
	var win: Vector2i = get_window().size
	var full_h: float = Game.PLAY_H + BG_MARGIN * 2.0
	var full_w: float = Game.PLAY_W + BG_MARGIN * 2.0
	var px_per_unit: float = minf(float(win.y), float(BG_MAX_HEIGHT)) / Game.PLAY_H
	var size := Vector2i(maxi(64, int(round(full_w * px_per_unit))), maxi(64, int(round(full_h * px_per_unit))))
	if bg_viewport.size != size:
		bg_viewport.size = size
	backdrop.position = Vector2(-BG_MARGIN, -BG_MARGIN)
	backdrop.scale = Vector2(full_w / float(size.x), full_h / float(size.y))


## 山水全长有限又不循环：快到头时减速、停住、掉头往回走，画面不跳。
func _drift(delta: float) -> void:
	var end: float = bg.MAX_SCROLL
	var brake: float = _drift_v * _drift_v / (2.0 * DRIFT_ACCEL)
	if _drift_dir > 0.0 and _drift_pos >= end - brake:
		_drift_dir = -1.0
	elif _drift_dir < 0.0 and _drift_pos <= brake:
		_drift_dir = 1.0
	_drift_v = move_toward(_drift_v, _drift_dir * DRIFT_SPEED, DRIFT_ACCEL * delta)
	_drift_pos = clampf(_drift_pos + _drift_v * delta, 0.0, end)
	Game.scroll = _drift_pos


## 进入标题或陈列室：从当前位置接着卷；战斗里卷过了头就从尽头往回走。
func _start_drift() -> void:
	_drift_pos = clampf(Game.scroll, 0.0, bg.MAX_SCROLL)
	_drift_dir = 1.0 if _drift_pos < bg.MAX_SCROLL * 0.9 else -1.0
	_drift_v = _drift_dir * DRIFT_SPEED


func _on_state_changed(state: StringName) -> void:
	var was_drifting: bool = _drifting
	_drifting = state == &"title" or state == &"gallery"
	# 标题和陈列室之间来回时接着原来的方向和速度卷。
	if _drifting and not was_drifting:
		_start_drift()
	match state:
		&"title":
			_set_content(null)
			Audio.music(&"stage1", 1.5)
		&"play":
			_set_content(STAGE_SCENE.instantiate())
		&"gallery":
			if ResourceLoader.exists(GALLERY_PATH):
				_set_content((load(GALLERY_PATH) as PackedScene).instantiate())
		_:
			pass


func _set_content(node: Node) -> void:
	if _content != null and is_instance_valid(_content):
		# 先移出场景树再删：排队删除要等到帧末，旧战场会在新的一局里多走一帧。
		if _content.get_parent() != null:
			_content.get_parent().remove_child(_content)
		_content.queue_free()
	_content = node
	Fx.clear()
	if node != null:
		slot.add_child(node)
