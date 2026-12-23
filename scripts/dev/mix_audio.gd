extends "res://scripts/core/audio.gd"
## 录音量混音时用的声音出口：行为和正式的完全一样，只多做两件事：
## 记下每次播放请求（放出来了还是被最短间隔吞掉），并让每种音效先经过一条自己的总线，方便单独录下来。
## 由 mix_tap.gd 换到 Audio 节点上，正式游玩用不到。

## 录音节点，由 mix_tap.gd 写入。
var tap: Node = null

var _cur: StringName = &""


func play(sfx: StringName, volume_scale: float = 1.0, pan_x: float = -1.0) -> void:
	_cur = sfx
	var cue: Cue = _cues.get(sfx)
	var before: float = cue.last if cue != null else 0.0
	super.play(sfx, volume_scale, pan_x)
	if tap != null and cue != null:
		tap.note(sfx, cue.last != before, pan_x)


func _pan_bus(pan_x: float) -> StringName:
	var base: StringName = super._pan_bus(pan_x)
	return tap.cue_bus(_cur, base) if tap != null else base
