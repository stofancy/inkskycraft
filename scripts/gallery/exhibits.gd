extends RefCounted
## 陈列室的全部条目，按列表顺序。文字和做法写在一起：改了做法，旁边的说明也要跟着改。
## 时间、半径这类数值尽量直接取战斗代码里的常量，不另抄一份。

const LIGHT_TEXTURE: Texture2D = preload("res://assets/textures/light_falloff.png")
const LAMP := Color(1.0, 0.56, 0.22)
## 执笔那两项里自机待的地方，在战场底部，不挡笔迹。
const SHIP := Vector2(450.0, 1040.0)


static func build() -> Array[Exhibit]:
	return [
		Blast.new(&"s"), Blast.new(&"m"), Blast.new(&"l"),
		ShotHit.new(), Bullets.new(), Muzzle.new(), Cancel.new(), Graze.new(),
		Stroke.new(), Slash.new(),
		LitHull.new(), LitLand.new(),
		Wave.new(), InkTone.new(), Glow.new(),
	]


## 爆炸三档：先让机体露个面，到点炸掉，下一次之前再换一架上来。
class Blast extends Exhibit:
	const SHOW_BEFORE: float = 0.9
	var _size: StringName
	var _actor: Node2D
	var _since: float = 0.0

	func _init(size: StringName) -> void:
		_size = size
		id = StringName("explode_" + String(size))
		lead = 0.6
		match size:
			&"s":
				title = "爆炸·小"
				period = 2.4
				look = "飞蜂被击破。先是一下白光，再翻出橙红的火，把四周的纸面映亮；火冷下来变成墨烟，纸上溅开一滩墨。"
				how = "火、烟、碎片、火星各是一组粒子，由显卡一起放出，各飞各的，各自熄灭。每一粒的样子由着色器现算。炸开的同时点一盏很快熄灭的灯，照亮机体和山水。"
				terms = [["粒子系统", "Particle system"], ["着色器", "Shader"], ["动态光照", "Dynamic lighting"]]
			&"m":
				title = "爆炸·中"
				period = 2.8
				look = "铜风筝被击破。炸开的一刻全场轻轻一顿，镜头一震，一圈波把四周的山水推歪再弹回来。"
				how = "和小爆炸是同一份配方，只是更大、更多。顿帧是把全场速度压到接近停住，一眨眼就放开；那圈波是把画好的画面扭一下再显示。"
				terms = [["顿帧", "Hit-stop"], ["震屏", "Screen shake"], ["屏幕扭曲", "Screen-space distortion"]]
			_:
				title = "爆炸·大"
				period = 3.6
				look = "自机坠毁。停顿最长，震得最重；四周染成朱红再褪掉，靠边的地方红蓝两色错开一瞬。"
				how = "还是同一份爆炸配方，取最大一档。染色和色散放在画面显示前的最后一步：色散是把红、蓝两层往相反方向各挪一点。"
				terms = [["后处理", "Post-processing"], ["全屏染色", "Screen tint"], ["色散", "Chromatic aberration"]]

	func enter() -> void:
		match _size:
			&"s": _actor = g.add_enemy(Gallery.HORNET, home)
			&"m": _actor = g.add_enemy(Gallery.KITE, home)
			_: _actor = g.add_player(home)
		_since = INF

	func play(at: Vector2) -> void:
		_since = 0.0
		_place(at)
		_actor.visible = false
		if _size == &"l":
			Fx.player_death(at)
			Audio.play(&"player_hit", 1.0, at.x)
		else:
			Fx.explode(at, _size, &"shot")

	func tick(delta: float) -> void:
		_since += delta
		_actor.visible = _since > period - SHOW_BEFORE
		_place(g.at)

	func _place(p: Vector2) -> void:
		if _actor is Enemy:
			g.pin(_actor as Enemy, p)
		else:
			_actor.position = p


