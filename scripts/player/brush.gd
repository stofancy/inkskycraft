class_name Brush
extends Node2D
## 执笔：按住画一笔，战场放慢到四分之一。松手时，笔迹扫过的敌弹被截断并化成墨矢反击；一道刀光从起笔端
## 沿这一笔扫到收笔端，扫到哪架敌机，哪架被斩。够长的一笔留在原地成为墨墙，再挡 1.6 秒敌弹。
## 鼠标左键按住拖动即可画；也可以按住 C / L（手柄 X / RB / RT）起笔，用方向键推笔尖，此时自机停住。
## 规则与数值自网页版 src/game/brush.ts、riposte.ts 移植。切片里没有做「画圈封印」和连续截弹后的追击。

## 采样点的最小间距，小于它的抖动不记。
const STEP: float = 7.0
## 快速拖画时两个输入点之间按这个间距补点，甩笔穿过敌机也算扫到。
const FILL: float = 16.0
## 每画一个战场单位消耗的墨量：一整格墨大约能画 2700 单位。
const INK_PER_UNIT: float = 0.955 / 2600.0
## 一笔最长按住的秒数（真实时间）。
const MAX_TIME: float = 3.2
## 斩击和截弹的判定半宽。
const HALF_W: float = 18.0
## 墨墙挡弹的判定半宽、存在的秒数（战场时间）、成墙所需的最小跨度。
const WALL_PAD: float = 12.0
const WALL_LIFE: float = 1.6
const WALL_MIN_SPAN: float = 110.0
const MAX_WALLS: int = 2
## 跨度超过这个值的一笔，收笔后给 0.3 秒无敌，留出重新接管飞行的时间。
const GRACE_SPAN: float = 120.0
const GRACE_TIME: float = 0.3
const GRACE_COOLDOWN: float = 0.9
## 一笔满力的伤害。力度按跨度算：原地涂抹只有一成，跨过 72 单位即满力。
const SLASH_DAMAGE: float = 70.0
## 斩的刀光沿笔路推进的速度（战场单位每真实秒），和扫完全程用时的上下限。
const CUT_SPEED: float = 6500.0
const CUT_MIN_TIME: float = 0.06
const CUT_MAX_TIME: float = 0.12
## 刀光扫完后余光熄掉的秒数（真实时间）。
const CUT_GLOW_TIME: float = 0.26
## 没有斩到敌机时刀光的强度（斩到时为 1）。
const CUT_IDLE_POWER: float = 0.4
## 「斩」「斩 ×N」飘字的颜色：朱红。
const CUT_TEXT_COLOR := Color(1.0, 0.25, 0.1)
## 「墨不足」「墨尽」飘字的颜色：淡墨灰。
const DRY_TEXT_COLOR := Color(0.78, 0.8, 0.78)
## 笔尖停住超过这么久（真实秒），慢镜退回正常速度，再动笔时恢复。按住不动不花墨，不能拿它白占慢镜。
const STILL_TIME: float = 0.7
## 墨矢的伤害与寿命。
const DART_DAMAGE: float = 13.0
const DART_LIFE: float = 1.6
const MAX_DARTS: int = 96
## 键盘或手柄推笔尖的速度（按住低速键时更慢）。
const NIB_SPEED: float = 700.0
const NIB_FOCUS_SPEED: float = 260.0
## 收笔后笔迹淡出的秒数。
const FADE_TIME: float = 0.9
const MAX_POINTS: int = 600
const EDGE: float = 8.0
const DART_COLOR := Color(0.3, 1.9, 1.45)

const TIP_TEXTURE: Texture2D = preload("res://assets/sprites/brush_tip.png")
const DART_SHADER: Shader = preload("res://shaders/ink/dart.gdshader")

## 所在战场，由战场写入。
var stage: Node2D = null
## 正在画。
var active: bool = false

