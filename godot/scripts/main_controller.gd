extends Control

## 《墨空》Godot 4 垂直切片桌面外壳与自动化验收入口
## - 1440x900 原生窗口：居中 900x1200 HDR 2D 战场视口 + 后处理着色器 + 两侧宣纸水墨信息翼
## - 支持 CLI 自动化参数：
##   --slice-test             无头确定性玩法回归（横斩双炮、画桥、接球回击、失足拉绳、供墨盘、4px遮罩）
##   --screenshot=<path.png>  运行实拍脚本并在指定阶段截取真实渲染帧

const PLAY_W := 900.0
const PLAY_H := 1200.0

var play_vp: SubViewport
var play_display: TextureRect
var post_mat: ShaderMaterial
var bg_rect: ColorRect
var fluid: FluidSim
var audio: AudioDirector
var slice: Stage1Slice

# HUD elements
var left_phase_lbl: Label
var left_ctrl_lbl: Label
var right_score_lbl: Label
var right_stats_lbl: Label
var right_ink_bar: ProgressBar
var right_perf_panel: PanelContainer
var right_perf_lbl: Label
var boss_bar_box: VBoxContainer
var boss_name_lbl: Label
var boss_hp_bar: ProgressBar
var hint_lbl: Label
var subtitle_panel: PanelContainer
var subtitle_lbl: Label
var banner_lbl: Label
var overlay_panel: PanelContainer
var overlay_title: Label
var overlay_body: Label
var overlay_btn: Button

var _show_perf := true
var _pointer_down := false
var _shot_path := ""
var _shot_phase := 2
var _shot_frames := 0
var _shot_mode := false
var _shot_saved := false


func _ready() -> void:
	set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	_build_scene_graph()

	var args := OS.get_cmdline_user_args()
	for a in args:
		if a == "--slice-test":
			call_deferred("_run_headless_regression")
			return
		elif a.begins_with("--screenshot="):
			_shot_path = a.substr("--screenshot=".length())
			_shot_mode = true
		elif a.begins_with("--phase="):
			_shot_phase = clampi(int(a.substr("--phase=".length())), 1, 3)

	if _shot_mode:
		call_deferred("_start_screenshot_capture")


func _build_scene_graph() -> void:
	# Outer dark ink backdrop with real Stage 1 panorama subtly framed behind the playfield
	var outer_bg := ColorRect.new()
	outer_bg.color = Color(0.055, 0.052, 0.050, 1.0)
	outer_bg.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	add_child(outer_bg)

	var pano_path := "res://assets/panoramas/stage1-dawn.webp"
	var pano_tex: Texture2D = null
	if ResourceLoader.exists(pano_path):
		pano_tex = load(pano_path)
	else:
		var abs_p := ProjectSettings.globalize_path(pano_path)
		if FileAccess.file_exists(abs_p):
			var im := Image.load_from_file(abs_p)
			if im != null and not im.is_empty():
				pano_tex = ImageTexture.create_from_image(im)
	if pano_tex != null:
		var pano := TextureRect.new()
		pano.texture = pano_tex
		pano.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		pano.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
		pano.modulate = Color(0.28, 0.27, 0.25, 0.65)
		pano.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
		add_child(pano)

	audio = AudioDirector.new()
	audio.name = "AudioDirector"
	add_child(audio)

	# HDR 2D 900x1200 SubViewport for exact logical coordinate parity with original Inksky
	play_vp = SubViewport.new()
	play_vp.name = "PlayfieldViewport"
	play_vp.size = Vector2i(int(PLAY_W), int(PLAY_H))
	play_vp.use_hdr_2d = true
	play_vp.transparent_bg = false
	play_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(play_vp)

	# 1. Procedural Stage 1 Ink Mountain Valley shader backdrop
	bg_rect = ColorRect.new()
	bg_rect.size = Vector2(PLAY_W, PLAY_H)
	var bg_mat := ShaderMaterial.new()
	bg_mat.shader = load("res://shaders/stage1_mountain.gdshader")
	bg_rect.material = bg_mat
	play_vp.add_child(bg_rect)

	# 2. Native GPU Compute Shader Ink Fluid layer
	fluid = FluidSim.new()
	fluid.name = "FluidSim"
	play_vp.add_child(fluid)

	# 3. Act 1 Vertical Slice World (sprites, bridge, player, bullets, brush)
	slice = Stage1Slice.new()
	slice.name = "Stage1Slice"
	play_vp.add_child(slice)
	slice.setup(fluid, audio, bg_rect)
	slice.hud_updated.connect(_on_hud_updated)

	# Display the 900x1200 SubViewport centered inside 1440x900 with Post-Processing Shader
	play_display = TextureRect.new()
	play_display.name = "PlayfieldDisplay"
	play_display.texture = play_vp.get_texture()
	play_display.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	play_display.stretch_mode = TextureRect.STRETCH_SCALE
	post_mat = ShaderMaterial.new()
	post_mat.shader = load("res://shaders/post_process.gdshader")
	play_display.material = post_mat
	add_child(play_display)

	_build_hud()
	_layout_playfield()
	resized.connect(_layout_playfield)


