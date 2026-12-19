class_name WorldEnvironmentFX
extends Node

## Vulkan Forward+ lighting (v1.9.83 PC upgrade): Physical Sky, tuned ACES Filmic,
## multi-tap HDR Glow, color grading contrast/saturation, sharp 4-split shadows,
## SSAO, SSIL, SSR, Volumetric Fog god-rays, optional SDFGI (Cinematic),
## and 4 live-switchable presets: Hoch | Ultra | Cinematic | VR 90Hz.

const PRESETS := ["Hoch", "Ultra", "Cinematic", "VR 90Hz"]

var current_preset_idx: int = 1 # Ultra default
var world_env: WorldEnvironment
var env: Environment
var sky_mat: PhysicalSkyMaterial
var sun: DirectionalLight3D

var _cur_tz: String = "tag"
var _cur_wet: float = 0.0
var _cur_fog_col: Color = Color(0.70, 0.78, 0.88)

func _ready() -> void:
	world_env = WorldEnvironment.new()
	env = Environment.new()
	var sky: Sky = Sky.new()
	sky_mat = PhysicalSkyMaterial.new()
	sky_mat.rayleigh_coefficient = 2.25
	sky_mat.mie_coefficient = 0.0085
	sky_mat.mie_eccentricity = 0.80
	sky_mat.turbidity = 4.0
	sky_mat.energy_multiplier = 1.08
	sky.sky_material = sky_mat
	env.sky = sky
	env.background_mode = Environment.BG_SKY
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_sky_contribution = 0.88
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 1.06
	env.tonemap_white = 1.35
	env.glow_enabled = true
	env.glow_normalized = true
	env.glow_intensity = 0.48
	env.glow_strength = 0.92
	env.glow_bloom = 0.10
	env.glow_hdr_threshold = 1.12
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	env.adjustment_enabled = true
	env.adjustment_contrast = 1.07
	env.adjustment_saturation = 1.08
	env.adjustment_brightness = 1.01
	env.fog_enabled = true
	env.fog_density = 0.0012
	env.fog_aerial_perspective = 0.45
	env.fog_sky_affect = 0.25
	env.volumetric_fog_anisotropy = 0.68
	env.volumetric_fog_sky_affect = 0.35
	world_env.environment = env
	add_child(world_env)

	sun = DirectionalLight3D.new()
	sun.name = "SunLight"
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 240.0
	sun.directional_shadow_blend_splits = true
	sun.directional_shadow_split_1 = 0.04
	sun.directional_shadow_split_2 = 0.14
	sun.directional_shadow_split_3 = 0.38
	sun.shadow_normal_bias = 1.6
	sun.shadow_bias = 0.04
	sun.shadow_blur = 1.25
	sun.rotation_degrees = Vector3(-40.0, -34.0, 0.0)
	add_child(sun)

	apply_preset(PRESETS[current_preset_idx])

func cycle_preset() -> String:
	current_preset_idx = (current_preset_idx + 1) % PRESETS.size()
	var p: String = PRESETS[current_preset_idx]
	apply_preset(p)
	return p

func get_preset_name() -> String:
	return PRESETS[current_preset_idx]

