extends SceneTree
## 把 Godot 引擎的许可、它带的第三方组件清单和各许可全文写成一个文本文件，随 exe 一起发。
## 内容直接向引擎要（Engine.get_license_text 等），所以和实际用的引擎版本一致。
## 用法：godot4 --headless --script tools/licenses.gd -- <输出文件>


func _init() -> void:
	var args: PackedStringArray = OS.get_cmdline_user_args()
	if args.is_empty():
		push_error("用法：godot4 --headless --script tools/licenses.gd -- <输出文件>")
		quit(2)
		return
	var v: Dictionary = Engine.get_version_info()
	var out := PackedStringArray()
	out.append("本游戏使用 Godot Engine %s.%s.%s 制作。" % [v["major"], v["minor"], v["patch"]])
	out.append("This game uses Godot Engine, available under the following license:")
	out.append("")
	out.append(Engine.get_license_text())
	out.append("")
	out.append("=".repeat(78))
	out.append("Godot Engine 包含的第三方组件 / Third-party components bundled with Godot Engine")
	out.append("=".repeat(78))
	for comp: Dictionary in Engine.get_copyright_info():
		out.append("")
		out.append(String(comp["name"]))
		for part: Dictionary in comp["parts"]:
			for c: String in part["copyright"]:
				out.append("    (c) " + c)
			out.append("    License: " + String(part["license"]))
	var texts: Dictionary = Engine.get_license_info()
	var names: Array = texts.keys()
	names.sort()
	for n: String in names:
		out.append("")
		out.append("=".repeat(78))
		out.append("License: " + n)
		out.append("=".repeat(78))
		out.append(String(texts[n]))
	var f: FileAccess = FileAccess.open(args[0], FileAccess.WRITE)
	if f == null:
		push_error("写不了 %s（错误 %d）" % [args[0], FileAccess.get_open_error()])
		quit(1)
		return
	f.store_string("\n".join(out) + "\n")
	f.close()
	quit(0)
