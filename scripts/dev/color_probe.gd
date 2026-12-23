extends Node2D
## 开发用实验：在开着二维 HDR 的画布上，各种途径传进着色器的 0.5 最后落到屏幕上是多少。
## 用来确认实例颜色、顶点颜色、自定义数据有没有被引擎做 sRGB→线性 的转换。

const SHADER_COLOR := "shader_type canvas_item;\nrender_mode unshaded, blend_disabled;\nvoid fragment() { COLOR = vec4(COLOR.rgb, 1.0); }\n"
const SHADER_CONST := "shader_type canvas_item;\nrender_mode unshaded, blend_disabled;\nvoid fragment() { COLOR = vec4(vec3(0.5), 1.0); }\n"
const SHADER_ICUSTOM := "shader_type canvas_item;\nrender_mode unshaded, blend_disabled;\nvarying vec4 c;\nvoid vertex() { c = INSTANCE_CUSTOM; }\nvoid fragment() { COLOR = vec4(c.rgb, 1.0); }\n"
const SHADER_CUSTOM0 := "shader_type canvas_item;\nrender_mode unshaded, blend_disabled;\nvarying vec4 c;\nvoid vertex() { c = CUSTOM0; }\nvoid fragment() { COLOR = vec4(c.rgb, 1.0); }\n"
const SHADER_VCOLOR := "shader_type canvas_item;\nrender_mode unshaded, blend_disabled;\nvarying vec4 c;\nvoid vertex() { c = COLOR; }\nvoid fragment() { COLOR = vec4(c.rgb, 1.0); }\n"
const SHADER_UNIFORM := "shader_type canvas_item;\nrender_mode unshaded, blend_disabled;\nuniform vec4 tint : source_color = vec4(0.5,0.5,0.5,1.0);\nuniform vec4 raw = vec4(0.5,0.5,0.5,1.0);\ninstance uniform vec4 inst = vec4(0.5,0.5,0.5,1.0);\nuniform int which = 0;\nvoid fragment() { COLOR = vec4(which == 0 ? tint.rgb : (which == 1 ? raw.rgb : inst.rgb), 1.0); }\n"

var _spots: Array = []
var _frames: int = 0


func _mat(code: String) -> ShaderMaterial:
	var sh := Shader.new()
	sh.code = code
	var m := ShaderMaterial.new()
	m.shader = sh
	return m


func _quad(sz: float) -> ArrayMesh:
	var arr: Array = []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = PackedVector2Array([Vector2(-sz, -sz), Vector2(sz, -sz), Vector2(sz, sz), Vector2(-sz, sz)])
	arr[Mesh.ARRAY_TEX_UV] = PackedVector2Array([Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)])
	arr[Mesh.ARRAY_COLOR] = PackedColorArray([Color(0.5, 0.5, 0.5), Color(0.5, 0.5, 0.5), Color(0.5, 0.5, 0.5), Color(0.5, 0.5, 0.5)])
	arr[Mesh.ARRAY_CUSTOM0] = PackedFloat32Array([0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1])
	arr[Mesh.ARRAY_INDEX] = PackedInt32Array([0, 1, 2, 0, 2, 3])
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr, [], {}, Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT)
	return mesh


func _ready() -> void:
	z_index = 200
	var names: Array = ["const", "mm_color", "mm_custom", "mesh_vcolor(frag COLOR)", "mesh_vcolor(vertex COLOR)", "mesh_custom0", "modulate", "uniform source_color", "uniform raw", "instance uniform", "mm_color_hdr(2.0)"]
	for i: int in range(names.size()):
		var p := Vector2(120.0 + 60.0 * i, 400.0)
		_spots.append([names[i], p])
		match i:
			0:
				var n := MeshInstance2D.new(); n.mesh = _quad(20.0); n.material = _mat(SHADER_CONST); n.position = p; add_child(n)
			1, 2, 10:
				var mm := MultiMesh.new()
				mm.transform_format = MultiMesh.TRANSFORM_2D
				mm.use_colors = true
				mm.use_custom_data = true
				mm.mesh = _quad(20.0)
				mm.instance_count = 1
				mm.set_instance_transform_2d(0, Transform2D(0.0, p))
				var v: float = 2.0 if i == 10 else 0.5
				mm.set_instance_color(0, Color(v, v, v, 1.0) if i != 2 else Color.WHITE)
				mm.set_instance_custom_data(0, Color(0.5, 0.5, 0.5, 1.0))
				var n2 := MultiMeshInstance2D.new(); n2.multimesh = mm; n2.material = _mat(SHADER_ICUSTOM if i == 2 else SHADER_COLOR); add_child(n2)
			3, 4, 5:
				var n3 := MeshInstance2D.new(); n3.mesh = _quad(20.0)
				n3.material = _mat(SHADER_COLOR if i == 3 else (SHADER_VCOLOR if i == 4 else SHADER_CUSTOM0)); n3.position = p; add_child(n3)
			6:
				var n4 := MeshInstance2D.new(); n4.mesh = _quad(20.0)
				var arr: Array = n4.mesh.surface_get_arrays(0)
				n4.material = _mat(SHADER_COLOR); n4.position = p; n4.modulate = Color(0.5, 0.5, 0.5); add_child(n4)
				# 顶点色保持 0.5，再乘 modulate 0.5
			7, 8, 9:
				var n5 := MeshInstance2D.new(); n5.mesh = _quad(20.0)
				var m: ShaderMaterial = _mat(SHADER_UNIFORM)
				m.set_shader_parameter(&"which", i - 7)
				n5.material = m; n5.position = p; add_child(n5)


func _process(_delta: float) -> void:
	_frames += 1
	if _frames != 30:
		return
	await RenderingServer.frame_post_draw
	var vp: Viewport = get_viewport()
	var img: Image = vp.get_texture().get_image()
	var xf: Transform2D = vp.get_final_transform() * get_global_transform_with_canvas()
	for s: Array in _spots:
		var wp: Vector2 = xf * (s[1] as Vector2)
		var c: Color = img.get_pixel(int(wp.x), int(wp.y))
		print("[capture] probe %-28s = %.4f %.4f %.4f  (format %d)" % [s[0], c.r, c.g, c.b, img.get_format()])