var _stroke: InkStroke = null
## true 表示这一笔由鼠标画；false 表示由按键起笔、方向键推笔尖。
var _by_pointer: bool = false
var _t: float = 0.0
var _moved_at: float = 0.0
## 上一个落点之后累计的时间：不到 7 单位的小移动先不落点，但时间要算进笔速里。
var _since: float = 0.0
## 上一次提示「墨不足」的时刻（真实秒）。
var _dry_said_at: float = -10.0
## 执笔键按着、但因为墨不够还没起成笔。
var _key_wait: bool = false
var _quiet_in: float = 0.0
var _nib: Vector2 = Vector2.ZERO
var _grace_cd: float = 0.0
var _press_at: Vector2 = Vector2.ZERO
var _press_pending: bool = false
var _pointer_down: bool = false
var _samples: PackedVector2Array = PackedVector2Array()
var _spray_count: int = 0
var _fading: Array[Dictionary] = []
var _walls: Array[Dictionary] = []
## 正在扫的刀光。每项：stroke 笔迹、t 已过的真实秒数、dur 扫完全程的秒数、hits 按笔程排好的敌机、
## next 下一个要结算的序号、force 力度、count 已斩数、at 最后斩到的位置、power 刀光强度、done 是否已收尾。
var _cuts: Array[Dictionary] = []
var _dart_pos := PackedVector2Array()
var _dart_angle := PackedFloat32Array()
var _dart_age := PackedFloat32Array()
var _dart_curve := PackedFloat32Array()
var _dart_target: Array[Enemy] = []
var _dart_flip: bool = false

var _strokes_root: Node2D
var _darts: MultiMeshInstance2D
var _tip: Sprite2D
## 悬停笔尖：没在画的时候跟着鼠标，标出这一笔会从哪里落下。
var _hover: Sprite2D
var _mark: Sprite2D
var _hover_at := Vector2(450.0, 600.0)
## 最近一次执笔相关的输入是不是鼠标。用键盘或手柄起笔后收起悬停笔尖，鼠标一动再放出来。
var _mouse_used: bool = false


func _ready() -> void:
	_strokes_root = Node2D.new()
	add_child(_strokes_root)
	var quad := QuadMesh.new()
	quad.size = Vector2(1.0, 1.0)
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_2D
	mm.use_colors = true
	mm.mesh = quad
	mm.instance_count = MAX_DARTS
	mm.visible_instance_count = 0
	_darts = MultiMeshInstance2D.new()
	_darts.multimesh = mm
	var mat := ShaderMaterial.new()
	mat.shader = DART_SHADER
	_darts.material = mat
	add_child(_darts)
	# 笔尖：毫尖落在接触点上。
	_tip = Sprite2D.new()
	_tip.texture = TIP_TEXTURE
	_tip.scale = Vector2(0.5, 0.5)
	_tip.offset = Vector2(0.0, -78.0)
	_tip.visible = false
	# 笔尖相当于鼠标指针，画在敌弹和特效之上。
	_tip.z_index = 30
	add_child(_tip)
	_mark = Sprite2D.new()
	_mark.texture = _make_mark()
	_mark.z_index = 30
	_mark.visible = false
	add_child(_mark)
	_hover = Sprite2D.new()
	_hover.texture = TIP_TEXTURE
	_hover.offset = Vector2(0.0, -78.0)
	_hover.scale = Vector2(0.42, 0.42)
	_hover.z_index = 30
	_hover.visible = false
	add_child(_hover)
	Game.pause_changed.connect(_on_pause_changed)
	Game.state_changed.connect(_on_state_changed)
	# 鼠标移动事件逐个送达（不合并成每帧一个），快速画弧时笔迹更圆。
	Input.use_accumulated_input = false


