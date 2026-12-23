extends Node
## 声音出口：音效、配乐、慢镜时的配乐低通、运笔摩擦声。自动加载单例 Audio。
## 总线在 default_bus_layout.tres：Master（限幅器）、Music（低通）、SFX、
## SfxL2/L1/R1/R2（左右声像，送 SFX）、Brush（运笔低通，送 SFX）。
##
## 响度表。12-23 用 tools/mix.sh 把整局实战逐帧录下来、用 tools/mix_measure.py 量的，改了音量要重录重量。
## 「源」两列量的是素材本身（单声道素材在引擎里左右两边各放一份，按这个量）：峰值 dBFS、最响 100 毫秒的响度。
## 「局内」是加上默认音量后在混音里的响度，「比配乐」是它比当时配乐高多少（中位数，两局实战的范围）。
## 响度都过 K 计权，和 LUFS 同一把尺子。默认音量是播放时再加的分贝。
## 名字          文件                    时长秒  源峰值         源响度         默认音量     局内响度  比配乐
## (配乐 stage1) stage1                  149.95  -2.9           整曲 -17.6     -1.5         -21       —
## shot          shot_red_1..4           0.14    -10.5..-5.2    -20.5..-13.9   -12          -25.4     -5.2..-2.6
## hit           hit_1..4                0.17    -4.7..-3.4     -12.0..-9.7    -8           -17.7     +2.4..+5.2
## explode_s     explode_s_1..4          0.54    -5.7..-5.0     -11.6..-10.7   -4.5         -15       +7.3..+8.9
## explode_m     explode_m_1..3          0.87    -4.9..-4.4     -10.5..-10.2   -2           -12.5     +8.4..+9.5
## explode_l     explode_l_1..3          1.32    -5.5..-4.7     -12.0..-11.1   -1           -12.7     +9.9
## player_hit    fracture_1..2           0.99    -4.2..-3.9     -9.8..-9.3     -2           -10.9     +11.8  (音高 0.92)
##               + explode_l_1..3        1.32    同上           同上           -7           （同上）          (音高 0.85)
## brush_start   brush_start_1..2        0.34    -7.4..-6.8     -14.5..-13.8   -3           -16.7     +4.1..+8.7
##               + bullet_time_1         0.63    -9.4           -18.1          -7           （同上）
## brush_release brush_release_1..2      0.39    -7.2..-6.9     -13.8          -6           -19.5     +0.9..+4.7
## slash         slash_1..3              0.49    -7.0..-6.8     -14.7..-13.8   +0.5         -13.5     +7.4..+9.3
## ricochet      ricochet_1..4           0.34    -8.6..-7.2     -15.1..-14.2   -2.5         -17.5     +3.4..+3.6
## graze         graze_1..3              0.21    -11.4..-10.6   -21.4..-18.7   +0.5         -18.6     +0.9..+4.6
## menu_move     menu_move_1..2          0.15    -9.9..-9.6     -19.8..-18.8   +2           -17.4     +4.8
## menu_select   menu_ok_1               0.82    -9.3           -19.0          +3           -16.0     +8.0
## menu_back     menu_back_1             0.51    -11.8          -19.7          +5           -20.8     +7.5（墨不够起笔时以一半音量放）
## warning       warning_1               1.96    -5.5           -13.3          -1.5         -14.8     +8.9（现在没有代码会放它）
## clear         extend_1（筝扫弦）      1.17    -8.1           -17.1          +4           -13.1     +8.1
## (运笔循环)    brush_loop_1            1.67    -10.3          -19.1          0.65*sqrt(p) -26.5     -2（慢镜里配乐已压低）
## 整局：综合 -17.3..-18.2 LUFS，真峰值 -1.4 dBTP，限幅器只在一笔斩中（刀声、收笔、爆炸叠在一起）和坠毁时动，最多压 2.5 分贝。

const SFX_DIR: String = "res://assets/audio/sfx/"
const MUSIC_DIR: String = "res://assets/audio/music/"
const FIELD_W: float = 900.0

const MUSIC_TRACKS: Array[StringName] = [&"stage1"]
const MUSIC_DB: float = -1.5

const SLOW_CUTOFF_OPEN: float = 20000.0
const SLOW_CUTOFF_CLOSED: float = 900.0
const SLOW_MUSIC_DB: float = -3.0
## set_slowmo 停止调用超过这么久视为慢镜结束（秒）。
const SLOW_HOLD: float = 0.2

