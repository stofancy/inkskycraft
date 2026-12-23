class_name FluidSim
extends Node2D

## 原生 GPU 墨流体模拟（移植自 src/gl/fluid.ts）
## - Forward+ (Vulkan / D3D12 / Metal): 使用 RenderingDevice GLSL 450 Compute Shader
##   每帧单次计算管线完成 Splat -> Curl -> Vorticity -> Divergence -> 12 次 Jacobi 压力求解
##   -> GradientSub -> Velocity Advect -> Dual Dye (Ink + HDR Glow) Advect，并直连 Texture2DRD。
## - Headless / Compatibility: 自动降级为轻量 CPU 网格模拟，确保 CI 与无头验证零崩溃。

const PLAY_W := 900.0
const PLAY_H := 1200.0
const MAX_SPLATS := 128
const SPLAT_FLOATS := 16 # 4 x vec4 per splat

@export var quality: String = "ultra" # "high" | "ultra"

var sim_w := 192
var sim_h := 256
var dye_w := 384
var dye_h := 512
var pressure_iters := 12
var curl_k := 18.0
var drift_y := 42.0
var ink_decay := 0.34
var glow_decay := 2.1
var vel_damp := 0.65

var use_compute := false
var backend_label := "CPU Fallback"
var active_gpu_ms := 0.0
var is_sleeping := true

var _rd: RenderingDevice = null
var _vel_rids: Array[RID] = []
var _pres_rids: Array[RID] = []
var _ink_rids: Array[RID] = []
var _glow_rids: Array[RID] = []
var _curl_rid: RID
var _div_rid: RID
var _splat_buf_rid: RID

var _sh_splat: RID
var _sh_curl: RID
var _sh_vort: RID
var _sh_div: RID
var _sh_pres: RID
var _sh_grad: RID
var _sh_adv_vel: RID
var _sh_adv_dye: RID

var _pl_splat: RID
var _pl_curl: RID
var _pl_vort: RID
var _pl_div: RID
var _pl_pres: RID
var _pl_grad: RID
var _pl_adv_vel: RID
var _pl_adv_dye: RID

var _vel_idx := 0
var _pres_idx := 0
var _ink_idx := 0
var _glow_idx := 0

var _ink_tex_rd: Texture2DRD
var _glow_tex_rd: Texture2DRD

# CPU fallback buffers (for headless / compatibility)
var _cpu_ink_img: Image
var _cpu_glow_img: Image
var _cpu_ink_tex: ImageTexture
var _cpu_glow_tex: ImageTexture
var _cpu_w := 96
var _cpu_h := 128

var _splat_queue: PackedFloat32Array = PackedFloat32Array()
var _splat_count := 0
var _has_vel_splat := false
var _has_ink_splat := false
var _has_glow_splat := false
var _vel_energy := 0.0
var _ink_energy := 0.0
var _glow_energy := 0.0
var _clear_requested := false

var _display_rect: ColorRect
var _display_mat: ShaderMaterial


func _ready() -> void:
	_apply_quality_grid()
	_splat_queue.resize(MAX_SPLATS * SPLAT_FLOATS)

	_display_rect = ColorRect.new()
	_display_rect.name = "FluidComposite"
	_display_rect.position = Vector2.ZERO
	_display_rect.size = Vector2(PLAY_W, PLAY_H)
	_display_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_display_mat = ShaderMaterial.new()
	_display_mat.shader = load("res://shaders/fluid_composite.gdshader")
	_display_rect.material = _display_mat
	add_child(_display_rect)

	_rd = RenderingServer.get_rendering_device()
	if _rd != null and DisplayServer.get_name() != "headless":
		RenderingServer.call_on_render_thread(_init_compute)
		if use_compute:
			_ink_tex_rd = Texture2DRD.new()
			_glow_tex_rd = Texture2DRD.new()
			_ink_tex_rd.texture_rd_rid = _ink_rids[_ink_idx]
			_glow_tex_rd.texture_rd_rid = _glow_rids[_glow_idx]
			_display_mat.set_shader_parameter("u_ink_tex", _ink_tex_rd)
			_display_mat.set_shader_parameter("u_glow_tex", _glow_tex_rd)
			_display_mat.set_shader_parameter("u_texel", Vector2(1.0 / float(dye_w), 1.0 / float(dye_h)))
			backend_label = "Vulkan Compute (%dx%d / %dx%d)" % [sim_w, sim_h, dye_w, dye_h]
			return

	_init_cpu_fallback()


func _apply_quality_grid() -> void:
	if quality == "high":
		sim_w = 128
		sim_h = 171
		dye_w = 256
		dye_h = 341
		pressure_iters = 8
	else:
		sim_w = 192
		sim_h = 256
		dye_w = 384
		dye_h = 512
		pressure_iters = 12


func set_quality_mode(new_quality: String) -> void:
	if new_quality == quality:
		return
	quality = new_quality
	if use_compute:
		pressure_iters = 8 if quality == "high" else 12
		backend_label = "Vulkan Compute (%dx%d / %dx%d, %d iters)" % [sim_w, sim_h, dye_w, dye_h, pressure_iters]


