class_name RallyeRenderer
extends Node3D

## High-detail Vulkan Forward+ Infinite Rallye renderer (v1.9.83 PC upgrade).
## Exact same 6 biome definitions & cross-section profile (vfRallyeProfilZ) as src/60d4-rallye.js,
## upgraded with triplanar cliff terrain, animated puddle ripples, 5-tier spruce/broadleaf trees,
## bark-textured trunks, roadside shrubs, continuous 3D Armco guardrails, striped directional
## corner chevron boards, rally start arch, spectator banners, soft-cloud billboard GPU dust/spray
## plumes, and live 4-wheel skidmark/rut ribbons.

const CHUNK_N := 32
const MASSSTAB := 1.845
const DS := 5.0
const DS_M := DS / MASSSTAB

const SURFACES := [
	{"id": "asphalt", "road": [0.17, 0.18, 0.20], "rut": [0.12, 0.13, 0.15], "edge": [0.85, 0.85, 0.82], "verge": [0.22, 0.33, 0.16], "hill": [0.20, 0.30, 0.16], "glanz": 0.24, "grain": 0.18, "snow": 0.0, "rail": 1.0, "poles": 0.0, "trees": 0.88, "rocks": 0.55, "hs": 1.0, "dust": [0.74, 0.75, 0.78], "dust_rate": 0.25},
	{"id": "schotter", "road": [0.56, 0.49, 0.38], "rut": [0.43, 0.37, 0.28], "edge": [0.49, 0.43, 0.33], "verge": [0.32, 0.37, 0.20], "hill": [0.26, 0.34, 0.18], "glanz": 0.06, "grain": 0.46, "snow": 0.0, "rail": 0.25, "poles": 0.0, "trees": 1.0, "rocks": 0.88, "hs": 0.95, "dust": [0.78, 0.69, 0.54], "dust_rate": 2.4},
	{"id": "erde", "road": [0.44, 0.30, 0.19], "rut": [0.34, 0.22, 0.13], "edge": [0.39, 0.27, 0.17], "verge": [0.26, 0.34, 0.15], "hill": [0.22, 0.29, 0.14], "glanz": 0.05, "grain": 0.42, "snow": 0.0, "rail": 0.12, "poles": 0.0, "trees": 1.0, "rocks": 0.72, "hs": 0.85, "dust": [0.66, 0.47, 0.30], "dust_rate": 2.5},
	{"id": "schnee", "road": [0.85, 0.89, 0.94], "rut": [0.68, 0.74, 0.82], "edge": [0.92, 0.95, 0.99], "verge": [0.88, 0.92, 0.97], "hill": [0.80, 0.86, 0.93], "glanz": 0.18, "grain": 0.26, "snow": 1.0, "rail": 0.18, "poles": 1.0, "trees": 0.92, "rocks": 0.65, "hs": 1.25, "dust": [0.94, 0.97, 1.0], "dust_rate": 2.4},
	{"id": "eis", "road": [0.68, 0.79, 0.88], "rut": [0.56, 0.69, 0.80], "edge": [0.84, 0.91, 0.97], "verge": [0.85, 0.90, 0.96], "hill": [0.74, 0.82, 0.90], "glanz": 0.58, "grain": 0.14, "snow": 0.90, "rail": 0.25, "poles": 1.0, "trees": 0.75, "rocks": 0.85, "hs": 1.35, "dust": [0.86, 0.93, 0.99], "dust_rate": 1.2},
	{"id": "matsch", "road": [0.24, 0.18, 0.12], "rut": [0.16, 0.11, 0.07], "edge": [0.27, 0.22, 0.14], "verge": [0.20, 0.25, 0.12], "hill": [0.18, 0.23, 0.12], "glanz": 0.42, "grain": 0.36, "snow": 0.0, "rail": 0.08, "poles": 0.0, "trees": 0.96, "rocks": 0.78, "hs": 0.80, "dust": [0.30, 0.22, 0.14], "dust_rate": 2.0},
]

var pts: Array[Dictionary] = []
var chunks: Dictionary = {} # cid -> Node3D
var terrain_mat: ShaderMaterial
var foliage_mat: ShaderMaterial
var trunk_mat: StandardMaterial3D
var rock_mat: StandardMaterial3D
var rail_mat: StandardMaterial3D
var pole_mat: StandardMaterial3D
var snow_pole_mat: StandardMaterial3D
var chevron_mat: StandardMaterial3D
var banner_mat: StandardMaterial3D
var arch_mat: StandardMaterial3D
var dust_tex: Texture2D

var _pine_mesh: ArrayMesh
var _broad_mesh: ArrayMesh
var _shrub_mesh: ArrayMesh
var _trunk_mesh: ArrayMesh
var _rock_mesh: ArrayMesh
var _pole_mesh: ArrayMesh
var _chevron_mesh: ArrayMesh

var _wheel_fx: Array[GPUParticles3D] = []
var _rain_fx: GPUParticles3D
var _snow_fx: GPUParticles3D
var _poller_nodes: Array[MeshInstance3D] = []
var _skid_inst: MeshInstance3D
var _skid_mesh: ArrayMesh
var _skid_segs: Array[Dictionary] = []
var _last_skid_pos: Array[Vector3] = [Vector3.ZERO, Vector3.ZERO, Vector3.ZERO, Vector3.ZERO]
var _last_skid_valid: Array[bool] = [false, false, false, false]
var _seed: int = 1234567

func _ready() -> void:
	_init_materials()
	_init_shared_meshes()
	_init_particles()
	_init_skidmarks()

func _make_chevron_tex() -> ImageTexture:
	var w: int = 128
	var h: int = 64
	var img: Image = Image.create(w, h, false, Image.FORMAT_RGBA8)
	img.fill(Color(0.94, 0.94, 0.92))
	for y in range(h):
		var dx: int = int(absf(float(y) - 31.0))
		for x in range(w):
			var stripe: int = (x + dx) % 36
			if stripe < 18:
				img.set_pixel(x, y, Color(0.88, 0.14, 0.10))
			if y < 3 or y >= h - 3 or x < 3 or x >= w - 3:
				img.set_pixel(x, y, Color(0.14, 0.16, 0.18))
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)