const BRUSH_FULL_SPEED: float = 680.0
const BRUSH_GAIN: float = 0.65
## 停笔超过这么久开始淡出（秒）。
const BRUSH_HOLD: float = 0.08

## 从左到右五条声像总线，中间一条就是 SFX。
const PAN_BUSES: Array[StringName] = [&"SfxL2", &"SfxL1", &"SFX", &"SfxR1", &"SfxR2"]


## 一层声音：一组变体加一个播放器池。
class Layer:
	var db: float = 0.0
	var players: Array[AudioStreamPlayer] = []
	var next: int = 0

	## 优先用空闲的播放器，全占满时顶掉最早的一个。
	func take() -> AudioStreamPlayer:
		var n: int = players.size()
		for i: int in range(n):
			var k: int = (next + i) % n
			if not players[k].playing:
				next = (k + 1) % n
				return players[k]
		var p: AudioStreamPlayer = players[next]
		next = (next + 1) % n
		return p


class Cue:
	var layers: Array[Layer] = []
	## 同名音效的最短间隔（真实秒）。
	var gap: float = 0.0
	var last: float = -1000.0


class Track:
	var player: AudioStreamPlayer
	var level: float = 0.0
	var target: float = 0.0
	## 每秒变化量。
	var rate: float = 1.0


var _cues: Dictionary[StringName, Cue] = {}
var _tracks: Dictionary[StringName, Track] = {}
var _warned: Dictionary[StringName, bool] = {}

var _slow_target: float = 0.0
var _slow: float = 0.0
var _slow_set_at: float = -1000.0
var _music_filter: AudioEffectLowPassFilter

var _brush: AudioStreamPlayer
var _brush_filter: AudioEffectLowPassFilter
var _brush_p: float = 0.0
var _brush_moved_at: float = -1000.0
var _brush_gain: float = 0.0


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_music_filter = _find_lowpass(&"Music")
	_brush_filter = _find_lowpass(&"Brush")
	_build_cues()
	_build_brush()
	for track: StringName in MUSIC_TRACKS:
		_build_track(track)


## 播放一个音效。volume_scale 是在该音效默认音量上再乘的倍率；pan_x 是战场横坐标 0..900，负数表示不做声像。
func play(sfx: StringName, volume_scale: float = 1.0, pan_x: float = -1.0) -> void:
	var cue: Cue = _cues.get(sfx)
	if cue == null:
		_warn_once(sfx, "没有这个音效：%s" % sfx)
		return
	if volume_scale <= 0.0:
		return
	var now: float = Clock.real_time
	if now - cue.last < cue.gap:
		return
	cue.last = now
	var bus: StringName = _pan_bus(pan_x)
	for layer: Layer in cue.layers:
		var p: AudioStreamPlayer = layer.take()
		p.bus = bus
		p.volume_db = layer.db + linear_to_db(volume_scale)
		p.play()


## 切换配乐，fade 为淡入淡出秒数。同一首正在放时默认不从头来；from_start 为 true 时回到开头（开新一局用）。
func music(track: StringName, fade: float = 1.0, from_start: bool = false) -> void:
	if not _tracks.has(track):
		_warn_once(track, "没有这首配乐：%s" % track)
		return
	var rate: float = 1.0 / maxf(fade, 0.01)
	for id: StringName in _tracks:
		var t: Track = _tracks[id]
		t.rate = rate
		t.target = 1.0 if id == track else 0.0
	var next: Track = _tracks[track]
	if not next.player.playing or from_start:
		next.level = 0.0
		next.player.volume_db = -80.0
		next.player.play()


func stop_music(fade: float = 1.0) -> void:
	for id: StringName in _tracks:
		var t: Track = _tracks[id]
		t.rate = 1.0 / maxf(fade, 0.01)
		t.target = 0.0


## 慢镜强度 0..1：配乐压低通并略降音量。音效不受影响。
## 需要持续调用；没暂停却超过 SLOW_HOLD 没人调用（战场被换掉了）就自动回到 0。
func set_slowmo(amount: float) -> void:
	_slow_target = clampf(amount, 0.0, 1.0)
	_slow_set_at = Clock.real_time


