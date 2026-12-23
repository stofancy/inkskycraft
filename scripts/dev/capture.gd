extends Node
## 开发用：按命令行参数自动进入某个状态、模拟输入、定时截图、统计帧时间。
## 正常游玩（不带参数）时什么都不做。参数写在 Godot 命令行的 `--` 之后：
##   --out=<目录>         截图与日志的输出目录
##   --scene=<状态>       启动后直接进入 title / play / gallery（默认 title）
##   --demo=<名字>        自动操作脚本，见 scripts/dev/demos.gd；写成「前缀:名字」时去 scripts/dev/demos_<前缀>.gd 里找
##   --shots=1.0,2.5      进入后第几秒截图（真实秒）
##   --seq=4.0,6.0,10     从第 4 秒到第 6 秒每秒截 10 张（配合 --fixed-fps 使用）
##   --quit=<秒>          到点退出
##   --bench              统计帧时间，退出时写 perf.json
##   --god                自机不会中弹
##   --fx=<名字>          陈列室里循环播放的特效
##   --win=1920x1080      改用指定大小的窗口运行（工程默认全屏）
##   --probe=res://x.tscn 开发实验：把这个场景挂进战场画布
##   --env=名:值,名:值    开发实验：启动后改主场景环境（泛光等）的属性，例 --env=glow_intensity:0.8

const Demos: Script = preload("res://scripts/dev/demos.gd")

## 是否由命令行接管（接管时不自动暂停）。
var active: bool = false
## 陈列室读取：要循环播放的特效名。
var fx_name: String = ""

var _out: String = ""
var _scene: StringName = &"title"
var _shots: Array[float] = []
var _seq_from: float = -1.0
var _seq_to: float = -1.0
var _seq_step: float = 0.1
var _seq_next: float = 0.0
var _quit_at: float = -1.0
var _bench: bool = false
var _events: Array = []
var _event_i: int = 0
var _t: float = 0.0
var _started: bool = false
var _frame_ms: PackedFloat32Array = PackedFloat32Array()
var _last_usec: int = 0
var _strokes: Array = []
var _mouse_down: bool = false
var _shot_busy: int = 0
var _warmup: int = 0
var _probe: String = ""
var _env: Dictionary = {}


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_priority = -900
	var args: PackedStringArray = OS.get_cmdline_user_args()
	for a: String in args:
		var kv: PackedStringArray = a.trim_prefix("--").split("=", true, 1)
		var key: String = kv[0]
		var val: String = kv[1] if kv.size() > 1 else ""
		match key:
			"out":
				_out = val.replace("\\", "/")
				active = true
			"scene":
				_scene = StringName(val)
				active = true
			"demo":
				# 「brush:basic」这样带前缀的名字去 scripts/dev/demos_brush.gd 里找，方便各模块各管各的演示脚本。
				if val.contains(":"):
					var parts: PackedStringArray = val.split(":", true, 1)
					var path: String = "res://scripts/dev/demos_%s.gd" % parts[0]
					if ResourceLoader.exists(path):
						_events = (load(path) as Script).call(&"get_demo", parts[1])
					else:
						push_warning("找不到演示脚本文件：%s" % path)
				else:
					_events = Demos.get_demo(val)
				active = true
			"shots":
				for s: String in val.split(",", false):
					_shots.append(s.to_float())
				active = true
			"seq":
				var p: PackedStringArray = val.split(",", false)
				if p.size() >= 2:
					_seq_from = p[0].to_float()
					_seq_to = p[1].to_float()
					_seq_step = 1.0 / maxf(1.0, p[2].to_float() if p.size() > 2 else 10.0)
					_seq_next = _seq_from
				active = true
			"quit":
				_quit_at = val.to_float()
				active = true
			"bench":
				_bench = true
				active = true
			"god":
				Game.god_mode = true
			"win":
				# 工程默认全屏；截图时改成指定大小的窗口。
				var wh: PackedStringArray = val.split("x", false)
				if wh.size() == 2:
					var w: Window = get_window()
					w.mode = Window.MODE_WINDOWED
					w.size = Vector2i(wh[0].to_int(), wh[1].to_int())
			"fx":
				fx_name = val
			"probe":
				_probe = val
				active = true
			"env":
				for pair: String in val.split(",", false):
					var nv: PackedStringArray = pair.split(":", true, 1)
					if nv.size() == 2:
						_env[nv[0]] = str_to_var(nv[1])
	_shots.sort()
	set_process(active)
	if active and _out != "":
		DirAccess.make_dir_recursive_absolute(_out)


