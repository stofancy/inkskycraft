extends Node3D
## 第一章「墨山晓」三维山水背景。
##
## 做法：
##   1. 启动时用显卡把地形高度烘焙成一张贴图（只画一次），松树落点也一并算好读回。
##   2. 山体是一张跟着镜头走的网格，高度查贴图；上色用浅绛山水的画法（shaders/bg/terrain.gdshader），
##      受光来自引擎的方向光；山影也在启动时算好（shade_bake.gdshader），每帧不画阴影贴图。
##   3. 松树启动时画成一张画稿（pine_paint.gd，八种树形），每棵树是画稿里的一格，用批量实例（MultiMesh）立在山上。
##      谷雾在山体和松林的着色器里按高度算（noise.gdshaderinc 的 valley_mist）。
##   4. 爆炸等动态光是引擎的点光（OmniLight3D），山体、松林、雾都会被染上光的颜色。
## 坐标：战场坐标 (x 右, y 下) 对应世界 (X = x, Z = -(scroll + 1200 - y))，高度在 Y。

const TERRAIN_SHADER: Shader = preload("res://shaders/bg/terrain.gdshader")
const PINE_SHADER: Shader = preload("res://shaders/bg/pine.gdshader")
const HEIGHT_BAKE_SHADER: Shader = preload("res://shaders/bg/height_bake.gdshader")
const SHADE_BAKE_SHADER: Shader = preload("res://shaders/bg/shade_bake.gdshader")
const PINE_BAKE_SHADER: Shader = preload("res://shaders/bg/pine_bake.gdshader")
const PinePaint: Script = preload("res://scripts/bg/pine_paint.gd")

## 高度图覆盖的范围（x 右、y 北），1 单位 1 个像素。
const HM_X0: float = -120.0
const HM_W: float = 1140.0
const HM_Y0: float = -430.0
const HM_H: float = 7200.0
## 卷动上限：再往前就出了高度图。
const MAX_SCROLL: float = HM_Y0 + HM_H - 1350.0
## 山体网格的格距与范围（相对镜头）。
const GRID: float = 6.0
const MESH_SOUTH: float = -390.0
const MESH_NORTH: float = 1260.0
## 松树落点的格距。
const PINE_CELL: float = 14.0
const PINE_CHUNK_ROWS: int = 40
## 两棵松至少隔开多远（树高的倍数）：留出空隙，成片时也看得出一棵一棵。
const PINE_SPACING: float = 0.37
## 镜头：在战场中心以南 CAM_S、离地 CAM_Z 处垂直向下看，用斜切的视锥把地面对齐战场，山体露出朝南的立面。
const CAM_Z: float = 1600.0
const CAM_S: float = 1400.0
const NEAR: float = 200.0
const FAR: float = 3200.0
## 背景比战场每边多画的一圈（要和主场景一致）。
const MARGIN: float = 32.0
## 指向太阳的方向（x 右、y 北、z 上）：从左侧斜照，仰角约 31 度。
const SUN_DIR := Vector3(-0.78, 0.12, 0.48)
const LIGHT_POOL: int = 8
## 动态光离地高度。
const LIGHT_HEIGHT: float = 80.0

## 已卷动的距离，由主场景每帧写入。
var scroll: float = 0.0
## 执笔慢镜强度 0..1。
var slow_amount: float = 0.0
## 晨光 0..1：0 冷白晓色，1 暖金朝霞。
var dawn: float = 0.45
## 雾 0..1。
var fog_amount: float = 0.8

var _camera: Camera3D
var _sun: DirectionalLight3D
var _terrain: MeshInstance3D
var _terrain_mat: ShaderMaterial
var _pine_mat: ShaderMaterial
var _height_vp: SubViewport
var _pine_vp: SubViewport
var _paint_vp: SubViewport
var _shade_vp: SubViewport
var _pines: Node3D
var _lights: Array[OmniLight3D] = []
var _light_pos: Array[Vector2] = []
var _light_tween: Array[Tween] = []
var _light_next: int = 0
var _pine_cols: int = 0
var _pine_rows: int = 0


func _ready() -> void:
	_build_environment()
	_build_camera()
	_build_sun()
	_build_bakes()
	_build_pine_paint()
	_build_terrain()
	_build_lights()
	_pines = Node3D.new()
	_pines.name = "Pines"
	add_child(_pines)
	_place_pines.call_deferred()


