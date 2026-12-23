shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 余烬：飞散的小火屑。形状是不规则的一小片；忽明忽暗，越来越红，最后成一粒黑灰。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 col_hot = vec3(3.4, 2.0, 0.65);
uniform vec3 col_fire = vec3(2.7, 0.55, 0.05);
uniform vec3 col_deep = vec3(0.9, 0.06, 0.01);
uniform vec3 col_ash = vec3(0.02, 0.018, 0.018);
// 寿命的这个比例处火大致熄掉，剩下的是灰。
uniform float burn = 0.62;

varying float v_life;
varying flat vec3 v_rand;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	float id = float(INSTANCE_ID) + seed * 2.9;
	v_rand = vec3(fx_hash1(id), fx_hash1(id + 41.0), fx_hash1(id + 83.0));
	// 翻滚：每粒横向忽宽忽窄。
	VERTEX.x *= 0.35 + 0.65 * abs(cos(v_life * (9.0 + 16.0 * v_rand.y) + v_rand.x * 6.28));
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float d = length(p) + 0.55 * (fx_noise(p * 1.9 + v_rand.xy * 37.0) - 0.5);
	float flake = 1.0 - smoothstep(0.42, 0.56, d);
	float halo = exp(-dot(p, p) * 5.0);
	// 明灭：每粒各自的节奏，暗的时候几乎看不见火。
	float gust = fx_noise(vec2(v_life * (14.0 + 12.0 * v_rand.z), v_rand.x * 91.0));
	float die = burn * mix(0.55, 1.25, v_rand.y);
	float temp = (1.0 - smoothstep(0.0, die, v_life)) * mix(0.25, 1.35, gust);
	vec3 fire = mix(col_deep, col_fire, smoothstep(0.08, 0.35, temp));
	fire = mix(fire, col_hot, smoothstep(0.5, 1.0, temp));
	float lit = smoothstep(0.03, 0.14, temp);
	float ash = 0.75 * (1.0 - smoothstep(0.7, 1.0, v_life));
	vec3 col = mix(col_ash * ash, fire, lit) * flake + fire * halo * lit * temp * 0.35;
	COLOR = vec4(col * COLOR.a, flake * mix(ash, 0.95, lit) * COLOR.a);
}