## 自机朝一架钉住的铜风筝开火。打一阵停一下，看得清第一发和最后几点火星。
class ShotHit extends Exhibit:
	const FIRE_FOR: float = 1.7
	var _kite: Enemy
	var _ship: Player
	var _t: float = 0.0

	func _init() -> void:
		id = &"shot_hit"
		title = "火羽命中"
		period = 2.5
		home = Vector2(450.0, 460.0)
		look = "火羽打在铜风筝上：火星朝来弹的反方向溅开，敌机泛白、抖一下。这里的铜风筝打不坏。"
		how = "每一发火羽单独判断有没有打中。火星取自常驻的粒子池，不为每次命中新建东西；泛白是机体着色器里的一个参数。"
		terms = [["命中反馈", "Hit feedback"], ["受击闪白", "Hit flash"], ["对象池", "Object pooling"]]

	func enter() -> void:
		_kite = g.add_enemy(Gallery.KITE, home)
		_ship = g.add_player(home + Vector2(0.0, 420.0))

	func play(at: Vector2) -> void:
		_t = 0.0
		# 自机最低只能到战场底边，铜风筝再往下，火羽就从它头上飞过去了。
		at.y = minf(at.y, 1030.0)
		g.pin(_kite, at)
		_ship.position = Vector2(clampf(at.x, Player.MIN_X, Player.MAX_X), minf(at.y + 420.0, Player.MAX_Y))

	func tick(delta: float) -> void:
		_t += delta
		g.player_fires = _t < FIRE_FOR


## 两种形状、两种颜色轮流成扇面飞下。
class Bullets extends Exhibit:
	const SPEED: float = 118.0
	const SETS: Array = [
		[EnemyBullets.RICE, EnemyBullets.CYAN], [EnemyBullets.PETAL, EnemyBullets.MAGENTA],
		[EnemyBullets.RICE, EnemyBullets.MAGENTA], [EnemyBullets.PETAL, EnemyBullets.CYAN],
	]
	var _n: int = 0

	func _init() -> void:
		id = &"bullets"
		title = "敌弹"
		period = 1.5
		home = Vector2(450.0, -30.0)
		look = "中间是白热的芯，标出会打中你的位置；外面是弹色和辉光，身后拖一截短尾。底下垫了一层柔和的暗晕，在浅色山水上也看得清。"
		how = "场上的敌弹不管多少颗，都是一次全部画完。芯、辉光、短尾和暗晕都由着色器算出来，没有用贴图；白芯存的亮度比屏幕的白还高，所以看着发烫。"
		terms = [["批量绘制", "MultiMesh / GPU instancing"], ["高动态范围", "HDR"]]

	func enter() -> void:
		_n = 0
		# 先往前推几秒，进来时场上已经有弹。
		for i: int in range(4):
			play(home)
			g.bullets.tick(period)

	func play(at: Vector2) -> void:
		var s: Array = SETS[_n % SETS.size()]
		var half: float = 0.5 if _n % 2 == 1 else 0.0
		_n += 1
		for i: int in range(-4, 5):
			g.bullets.fire(at, PI * 0.5 + (float(i) + half) * 0.17, SPEED, s[0], s[1])


## 铜风筝按它自己的节奏开火：花瓣弹一圈、米粒弹两发，轮着来。
class Muzzle extends Exhibit:
	var _kite: Enemy

	func _init() -> void:
		id = &"muzzle"
		title = "敌机开火"
		period = INF
		lead = INF
		home = Vector2(450.0, 430.0)
		look = "铜风筝出弹的那一下，枪口亮起一团光，颜色和弹一样，告诉你弹从哪里来。"
		how = "亮光是一粒很快就灭的粒子。两种弹色各有一个常驻的粒子池，开火时从里面取一粒，不用每次新建。"
		terms = [["枪口闪光", "Muzzle flash"], ["对象池", "Object pooling"]]

	func enter() -> void:
		_kite = g.add_enemy(Gallery.KITE, home)
		g.unpin(_kite)
		_hover(home)
		_kite.age = 1.4
		g.enemies_fire = true

	func play(at: Vector2) -> void:
		_hover(at)
		_kite.call(&"_fire")

	func _hover(p: Vector2) -> void:
		# 铜风筝只在战场中间一块开火（见 kite.gd），点到边上就把它收回来。
		p = p.clamp(Vector2(80.0, 60.0), Vector2(820.0, 680.0))
		_kite.call(&"setup_hover", p.x, p.y, INF)
		_kite.position = p