func clear() -> void:
	_splat_count = 0
	_vel_energy = 0.0
	_ink_energy = 0.0
	_glow_energy = 0.0
	is_sleeping = true
	_clear_requested = true
	if use_compute:
		RenderingServer.call_on_render_thread(_clear_compute_textures)
	elif _cpu_ink_img != null:
		_cpu_ink_img.fill(Color(0, 0, 0, 0))
		_cpu_glow_img.fill(Color(0, 0, 0, 0))
		_cpu_ink_tex.update(_cpu_ink_img)
		_cpu_glow_tex.update(_cpu_glow_img)


func splat(
	pos: Vector2,
	radius: float,
	vel: Vector2 = Vector2.ZERO,
	radial: bool = false,
	ink: Color = Color(0, 0, 0, 0),
	glow: Color = Color(0, 0, 0, 0)
) -> void:
	if _splat_count >= MAX_SPLATS:
		return
	var base := _splat_count * SPLAT_FLOATS
	_splat_queue[base + 0] = pos.x / PLAY_W
	_splat_queue[base + 1] = pos.y / PLAY_H
	_splat_queue[base + 2] = maxf(radius, 4.0) / PLAY_W
	_splat_queue[base + 3] = 1.0 if radial else 0.0
	_splat_queue[base + 4] = vel.x
	_splat_queue[base + 5] = vel.y
	_splat_queue[base + 6] = 0.0
	_splat_queue[base + 7] = 0.0
	_splat_queue[base + 8] = ink.r
	_splat_queue[base + 9] = ink.g
	_splat_queue[base + 10] = ink.b
	_splat_queue[base + 11] = ink.a
	_splat_queue[base + 12] = glow.r
	_splat_queue[base + 13] = glow.g
	_splat_queue[base + 14] = glow.b
	_splat_queue[base + 15] = glow.a
	_splat_count += 1

	var vmag := vel.length()
	if vmag > 0.5:
		_has_vel_splat = true
		_vel_energy = maxf(_vel_energy, clampf(vmag / 300.0, 0.25, 2.0))
	if ink.a > 0.002:
		_has_ink_splat = true
		_ink_energy = maxf(_ink_energy, clampf(ink.a * 2.0, 0.4, 2.5))
	if maxf(glow.r, maxf(glow.g, glow.b)) > 0.002:
		_has_glow_splat = true
		_glow_energy = maxf(_glow_energy, 1.5)


func step(dt: float) -> void:
	if _exiting or dt <= 0.0:
		return
	var clamped_dt := minf(dt, 0.033)
	if _splat_count == 0 and _vel_energy <= 0.002 and _ink_energy <= 0.002 and _glow_energy <= 0.002:
		is_sleeping = true
		active_gpu_ms = 0.0
		return

	is_sleeping = false
	var t0 := Time.get_ticks_usec()

	if use_compute:
		var count := _splat_count
		var bytes := _splat_queue.slice(0, maxi(1, count) * SPLAT_FLOATS).to_byte_array()
		var do_vel := _has_vel_splat or _vel_energy > 0.002
		var do_ink := _has_ink_splat or _ink_energy > 0.002
		var do_glow := _has_glow_splat or _glow_energy > 0.002
		RenderingServer.call_on_render_thread(
			_step_compute.bind(clamped_dt, count, bytes, do_vel, do_ink, do_glow)
		)
		_ink_tex_rd.texture_rd_rid = _ink_rids[_ink_idx]
		_glow_tex_rd.texture_rd_rid = _glow_rids[_glow_idx]
	else:
		_step_cpu_fallback(clamped_dt)

	_vel_energy *= exp(-vel_damp * clamped_dt)
	_ink_energy *= exp(-ink_decay * clamped_dt)
	_glow_energy *= exp(-glow_decay * clamped_dt)
	if _vel_energy < 0.002:
		_vel_energy = 0.0
	if _ink_energy < 0.002:
		_ink_energy = 0.0
	if _glow_energy < 0.002:
		_glow_energy = 0.0

	_splat_count = 0
	_has_vel_splat = false
	_has_ink_splat = false
	_has_glow_splat = false
	active_gpu_ms = float(Time.get_ticks_usec() - t0) / 1000.0


# ------------------------------------------------------------------ CPU Fallback (Headless / GL3)

func _init_cpu_fallback() -> void:
	use_compute = false
	backend_label = "CPU Grid (%dx%d)" % [_cpu_w, _cpu_h]
	_cpu_ink_img = Image.create(_cpu_w, _cpu_h, false, Image.FORMAT_RGBA8)
	_cpu_glow_img = Image.create(_cpu_w, _cpu_h, false, Image.FORMAT_RGBA8)
	_cpu_ink_img.fill(Color(0, 0, 0, 0))
	_cpu_glow_img.fill(Color(0, 0, 0, 0))
	_cpu_ink_tex = ImageTexture.create_from_image(_cpu_ink_img)
	_cpu_glow_tex = ImageTexture.create_from_image(_cpu_glow_img)
	_display_mat.set_shader_parameter("u_ink_tex", _cpu_ink_tex)
	_display_mat.set_shader_parameter("u_glow_tex", _cpu_glow_tex)
	_display_mat.set_shader_parameter("u_texel", Vector2(1.0 / float(_cpu_w), 1.0 / float(_cpu_h)))