func _make_ink_panel() -> PanelContainer:
	var p := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.07, 0.068, 0.065, 0.82)
	sb.border_color = Color(0.76, 0.62, 0.36, 0.45)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(6)
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	sb.content_margin_top = 12
	sb.content_margin_bottom = 12
	p.add_theme_stylebox_override("panel", sb)
	return p


func _build_hud() -> void:
	# Left Wing: Title seal, phase list, concise controls
	var left_box := VBoxContainer.new()
	left_box.name = "LeftWing"
	left_box.position = Vector2(20, 20)
	left_box.size = Vector2(330, 860)
	left_box.add_theme_constant_override("separation", 12)
	add_child(left_box)

	var title_card := _make_ink_panel()
	left_box.add_child(title_card)
	var tvb := VBoxContainer.new()
	title_card.add_child(tvb)
	var h1 := Label.new()
	h1.text = "墨 空  ·  INKSKY"
	h1.add_theme_font_size_override("font_size", 28)
	h1.add_theme_color_override("font_color", Color(0.96, 0.90, 0.78))
	tvb.add_child(h1)
	var sub := Label.new()
	sub.text = "Godot 4.8 原生引擎垂直切片"
	sub.add_theme_font_size_override("font_size", 14)
	sub.add_theme_color_override("font_color", Color(0.58, 0.85, 0.78))
	tvb.add_child(sub)

	var phase_card := _make_ink_panel()
	left_box.add_child(phase_card)
	left_phase_lbl = Label.new()
	left_phase_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	left_phase_lbl.add_theme_font_size_override("font_size", 15)
	left_phase_lbl.add_theme_color_override("font_color", Color(0.92, 0.86, 0.75))
	phase_card.add_child(left_phase_lbl)

	var ctrl_card := _make_ink_panel()
	left_box.add_child(ctrl_card)
	left_ctrl_lbl = Label.new()
	left_ctrl_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	left_ctrl_lbl.add_theme_font_size_override("font_size", 14)
	left_ctrl_lbl.add_theme_color_override("font_color", Color(0.84, 0.81, 0.74))
	left_ctrl_lbl.text = (
		"操作说明\n"
		+ "────────────────────\n"
		+ "WASD / 方向键  飞行\n"
		+ "左键拖画 / C   执笔 (0.25× 慢镜)\n"
		+ "Shift / LB     集中慢飞 & 三羽反击\n"
		+ "1 / 2 / 3 / V  火羽 / 光束 / 雷弧\n"
		+ "E              护身弹反\n"
		+ "X / K          三色泼墨 / 求助搭桥\n"
		+ "────────────────────\n"
		+ "F1 / F2 / F3   跳转切片三阶段\n"
		+ "F4 性能面板    F5 切换流体画质"
	)
	ctrl_card.add_child(left_ctrl_lbl)

	# Right Wing: Combat HUD + Native Engine Telemetry
	var right_box := VBoxContainer.new()
	right_box.name = "RightWing"
	right_box.anchor_left = 1.0
	right_box.anchor_right = 1.0
	right_box.offset_left = -350
	right_box.offset_top = 20
	right_box.offset_right = -20
	right_box.offset_bottom = 880
	right_box.add_theme_constant_override("separation", 12)
	add_child(right_box)

	var score_card := _make_ink_panel()
	right_box.add_child(score_card)
	var svb := VBoxContainer.new()
	svb.add_theme_constant_override("separation", 8)
	score_card.add_child(svb)
	right_score_lbl = Label.new()
	right_score_lbl.add_theme_font_size_override("font_size", 24)
	right_score_lbl.add_theme_color_override("font_color", Color(0.98, 0.86, 0.56))
	svb.add_child(right_score_lbl)

	right_stats_lbl = Label.new()
	right_stats_lbl.add_theme_font_size_override("font_size", 15)
	right_stats_lbl.add_theme_color_override("font_color", Color(0.92, 0.89, 0.82))
	svb.add_child(right_stats_lbl)

	var ink_cap := Label.new()
	ink_cap.text = "墨量（执笔 / 护身）"
	ink_cap.add_theme_font_size_override("font_size", 13)
	ink_cap.add_theme_color_override("font_color", Color(0.65, 0.88, 0.82))
	svb.add_child(ink_cap)

	right_ink_bar = ProgressBar.new()
	right_ink_bar.min_value = 0.0
	right_ink_bar.max_value = 100.0
	right_ink_bar.value = 80.0
	right_ink_bar.custom_minimum_size = Vector2(0, 18)
	var ink_bg := StyleBoxFlat.new()
	ink_bg.bg_color = Color(0.08, 0.09, 0.10, 0.92)
	ink_bg.border_color = Color(0.55, 0.78, 0.72, 0.45)
	ink_bg.set_border_width_all(1)
	ink_bg.set_corner_radius_all(3)
	var ink_fill := StyleBoxFlat.new()
	ink_fill.bg_color = Color(0.24, 0.74, 0.65, 0.95)
	ink_fill.set_corner_radius_all(2)
	right_ink_bar.add_theme_stylebox_override("background", ink_bg)
	right_ink_bar.add_theme_stylebox_override("fill", ink_fill)
	svb.add_child(right_ink_bar)

	right_perf_panel = _make_ink_panel()
	right_box.add_child(right_perf_panel)
	right_perf_lbl = Label.new()
	right_perf_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	right_perf_lbl.add_theme_font_size_override("font_size", 13)
	right_perf_lbl.add_theme_color_override("font_color", Color(0.74, 0.90, 0.86))
	right_perf_panel.add_child(right_perf_lbl)

	# In-Playfield Overlays (Boss HP, Brush Hint, Dialogue Subtitle, Phase Banner)
	boss_bar_box = VBoxContainer.new()
	boss_bar_box.visible = false
	add_child(boss_bar_box)
	boss_name_lbl = Label.new()
	boss_name_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	boss_name_lbl.add_theme_font_size_override("font_size", 18)
	boss_name_lbl.add_theme_color_override("font_color", Color(1.0, 0.88, 0.62))
	boss_bar_box.add_child(boss_name_lbl)
	boss_hp_bar = ProgressBar.new()
	boss_hp_bar.min_value = 0.0
	boss_hp_bar.max_value = 100.0
	boss_hp_bar.show_percentage = false
	boss_hp_bar.custom_minimum_size = Vector2(460, 12)
	var b_bg := StyleBoxFlat.new()
	b_bg.bg_color = Color(0.07, 0.05, 0.05, 0.88)
	b_bg.border_color = Color(0.88, 0.70, 0.36, 0.72)
	b_bg.set_border_width_all(1)
	b_bg.set_corner_radius_all(3)
	var b_fill := StyleBoxFlat.new()
	b_fill.bg_color = Color(0.86, 0.24, 0.14, 0.96)
	b_fill.set_corner_radius_all(2)
	boss_hp_bar.add_theme_stylebox_override("background", b_bg)
	boss_hp_bar.add_theme_stylebox_override("fill", b_fill)
	boss_bar_box.add_child(boss_hp_bar)

	hint_lbl = Label.new()
	hint_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint_lbl.add_theme_font_size_override("font_size", 17)
	hint_lbl.add_theme_color_override("font_color", Color(1.0, 0.94, 0.72))
	hint_lbl.add_theme_color_override("font_shadow_color", Color(0.05, 0.04, 0.04, 0.95))
	hint_lbl.add_theme_constant_override("shadow_offset_x", 2)
	hint_lbl.add_theme_constant_override("shadow_offset_y", 2)
	add_child(hint_lbl)

	subtitle_panel = _make_ink_panel()
	subtitle_panel.visible = false
	add_child(subtitle_panel)
	subtitle_lbl = Label.new()
	subtitle_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	subtitle_lbl.add_theme_font_size_override("font_size", 16)
	subtitle_lbl.add_theme_color_override("font_color", Color(0.98, 0.94, 0.84))
	subtitle_panel.add_child(subtitle_lbl)

	banner_lbl = Label.new()
	banner_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	banner_lbl.add_theme_font_size_override("font_size", 32)
	banner_lbl.add_theme_color_override("font_color", Color(0.98, 0.90, 0.72))
	banner_lbl.add_theme_color_override("font_shadow_color", Color(0.05, 0.04, 0.04, 0.95))
	banner_lbl.add_theme_constant_override("shadow_offset_x", 2)
	banner_lbl.add_theme_constant_override("shadow_offset_y", 3)
	add_child(banner_lbl)

	# Title / Slice Clear / Game Over Modal Overlay
	overlay_panel = _make_ink_panel()
	add_child(overlay_panel)
	var ovb := VBoxContainer.new()
	ovb.add_theme_constant_override("separation", 14)
	overlay_panel.add_child(ovb)

	overlay_title = Label.new()
	overlay_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	overlay_title.add_theme_font_size_override("font_size", 34)
	overlay_title.add_theme_color_override("font_color", Color(0.98, 0.91, 0.76))
	ovb.add_child(overlay_title)

	overlay_body = Label.new()
	overlay_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	overlay_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	overlay_body.custom_minimum_size = Vector2(460, 0)
	overlay_body.add_theme_font_size_override("font_size", 16)
	overlay_body.add_theme_color_override("font_color", Color(0.88, 0.85, 0.78))
	ovb.add_child(overlay_body)

	overlay_btn = Button.new()
	overlay_btn.text = "开始第一幕垂直切片（Enter）"
	overlay_btn.custom_minimum_size = Vector2(280, 46)
	overlay_btn.add_theme_font_size_override("font_size", 18)
	overlay_btn.pressed.connect(func(): slice.start_slice(1))
	ovb.add_child(overlay_btn)


