shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

// Vulkan Forward+ Multi-Biome Rallye Terrain Shader (v1.9.83 PC Upgrade)
// Features:
// - Real OmegaSim PBR textures & normal maps (asphalt, gravel, grass, concrete)
// - Triplanar cliff rock projection (zero UV stretching on steep embankments/cuts)
// - Animated rain puddle ripples & glossy low-roughness mirror reflections when wet
// - Dual-scale macro anti-tiling + damp moss/rut richness + snow micro-glint

uniform sampler2D tex_asphalt : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_asphalt_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_kies : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_kies_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_rasen : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_beton : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_beton_n : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;

uniform float wetness : hint_range(0.0, 1.0) = 0.0;
uniform float snow_cover : hint_range(0.0, 1.0) = 0.0;
uniform float tex_scale = 0.14;
uniform float cliff_scale = 0.085;

varying vec3 v_world_pos;
varying vec3 v_world_nrm;
varying vec4 v_biome; // x=glanz, y=grain, z=snow, w=road

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
	float v = 0.0;
	v += vnoise(p) * 0.62;
	v += vnoise(p * 2.13 + vec2(17.1, -9.4)) * 0.38;
	return v;
}

vec3 sample_triplanar(sampler2D tex, vec3 wp, vec3 wn, float sc) {
	vec3 w = abs(wn);
	w = pow(w, vec3(4.0));
	w /= max(0.0001, w.x + w.y + w.z);
	vec3 cx = texture(tex, wp.zy * sc).rgb;
	vec3 cy = texture(tex, wp.xz * sc).rgb;
	vec3 cz = texture(tex, wp.xy * sc).rgb;
	return cx * w.x + cy * w.y + cz * w.z;
}

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	v_world_nrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
	v_biome = vec4(CUSTOM0.x, CUSTOM0.y, CUSTOM0.z, CUSTOM0.w);
}

