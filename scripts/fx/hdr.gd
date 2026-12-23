class_name Hdr
## 画布开了 HDR 之后，引擎把 modulate、顶点色、Line2D / draw_* 的颜色都当成 sRGB，再换算成线性值去画；
## 大于 1 的数会被换算得更大（2.2 会变成 6.2）。想让画面上得到线性值 (r, g, b)，先用 enc() 编码一次再交给引擎。
## 多实例批量绘制的实例颜色、INSTANCE_CUSTOM、CUSTOM0、不带 source_color 的着色器参数不做换算，直接写线性值。
## （结论来自 scripts/dev/color_probe.gd 的读回实验。）


static func enc(r: float, g: float, b: float, a: float = 1.0) -> Color:
	return Color(_e(r), _e(g), _e(b), a)


static func enc_color(c: Color) -> Color:
	return Color(_e(c.r), _e(c.g), _e(c.b), c.a)


static func _e(v: float) -> float:
	if v <= 0.0031308:
		return maxf(v, 0.0) * 12.92
	return 1.055 * pow(v, 1.0 / 2.4) - 0.055