func _exit_tree() -> void:
	Input.use_accumulated_input = true
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if active:
		_end_drawing()


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb: InputEventMouseButton = event
		if mb.button_index != MOUSE_BUTTON_LEFT:
			return
		var p: Vector2 = (make_input_local(mb) as InputEventMouseButton).position
		_hover_at = p
		_mouse_used = true
		if mb.pressed:
			_press_pending = true
			_press_at = p
			_pointer_down = true
		else:
			_pointer_down = false
			if active and _by_pointer:
				_samples.append(p)
	elif event is InputEventMouseMotion:
		var mp: Vector2 = (make_input_local(event) as InputEventMouseMotion).position
		_hover_at = mp
		_mouse_used = true
		if active and _by_pointer and _pointer_down:
			_samples.append(mp)


## 每帧由战场调用。delta 是战场时间（墨墙和墨矢用），运笔本身按真实时间走。
func tick(delta: float) -> void:
	var rdt: float = Clock.real_delta
	_grace_cd = maxf(0.0, _grace_cd - rdt)
	if not active:
		var by_key: bool = Input.is_action_just_pressed(&"brush")
		var key_held: bool = Game.state == &"play" and Input.is_action_pressed(&"brush")
		if not key_held:
			_key_wait = false
		if _press_pending or by_key or (_key_wait and _can_start()):
			if _can_start():
				if _press_pending:
					_start(_press_at, true)
				else:
					_key_wait = false
					_mouse_used = false
					_start(stage.player.position, false)
			elif Game.state == &"play":
				Audio.play(&"menu_back", 0.5)
				_pointer_down = false
				# 按着执笔键没起成笔：先等着，墨够了就地起笔。
				_key_wait = by_key or _key_wait
				# 墨不够起笔：在落笔处（按键起笔则在自机上方）冒一行字，免得以为没按上。
				if stage != null and stage.player.alive and Game.ink < Game.MIN_INK and Clock.real_time - _dry_said_at > 0.9:
					_dry_said_at = Clock.real_time
					var where: Vector2 = _clamp_field(_press_at) if _press_pending else stage.player.position + Vector2(0.0, -64.0)
					Fx.popup(where + Vector2(0.0, -30.0), "墨不足", DRY_TEXT_COLOR)
		# 按着执笔键时飞机不动，哪怕这一笔没起成或者已经收了：同一个手势不能一会儿推笔尖、一会儿开飞机。
		if not active and stage != null and is_instance_valid(stage.player):
			stage.player.steering_brush = key_held
	_press_pending = false
	if active:
		_t += rdt
		if _by_pointer:
			var count: int = _samples.size()
			if count == 0:
				_since += rdt
			for s: Vector2 in _samples:
				if active:
					_append(s, rdt / float(count))
			# 暂停时松开的鼠标收不到事件，这里按实际按键状态兜底。
			if active and (not _pointer_down or not Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)):
				_release()
		elif Input.is_action_pressed(&"brush"):
			var axis: Vector2 = Input.get_vector(&"move_left", &"move_right", &"move_up", &"move_down")
			var speed: float = NIB_FOCUS_SPEED if Input.is_action_pressed(&"focus") else NIB_SPEED
			_nib = _clamp_field(_nib + axis * speed * rdt)
			_append(_nib, rdt)
		else:
			_release()
	_samples.clear()
	if active:
		Clock.set_brush_slow(_t - _moved_at < STILL_TIME)
		# 停笔超过一小会儿，笔尖下开始积墨。
		var dwell: float = _t - _moved_at - 0.075
		if dwell > 0.0:
			_stroke.set_pool(_stroke.pts.size() - 1, 1.0 - exp(-dwell * 6.5))
		if _quiet_in > 0.0:
			_quiet_in -= rdt
			if _quiet_in <= 0.0:
				Audio.brush_loop(0.0)
		if _t > MAX_TIME or not stage.player.alive or Game.state != &"play":
			_release()
	if active:
		_stroke.refresh()
	_update_cuts(rdt)
	_update_fading(rdt)
	_update_walls(delta)
	_update_darts(delta)
	_update_tip()


func _can_start() -> bool:
	if stage == null or Game.state != &"play":
		return false
	var p: Player = stage.player
	return p.alive and p.entering <= 0.0 and Game.ink >= Game.MIN_INK