## 运笔摩擦声：speed 为笔尖速度（逻辑单位每秒），0 表示停笔。停笔超过 80 毫秒后淡出。
func brush_loop(speed: float) -> void:
	if speed > 0.0:
		_brush_p = clampf(speed / BRUSH_FULL_SPEED, 0.0, 1.0)
		_brush_moved_at = Clock.real_time


func _process(_delta: float) -> void:
	# 用真实时间，淡入淡出不跟着慢镜和顿帧变慢。
	var dt: float = Clock.real_delta
	_update_slowmo(dt)
	_update_music(dt)
	_update_brush(dt)


func _update_slowmo(dt: float) -> void:
	if get_tree().paused:
		# 暂停时战场不再调用 set_slowmo，保持暂停前的值。
		_slow_set_at = Clock.real_time
	elif Clock.real_time - _slow_set_at > SLOW_HOLD:
		_slow_target = 0.0
	_slow = lerpf(_slow, _slow_target, 1.0 - exp(-14.0 * dt))
	if absf(_slow - _slow_target) < 0.002:
		_slow = _slow_target
	if _music_filter != null:
		# 按对数插值，听感上压得均匀。
		_music_filter.cutoff_hz = SLOW_CUTOFF_OPEN * pow(SLOW_CUTOFF_CLOSED / SLOW_CUTOFF_OPEN, _slow)


func _update_music(dt: float) -> void:
	for id: StringName in _tracks:
		var t: Track = _tracks[id]
		if not t.player.playing:
			continue
		t.level = move_toward(t.level, t.target, t.rate * dt)
		if t.level <= 0.0 and t.target <= 0.0:
			t.player.stop()
			continue
		t.player.volume_db = MUSIC_DB + linear_to_db(maxf(t.level, 0.0001)) + SLOW_MUSIC_DB * _slow


func _update_brush(dt: float) -> void:
	if _brush == null:
		return
	var moving: bool = not get_tree().paused and Clock.real_time - _brush_moved_at <= BRUSH_HOLD
	var target: float = BRUSH_GAIN * sqrt(_brush_p) if moving else 0.0
	if moving and not _brush.playing:
		_brush_gain = 0.0
		_brush.volume_db = -80.0
		_brush.play()
	if not _brush.playing:
		return
	_brush_gain = lerpf(_brush_gain, target, 1.0 - exp(-dt / 0.025))
	if moving and _brush_filter != null:
		var cutoff: float = 1800.0 + 9400.0 * _brush_p
		_brush_filter.cutoff_hz = lerpf(_brush_filter.cutoff_hz, cutoff, 1.0 - exp(-dt / 0.034))
	if not moving and _brush_gain < 0.001:
		_brush.stop()
		return
	_brush.volume_db = linear_to_db(maxf(_brush_gain, 0.0001))


func _pan_bus(pan_x: float) -> StringName:
	if pan_x < 0.0:
		return &"SFX"
	var side: float = clampf(pan_x / FIELD_W * 2.0 - 1.0, -1.0, 1.0)
	return PAN_BUSES[roundi(side * 2.0) + 2]


func _warn_once(key: StringName, text: String) -> void:
	if _warned.has(key):
		return
	_warned[key] = true
	push_warning("[audio] " + text)


func _find_lowpass(bus: StringName) -> AudioEffectLowPassFilter:
	var idx: int = AudioServer.get_bus_index(bus)
	if idx >= 0:
		for i: int in range(AudioServer.get_bus_effect_count(idx)):
			var fx: AudioEffect = AudioServer.get_bus_effect(idx, i)
			if fx is AudioEffectLowPassFilter:
				return fx
	push_warning("[audio] 总线 %s 上没有低通效果" % bus)
	return null


