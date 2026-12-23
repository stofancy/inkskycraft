extends Node
## 开发用：性能探针。用 --probe=res://scenes/dev/perf_probe.tscn 挂进战场层。
## 每帧记一行（整帧耗时、脚本耗时、主视口与背景视口的 CPU / GPU 时间、整帧 GPU 时间、
## 绘制调用、显存、节点数、敌弹数……），退出时写 probe.csv 与 probe.json 到 --out 目录
## （没给 --out 就写到 user://）。只在运行时改节点状态，不改游戏代码。
## 额外的命令行参数（写在 -- 之后）：
##   --perf-vsync=0        关掉垂直同步，看得到真实余量
##   --perf-off=glow,post  整局关掉这几项，可用的名字见 _apply
##   --perf-cycle=1        轮流关掉各项（每项 CYCLE_FRAMES 帧，中间夹基准），用来在同一局里对比
##   --perf-list=a,b       轮流时只轮这几项
##   --perf-stamps=1       逐帧汇总引擎打的显卡时间戳（按名字求平均）

const CYCLE_FRAMES: int = 40
## 每次切换后先丢掉的帧数：等显卡计时追上来、缓冲重建完。
const CYCLE_SKIP: int = 12
const ALL: PackedStringArray = ["glow", "post", "bg", "fog", "shadow", "shadow4k", "softq", "pines", "terrain", "lights2d", "lights3d", "particles", "ui", "bg1600", "bg1200"]
const COLS: PackedStringArray = ["t", "stage_t", "wall", "script", "setup_cpu", "main_cpu", "main_gpu", "bg_cpu", "bg_gpu", "frame_gpu", "draw_cpu", "draws", "vram", "nodes", "objects", "bullets", "enemies", "fx_boxes", "waves", "slow", "pipes", "cfg"]

var _root_vp: RID
var _bg_vp: RID
var _bg_node: SubViewport
var _backdrop: Sprite2D
var _env: Environment
var _bg_env: Environment
var _out: String = "user://"
var _off: PackedStringArray = []
var _cycle: PackedStringArray = []
var _stamps_on: bool = false
var _rows: Array[PackedFloat32Array] = []
var _t0: int = 0
var _last: int = 0
var _begin: int = 0
var _pre: int = 0
var _script_ms: float = 0.0
var _draw_ms: float = 0.0
var _cfg: int = 0
var _slot: int = 0
var _slot_frame: int = 0
var _cur: String = ""
var _bg_size: Vector2i
var _bg_scale: Vector2
var _stamp_sum: Dictionary = {}
var _stamp_frames: int = 0
var _rd: RenderingDevice
var _starter: Node
var _hitches: int = 0
var _pipes_prev: PackedInt32Array = []


## 比所有脚本都先跑的小节点，只记本帧开始的时刻。
class Starter:
	extends Node
	var at: int = 0
	func _process(_d: float) -> void:
		at = Time.get_ticks_usec()


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_priority = 10000
	_starter = Starter.new()
	_starter.process_mode = Node.PROCESS_MODE_ALWAYS
	_starter.process_priority = -10000
	add_child(_starter)
	_bg_node = get_node(^"/root/Main/BgViewport")
	_backdrop = get_node(^"/root/Main/World/Backdrop")
	_env = (get_node(^"/root/Main/Env") as WorldEnvironment).environment
	_bg_env = (get_node(^"/root/Main/BgViewport/Stage1Bg/Env") as WorldEnvironment).environment
	_root_vp = get_tree().root.get_viewport_rid()
	_bg_vp = _bg_node.get_viewport_rid()
	RenderingServer.viewport_set_measure_render_time(_root_vp, true)
	RenderingServer.viewport_set_measure_render_time(_bg_vp, true)
	_rd = RenderingServer.get_rendering_device()
	for a: String in OS.get_cmdline_user_args():
		var kv: PackedStringArray = a.trim_prefix("--").split("=", true, 1)
		var val: String = kv[1] if kv.size() > 1 else ""
		match kv[0]:
			"out":
				_out = val.replace("\\", "/")
			"perf-vsync":
				if val == "0":
					DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
			"perf-off":
				_off = val.split(",", false)
			"perf-cycle":
				if _cycle.is_empty():
					_cycle = ALL
			"perf-list":
				_cycle = val.split(",", false)
			"perf-stamps":
				_stamps_on = true
	_bg_size = _bg_node.size
	_bg_scale = _backdrop.scale
	for k: String in _off:
		_apply(k, false)
	RenderingServer.frame_pre_draw.connect(_on_pre_draw)
	RenderingServer.frame_post_draw.connect(_on_post_draw)
	_t0 = Time.get_ticks_usec()
	_last = _t0
	print("[perf] 泛光开关=%s 主视口用的环境就是它=%s 强度=%.2f 阈值=%.2f 背景模式=%d 主视口HDR=%s 主视口关了三维=%s" % [
		_env.glow_enabled, get_tree().root.find_world_3d().environment == _env, _env.glow_intensity, _env.glow_hdr_threshold,
		_env.background_mode, get_tree().root.use_hdr_2d, get_tree().root.disable_3d])
	print("[perf] 屏幕=%s 窗口=%s 背景视口=%s 垂直同步=%d 刷新率=%.1f 关掉=%s" % [
		DisplayServer.screen_get_size(), get_window().size, _bg_node.size,
		DisplayServer.window_get_vsync_mode(), DisplayServer.screen_get_refresh_rate(), ",".join(_off)])