func _make_banner_tex() -> ImageTexture:
	var img: Image = Image.create(128, 32, false, Image.FORMAT_RGBA8)
	for y in range(32):
		for x in range(128):
			var is_red: bool = ((x / 16) % 2) == 0
			img.set_pixel(x, y, Color(0.88, 0.14, 0.12) if is_red else Color(0.95, 0.95, 0.93))
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)

func _make_soft_cloud_tex() -> ImageTexture:
	var sz: int = 64
	var img: Image = Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	var c: float = (sz - 1) * 0.5
	for y in range(sz):
		for x in range(sz):
			var nx: float = (float(x) - c) / c
			var ny: float = (float(y) - c) / c
			var r2: float = nx * nx + ny * ny
			var wisp: float = 0.85 + 0.15 * sin(nx * 5.0 + ny * 3.0) * cos(ny * 4.0)
			var a: float = clampf(exp(-r2 * 3.4) * (1.0 - smoothstep(0.65, 1.0, sqrt(r2))) * wisp, 0.0, 1.0)
			img.set_pixel(x, y, Color(1.0, 1.0, 1.0, a))
	return ImageTexture.create_from_image(img)

func _init_materials() -> void:
	terrain_mat = ShaderMaterial.new()
	terrain_mat.shader = load("res://shaders/rallye_terrain.gdshader")
	var tx_asph: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/asphalt.webp")
	var tx_asph_n: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/asphalt_n.webp")
	var tx_kies: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/kies.webp")
	var tx_kies_n: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/kies_n.webp")
	var tx_rasen: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/rasen.webp")
	var tx_beton: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/beton.webp")
	var tx_beton_n: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/beton_n.webp")
	var tx_eiche: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/eiche.webp")
	if tx_asph != null: terrain_mat.set_shader_parameter("tex_asphalt", tx_asph)
	if tx_asph_n != null: terrain_mat.set_shader_parameter("tex_asphalt_n", tx_asph_n)
	if tx_kies != null: terrain_mat.set_shader_parameter("tex_kies", tx_kies)
	if tx_kies_n != null: terrain_mat.set_shader_parameter("tex_kies_n", tx_kies_n)
	if tx_rasen != null: terrain_mat.set_shader_parameter("tex_rasen", tx_rasen)
	if tx_beton != null: terrain_mat.set_shader_parameter("tex_beton", tx_beton)
	if tx_beton_n != null: terrain_mat.set_shader_parameter("tex_beton_n", tx_beton_n)

	foliage_mat = ShaderMaterial.new()
	foliage_mat.shader = load("res://shaders/foliage_wind.gdshader")

	trunk_mat = StandardMaterial3D.new()
	trunk_mat.albedo_color = Color(0.28, 0.18, 0.11)
	trunk_mat.roughness = 0.94
	if tx_eiche != null:
		trunk_mat.albedo_texture = tx_eiche
	if tx_beton_n != null:
		trunk_mat.normal_enabled = true
		trunk_mat.normal_texture = tx_beton_n
		trunk_mat.normal_scale = 0.65

	rock_mat = StandardMaterial3D.new()
	rock_mat.albedo_color = Color(0.46, 0.44, 0.40)
	rock_mat.roughness = 0.88
	if tx_beton != null: rock_mat.albedo_texture = tx_beton
	if tx_beton_n != null:
		rock_mat.normal_enabled = true
		rock_mat.normal_texture = tx_beton_n

	rail_mat = StandardMaterial3D.new()
	rail_mat.albedo_color = Color(0.76, 0.79, 0.82)
	rail_mat.metallic = 0.78
	rail_mat.roughness = 0.30
	rail_mat.cull_mode = BaseMaterial3D.CULL_DISABLED

	pole_mat = StandardMaterial3D.new()
	pole_mat.albedo_color = Color(0.92, 0.92, 0.90)
	pole_mat.roughness = 0.50

	snow_pole_mat = StandardMaterial3D.new()
	snow_pole_mat.albedo_color = Color(0.96, 0.42, 0.08)
	snow_pole_mat.roughness = 0.44

	chevron_mat = StandardMaterial3D.new()
	chevron_mat.albedo_texture = _make_chevron_tex()
	chevron_mat.roughness = 0.36
	chevron_mat.cull_mode = BaseMaterial3D.CULL_DISABLED

	banner_mat = StandardMaterial3D.new()
	banner_mat.albedo_texture = _make_banner_tex()
	banner_mat.roughness = 0.72
	banner_mat.cull_mode = BaseMaterial3D.CULL_DISABLED

	arch_mat = StandardMaterial3D.new()
	arch_mat.albedo_color = Color(0.06, 0.38, 0.64)
	arch_mat.metallic = 0.25
	arch_mat.roughness = 0.40

	dust_tex = _make_soft_cloud_tex()

