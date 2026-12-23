class_name Prewarm
extends CanvasLayer
## 开场预热：标题出现之前，把战斗和陈列室会用到的每种材质先真画一遍，让显卡把着色器编译好。
## 不做这一步的话，第一次开火、第一次爆炸时现编译，全冷状态下一次能卡住几百毫秒。
##
## 做法：东西都摆在一个看不见的小视口里画，主画面同时盖着和启动画面同色的底，玩家只觉得启动多了一瞬。
##   引擎对每种材质按「有没有被二维灯照到」各编一套，所以先关着灯画，再点一盏大灯画一遍。
##   摆进去的东西直接取自战场场景、敌机场景和 Fx 现有的配方与粒子池，新增的会自动算进来。

const STAGE_SCENE: PackedScene = preload("res://scenes/stage/stage.tscn")
## 陈列室的场景从硬盘读进来要一会儿，也趁这时候读好留着，点进去时就不会停在标题上不动。
const GALLERY_PATH: String = "res://scenes/gallery/gallery.tscn"
const COVER: Color = Color(0.016, 0.027, 0.027)
const CENTRE := Vector2(450.0, 600.0)
## 关灯、开灯各画几帧。粒子要先算过一两帧才开始画。
const DARK_FRAMES: int = 4
const LIT_FRAMES: int = 2
## 编译超过这么多毫秒（基本只有第一次启动会）才显示那行字。
const SAY_AFTER: int = 250

## 引擎自带的那几类材质，着色器在最后一个使用者释放时跟着释放。这里留一份，编好的就一直有效。陈列室的场景也留在这里。
static var _keep: Array[Resource] = []

var _vp: SubViewport
var _root: Node2D
var _label: Label
var _from: int = 0
## 每一步用了多少毫秒，写进日志，出问题时看得出慢在哪一步。
var _steps: PackedInt32Array = []


## 在 host 下面做完整套预热，全部结束后返回。backdrop 是主场景的背景精灵。
static func run(host: Node, backdrop: Sprite2D) -> void:
	# 无显卡的检查运行里没有东西可编译。
	if RenderingServer.get_rendering_device() == null:
		return
	var p := Prewarm.new()
	host.add_child(p)
	await p._warm(backdrop)
	# 当场移出场景树：里面的执笔节点退出时要把鼠标设置放回去，不能拖到开局之后。
	host.remove_child(p)
	p.queue_free()


func _warm(backdrop: Sprite2D) -> void:
	layer = 100
	var cover := ColorRect.new()
	cover.color = COVER
	cover.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(cover)
	_label = Label.new()
	_label.text = "正在准备画面"
	_label.modulate = Color(0.925, 0.902, 0.824, 0.7)
	_label.theme = preload("res://scenes/ui/ui_theme.tres")
	_label.add_theme_font_size_override(&"font_size", 26)
	_label.set_anchors_preset(Control.PRESET_FULL_RECT)
	_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_label.hide()
	add_child(_label)
	_from = Time.get_ticks_msec()
	await _next_frame()

	_vp = SubViewport.new()
	# 和主画面同一种像素格式，编出来的才是同一套。
	_vp.use_hdr_2d = get_viewport().use_hdr_2d
	_vp.disable_3d = true
	_vp.size = Vector2i(225, 300)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(_vp)
	_vp.canvas_transform = Transform2D(0.0, Vector2(0.25, 0.25), 0.0, Vector2.ZERO)
	_root = Node2D.new()
	_vp.add_child(_root)
	_add_stage()
	_keep.append(load(GALLERY_PATH))
	_steps.append(Time.get_ticks_msec() - _from)
	_add_backdrop(backdrop)
	Fx.fill_prewarm(_root, CENTRE)
	_reveal(_root)
	_steps.append(Time.get_ticks_msec() - _from)

	var lamps: Array[Node] = _root.find_children("*", "Light2D", true, false)
	for l: Light2D in lamps:
		l.enabled = false
	for i: int in range(DARK_FRAMES):
		await _next_frame()
	var sun := PointLight2D.new()
	sun.texture = Fx.LIGHT_TEXTURE
	sun.texture_scale = 4000.0 / float(Fx.LIGHT_TEXTURE.get_width())
	sun.position = CENTRE
	_root.add_child(sun)
	for i: int in range(LIT_FRAMES):
		await _next_frame()
	_hold_materials()
	print("[prewarm] 各步累计毫秒 %s" % _steps)


