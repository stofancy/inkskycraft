shader_type canvas_item;
// 机体精灵：受击时整机泛白。仍然接受二维动态光（贴图自带法线）。

instance uniform float flash = 0.0;

void fragment() {
	vec4 c = texture(TEXTURE, UV);
	c.rgb = mix(c.rgb, vec3(2.8, 2.5, 2.0), clamp(flash, 0.0, 1.0));
	COLOR = c * COLOR;
}
