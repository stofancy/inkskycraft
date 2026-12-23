shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 墨烟：火熄之后飘走的几缕淡墨，像墨在水里化开，被风沿屏幕纵向扯长，越扯越薄、越淡。
// 粒子不要给初始角度和自转：着色器里的 y 就是屏幕的下方。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 dark = vec3(0.012, 0.014, 0.016);
uniform vec3 pale = vec3(0.16, 0.17, 0.165);
uniform float opacity = 0.5;
// 从寿命的哪一段开始显出来（在此之前被火盖住，不必画）。
uniform float appear = 0.12;

varying float v_life;
varying flat vec2 v_rand;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	float id = float(INSTANCE_ID) + seed * 5.3;
	v_rand = vec2(fx_hash1(id + 11.0), fx_hash1(id + 47.0));
	// 还没到显出来的时候就缩成一点，不占填充。
	VERTEX *= step(appear, v_life) * vec2(0.86, 1.16);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	if (r > 1.0) {
		discard;
	}
	float t = clamp((v_life - appear) / (1.0 - appear), 0.0, 1.0);
	vec2 o = v_rand * 53.0;
	// 分两次推歪取样位置，先大后小，烟就打卷。每次都推得不重：一次推狠了，花纹会折叠成一圈套一圈的环。
	vec2 w = vec2(fx_gnoise(p * 1.5 + o + vec2(0.0, -t * 0.8)), fx_gnoise(p * 1.5 + o.yx + vec2(23.0, t * 0.6))) - 0.5;
	vec2 q = p + w * (0.42 + 0.20 * t);
	q += (vec2(fx_noise(q * 4.1 + o + vec2(3.0, -t * 1.4)), fx_noise(q * 4.1 + o.yx + vec2(31.0, t))) - 0.5) * (0.20 + 0.14 * t);
	float n = fx_gfbm(q * vec2(3.3, 1.6 - 0.5 * t) + o);
	float env = 1.0 - smoothstep(0.10, 0.95, length((p + w * 1.1) * vec2(1.3, 0.95)));
	// 密度减去随寿命升高的门槛：薄的地方先散掉，剩下几缕。
	float m = smoothstep(0.0, 0.80, env * 0.40 + (n - 0.5) * 2.0 - mix(0.06, 0.33, t)) * (1.0 - smoothstep(0.60, 1.0, r));
	float a = m * opacity * smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.30, 1.0, t)) * COLOR.a;
	COLOR = vec4(mix(pale, dark, smoothstep(0.1, 0.9, m)) * a, a);
}