func _step_cpu_fallback(dt: float) -> void:
	# Apply splats directly to low-res fallback textures and fade smoothly
	var ink_fade := exp(-ink_decay * 1.4 * dt)
	var glow_fade := exp(-glow_decay * 1.6 * dt)
	for y in range(_cpu_h):
		for x in range(_cpu_w):
			var c := _cpu_ink_img.get_pixel(x, y)
			if c.a > 0.004:
				_cpu_ink_img.set_pixel(x, y, Color(c.r * ink_fade, c.g * ink_fade, c.b * ink_fade, c.a * ink_fade))
			var g := _cpu_glow_img.get_pixel(x, y)
			if g.r > 0.004 or g.g > 0.004 or g.b > 0.004:
				_cpu_glow_img.set_pixel(x, y, Color(g.r * glow_fade, g.g * glow_fade, g.b * glow_fade, g.a * glow_fade))

	for i in range(_splat_count):
		var base := i * SPLAT_FLOATS
		var cx := int(_splat_queue[base + 0] * float(_cpu_w))
		var cy := int(_splat_queue[base + 1] * float(_cpu_h))
		var rad := maxi(2, int(_splat_queue[base + 2] * float(_cpu_w) * 1.6))
		var ink := Color(_splat_queue[base + 8], _splat_queue[base + 9], _splat_queue[base + 10], _splat_queue[base + 11])
		var glow := Color(_splat_queue[base + 12], _splat_queue[base + 13], _splat_queue[base + 14], 1.0)
		var r2 := float(rad * rad)
		for dy in range(-rad, rad + 1):
			var py := cy + dy
			if py < 0 or py >= _cpu_h:
				continue
			for dx in range(-rad, rad + 1):
				var px := cx + dx
				if px < 0 or px >= _cpu_w:
					continue
				var w := exp(-float(dx * dx + dy * dy) / maxf(r2 * 0.45, 1.0))
				if w < 0.05:
					continue
				if ink.a > 0.005:
					var old := _cpu_ink_img.get_pixel(px, py)
					var na := clampf(old.a + ink.a * w, 0.0, 1.0)
					_cpu_ink_img.set_pixel(px, py, Color(clampf(old.r + ink.r * w, 0.0, 1.0), clampf(old.g + ink.g * w, 0.0, 1.0), clampf(old.b + ink.b * w, 0.0, 1.0), na))
				if glow.r + glow.g + glow.b > 0.01:
					var oldg := _cpu_glow_img.get_pixel(px, py)
					_cpu_glow_img.set_pixel(px, py, Color(clampf(oldg.r + glow.r * w, 0.0, 1.0), clampf(oldg.g + glow.g * w, 0.0, 1.0), clampf(oldg.b + glow.b * w, 0.0, 1.0), 1.0))

	_cpu_ink_tex.update(_cpu_ink_img)
	_cpu_glow_tex.update(_cpu_glow_img)


# ------------------------------------------------------------------ Vulkan RenderingDevice Compute

func _make_storage_tex(w: int, h: int) -> RID:
	var fmt := RDTextureFormat.new()
	fmt.width = w
	fmt.height = h
	fmt.format = RenderingDevice.DATA_FORMAT_R16G16B16A16_SFLOAT
	fmt.texture_type = RenderingDevice.TEXTURE_TYPE_2D
	fmt.usage_bits = (
		RenderingDevice.TEXTURE_USAGE_SAMPLING_BIT
		| RenderingDevice.TEXTURE_USAGE_STORAGE_BIT
		| RenderingDevice.TEXTURE_USAGE_CAN_UPDATE_BIT
		| RenderingDevice.TEXTURE_USAGE_CAN_COPY_TO_BIT
	)
	var view := RDTextureView.new()
	var rid := _rd.texture_create(fmt, view, [])
	_rd.texture_clear(rid, Color(0, 0, 0, 0), 0, 1, 0, 1)
	return rid


func _compile_compute(label: String, glsl: String) -> RID:
	var src := RDShaderSource.new()
	src.set_stage_source(RenderingDevice.SHADER_STAGE_COMPUTE, glsl)
	var spirv := _rd.shader_compile_spirv_from_source(src)
	if not spirv.compile_error_compute.is_empty():
		push_error("[FluidSim] compute shader '%s' failed:\n%s" % [label, spirv.compile_error_compute])
		return RID()
	return _rd.shader_create_from_spirv(spirv)


