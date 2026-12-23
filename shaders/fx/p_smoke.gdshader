shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 墨烟：火熄之后飘走的几缕淡墨。一丝一丝的，被风沿屏幕纵向扯长，越扯越细、越淡。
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
	// 两次推歪取样位置，得到打卷的丝。
	vec2 w = vec2(fx_noise(p * 1.6 + o + vec2(0.0, -t * 0.9)), fx_noise(p * 1.6 + o.yx + vec2(23.0, t * 0.7))) - 0.5;
	vec2 q = p + w * (0.7 + 0.8 * t);
	vec2 s = q * vec2(2.5, 1.15 - 0.3 * t) + o;
	float n = fx_fbm(s);
	float n2 = fx_noise(s * 3.1 + 5.0);
	// 丝：噪声的「中线」附近是一缕，离开中线就淡下去；随寿命越来越细。
	float strand = 1.0 - smoothstep(0.0, mix(0.26, 0.09, t), abs(n - 0.47 + 0.05 * (n2 - 0.5)));
	float body = smoothstep(0.42 + 0.22 * t, 0.72 + 0.22 * t, n + 0.12 * n2);
	float env = 1.0 - smoothstep(0.30, 0.95, r + 0.7 * (w.x + w.y));
	env *= 1.0 - smoothstep(0.8, 1.0, r);
	float m = env * max(body, strand * 0.62);
	float a = m * opacity * smoothstep(0.0, 0.16, t) * (1.0 - smoothstep(0.35, 1.0, t)) * COLOR.a;
	COLOR = vec4(mix(pale, dark, smoothstep(0.1, 0.8, m)) * a, a);
}
