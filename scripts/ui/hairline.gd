@tool
extends Control
## 细线：按屏幕像素取整后再画，任何分辨率下同一粗细的线看起来都一样粗。
## 粗细取自节点尺寸：vertical 为 true 时是宽，否则是高。

@export var color: Color = Color(0.788, 0.643, 0.361, 1.0)
@export var vertical: bool = false


func _ready() -> void:
	get_viewport().size_changed.connect(queue_redraw)
	item_rect_changed.connect(queue_redraw)


func _draw() -> void:
	var xf: Transform2D = get_viewport().get_final_transform() * get_global_transform_with_canvas()
	var axis: int = Vector2.AXIS_X if vertical else Vector2.AXIS_Y
	var px: float = xf.get_scale()[axis]
	if px <= 0.0:
		return
	var rect := Rect2(Vector2.ZERO, size)
	rect.position[axis] = (roundf(xf.origin[axis]) - xf.origin[axis]) / px
	rect.size[axis] = maxf(1.0, roundf(size[axis] * px)) / px
	draw_rect(rect, color)