func _layout_playfield() -> void:
	var vp_size := get_viewport_rect().size
	var target_h := maxf(320.0, vp_size.y - 24.0)
	var target_w := target_h * (PLAY_W / PLAY_H)
	if target_w > vp_size.x - 40.0:
		target_w = vp_size.x - 40.0
		target_h = target_w * (PLAY_H / PLAY_W)

	var px := (vp_size.x - target_w) * 0.5
	var py := (vp_size.y - target_h) * 0.5
	play_display.position = Vector2(px, py)
	play_display.size = Vector2(target_w, target_h)

	boss_bar_box.position = Vector2(px + (target_w - 460.0) * 0.5, py + 18.0)
	hint_lbl.position = Vector2(px + 20.0, py + target_h - 46.0)
	hint_lbl.size = Vector2(target_w - 40.0, 34.0)
	subtitle_panel.position = Vector2(px + 40.0, py + target_h - 108.0)
	subtitle_panel.size = Vector2(target_w - 80.0, 52.0)
	banner_lbl.position = Vector2(px, py + target_h * 0.32)
	banner_lbl.size = Vector2(target_w, 54.0)
	overlay_panel.position = Vector2(px + (target_w - 500.0) * 0.5, py + (target_h - 320.0) * 0.5)
	overlay_panel.size = Vector2(500.0, 300.0)


