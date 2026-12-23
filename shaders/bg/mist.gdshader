shader_type fog;
// 谷雾：密度函数与网页版一致，交给引擎的体积雾去积分、受光、投影。
#include "res://shaders/bg/stage1_terrain.gdshaderinc"

// 雾 0..1。
uniform float fog_amount = 0.8;
uniform float density_scale = 1.0;
uniform vec3 tint : source_color = vec3(0.75, 0.80, 0.72);

void fog() {
	vec3 p = vec3(WORLD_POSITION.x, -WORLD_POSITION.z, WORLD_POSITION.y);
	DENSITY = fogDensity(p, TIME, fog_amount) * density_scale;
	ALBEDO = tint;
}
