extends Node3D
## 第一章「墨山晓」三维山水背景。
##
## 做法：
##   1. 启动时用显卡把地形高度烘焙成一张贴图（只画一次），松树落点也一并算好读回。
##   2. 山体是一张跟着镜头走的网格，高度查贴图；明暗用水墨画法（shaders/bg/terrain.gdshader），
##      受光来自引擎的方向光和阴影贴图。
##   3. 松林用批量实例（MultiMesh），谷雾用引擎的体积雾（FogVolume + 雾着色器）。
##   4. 爆炸等动态光是引擎的点光（OmniLight3D），山体、松林、雾都会被照亮。
## 坐标：战场坐标 (x 右, y 下) 对应世界 (X = x, Z = -(scroll + 1200 - y))，高度在 Y。

const TERRAIN_SHADER: Shader = preload("res://shaders/bg/terrain.gdshader")
const PINE_SHADER: Shader = preload("res://shaders/bg/pine.gdshader")
const MIST_SHADER: Shader = preload("res://shaders/bg/mist.gdshader")
const HEIGHT_BAKE_SHADER: Shader = preload("res://shaders/bg/height_bake.gdshader")
const PINE_BAKE_SHADER: Shader = preload("res://shaders/bg/pine_bake.gdshader")
const PineMesh: Script = preload("res://scripts/bg/pine_mesh.gd")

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
const LIGHT_HEIGHT: float = 150.0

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
var _mist: FogVolume
var _mist_mat: ShaderMaterial
var _height_vp: SubViewport
var _pine_vp: SubViewport
var _pines: Node3D
var _lights: Array[OmniLight3D] = []
var _light_pos: Array[Vector2] = []
var _light_next: int = 0
var _pine_cols: int = 0
var _pine_rows: int = 0


func _ready() -> void:
	_build_environment()
	_build_camera()
	_build_sun()
	_build_bakes()
	_build_terrain()
	_build_mist()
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
	_mist.position = Vector3(450.0, 110.0, -(s + mid))
	for i: int in range(_lights.size()):
		if _lights[i].visible:
			_lights[i].position = _to_world(_light_pos[i], LIGHT_HEIGHT)


## 在战场坐标 play_pos 的下方点一盏会自己熄灭的灯（爆炸、命中用）。
func flash_light(play_pos: Vector2, color: Color, radius: float, energy: float, seconds: float) -> void:
	if _lights.is_empty():
		return
	var i: int = _light_next
	_light_next = (_light_next + 1) % _lights.size()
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


## 战场坐标 → 世界坐标。
func _to_world(play_pos: Vector2, height: float) -> Vector3:
	return Vector3(play_pos.x, height, -(clampf(scroll, 0.0, MAX_SCROLL) + 1200.0 - play_pos.y))


func _paper_tone() -> Color:
	var a := Color.html("#92b3ac").srgb_to_linear()
	var b := Color.html("#f4cd8e").srgb_to_linear()
	return a.lerp(b, dawn)


func _build_environment() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = _paper_tone().linear_to_srgb()
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.37, 0.56, 0.60).linear_to_srgb()
	env.ambient_light_energy = 1.0
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.0
	env.volumetric_fog_albedo = Color(1, 1, 1)
	env.volumetric_fog_emission = Color(0, 0, 0)
	env.volumetric_fog_anisotropy = 0.25
	env.volumetric_fog_length = 1750.0
	env.volumetric_fog_detail_spread = 0.5
	env.volumetric_fog_gi_inject = 0.0
	env.volumetric_fog_ambient_inject = 1.0
	env.volumetric_fog_sky_affect = 0.0
	env.volumetric_fog_temporal_reprojection_enabled = true
	env.volumetric_fog_temporal_reprojection_amount = 0.9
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
	_sun.shadow_enabled = true
	_sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	_sun.directional_shadow_max_distance = 1900.0
	_sun.shadow_bias = 0.6
	_sun.shadow_normal_bias = 3.0
	_sun.shadow_blur = 1.6
	_sun.light_angular_distance = 1.2
	_sun.light_volumetric_fog_energy = 2.2
	add_child(_sun)