func _screen_to_playfield(screen_pos: Vector2) -> Vector2:
	var r := Rect2(play_display.position, play_display.size)
	var nx := clampf((screen_pos.x - r.position.x) / maxf(r.size.x, 1.0), 0.0, 1.0)
	var ny := clampf((screen_pos.y - r.position.y) / maxf(r.size.y, 1.0), 0.0, 1.0)
	return Vector2(nx * PLAY_W, ny * PLAY_H)


func _input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var kc: Key = event.physical_keycode
		if kc == KEY_ENTER or kc == KEY_KP_ENTER:
			if slice.run_state != Stage1Slice.RunState.PLAYING:
				slice.start_slice(1)
				return
		elif kc == KEY_F1:
			slice.start_slice(1)
			return
		elif kc == KEY_F2:
			slice.start_slice(2)
			return
		elif kc == KEY_F3:
			slice.start_slice(3)
			return
		elif kc == KEY_F4:
			_show_perf = not _show_perf
			right_perf_panel.visible = _show_perf
			return
		elif kc == KEY_F5:
			fluid.set_quality_mode("high" if fluid.quality == "ultra" else "ultra")
			return
		elif kc == KEY_ESCAPE:
			if slice.run_state == Stage1Slice.RunState.PLAYING:
				slice.run_state = Stage1Slice.RunState.PAUSED
			elif slice.run_state == Stage1Slice.RunState.PAUSED:
				slice.run_state = Stage1Slice.RunState.PLAYING
			return

	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		var r := Rect2(play_display.position, play_display.size)
		if event.pressed:
			if r.has_point(event.position) and slice.run_state == Stage1Slice.RunState.PLAYING:
				_pointer_down = true
				slice.on_pointer_down(_screen_to_playfield(event.position))
		elif _pointer_down:
			_pointer_down = false
			slice.on_pointer_up(_screen_to_playfield(event.position))
	elif event is InputEventMouseMotion and _pointer_down:
		slice.on_pointer_move(_screen_to_playfield(event.position))