func _init_compute() -> void:
	_vel_rids = [_make_storage_tex(sim_w, sim_h), _make_storage_tex(sim_w, sim_h)]
	_pres_rids = [_make_storage_tex(sim_w, sim_h), _make_storage_tex(sim_w, sim_h)]
	_ink_rids = [_make_storage_tex(dye_w, dye_h), _make_storage_tex(dye_w, dye_h)]
	_glow_rids = [_make_storage_tex(dye_w, dye_h), _make_storage_tex(dye_w, dye_h)]
	_curl_rid = _make_storage_tex(sim_w, sim_h)
	_div_rid = _make_storage_tex(sim_w, sim_h)

	var empty_splats := PackedFloat32Array()
	empty_splats.resize(MAX_SPLATS * SPLAT_FLOATS)
	_splat_buf_rid = _rd.storage_buffer_create(empty_splats.size() * 4, empty_splats.to_byte_array())

	_sh_splat = _compile_compute("splat", _glsl_splat())
	_sh_curl = _compile_compute("curl", _glsl_curl())
	_sh_vort = _compile_compute("vort", _glsl_vort())
	_sh_div = _compile_compute("div", _glsl_div())
	_sh_pres = _compile_compute("pres", _glsl_pres())
	_sh_grad = _compile_compute("grad", _glsl_grad())
	_sh_adv_vel = _compile_compute("adv_vel", _glsl_advect_vel())
	_sh_adv_dye = _compile_compute("adv_dye", _glsl_advect_dye())

	if not (_sh_splat.is_valid() and _sh_curl.is_valid() and _sh_vort.is_valid()
		and _sh_div.is_valid() and _sh_pres.is_valid() and _sh_grad.is_valid()
		and _sh_adv_vel.is_valid() and _sh_adv_dye.is_valid()):
		push_warning("[FluidSim] Compute shader compilation incomplete; falling back to CPU grid.")
		use_compute = false
		return

	_pl_splat = _rd.compute_pipeline_create(_sh_splat)
	_pl_curl = _rd.compute_pipeline_create(_sh_curl)
	_pl_vort = _rd.compute_pipeline_create(_sh_vort)
	_pl_div = _rd.compute_pipeline_create(_sh_div)
	_pl_pres = _rd.compute_pipeline_create(_sh_pres)
	_pl_grad = _rd.compute_pipeline_create(_sh_grad)
	_pl_adv_vel = _rd.compute_pipeline_create(_sh_adv_vel)
	_pl_adv_dye = _rd.compute_pipeline_create(_sh_adv_dye)
	use_compute = true


func _clear_compute_textures() -> void:
	if not use_compute:
		return
	for rid in _vel_rids + _pres_rids + _ink_rids + _glow_rids + [_curl_rid, _div_rid]:
		if rid.is_valid():
			_rd.texture_clear(rid, Color(0, 0, 0, 0), 0, 1, 0, 1)


func _img_uniform(binding: int, rid: RID) -> RDUniform:
	var u := RDUniform.new()
	u.uniform_type = RenderingDevice.UNIFORM_TYPE_IMAGE
	u.binding = binding
	u.add_id(rid)
	return u


func _ssbo_uniform(binding: int, rid: RID) -> RDUniform:
	var u := RDUniform.new()
	u.uniform_type = RenderingDevice.UNIFORM_TYPE_STORAGE_BUFFER
	u.binding = binding
	u.add_id(rid)
	return u


func _push_floats(vals: Array[float]) -> PackedByteArray:
	var p := PackedFloat32Array()
	p.resize(8) # 32 bytes aligned
	for i in range(mini(vals.size(), 8)):
		p[i] = vals[i]
	return p.to_byte_array()


func _dispatch(cl: int, pipeline: RID, shader: RID, uniforms: Array[RDUniform], pc: PackedByteArray, w: int, h: int, temp_sets: Array[RID]) -> void:
	var uset := _rd.uniform_set_create(uniforms, shader, 0)
	temp_sets.append(uset)
	_rd.compute_list_bind_compute_pipeline(cl, pipeline)
	_rd.compute_list_bind_uniform_set(cl, uset, 0)
	if not pc.is_empty():
		_rd.compute_list_set_push_constant(cl, pc, pc.size())
	_rd.compute_list_dispatch(cl, int(ceil(float(w) / 8.0)), int(ceil(float(h) / 8.0)), 1)
	_rd.compute_list_add_barrier(cl)


