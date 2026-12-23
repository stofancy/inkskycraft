extends Node
## 声音出口（占位实现，接口已定）。音效按名字播放，名字是文件名去掉结尾的 _数字。

## 播放一个音效。volume_scale 是在该音效默认音量上再乘的倍率；pan_x 是战场横坐标 0..900，负数表示不做声像。
func play(_sfx: StringName, _volume_scale: float = 1.0, _pan_x: float = -1.0) -> void:
	pass


## 切换配乐，fade 为淡入淡出秒数。
func music(_track: StringName, _fade: float = 1.0) -> void:
	pass


func stop_music(_fade: float = 1.0) -> void:
	pass


## 慢镜强度 0..1：配乐压低通，音效略收。
func set_slowmo(_amount: float) -> void:
	pass


## 运笔摩擦声：speed 为笔尖速度（逻辑单位每秒），0 表示停笔静音。
func brush_loop(_speed: float) -> void:
	pass