## 主场景启动时调用。返回 true 表示由这里决定进入哪个状态。
func take_over() -> bool:
	if not active:
		return false
	_enter.call_deferred()
	return true


func _enter() -> void:
	# 等几帧让窗口尺寸和视口稳定下来再开始计时。
	for i: int in range(3):
		await get_tree().process_frame
	match _scene:
		&"play":
			Game.start_run()
		&"gallery":
			Game.open_gallery()
		_:
			Game.to_title()
	if _probe != "":
		# 开发实验：把指定场景挂到战场画布里（吃同样的 HDR 和辉光）。
		var world: Node = get_node_or_null(^"/root/Main/World")
		if world != null and ResourceLoader.exists(_probe):
			world.add_child((load(_probe) as PackedScene).instantiate())
	if not _env.is_empty():
		var we: WorldEnvironment = get_node_or_null(^"/root/Main/Env") as WorldEnvironment
		if we != null:
			for k: String in _env:
				we.environment.set(k, _env[k])
	_t = 0.0
	_started = true
	_last_usec = Time.get_ticks_usec()
	_log("adapter=%s window=%s viewport=%s" % [
		RenderingServer.get_video_adapter_name(), get_window().size, get_viewport().get_visible_rect().size])


func _process(_delta: float) -> void:
	if not _started:
		return
	var now: int = Time.get_ticks_usec()
	var wall_ms: float = float(now - _last_usec) / 1000.0
	_last_usec = now
	_t += Clock.real_delta
	if _bench:
		_warmup += 1
		if _warmup > 30:
			_frame_ms.append(wall_ms)
	_run_events()
	_run_strokes()
	while not _shots.is_empty() and _t >= _shots[0]:
		var st: float = _shots.pop_front()
		_shoot("shot_%06.2f" % st)
	if _seq_from >= 0.0 and _t >= _seq_next and _seq_next <= _seq_to + 0.0001:
		_shoot("seq_%06.2f" % _seq_next)
		_seq_next += _seq_step
	if _quit_at >= 0.0 and _t >= _quit_at and _shot_busy == 0:
		_finish()


func _run_events() -> void:
	while _event_i < _events.size() and _t >= float(_events[_event_i]["t"]):
		var e: Dictionary = _events[_event_i]
		_event_i += 1
		match String(e["do"]):
			"move":
				_set_move(Vector2(float(e.get("x", 0.0)), float(e.get("y", 0.0))))
			"focus":
				_set_action(&"focus", bool(e.get("on", true)))
			"key":
				_set_action(StringName(String(e["action"])), bool(e.get("on", true)))
			"tap":
				_tap(StringName(String(e["action"])))
			"stroke":
				_strokes.append({"t0": _t, "dur": float(e.get("dur", 0.4)), "pts": e["pts"], "i": -1})
			"god":
				Game.god_mode = bool(e.get("on", true))
			"call":
				var target: Node = get_node_or_null(NodePath(String(e["node"])))
				if target != null:
					target.callv(String(e["method"]), e.get("args", []))
			"log":
				_log(String(e.get("text", "")))


func _set_move(v: Vector2) -> void:
	_set_action(&"move_left", v.x < -0.01, absf(v.x))
	_set_action(&"move_right", v.x > 0.01, absf(v.x))
	_set_action(&"move_up", v.y < -0.01, absf(v.y))
	_set_action(&"move_down", v.y > 0.01, absf(v.y))


func _set_action(action: StringName, on: bool, strength: float = 1.0) -> void:
	if on:
		Input.action_press(action, strength)
	else:
		Input.action_release(action)


func _tap(action: StringName) -> void:
	var ev := InputEventAction.new()
	ev.action = action
	ev.pressed = true
	Input.parse_input_event(ev)
	var up := InputEventAction.new()
	up.action = action
	up.pressed = false
	Input.parse_input_event(up)


