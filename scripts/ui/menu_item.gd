extends Button
## 菜单项。选中与否只看焦点：鼠标移上来就取得焦点，这样键盘、手柄、鼠标永远只有一项高亮。

const INK: Color = Color(0.039, 0.055, 0.051)
const PAPER: Color = Color(0.925, 0.902, 0.824)
const STROKE_PAPER: Color = Color(0.80, 0.765, 0.67)
## 墨字压在浅色上会显细，换用略加粗的同一字体。
const PAPER_FONT: FontVariation = preload("res://scenes/ui/font_on_paper.tres")
const FADE_IN: float = 0.14
const FADE_OUT: float = 0.10

## true 用在浅底上（墨字，选中时墨笔衬底）；false 用在深底上（白字，选中时纸色衬底）。
@export var on_paper: bool = false

@onready var _stroke: TextureRect = $Stroke

var _tween: Tween = null
var _silent: bool = false


func _ready() -> void:
	focus_entered.connect(_on_focus_entered)
	focus_exited.connect(_on_focus_exited)
	mouse_entered.connect(_on_mouse_entered)
	pressed.connect(_on_pressed)
	_stroke.self_modulate = INK if on_paper else STROKE_PAPER
	_apply_font(false)
	self_modulate = _text_color(false)


## 屏幕刚出现时放置初始焦点，不出移动声。
func focus_silently() -> void:
	_silent = true
	grab_focus()
	_silent = false


func _text_color(selected: bool) -> Color:
	return PAPER if on_paper == selected else INK


func _apply_font(selected: bool) -> void:
	if _text_color(selected) == INK:
		add_theme_font_override(&"font", PAPER_FONT)
	else:
		remove_theme_font_override(&"font")


func _on_focus_entered() -> void:
	if not _silent:
		Audio.play(&"menu_move")
	_animate(true)


func _on_focus_exited() -> void:
	_animate(false)


func _on_mouse_entered() -> void:
	if not disabled and not has_focus():
		grab_focus()


func _on_pressed() -> void:
	Audio.play(&"menu_select")


## 选中时笔触从左往右铺开，离开时淡掉。
func _animate(selected: bool) -> void:
	if _tween != null:
		_tween.kill()
	_apply_font(selected)
	_tween = create_tween().set_parallel().set_ignore_time_scale(true)
	var t: float = FADE_IN if selected else FADE_OUT
	if selected:
		_stroke.scale.x = 0.55
		_tween.tween_property(_stroke, ^"scale:x", 1.0, t).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	_tween.tween_property(_stroke, ^"modulate:a", 1.0 if selected else 0.0, t * 0.6 if selected else t)
	_tween.tween_property(self, ^"self_modulate", _text_color(selected), t * 0.6)
