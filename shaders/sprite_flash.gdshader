shader_type canvas_item;
// 机体精灵：受击时整机泛白。仍然接受二维动态光（贴图自带法线）。

instance uniform float flash = 0.0;

void fragment() {
	// 进到这里时 COLOR 已经是「贴图 × 调色」，不要再采一次贴图去乘：那样颜色和透明度都被平方，机体发黑、边缘变硬。
	// 泛白是把本色提亮几倍（保留色相），和以前的观感一样。
	vec4 c = COLOR;
	c.rgb *= mix(vec3(1.0), vec3(2.8, 2.5, 2.0), clamp(flash, 0.0, 1.0));
	COLOR = c;
}