func _physics_process(delta: float) -> void:
	if _shot_mode:
		_step_screenshot_script(delta)
		return
	slice.step_simulation(delta)
	_sync_post_shader()


func _sync_post_shader() -> void:
	if post_mat == null:
		return
	post_mat.set_shader_parameter("u_ink_mode", slice.brush.ink_mode)
	post_mat.set_shader_parameter("u_flash", slice.flash_amt)
	post_mat.set_shader_parameter("u_flash_col", Vector3(slice.flash_col.r, slice.flash_col.g, slice.flash_col.b))
	post_mat.set_shader_parameter("u_ca", slice.ca_amt)
	post_mat.set_shader_parameter("u_time", slice.real_time)
	post_mat.set_shader_parameter("u_shake", slice.last_shake_uv)

	var waves: Array[Vector4] = []
	for sw in slice.bullets.shockwaves:
		var u := 1.0 - float(sw["age"]) / float(sw["dur"])
		waves.append(Vector4(
			float(sw["pos"].x) / PLAY_W,
			float(sw["pos"].y) / PLAY_H,
			float(sw["radius"]) / PLAY_H,
			float(sw["strength"]) * u
		))
	var wcount := waves.size()
	while waves.size() < 8:
		waves.append(Vector4.ZERO)
	post_mat.set_shader_parameter("u_wave_count", wcount)
	post_mat.set_shader_parameter("u_waves", waves)


