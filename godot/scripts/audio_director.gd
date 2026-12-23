class_name AudioDirector
extends Node

## 音频总控（移植自 src/audio/engine.ts + samples.ts）
## - 全真实录音 OGG，禁止合成电子音与低频噗声
## - 四总线结构（Music / Combat / Hero / Voice -> Master Limiter）
## - 执笔子弹时间压低 Combat 低通滤波器；对白与大招自动让位配乐与远处爆炸

const AUDIO_ROOT := "res://assets/audio"

const TAKES := {
	"shot_red": 4, "shot_blue": 4, "shot_purple": 4,
	"hit": 4, "hit_armor": 2, "ricochet": 2,
	"explode_s": 3, "explode_m": 2, "explode_l": 2,
	"slash": 3, "graze": 3, "item": 2, "medal": 2,
	"brush_start": 2, "brush_release": 2, "brush_loop": 1, "bullet_time": 1,
	"bridge_break": 1, "water": 2, "roar": 1, "plank": 1, "safe": 3,
	"guard": 1, "counter": 1, "counter_success": 1, "counter_fail": 1,
	"seal": 1, "rush": 1, "warning": 1, "extend": 1,
	"mantra_start": 1, "mantra_hit": 3, "mantra_finale": 1,
	"bomb_red": 1, "bomb_blue": 1, "bomb_purple": 1,
	"menu_move": 2, "menu_ok": 1, "menu_back": 1,
}

const HERO_CLIPS := {
	"brush_start": true, "brush_release": true, "bullet_time": true,
	"slash": true, "graze": true, "guard": true, "counter": true,
	"counter_success": true, "counter_fail": true, "seal": true, "rush": true,
	"safe": true, "plank": true, "mantra_start": true, "mantra_hit": true,
	"mantra_finale": true, "bomb_red": true, "bomb_blue": true, "bomb_purple": true,
	"menu_move": true, "menu_ok": true, "menu_back": true, "extend": true,
}

var _music_a: AudioStreamPlayer
var _music_b: AudioStreamPlayer
var _active_music_a := true
var _current_track := ""
var _music_streams: Dictionary = {}
var _sfx_streams: Dictionary = {}
var _voice_streams: Dictionary = {}
var _sfx_pool: Array[AudioStreamPlayer] = []
var _sfx_cursor := 0
var _take_cursor: Dictionary = {}
var _last_play_ms: Dictionary = {}
var _voice_player: AudioStreamPlayer
var _brush_loop: AudioStreamPlayer

var _duck_action_until := 0.0
var _duck_voice_until := 0.0
var _duck_spell_until := 0.0
var _brush_lp_target := 18000.0
var _brush_lp_current := 18000.0
var _elapsed := 0.0
var _muted := false


func _ready() -> void:
	_muted = DisplayServer.get_name() == "headless"

	_music_a = AudioStreamPlayer.new()
	_music_a.bus = &"Music"
	add_child(_music_a)

	_music_b = AudioStreamPlayer.new()
	_music_b.bus = &"Music"
	add_child(_music_b)

	_voice_player = AudioStreamPlayer.new()
	_voice_player.bus = &"Voice"
	add_child(_voice_player)

	_brush_loop = AudioStreamPlayer.new()
	_brush_loop.bus = &"Hero"
	add_child(_brush_loop)

	for i in range(20):
		var p := AudioStreamPlayer.new()
		p.bus = &"Combat"
		add_child(p)
		_sfx_pool.append(p)

	_preload_audio()


func _load_ogg(res_path: String, loop: bool = false) -> AudioStream:
	if ResourceLoader.exists(res_path):
		var res := load(res_path)
		if res is AudioStreamOggVorbis:
			res.loop = loop
			return res
	var abs_path := ProjectSettings.globalize_path(res_path)
	if FileAccess.file_exists(abs_path):
		var stream := AudioStreamOggVorbis.load_from_file(abs_path)
		if stream != null:
			stream.loop = loop
			return stream
	return null


func _preload_audio() -> void:
	for id in ["title", "stage1", "raid", "clear"]:
		var s := _load_ogg("%s/music/%s.ogg" % [AUDIO_ROOT, id], id != "clear")
		if s != null:
			_music_streams[id] = s

	for clip in TAKES.keys():
		var count: int = TAKES[clip]
		var arr: Array[AudioStream] = []
		for i in range(1, count + 1):
			var s := _load_ogg("%s/sfx/%s_%d.ogg" % [AUDIO_ROOT, clip, i], clip == "brush_loop")
			if s != null:
				arr.append(s)
		if not arr.is_empty():
			_sfx_streams[clip] = arr

	for vid in ["xiaoman-bridge", "xiaoman-cross", "xiaoman-clear", "xiaoman-guard", "xiaoman-cut", "worker-tow"]:
		var s := _load_ogg("%s/voice/%s.ogg" % [AUDIO_ROOT, vid], false)
		if s != null:
			_voice_streams[vid] = s