## 把战场坐标换成窗口像素坐标，用来合成鼠标事件。
func _to_window(p: Vector2) -> Vector2:
	var ref: CanvasItem = Game.stage
	if ref == null or not is_instance_valid(ref):
		return p
	return ref.get_viewport().get_final_transform() * (ref.get_global_transform_with_canvas() * p)


func _run_strokes() -> void:
	for s: Dictionary in _strokes:
		var pts: Array = s["pts"]
		var u: float = clampf((_t - float(s["t0"])) / maxf(0.001, float(s["dur"])), 0.0, 1.0)
		var pos: Vector2 = _path_at(pts, u)
		if int(s["i"]) < 0:
			s["i"] = 0
			_mouse_motion(pos)
			_mouse_button(pos, true)
		elif u >= 1.0:
			_mouse_motion(pos)
			_mouse_button(pos, false)
			s["done"] = true
		else:
			_mouse_motion(pos)
	_strokes = _strokes.filter(func(s: Dictionary) -> bool: return not s.has("done"))


func _path_at(pts: Array, u: float) -> Vector2:
	if pts.size() == 1:
		return pts[0]
	var total: float = 0.0
	for i: int in range(pts.size() - 1):
		total += (pts[i + 1] as Vector2).distance_to(pts[i])
	var want: float = total * u
	for i: int in range(pts.size() - 1):
		var seg: float = (pts[i + 1] as Vector2).distance_to(pts[i])
		if want <= seg or i == pts.size() - 2:
			return (pts[i] as Vector2).lerp(pts[i + 1], clampf(want / maxf(seg, 0.001), 0.0, 1.0))
		want -= seg
	return pts[pts.size() - 1]


func _mouse_button(world_pos: Vector2, pressed: bool) -> void:
	var wp: Vector2 = _to_window(world_pos)
	var b := InputEventMouseButton.new()
	b.button_index = MOUSE_BUTTON_LEFT
	b.pressed = pressed
	b.position = wp
	b.global_position = wp
	_mouse_down = pressed
	Input.parse_input_event(b)


func _mouse_motion(world_pos: Vector2) -> void:
	var wp: Vector2 = _to_window(world_pos)
	var m := InputEventMouseMotion.new()
	m.position = wp
	m.global_position = wp
	m.button_mask = MOUSE_BUTTON_MASK_LEFT if _mouse_down else 0
	Input.parse_input_event(m)


func _shoot(shot_name: String) -> void:
	if _out == "":
		return
	_shot_busy += 1
	await RenderingServer.frame_post_draw
	var img: Image = get_viewport().get_texture().get_image()
	if img != null and not img.is_empty():
		# 开了二维 HDR 后视口内容是线性浮点，存图前要转回 sRGB。
		if img.get_format() >= Image.FORMAT_RF:
			img.linear_to_srgb()
			img.convert(Image.FORMAT_RGB8)
		img.save_png(_out.path_join(shot_name + ".png"))
	_shot_busy -= 1


func _log(text: String) -> void:
	print("[capture] t=%.2f %s" % [_t, text])


func _finish() -> void:
	_started = false
	if _bench and _out != "" and _frame_ms.size() > 10:
		var arr: Array = Array(_frame_ms)
		arr.sort()
		var n: int = arr.size()
		var sum: float = 0.0
		var over: int = 0
		for v: float in arr:
			sum += v
			if v > 17.5:
				over += 1
		var stats: Dictionary = {
			"frames": n,
			"avg_ms": sum / n,
			"p50_ms": arr[n / 2],
			"p95_ms": arr[int(n * 0.95)],
			"p99_ms": arr[int(n * 0.99)],
			"max_ms": arr[n - 1],
			"over_17_5ms": over,
			"fps_avg": 1000.0 * n / sum,
			"window": [get_window().size.x, get_window().size.y],
			"adapter": RenderingServer.get_video_adapter_name(),
			"draw_calls": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
			"video_mem_mb": RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_VIDEO_MEM_USED) / 1048576.0,
		}
		var f: FileAccess = FileAccess.open(_out.path_join("perf.json"), FileAccess.WRITE)
		if f != null:
			f.store_string(JSON.stringify(stats, "  "))
			f.close()
		print("[capture] perf ", JSON.stringify(stats))
	_set_move(Vector2.ZERO)
	get_tree().quit()
