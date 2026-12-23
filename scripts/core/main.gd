extends Node
## 主场景：把三维背景、战场、界面叠在一起，并按 Game.state 切换内容。
##
## 画面合成（由下到上）：
##   BgViewport  三维山水，单独一个视口渲染，结果当作一张贴图
##   World       二维战场（画布层 0），带高亮溢出（Glow）；Camera 负责震屏和执笔时的微推近
##   Frame/Hud   两侧栏和战斗界面（画布层 1），不吃战场的泛光
##   Screens     标题、暂停、结算（画布层 2）

const STAGE_SCENE: PackedScene = preload("res://scenes/stage/stage.tscn")
const GALLERY_PATH: String = "res://scenes/gallery/gallery.tscn"
const BACKDROP_SHADER: Shader = preload("res://shaders/bg/backdrop.gdshader")

## 背景视口比战场多画一圈，震屏时边缘不露底。单位：逻辑单位。
const BG_MARGIN: float = 32.0
## 背景渲染高度上限（像素）。6K 屏上不必按原生分辨率画山水。
const BG_MAX_HEIGHT: int = 2400

@onready var bg_viewport: SubViewport = $BgViewport
@onready var bg: Node3D = $BgViewport/Stage1Bg
@onready var world: Node2D = $World
@onready var camera: Camera2D = $World/Camera
@onready var backdrop: Sprite2D = $World/Backdrop
@onready var slot: Node2D = $World/StageSlot

var _content: Node = null
var _backdrop_mat: ShaderMaterial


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
	if not Capture.take_over():
		Game.to_title()


func _process(_delta: float) -> void:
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


func _on_state_changed(state: StringName) -> void:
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
		_content.queue_free()
	_content = node
	Fx.clear()
	if node != null:
		slot.add_child(node)