func _init_shared_meshes() -> void:
	# 5-tier irregular spruce/pine crown (rich silhouette in Vulkan lighting)
	var st: SurfaceTool = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for tier in range(5):
		var y0: float = 1.3 + tier * 1.45
		var y1: float = y0 + 2.65 - tier * 0.20
		var rad: float = 2.65 - tier * 0.44
		var shade: float = 0.66 + tier * 0.11
		var segs: int = 8
		var rot_off: float = tier * 0.38
		for k in range(segs):
			var a0: float = float(k) / segs * TAU + rot_off
			var a1: float = float(k + 1) / segs * TAU + rot_off
			var r0: float = rad * (0.86 + 0.26 * _hash2(tier * 7 + k, 3))
			var r1: float = rad * (0.86 + 0.26 * _hash2(tier * 7 + ((k + 1) % segs), 3))
			var p0: Vector3 = Vector3(cos(a0) * r0, y0, sin(a0) * r0)
			var p1: Vector3 = Vector3(cos(a1) * r1, y0, sin(a1) * r1)
			var tip: Vector3 = Vector3(0.0, y1, 0.0)
			st.set_color(Color(0.13 * shade, 0.30 * shade, 0.12 * shade))
			st.add_vertex(p0)
			st.add_vertex(tip)
			st.add_vertex(p1)
	st.generate_normals()
	_pine_mesh = st.commit()

	# Broadleaf rounded crown cluster
	var sb: SurfaceTool = SurfaceTool.new()
	sb.begin(Mesh.PRIMITIVE_TRIANGLES)
	var sph: SphereMesh = SphereMesh.new()
	sph.radius = 2.3
	sph.height = 4.0
	sph.radial_segments = 9
	sph.rings = 6
	sb.append_from(sph, 0, Transform3D(Basis(), Vector3(0.0, 4.6, 0.0)))
	sb.append_from(sph, 0, Transform3D(Basis().scaled(Vector3(0.74, 0.72, 0.74)), Vector3(1.2, 3.8, 0.7)))
	sb.append_from(sph, 0, Transform3D(Basis().scaled(Vector3(0.70, 0.68, 0.70)), Vector3(-1.1, 3.6, -0.7)))
	sb.append_from(sph, 0, Transform3D(Basis().scaled(Vector3(0.60, 0.56, 0.60)), Vector3(0.1, 5.8, -0.5)))
	sb.generate_normals()
	var b_arr: Array = sb.commit_to_arrays()
	var b_cols: PackedColorArray = PackedColorArray()
	var b_verts: PackedVector3Array = b_arr[Mesh.ARRAY_VERTEX]
	b_cols.resize(b_verts.size())
	for i in range(b_verts.size()):
		var t: float = clampf((b_verts[i].y - 2.0) / 4.8, 0.0, 1.0)
		b_cols[i] = Color(0.22 + 0.16 * t, 0.40 + 0.20 * t, 0.15 + 0.09 * t)
	b_arr[Mesh.ARRAY_COLOR] = b_cols
	_broad_mesh = ArrayMesh.new()
	_broad_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, b_arr)

	# Low roadside shrub/bush cluster
	var sh_st: SurfaceTool = SurfaceTool.new()
	sh_st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var ss: SphereMesh = SphereMesh.new()
	ss.radius = 0.85
	ss.height = 1.1
	ss.radial_segments = 6
	ss.rings = 4
	sh_st.append_from(ss, 0, Transform3D(Basis(), Vector3(0.0, 0.42, 0.0)))
	sh_st.append_from(ss, 0, Transform3D(Basis().scaled(Vector3(0.72, 0.68, 0.72)), Vector3(0.55, 0.30, 0.28)))
	sh_st.generate_normals()
	var sh_arr: Array = sh_st.commit_to_arrays()
	var sh_cols: PackedColorArray = PackedColorArray()
	sh_cols.resize((sh_arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size())
	sh_cols.fill(Color(0.22, 0.36, 0.14))
	sh_arr[Mesh.ARRAY_COLOR] = sh_cols
	_shrub_mesh = ArrayMesh.new()
	_shrub_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, sh_arr)

	# Trunk cylinder
	var ct: CylinderMesh = CylinderMesh.new()
	ct.top_radius = 0.16
	ct.bottom_radius = 0.34
	ct.height = 4.6
	ct.radial_segments = 7
	var st_tr: SurfaceTool = SurfaceTool.new()
	st_tr.begin(Mesh.PRIMITIVE_TRIANGLES)
	st_tr.append_from(ct, 0, Transform3D(Basis(), Vector3(0.0, 2.3, 0.0)))
	_trunk_mesh = st_tr.commit()

	# Mossy boulder mesh
	var sr: SphereMesh = SphereMesh.new()
	sr.radius = 1.0
	sr.height = 1.5
	sr.radial_segments = 7
	sr.rings = 4
	var st_rk: SurfaceTool = SurfaceTool.new()
	st_rk.begin(Mesh.PRIMITIVE_TRIANGLES)
	st_rk.append_from(sr, 0, Transform3D())
	var rk_arr: Array = st_rk.commit_to_arrays()
	var rk_v: PackedVector3Array = rk_arr[Mesh.ARRAY_VERTEX]
	for i in range(rk_v.size()):
		var v: Vector3 = rk_v[i]
		var jitter: float = 0.78 + 0.42 * _hash2(int(v.x * 13 + 7), int(v.z * 17 + 11))
		rk_v[i] = Vector3(v.x * jitter, v.y * (0.75 + 0.25 * jitter), v.z * jitter)
	rk_arr[Mesh.ARRAY_VERTEX] = rk_v
	var st_rk2: SurfaceTool = SurfaceTool.new()
	st_rk2.create_from_arrays(rk_arr)
	st_rk2.generate_normals()
	_rock_mesh = st_rk2.commit()

	# Bollard & textured chevron sign meshes
	var bm: BoxMesh = BoxMesh.new()
	bm.size = Vector3(0.18, 1.15, 0.14)
	var st_p: SurfaceTool = SurfaceTool.new()
	st_p.begin(Mesh.PRIMITIVE_TRIANGLES)
	st_p.append_from(bm, 0, Transform3D(Basis(), Vector3(0.0, 0.575, 0.0)))
	_pole_mesh = st_p.commit()

	var cm: QuadMesh = QuadMesh.new()
	cm.size = Vector2(1.45, 0.78)
	var st_c: SurfaceTool = SurfaceTool.new()
	st_c.begin(Mesh.PRIMITIVE_TRIANGLES)
	st_c.append_from(cm, 0, Transform3D(Basis(), Vector3(0.0, 1.12, 0.0)))
	_chevron_mesh = st_c.commit()

func _init_particles() -> void:
	var qm: StandardMaterial3D = StandardMaterial3D.new()
	qm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	qm.shading_mode = BaseMaterial3D.SHADING_MODE_PER_VERTEX
	qm.vertex_color_use_as_albedo = true
	qm.albedo_texture = dust_tex
	qm.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	qm.roughness = 0.98
	qm.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED

	for i in range(4):
		var gp: GPUParticles3D = GPUParticles3D.new()
		gp.amount = 64
		gp.lifetime = 1.15
		gp.emitting = false
		var pm: ParticleProcessMaterial = ParticleProcessMaterial.new()
		pm.direction = Vector3(0.0, 0.55, -1.0)
		pm.spread = 34.0
		pm.initial_velocity_min = 2.8
		pm.initial_velocity_max = 9.2
		pm.gravity = Vector3(0.0, -3.6, 0.0)
		pm.scale_min = 0.85
		pm.scale_max = 2.85
		pm.color = Color(0.76, 0.68, 0.54, 0.62)
		gp.process_material = pm
		var quad: QuadMesh = QuadMesh.new()
		quad.size = Vector2(1.35, 1.35)
		quad.material = qm
		gp.draw_pass_1 = quad
		add_child(gp)
		_wheel_fx.append(gp)

	_rain_fx = _make_weather_fx(850, Vector3(0.0, -38.0, 0.0), Vector3(0.025, 1.15, 0.025), Color(0.80, 0.88, 0.98, 0.44), 0.72)
	_snow_fx = _make_weather_fx(550, Vector3(0.0, -4.5, 0.0), Vector3(0.14, 0.14, 0.14), Color(0.96, 0.98, 1.0, 0.80), 2.9)

