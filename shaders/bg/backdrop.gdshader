shader_type canvas_item;
render_mode blend_disabled;
// 山水背景贴到战场上时的最后几步（自网页版合成阶段移植）：
// 云影与斜照的光带、上方淡出到纸色、中路提亮让战机更清楚、宣纸底纹。
#include "res://shaders/bg/noise.gdshaderinc"

// 背景贴图覆盖的范围（逻辑单位）：比战场每边多出 margin。
uniform float margin = 32.0;
uniform float scroll = 0.0;
uniform float dawn = 0.45;
// 光带强度（0 关闭）。
uniform float bands = 1.0;

void fragment() {
	vec3 col = texture(TEXTURE, UV).rgb;
	vec2 full = vec2(900.0, 1200.0) + vec2(margin * 2.0);
	vec2 pf = UV * full - vec2(margin);
	// 与网页版一致的坐标：左下为原点，y 向上。
	vec2 p = vec2(pf.x, 1200.0 - pf.y);
	vec2 uv = clamp(p / vec2(900.0, 1200.0), vec2(0.0), vec2(1.0));
	vec3 paper = mix(hexc(0x92b3ac), hexc(0xf4cd8e), dawn);

	// 山后的云影沿峡谷向下掠过
	float across = (p.y - 1200.0 + 0.64 * p.x) / (1.0 + 0.00052 * p.x);
	vec2 q = vec2(p.x * 0.0022 + TIME * 0.063, (across + scroll * 0.54) * 0.007);
	float wisps = vnoise(q * vec2(3.3, 0.82) - vec2(0.0, TIME * 0.12));
	float mist = vnoise(q) * 0.62 + vnoise(q * vec2(2.0, 3.2) + wisps) * 0.38;
	float light = smoothstep(0.29, 0.88, mist);
	float gold = light * (0.26 + 0.74 * dawn);
	vec3 band = mix(vec3(0.40, 0.73, 0.92), vec3(1.12, 1.04, 0.94), light);
	col *= mix(vec3(1.0), band, bands);
	col += hexc(0xffc565) * gold * 0.10 * bands;

	float edgeX = abs(uv.x - 0.5) * 2.0;
	col = mix(col, paper, smoothstep(0.45, 1.0, uv.y) * 0.45);
	col = mix(paper, col, mix(0.72, 1.0, edgeX * edgeX));
	col *= mix(0.83, 1.0, smoothstep(0.0, 0.85, edgeX));
	col *= paper_k(p);
	COLOR = vec4(col, 1.0);
}
