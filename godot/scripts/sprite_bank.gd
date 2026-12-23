class_name SpriteBank
extends RefCounted

## 离线烘焙精灵与 4px 碰撞遮罩加载器（对应原版 src/gl/atlas.ts）
## 直接加载 tools/godot/bake-assets.mjs 生成的 PNG 图集、发光层与二进制遮罩，
## 保持与原版一致的逻辑宽高、pivot、锚点（anchors）和逐像素碰撞判定。

const BAKED_ROOT := "res://assets/baked"
const MASK_CELL := 4.0

var sprites: Dictionary = {} # id -> Dictionary(meta + tex + glow_tex + mask)
var extras: Dictionary = {}  # filename -> Texture2D
var loaded_count := 0


func load_all() -> void:
	sprites.clear()
	extras.clear()
	loaded_count = 0

	var manifest_path := BAKED_ROOT + "/sprites.json"
	if not FileAccess.file_exists(manifest_path):
		push_error("[SpriteBank] 缺少烘焙清单: " + manifest_path)
		return

	var json := JSON.new()
	var err := json.parse(FileAccess.get_file_as_string(manifest_path))
	if err != OK:
		push_error("[SpriteBank] sprites.json 解析失败: " + json.get_error_message())
		return

	var data: Dictionary = json.data
	var sprite_dict: Dictionary = data.get("sprites", {})
	for id in sprite_dict.keys():
		var meta: Dictionary = sprite_dict[id]
		var tex := _load_tex("%s/sprites/%s.png" % [BAKED_ROOT, id])
		if tex == null:
			continue
		var glow_tex: Texture2D = null
		if meta.get("hasGlow", false):
			glow_tex = _load_tex("%s/sprites/%s_glow.png" % [BAKED_ROOT, id])
		var mask_bytes := PackedByteArray()
		var mask_path := "%s/masks/%s.bin" % [BAKED_ROOT, id]
		if FileAccess.file_exists(mask_path):
			mask_bytes = FileAccess.get_file_as_bytes(mask_path)

		sprites[id] = {
			"id": id,
			"w": float(meta.get("w", 40.0)),
			"h": float(meta.get("h", 40.0)),
			"frames": int(meta.get("frames", 1)),
			"frame_w": int(meta.get("frameW", tex.get_width())),
			"frame_h": int(meta.get("frameH", tex.get_height())),
			"pivot": Vector2(float(meta.get("pivot", [0, 0])[0]), float(meta.get("pivot", [0, 0])[1])),
			"anchors": meta.get("anchors", {}),
			"radius": float(meta.get("radius", 16.0)),
			"mask_w": int(meta.get("maskW", 1)),
			"mask_h": int(meta.get("maskH", 1)),
			"mask_r": float(meta.get("maskR", 16.0)),
			"tex": tex,
			"glow_tex": glow_tex,
			"mask": mask_bytes,
		}
		loaded_count += 1

	for name in [
		"bridge_landscape.png",
		"bridge_anchor_left.png",
		"bridge_anchor_left_lit.png",
		"bridge_anchor_right.png",
		"bridge_anchor_right_lit.png",
		"bridge_worker_0.png",
		"bridge_worker_1.png",
		"bridge_worker_2.png",
	]:
		var t := _load_tex("%s/%s" % [BAKED_ROOT, name])
		if t != null:
			extras[name] = t


func _load_tex(res_path: String) -> Texture2D:
	if ResourceLoader.exists(res_path):
		var loaded := load(res_path)
		if loaded is Texture2D:
			return loaded
	# Fallback direct image load (works even before editor import cache)
	var abs_path := ProjectSettings.globalize_path(res_path)
	if FileAccess.file_exists(abs_path):
		var img := Image.load_from_file(abs_path)
		if img != null and not img.is_empty():
			return ImageTexture.create_from_image(img)
	return null


func get_sprite(id: String) -> Dictionary:
	return sprites.get(id, {})


func get_extra(filename: String) -> Texture2D:
	return extras.get(filename, null)


func get_anchor(id: String, anchor_name: String, fallback: Vector2 = Vector2.ZERO) -> Vector2:
	var sp: Dictionary = sprites.get(id, {})
	if sp.is_empty():
		return fallback
	var anchors: Dictionary = sp["anchors"]
	if anchors.has(anchor_name):
		var a = anchors[anchor_name]
		return Vector2(float(a[0]), float(a[1]))
	return fallback


func draw_sprite(
	canvas: CanvasItem,
	id: String,
	pos: Vector2,
	frame: int = 0,
	rot: float = 0.0,
	scale: Vector2 = Vector2.ONE,
	modulate: Color = Color.WHITE,
	glow_boost: float = 0.0
) -> void:
	var sp: Dictionary = sprites.get(id, {})
	if sp.is_empty():
		return
	var tex: Texture2D = sp["tex"]
	var frames: int = sp["frames"]
	var f := posmod(frame, maxi(frames, 1))
	var fw := float(sp["frame_w"])
	var fh := float(sp["frame_h"])
	var src_rect := Rect2(f * fw, 0.0, fw, fh)
	var w: float = sp["w"]
	var h: float = sp["h"]
	var pivot: Vector2 = sp["pivot"]
	var dst_rect := Rect2(-w * 0.5 - pivot.x, -h * 0.5 - pivot.y, w, h)

	canvas.draw_set_transform(pos, rot, scale)
	canvas.draw_texture_rect_region(tex, dst_rect, src_rect, modulate)

	var glow_tex: Texture2D = sp["glow_tex"]
	if glow_tex != null and glow_boost > 0.01:
		var gcol := Color(modulate.r * glow_boost, modulate.g * glow_boost, modulate.b * glow_boost, modulate.a)
		canvas.draw_texture_rect_region(glow_tex, dst_rect, src_rect, gcol)

	canvas.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


## 4px 像素遮罩点圆碰撞检测（对应原版 Enemy.hitTest，保持同一判定精度）
func hit_test_mask(id: String, entity_pos: Vector2, point: Vector2, radius: float, scale_x: float = 1.0, scale_y: float = 1.0) -> bool:
	var sp: Dictionary = sprites.get(id, {})
	if sp.is_empty():
		return entity_pos.distance_squared_to(point) <= (18.0 + radius) * (18.0 + radius)

	var mask_r: float = sp["mask_r"] * maxf(absf(scale_x), absf(scale_y))
	var coarse := mask_r + radius
	if entity_pos.distance_squared_to(point) > coarse * coarse:
		return false

	var mask: PackedByteArray = sp["mask"]
	if mask.is_empty():
		return entity_pos.distance_squared_to(point) <= (float(sp["radius"]) + radius) ** 2

	var lx := (point.x - entity_pos.x) / (scale_x if absf(scale_x) > 0.01 else 1.0) + float(sp["pivot"].x)
	var ly := (point.y - entity_pos.y) / (scale_y if absf(scale_y) > 0.01 else 1.0) + float(sp["pivot"].y)
	var w: float = sp["w"]
	var h: float = sp["h"]
	var mw: int = sp["mask_w"]
	var mh: int = sp["mask_h"]
	var r_cells := int(ceil(radius / MASK_CELL))
	var cx := int(floor((lx + w * 0.5) / MASK_CELL))
	var cy := int(floor((ly + h * 0.5) / MASK_CELL))

	for dy in range(-r_cells, r_cells + 1):
		var gy := cy + dy
		if gy < 0 or gy >= mh:
			continue
		for dx in range(-r_cells, r_cells + 1):
			var gx := cx + dx
			if gx < 0 or gx >= mw:
				continue
			if mask[gy * mw + gx] != 0:
				return true
	return false
