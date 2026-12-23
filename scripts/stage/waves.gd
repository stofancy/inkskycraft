extends RefCounted
## 这一分钟的敌人编排。时间是战场秒数（执笔慢镜时会变慢）。
## 事件：{"t": 秒, "kind": 类型, ...}
##   hornet       飞蜂，x 为入场横坐标
##   kite_cross   铜风筝横穿，left 为是否从左侧入场，y 为高度
##   kite_hover   铜风筝悬停，x、y 为停留位置，stay 为停留秒数
##   banner       章节卡；hint 战场顶部的提示（text 为空则收起）


static func build() -> Array:
	var ev: Array = []
	ev.append({"t": 0.3, "kind": "banner", "title": "晓山返笔", "subtitle": "第一幕", "seconds": 3.2})
	# 一、四只飞蜂（与网页版开场相同的站位）
	_hornets(ev, [[2.6, 360], [3.3, 540], [4.3, 288], [5.0, 612]])
	# 二、左右两列
	_hornets(ev, [[7.6, 120], [7.95, 200], [8.3, 280], [9.4, 780], [9.75, 700], [10.1, 620]])
	# 三、第一只铜风筝，敌弹出现后提示执笔
	ev.append({"t": 12.5, "kind": "kite_cross", "left": true, "y": 245.0})
	_hornets(ev, [[13.2, 560], [13.9, 680], [14.6, 440]])
	# 提示赶在铜风筝入场前的空当出现，留出读字的时间；画出像样的一笔后收起，一直不画就留到 32 秒。
	ev.append({"t": 11.2, "kind": "hint", "text": "按住鼠标左键拖动画一笔：斩敌机，断敌弹\n键盘按住 C、手柄按住 X，用方向推笔尖"})
	ev.append({"t": 32.0, "kind": "hint", "text": ""})
	# 四、两只铜风筝对穿
	ev.append({"t": 19.5, "kind": "kite_cross", "left": false, "y": 215.0})
	ev.append({"t": 20.4, "kind": "kite_cross", "left": true, "y": 330.0})
	_hornets(ev, [[21.5, 300], [22.0, 450], [22.5, 600], [24.0, 150], [24.0, 750]])
	# 五、飞蜂群
	_hornets(ev, [[28.0, 450], [28.35, 390], [28.35, 510], [28.7, 330], [28.7, 570], [29.05, 270], [29.05, 630], [29.4, 210], [29.4, 690]])
	# 六、两只悬停的铜风筝
	ev.append({"t": 31.5, "kind": "kite_hover", "x": 300.0, "y": 250.0, "stay": 7.0})
	ev.append({"t": 32.3, "kind": "kite_hover", "x": 600.0, "y": 210.0, "stay": 7.0})
	_hornets(ev, [[34.0, 100], [34.0, 800], [35.0, 180], [35.0, 720], [36.0, 260], [36.0, 640]])
	# 七、三只铜风筝交叉火力
	ev.append({"t": 40.5, "kind": "kite_cross", "left": true, "y": 200.0})
	ev.append({"t": 41.3, "kind": "kite_cross", "left": false, "y": 300.0})
	ev.append({"t": 42.0, "kind": "kite_hover", "x": 450.0, "y": 160.0, "stay": 8.0})
	_hornets(ev, [[44.0, 140], [44.5, 760], [45.0, 220], [45.5, 680], [46.0, 300], [46.5, 600]])
	# 八、收尾：四只铜风筝列阵
	ev.append({"t": 50.5, "kind": "kite_hover", "x": 180.0, "y": 230.0, "stay": 9.0})
	ev.append({"t": 50.75, "kind": "kite_hover", "x": 360.0, "y": 190.0, "stay": 9.0})
	ev.append({"t": 51.0, "kind": "kite_hover", "x": 540.0, "y": 190.0, "stay": 9.0})
	ev.append({"t": 51.25, "kind": "kite_hover", "x": 720.0, "y": 230.0, "stay": 9.0})
	_hornets(ev, [[52.5, 90], [52.5, 810], [54.0, 130], [54.0, 770], [55.5, 90], [55.5, 810], [56.5, 450], [57.0, 390], [57.0, 510]])
	ev.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["t"]) < float(b["t"]))
	return ev


static func _hornets(ev: Array, list: Array) -> void:
	for item: Array in list:
		ev.append({"t": float(item[0]), "kind": "hornet", "x": float(item[1])})
