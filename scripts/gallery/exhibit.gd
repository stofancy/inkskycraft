class_name Exhibit
extends RefCounted
## 陈列室里的一项：名字、三段说明，以及怎么放。具体内容在 exhibits.gd。

## 命令行 --fx=<id> 用它直接打开这一项。
var id: StringName = &""
var title: String = ""
## 看什么。
var look: String = ""
## 怎么做的。
var how: String = ""
## 行话，每项是 [中文, 英文]。
var terms: Array = []
## 每隔多少秒自动重放（战场时间，慢放时跟着变长）。INF 表示这一项自己一直在动。
var period: float = 2.6
## 选中后先等多少秒再放第一次。
var lead: float = 0.0
## 不点战场时放在哪里。
var home: Vector2 = Vector2(450.0, 560.0)
## 布景往两侧和上下各占多宽。点在战场边上时按它往里收，免得一半落到画面外。
var room: Vector2 = Vector2.ZERO

var g: Gallery = null


## 选中这一项时布置场面。
func enter() -> void:
	pass


## 放一次。at 是战场坐标。
func play(_at: Vector2) -> void:
	pass


## 每帧调用，delta 是战场时间。
func tick(_delta: float) -> void:
	pass


## 离开这一项时收拾：场上的机体、子弹、笔迹由陈列室统一清掉，这里只还原自己改过的全局设置。
func leave() -> void:
	pass