func _next_frame() -> void:
	await RenderingServer.frame_post_draw
	_steps.append(Time.get_ticks_msec() - _from)
	_label.visible = _steps[-1] > SAY_AFTER


## 战场里的现成节点：拆下来用，战场自己的脚本不进场景树，不会开局，也不会动分数和配乐。
func _add_stage() -> void:
	var stage: Node = STAGE_SCENE.instantiate()
	for c: Node in stage.get_children():
		stage.remove_child(c)
		c.owner = null
		_root.add_child(c)
		if c is Player:
			_pose_player(c)
		elif c is EnemyBullets:
			(c as EnemyBullets).fire(CENTRE, 0.0, 0.0, EnemyBullets.RICE, EnemyBullets.CYAN)
			(c as EnemyBullets).fire(CENTRE, 0.0, 0.0, EnemyBullets.PETAL, EnemyBullets.MAGENTA)
			(c as EnemyBullets).tick(0.0)
		elif c is PlayerShots:
			(c as PlayerShots).fire(CENTRE, 0.0, 0.0, 0.0, true)
			(c as PlayerShots).tick(0.0, [] as Array[Enemy])
		elif c is Brush:
			_pose_brush(c)
	var consts: Dictionary = (stage.get_script() as Script).get_script_constant_map()
	for k: StringName in consts:
		if consts[k] is PackedScene:
			var e: Node = (consts[k] as PackedScene).instantiate()
			_root.add_child(e)
			if e is Node2D:
				(e as Node2D).position = CENTRE
	stage.free()


func _pose_player(p: Player) -> void:
	p.entering = 0.0
	p.position = CENTRE
	p.tick(1.0 / 60.0)
	# 坐标是战场坐标的尾焰、无敌护环都已经有了内容；枪口光、判定点由 _reveal 亮出来。


## 一笔墨迹（淡墨、墨点、墨骨三层）和一支墨矢。
func _pose_brush(b: Brush) -> void:
	b.set_process_unhandled_input(false)
	var s := InkStroke.new()
	b.add_child(s)
	s.begin(CENTRE - Vector2(120.0, 0.0))
	for i: int in range(1, 16):
		s.add_point(CENTRE + Vector2(-120.0 + 16.0 * float(i), 0.0), 600.0)
	s.finish()
	s.set_look(1.0, 0.5, true, 1.0)
	s.set_cut(60.0, 1.0)
	for n: Node in b.find_children("*", "MultiMeshInstance2D", true, false):
		var mm: MultiMesh = (n as MultiMeshInstance2D).multimesh
		mm.set_instance_transform_2d(0, Transform2D(Vector2(78.0, 0.0), Vector2(0.0, 22.0), CENTRE))
		mm.set_instance_color(0, Color.WHITE)
		mm.visible_instance_count = 1


func _add_backdrop(backdrop: Sprite2D) -> void:
	var s := Sprite2D.new()
	s.texture = Fx.LIGHT_TEXTURE
	s.material = backdrop.material
	s.position = CENTRE
	s.z_index = -100
	_root.add_child(s)


## 平时藏着的部件（枪口光、判定点、笔尖）也亮出来画一遍。调色一律还原成白：全透明的东西引擎不画。
func _reveal(n: Node) -> void:
	for c: Node in n.get_children():
		if c is CanvasItem:
			(c as CanvasItem).visible = true
			(c as CanvasItem).modulate = Color.WHITE
		_reveal(c)


func _hold_materials() -> void:
	for n: Node in _root.find_children("*", "CanvasItem", true, false):
		var m: Material = (n as CanvasItem).material
		if m is CanvasItemMaterial:
			_keep.append(m)
		if n is GPUParticles2D:
			_keep.append((n as GPUParticles2D).process_material)
