shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 冲击的一瞥：几段断开的飞白，像干笔在空中扫过，一闪就没。
// 每段的远近、弧长、粗细都不同，合不成一个圈；主要的冲击感由画面扭曲（Fx.wave）来给。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 ink = vec3(0.02, 0.022, 0.024);
uniform float opacity = 0.4;

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	if (r > 1.0 || r < 0.15) {
		discard;
	}
	vec2 dir = p / r;
	// 沿圆周的疏密：只有两三段超过门槛。
	float seg = fx_noise(dir * 1.35 + seed * 5.0);
	float press = smoothstep(0.52, 0.80, seg);
	// 半径：先快后慢；每段快慢不同，弧是歪的。
	float rad = (0.30 + 0.55 * (1.0 - pow(1.0 - v_life, 2.4))) * (0.78 + 0.45 * fx_noise(dir * 0.9 + seed * 2.0 + 9.0));
	float w = 0.10 * press;
	float d = (r - rad) / max(w, 0.001);
	float band = (1.0 - smoothstep(0.0, 1.0, abs(d))) * step(0.001, press);
	// 飞白：沿弧线方向拉长的干笔丝，丝与丝之间露底。
	float hair = fx_noise(vec2(r * 60.0, atan(p.y, p.x) * 2.2 + seed));
	float gap = fx_noise(dir * 9.0 + seed);
	float dry = smoothstep(0.40, 0.70, hair * 0.7 + gap * 0.35 + 0.12 * (1.0 - v_life));
	float a = band * dry * opacity * (1.0 - v_life) * smoothstep(0.0, 0.12, v_life) * COLOR.a;
	COLOR = vec4(ink * a, a);
}