func _clamp_field(p: Vector2) -> Vector2:
	return Vector2(clampf(p.x, EDGE, Game.PLAY_W - EDGE), clampf(p.y, EDGE, Game.PLAY_H - EDGE))


func _start(p: Vector2, by_pointer: bool) -> void:
	active = true
	_by_pointer = by_pointer
	_t = 0.0
	_moved_at = 0.0
	_since = 0.0
	_quiet_in = 0.0
	_spray_count = 0
	_nib = _clamp_field(p)
	_stroke = InkStroke.new()
	_strokes_root.add_child(_stroke)
	_stroke.begin(_nib)
	_stroke.set_look(1.0, 0.0)
	stage.player.steering_brush = not by_pointer
	Clock.set_brush_slow(true)
	Game.set_drawing(true)
	Audio.play(&"brush_start")
	Audio.brush_loop(0.0)
	Fx.stroke_started(_nib)


func _append(target: Vector2, dt: float) -> void:
	_since += dt
	var p: Vector2 = _clamp_field(target)
	var last: Vector2 = _stroke.pts[_stroke.pts.size() - 1]
	var d: float = p.distance_to(last)
	if d < STEP:
		return
	var speed: float = d / _since if _since > 0.0001 else 0.0
	_since = 0.0
	_moved_at = _t
	_quiet_in = 0.08
	_nib = p
	Audio.brush_loop(speed)
	# 墨不够画完这一段时，只画到墨尽处。
	var reach: float = minf(d, Game.ink / INK_PER_UNIT)
	var count: int = ceili(reach / FILL)
	var dir: Vector2 = (p - last) / d
	for i: int in range(1, count + 1):
		var q: Vector2 = last + dir * (reach * float(i) / float(count))
		_stroke.add_point(q, speed)
		_spray_count += 1
		if _spray_count % 3 == 0:
			Fx.ink_spray(q, dir, speed)
	if count > 0:
		_nib = _stroke.pts[_stroke.pts.size() - 1]
	Game.set_ink(maxf(0.0, Game.ink - d * INK_PER_UNIT))
	if Game.ink <= 0.0:
		# 画到墨尽：这一笔就此收住，在笔尖冒一行字。
		Fx.popup(_nib + Vector2(0.0, -44.0), "墨尽", DRY_TEXT_COLOR)
		_release()
	elif _stroke.pts.size() > MAX_POINTS:
		_release()


func _end_drawing() -> void:
	active = false
	_pointer_down = false
	if stage != null and is_instance_valid(stage.player):
		stage.player.steering_brush = false
	Clock.set_brush_slow(false)
	Game.set_drawing(false)
	Audio.brush_loop(0.0)


func _release() -> void:
	if not active:
		return
	_end_drawing()
	var stroke: InkStroke = _stroke
	_stroke = null
	# 不够成笔的一点：不出招，也不留痕。
	if stroke.pts.size() < 4:
		stroke.queue_free()
		return
	stroke.finish()
	Game.strokes += 1
	_resolve(stroke)
	if stroke.bounds().size.length() >= WALL_MIN_SPAN:
		stage.on_real_stroke()