func _process(_d: float) -> void:
	var now: int = Time.get_ticks_usec()
	_record(now)
	if not _cycle.is_empty():
		_step_cycle()
	# 这几项会被游戏每帧或每次触发时改回来，所以每帧压一遍。
	for k: String in _off:
		_hold(k)
	if _cur != "":
		_hold(_cur)


func _on_pre_draw() -> void:
	_pre = Time.get_ticks_usec()
	_script_ms = float(_pre - _starter.get(&"at")) / 1000.0
	_rd.capture_timestamp("perf_begin")


func _on_post_draw() -> void:
	_draw_ms = float(Time.get_ticks_usec() - _pre) / 1000.0


## 整帧显卡时间：从引擎时间戳的第一条到最后一条。包含两个视口、粒子计算和上屏前的拷贝。
func _frame_gpu() -> float:
	var n: int = _rd.get_captured_timestamps_count()
	if n < 2:
		return 0.0
	var a: int = _rd.get_captured_timestamp_gpu_time(0)
	var b: int = _rd.get_captured_timestamp_gpu_time(n - 1)
	if _stamps_on:
		_stamp_frames += 1
		for i: int in range(n - 1):
			var key: String = "%02d %s" % [i, _rd.get_captured_timestamp_name(i)]
			var dt: float = float(_rd.get_captured_timestamp_gpu_time(i + 1) - _rd.get_captured_timestamp_gpu_time(i)) / 1.0e6
			_stamp_sum[key] = float(_stamp_sum.get(key, 0.0)) + dt
	return float(b - a) / 1.0e6


func _record(now: int) -> void:
	var stage: Node2D = Game.stage
	var ok: bool = stage != null and is_instance_valid(stage)
	var boxes: int = 0
	if ok:
		boxes = stage.fx_ground.get_child_count() + stage.fx_low.get_child_count() + stage.fx_top.get_child_count()
	var pipes: int = 0
	for m: int in range(Performance.PIPELINE_COMPILATIONS_CANVAS, Performance.PIPELINE_COMPILATIONS_SPECIALIZATION + 1):
		pipes += int(Performance.get_monitor(m))
	var row: PackedFloat32Array = [
		float(now - _t0) / 1.0e6, Game.stage_time, float(now - _last) / 1000.0, _script_ms,
		RenderingServer.get_frame_setup_time_cpu(),
		RenderingServer.viewport_get_measured_render_time_cpu(_root_vp),
		RenderingServer.viewport_get_measured_render_time_gpu(_root_vp),
		RenderingServer.viewport_get_measured_render_time_cpu(_bg_vp),
		RenderingServer.viewport_get_measured_render_time_gpu(_bg_vp),
		_frame_gpu(), _draw_ms,
		RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
		RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_VIDEO_MEM_USED) / 1048576.0,
		Performance.get_monitor(Performance.OBJECT_NODE_COUNT), Performance.get_monitor(Performance.OBJECT_COUNT),
		stage.bullets.count if ok else 0, stage.enemies.size() if ok else 0, boxes,
		(Fx.get(&"_waves") as Array).size(), Clock.slow_amount, pipes, _cfg]
	_rows.append(row)
	# 长帧，或这一帧有新的着色器组合被编译，都记一笔。
	if (row[2] > 30.0 or _pipes_now() != _pipes_prev) and _hitches < 60:
		_dump_hitch(row)
	_pipes_prev = _pipes_now()
	_last = now