func _process(_delta: float) -> void:
	var s: float = clampf(scroll, 0.0, MAX_SCROLL)
	var centre_y: float = s + 600.0
	_camera.position = Vector3(450.0, CAM_Z, -(centre_y - CAM_S))
	var mid: float = (MESH_SOUTH + MESH_NORTH) * 0.5
	_terrain.position = Vector3(450.0, 0.0, -(snappedf(s, GRID) + mid))
	for i: int in range(_lights.size()):
		if _lights[i].visible:
			_lights[i].position = _to_world(_light_pos[i], LIGHT_HEIGHT)


## 在战场坐标 play_pos 的下方点一盏会自己熄灭的灯（爆炸、命中用）。
func flash_light(play_pos: Vector2, color: Color, radius: float, energy: float, seconds: float) -> void:
	if _lights.is_empty():
		return
	# 同一种灯（颜色、半径都一样）在旁边正亮着就接着用它：几盏叠在一起会把纸面烧成一块平平的色斑。
	var i: int = -1
	for k: int in range(_lights.size()):
		if _lights[k].visible and _light_pos[k].distance_to(play_pos) < radius * 0.4 \
				and is_equal_approx(_lights[k].omni_range, radius) and _lights[k].light_color.is_equal_approx(color):
			i = k
			energy = maxf(energy, _lights[k].light_energy)
			_light_tween[k].kill()
			break
	if i < 0:
		i = _light_next
		_light_next = (_light_next + 1) % _lights.size()
		if _light_tween[i] != null:
			_light_tween[i].kill()
	var l: OmniLight3D = _lights[i]
	_light_pos[i] = play_pos
	l.position = _to_world(play_pos, LIGHT_HEIGHT)
	l.light_color = color
	l.omni_range = radius
	l.light_energy = energy
	l.visible = true
	var tw: Tween = l.create_tween()
	tw.tween_property(l, "light_energy", 0.0, seconds).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_QUAD)
	tw.tween_callback(l.hide)
	_light_tween[i] = tw


## 战场坐标 → 世界坐标。
func _to_world(play_pos: Vector2, height: float) -> Vector3:
	return Vector3(play_pos.x, height, -(clampf(scroll, 0.0, MAX_SCROLL) + 1200.0 - play_pos.y))


func _paper_tone() -> Color:
	var a := Color.html("#dbddd9").srgb_to_linear()
	var b := Color.html("#f0e3cb").srgb_to_linear()
	return a.lerp(b, dawn)


func _build_environment() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = _paper_tone().linear_to_srgb()
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var we := WorldEnvironment.new()
	we.name = "Env"
	we.environment = env
	add_child(we)


func _build_camera() -> void:
	_camera = Camera3D.new()
	_camera.name = "Camera"
	_camera.projection = Camera3D.PROJECTION_FRUSTUM
	_camera.keep_aspect = Camera3D.KEEP_HEIGHT
	_camera.size = (1200.0 + MARGIN * 2.0) * NEAR / CAM_Z
	_camera.frustum_offset = Vector2(0.0, CAM_S * NEAR / CAM_Z)
	_camera.near = NEAR
	_camera.far = FAR
	_camera.rotation_degrees = Vector3(-90.0, 0.0, 0.0)
	_camera.position = Vector3(450.0, CAM_Z, -(600.0 - CAM_S))
	add_child(_camera)
	_camera.make_current()


func _build_sun() -> void:
	_sun = DirectionalLight3D.new()
	_sun.name = "Sun"
	var to_sun := Vector3(SUN_DIR.x, SUN_DIR.z, -SUN_DIR.y).normalized()
	_sun.basis = Basis.looking_at(-to_sun, Vector3.UP)
	_sun.light_color = Color(1, 1, 1)
	_sun.light_energy = 1.0
	_sun.shadow_enabled = false
	add_child(_sun)


func _make_bake(vp_name: String, size: Vector2i, shader: Shader, hdr: bool = true) -> SubViewport:
	var vp := SubViewport.new()
	vp.name = vp_name
	vp.size = size
	vp.disable_3d = true
	vp.use_hdr_2d = hdr
	vp.transparent_bg = true
	vp.render_target_update_mode = SubViewport.UPDATE_ONCE
	var rect := ColorRect.new()
	rect.size = Vector2(size)
	var mat := ShaderMaterial.new()
	mat.shader = shader
	rect.material = mat
	vp.add_child(rect)
	add_child(vp)
	return vp