func _resolve(stroke: InkStroke) -> void:
	var pts: PackedVector2Array = stroke.pts
	var box: Rect2 = stroke.bounds()
	var span: float = box.size.length()
	var player: Player = stage.player
	Audio.play(&"brush_release", 1.0, pts[pts.size() - 1].x)
	if player.alive and span >= GRACE_SPAN and _grace_cd <= 0.0:
		_grace_cd = GRACE_COOLDOWN
		player.invuln = maxf(player.invuln, GRACE_TIME)
	# 斩：一道刀光从起笔端沿这一笔扫到收笔端，扫到哪架敌机，哪架才受伤（见 _update_cuts）。
	# 这里先把笔迹够得着的敌机按笔程排好；力度按这一笔的跨度算。
	var force: float = clampf((span - 24.0) / 48.0, 0.1, 1.0)
	force *= force
	var hits: Array[Dictionary] = []
	var reach_box: Rect2 = box.grow(HALF_W + 40.0)
	for e: Enemy in stage.enemies:
		if not e.alive or not e.hittable or not reach_box.has_point(e.position):
			continue
		var hit: Dictionary = _closest_on(pts, e.position)
		if (hit["at"] as Vector2).distance_to(e.position) > e.radius + HALF_W:
			continue
		hits.append({"s": stroke.arc_at(int(hit["i"]), float(hit["f"])), "enemy": e, "dir": hit["dir"]})
	hits.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["s"]) < float(b["s"]))
	var power: float = CUT_IDLE_POWER if hits.is_empty() else 1.0
	_cuts.append({
		"stroke": stroke, "t": 0.0, "dur": clampf(stroke.total_len / CUT_SPEED, CUT_MIN_TIME, CUT_MAX_TIME),
		"hits": hits, "next": 0, "force": force, "count": 0, "at": pts[pts.size() - 1], "power": power, "done": false,
	})
	stroke.set_cut(0.0, power)
	# 断：笔迹扫过的敌弹化成墨矢。
	var cut: Array = stage.bullets.cancel_polyline(pts, HALF_W, box)
	_catch(cut)
	# 够长的一笔留成墨墙。
	if span >= WALL_MIN_SPAN:
		if _walls.size() >= MAX_WALLS:
			var old: Dictionary = _walls.pop_front()
			_fading.append({"stroke": old["stroke"], "t": FADE_TIME * 0.6, "wall": true})
		_walls.append({"stroke": stroke, "left": WALL_LIFE, "box": box})
		stroke.set_look(1.0, 0.0, true, 1.0, 1.0)
	else:
		_fading.append({"stroke": stroke, "t": 0.0, "wall": false})


## 折线上离 p 最近的点。返回 {at 该点, dir 该处走向, i 所在线段的起点序号, f 在线段上的位置 0..1}。
func _closest_on(pts: PackedVector2Array, p: Vector2) -> Dictionary:
	var best: Vector2 = pts[0]
	var best_d: float = INF
	var best_i: int = 0
	var dir: Vector2 = Vector2.RIGHT
	for i: int in range(pts.size() - 1):
		var q: Vector2 = Geometry2D.get_closest_point_to_segment(p, pts[i], pts[i + 1])
		var d: float = q.distance_squared_to(p)
		if d < best_d:
			best_d = d
			best = q
			best_i = i
			dir = pts[i + 1] - pts[i]
	var seg: float = dir.length()
	var f: float = best.distance_to(pts[best_i]) / seg if seg > 0.0001 else 0.0
	return {"at": best, "dir": dir / seg if seg > 0.0001 else Vector2.RIGHT, "i": best_i, "f": f}


