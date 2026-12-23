extends Node
## 时间调度。执笔慢镜和顿帧都靠 Engine.time_scale 实现，这样粒子、动画、补间会一起变慢。
## 两者同时出现时取乘积。需要真实时间的逻辑（自机移动、执笔计时、界面）读这里的 real_delta。

## 执笔时战场的时间倍率（网页版同值）。
const BRUSH_SCALE: float = 0.25
## 慢镜进入与退出的逼近速率（每真实秒）。
const BRUSH_IN_RATE: float = 14.0
const BRUSH_OUT_RATE: float = 7.0

## 本帧经过的真实时间（秒），不受慢镜与顿帧影响。
var real_delta: float = 1.0 / 60.0
## 本帧的「操作时间」：不受执笔慢镜影响，但顿帧时同样停住。自机移动用它。
var control_delta: float = 1.0 / 60.0
## 当前慢镜倍率，1 为正常，执笔时趋近 BRUSH_SCALE。
var brush_factor: float = 1.0
## 慢镜强度 0..1，给画面调色和音频低通用。
var slow_amount: float = 0.0
## 累计真实时间（秒）。
var real_time: float = 0.0
## 额外的整体倍率，1 为正常。特效陈列室的「慢放」用它，战斗里保持 1。
var extra_scale: float = 1.0

var _brush_on: bool = false
var _stop_left: float = 0.0
var _stop_scale: float = 1.0


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_priority = -1000


func _process(delta: float) -> void:
	var ts: float = Engine.time_scale
	real_delta = delta / ts if ts > 0.0001 else 1.0 / 60.0
	real_delta = minf(real_delta, 0.1)
	real_time += real_delta
	if get_tree().paused:
		control_delta = 0.0
		# 暂停时战场整个停住（World 是可暂停的），时间倍率放回 1，菜单的动画不跟着慢镜变慢；继续后下一帧重新算。
		Engine.time_scale = 1.0
		return
	var target: float = BRUSH_SCALE if _brush_on else 1.0
	var rate: float = BRUSH_IN_RATE if _brush_on else BRUSH_OUT_RATE
	brush_factor += (target - brush_factor) * (1.0 - exp(-rate * real_delta))
	if absf(brush_factor - target) < 0.002:
		brush_factor = target
	slow_amount = clampf((1.0 - brush_factor) / (1.0 - BRUSH_SCALE), 0.0, 1.0)
	var stop: float = 1.0
	if _stop_left > 0.0:
		_stop_left -= real_delta
		stop = _stop_scale
	control_delta = real_delta * stop
	Engine.time_scale = maxf(0.01, brush_factor * stop * extra_scale)


## 开关执笔慢镜。
func set_brush_slow(on: bool) -> void:
	_brush_on = on


## 顿帧：在 seconds 真实秒内把时间压到 scale 倍。重复触发时取较长的一次。
func hit_stop(seconds: float, scale: float = 0.05) -> void:
	if seconds > _stop_left:
		_stop_left = seconds
		_stop_scale = scale


## 回到正常时间（换场、暂停菜单返回标题时用）。
func reset() -> void:
	_brush_on = false
	_stop_left = 0.0
	brush_factor = 1.0
	slow_amount = 0.0
	extra_scale = 1.0
	Engine.time_scale = 1.0
