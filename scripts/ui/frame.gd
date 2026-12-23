extends Control
## 两侧栏和战场上的文字：章节、分数、连击、墨量、残机、操作表，以及章节卡和底部提示。
## 只读 Game 的数据、只连 Game 的信号。

const PAPER: Color = Color(0.925, 0.902, 0.824)
const GOLD: Color = Color(0.788, 0.643, 0.361)
const RED: Color = Color(0.824, 0.29, 0.196)
const LIFE_LOST: Color = Color(0.42, 0.40, 0.36)
## 连击归零时连击栏的透明度；再低，「连击」「倍率」两个小字在深底上就看不清了。
const COMBO_IDLE_ALPHA: float = 0.45
## 操作表在战斗中的位置，以及标题画面（上方没有墨量和残机）时的位置。
const KEYS_Y_BATTLE: float = 352.0
const KEYS_Y_TITLE: float = 0.0
const BANNER_FADE: float = 0.45
const HINT_FADE: float = 0.2
## 执笔提示在战场顶部。自机飞到这条线以上时提示让开（变淡），免得盖住自机。
const HINT_YIELD_Y: float = 200.0
const HINT_YIELD_ALPHA: float = 0.3
## 侧栏文字的栏宽、离战场边的正常间距、离窗口边至少留多少。
const COLUMN_W: float = 272.0
const COLUMN_INSET: float = 40.0
const COLUMN_OUTER_MIN: float = 10.0
const LIFE_TEX: Texture2D = preload("res://assets/ui/life.png")
const LIFE_LOST_TEX: Texture2D = preload("res://assets/ui/life_lost.png")

@onready var _left_side: Control = $LeftSide
@onready var _left_column: Control = $LeftSide/Column
@onready var _right_column: Control = $RightSide/Column
@onready var _battle_left: Control = %Battle
@onready var _battle_right: Control = %Battle2
@onready var _keys: Control = %Keys
@onready var _score: Label = %Score
@onready var _combo: Control = %Combo
@onready var _combo_value: Label = %ComboValue
@onready var _mult_value: Label = %MultValue
@onready var _lives: Control = %Lives
@onready var _lives_count: Label = %LivesCount
@onready var _field: Control = $Field
@onready var _banner: Control = %Banner
@onready var _banner_title: Label = %BannerTitle
@onready var _banner_rule: ColorRect = %BannerRule
@onready var _banner_sub: Label = %BannerSub
@onready var _hint: Control = %Hint
@onready var _hint_text: Label = %HintText
@onready var _hint_band: Control = %Band

var _banner_y: float = 0.0
var _banner_tween: Tween = null
var _hint_tween: Tween = null
## 连击刚增加、残机刚减少时的闪亮余量，1 到 0。
var _combo_flash: float = 0.0
var _life_flash: float = 0.0
var _lives_shown: int = Game.START_LIVES


func _ready() -> void:
	_banner_y = _banner.position.y
	resized.connect(_fit_columns)
	_fit_columns()
	Game.state_changed.connect(_on_state_changed)
	Game.score_changed.connect(_on_score_changed)
	Game.combo_changed.connect(_on_combo_changed)
	Game.lives_changed.connect(_on_lives_changed)
	Game.banner_requested.connect(_on_banner_requested)
	Game.hint_changed.connect(_on_hint_changed)
	Game.pause_changed.connect(_on_pause_changed)
	_on_score_changed(Game.score)
	_on_combo_changed(Game.combo)
	_on_lives_changed(Game.lives)
	_life_flash = 0.0
	_on_state_changed(Game.state)


func _process(_delta: float) -> void:
	var dt: float = Clock.real_delta
	_combo_flash = move_toward(_combo_flash, 0.0, dt * 4.0)
	_combo_value.self_modulate = PAPER.lerp(GOLD, _combo_flash)
	var want: float = 1.0 if Game.combo > 0 else COMBO_IDLE_ALPHA
	_combo.modulate.a = move_toward(_combo.modulate.a, want, dt * 5.0)
	if _hint.visible:
		_yield_hint(dt)
	if _life_flash > 0.0:
		_life_flash = move_toward(_life_flash, 0.0, dt * 1.2)
		_paint_lives()


## 淡入淡出改的是整个提示节点的透明度，这里只动两个子节点，两者互不覆盖。
func _yield_hint(dt: float) -> void:
	var near: bool = Game.player != null and Game.player.position.y < HINT_YIELD_Y
	var a: float = move_toward(_hint_text.modulate.a, HINT_YIELD_ALPHA if near else 1.0, dt * 5.0)
	_hint_text.modulate.a = a
	_hint_band.modulate.a = a