func _step_compute(dt: float, splat_count: int, splat_bytes: PackedByteArray, do_vel: bool, do_ink: bool, do_glow: bool) -> void:
	if splat_count > 0:
		_rd.buffer_update(_splat_buf_rid, 0, splat_bytes.size(), splat_bytes)

	var temp_sets: Array[RID] = []
	var cl := _rd.compute_list_begin()

	# 1. Splat velocity & dye
	if splat_count > 0:
		if do_vel:
			_dispatch(
				cl, _pl_splat, _sh_splat,
				[_img_uniform(0, _vel_rids[_vel_idx]), _img_uniform(1, _glow_rids[_glow_idx]), _ssbo_uniform(2, _splat_buf_rid)],
				_push_floats([float(sim_w), float(sim_h), float(splat_count), 0.0, PLAY_W, PLAY_H, 0.0, 0.0]),
				sim_w, sim_h, temp_sets
			)
		if do_ink or do_glow:
			_dispatch(
				cl, _pl_splat, _sh_splat,
				[_img_uniform(0, _ink_rids[_ink_idx]), _img_uniform(1, _glow_rids[_glow_idx]), _ssbo_uniform(2, _splat_buf_rid)],
				_push_floats([float(dye_w), float(dye_h), float(splat_count), 1.0, PLAY_W, PLAY_H, 0.0, 0.0]),
				dye_w, dye_h, temp_sets
			)

	# 2. Navier-Stokes velocity solve
	if do_vel:
		# Curl
		_dispatch(
			cl, _pl_curl, _sh_curl,
			[_img_uniform(0, _vel_rids[_vel_idx]), _img_uniform(1, _curl_rid)],
			_push_floats([float(sim_w), float(sim_h), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]),
			sim_w, sim_h, temp_sets
		)
		# Vorticity confinement -> write to next vel buffer
		var next_vel := 1 - _vel_idx
		_dispatch(
			cl, _pl_vort, _sh_vort,
			[_img_uniform(0, _vel_rids[_vel_idx]), _img_uniform(1, _curl_rid), _img_uniform(2, _vel_rids[next_vel])],
			_push_floats([float(sim_w), float(sim_h), curl_k, dt, 0.0, 0.0, 0.0, 0.0]),
			sim_w, sim_h, temp_sets
		)
		_vel_idx = next_vel

		# Divergence
		_dispatch(
			cl, _pl_div, _sh_div,
			[_img_uniform(0, _vel_rids[_vel_idx]), _img_uniform(1, _div_rid)],
			_push_floats([float(sim_w), float(sim_h), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]),
			sim_w, sim_h, temp_sets
		)

		# Jacobi pressure solver (N iterations in one GPU submission!)
		for _it in range(pressure_iters):
			var next_pres := 1 - _pres_idx
			_dispatch(
				cl, _pl_pres, _sh_pres,
				[_img_uniform(0, _pres_rids[_pres_idx]), _img_uniform(1, _div_rid), _img_uniform(2, _pres_rids[next_pres])],
				_push_floats([float(sim_w), float(sim_h), 0.85, 0.0, 0.0, 0.0, 0.0, 0.0]),
				sim_w, sim_h, temp_sets
			)
			_pres_idx = next_pres

		# Gradient subtraction (projection)
		next_vel = 1 - _vel_idx
		_dispatch(
			cl, _pl_grad, _sh_grad,
			[_img_uniform(0, _vel_rids[_vel_idx]), _img_uniform(1, _pres_rids[_pres_idx]), _img_uniform(2, _vel_rids[next_vel])],
			_push_floats([float(sim_w), float(sim_h), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]),
			sim_w, sim_h, temp_sets
		)
		_vel_idx = next_vel

		# Velocity self-advection + damping
		next_vel = 1 - _vel_idx
		_dispatch(
			cl, _pl_adv_vel, _sh_adv_vel,
			[_img_uniform(0, _vel_rids[_vel_idx]), _img_uniform(1, _vel_rids[next_vel])],
			_push_floats([float(sim_w), float(sim_h), dt, exp(-vel_damp * dt), PLAY_W, PLAY_H, 0.0, 0.0]),
			sim_w, sim_h, temp_sets
		)
		_vel_idx = next_vel

	# 3. Dual Dye Advection (Ink + HDR Glow simultaneously)
	if do_ink or do_glow:
		var next_ink := 1 - _ink_idx
		var next_glow := 1 - _glow_idx
		_dispatch(
			cl, _pl_adv_dye, _sh_adv_dye,
			[
				_img_uniform(0, _vel_rids[_vel_idx]),
				_img_uniform(1, _ink_rids[_ink_idx]),
				_img_uniform(2, _glow_rids[_glow_idx]),
				_img_uniform(3, _ink_rids[next_ink]),
				_img_uniform(4, _glow_rids[next_glow]),
			],
			_push_floats([
				float(dye_w), float(dye_h), dt,
				exp(-ink_decay * dt), exp(-glow_decay * dt),
				drift_y, PLAY_W, PLAY_H
			]),
			dye_w, dye_h, temp_sets
		)
		_ink_idx = next_ink
		_glow_idx = next_glow

	_rd.compute_list_end()
	for uset in temp_sets:
		if uset.is_valid():
			_rd.free_rid(uset)


var _exiting := false


func _exit_tree() -> void:
	_exiting = true
	if _ink_tex_rd != null:
		_ink_tex_rd.texture_rd_rid = RID()
	if _glow_tex_rd != null:
		_glow_tex_rd.texture_rd_rid = RID()
	if _display_mat != null:
		_display_mat.set_shader_parameter("u_ink_tex", null)
		_display_mat.set_shader_parameter("u_glow_tex", null)
	if use_compute and _rd != null:
		RenderingServer.call_on_render_thread(_cleanup_compute)