func apply_preset(preset_name: String) -> void:
	var idx: int = PRESETS.find(preset_name)
	if idx >= 0:
		current_preset_idx = idx
	match preset_name:
		"Hoch":
			env.ssao_enabled = true
			env.ssao_intensity = 1.35
			env.ssao_radius = 1.2
			env.ssil_enabled = false
			env.ssr_enabled = false
			env.sdfgi_enabled = false
			env.volumetric_fog_enabled = false
			env.glow_enabled = true
			sun.directional_shadow_max_distance = 175.0
		"Ultra":
			env.ssao_enabled = true
			env.ssao_intensity = 1.85
			env.ssao_radius = 1.35
			env.ssil_enabled = true
			env.ssil_intensity = 0.65
			env.ssr_enabled = true
			env.ssr_max_steps = 56
			env.ssr_fade_in = 0.14
			env.ssr_fade_out = 1.8
			env.sdfgi_enabled = false
			env.volumetric_fog_enabled = true
			env.volumetric_fog_density = 0.0046
			env.volumetric_fog_length = 200.0
			env.glow_enabled = true
			sun.directional_shadow_max_distance = 250.0
		"Cinematic":
			env.ssao_enabled = true
			env.ssao_intensity = 2.05
			env.ssao_radius = 1.5
			env.ssil_enabled = true
			env.ssil_intensity = 0.80
			env.ssr_enabled = true
			env.ssr_max_steps = 72
			env.ssr_fade_in = 0.12
			env.ssr_fade_out = 1.6
			env.sdfgi_enabled = true
			env.sdfgi_use_occlusion = true
			env.sdfgi_bounce_feedback = 0.62
			env.volumetric_fog_enabled = true
			env.volumetric_fog_density = 0.0062
			env.volumetric_fog_length = 240.0
			env.glow_enabled = true
			sun.directional_shadow_max_distance = 320.0
		"VR 90Hz":
			env.ssao_enabled = false
			env.ssil_enabled = false
			env.ssr_enabled = false
			env.sdfgi_enabled = false
			env.volumetric_fog_enabled = false
			env.glow_enabled = true
			env.glow_intensity = 0.30
			sun.directional_shadow_max_distance = 145.0
	_apply_lighting()

func update_weather(tz_id: String, wetness: float, fog_col_arr: Variant) -> void:
	_cur_tz = tz_id if not tz_id.is_empty() else "tag"
	_cur_wet = clampf(wetness, 0.0, 1.0)
	if typeof(fog_col_arr) == TYPE_ARRAY and fog_col_arr.size() >= 3:
		_cur_fog_col = Color(float(fog_col_arr[0]), float(fog_col_arr[1]), float(fog_col_arr[2]))
	_apply_lighting()

func _apply_lighting() -> void:
	var wet: float = _cur_wet
	match _cur_tz:
		"nacht":
			sun.rotation_degrees = Vector3(-12.0, -40.0, 0.0)
			sun.light_color = Color(0.56, 0.68, 0.96)
			sun.light_energy = 0.28
			sky_mat.turbidity = 2.4
			env.ambient_light_energy = 0.40
			env.tonemap_exposure = 1.38
			env.fog_light_color = Color(0.07, 0.10, 0.18)
		"abend":
			sun.rotation_degrees = Vector3(-10.5, -68.0, 0.0)
			sun.light_color = Color(1.0, 0.60, 0.32)
			sun.light_energy = lerpf(2.45, 0.95, wet)
			sky_mat.turbidity = lerpf(6.8, 11.2, wet)
			env.ambient_light_energy = 0.88
			env.tonemap_exposure = 1.09
			env.fog_light_color = _cur_fog_col.lerp(Color(0.95, 0.56, 0.36), 0.48)
		"morgen":
			sun.rotation_degrees = Vector3(-15.5, 52.0, 0.0)
			sun.light_color = Color(1.0, 0.80, 0.60)
			sun.light_energy = lerpf(2.55, 1.05, wet)
			sky_mat.turbidity = lerpf(5.6, 10.2, wet)
			env.ambient_light_energy = 0.95
			env.tonemap_exposure = 1.06
			env.fog_light_color = _cur_fog_col.lerp(Color(0.88, 0.78, 0.72), 0.36)
		_:
			sun.rotation_degrees = Vector3(-40.0, -34.0, 0.0)
			sun.light_color = Color(1.0, 0.95, 0.85).lerp(Color(0.75, 0.81, 0.90), wet * 0.65)
			sun.light_energy = lerpf(2.95, 1.22, wet)
			sky_mat.turbidity = lerpf(3.6, 12.2, wet)
			env.ambient_light_energy = lerpf(1.04, 0.78, wet)
			env.tonemap_exposure = lerpf(1.03, 1.15, wet)
			env.fog_light_color = _cur_fog_col.lerp(Color(0.52, 0.58, 0.66), wet * 0.55)
	env.fog_density = lerpf(0.0011, 0.0040, wet)
	env.volumetric_fog_albedo = env.fog_light_color
	env.volumetric_fog_density = lerpf(0.0038, 0.0098, wet)