## 放两圈敌弹，停一会儿全部消掉。
class Cancel extends Exhibit:
	const HOLD: float = 0.9
	var _left: float = -1.0
	var _at: Vector2

	func _init() -> void:
		id = &"cancel"
		title = "消弹"
		period = 2.4
		look = "敌弹碎成金屑，原处留一个小墨圈和一点墨。一笔扫过敌弹、墨墙挡下敌弹，看到的都是它。"
		how = "先把圈里的敌弹从名单上删掉，再在每颗原来的位置放出金屑、墨圈和墨点，都取自常驻的粒子池。"
		terms = [["消弹", "Bullet cancel"], ["粒子系统", "Particle system"]]

	func play(at: Vector2) -> void:
		g.bullets.clear_all()
		g.orbit_bullets(at, 62.0, 8, 26.0, EnemyBullets.RICE, EnemyBullets.CYAN)
		g.orbit_bullets(at, 122.0, 14, -26.0, EnemyBullets.PETAL, EnemyBullets.MAGENTA)
		_at = at
		_left = HOLD

	func tick(delta: float) -> void:
		if _left < 0.0:
			return
		_left -= delta
		if _left < 0.0:
			Fx.bullets_cancelled(g.bullets.cancel_circle(_at, 160.0))
			Audio.play(&"ricochet", 1.0, _at.x)


## 敌弹从自机两侧擦过去，判定和战斗里一样。
class Graze extends Exhibit:
	const BESIDE: float = 19.0
	var _ship: Player
	var _side: float = 1.0

	func _init() -> void:
		id = &"graze"
		title = "擦弹"
		period = 0.3
		home = Vector2(450.0, 700.0)
		room = Vector2(46.0, 50.0)
		look = "敌弹贴着机身飞过、没有打中，机身旁迸出几点白金色的火星。火星很细，切到慢放更容易看清。战斗里还会涨一点墨量。"
		how = "机身中心外面有一个比命中范围大得多的圈，敌弹进圈就算擦弹，每颗只算一次。火星取自常驻的粒子池。"
		terms = [["擦弹", "Graze"], ["判定范围", "Hitbox"]]

	func enter() -> void:
		_ship = g.add_player(home)
		# 先放几颗在路上，进来就能看到。
		for i: int in range(9):
			play(home)
			g.bullets.tick(period)

	func play(at: Vector2) -> void:
		_ship.position = at
		_side = -_side
		var kind: int = EnemyBullets.RICE if _side > 0.0 else EnemyBullets.PETAL
		var tint: Color = EnemyBullets.CYAN if _side > 0.0 else EnemyBullets.MAGENTA
		# 发弹点最高到画面上沿外一点：再高会被当成出界，一发出来就被清掉。
		g.bullets.fire(Vector2(at.x + BESIDE * _side, maxf(at.y - 460.0, -40.0)), PI * 0.5, 190.0, kind, tint, 0.0, 4.2)

	func tick(_delta: float) -> void:
		if g.bullets.graze_circle(_ship.position, Player.GRAZE_RADIUS) > 0:
			Fx.graze(_ship.position)
			Audio.play(&"graze", 1.0, _ship.position.x)


## 沿一条弯路写一笔：起笔停一停，中段快，收笔慢。
class Stroke extends Exhibit:
	const PATH: Array = [Vector2(-265, 95), Vector2(-120, -85), Vector2(95, 70), Vector2(265, -80)]
	var _pen: AutoStroke

	func _init() -> void:
		id = &"stroke"
		title = "一笔墨迹"
		room = Vector2(290.0, 130.0)
		period = 4.2
		look = "慢处粗，快处细。起笔墨饱，往后露出一丝丝飞白，收笔出锋。写完留成墨墙，泛出石青和金线，过一会儿散掉。"
		how = "笔走过的路现算成一条带子形状的网格，宽窄按笔速算。墨色、飞白、水痕由着色器画在带子上。"
		terms = [["程序化网格", "Procedural mesh"], ["飞白", "Dry-brush"]]

	func enter() -> void:
		_pen = g.add_stroke()
		g.add_player(SHIP)

	func play(at: Vector2) -> void:
		var c := Curve2D.new()
		for i: int in range(PATH.size()):
			var before: Vector2 = PATH[maxi(0, i - 1)]
			var after: Vector2 = PATH[mini(PATH.size() - 1, i + 1)]
			var h: Vector2 = (after - before) * 0.2
			c.add_point(at + (PATH[i] as Vector2), -h, h)
		_pen.write(c, [220.0, 420.0, 1500.0, 1900.0, 700.0, 300.0], 0.3)


