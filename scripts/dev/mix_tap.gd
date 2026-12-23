extends Node
## 录音量混音用：在各条总线上接采集器，把经过的声音原样（32 位浮点、立体声）写成文件，同时记下事件和每帧状态。
## 由 demos_mix.gd 挂上，配合 tools/mix.sh 的录制模式（逐帧出声，声音和游戏时间严格对齐）。
## 输出目录取命令行的 --out。文件：
##   tap_<名字>.f32   music / sfx / brush / pre（总线限幅器之前）/ post（限幅器之后）/ cue_<音效>.<声像总线>
##   events.csv       采样位置,帧号,秒,事件,放出来没有,横坐标
##   frames.csv       帧号,采样位置,秒,战场秒,慢镜强度,时间倍率,击破数,残机,状态

const MixAudio: Script = preload("res://scripts/dev/mix_audio.gd")

var _out: String = ""
var _taps: Dictionary = {}
var _frame: int = 0
var _pos: int = 0
var _events: FileAccess
var _frames: FileAccess
var _lost: int = 0


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	# 排在所有逻辑之后：这一帧触发的声音都已经发出，还没开始混音。
	process_priority = 100000
	for a: String in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			_out = a.trim_prefix("--out=").replace("\\", "/")
	# 随机数固定下来，同一段演示每次录出来一样，调前调后才好比。
	seed(20261223)
	_events = FileAccess.open(_out.path_join("events.csv"), FileAccess.WRITE)
	_frames = FileAccess.open(_out.path_join("frames.csv"), FileAccess.WRITE)
	_swap_audio()
	_tap(&"Master", "pre", 0)
	_tap(&"Master", "post")
	_tap(&"Music", "music")
	_tap(&"SFX", "sfx")
	_tap(&"Brush", "brush")
	print("[mix] driver=%s rate=%d" % [AudioServer.get_driver_name(), int(AudioServer.get_mix_rate())])
	Game.state_changed.connect(func(s: StringName) -> void: _write_event("state:" + s, true, -1.0))
	Game.brush_changed.connect(func(on: bool) -> void: _write_event("brush_on" if on else "brush_off", true, -1.0))


func _swap_audio() -> void:
	for c: Node in Audio.get_children():
		c.free()
	Audio.set_script(MixAudio)
	Audio.set(&"tap", self)
	Audio.call(&"_ready")


func _tap(bus: StringName, tap_name: String, at: int = -1) -> void:
	var fx := AudioEffectCapture.new()
	fx.buffer_length = 0.5
	AudioServer.add_bus_effect(AudioServer.get_bus_index(bus), fx, at)
	var f: FileAccess = FileAccess.open(_out.path_join("tap_%s.f32" % tap_name), FileAccess.WRITE)
	_taps[tap_name] = [fx, f]
	# 中途才接上的，前面补零，让所有文件从同一个时刻开始。
	if _pos > 0:
		var pad := PackedByteArray()
		pad.resize(_pos * 8)
		f.store_buffer(pad)


## 某种音效在某条声像总线前面的专用总线，第一次用到时才建。
func cue_bus(sfx: StringName, base: StringName) -> StringName:
	var bus_name: StringName = StringName("cue_%s.%s" % [sfx, base])
	if AudioServer.get_bus_index(bus_name) < 0:
		# 先把位置对到最新，补零才补得准。
		_drain()
		AudioServer.add_bus()
		var i: int = AudioServer.bus_count - 1
		AudioServer.set_bus_name(i, bus_name)
		AudioServer.set_bus_send(i, base)
		_tap(bus_name, String(bus_name))
	return bus_name


func note(sfx: StringName, played: bool, x: float) -> void:
	_write_event(String(sfx), played, x)


func _write_event(what: String, played: bool, x: float) -> void:
	# 采样位置：到上一帧为止已经混出来的长度加上还没取走的，也就是这一帧的声音开始的地方。
	_drain()
	_events.store_line("%d,%d,%.4f,%s,%d,%.0f" % [_pos, _frame, Clock.real_time, what, 1 if played else 0, x])


func _process(_delta: float) -> void:
	_drain()
	_frames.store_line("%d,%d,%.4f,%.4f,%.4f,%.4f,%d,%d,%s" % [
		_frame, _pos, Clock.real_time, Game.stage_time, Clock.slow_amount, Engine.time_scale, Game.kills, Game.lives, Game.state])
	_frame += 1


func _drain() -> void:
	var got: int = -1
	for k: String in _taps:
		var fx: AudioEffectCapture = _taps[k][0]
		var n: int = fx.get_frames_available()
		if n > 0:
			(_taps[k][1] as FileAccess).store_buffer(fx.get_buffer(n).to_byte_array())
		if k == "post":
			got = n
			_lost = fx.get_discarded_frames()
	_pos += maxi(got, 0)


func _exit_tree() -> void:
	_drain()
	for k: String in _taps:
		(_taps[k][1] as FileAccess).close()
	_events.close()
	_frames.close()
	print("[mix] 共 %d 帧画面，%d 个采样，丢掉 %d" % [_frame, _pos, _lost])