func _make_bake(vp_name: String, size: Vector2i, shader: Shader) -> SubViewport:
	var vp := SubViewport.new()
	vp.name = vp_name
	vp.size = size
	vp.disable_3d = true
	vp.use_hdr_2d = true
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
	_terrain_mat.set_shader_parameter("sun_dir", SUN_DIR.normalized())
	_terrain = MeshInstance3D.new()
	_terrain.name = "Terrain"
	_terrain.mesh = plane
	_terrain.material_override = _terrain_mat
	_terrain.custom_aabb = AABB(Vector3(-HM_W * 0.5, -20.0, -length * 0.5), Vector3(HM_W, 900.0, length))
	_terrain.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	add_child(_terrain)


func _build_mist() -> void:
	_mist_mat = ShaderMaterial.new()
	_mist_mat.shader = MIST_SHADER
	_mist_mat.set_shader_parameter("fog_amount", fog_amount)
	_mist_mat.set_shader_parameter("tint", _paper_tone())
	_mist = FogVolume.new()
	_mist.name = "Mist"
	_mist.shape = RenderingServer.FOG_VOLUME_SHAPE_BOX
	_mist.size = Vector3(1400.0, 260.0, 1900.0)
	_mist.material = _mist_mat
	add_child(_mist)


func _build_lights() -> void:
	for i: int in range(LIGHT_POOL):
		var l := OmniLight3D.new()
		l.name = "Flash%d" % i
		l.visible = false
		l.shadow_enabled = false
		l.omni_attenuation = 1.3
		l.light_volumetric_fog_energy = 2.0
		add_child(l)
		_lights.append(l)
		_light_pos.append(Vector2.ZERO)


## 读回松树落点，按行分块生成批量实例。无显卡（--headless 检查）时读不到图，直接跳过。
func _place_pines() -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var tex: ViewportTexture = _pine_vp.get_texture()
	var img: Image = tex.get_image() if tex != null else null
	if img == null or img.is_empty():
		return
	var mesh: ArrayMesh = PineMesh.build()
	_pine_mat = ShaderMaterial.new()
	_pine_mat.shader = PINE_SHADER
	var rng := RandomNumberGenerator.new()
	rng.seed = 20261223
	var row: int = 0
	var total: int = 0
	while row < _pine_rows:
		var xforms: Array[Transform3D] = []
		var rnds: PackedFloat32Array = PackedFloat32Array()
		for j: int in range(row, mini(row + PINE_CHUNK_ROWS, _pine_rows)):
			for i: int in range(_pine_cols):
				var c: Color = img.get_pixel(i, j)
				if c.a < 1.0:
					continue
				var x: float = HM_X0 + (float(i) + 0.5) * PINE_CELL + c.r
				var y: float = HM_Y0 + (float(j) + 0.5) * PINE_CELL + c.g
				var basis := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * c.a)
				xforms.append(Transform3D(basis, Vector3(x, c.b, -y)))
				rnds.append(rng.randf())
		if not xforms.is_empty():
			var mm := MultiMesh.new()
			mm.transform_format = MultiMesh.TRANSFORM_3D
			mm.use_custom_data = true
			mm.mesh = mesh
			mm.instance_count = xforms.size()
			for k: int in range(xforms.size()):
				mm.set_instance_transform(k, xforms[k])
				mm.set_instance_custom_data(k, Color(rnds[k], 0.0, 0.0, 0.0))
			var mmi := MultiMeshInstance3D.new()
			mmi.multimesh = mm
			mmi.material_override = _pine_mat
			mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
			_pines.add_child(mmi)
			total += xforms.size()
		row += PINE_CHUNK_ROWS
	print("[bg] pines=%d" % total)