## 快笔划过两架铜风筝。收笔后的一串反应由战斗里的执笔结算，这里只管写。
class Slash extends Exhibit:
	const REACH := Vector2(270.0, -46.0)
	const APART := Vector2(120.0, -20.0)
	var _pen: AutoStroke
	var _kites: Array[Enemy] = []

	func _init() -> void:
		id = &"slash"
		title = "斩击命中"
		room = Vector2(290.0, 110.0)
		period = 3.4
		look = "收笔以后，一道朱红的刀光从起笔端沿着墨迹扫到收笔端。扫到哪架，哪架迸出火星、全场顿一下，最后冒出「斩 ×2」。这里的铜风筝打不坏。"
		how = "松手才结算：先算好笔迹碰到哪几架敌机，刀光走到谁，谁才受伤。刀光画在笔迹自己的着色器里，火星是粒子。慢放看最清楚。"
		terms = [["刀光", "Slash trail"], ["顿帧", "Hit-stop"], ["飘字", "Floating combat text"]]

	func enter() -> void:
		_pen = g.add_stroke()
		_kites = [g.add_enemy(Gallery.KITE, home - APART), g.add_enemy(Gallery.KITE, home + APART)]
		g.add_player(SHIP)

	func play(at: Vector2) -> void:
		g.pin(_kites[0], at - APART)
		g.pin(_kites[1], at + APART)
		var c := Curve2D.new()
		c.add_point(at - REACH, Vector2.ZERO, Vector2(120.0, 10.0))
		c.add_point(at + REACH, Vector2(-120.0, 10.0), Vector2.ZERO)
		_pen.write(c, [2200.0, 2800.0])


## 一盏点光绕着两架机体转。灯的贴图和高度与爆炸打在机体上的那盏一致；颜色换成近白、亮度调高、只照机体，
## 机身本来的颜色也压暗：原样是亮底子上再加一点橙光，几乎看不出方向。
class LitHull extends Exhibit:
	const ZOOM: float = 2.0
	const WHITE := Color(1.0, 0.95, 0.84)
	const POWER: float = 55.0
	const DIM := Color(0.36, 0.36, 0.4)
	## 单独占一个受光层，免得把背后的山水也照亮。
	const LIGHT_LAYER: int = 2
	const ORBIT := Vector2(225.0, 125.0)
	const APART: float = 92.0
	const TURN: float = 5.0
	var _kite: Enemy
	var _ship: Player
	var _lamp: Node2D
	## 不挂在亮点底下：亮点缩小过，挂上去灯照的范围会跟着缩小。
	var _light: PointLight2D
	var _t: float = 0.0

	func _init() -> void:
		id = &"lit_hull"
		title = "机体受光"
		room = Vector2(245.0, 150.0)
		period = INF
		look = "灯绕到哪边，机体朝着灯的那些面就亮起来，凸起和凹槽跟着变。爆炸时敌机被照亮，用的是同一种灯。"
		how = "每张机体图另配一张法线贴图，记下每个点朝哪边；引擎的二维点光按朝向算明暗。这里把机体放大、压暗，灯调亮，方便看。"
		terms = [["二维光照", "2D lighting"], ["二维点光源", "PointLight2D"], ["法线贴图", "Normal map"]]

	func enter() -> void:
		_kite = g.add_enemy(Gallery.KITE, home)
		_kite.scale = Vector2(ZOOM, ZOOM)
		_ship = g.add_player(home)
		_ship.scale = Vector2(ZOOM, ZOOM)
		# 尾焰不跟着放大，这里收起来。
		for c: Node in _ship.get_children():
			if c is Line2D:
				(c as Line2D).hide()
		_lamp = g.add_lamp()
		_light = PointLight2D.new()
		_light.texture = LIGHT_TEXTURE
		_light.texture_scale = 460.0 * 2.0 / float(LIGHT_TEXTURE.get_width())
		_light.height = 46.0
		_light.color = WHITE
		_light.energy = POWER
		_light.range_item_cull_mask = LIGHT_LAYER
		g.actors.add_child(_light)
		for hull: Node2D in [_kite, _ship]:
			hull.modulate = DIM
			for part: CanvasItem in hull.find_children("*", "CanvasItem", true, false):
				part.light_mask |= LIGHT_LAYER
		play(home)

	func play(at: Vector2) -> void:
		_t = 0.0
		g.pin(_kite, at - Vector2(APART, 0.0))
		_ship.position = at + Vector2(APART, 0.0)

	func tick(delta: float) -> void:
		_t += delta
		_lamp.position = g.at + Vector2.from_angle(_t * TAU / TURN - PI * 0.5) * ORBIT
		_light.position = _lamp.position