func _build_bakes() -> void:
	_height_vp = _make_bake("HeightBake", Vector2i(int(HM_W), int(HM_H)), HEIGHT_BAKE_SHADER)
	var hmat: ShaderMaterial = (_height_vp.get_child(0) as ColorRect).material
	hmat.set_shader_parameter("rect", Vector4(HM_X0, HM_Y0, HM_W, HM_H))
	_pine_cols = int(floor(HM_W / PINE_CELL))
	_pine_rows = int(floor(HM_H / PINE_CELL))
	_pine_vp = _make_bake("PineBake", Vector2i(_pine_cols, _pine_rows), PINE_BAKE_SHADER)
	var pmat: ShaderMaterial = (_pine_vp.get_child(0) as ColorRect).material
	pmat.set_shader_parameter("grid", Vector4(HM_X0 + PINE_CELL * 0.5, HM_Y0 + PINE_CELL * 0.5, PINE_CELL, 1.0))
	pmat.set_shader_parameter("cells", Vector2(_pine_cols, _pine_rows))


## 山影要读高度图，得等高度图画完再开始。一格盖 2 单位，影子边缘本来就是软的。
func _build_shade() -> void:
	_shade_vp = _make_bake("ShadeBake", Vector2i(int(HM_W * 0.5), int(HM_H * 0.5)), SHADE_BAKE_SHADER, false)
	var mat: ShaderMaterial = (_shade_vp.get_child(0) as ColorRect).material
	mat.set_shader_parameter("hmap", _height_vp.get_texture())
	mat.set_shader_parameter("rect", Vector4(HM_X0, HM_Y0, HM_W, HM_H))
	mat.set_shader_parameter("sun_dir", SUN_DIR.normalized())
	_terrain_mat.set_shader_parameter("shade_map", _shade_vp.get_texture())


func _build_terrain() -> void:
	var length: float = MESH_NORTH - MESH_SOUTH
	var plane := PlaneMesh.new()
	plane.size = Vector2(HM_W, length)
	plane.subdivide_width = int(HM_W / GRID) - 1
	plane.subdivide_depth = int(length / GRID) - 1
	_terrain_mat = ShaderMaterial.new()
	_terrain_mat.shader = TERRAIN_SHADER
	_terrain_mat.set_shader_parameter("hmap", _height_vp.get_texture())
	_terrain_mat.set_shader_parameter("hrect", Vector4(HM_X0, HM_Y0, HM_W, HM_H))
	_terrain_mat.set_shader_parameter("dawn", dawn)
	_terrain_mat.set_shader_parameter("fog_amount", fog_amount)
	_terrain_mat.set_shader_parameter("sun_dir", SUN_DIR.normalized())
	_terrain = MeshInstance3D.new()
	_terrain.name = "Terrain"
	_terrain.mesh = plane
	_terrain.material_override = _terrain_mat
	_terrain.custom_aabb = AABB(Vector3(-HM_W * 0.5, -20.0, -length * 0.5), Vector3(HM_W, 900.0, length))
	_terrain.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_terrain)


func _build_lights() -> void:
	for i: int in range(LIGHT_POOL):
		var l := OmniLight3D.new()
		l.name = "Flash%d" % i
		l.visible = false
		l.shadow_enabled = false
		# 引擎的衰减按世界单位的距离算，而这里一单位是一个像素，几百单位外就只剩千分之一。
		# 设为 0 关掉它，远近由着色器按作用半径算（noise.gdshaderinc 的 flash_tint）。
		l.omni_attenuation = 0.0
		add_child(l)
		_lights.append(l)
		_light_pos.append(Vector2.ZERO)
		_light_tween.append(null)


## 松树画稿：八棵树画进一张图，只画一次。
func _build_pine_paint() -> void:
	_paint_vp = SubViewport.new()
	_paint_vp.name = "PinePaint"
	_paint_vp.size = PinePaint.atlas_size()
	_paint_vp.disable_3d = true
	_paint_vp.transparent_bg = true
	_paint_vp.msaa_2d = Viewport.MSAA_8X
	_paint_vp.render_target_update_mode = SubViewport.UPDATE_ONCE
	_paint_vp.add_child(PinePaint.new())
	add_child(_paint_vp)