func _cleanup_compute() -> void:
	var all_rids: Array[RID] = []
	all_rids.append_array(_vel_rids)
	all_rids.append_array(_pres_rids)
	all_rids.append_array(_ink_rids)
	all_rids.append_array(_glow_rids)
	all_rids.append_array([
		_curl_rid, _div_rid, _splat_buf_rid,
		_pl_splat, _pl_curl, _pl_vort, _pl_div, _pl_pres, _pl_grad, _pl_adv_vel, _pl_adv_dye,
		_sh_splat, _sh_curl, _sh_vort, _sh_div, _sh_pres, _sh_grad, _sh_adv_vel, _sh_adv_dye,
	])
	for rid in all_rids:
		if rid.is_valid():
			_rd.free_rid(rid)
	use_compute = false


# ------------------------------------------------------------------ GLSL 450 Compute Shaders

func _glsl_splat() -> String:
	return """#version 450
layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;

layout(rgba16f, set = 0, binding = 0) uniform image2D u_target_a;
layout(rgba16f, set = 0, binding = 1) uniform image2D u_target_b;

struct Splat {
	vec4 pos_rad_mode; // xy = uv, z = radius_u, w = radial(1) or dir(0)
	vec4 vel;          // xy = velocity in world units/s
	vec4 ink;          // premultiplied rgb + alpha
	vec4 glow;         // hdr rgb
};

layout(std430, set = 0, binding = 2) readonly buffer SplatBuf {
	Splat splats[];
};

layout(push_constant, std430) uniform Params {
	float w;
	float h;
	float count;
	float mode; // 0 = vel, 1 = ink+glow
	float world_w;
	float world_h;
	float pad0;
	float pad1;
} p;

void main() {
	ivec2 id = ivec2(gl_GlobalInvocationID.xy);
	if (id.x >= int(p.w) || id.y >= int(p.h)) return;
	vec2 uv = (vec2(id) + 0.5) / vec2(p.w, p.h);
	float aspect = p.world_h / p.world_w;
	int n = int(p.count);

	if (p.mode < 0.5) {
		vec4 v = imageLoad(u_target_a, id);
		for (int i = 0; i < n; i++) {
			Splat s = splats[i];
			vec2 d = uv - s.pos_rad_mode.xy;
			d.y *= aspect;
			float r = max(s.pos_rad_mode.z, 0.002);
			float g = exp(-dot(d, d) / (r * r));
			if (g < 0.003) continue;
			vec2 add_v = s.pos_rad_mode.w > 0.5 ? normalize(d + vec2(1e-4)) * s.vel.x : s.vel.xy;
			v.xy += add_v * g;
		}
		imageStore(u_target_a, id, v);
	} else {
		vec4 ink = imageLoad(u_target_a, id);
		vec4 glow = imageLoad(u_target_b, id);
		for (int i = 0; i < n; i++) {
			Splat s = splats[i];
			vec2 d = uv - s.pos_rad_mode.xy;
			d.y *= aspect;
			float r = max(s.pos_rad_mode.z, 0.002);
			float g = exp(-dot(d, d) / (r * r));
			if (g < 0.003) continue;
			ink += s.ink * g;
			glow.rgb += s.glow.rgb * g;
		}
		if (ink.a > 1.0) ink /= ink.a;
		imageStore(u_target_a, id, ink);
		imageStore(u_target_b, id, glow);
	}
}
"""


func _glsl_curl() -> String:
	return """#version 450
layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;
layout(rgba16f, set = 0, binding = 0) readonly uniform image2D u_vel;
layout(rgba16f, set = 0, binding = 1) writeonly uniform image2D u_curl;
layout(push_constant, std430) uniform Params { float w; float h; float p0; float p1; float p2; float p3; float p4; float p5; } p;

void main() {
	ivec2 id = ivec2(gl_GlobalInvocationID.xy);
	ivec2 sz = ivec2(int(p.w), int(p.h));
	if (id.x >= sz.x || id.y >= sz.y) return;
	float L = imageLoad(u_vel, clamp(id + ivec2(-1, 0), ivec2(0), sz - 1)).y;
	float R = imageLoad(u_vel, clamp(id + ivec2(1, 0), ivec2(0), sz - 1)).y;
	float T = imageLoad(u_vel, clamp(id + ivec2(0, 1), ivec2(0), sz - 1)).x;
	float B = imageLoad(u_vel, clamp(id + ivec2(0, -1), ivec2(0), sz - 1)).x;
	imageStore(u_curl, id, vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0));
}
"""