func _on_state_changed(state: StringName) -> void:
	var in_run: bool = state == &"play" or state == &"clear" or state == &"over"
	# 陈列室自己在两侧栏的位置放列表和说明，这里只留底色、画和边线。
	_left_column.visible = state != &"gallery"
	_right_column.visible = state != &"gallery"
	_battle_left.visible = in_run
	_battle_right.visible = in_run
	_keys.position.y = KEYS_Y_BATTLE if in_run else KEYS_Y_TITLE
	_field.show()
	_hide_banner()


## 窗口比 4:3 更窄时侧栏放不下正常间距，文字往战场一侧靠，不让外侧被裁。
func _fit_columns() -> void:
	var inset: float = minf(COLUMN_INSET, _left_side.size.x - COLUMN_W - COLUMN_OUTER_MIN)
	_left_column.offset_right = -inset
	_left_column.offset_left = -inset - COLUMN_W
	_right_column.offset_left = inset
	_right_column.offset_right = inset + COLUMN_W


## 暂停时把战场上的字收起来，免得和暂停菜单叠在一起。
func _on_pause_changed(paused: bool) -> void:
	_field.visible = not paused


func _on_score_changed(score: int) -> void:
	_score.text = str(score)


func _on_combo_changed(combo: int) -> void:
	if combo > 0:
		_combo_flash = 1.0
	_combo_value.text = str(combo)
	_mult_value.text = "×%.1f" % Game.combo_mult()


func _on_lives_changed(lives: int) -> void:
	if lives < _lives_shown:
		_life_flash = 1.0
	_lives_shown = lives
	_paint_lives()


## 三架以内画图标，失去的只留轮廓；更多时写数字。
func _paint_lives() -> void:
	var slots: int = _lives.get_child_count()
	_lives.visible = _lives_shown <= slots
	_lives_count.visible = not _lives.visible
	_lives_count.text = "×%d" % _lives_shown
	for i: int in slots:
		var icon: TextureRect = _lives.get_child(i) as TextureRect
		# 从左边开始失去，剩下的靠右，和栏宽右边对齐。
		var alive: bool = i >= slots - _lives_shown
		icon.texture = LIFE_TEX if alive else LIFE_LOST_TEX
		icon.self_modulate = RED if alive else LIFE_LOST
		if i == slots - _lives_shown - 1:
			icon.self_modulate = LIFE_LOST.lerp(PAPER, _life_flash)


func _on_banner_requested(title: String, subtitle: String, seconds: float) -> void:
	if _banner_tween != null:
		_banner_tween.kill()
	_banner_title.text = title
	_banner_sub.text = subtitle
	_banner_sub.visible = subtitle != ""
	_banner_rule.visible = subtitle != ""
	_banner.visible = true
	_banner.modulate.a = 0.0
	_banner.position.y = _banner_y + 16.0
	var fade: float = minf(BANNER_FADE, seconds * 0.3)
	_banner_tween = create_tween().set_ignore_time_scale(true)
	# 暂停时章节卡跟着停住，继续后把剩下的时间放完。
	_banner_tween.set_pause_mode(Tween.TWEEN_PAUSE_STOP)
	_banner_tween.tween_property(_banner, ^"modulate:a", 1.0, fade)
	_banner_tween.parallel().tween_property(_banner, ^"position:y", _banner_y, fade) \
			.set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	_banner_tween.tween_interval(maxf(0.0, seconds - fade * 2.0))
	_banner_tween.tween_property(_banner, ^"modulate:a", 0.0, fade)
	_banner_tween.tween_callback(_banner.hide)


func _hide_banner() -> void:
	if _banner_tween != null:
		_banner_tween.kill()
	_banner.hide()


func _on_hint_changed(text: String) -> void:
	if text == "" and not _hint.visible:
		return
	if text != "" and _hint.visible and text == _hint_text.text and _hint.modulate.a >= 1.0:
		return
	if _hint_tween != null:
		_hint_tween.kill()
	_hint_tween = create_tween().set_ignore_time_scale(true)
	if text == "":
		_hint_tween.tween_property(_hint, ^"modulate:a", 0.0, HINT_FADE)
		_hint_tween.tween_callback(_hint.hide)
		return
	if _hint.visible and _hint_text.text != text:
		# 换一句：先收掉旧的再出新的。
		_hint_tween.tween_property(_hint, ^"modulate:a", 0.0, HINT_FADE * 0.5)
		_hint_tween.tween_callback(_hint_text.set_text.bind(text))
	else:
		_hint_text.text = text
	_hint.show()
	_hint_tween.tween_property(_hint, ^"modulate:a", 1.0, HINT_FADE)