## 一棵树的画面：一块斜立着的四边形，宽 1.4、高 1.4（画稿一格的范围），半倚在坡上。
func _pine_quad() -> ArrayMesh:
	var w: float = PinePaint.HALF_W
	var verts := PackedVector3Array()
	var uvs := PackedVector2Array()
	var ups := PackedVector2Array()
	for c: Vector2 in [Vector2(0, 0), Vector2(1, 0), Vector2(0, 1), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]:
		var up: float = PinePaint.BOTTOM + c.y * w * 2.0
		# 立面在画面上的高度随远近变，平躺的不变，各取一半：树从上卷到下不会忽长忽短
		verts.append(Vector3((c.x * 2.0 - 1.0) * w, up * 0.55, -up * 0.60))
		uvs.append(Vector2(c.x, 1.0 - c.y))
		ups.append(Vector2(0.0, up))
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_TEX_UV2] = ups
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


## 读回松树落点和画稿，按行分块生成批量实例。无显卡（--headless 检查）时读不到图，直接跳过。
func _place_pines() -> void:
	await RenderingServer.frame_post_draw
	_build_shade()
	await RenderingServer.frame_post_draw
	var img: Image = _pine_vp.get_texture().get_image()
	var paint: Image = _paint_vp.get_texture().get_image()
	if img == null or img.is_empty() or paint == null or paint.is_empty():
		return
	paint.generate_mipmaps()
	_pine_mat = ShaderMaterial.new()
	_pine_mat.shader = PINE_SHADER
	_pine_mat.set_shader_parameter("atlas", ImageTexture.create_from_image(paint))
	_pine_mat.set_shader_parameter("atlas_grid", Vector2(PinePaint.ATLAS_COLS, PinePaint.ATLAS_ROWS))
	_pine_mat.set_shader_parameter("hmap", _height_vp.get_texture())
	_pine_mat.set_shader_parameter("shade_map", _shade_vp.get_texture())
	_pine_mat.set_shader_parameter("hrect", Vector4(HM_X0, HM_Y0, HM_W, HM_H))
	_pine_mat.set_shader_parameter("sun_dir", SUN_DIR.normalized())
	_pine_mat.set_shader_parameter("dawn", dawn)
	_pine_mat.set_shader_parameter("fog_amount", fog_amount)
	_paint_vp.queue_free()
	var mesh: ArrayMesh = _pine_quad()
	var rng := RandomNumberGenerator.new()
	rng.seed = 20261223
	# 从北往南放：离镜头近的后画，盖在远的上面
	var placed: Array[Vector3] = []
	var row: int = _pine_rows
	var total: int = 0
	while row > 0:
		var xforms: Array[Transform3D] = []
		var info: Array[Color] = []
		for j: int in range(row - 1, maxi(row - PINE_CHUNK_ROWS, 0) - 1, -1):
			for i: int in range(_pine_cols):
				var c: Color = img.get_pixel(i, j)
				if c.a < 1.0:
					continue
				var x: float = HM_X0 + (float(i) + 0.5) * PINE_CELL + c.r
				var y: float = HM_Y0 + (float(j) + 0.5) * PINE_CELL + c.g
				# 大小拉开：几棵高的，一群矮的
				var size: float = c.a * lerpf(0.62, 1.45, pow(rng.randf(), 2.2))
				var free: bool = true
				for k: int in range(placed.size() - 1, maxi(placed.size() - 60, 0) - 1, -1):
					if Vector2(placed[k].x - x, placed[k].y - y).length() < (placed[k].z + size) * 0.5 * PINE_SPACING:
						free = false
						break
				if not free:
					continue
				placed.append(Vector3(x, y, size))
				xforms.append(Transform3D(Basis.from_scale(Vector3.ONE * size), Vector3(x, c.b, -y)))
				info.append(Color(rng.randf(), float(rng.randi_range(0, PinePaint.ATLAS_COLS * PinePaint.ATLAS_ROWS - 1)), float(rng.randi_range(0, 1)), 0.0))
		if not xforms.is_empty():
			var mm := MultiMesh.new()
			mm.transform_format = MultiMesh.TRANSFORM_3D
			mm.use_custom_data = true
			mm.mesh = mesh
			mm.instance_count = xforms.size()
			for k: int in range(xforms.size()):
				mm.set_instance_transform(k, xforms[k])
				mm.set_instance_custom_data(k, info[k])
			var mmi := MultiMeshInstance3D.new()
			mmi.multimesh = mm
			mmi.material_override = _pine_mat
			mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			_pines.add_child(mmi)
			total += xforms.size()
		row -= PINE_CHUNK_ROWS
	print("[bg] pines=%d" % total)