## 各类管线（着色器组合）累计编译次数：画布、网格、表面、绘制、特化。
func _pipes_now() -> PackedInt32Array:
	var out: PackedInt32Array = []
	for m: int in range(Performance.PIPELINE_COMPILATIONS_CANVAS, Performance.PIPELINE_COMPILATIONS_SPECIALIZATION + 1):
		out.append(int(Performance.get_monitor(m)))
	return out


## 出现长帧时把当时场上有什么打到日志里，方便对照是谁第一次出场。
func _dump_hitch(row: PackedFloat32Array) -> void:
	_hitches += 1
	var info: PackedStringArray = []
	var st: Node2D = Game.stage
	if st != null and is_instance_valid(st):
		for e: Node2D in st.enemies:
			info.append("%s@%d,%d" % [e.scene_file_path.get_file().get_basename(), e.position.x, e.position.y])
		for box: Node in st.fx_low.get_children() + st.fx_top.get_children():
			if box is Node2D and not (box is GPUParticles2D):
				info.append("fx(%d粒子)@%d,%d" % [box.get_child_count(), box.position.x, box.position.y])
		info.append("执笔=%s 墨墙=%d" % [st.brush.active, (st.brush.get(&"_walls") as Array).size()])
	var lit: int = 0
	for l: PointLight2D in Fx.get(&"_lights"):
		lit += int(l.enabled)
	print("[perf] 记一帧 %.0f 毫秒 t=%.2f 战场=%.2f 状态=%s 脚本=%.1f 主视口CPU=%.1f 背景CPU=%.1f 管线 %s → %s 亮着的点光=%d 场上：%s" % [
		row[2], row[0], row[1], Game.state, row[3], row[5], row[7], _pipes_prev, _pipes_now(), lit, " ".join(info)])


func _step_cycle() -> void:
	_slot_frame += 1
	if _slot_frame < CYCLE_FRAMES:
		# 每段开头几帧标成 -1，汇总时丢掉。
		if _slot_frame >= CYCLE_SKIP:
			_cfg = 0 if _cur == "" else _cycle.find(_cur) + 1
		return
	_slot_frame = 0
	if _cur != "":
		_apply(_cur, true)
	_slot += 1
	# 基准与各项交替：基准、甲、基准、乙……相邻的基准画面最接近。
	_cur = _cycle[(_slot / 2) % _cycle.size()] if _slot % 2 == 1 else ""
	if _cur != "":
		_apply(_cur, false)
	_cfg = -1


func _bg_height(h: int) -> void:
	var s := Vector2i(int(round(float(_bg_size.x) * h / float(_bg_size.y))), h)
	_bg_node.size = s
	_backdrop.scale = _bg_scale * Vector2(float(_bg_size.x) / s.x, float(_bg_size.y) / s.y)