func _on_hud_updated(st: Dictionary) -> void:
	var ph: int = st["phase"]
	left_phase_lbl.text = (
		"第一幕 · 晓山返笔（切片进度）\n"
		+ "────────────────────\n"
		+ ("%s 一 · 横斩双炮\n" % ("▶" if ph == 1 else "✓" if ph > 1 else "·"))
		+ ("%s 二 · 断桥救援与吞桥兽\n" % ("▶" if ph == 2 else "✓" if ph > 2 else "·"))
		+ ("%s 三 · 供墨盘断供与编队" % ("▶" if ph == 3 else "·"))
	)

	right_score_lbl.text = "得分  %s" % str(int(st["score"]))
	right_stats_lbl.text = (
		"武器：%s (Lv.%d)\n" % [st["weapon_name"], int(st["power"])]
		+ "残机：%d   泼墨：%d\n" % [int(st["lives"]), int(st["bombs"])]
		+ "连击：%d (最高 %d)\n" % [int(st["chain"]), int(st["max_chain"])]
		+ "擦弹：%d   金羽：%d / 3\n" % [int(st["graze"]), int(st["feathers"])]
		+ "救桥：%d / 3   回击：%d   封弹：%d" % [int(st["rescued"]), int(st["ripostes"]), int(st["sealed"])]
	)
	right_ink_bar.value = float(st["ink"]) * 100.0

	var rd_name := RenderingServer.get_video_adapter_name()
	if rd_name.is_empty():
		rd_name = "Headless / Software"
	right_perf_lbl.text = (
		"Godot 4.8 原生性能遥测 (F4)\n"
		+ "────────────────────\n"
		+ "GPU：%s\n" % rd_name
		+ "FPS：%.1f  (%.2f ms)\n" % [float(st["fps"]), float(st["frame_ms"])]
		+ "墨流体：%s\n" % st["fluid_backend"]
		+ "流体状态：%s (%.2f ms)\n" % ["休眠 0 消耗" if st["fluid_sleep"] else "活跃求解", float(st["fluid_ms"])]
		+ "活跃弹体：%d   烘焙精灵：%d" % [int(st["bullets"]), int(st["sprites_loaded"])]
	)

	var boss: Dictionary = st["boss"]
	boss_bar_box.visible = not boss.is_empty() and st["state"] == Stage1Slice.RunState.PLAYING
	if boss_bar_box.visible:
		boss_name_lbl.text = "%s · 护送桥工 (%d / 3)" % [boss["name"], int(boss["rescued"])]
		boss_hp_bar.value = float(boss["hp"]) * 100.0

	hint_lbl.visible = st["state"] == Stage1Slice.RunState.PLAYING
	hint_lbl.text = String(st["hint"])

	var spk: String = st["subtitle_speaker"]
	subtitle_panel.visible = not spk.is_empty() and st["state"] == Stage1Slice.RunState.PLAYING
	if subtitle_panel.visible:
		subtitle_lbl.text = "【%s】%s" % [spk, st["subtitle_text"]]

	var banner: String = st["banner"]
	banner_lbl.visible = not banner.is_empty() and st["state"] == Stage1Slice.RunState.PLAYING
	banner_lbl.text = banner

	var rs: Stage1Slice.RunState = st["state"]
	overlay_panel.visible = rs != Stage1Slice.RunState.PLAYING
	if rs == Stage1Slice.RunState.TITLE:
		overlay_title.text = "墨 空 · INKSKY"
		overlay_body.text = (
			"Godot 4 原生引擎第一幕垂直切片\n\n"
			+ "• 离线烘焙全部原版水墨精灵、发光层与 4px 碰撞遮罩\n"
			+ "• Vulkan Compute Shader 实时 Navier-Stokes 墨流体\n"
			+ "• 真实管弦/古琴配乐、拟音与小满中文配音四总线混音\n"
			+ "• 完整可玩：横斩双炮 → 断桥救援与吞桥兽 → 供墨盘编队"
		)
		overlay_btn.text = "开始试玩第一幕切片（Enter）"
	elif rs == Stage1Slice.RunState.PAUSED:
		overlay_title.text = "已 暂 停"
		overlay_body.text = "按 Esc 恢复战斗，或按 F1 / F2 / F3 跳转任意阶段。"
		overlay_btn.text = "重新开始（Enter）"
	elif rs == Stage1Slice.RunState.CLEAR:
		overlay_title.text = "晓山切片通关"
		overlay_body.text = (
			"得分：%d   最高连击：%d\n" % [int(st["score"]), int(st["max_chain"])]
			+ "断桥救援：%d / 3   火球回击：%d   封弹：%d\n" % [int(st["rescued"]), int(st["ripostes"]), int(st["sealed"])]
			+ "实测均值：%.1f FPS | 流体：%s" % [float(st["fps"]), st["fluid_backend"]]
		)
		overlay_btn.text = "再来一局（Enter）"
	elif rs == Stage1Slice.RunState.GAMEOVER:
		overlay_title.text = "折 翼 退 场"
		overlay_body.text = "得分：%d  |  按 Enter 重新挑战，或按 F2 直入断桥救援。" % int(st["score"])
		overlay_btn.text = "重开切片（Enter）"


# ------------------------------------------------------------------ Automated Screenshot & Headless Tests

func _start_screenshot_capture() -> void:
	slice.start_slice(_shot_phase)
	_shot_frames = 0


