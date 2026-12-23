shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 发光粒子：火星、余烬、金屑。颜色按粒子寿命从 col_a 走到 col_b 再到 col_c（线性 HDR，直接写亮度）。
// 粒子有一层实体颜色盖住背景，所以在浅色山水上也看得清；芯部亮度超过 1，由泛光带出辉光。
// streak 大于 0.5 时沿粒子自己的 Y 轴拉成一道（配合粒子材质的「Y 轴对齐速度」）。
#include "res://shaders/fx/fx_noise.gdshaderinc"

uniform vec3 col_a = vec3(3.4, 2.4, 1.0);
uniform vec3 col_b = vec3(2.4, 0.8, 0.1);
uniform vec3 col_c = vec3(0.4, 0.02, 0.0);
// 寿命的这个比例处到达 col_b。
uniform float mid = 0.35;
// 实体颜色的不透明度。
uniform float body = 0.75;
uniform float streak = 0.0;
// 寿命末段用来淡出的比例。
uniform float fade_out = 0.4;
// 闪烁幅度 0..1（余烬用）。
uniform float flicker = 0.0;
// 拉成一道时粗亮的头朝哪边：1 朝前进方向，-1 朝后。
uniform float lead = -1.0;
// 尾巴最细不低于几个屏幕像素（按比例变淡来补），免得细尾巴断成一节一节。0 表示不管。
uniform float min_px = 0.0;
// 刚出来时头上那一点白热的亮度，随寿命很快冷下来。0 表示没有。
uniform float hot = 0.0;
// 1 把齐头的一道磨成圆尖的头，贴近看不像一截管子。0 保持齐头。
uniform float nose = 0.0;

varying float v_life;
varying float v_rand;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	v_rand = fx_hash1(float(INSTANCE_ID));
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float d = length(p);
	float thin = 1.0;
	float head = 1.0;
	if (streak > 0.5) {
		// 头重尾轻的一道。贴图的 Y 正方向是前进方向。
		float along = clamp(0.5 + lead * p.y * 0.5, 0.0, 1.0);
		head = along * along;
		float w = mix(0.12, 1.0, head);
		w *= mix(1.0, sqrt(clamp((1.0 - along) * 3.6, 0.0, 1.0)), nose);
		float least = min_px * length(vec2(dFdx(p.x), dFdy(p.x)));
		thin = min(1.0, w / max(least, 0.0001));
		w = max(w, least);
		d = max(abs(p.x) / w, smoothstep(0.75, 1.0, abs(p.y)));
	}
	float soft = 1.0 - smoothstep(0.35, 1.0, d);
	float core = exp(-d * d * 7.0);
	vec3 col = mix(col_a, col_b, smoothstep(0.0, mid, v_life));
	col = mix(col, col_c, smoothstep(mid, 1.0, v_life));
	float life_a = 1.0 - smoothstep(1.0 - fade_out, 1.0, v_life);
	float tw = 1.0 - flicker * (0.5 + 0.5 * sin(TIME * (18.0 + 14.0 * v_rand) + v_rand * 40.0));
	float k = life_a * tw * thin * COLOR.a;
	vec3 white = vec3(1.0, 0.84, 0.62) * hot * core * core * head * head * (1.0 - smoothstep(0.0, mid, v_life));
	COLOR = vec4((col * (soft * 0.55 + core * 1.5) + white) * k, soft * body * k);
}
