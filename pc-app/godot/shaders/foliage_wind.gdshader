shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_disabled, diffuse_burley, specular_schlick_ggx;

uniform vec3 base_tint : source_color = vec3(0.18, 0.34, 0.14);
uniform float wind_strength : hint_range(0.0, 1.5) = 0.28;
uniform float snow_amount : hint_range(0.0, 1.0) = 0.0;

varying vec3 v_world_pos;
varying float v_height_t;

void vertex() {
	vec3 wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	v_height_t = clamp(VERTEX.y / 6.0, 0.0, 1.0);
	float sway = sin(TIME * 1.45 + wp.x * 0.18 + wp.z * 0.14) + 0.4 * sin(TIME * 2.9 + wp.z * 0.32);
	float amp = wind_strength * v_height_t * v_height_t;
	VERTEX.x += sway * amp * 0.22;
	VERTEX.z += sway * amp * 0.14;
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float shade = mix(0.62, 1.18, v_height_t);
	float var_n = 0.88 + 0.24 * fract(sin(dot(floor(v_world_pos.xz * 0.5), vec2(12.9898, 78.233))) * 43758.5453);
	vec3 col = base_tint * COLOR.rgb * shade * var_n;
	// Subtle snow frosting on upward-facing foliage
	float up_mask = smoothstep(0.15, 0.72, NORMAL.y) * snow_amount;
	col = mix(col, vec3(0.88, 0.92, 0.97), clamp(up_mask * 0.85, 0.0, 0.9));

	ALBEDO = col;
	ROUGHNESS = mix(0.82, 0.46, up_mask);
	SPECULAR = mix(0.22, 0.48, up_mask);
	BACKLIGHT = col * vec3(0.32, 0.42, 0.18) * (1.0 - up_mask);
}
