extends Node2D
## 战场（占位，下一步补全）。

func _ready() -> void:
	Game.stage = self
	var s := Sprite2D.new()
	s.texture = load("res://assets/sprites/kite.png")
	s.hframes = 16
	s.scale = Vector2(0.5, 0.5)
	s.position = Vector2(450, 400)
	add_child(s)
	var hot := Sprite2D.new()
	hot.texture = load("res://assets/textures/glow_dot.png")
	hot.position = Vector2(450, 700)
	hot.modulate = Color(6.0, 2.4, 0.5)
	add_child(hot)


func _process(delta: float) -> void:
	Game.scroll += Game.SCROLL_SPEED * delta
	Game.stage_time += delta
