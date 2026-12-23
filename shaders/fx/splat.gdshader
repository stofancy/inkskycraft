shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 泼墨：爆炸瞬间溅在画面上的一滩墨，边缘有甩出去的墨指和散点；随后水痕外渗、慢慢淡去。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 ink = vec3(0.010, 0.012, 0.013);
uniform vec3 wash = vec3(0.20, 0.22, 0.21);
uniform float opacity = 0.9;
// 墨指的条数。
uniform float fingers = 9.0;

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float ang = atan(p.y, p.x);
	// 整滩墨在最初一小段时间里从中心长出来。
	float burst = 1.0 - pow(1.0 - min(1.0, v_life / 0.10), 2.0);
	float rr = r / max(burst, 0.02);
	// 主墨团：几个大鼓包加细碎的毛边。
	float n = fx_fbm(p * 2.2 + seed * 11.0);
	float blob = 0.24 + 0.18 * n + 0.04 * sin(ang * 3.0 + seed * 7.0);
	// 墨尖：轮廓在一些方向上甩出去，根部宽、越远越尖，长短不一。
	// 噪声沿圆周取样，绕一圈首尾相接；fingers 越大墨尖越密。
	vec2 dir = p / max(r, 0.001);
	// 取样方向随半径略微偏转，墨尖就带一点弯，不是笔直的刺。
	float bend = (fx_noise(vec2(seed * 3.0, r * 2.4)) - 0.5) * 1.1 * r;
	dir = vec2(dir.x * cos(bend) - dir.y * sin(bend), dir.x * sin(bend) + dir.y * cos(bend));
	float lobe = fx_noise(dir * fingers * 0.42 + seed * 17.0);
	float fine = fx_noise(dir * fingers * 1.3 + seed * 5.0);
	float reach = min(0.92, blob + 0.30 * pow(smoothstep(0.45, 0.95, lobe), 2.0) + 0.12 * pow(fine, 3.0));
	float shape = 1.0 - smoothstep(reach - 0.035, reach, rr);
	// 散点：墨团外面零星的小墨点。
	vec2 cell = floor(p * 9.0 + seed * 5.0);
	vec2 cp = fract(p * 9.0 + seed * 5.0) - 0.5;
	float dot_on = step(0.86, fx_hash(cell)) * (1.0 - smoothstep(0.55, 0.95, r)) * step(blob, r) * step(r, burst);
	float dots = dot_on * (1.0 - smoothstep(0.10, 0.22 + 0.2 * fx_hash(cell + 3.0), length(cp)));
	float body = max(shape, dots);
	// 水痕：比墨团大一圈的淡墨，随时间往外渗。
	float bleed = blob + 0.10 + 0.22 * v_life;
	float wet = (1.0 - smoothstep(bleed - 0.18, bleed, r + 0.12 * (n - 0.5))) * 0.30 * burst;
	// 浓墨只留一小会儿，随后被纸吸成一片淡痕，最后整体淡去；这样连着炸也不会把画面压黑、盖住笔迹。
	float dense = 1.0 - smoothstep(0.20, 0.62, v_life);
	float a_ink = body * mix(0.24, opacity, dense) * (1.0 - smoothstep(0.72, 1.0, v_life));
	float a_wet = wet * (1.0 - a_ink) * (1.0 - smoothstep(0.5, 1.0, v_life));
	float a = (a_ink + a_wet) * COLOR.a;
	vec3 col = (ink * a_ink + wash * a_wet) * COLOR.a;
	COLOR = vec4(col, a);
}