## 开关一项。on 为 true 是恢复原样。
func _apply(k: String, on: bool) -> void:
	var bg: Node = _bg_node.get_node(^"Stage1Bg")
	match k:
		"glow":
			_env.glow_enabled = on
		"glowmax":
			# 验证用：把泛光开到很夸张，看画面有没有反应。
			_env.glow_intensity = 0.42 if on else 6.0
			_env.glow_hdr_threshold = 1.0 if on else 0.3
		"post":
			# 游戏每帧会写 visible，所以直接在渲染服务器那边藏。
			var post: Node2D = get_node_or_null(^"/root/Main/World/Post")
			RenderingServer.canvas_item_set_visible(post.get_canvas_item(), on and post.visible)
		"bg":
			_bg_node.render_target_update_mode = SubViewport.UPDATE_ALWAYS if on else SubViewport.UPDATE_DISABLED
		"fog":
			_bg_env.volumetric_fog_enabled = on
		"shadow":
			(bg.get_node(^"Sun") as Light3D).shadow_enabled = on
		"shadow4k":
			RenderingServer.directional_shadow_atlas_set_size(8192 if on else 4096, true)
		"softq":
			RenderingServer.directional_soft_shadow_filter_set_quality(RenderingServer.SHADOW_QUALITY_SOFT_MEDIUM if on else RenderingServer.SHADOW_QUALITY_SOFT_VERY_LOW)
		"pines":
			(bg.get_node(^"Pines") as Node3D).visible = on
		"terrain":
			(bg.get_node(^"Terrain") as Node3D).visible = on
		"particles":
			var st: Node2D = Game.stage
			if st != null and is_instance_valid(st):
				for n: Node2D in [st.fx_ground, st.fx_low, st.fx_top]:
					n.visible = on
		"ui":
			(get_node(^"/root/Main/FrameLayer") as CanvasLayer).visible = on
			(get_node(^"/root/Main/ScreensLayer") as CanvasLayer).visible = on
		"bg1600":
			_bg_height(1600 if not on else _bg_size.y)
		"bg1200":
			_bg_height(1200 if not on else _bg_size.y)
		_:
			_hold(k)


func _hold(k: String) -> void:
	match k:
		"lights2d":
			for l: PointLight2D in Fx.get(&"_lights"):
				l.enabled = false
		"lights3d":
			for l: OmniLight3D in _bg_node.get_node(^"Stage1Bg").get(&"_lights"):
				l.visible = false
		"post":
			RenderingServer.canvas_item_set_visible((get_node(^"/root/Main/World/Post") as Node2D).get_canvas_item(), false)
		"particles":
			_apply_particles_off()


func _apply_particles_off() -> void:
	var st: Node2D = Game.stage
	if st != null and is_instance_valid(st) and st.fx_low.visible:
		for n: Node2D in [st.fx_ground, st.fx_low, st.fx_top]:
			n.visible = false


func _exit_tree() -> void:
	var f: FileAccess = FileAccess.open(_out.path_join("probe.csv"), FileAccess.WRITE)
	if f == null:
		push_warning("探针写不进 %s" % _out)
		return
	f.store_line(",".join(COLS))
	for r: PackedFloat32Array in _rows:
		var s: PackedStringArray = []
		for v: float in r:
			s.append("%.3f" % v)
		f.store_line(",".join(s))
	f.close()
	_write_seconds()


## 按秒汇总：每秒的平均与最差。
func _write_seconds() -> void:
	var secs: Dictionary = {}
	for r: PackedFloat32Array in _rows:
		var k: int = int(r[0])
		if not secs.has(k):
			secs[k] = {"n": 0, "wall_sum": 0.0, "wall_max": 0.0, "script_max": 0.0, "gpu_sum": 0.0, "gpu_max": 0.0, "vram": 0.0, "nodes": 0.0, "draws_max": 0.0, "bullets_max": 0.0}
		var d: Dictionary = secs[k]
		d["n"] += 1
		d["wall_sum"] += r[2]
		d["wall_max"] = maxf(d["wall_max"], r[2])
		d["script_max"] = maxf(d["script_max"], r[3])
		d["gpu_sum"] += r[9]
		d["gpu_max"] = maxf(d["gpu_max"], r[9])
		d["vram"] = r[12]
		d["nodes"] = r[13]
		d["draws_max"] = maxf(d["draws_max"], r[11])
		d["bullets_max"] = maxf(d["bullets_max"], r[15])
	var stamps: Dictionary = {}
	for k: String in _stamp_sum:
		stamps[k] = float(_stamp_sum[k]) / maxf(1.0, _stamp_frames)
	var j: FileAccess = FileAccess.open(_out.path_join("probe.json"), FileAccess.WRITE)
	j.store_string(JSON.stringify({
		"window": [get_window().size.x, get_window().size.y], "bg_size": [_bg_size.x, _bg_size.y],
		"vsync": DisplayServer.window_get_vsync_mode(), "off": _off, "cycle": _cycle, "stamps": stamps, "seconds": secs}, "  ", false))
	j.close()