func _step_screenshot_script(delta: float) -> void:
	if _shot_saved:
		return
	_shot_frames += 1
	var step_dt := 1.0 / 60.0

	if _shot_phase == 1:
		# Showcase Gate dual turrets + Red fire feathers + Wet brush stroke across golden rings
		if _shot_frames == 40:
			slice.on_pointer_down(Vector2(210.0, 265.0))
		elif _shot_frames > 40 and _shot_frames <= 68:
			var u := float(_shot_frames - 40) / 28.0
			slice.on_pointer_move(Vector2(lerpf(210.0, 690.0, u), 265.0 + sin(u * PI) * 18.0))
		slice.step_simulation(step_dt, {"shoot": true, "weapon": "red"})
		_sync_post_shader()
		if _shot_frames >= 70:
			_save_screenshot_and_quit()

	elif _shot_phase == 2:
		# Showcase Bridge Raid: draw ink bridge -> Devourer emerges + workers cross + fireball aimed + ink wall/purple fan!
		if _shot_frames == 28:
			slice.on_pointer_down(Vector2(235.0, 760.0))
		elif _shot_frames > 28 and _shot_frames <= 50:
			var u := float(_shot_frames - 28) / 22.0
			slice.on_pointer_move(Vector2(lerpf(235.0, 665.0, u), 760.0 - sin(u * PI) * 26.0))
		elif _shot_frames == 51:
			slice.on_pointer_up(Vector2(665.0, 760.0))
		elif _shot_frames == 175:
			# Start an intercept brush stroke while Devourer aims fireball & purple fan flies!
			slice.on_pointer_down(Vector2(310.0, 565.0))
		elif _shot_frames > 175 and _shot_frames <= 198:
			var u := float(_shot_frames - 175) / 23.0
			slice.on_pointer_move(Vector2(lerpf(310.0, 595.0, u), 565.0 - sin(u * PI) * 22.0))
		slice.step_simulation(step_dt, {"shoot": true, "weapon": "blue", "axis_x": -0.35 if _shot_frames > 100 else 0.0})
		_sync_post_shader()
		if _shot_frames >= 200:
			_save_screenshot_and_quit()

	elif _shot_phase == 3:
		# Showcase Supply Disc purple tethers + Purple chaining lightning + cranes!
		slice.step_simulation(step_dt, {"shoot": true, "weapon": "purple", "axis_x": sin(float(_shot_frames) * 0.05) * 0.5})
		_sync_post_shader()
		if _shot_frames >= 110:
			_save_screenshot_and_quit()


func _save_screenshot_and_quit() -> void:
	if _shot_saved:
		return
	_shot_saved = true
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	var err := img.save_png(_shot_path)
	print("[slice-shot] phase=%d saved=%s err=%d size=%dx%d gpu=%s fluid=%s" % [
		_shot_phase, _shot_path, err, img.get_width(), img.get_height(),
		RenderingServer.get_video_adapter_name(), fluid.backend_label
	])
	get_tree().quit(0 if err == OK else 1)