func _make_weather_fx(amount: int, grav: Vector3, sz: Vector3, col: Color, life: float) -> GPUParticles3D:
	var gp: GPUParticles3D = GPUParticles3D.new()
	gp.amount = amount
	gp.lifetime = life
	gp.emitting = false
	var pm: ParticleProcessMaterial = ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	pm.emission_box_extents = Vector3(28.0, 12.0, 28.0)
	pm.gravity = grav
	pm.initial_velocity_min = 0.5
	pm.initial_velocity_max = 1.6
	gp.process_material = pm
	var bm: BoxMesh = BoxMesh.new()
	bm.size = sz
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = col
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	bm.material = m
	gp.draw_pass_1 = bm
	add_child(gp)
	return gp

func _init_skidmarks() -> void:
	_skid_mesh = ArrayMesh.new()
	_skid_inst = MeshInstance3D.new()
	_skid_inst.name = "SkidmarkRibbon"
	_skid_inst.mesh = _skid_mesh
	var sm: StandardMaterial3D = StandardMaterial3D.new()
	sm.vertex_color_use_as_albedo = true
	sm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	sm.roughness = 0.88
	sm.cull_mode = BaseMaterial3D.CULL_DISABLED
	_skid_inst.material_override = sm
	add_child(_skid_inst)

func _add_skid_marks(car_xform: Transform3D, slip: float, surf_id: String, kmh: float) -> void:
	var emit: bool = (kmh > 10.0 and slip > 0.14)
	var offsets: Array[Vector3] = [
		Vector3(1.15, 0.08, 1.95), Vector3(-1.15, 0.08, 1.95),
		Vector3(1.15, 0.08, -1.95), Vector3(-1.15, 0.08, -1.95),
	]
	var col: Color = Color(0.06, 0.06, 0.07, 0.62)
	if surf_id == "schotter" or surf_id == "erde":
		col = Color(0.24, 0.18, 0.12, 0.56)
	elif surf_id == "matsch":
		col = Color(0.12, 0.08, 0.05, 0.68)
	elif surf_id == "schnee" or surf_id == "eis":
		col = Color(0.50, 0.58, 0.68, 0.48)

	var dirty: bool = false
	for i in range(4):
		if not emit:
			_last_skid_valid[i] = false
			continue
		var wp: Vector3 = car_xform * offsets[i]
		if _last_skid_valid[i]:
			var dist: float = wp.distance_to(_last_skid_pos[i])
			if dist > 0.85 and dist < 14.0:
				var right: Vector3 = car_xform.basis.x.normalized() * 0.24
				_skid_segs.append({"a": _last_skid_pos[i], "b": wp, "r": right, "c": col})
				if _skid_segs.size() > 360:
					_skid_segs.pop_front()
				_last_skid_pos[i] = wp
				dirty = true
		else:
			_last_skid_pos[i] = wp
			_last_skid_valid[i] = true

	if dirty and not _skid_segs.is_empty():
		var st: SurfaceTool = SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		for seg in _skid_segs:
			var a: Vector3 = seg["a"]
			var b: Vector3 = seg["b"]
			var r: Vector3 = seg["r"]
			st.set_color(seg["c"])
			st.add_vertex(a - r); st.add_vertex(a + r); st.add_vertex(b + r)
			st.add_vertex(a - r); st.add_vertex(b + r); st.add_vertex(b - r)
		_skid_mesh.clear_surfaces()
		st.commit(_skid_mesh)

static func _smooth(x: float) -> float:
	var c: float = clampf(x, 0.0, 1.0)
	return c * c * (3.0 - 2.0 * c)

static func _hash2(ix: int, iz: int) -> float:
	var h: int = int((ix * 374761393 + iz * 668265263) & 0x7fffffff)
	h = int(((h ^ (h >> 13)) * 1274126177) & 0x7fffffff)
	return float((h ^ (h >> 16)) & 0x7fffffff) / 2147483647.0

static func _noise2(x: float, z: float) -> float:
	var s: float = 0.028
	var gx: float = x * s
	var gz: float = z * s
	var ix: int = floori(gx)
	var iz: int = floori(gz)
	var fx: float = _smooth(gx - ix)
	var fz: float = _smooth(gz - iz)
	var a: float = _hash2(ix, iz)
	var b: float = _hash2(ix + 1, iz)
	var c: float = _hash2(ix, iz + 1)
	var d: float = _hash2(ix + 1, iz + 1)
	return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz

static func _mix_surf(a: Dictionary, b: Dictionary, t: float) -> Dictionary:
	var k: float = clampf(t, 0.0, 1.0)
	if k <= 0.001:
		return a
	if k >= 0.999:
		return b
	var out: Dictionary = {}
	for key in ["glanz", "grain", "snow", "rail", "poles", "trees", "rocks", "hs", "dust_rate"]:
		out[key] = lerpf(float(a[key]), float(b[key]), k)
	for ckey in ["road", "rut", "edge", "verge", "hill", "dust"]:
		var ca: Array = a[ckey]
		var cb: Array = b[ckey]
		out[ckey] = [lerpf(ca[0], cb[0], k), lerpf(ca[1], cb[1], k), lerpf(ca[2], cb[2], k)]
	out["id"] = a["id"] if k < 0.5 else b["id"]
	return out

