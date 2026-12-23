extends Control
## 陈列室的两侧文字：左边是列表和操作表，右边是当前这一项的说明。
## 版式与 scenes/ui/frame.tscn 的侧栏对齐：同样的栏宽、边距和标题位置。底色、画和边线由那边画。

const PAPER := Color(0.925, 0.902, 0.824)
const GOLD := Color(0.788, 0.643, 0.361)
const INK := Color(0.039, 0.055, 0.051)
const STROKE_PAPER := Color(0.80, 0.765, 0.67)
const STROKE_TEXTURE: Texture2D = preload("res://assets/ui/menu_stroke.png")
## 墨字压在浅色上会显细，换用略加粗的同一字体。
const INK_FONT: FontVariation = preload("res://scenes/ui/font_on_paper.tres")
const LIST_W: float = 272.0
const TEXT_MAX_W: float = 400.0
const INSET: float = 40.0
const OUTER_MIN: float = 10.0
const ROW_H: float = 44.0
## 说明栏够宽时，行话的中文和英文排在一行，否则英文放到下一行。
const ONE_LINE_W: float = 380.0
## 不能排在行首、不能留在行尾的标点。
const NOT_AT_START: String = "，。、；：！？）」』"
const NOT_AT_END: String = "（「『"

var _rows: Array[Button] = []
var _strokes: Array[TextureRect] = []
var _gallery: Gallery = null

@onready var _left: Control = %Left
@onready var _right: Control = %Right
@onready var _list: VBoxContainer = %List
@onready var _number: Label = %Number
@onready var _title: Label = %Title
@onready var _look: Label = %Look
@onready var _how: Label = %How
@onready var _terms: VBoxContainer = %Terms
@onready var _slow_state: Label = %SlowState


func _ready() -> void:
	resized.connect(_fit)
	_fit()
	show_slow(false)


## 按条目建列表。
func setup(gallery: Gallery) -> void:
	_gallery = gallery
	for i: int in range(gallery.items.size()):
		var row := Button.new()
		row.text = gallery.items[i].title
		row.custom_minimum_size = Vector2(LIST_W, ROW_H)
		row.alignment = HORIZONTAL_ALIGNMENT_LEFT
		row.focus_mode = Control.FOCUS_NONE
		row.action_mode = BaseButton.ACTION_MODE_BUTTON_PRESS
		row.add_theme_font_size_override(&"font_size", 26)
		row.pressed.connect(_on_row_pressed.bind(i))
		var stroke := TextureRect.new()
		stroke.texture = STROKE_TEXTURE
		stroke.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		stroke.show_behind_parent = true
		stroke.mouse_filter = Control.MOUSE_FILTER_IGNORE
		stroke.self_modulate = STROKE_PAPER
		stroke.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		stroke.offset_left = -16.0
		row.add_child(stroke)
		_list.add_child(row)
		_rows.append(row)
		_strokes.append(stroke)
		_paint_row(i, false)


func _on_row_pressed(i: int) -> void:
	Audio.play(&"menu_move")
	_gallery.select(i)


func show_item(index: int) -> void:
	for i: int in range(_rows.size()):
		_paint_row(i, i == index)
	var it: Exhibit = _gallery.items[index]
	_number.text = "%d / %d" % [index + 1, _rows.size()]
	_title.text = it.title
	_fit_text()
	for c: Node in _terms.get_children():
		_terms.remove_child(c)
		c.queue_free()
	for t: Array in it.terms:
		var pair := BoxContainer.new()
		pair.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var zh := Label.new()
		zh.theme_type_variation = &"LabelBody"
		zh.custom_minimum_size.x = 120.0
		zh.text = t[0]
		pair.add_child(zh)
		var en := Label.new()
		en.theme_type_variation = &"LabelSmall"
		en.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		en.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		en.text = t[1]
		pair.add_child(en)
		_terms.add_child(pair)
	_fit_terms()


func show_slow(on: bool) -> void:
	_slow_state.text = "开 · 四分之一" if on else "关"
	_slow_state.self_modulate = Color.WHITE if on else Color(0.72, 0.72, 0.72)


## 选中的一行：纸色笔触衬底、墨字。
func _paint_row(i: int, selected: bool) -> void:
	var row: Button = _rows[i]
	_strokes[i].visible = selected
	var normal: Color = INK if selected else PAPER
	var hover: Color = INK if selected else GOLD
	row.add_theme_color_override(&"font_color", normal)
	for key: StringName in [&"font_hover_color", &"font_pressed_color", &"font_hover_pressed_color"]:
		row.add_theme_color_override(key, hover)
	if selected:
		row.add_theme_font_override(&"font", INK_FONT)
	else:
		row.remove_theme_font_override(&"font")


## 侧栏宽度随窗口比例变：列表固定宽，说明栏有多宽用多宽（有上限）。边距规则同 frame.gd。
func _fit() -> void:
	var half: float = Game.PLAY_W * 0.5
	var side: float = size.x * 0.5 - half
	var inset: float = minf(INSET, side - LIST_W - OUTER_MIN)
	_left.offset_right = -half - inset
	_left.offset_left = -half - inset - LIST_W
	_right.offset_left = half + inset
	_right.offset_right = half + inset + clampf(side - inset - INSET, LIST_W, TEXT_MAX_W)
	if _gallery != null:
		_fit_text()
	_fit_terms()


func _fit_terms() -> void:
	var one_line: bool = _right.offset_right - _right.offset_left >= ONE_LINE_W
	for pair: BoxContainer in _terms.get_children():
		pair.vertical = not one_line
		pair.add_theme_constant_override(&"separation", 12 if one_line else 2)


func _fit_text() -> void:
	var it: Exhibit = _gallery.items[_gallery.index]
	_look.text = _wrap(it.look, _look)
	_how.text = _wrap(it.how, _how)


## 按栏宽把一段话折成几行，标点不落在行首。没有用 Label 的自动换行：导出的包里不带断行用的字典，
## 它会把句号单独甩到下一行开头。
func _wrap(text: String, label: Label) -> String:
	var font: Font = label.get_theme_font(&"font")
	var font_size: int = label.get_theme_font_size(&"font_size")
	var width: float = _right.offset_right - _right.offset_left
	var lines := PackedStringArray()
	var from: int = 0
	while from < text.length():
		var to: int = from + 1
		while to < text.length() and font.get_string_size(text.substr(from, to - from + 1), HORIZONTAL_ALIGNMENT_LEFT, -1.0, font_size).x <= width:
			to += 1
		# 断在不该断的地方时，把前面的字一起带到下一行。
		while to < text.length() and to > from + 1 and not _can_break(text, to):
			to -= 1
		lines.append(text.substr(from, to - from))
		from = to
	return "\n".join(lines)


## 第 i 个字能不能当行首。英文单词和「斩 ×2」这类带空格的词不拆开。
func _can_break(text: String, i: int) -> bool:
	if NOT_AT_START.contains(text[i]) or NOT_AT_END.contains(text[i - 1]) or text[i] == " ":
		return false
	return text.unicode_at(i - 1) > 255 or text.unicode_at(i) > 255
