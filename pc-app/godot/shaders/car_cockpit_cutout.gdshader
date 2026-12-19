shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_disabled, diffuse_burley, specular_schlick_ggx;

// Automotive clearcoat PBR shader with optional local-space windshield cutout
// for single-mesh opaque-window Rally cars in VR / Desktop Cockpit view.

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec4 albedo_tint : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform float metal_val : hint_range(0.0, 1.0) = 0.36;
uniform float rough_val : hint_range(0.0, 1.0) = 0.20;
uniform float clearcoat_val : hint_range(0.0, 1.0) = 1.0;
uniform float clearcoat_rough : hint_range(0.0, 1.0) = 0.04;
uniform bool use_tex = false;
uniform bool cockpit_clip = false;
uniform vec3 clip_min = vec3(-0.7, 0.7, -0.5);
uniform vec3 clip_max = vec3(0.7, 1.25, 1.0);

varying vec3 v_local_pos;

void vertex() {
	v_local_pos = VERTEX;
}

void fragment() {
	if (cockpit_clip) {
		if (
			v_local_pos.x >= clip_min.x && v_local_pos.x <= clip_max.x &&
			v_local_pos.y >= clip_min.y && v_local_pos.y <= clip_max.y &&
			v_local_pos.z >= clip_min.z && v_local_pos.z <= clip_max.z
		) {
			discard;
		}
	}
	vec3 col = albedo_tint.rgb;
	if (use_tex) {
		col *= texture(albedo_tex, UV).rgb;
	}
	ALBEDO = col;
	METALLIC = metal_val;
	ROUGHNESS = rough_val;
	CLEARCOAT = clearcoat_val;
	CLEARCOAT_ROUGHNESS = clearcoat_rough;
	SPECULAR = 0.58;
}