static func profil_z(p: Dictionary, q: float, wx: float, wy: float, m: Dictionary) -> float:
	var d: float = absf(q)
	var halb: float = float(p["halb"])
	var sg: float = 1.0 if q >= 0.0 else -1.0
	var camber: float = float(p.get("camber", 0.0))
	var road_z: float = float(p["z"]) + q * tan(camber)
	if d <= halb:
		var u: float = d / maxf(0.5, halb)
		var crown: float = 0.07 * (1.0 - u * u) - 0.03 * exp(-pow((u - 0.44) / 0.14, 2.0))
		return road_z + crown
	var edge_z: float = float(p["z"]) + sg * halb * tan(camber)
	var out_d: float = d - halb
	var snow: float = float(m["snow"])
	var n1: float = _noise2(wx, wy)
	var n2: float = _noise2(wx * 2.4 + 97.0, wy * 2.4 - 41.0)
	if out_d <= 1.1:
		return edge_z - 0.08 * (out_d / 1.1)
	if out_d <= 3.0:
		var t: float = _smooth((out_d - 1.1) / 1.9)
		return edge_z - 0.08 - (0.30 - 0.45 * snow) * t + 0.06 * n2
	if out_d <= 6.2:
		var t: float = _smooth((out_d - 3.0) / 3.2)
		var bank_h: float = (1.15 + 0.95 * snow) * t * (0.7 + 0.6 * n1)
		return edge_z - (0.38 - 0.45 * snow) * (1.0 - t) + bank_h
	var hs: float = float(m["hs"])
	var t_h: float = minf(1.0, (out_d - 6.2) / 55.0)
	var base_bank: float = 1.15 + 0.95 * snow
	var hill: float = (3.5 + 13.5 * n1 + 3.2 * (n2 - 0.5)) * hs * pow(t_h, 0.88)
	return edge_z + base_bank * (1.0 - 0.35 * t_h) + hill

func clear_stage(seed_val: int = 1234567) -> void:
	_seed = seed_val
	pts.clear()
	for cid in chunks.keys():
		var n: Node3D = chunks[cid]
		if is_instance_valid(n):
			n.queue_free()
	chunks.clear()
	for pn in _poller_nodes:
		if is_instance_valid(pn):
			pn.queue_free()
	_poller_nodes.clear()
	_skid_segs.clear()
	_last_skid_valid = [false, false, false, false]
	if _skid_mesh != null:
		_skid_mesh.clear_surfaces()

func ingest_points(start_idx: int, raw_pts: Array) -> void:
	var idx: int = start_idx
	for arr in raw_pts:
		if typeof(arr) != TYPE_ARRAY or arr.size() < 11:
			continue
		var d: Dictionary = {
			"x": float(arr[0]), "y": float(arr[1]), "z": float(arr[2]),
			"nx": float(arr[3]), "ny": float(arr[4]), "halb": float(arr[5]),
			"surfA": clampi(int(arr[6]), 0, SURFACES.size() - 1),
			"surfB": clampi(int(arr[7]), 0, SURFACES.size() - 1),
			"blend": float(arr[8]), "camber": float(arr[9]), "s": float(arr[10]),
		}
		if idx < pts.size():
			pts[idx] = d
		else:
			pts.append(d)
		idx += 1
	_rebuild_ready_chunks()

func generate_showcase_stage(seed_val: int = 42026) -> void:
	clear_stage(seed_val)
	var rng: RandomNumberGenerator = RandomNumberGenerator.new()
	rng.seed = seed_val
	var cur_x: float = 0.0
	var cur_y: float = 0.0
	var cur_z: float = 0.0
	var cur_h: float = 0.0
	var cur_s: float = 0.0
	for i in range(180):
		var t: float = float(i)
		var kappa: float = sin(t * 0.085) * 0.011 + cos(t * 0.032) * 0.005
		var grade: float = sin(t * 0.07) * 0.06
		var surf_a: int = 1 if i < 95 else 0
		var surf_b: int = 1 if i < 80 else (0 if i < 130 else 3)
		var blend: float = 1.0 if (i < 80 or (i >= 95 and i < 130)) else _smooth(float(i - 80 if i < 95 else i - 130) / 15.0)
		var fx: float = sin(cur_h)
		var fy: float = -cos(cur_h)
		pts.append({
			"x": cur_x, "y": cur_y, "z": cur_z,
			"nx": -fy, "ny": fx, "halb": 6.8,
			"surfA": surf_a, "surfB": surf_b,
			"blend": blend, "camber": -kappa * 3.0, "s": cur_s,
		})
		cur_h += kappa * DS
		cur_x += fx * DS
		cur_y += fy * DS
		cur_z += grade * DS
		cur_s += DS_M
	_rebuild_ready_chunks()

func _rebuild_ready_chunks() -> void:
	var max_cid: int = int(floor(float(pts.size() - 2) / float(CHUNK_N)))
	for cid in range(0, max_cid):
		if not chunks.has(cid):
			build_chunk(cid)

func prune_behind(car_s: float) -> void:
	var min_cid: int = maxi(0, int(floor(car_s / (CHUNK_N * DS_M))) - 3)
	var drop: Array = []
	for cid in chunks.keys():
		if int(cid) < min_cid:
			drop.append(cid)
	for cid in drop:
		var node: Node3D = chunks[cid]
		if is_instance_valid(node):
			node.queue_free()
		chunks.erase(cid)

func _add_start_arch(parent: Node3D, p0: Dictionary) -> void:
	var h0: float = float(p0["halb"]) + 2.0
	var pL: Vector3 = Vector3(float(p0["x"]) - float(p0["nx"]) * h0, float(p0["z"]), float(p0["y"]) - float(p0["ny"]) * h0)
	var pR: Vector3 = Vector3(float(p0["x"]) + float(p0["nx"]) * h0, float(p0["z"]), float(p0["y"]) + float(p0["ny"]) * h0)
	var mid: Vector3 = (pL + pR) * 0.5
	var span: float = pL.distance_to(pR)
	var yaw: float = atan2(float(p0["ny"]), -float(p0["nx"]))

	var arch: Node3D = Node3D.new()
	arch.name = "StartArch"
	arch.position = mid
	arch.rotation.y = yaw
	var pillar_m: BoxMesh = BoxMesh.new()
	pillar_m.size = Vector3(0.75, 6.2, 0.75)
	for sg in [-1.0, 1.0]:
		var pm: MeshInstance3D = MeshInstance3D.new()
		pm.mesh = pillar_m
		pm.material_override = arch_mat
		pm.position = Vector3(sg * (span * 0.5), 3.1, 0.0)
		arch.add_child(pm)
	var beam_m: BoxMesh = BoxMesh.new()
	beam_m.size = Vector3(span + 0.9, 1.35, 0.85)
	var bm: MeshInstance3D = MeshInstance3D.new()
	bm.mesh = beam_m
	bm.material_override = banner_mat
	bm.position = Vector3(0.0, 6.1, 0.0)
	arch.add_child(bm)
	parent.add_child(arch)