## 推进正在扫的刀光（真实时间，不受慢镜和顿帧影响）：刀口走到哪架敌机，哪架受伤；扫完后余光渐熄。
func _update_cuts(rdt: float) -> void:
	if _cuts.is_empty():
		return
	var keep: Array[Dictionary] = []
	for c: Dictionary in _cuts:
		var stroke: InkStroke = c["stroke"]
		var hits: Array = c["hits"]
		var alive_stroke: bool = is_instance_valid(stroke) and not stroke.is_queued_for_deletion()
		var before: float = float(c["t"])
		var t: float = before + rdt
		var dur: float = float(c["dur"])
		c["t"] = t
		# 笔迹已经不在了（被顶掉或清场）：没扫到的敌机照样结算，不吞伤害。
		var head: float = stroke.total_len * minf(t / dur, 1.0) if alive_stroke else INF
		var i: int = int(c["next"])
		while i < hits.size() and (t >= dur or float(hits[i]["s"]) <= head):
			_cut_hit(c, hits[i])
			i += 1
		c["next"] = i
		if alive_stroke and t < dur:
			stroke.set_cut(head, float(c["power"]))
			# 刀口沿途甩出的火星。
			var from: float = stroke.total_len * minf(before / dur, 1.0)
			for k: int in range(3):
				var at: Array = stroke.point_at(lerpf(from, head, (float(k) + randf()) / 3.0))
				Fx.slash_trail(at[0], at[1], float(c["power"]))
			keep.append(c)
			continue
		if not bool(c["done"]):
			c["done"] = true
			if int(c["count"]) > 0:
				# 飘字冒在最后斩到的那架敌机上方（收笔处有笔尖挡着）。
				var cnt: int = int(c["count"])
				Fx.popup((c["at"] as Vector2) + Vector2(0.0, -52.0), "斩" if cnt == 1 else "斩 ×%d" % cnt, CUT_TEXT_COLOR)
		if not alive_stroke:
			continue
		var g: float = 1.0 - (t - dur) / CUT_GLOW_TIME
		if g <= 0.0:
			stroke.set_cut(-100000.0, 0.0)
			continue
		# 刀口冲出收笔端之后继续往前走，白热的那一截随之离开笔迹，只剩朱红的余光。
		stroke.set_cut(stroke.total_len + (t - dur) * CUT_SPEED, float(c["power"]) * g * g)
		keep.append(c)
	_cuts = keep


## 刀口扫到一架敌机。
func _cut_hit(c: Dictionary, h: Dictionary) -> void:
	# 敌机可能在刀光扫到之前就被打掉并释放了：先用不带类型的变量接住，确认还在再当敌机用
	# （把已释放的对象赋给带类型的变量，引擎会直接报错）。
	var raw: Variant = h["enemy"]
	if not is_instance_valid(raw):
		return
	var e: Enemy = raw
	if not e.alive:
		return
	var force: float = float(c["force"])
	Fx.slash_hit(e.position, h["dir"], force)
	e.hurt(SLASH_DAMAGE * force, e.position, &"slash")
	if force < 0.15:
		return
	c["count"] = int(c["count"]) + 1
	c["at"] = e.position
	if int(c["count"]) == 1:
		Audio.play(&"slash", 1.0, e.position.x)
	# 每斩到一架顿一下：刀光是按真实时间扫的，所以顿帧里能看到它一架一架扫过去。
	Clock.hit_stop(0.06, 0.05)
	Fx.shake(0.24)


## 截下一批敌弹：每颗化成一支墨矢。cut 的格式是 [位置, 颜色, 位置, 颜色, ...]。
func _catch(cut: Array) -> void:
	if cut.is_empty():
		return
	var n: int = cut.size() / 2
	Game.bullets_cut += n
	Game.add_score(50 * n)
	Fx.bullets_cancelled(cut)
	for i: int in range(n):
		var p: Vector2 = cut[i * 2]
		_launch(p)
	Audio.play(&"ricochet", 1.0, (cut[0] as Vector2).x)


func _launch(p: Vector2) -> void:
	if _dart_pos.size() >= MAX_DARTS:
		return
	var target: Enemy = _nearest_enemy(p)
	if target == null:
		return
	_dart_flip = not _dart_flip
	_dart_pos.append(p)
	_dart_angle.append(-PI * 0.5)
	_dart_age.append(0.0)
	_dart_curve.append(0.85 if _dart_flip else -0.85)
	_dart_target.append(target)


func _nearest_enemy(p: Vector2) -> Enemy:
	var best: Enemy = null
	var best_d: float = INF
	for e: Enemy in stage.enemies:
		if not e.alive or not e.hittable or not e.is_on_screen(30.0):
			continue
		var d: float = e.position.distance_squared_to(p)
		if d < best_d:
			best_d = d
			best = e
	return best