func _build_cues() -> void:
	# 参数顺序：文件名（不含扩展名）、默认分贝、同时发声数、音高随机（半音）、音量随机（分贝）、基准音高。
	var shot: Layer = _layer(_numbered("shot_red", 4), -12.0, 3, 1.0, 1.0)
	# 源录音第一、三段重，第二、四段轻，顺序播放保住这个起伏。
	(shot.players[0].stream as AudioStreamRandomizer).playback_mode = AudioStreamRandomizer.PLAYBACK_SEQUENTIAL
	_cue(&"shot", 0.06, [shot])
	_cue(&"hit", 0.1, [_layer(_numbered("hit", 4), -8.0, 3, 1.5, 1.5)])

	_cue(&"explode_s", 0.045, [_layer(_numbered("explode_s", 4), -4.5, 4, 1.2, 1.5)])
	_cue(&"explode_m", 0.08, [_layer(_numbered("explode_m", 3), -2.0, 3, 1.0, 1.0)])
	_cue(&"explode_l", 0.12, [_layer(_numbered("explode_l", 3), -1.0, 3, 0.7, 1.0)])
	_cue(&"player_hit", 0.2, [
		_layer(_numbered("fracture", 2), -2.0, 2, 0.3, 0.0, 0.92),
		_layer(_numbered("explode_l", 3), -7.0, 2, 0.3, 0.0, 0.85),
	])

	_cue(&"brush_start", 0.1, [
		_layer(_numbered("brush_start", 2), -3.0, 2, 0.6, 0.5),
		_layer(["bullet_time_1"], -7.0, 1, 0.0, 0.0),
	])
	_cue(&"brush_release", 0.1, [_layer(_numbered("brush_release", 2), -6.0, 2, 0.6, 0.5)])
	_cue(&"slash", 0.06, [_layer(_numbered("slash", 3), 0.5, 3, 1.0, 1.0)])
	_cue(&"ricochet", 0.05, [_layer(_numbered("ricochet", 4), -2.5, 3, 1.5, 1.5)])
	_cue(&"graze", 0.07, [_layer(_numbered("graze", 3), 0.5, 2, 1.0, 1.0)])

	_cue(&"menu_move", 0.04, [_layer(_numbered("menu_move", 2), 2.0, 2, 0.3, 0.5)])
	_cue(&"menu_select", 0.08, [_layer(["menu_ok_1"], 3.0, 2, 0.0, 0.0)])
	_cue(&"menu_back", 0.08, [_layer(["menu_back_1"], 5.0, 2, 0.0, 0.0)])

	_cue(&"warning", 0.5, [_layer(["warning_1"], -1.5, 1, 0.0, 0.0)])
	_cue(&"clear", 1.0, [_layer(["extend_1"], 4.0, 1, 0.0, 0.0)])


func _numbered(stem: String, count: int) -> Array[String]:
	var files: Array[String] = []
	for i: int in range(count):
		files.append("%s_%d" % [stem, i + 1])
	return files


func _layer(files: Array, db: float, voices: int, semitones: float, volume_db: float,
		pitch: float = 1.0) -> Layer:
	var rnd := AudioStreamRandomizer.new()
	rnd.random_pitch_semitones = semitones
	rnd.random_volume_offset_db = volume_db
	for file: String in files:
		var stream: AudioStream = load(SFX_DIR + file + ".ogg") as AudioStream
		if stream == null:
			push_warning("[audio] 缺音效文件：%s" % file)
			continue
		rnd.add_stream(-1, stream)
	var layer := Layer.new()
	layer.db = db
	for i: int in range(voices):
		var p := AudioStreamPlayer.new()
		p.stream = rnd
		p.pitch_scale = pitch
		p.bus = &"SFX"
		add_child(p)
		layer.players.append(p)
	return layer


func _cue(sfx: StringName, gap: float, layers: Array) -> void:
	var cue := Cue.new()
	cue.gap = gap
	cue.layers.assign(layers)
	_cues[sfx] = cue


func _build_brush() -> void:
	var stream: AudioStreamOggVorbis = load(SFX_DIR + "brush_loop_1.ogg") as AudioStreamOggVorbis
	if stream == null:
		push_warning("[audio] 缺运笔循环文件")
		return
	stream.loop = true
	_brush = AudioStreamPlayer.new()
	_brush.stream = stream
	_brush.bus = &"Brush"
	add_child(_brush)


func _build_track(track: StringName) -> void:
	var stream: AudioStreamOggVorbis = load(MUSIC_DIR + track + ".ogg") as AudioStreamOggVorbis
	if stream == null:
		push_warning("[audio] 缺配乐文件：%s" % track)
		return
	stream.loop = true
	var t := Track.new()
	t.player = AudioStreamPlayer.new()
	t.player.stream = stream
	t.player.bus = &"Music"
	add_child(t.player)
	_tracks[track] = t