func build_chunk(cid: int) -> Node3D:
	var i0: int = cid * CHUNK_N
	var i1: int = mini((cid + 1) * CHUNK_N, pts.size() - 1)
	if i1 - i0 < 2:
		return null

	var cols: int = 15
	var rows: Array = []
	for i in range(i0, i1 + 1):
		var p: Dictionary = pts[i]
		var sa: Dictionary = SURFACES[int(p["surfA"])]
		var sb: Dictionary = SURFACES[int(p["surfB"])]
		var mix: Dictionary = _mix_surf(sa, sb, float(p["blend"]))
		var h: float = float(p["halb"])
		var row_q: Array[float] = [-68.0, -28.0, -(h + 5.0), -(h + 2.2), -(h + 1.0), -h, -0.44 * h, 0.0, 0.44 * h, h, h + 1.0, h + 2.2, h + 5.0, 28.0, 68.0]
		var rv: Array = []
		for j in range(cols):
			var q: float = row_q[j]
			var wx: float = float(p["x"]) + float(p["nx"]) * q
			var wy: float = float(p["y"]) + float(p["ny"]) * q
			var wz: float = profil_z(p, q, wx, wy, mix)
			var road_mask: float = 1.0 if (j >= 5 and j <= 9) else (0.35 if (j == 4 or j == 10) else 0.0)
			var c_arr: Array
			if j <= 1 or j >= 13:
				c_arr = mix["hill"]
			elif j == 2 or j == 12 or j == 3 or j == 11:
				c_arr = mix["verge"]
			elif j == 4 or j == 10:
				c_arr = [lerpf(mix["edge"][0], mix["verge"][0], 0.65), lerpf(mix["edge"][1], mix["verge"][1], 0.65), lerpf(mix["edge"][2], mix["verge"][2], 0.65)]
			elif j == 5 or j == 9:
				c_arr = mix["edge"]
			elif j == 6 or j == 8:
				c_arr = mix["rut"]
			else:
				c_arr = mix["road"]
			rv.append({
				"pos": Vector3(wx, wz, wy),
				"uv": Vector2(q * 0.085, float(p["s"]) * MASSSTAB * 0.085),
				"col": Color(c_arr[0], c_arr[1], c_arr[2]),
				"cust": Color(float(mix["glanz"]), float(mix["grain"]), float(mix["snow"]), road_mask),
			})
		rows.append({"verts": rv, "p": p, "mix": mix})

	var st: SurfaceTool = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_custom_format(0, SurfaceTool.CUSTOM_RGBA_FLOAT)
	for r in range(rows.size() - 1):
		var a_row: Array = rows[r]["verts"]
		var b_row: Array = rows[r + 1]["verts"]
		for c in range(cols - 1):
			var A: Dictionary = a_row[c]
			var B: Dictionary = a_row[c + 1]
			var C: Dictionary = b_row[c + 1]
			var D: Dictionary = b_row[c]
			for v in [A, B, C, A, C, D]:
				st.set_color(v["col"])
				st.set_custom(0, v["cust"])
				st.set_uv(v["uv"])
				st.add_vertex(v["pos"])
	st.generate_normals()
	var chunk_node: Node3D = Node3D.new()
	chunk_node.name = "RallyeChunk_%d" % cid
	var ter_inst: MeshInstance3D = MeshInstance3D.new()
	ter_inst.mesh = st.commit()
	ter_inst.material_override = terrain_mat
	chunk_node.add_child(ter_inst)

	if cid == 0 and rows.size() > 6:
		_add_start_arch(chunk_node, rows[4]["p"])

	var rng: RandomNumberGenerator = RandomNumberGenerator.new()
	rng.seed = (_seed ^ ((cid + 1) * 2654435761)) & 0x7fffffff
	var pine_xf: Array[Transform3D] = []
	var broad_xf: Array[Transform3D] = []
	var shrub_xf: Array[Transform3D] = []
	var trunk_xf: Array[Transform3D] = []
	var rock_xf: Array[Transform3D] = []
	var pole_xf: Array[Transform3D] = []
	var snow_pole_xf: Array[Transform3D] = []
	var chev_xf: Array[Transform3D] = []

	var st_rail: SurfaceTool = SurfaceTool.new()
	st_rail.begin(Mesh.PRIMITIVE_TRIANGLES)
	var st_ban: SurfaceTool = SurfaceTool.new()
	st_ban.begin(Mesh.PRIMITIVE_TRIANGLES)

	for r in range(rows.size() - 1):
		var p0: Dictionary = rows[r]["p"]
		var p1: Dictionary = rows[r + 1]["p"]
		var m: Dictionary = rows[r]["mix"]
		var h0: float = float(p0["halb"])
		var h1: float = float(p1["halb"])
		var fx0: float = float(p0["ny"])
		var fy0: float = -float(p0["nx"])
		var fx1: float = float(p1["ny"])
		var fy1: float = -float(p1["nx"])
		var yaw: float = atan2(fx0, fy0)
		var yaw1: float = atan2(fx1, fy1)
		var dyaw: float = wrapf(yaw1 - yaw, -PI, PI)
		var is_tight: bool = absf(dyaw) > 0.085 or absf(float(p0.get("camber", 0.0))) > 0.020
		var curve_outer_sg: float = (1.0 if dyaw < 0.0 else -1.0) if absf(dyaw) > 0.04 else (1.0 if float(p0.get("camber", 0.0)) > 0.0 else -1.0)

		# Continuous 3D Armco W-beam guardrails on asphalt or outer tight curves/hairpins
		for sg in [-1.0, 1.0]:
			var want_rail: bool = (float(m["rail"]) > 0.55) or (is_tight and sg == curve_outer_sg)
			if want_rail:
				var rq0: float = sg * (h0 + 1.15)
				var rq1: float = sg * (h1 + 1.15)
				var ax: float = float(p0["x"]) + float(p0["nx"]) * rq0
				var ay: float = float(p0["y"]) + float(p0["ny"]) * rq0
				var az: float = profil_z(p0, rq0, ax, ay, m)
				var bx: float = float(p1["x"]) + float(p1["nx"]) * rq1
				var by: float = float(p1["y"]) + float(p1["ny"]) * rq1
				var bz: float = profil_z(p1, rq1, bx, by, m)
				var ra: Vector3 = Vector3(ax, az, ay)
				var rb: Vector3 = Vector3(bx, bz, by)
				for y_band in [[0.48, 0.78]]:
					var v0: Vector3 = ra + Vector3(0.0, y_band[0], 0.0)
					var v1: Vector3 = ra + Vector3(0.0, y_band[1], 0.0)
					var v2: Vector3 = rb + Vector3(0.0, y_band[1], 0.0)
					var v3: Vector3 = rb + Vector3(0.0, y_band[0], 0.0)
					for v in [v0, v1, v2, v0, v2, v3]:
						st_rail.add_vertex(v)
				# Guardrail vertical steel post every row
				if r % 2 == 0:
					var pw: float = 0.09
					var pr0: Vector3 = ra + Vector3(float(p0["nx"]) * 0.08, 0.0, float(p0["ny"]) * 0.08)
					st_rail.add_vertex(pr0 + Vector3(-pw, 0.0, 0.0))
					st_rail.add_vertex(pr0 + Vector3(pw, 0.0, 0.0))
					st_rail.add_vertex(pr0 + Vector3(pw, 0.80, 0.0))
					st_rail.add_vertex(pr0 + Vector3(-pw, 0.0, 0.0))
					st_rail.add_vertex(pr0 + Vector3(pw, 0.80, 0.0))
					st_rail.add_vertex(pr0 + Vector3(-pw, 0.80, 0.0))

		# Red/white spectator tape/banners outside tight curves/hairpins
		if is_tight and absf(dyaw) > 0.11:
			var bq0: float = curve_outer_sg * (h0 + 3.2)
			var bq1: float = curve_outer_sg * (h1 + 3.2)
			var bax: float = float(p0["x"]) + float(p0["nx"]) * bq0
			var bay: float = float(p0["y"]) + float(p0["ny"]) * bq0
			var baz: float = profil_z(p0, bq0, bax, bay, m)
			var bbx: float = float(p1["x"]) + float(p1["nx"]) * bq1
			var bby: float = float(p1["y"]) + float(p1["ny"]) * bq1
			var bbz: float = profil_z(p1, bq1, bbx, bby, m)
			st_ban.set_uv(Vector2(0.0, 1.0)); st_ban.add_vertex(Vector3(bax, baz + 0.52, bay))
			st_ban.set_uv(Vector2(0.0, 0.0)); st_ban.add_vertex(Vector3(bax, baz + 1.05, bay))
			st_ban.set_uv(Vector2(1.0, 0.0)); st_ban.add_vertex(Vector3(bbx, bbz + 1.05, bby))
			st_ban.set_uv(Vector2(0.0, 1.0)); st_ban.add_vertex(Vector3(bax, baz + 0.52, bay))
			st_ban.set_uv(Vector2(1.0, 0.0)); st_ban.add_vertex(Vector3(bbx, bbz + 1.05, bby))
			st_ban.set_uv(Vector2(1.0, 1.0)); st_ban.add_vertex(Vector3(bbx, bbz + 0.52, bby))

		# Trees & roadside shrubs
		var t_dens: float = float(m["trees"])
		for sg in [-1.0, 1.0]:
			var n_trees: int = 2 if rng.randf() < t_dens else 1
			for _k in range(n_trees):
				if rng.randf() > t_dens:
					continue
				var dist_out: float = h0 + 7.2 + rng.randf() * 46.0
				var q_off: float = sg * dist_out
				var wx: float = float(p0["x"]) + float(p0["nx"]) * q_off + (rng.randf() - 0.5) * 4.0
				var wy: float = float(p0["y"]) + float(p0["ny"]) * q_off + (rng.randf() - 0.5) * 4.0
				var wz: float = profil_z(p0, q_off, wx, wy, m)
				var sc: float = rng.randf_range(0.84, 1.62)
				var basis: Basis = Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(sc, sc * rng.randf_range(0.92, 1.22), sc))
				var xf: Transform3D = Transform3D(basis, Vector3(wx, wz - 0.25, wy))
				trunk_xf.append(xf)
				if float(m["snow"]) > 0.3 or rng.randf() < 0.62:
					pine_xf.append(xf)
				else:
					broad_xf.append(xf)
			# Roadside low shrubs
			if float(m["snow"]) < 0.55 and rng.randf() < 0.72:
				var sq: float = sg * (h0 + 3.2 + rng.randf() * 5.2)
				var sx: float = float(p0["x"]) + float(p0["nx"]) * sq
				var sy: float = float(p0["y"]) + float(p0["ny"]) * sq
				var sz: float = profil_z(p0, sq, sx, sy, m)
				var ssc: float = rng.randf_range(0.70, 1.35)
				shrub_xf.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * ssc), Vector3(sx, sz - 0.08, sy)))
			# Mossy boulders
			if rng.randf() < float(m["rocks"]) * 0.48:
				var rq: float = sg * (h0 + 4.0 + rng.randf() * 14.0)
				var rx: float = float(p0["x"]) + float(p0["nx"]) * rq
				var ry: float = float(p0["y"]) + float(p0["ny"]) * rq
				var rz: float = profil_z(p0, rq, rx, ry, m)
				var rsc: float = rng.randf_range(0.65, 2.35)
				rock_xf.append(Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(rsc, rsc * 0.72, rsc)), Vector3(rx, rz - 0.16, ry)))

		var is_snow: bool = float(m["poles"]) > 0.35
		if (is_snow and r % 4 == 0) or (not is_snow and r % 5 == 2):
			for sg in [-1.0, 1.0]:
				var pq: float = sg * (h0 + 1.25)
				var px: float = float(p0["x"]) + float(p0["nx"]) * pq
				var py: float = float(p0["y"]) + float(p0["ny"]) * pq
				var pz: float = profil_z(p0, pq, px, py, m)
				var pxf: Transform3D = Transform3D(Basis(Vector3.UP, yaw), Vector3(px, pz, py))
				if is_snow:
					snow_pole_xf.append(pxf)
				else:
					pole_xf.append(pxf)

		# Striped directional corner chevron signs facing oncoming traffic
		if is_tight and r % 2 == 0:
			var cq: float = curve_outer_sg * (h0 + 2.15)
			var cx: float = float(p0["x"]) + float(p0["nx"]) * cq
			var cy: float = float(p0["y"]) + float(p0["ny"]) * cq
			var cz: float = profil_z(p0, cq, cx, cy, m)
			var flip_y: float = 0.0 if dyaw < 0.0 else PI
			chev_xf.append(Transform3D(Basis(Vector3.UP, yaw + flip_y), Vector3(cx, cz, cy)))

	var rail_mesh: ArrayMesh = st_rail.commit()
	if rail_mesh.get_surface_count() > 0:
		var rm_inst: MeshInstance3D = MeshInstance3D.new()
		rm_inst.name = "Guardrails"
		rm_inst.mesh = rail_mesh
		rm_inst.material_override = rail_mat
		chunk_node.add_child(rm_inst)

	var ban_mesh: ArrayMesh = st_ban.commit()
	if ban_mesh.get_surface_count() > 0:
		var bm_inst: MeshInstance3D = MeshInstance3D.new()
		bm_inst.name = "SpectatorBanners"
		bm_inst.mesh = ban_mesh
		bm_inst.material_override = banner_mat
		chunk_node.add_child(bm_inst)

	_add_multimesh(chunk_node, _trunk_mesh, trunk_mat, trunk_xf)
	_add_multimesh(chunk_node, _pine_mesh, foliage_mat, pine_xf)
	_add_multimesh(chunk_node, _broad_mesh, foliage_mat, broad_xf)
	_add_multimesh(chunk_node, _shrub_mesh, foliage_mat, shrub_xf)
	_add_multimesh(chunk_node, _rock_mesh, rock_mat, rock_xf)
	_add_multimesh(chunk_node, _pole_mesh, pole_mat, pole_xf)
	_add_multimesh(chunk_node, _pole_mesh, snow_pole_mat, snow_pole_xf)
	_add_multimesh(chunk_node, _chevron_mesh, chevron_mat, chev_xf)

	add_child(chunk_node)
	chunks[cid] = chunk_node
	return chunk_node