func _glsl_vort() -> String:
	return """#version 450
layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;
layout(rgba16f, set = 0, binding = 0) readonly uniform image2D u_vel_in;
layout(rgba16f, set = 0, binding = 1) readonly uniform image2D u_curl;
layout(rgba16f, set = 0, binding = 2) writeonly uniform image2D u_vel_out;
layout(push_constant, std430) uniform Params { float w; float h; float curl_k; float dt; float p2; float p3; float p4; float p5; } p;

void main() {
	ivec2 id = ivec2(gl_GlobalInvocationID.xy);
	ivec2 sz = ivec2(int(p.w), int(p.h));
	if (id.x >= sz.x || id.y >= sz.y) return;
	float L = imageLoad(u_curl, clamp(id + ivec2(-1, 0), ivec2(0), sz - 1)).x;
	float R = imageLoad(u_curl, clamp(id + ivec2(1, 0), ivec2(0), sz - 1)).x;
	float T = imageLoad(u_curl, clamp(id + ivec2(0, 1), ivec2(0), sz - 1)).x;
	float B = imageLoad(u_curl, clamp(id + ivec2(0, -1), ivec2(0), sz - 1)).x;
	float C = imageLoad(u_curl, id).x;
	vec2 f = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
	f /= length(f) + 1e-4;
	f *= p.curl_k * C;
	vec2 v = imageLoad(u_vel_in, id).xy + f * p.dt;
	imageStore(u_vel_out, id, vec4(clamp(v, vec2(-1800.0), vec2(1800.0)), 0.0, 0.0));
}
"""


func _glsl_div() -> String:
	return """#version 450
layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;
layout(rgba16f, set = 0, binding = 0) readonly uniform image2D u_vel;
layout(rgba16f, set = 0, binding = 1) writeonly uniform image2D u_div;
layout(push_constant, std430) uniform Params { float w; float h; float p0; float p1; float p2; float p3; float p4; float p5; } p;

void main() {
	ivec2 id = ivec2(gl_GlobalInvocationID.xy);
	ivec2 sz = ivec2(int(p.w), int(p.h));
	if (id.x >= sz.x || id.y >= sz.y) return;
	float L = imageLoad(u_vel, clamp(id + ivec2(-1, 0), ivec2(0), sz - 1)).x;
	float R = imageLoad(u_vel, clamp(id + ivec2(1, 0), ivec2(0), sz - 1)).x;
	float T = imageLoad(u_vel, clamp(id + ivec2(0, 1), ivec2(0), sz - 1)).y;
	float B = imageLoad(u_vel, clamp(id + ivec2(0, -1), ivec2(0), sz - 1)).y;
	imageStore(u_div, id, vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0));
}
"""


func _glsl_pres() -> String:
	return """#version 450
layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;
layout(rgba16f, set = 0, binding = 0) readonly uniform image2D u_pres_in;
layout(rgba16f, set = 0, binding = 1) readonly uniform image2D u_div;
layout(rgba16f, set = 0, binding = 2) writeonly uniform image2D u_pres_out;
layout(push_constant, std430) uniform Params { float w; float h; float damp; float p1; float p2; float p3; float p4; float p5; } p;

void main() {
	ivec2 id = ivec2(gl_GlobalInvocationID.xy);
	ivec2 sz = ivec2(int(p.w), int(p.h));
	if (id.x >= sz.x || id.y >= sz.y) return;
	float L = imageLoad(u_pres_in, clamp(id + ivec2(-1, 0), ivec2(0), sz - 1)).x;
	float R = imageLoad(u_pres_in, clamp(id + ivec2(1, 0), ivec2(0), sz - 1)).x;
	float T = imageLoad(u_pres_in, clamp(id + ivec2(0, 1), ivec2(0), sz - 1)).x;
	float B = imageLoad(u_pres_in, clamp(id + ivec2(0, -1), ivec2(0), sz - 1)).x;
	float d = imageLoad(u_div, id).x;
	float np = (L + R + T + B - d) * 0.25 * p.damp;
	imageStore(u_pres_out, id, vec4(np, 0.0, 0.0, 1.0));
}
"""


func _glsl_grad() -> String:
	return """#version 450
layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;
layout(rgba16f, set = 0, binding = 0) readonly uniform image2D u_vel_in;
layout(rgba16f, set = 0, binding = 1) readonly uniform image2D u_pres;
layout(rgba16f, set = 0, binding = 2) writeonly uniform image2D u_vel_out;
layout(push_constant, std430) uniform Params { float w; float h; float p0; float p1; float p2; float p3; float p4; float p5; } p;

void main() {
	ivec2 id = ivec2(gl_GlobalInvocationID.xy);
	ivec2 sz = ivec2(int(p.w), int(p.h));
	if (id.x >= sz.x || id.y >= sz.y) return;
	float L = imageLoad(u_pres, clamp(id + ivec2(-1, 0), ivec2(0), sz - 1)).x;
	float R = imageLoad(u_pres, clamp(id + ivec2(1, 0), ivec2(0), sz - 1)).x;
	float T = imageLoad(u_pres, clamp(id + ivec2(0, 1), ivec2(0), sz - 1)).x;
	float B = imageLoad(u_pres, clamp(id + ivec2(0, -1), ivec2(0), sz - 1)).x;
	vec2 v = imageLoad(u_vel_in, id).xy - 0.5 * vec2(R - L, T - B);
	imageStore(u_vel_out, id, vec4(v, 0.0, 0.0));
}
"""


