extends Node
## 整局状态和对外信号。界面只读这里的数据、只连这里的信号，不直接碰战场节点。

## 状态切换：&"title" 标题、&"play" 战斗、&"clear" 通关结算、&"over" 失败结算、&"gallery" 特效陈列室。
signal state_changed(state: StringName)
signal score_changed(score: int)
signal combo_changed(combo: int)
signal lives_changed(lives: int)
## 墨量 0..1。
signal ink_changed(ink: float)
## 是否正在执笔。
signal brush_changed(drawing: bool)
## 章节卡等大字横幅：标题、副标题、显示秒数。
signal banner_requested(title: String, subtitle: String, seconds: float)
## 战场下方的一行提示；空字符串表示收起。
signal hint_changed(text: String)
## 一局结束时发出，stats 见 make_stats()。
signal run_finished(stats: Dictionary)
signal pause_changed(paused: bool)

## 战场逻辑尺寸（与网页版一致），原点在左上，x 向右，y 向下。
const PLAY_W: float = 900.0
const PLAY_H: float = 1200.0
## 背景卷动速度（逻辑单位每秒）。
const SCROLL_SPEED: float = 60.0
## 开局残机数。数到 0 后再中弹才失败，所以一共能飞 START_LIVES + 1 架。
const START_LIVES: int = 3
## 起笔所需的最低墨量。
const MIN_INK: float = 0.238

var state: StringName = &"boot"
var score: int = 0
var combo: int = 0
var max_combo: int = 0
var lives: int = START_LIVES
var ink: float = 1.0
var kills: int = 0
var strokes: int = 0
var bullets_cut: int = 0
var deaths: int = 0
## 背景已卷动的距离（逻辑单位）。
var scroll: float = 0.0
## 本局已进行的战场时间（秒，受慢镜影响）。
var stage_time: float = 0.0
## 开发用：不会中弹。
var god_mode: bool = false
## 是否正在执笔（由笔画脚本通过 set_drawing 写入）。
var drawing: bool = false

## 当前战场节点，由战场自己登记。
var stage: Node2D = null
## 当前自机节点，由战场登记；没有自机时为 null。
var player: Node2D = null


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed(&"fullscreen"):
		toggle_fullscreen()
	elif event.is_action_pressed(&"pause") and (state == &"play" or state == &"gallery"):
		set_paused(not get_tree().paused)


## 战斗中切到别的窗口就打开暂停菜单，回来后由玩家自己选继续。截图工具运行时窗口本来就没有焦点，不管它。
func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_WINDOW_FOCUS_OUT and state == &"play" and not Capture.active:
		set_paused(true)


func _set_state(s: StringName) -> void:
	state = s
	state_changed.emit(s)


## 开一局。
func start_run() -> void:
	get_tree().paused = false
	Clock.reset()
	score = 0
	combo = 0
	max_combo = 0
	lives = START_LIVES
	ink = 1.0
	kills = 0
	strokes = 0
	bullets_cut = 0
	deaths = 0
	stage_time = 0.0
	drawing = false
	score_changed.emit(score)
	combo_changed.emit(combo)
	lives_changed.emit(lives)
	ink_changed.emit(ink)
	hint_changed.emit("")
	_set_state(&"play")


## 结束一局：cleared 为 true 是打完，false 是残机用尽。
func finish_run(cleared: bool) -> void:
	if state != &"play":
		return
	Clock.reset()
	hint_changed.emit("")
	_set_state(&"clear" if cleared else &"over")
	run_finished.emit(make_stats(cleared))


func to_title() -> void:
	get_tree().paused = false
	pause_changed.emit(false)
	Clock.reset()
	hint_changed.emit("")
	_set_state(&"title")


func open_gallery() -> void:
	get_tree().paused = false
	Clock.reset()
	hint_changed.emit("")
	_set_state(&"gallery")


func set_paused(p: bool) -> void:
	if p == get_tree().paused:
		return
	get_tree().paused = p
	pause_changed.emit(p)


func quit_game() -> void:
	get_tree().quit()


func toggle_fullscreen() -> void:
	var w: Window = get_window()
	if w.mode == Window.MODE_FULLSCREEN or w.mode == Window.MODE_EXCLUSIVE_FULLSCREEN:
		w.mode = Window.MODE_WINDOWED
		var screen: Vector2i = DisplayServer.screen_get_size(w.current_screen)
		w.size = Vector2i(int(screen.x * 0.7), int(screen.y * 0.7))
		w.move_to_center()
	else:
		w.mode = Window.MODE_FULLSCREEN


func make_stats(cleared: bool) -> Dictionary:
	return {
		"cleared": cleared,
		"score": score,
		"kills": kills,
		"strokes": strokes,
		"bullets_cut": bullets_cut,
		"max_combo": max_combo,
		"deaths": deaths,
		"time": stage_time,
	}


func add_score(points: int) -> void:
	if points == 0:
		return
	score += points
	score_changed.emit(score)


func add_combo(n: int = 1) -> void:
	combo += n
	max_combo = maxi(max_combo, combo)
	combo_changed.emit(combo)


func break_combo() -> void:
	if combo != 0:
		combo = 0
		combo_changed.emit(combo)


## 连击带来的得分倍率（每 10 连 +0.1，封顶 2 倍）。
func combo_mult() -> float:
	return minf(2.0, 1.0 + floorf(combo / 10.0) * 0.1)


func set_ink(v: float) -> void:
	v = clampf(v, 0.0, 1.0)
	if not is_equal_approx(v, ink):
		ink = v
		ink_changed.emit(ink)


func add_ink(d: float) -> void:
	set_ink(ink + d)


func set_lives(n: int) -> void:
	lives = n
	lives_changed.emit(lives)


func set_drawing(on: bool) -> void:
	if on != drawing:
		drawing = on
		brush_changed.emit(on)


func set_hint(text: String) -> void:
	hint_changed.emit(text)


func show_banner(title: String, subtitle: String = "", seconds: float = 3.0) -> void:
	banner_requested.emit(title, subtitle, seconds)