## 只调用 Fx.light：每隔一小会儿在新位置点一盏很快熄灭的灯，连起来就是一团移动的光。
class LitLand extends Exhibit:
	const EVERY: float = 0.1
	const TURN: float = 9.0
	const ORBIT := Vector2(330.0, 330.0)
	var _lamp: Node2D
	var _t: float = 0.0
	var _due: float = 0.0

	func _init() -> void:
		id = &"lit_land"
		title = "山水受光"
		period = INF
		look = "光走到哪里，哪里的山壁和谷里的雾就泛起暖色，走开就暗回去。点一下战场，看爆炸那种一闪而过的光。"
		how = "背景是单独渲染的三维山谷，垫在战场底下。战场上打光时，山谷里的同一位置也点一盏灯，山和雾都染上它的颜色。"
		terms = [["三维背景", "3D background"], ["点光源", "Omni light"], ["高度雾", "Height fog"]]

	func enter() -> void:
		_lamp = g.add_lamp()

	func play(at: Vector2) -> void:
		_t = 0.0
		_due = 0.0
		Fx.light(at, LAMP, float(Fx.SIZES[&"l"]["light"]), 1.9, 0.7)

	func tick(delta: float) -> void:
		_t += delta
		var a: float = _t * TAU / TURN
		_lamp.position = home + Vector2(sin(a) * ORBIT.x, sin(a * 2.0) * ORBIT.y * 0.6)
		_due -= delta
		if _due <= 0.0:
			_due = EVERY
			Fx.light(_lamp.position, LAMP, 330.0, 1.0, 0.42)


## 只有冲击波，没有爆炸。数值取自爆炸最大一档，推开的力度放大，不然没有爆炸带着很难注意到。
class Wave extends Exhibit:
	const BOOST: float = 4.0
	var _centre: Vector2 = Vector2.INF

	func _init() -> void:
		id = &"wave"
		title = "冲击波"
		period = 2.0
		look = "一圈波从中间往外推，经过的山水和敌弹都被推歪，再弹回原位。盯着山的边线和敌弹看。这里的力度是大爆炸的四倍，方便看清。"
		how = "战场画完以后，着色器把整幅画面读回来，按离圆心的远近挪一挪再显示。爆炸和斩击都会触发它。"
		terms = [["后处理", "Post-processing"], ["屏幕扭曲", "Screen-space distortion"]]

	func enter() -> void:
		_centre = Vector2.INF
		_ring(home)

	func play(at: Vector2) -> void:
		_ring(at)
		var s: Dictionary = Fx.SIZES[&"l"]
		Fx.wave(at, float(s["wave"]), float(s["push"]) * BOOST, 0.3 + 0.25 * float(s["life"]))

	func _ring(p: Vector2) -> void:
		if p == _centre and g.bullets.count > 0:
			return
		_centre = p
		g.bullets.clear_all()
		g.orbit_bullets(p, 70.0, 6, 9.0, EnemyBullets.RICE, EnemyBullets.CYAN)
		g.orbit_bullets(p, 135.0, 12, -9.0, EnemyBullets.PETAL, EnemyBullets.MAGENTA)
		g.orbit_bullets(p, 200.0, 18, 9.0, EnemyBullets.RICE, EnemyBullets.CYAN)