func _run_headless_regression() -> void:
	var checks: Array[String] = []
	var failures: Array[String] = []
	var step_dt := 1.0 / 60.0

	# Check 1: Baked asset manifest & 4px collision masks
	if slice.sprites.loaded_count >= 30 and slice.sprites.get_extra("bridge_landscape.png") != null:
		checks.append("baked_assets=%d" % slice.sprites.loaded_count)
	else:
		failures.append("baked_assets count too low: %d" % slice.sprites.loaded_count)

	if slice.sprites.hit_test_mask("b_devourer", Vector2(450, 220), Vector2(450, 220), 6.0) \
		and not slice.sprites.hit_test_mask("b_devourer", Vector2(450, 220), Vector2(100, 100), 6.0):
		checks.append("pixel_mask_4px=ok")
	else:
		failures.append("pixel_mask_4px failed center/outside test")

	# Check 2: Phase 1 Gate slash (横斩双炮)
	slice.start_slice(1)
	for _i in range(45):
		slice.step_simulation(step_dt, {"shoot": false})
	slice.on_pointer_down(Vector2(200.0, 265.0))
	for i in range(1, 21):
		var u := float(i) / 20.0
		slice.on_pointer_move(Vector2(lerpf(200.0, 700.0, u), 265.0))
	slice.on_pointer_up(Vector2(700.0, 265.0))
	var gate_dead := 0
	for e in slice.enemies:
		if e.get("cue", "") == "gate" and e["dead"]:
			gate_dead += 1
	if gate_dead == 2:
		checks.append("phase1_gate_slash=2/2")
	else:
		failures.append("phase1_gate_slash expected 2 dead turrets, got %d" % gate_dead)

	# Check 3: Phase 2 Bridge Raid — build bridge, intercept/catch fireball, workers land safely!
	slice.start_slice(2)
	for _i in range(30):
		slice.step_simulation(step_dt, {"shoot": false})
	# Draw curved bridge connecting left (235,760) to right (665,760)
	slice.on_pointer_down(Vector2(235.0, 760.0))
	for i in range(1, 25):
		var u := float(i) / 24.0
		slice.on_pointer_move(Vector2(lerpf(235.0, 665.0, u), 760.0 - sin(u * PI) * 24.0))
	slice.on_pointer_up(Vector2(665.0, 760.0))
	if not slice.bridge_raid.waiting and slice.bridge_raid.bridge_path.size() >= 6:
		checks.append("phase2_bridge_built=ok(%d pts)" % slice.bridge_raid.bridge_path.size())
	else:
		failures.append("phase2_bridge_built failed")

	# Simulate escort with automatic wall/catch defense until bridge raid completes
	var defended := 0
	for _f in range(1250):
		if slice.phase == 3:
			break
		# Whenever fireball is in flight, slash across its trajectory to wall/catch it!
		var atk: Dictionary = slice.bridge_raid.attack
		if not atk.is_empty() and atk.get("active", false):
			var fb: Dictionary = atk.get("bullet", {})
			if not fb.is_empty() and not fb["dead"] and not slice.brush.active:
				var fp: Vector2 = fb["pos"]
				slice.on_pointer_down(fp + Vector2(-95.0, 14.0))
				for k in range(1, 11):
					slice.on_pointer_move(fp + Vector2(lerpf(-95.0, 95.0, float(k) / 10.0), 14.0))
				slice.on_pointer_up(fp + Vector2(95.0, 14.0))
				defended += 1
		slice.step_simulation(step_dt, {"shoot": true, "weapon": "red"})

	if slice.bridge_raid.rescued_count == 3 and slice.phase == 3:
		checks.append("phase2_escort_rescued=3/3(defended=%d,ripostes=%d,advanced_to_p3)" % [defended, slice.bridge_raid.riposte_count])
	else:
		failures.append("phase2_escort expected 3/3 & phase 3, got %d/3 phase=%d" % [slice.bridge_raid.rescued_count, slice.phase])

	# Check 3b: Miss fireball -> worker slips -> lifeline rescue stroke pulls worker back up!
	slice.start_slice(2)
	for _i in range(25):
		slice.step_simulation(step_dt, {"shoot": false})
	slice.bridge_raid.assist_build()
	var saved_by_lifeline := false
	for _f in range(700):
		if slice.bridge_raid.lifeline_active:
			var lf: Vector2 = slice.bridge_raid.lifeline_from
			var lt: Vector2 = slice.bridge_raid.lifeline_to
			slice.on_pointer_down(lf)
			for k in range(1, 13):
				slice.on_pointer_move(lf.lerp(lt, float(k) / 12.0))
			slice.on_pointer_up(lt)
			saved_by_lifeline = not slice.bridge_raid.lifeline_active
			break
		slice.step_simulation(step_dt, {"shoot": false})
	if saved_by_lifeline:
		checks.append("phase2_lifeline_recovery=ok")
	else:
		failures.append("phase2_lifeline_recovery failed to trigger/save")

	# Check 4: Phase 3 Supply Disc disables linked turrets + 3 weapons fire cleanly
	slice.start_slice(3)
	for w_col in ["red", "blue", "purple"]:
		for _i in range(25):
			slice.step_simulation(step_dt, {"shoot": true, "weapon": w_col})
	for e in slice.enemies:
		if e.get("id", "") == "supply_disc":
			slice._kill_enemy(e)
			break
	var disabled_turrets := 0
	for e in slice.enemies:
		if e.get("link_to", "") == "supply_disc" and e.get("disabled", false):
			disabled_turrets += 1
	if disabled_turrets == 2:
		checks.append("phase3_supply_cutoff=2/2")
	else:
		failures.append("phase3_supply_cutoff expected 2 disabled, got %d" % disabled_turrets)

	# Check 5: 3-color Mantra & Guard
	slice.step_simulation(step_dt, {"bomb_just": true, "guard_just": true})
	if slice.mantra_t > 1.0:
		checks.append("mantra_cast=ok")
	else:
		failures.append("mantra_cast failed")

	print("[SLICE-TEST] PASS checks: ", ", ".join(checks))
	if not failures.is_empty():
		printerr("[SLICE-TEST] FAILURES: ", "; ".join(failures))
		get_tree().quit(1)
	else:
		print("[SLICE-TEST] ALL CHECKS PASSED (score=%d, sealed=%d)" % [slice.score, slice.brush.sealed_total])
		get_tree().quit(0)