func play_music(track_id: String, fade_sec: float = 0.8) -> void:
	if _muted or track_id == _current_track:
		return
	var stream: AudioStream = _music_streams.get(track_id, null)
	if stream == null:
		return
	_current_track = track_id

	var incoming := _music_b if _active_music_a else _music_a
	var outgoing := _music_a if _active_music_a else _music_b
	_active_music_a = not _active_music_a

	incoming.stream = stream
	incoming.volume_db = -36.0
	incoming.play()

	var tw := create_tween().set_parallel(true)
	tw.tween_property(incoming, "volume_db", -2.5, maxf(fade_sec, 0.1))
	if outgoing.playing:
		tw.tween_property(outgoing, "volume_db", -42.0, maxf(fade_sec, 0.1)).finished.connect(outgoing.stop)


func play_sfx(clip: String, vol_db: float = 0.0, pitch_jitter: float = 0.04, min_gap_ms: int = 35) -> void:
	if _muted:
		return
	var arr = _sfx_streams.get(clip, null)
	if arr == null or arr.is_empty():
		return
	var now_ms := Time.get_ticks_msec()
	var prev_ms: int = _last_play_ms.get(clip, -9999)
	if now_ms - prev_ms < min_gap_ms:
		return
	_last_play_ms[clip] = now_ms

	var idx: int = _take_cursor.get(clip, 0) % arr.size()
	_take_cursor[clip] = idx + 1

	var player := _sfx_pool[_sfx_cursor]
	_sfx_cursor = (_sfx_cursor + 1) % _sfx_pool.size()
	player.bus = &"Hero" if HERO_CLIPS.has(clip) else &"Combat"
	player.stream = arr[idx]
	player.volume_db = vol_db
	player.pitch_scale = 1.0 + randf_range(-pitch_jitter, pitch_jitter)
	player.play()


func play_voice(voice_id: String, hold_sec: float = 2.0) -> void:
	if _muted:
		return
	var stream: AudioStream = _voice_streams.get(voice_id, null)
	if stream == null:
		return
	_voice_player.stream = stream
	_voice_player.play()
	_duck_voice_until = maxf(_duck_voice_until, _elapsed + hold_sec)


func trigger_focus_cue(kind: String, hold_sec: float) -> void:
	if kind == "spell":
		_duck_spell_until = maxf(_duck_spell_until, _elapsed + hold_sec)
	elif kind == "action":
		_duck_action_until = maxf(_duck_action_until, _elapsed + hold_sec)


func set_brush_active(active: bool) -> void:
	_brush_lp_target = 1550.0 if active else 18000.0
	if _muted:
		return
	if active:
		var arr = _sfx_streams.get("brush_loop", null)
		if arr != null and not arr.is_empty() and not _brush_loop.playing:
			_brush_loop.stream = arr[0]
			_brush_loop.volume_db = -10.0
			_brush_loop.play()
	elif _brush_loop.playing:
		_brush_loop.stop()


func _process(delta: float) -> void:
	_elapsed += delta
	var combat_idx := AudioServer.get_bus_index(&"Combat")
	var music_idx := AudioServer.get_bus_index(&"Music")
	if combat_idx < 0 or music_idx < 0:
		return

	# Smooth Combat bus LowPass during bullet-time
	_brush_lp_current = lerpf(_brush_lp_current, _brush_lp_target, clampf(delta * 10.0, 0.0, 1.0))
	if AudioServer.get_bus_effect_count(combat_idx) > 0:
		var fx := AudioServer.get_bus_effect(combat_idx, 0)
		if fx is AudioEffectLowPassFilter:
			fx.cutoff_hz = _brush_lp_current

	# Dynamic ducking matching src/audio/engine.ts
	var voice_on := _elapsed < _duck_voice_until
	var action_on := _elapsed < _duck_action_until
	var spell_on := _elapsed < _duck_spell_until

	var target_combat_db := -1.0
	if spell_on:
		target_combat_db = -9.5
	elif voice_on or action_on:
		target_combat_db = -6.0

	var target_music_db := -3.0
	if voice_on:
		target_music_db = -7.5
	elif action_on:
		target_music_db = -5.5

	AudioServer.set_bus_volume_db(combat_idx, lerpf(AudioServer.get_bus_volume_db(combat_idx), target_combat_db, clampf(delta * 8.0, 0.0, 1.0)))
	AudioServer.set_bus_volume_db(music_idx, lerpf(AudioServer.get_bus_volume_db(music_idx), target_music_db, clampf(delta * 6.0, 0.0, 1.0)))