## 爆炸刚起、敌弹还在飞的时候进入执笔状态，维持一会儿再退出。
class InkTone extends Exhibit:
	## 爆炸后隔多久落笔、按住多久（真实秒，与执笔计时一致）。
	const DELAY: float = 0.16
	const HOLD: float = 2.1
	var _t: float = -1.0

	func _init() -> void:
		id = &"ink_tone"
		title = "执笔转墨色"
		period = 3.4
		home = Vector2(450.0, 520.0)
		look = "按住执笔的那段时间：山水褪成水墨，四周压暗、微微泛红；敌弹和火这些又亮又鲜艳的东西留着本色，一起慢下来。松手就恢复。"
		how = "全场时间放慢，粒子和敌弹都跟着慢。画面显示前的最后一步逐点看颜色：又亮又鲜艳的和偏红的留着，其余换成墨色。"
		terms = [["调色", "Color grading"], ["慢镜", "Slow motion / Bullet time"]]

	func play(at: Vector2) -> void:
		g.bullets.clear_all()
		g.orbit_bullets(at, 170.0, 10, 90.0, EnemyBullets.RICE, EnemyBullets.CYAN)
		g.orbit_bullets(at, 250.0, 14, -90.0, EnemyBullets.PETAL, EnemyBullets.MAGENTA)
		Clock.set_brush_slow(false)
		Fx.explode(at, &"m", &"shot")
		_t = 0.0

	func tick(_delta: float) -> void:
		if _t < 0.0:
			return
		_t += Clock.real_delta
		Clock.set_brush_slow(_t > DELAY and _t < DELAY + HOLD)
		if _t >= DELAY + HOLD:
			_t = -1.0

	func leave() -> void:
		Clock.set_brush_slow(false)
		_t = -1.0


## 每放一次就把泛光开关拨一下；场上一直有自机弹、火星、敌弹和爆炸可比。
class Glow extends Exhibit:
	var _env: Environment
	var _was: bool = true
	var _kite: Enemy
	var _ship: Player
	var _on: bool = true

	func _init() -> void:
		id = &"glow"
		title = "泛光开关"
		period = 2.4
		home = Vector2(450.0, 380.0)
		look = "对着看爆炸的火和机首的枪口光：开着时火心更亮、更黄，边上晕出一层暖光；关掉就只剩火本身。每放一次自动换一边。"
		how = "画布里存得下比白更亮的颜色，引擎自带的泛光只挑这些地方往外晕。最后的色调映射用线性一档，超亮的部分直接截成屏幕最亮。"
		terms = [["泛光", "Bloom / Glow"], ["色调映射", "Tone mapping"]]

	func enter() -> void:
		_env = _find_environment()
		if _env != null:
			_was = _env.glow_enabled
		_on = false
		_kite = g.add_enemy(Gallery.KITE, home)
		_ship = g.add_player(home + Vector2(0.0, 420.0))
		g.player_fires = true

	func play(at: Vector2) -> void:
		# 对比用的爆炸放在点击处下方，铜风筝太靠下它就出画面了。
		at.y = minf(at.y, 900.0)
		g.pin(_kite, at)
		_ship.position = Vector2(clampf(at.x, Player.MIN_X, Player.MAX_X), minf(at.y + 420.0, Player.MAX_Y))
		g.bullets.clear_all()
		g.orbit_bullets(at, 150.0, 10, 30.0, EnemyBullets.RICE, EnemyBullets.CYAN)
		Fx.explode(at + Vector2(-230.0 if at.x > 450.0 else 230.0, 190.0), &"m", &"shot")
		_on = not _on
		if _env != null:
			_env.glow_enabled = _on
			Game.set_hint("泛光：开" if _on else "泛光：关")

	func leave() -> void:
		if _env != null:
			_env.glow_enabled = _was
		Game.set_hint("")

	## 管战场画布的那个环境；三维背景在自己的视口里另有一个。
	func _find_environment() -> Environment:
		for n: Node in g.get_tree().root.find_children("*", "WorldEnvironment", true, false):
			if n.get_viewport() == g.get_viewport():
				return (n as WorldEnvironment).environment
		return null