void fragment() {
	vec2 uv_road = UV * 1.5;
	vec2 uv_road_far = UV * 0.34 + vec2(0.21, 0.67);
	vec2 uv_world = v_world_pos.xz * tex_scale;
	float macro_n = fbm2(v_world_pos.xz * 0.017);
	float detail_n = vnoise(v_world_pos.xz * 0.38 + vec2(11.3, 7.1));
	float micro_n = vnoise(v_world_pos.xz * 1.85 + vec2(-3.2, 14.7));
	float puddle_raw = fbm2(v_world_pos.xz * 0.13 + vec2(4.7, -9.2));
	float puddle_n = smoothstep(0.47, 0.71, puddle_raw);

	// Dual-scale anti-tiled road PBR sampling
	vec3 col_asph = mix(texture(tex_asphalt, uv_road).rgb, texture(tex_asphalt, uv_road_far).rgb, 0.28);
	vec3 nrm_asph = mix(texture(tex_asphalt_n, uv_road).rgb, texture(tex_asphalt_n, uv_road_far).rgb, 0.22);
	vec3 col_kies = mix(texture(tex_kies, uv_road * 1.25).rgb, texture(tex_kies, uv_road_far * 1.4).rgb, 0.26);
	vec3 nrm_kies = mix(texture(tex_kies_n, uv_road * 1.25).rgb, texture(tex_kies_n, uv_road_far * 1.4).rgb, 0.20);
	vec3 col_rasen = mix(texture(tex_rasen, uv_world * 0.72).rgb, texture(tex_rasen, uv_world * 0.19 + 0.41).rgb, 0.35);

	// Triplanar steep cliff rock sampling (zero UV stretching)
	vec3 col_cliff = sample_triplanar(tex_beton, v_world_pos, v_world_nrm, cliff_scale);
	vec3 nrm_cliff = sample_triplanar(tex_beton_n, v_world_pos, v_world_nrm, cliff_scale);

	float road_mask = clamp(v_biome.w, 0.0, 1.0);
	float grain = clamp(v_biome.y * 1.85, 0.0, 1.0);
	float snow_m = clamp(max(v_biome.z, snow_cover * 0.68), 0.0, 1.0);

	vec3 road_tex = mix(col_asph, col_kies, grain);
	vec3 road_nrm = mix(nrm_asph, nrm_kies, grain);
	float road_luma = dot(road_tex, vec3(0.299, 0.587, 0.114));
	vec3 road_col = COLOR.rgb * mix(0.58, 1.54, clamp(road_luma * 1.38, 0.0, 1.0));
	// Subtle micro-aggregate tonal variation along road
	road_col *= mix(0.88, 1.12, macro_n * 0.6 + micro_n * 0.4);

	// Rich roadside grass, damp moss & mountain forest floor variation
	float grass_luma = dot(col_rasen, vec3(0.299, 0.587, 0.114));
	vec3 verge_col = COLOR.rgb * mix(0.62, 1.42, clamp(grass_luma * 1.50, 0.0, 1.0));
	verge_col *= mix(0.76, 1.22, macro_n);
	vec3 moss_tint = verge_col * vec3(0.86, 1.08, 0.78);
	verge_col = mix(verge_col, moss_tint, smoothstep(0.55, 0.85, detail_n) * (1.0 - snow_m));

	vec3 base_col = mix(verge_col, road_col, road_mask);

	// Triplanar rock cliff strata on steep slopes
	float slope = clamp(1.0 - abs(v_world_nrm.y), 0.0, 1.0);
	float cliff_mask = smoothstep(0.20, 0.48, slope) * (1.0 - road_mask * 0.92);
	float strata = 0.80 + 0.24 * sin(v_world_pos.y * 1.8 + macro_n * 4.2);
	vec3 cliff_col = col_cliff * vec3(0.74, 0.70, 0.66) * strata * mix(0.76, 1.18, detail_n);
	base_col = mix(base_col, cliff_col, cliff_mask);

	// Dynamic rain wetness, dark damp patches & mirror puddles
	float puddle_mask = puddle_n * road_mask * smoothstep(0.12, 0.42, wetness) * (1.0 - snow_m * 0.85);
	float wet_here = wetness * (0.34 + 0.66 * puddle_n * road_mask);
	base_col *= mix(1.0, 0.52, wet_here);

	// Animated concentric raindrop ripples in road puddles
	vec2 ripple_n = vec2(0.0);
	if (puddle_mask > 0.08 && snow_cover < 0.35) {
		vec2 rp = v_world_pos.xz * 1.65;
		vec2 cell = floor(rp);
		vec2 f = fract(rp) - 0.5;
		float ph = fract(TIME * 0.92 + hash21(cell));
		float d = length(f);
		float ring = sin((d - ph * 0.55) * 42.0) * exp(-abs(d - ph * 0.55) * 18.0) * (1.0 - ph);
		ripple_n = normalize(f + vec2(0.0001)) * ring * puddle_mask * 0.22;
	}

	// Snow micro-glint crystals
	float glint = pow(clamp(detail_n * micro_n * 1.85, 0.0, 1.0), 11.0) * snow_m * 0.62;
	base_col += vec3(glint * 0.92, glint * 0.96, glint);

	float rough = mix(0.92, mix(0.58, 0.86, grain), road_mask);
	rough = mix(rough, 0.85, cliff_mask);
	rough = mix(rough, 0.32, snow_m * (1.0 - grain * 0.32));
	rough = mix(rough, clamp(0.12 + (1.0 - puddle_n) * 0.24, 0.06, 0.42), wet_here);
	rough = mix(rough, 0.04, puddle_mask);
	rough = mix(rough, 0.13, v_biome.x * 0.68 * road_mask);

	ALBEDO = base_col;
	ROUGHNESS = clamp(rough, 0.04, 0.98);
	METALLIC = mix(0.0, 0.10, max(wet_here * 0.6, puddle_mask));
	SPECULAR = mix(0.38, 0.92, max(max(wet_here, puddle_mask), v_biome.x * road_mask));

	vec3 n_out = mix(vec3(0.5, 0.5, 1.0), road_nrm, road_mask * (0.95 - puddle_mask * 0.82));
	n_out = mix(n_out, nrm_cliff, cliff_mask * 0.95);
	n_out.xy = clamp(n_out.xy + ripple_n, 0.0, 1.0);
	NORMAL_MAP = n_out;
	NORMAL_MAP_DEPTH = mix(0.85, 1.55, max(grain * road_mask, cliff_mask));
}