func _add_multimesh(parent: Node3D, mesh: Mesh, mat: Material, xfs: Array[Transform3D]) -> void:
	if xfs.is_empty():
		return
	var mm: MultiMesh = MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = xfs.size()
	for i in range(xfs.size()):
		mm.set_instance_transform(i, xfs[i])
	var mmi: MultiMeshInstance3D = MultiMeshInstance3D.new()
	mmi.multimesh = mm
	mmi.material_override = mat
	parent.add_child(mmi)

func update_fx(car_xform: Transform3D, cam_pos: Vector3, kmh: float, slip: float, surf_id: String, wet: float, snow: float, knocked_pollers: Array) -> void:
	terrain_mat.set_shader_parameter("wetness", clampf(wet, 0.0, 1.0))
	terrain_mat.set_shader_parameter("snow_cover", clampf(snow, 0.0, 1.0))
	foliage_mat.set_shader_parameter("snow_amount", clampf(snow, 0.0, 1.0))
	foliage_mat.set_shader_parameter("wind_strength", lerpf(0.28, 0.92, clampf(wet, 0.0, 1.0)))

	_rain_fx.global_position = cam_pos + Vector3(0.0, 10.0, 0.0)
	_rain_fx.emitting = (wet > 0.15 and snow < 0.35)
	_snow_fx.global_position = cam_pos + Vector3(0.0, 8.0, 0.0)
	_snow_fx.emitting = (snow > 0.15)

	var dust_col: Color = Color(0.76, 0.68, 0.54, 0.65)
	var rate: float = 1.0
	for s in SURFACES:
		if s["id"] == surf_id:
			var dc: Array = s["dust"]
			dust_col = Color(dc[0], dc[1], dc[2], 0.66)
			rate = float(s["dust_rate"])
			break
	if wet > 0.35:
		dust_col = dust_col.lerp(Color(0.74, 0.80, 0.88, 0.56), 0.55)
		rate = maxf(rate, 1.3)

	var intensity: float = clampf((kmh / 62.0 + slip * 1.55) * rate * 0.65, 0.0, 1.0)
	var offsets: Array[Vector3] = [
		Vector3(1.25, 0.35, 2.2), Vector3(-1.25, 0.35, 2.2),
		Vector3(1.25, 0.35, -2.2), Vector3(-1.25, 0.35, -2.2),
	]
	for i in range(4):
		var gp: GPUParticles3D = _wheel_fx[i]
		gp.global_position = car_xform * offsets[i]
		gp.emitting = (kmh > 12.0 and intensity > 0.12)
		var pm: ParticleProcessMaterial = gp.process_material as ParticleProcessMaterial
		if pm != null:
			pm.color = dust_col
			pm.direction = -(car_xform.basis.z).normalized() + Vector3(0.0, 0.44 + intensity * 0.32, 0.0)
			pm.initial_velocity_min = 2.0 + intensity * 3.0
			pm.initial_velocity_max = 5.2 + intensity * 7.8

	_add_skid_marks(car_xform, slip, surf_id, kmh)

	while _poller_nodes.size() < knocked_pollers.size():
		var mi: MeshInstance3D = MeshInstance3D.new()
		mi.mesh = _pole_mesh
		mi.material_override = pole_mat
		add_child(mi)
		_poller_nodes.append(mi)
	for i in range(_poller_nodes.size()):
		var mi: MeshInstance3D = _poller_nodes[i]
		if i < knocked_pollers.size() and typeof(knocked_pollers[i]) == TYPE_ARRAY and knocked_pollers[i].size() >= 7:
			var a: Array = knocked_pollers[i]
			mi.visible = true
			mi.global_position = Vector3(float(a[0]), float(a[1]), float(a[2]))
			mi.rotation = Vector3(float(a[3]), float(a[4]), float(a[5]))
			mi.material_override = chevron_mat if str(a[6]) == "chevron" else (snow_pole_mat if str(a[6]) == "schnee" else pole_mat)
		else:
			mi.visible = false