func _glsl_advect_vel() -> String:
	return """#version 450
layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;
layout(rgba16f, set = 0, binding = 0) readonly uniform image2D u_vel_in;
layout(rgba16f, set = 0, binding = 1) writeonly uniform image2D u_vel_out;
layout(push_constant, std430) uniform Params { float w; float h; float dt; float decay; float world_w; float world_h; float p4; float p5; } p;

vec4 sample_bilerp(ivec2 sz, vec2 pos) {
	vec2 clamped = clamp(pos, vec2(0.0), vec2(sz - 1));
	ivec2 p0 = ivec2(floor(clamped));
	ivec2 p1 = min(p0 + 1, sz - 1);
	vec2 f = fract(clamped);
	vec4 a = imageLoad(u_vel_in, p0);
	vec4 b = imageLoad(u_vel_in, ivec2(p1.x, p0.y));
	vec4 c = imageLoad(u_vel_in, ivec2(p0.x, p1.y));
	vec4 d = imageLoad(u_vel_in, p1);
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
	ivec2 id = ivec2(gl_GlobalInvocationID.xy);
	ivec2 sz = ivec2(int(p.w), int(p.h));
	if (id.x >= sz.x || id.y >= sz.y) return;
	vec2 vel = imageLoad(u_vel_in, id).xy;
	vec2 back = vec2(id) - p.dt * vel / vec2(p.world_w, p.world_h) * vec2(sz);
	vec4 res = sample_bilerp(sz, back) * p.decay;
	imageStore(u_vel_out, id, res);
}
"""


func _glsl_advect_dye() -> String:
	return """#version 450
layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;
layout(rgba16f, set = 0, binding = 0) readonly uniform image2D u_vel;
layout(rgba16f, set = 0, binding = 1) readonly uniform image2D u_ink_in;
layout(rgba16f, set = 0, binding = 2) readonly uniform image2D u_glow_in;
layout(rgba16f, set = 0, binding = 3) writeonly uniform image2D u_ink_out;
layout(rgba16f, set = 0, binding = 4) writeonly uniform image2D u_glow_out;
layout(push_constant, std430) uniform Params {
	float w;
	float h;
	float dt;
	float ink_decay;
	float glow_decay;
	float drift_y;
	float world_w;
	float world_h;
} p;

vec4 bilerp_ink(ivec2 sz, vec2 pos) {
	vec2 c = clamp(pos, vec2(0.0), vec2(sz - 1));
	ivec2 p0 = ivec2(floor(c));
	ivec2 p1 = min(p0 + 1, sz - 1);
	vec2 f = fract(c);
	return mix(
		mix(imageLoad(u_ink_in, p0), imageLoad(u_ink_in, ivec2(p1.x, p0.y)), f.x),
		mix(imageLoad(u_ink_in, ivec2(p0.x, p1.y)), imageLoad(u_ink_in, p1), f.x),
		f.y
	);
}

vec4 bilerp_glow(ivec2 sz, vec2 pos) {
	vec2 c = clamp(pos, vec2(0.0), vec2(sz - 1));
	ivec2 p0 = ivec2(floor(c));
	ivec2 p1 = min(p0 + 1, sz - 1);
	vec2 f = fract(c);
	return mix(
		mix(imageLoad(u_glow_in, p0), imageLoad(u_glow_in, ivec2(p1.x, p0.y)), f.x),
		mix(imageLoad(u_glow_in, ivec2(p0.x, p1.y)), imageLoad(u_glow_in, p1), f.x),
		f.y
	);
}

vec2 bilerp_vel(ivec2 vsz, vec2 uv) {
	vec2 c = clamp(uv * vec2(vsz) - 0.5, vec2(0.0), vec2(vsz - 1));
	ivec2 p0 = ivec2(floor(c));
	ivec2 p1 = min(p0 + 1, vsz - 1);
	vec2 f = fract(c);
	return mix(
		mix(imageLoad(u_vel, p0).xy, imageLoad(u_vel, ivec2(p1.x, p0.y)).xy, f.x),
		mix(imageLoad(u_vel, ivec2(p0.x, p1.y)).xy, imageLoad(u_vel, p1).xy, f.x),
		f.y
	);
}

void main() {
	ivec2 id = ivec2(gl_GlobalInvocationID.xy);
	ivec2 sz = ivec2(int(p.w), int(p.h));
	if (id.x >= sz.x || id.y >= sz.y) return;
	vec2 uv = (vec2(id) + 0.5) / vec2(sz);
	ivec2 vsz = imageSize(u_vel);
	vec2 vel = bilerp_vel(vsz, uv) + vec2(0.0, p.drift_y);
	vec2 back = vec2(id) - p.dt * vel / vec2(p.world_w, p.world_h) * vec2(sz);
	vec4 ink = bilerp_ink(sz, back) * p.ink_decay;
	if (ink.a > 1.0) ink /= ink.a;
	vec4 glow = bilerp_glow(sz, back) * p.glow_decay;
	imageStore(u_ink_out, id, ink);
	imageStore(u_glow_out, id, glow);
}
"""