func _update_fading(rdt: float) -> void:
	var keep: Array[Dictionary] = []
	for f: Dictionary in _fading:
		f["t"] = float(f["t"]) + rdt
		var u: float = float(f["t"]) / FADE_TIME
		var stroke: InkStroke = f["stroke"]
		if u >= 1.0:
			stroke.queue_free()
			continue
		if bool(f["wall"]):
			stroke.set_look(1.0 - u, 1.0, true, 0.0, 0.44 + 0.56 * (1.0 - u))
		else:
			stroke.set_look(1.0 - u, minf(1.0, u * 4.0))
		keep.append(f)
	_fading = keep


func _update_walls(delta: float) -> void:
	var keep: Array[Dictionary] = []
	for w: Dictionary in _walls:
		var left: float = float(w["left"]) - delta
		w["left"] = left
		var stroke: InkStroke = w["stroke"]
		if left <= 0.0:
			stroke.queue_free()
			continue
		_catch(stage.bullets.cancel_polyline(stroke.pts, WALL_PAD, w["box"]))
		var a: float = minf(1.0, left * 3.0)
		var age: float = WALL_LIFE - left
		stroke.set_look(a, minf(1.0, age * 2.4), true, 1.0 - minf(1.0, age * 2.4), 0.44 + 0.56 * a)
		keep.append(w)
	_walls = keep


func _update_darts(delta: float) -> void:
	# 目标敌机上一帧末已被释放的，先统一清成空：带类型的数组里留着失效对象，搬动时会出错。
	for k: int in range(_dart_target.size()):
		if not is_instance_valid(_dart_target[k]):
			_dart_target[k] = null
	var i: int = 0
	while i < _dart_pos.size():
		_dart_age[i] += delta
		var age: float = _dart_age[i]
		var target: Enemy = _dart_target[i]
		if not is_instance_valid(target) or not target.alive:
			target = _nearest_enemy(_dart_pos[i])
			_dart_target[i] = target
		if age > DART_LIFE or target == null:
			_remove_dart(i)
			continue
		var to: Vector2 = target.position - _dart_pos[i]
		var dist: float = to.length()
		var step: float = delta * minf(1550.0, 700.0 + 1700.0 * age)
		if dist <= step + target.radius * 0.55:
			var dir: Vector2 = to / dist if dist > 0.0 else Vector2.UP
			Fx.riposte_hit(target.position - dir * target.radius * 0.5, dir)
			target.hurt(DART_DAMAGE, _dart_pos[i], &"riposte")
			_remove_dart(i)
			continue
		# 出手时先向一侧甩开，再折向目标。
		var angle: float = to.angle() + _dart_curve[i] * maxf(0.0, 1.0 - age * 4.0)
		_dart_angle[i] = angle
		_dart_pos[i] += Vector2.from_angle(angle) * step
		i += 1
	var mm: MultiMesh = _darts.multimesh
	var n: int = _dart_pos.size()
	mm.visible_instance_count = n
	for k: int in range(n):
		var ang: float = _dart_angle[k]
		var dirv: Vector2 = Vector2.from_angle(ang)
		# 矢身长 78、宽 22，头在当前位置。
		var xf := Transform2D(dirv * 78.0, Vector2(-dirv.y, dirv.x) * 22.0, _dart_pos[k] - dirv * 34.0)
		mm.set_instance_transform_2d(k, xf)
		mm.set_instance_color(k, Color(DART_COLOR.r, DART_COLOR.g, DART_COLOR.b, minf(1.0, _dart_age[k] * 12.0)))


func _remove_dart(i: int) -> void:
	var last: int = _dart_pos.size() - 1
	_dart_pos[i] = _dart_pos[last]
	_dart_angle[i] = _dart_angle[last]
	_dart_age[i] = _dart_age[last]
	_dart_curve[i] = _dart_curve[last]
	_dart_target[i] = _dart_target[last]
	_dart_pos.resize(last)
	_dart_angle.resize(last)
	_dart_age.resize(last)
	_dart_curve.resize(last)
	_dart_target.resize(last)


func _update_tip() -> void:
	_tip.visible = active
	# 悬停笔尖：没在画、鼠标在用、自机还在的时候显示；系统指针同时收起。
	var hover: bool = not active and _mouse_used and Game.state == &"play" and stage != null and stage.player.alive
	_hover.visible = hover
	_mark.visible = hover
	_sync_cursor()
	if hover:
		var hp: Vector2 = _clamp_field(_hover_at)
		# 墨不够起笔时笔尖发灰，告诉玩家现在落不了笔。
		var dry: bool = Game.ink < Game.MIN_INK
		_mark.position = hp
		_mark.modulate = Color(1.0, 1.0, 1.0, 0.45 if dry else 0.95)
		# 笔悬在纸面上方一点，落笔时才压到接触点上。
		_hover.position = hp + Vector2(5.0, -9.0)
		_hover.rotation = _tilt_at(hp.x)
		_hover.modulate = Color(0.6, 0.6, 0.6, 0.5) if dry else Color(1.0, 1.0, 1.0, 0.92)
	if not active:
		return
	var n: int = _stroke.pts.size()
	var p: Vector2 = _stroke.pts[n - 1]
	var press: float = _stroke.pools[n - 1]
	# 按停时笔肚压扁，毫尖仍指着接触点。
	var s: float = 0.9 if _by_pointer else 1.0
	_tip.position = p
	_tip.rotation = _tilt_at(p.x) * (1.0 + 0.2 * press)
	_tip.scale = Vector2(s * (1.0 + 0.13 * press), s * (1.0 - 0.055 * press)) * 0.5


## 笔杆的倾角：靠近右边缘时换腕，笔杆倒向另一侧，免得伸出战场。
func _tilt_at(x: float) -> float:
	return 0.51 - 1.04 * clampf((x - Game.PLAY_W + 166.0) / 135.0, 0.0, 1.0)


## 战斗中用笔尖代替系统鼠标指针；暂停、结算、离开战场时把系统指针放回来。
func _sync_cursor() -> void:
	# 换场时旧战场先离开场景树，随后才收到状态变化的通知。
	if not is_inside_tree():
		return
	# 只用键盘或手柄玩时也收起：不然系统箭头整局停在战场上，压着子弹和敌机。
	var hide: bool = Game.state == &"play" and not get_tree().paused
	var mode: Input.MouseMode = Input.MOUSE_MODE_HIDDEN if hide else Input.MOUSE_MODE_VISIBLE
	if Input.mouse_mode != mode:
		Input.mouse_mode = mode


func _on_pause_changed(_paused: bool) -> void:
	_sync_cursor()


func _on_state_changed(_state: StringName) -> void:
	_sync_cursor()


## 落笔点的小记号：一个墨点外加一圈细的浅色环，深浅背景上都看得见。
func _make_mark() -> ImageTexture:
	var size: int = 40
	var img: Image = Image.create_empty(size, size, false, Image.FORMAT_RGBA8)
	var c: float = float(size) * 0.5 - 0.5
	for y: int in range(size):
		for x: int in range(size):
			var d: float = Vector2(float(x) - c, float(y) - c).length()
			var dot: float = 1.0 - smoothstep(2.4, 3.8, d)
			var ring: float = (1.0 - smoothstep(0.7, 1.7, absf(d - 9.5))) * 0.85
			var a: float = maxf(dot, ring)
			var shade: float = 0.06 if dot > ring else 0.93
			img.set_pixel(x, y, Color(shade, shade * 0.97, shade * 0.9, a))
	return ImageTexture.create_from_image(img)


## 清场（重开、回标题时）。
func clear_all() -> void:
	if active:
		_end_drawing()
	for c: Node in _strokes_root.get_children():
		c.queue_free()
	_stroke = null
	_cuts.clear()
	_fading.clear()
	_walls.clear()
	_dart_pos.clear()
	_dart_angle.clear()
	_dart_age.clear()
	_dart_curve.clear()
	_dart_target.clear()
