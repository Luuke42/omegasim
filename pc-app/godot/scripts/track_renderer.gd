class_name TrackRenderer
extends Node3D

## Builds PBR road ribbon + 3D red/white kerbs + white edge markings + ground
## + real circuit scenery (szene.bin/szene.json) with live rain wetness response.

var _road_node: Node3D = null
var _scenery_node: Node3D = null
var _road_mat: StandardMaterial3D = null
var _base_rough: float = 0.62

func clear_track() -> void:
	if _road_node != null and is_instance_valid(_road_node):
		_road_node.queue_free()
	_road_node = null
	if _scenery_node != null and is_instance_valid(_scenery_node):
		_scenery_node.queue_free()
	_scenery_node = null
	_road_mat = null

func set_wetness(wet: float) -> void:
	if _road_mat == null:
		return
	var w: float = clampf(wet, 0.0, 1.0)
	_road_mat.roughness = lerpf(_base_rough, 0.14, w)
	_road_mat.metallic = lerpf(0.0, 0.08, w)

func build_track(frei_id: String, half_w: float, closed: bool, pts: Array) -> void:
	clear_track()
	_road_node = Node3D.new()
	_road_node.name = "TrackRoot"
	add_child(_road_node)

	var g_mesh: PlaneMesh = PlaneMesh.new()
	g_mesh.size = Vector2(3600.0, 3600.0)
	var g_mat: StandardMaterial3D = StandardMaterial3D.new()
	g_mat.roughness = 0.92
	var is_real: bool = not frei_id.is_empty()
	var g_tex: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/rasen.webp" if is_real else "img/tex/eiche.webp")
	if g_tex != null:
		g_mat.albedo_texture = g_tex
		g_mat.uv1_scale = Vector3(120.0, 120.0, 1.0)
	else:
		g_mat.albedo_color = Color(0.20, 0.30, 0.14) if is_real else Color(0.36, 0.25, 0.16)
	var g_inst: MeshInstance3D = MeshInstance3D.new()
	g_inst.mesh = g_mesh
	g_inst.material_override = g_mat
	g_inst.position = Vector3(0.0, -0.15, 0.0)
	_road_node.add_child(g_inst)

	if pts.size() >= 3:
		var st_road: SurfaceTool = SurfaceTool.new()
		st_road.begin(Mesh.PRIMITIVE_TRIANGLES)
		var st_kerb: SurfaceTool = SurfaceTool.new()
		st_kerb.begin(Mesh.PRIMITIVE_TRIANGLES)
		var st_line: SurfaceTool = SurfaceTool.new()
		st_line.begin(Mesh.PRIMITIVE_TRIANGLES)

		var count: int = pts.size()
		var segs: int = count if closed else count - 1
		var dist: float = 0.0
		var kerb_w: float = clampf(half_w * 0.14, 0.55, 1.15)
		var line_w: float = clampf(half_w * 0.032, 0.14, 0.28)
		var kerb_h: float = 0.085

		for i in range(segs):
			var a: Array = pts[i]
			var b: Array = pts[(i + 1) % count]
			if a.size() < 5 or b.size() < 5:
				continue
			var pa: Vector3 = Vector3(float(a[0]), float(a[2]) + 0.02, float(a[1]))
			var pb: Vector3 = Vector3(float(b[0]), float(b[2]) + 0.02, float(b[1]))
			var na_u: Vector3 = Vector3(float(a[3]), 0.0, float(a[4])).normalized()
			var nb_u: Vector3 = Vector3(float(b[3]), 0.0, float(b[4])).normalized()
			var na: Vector3 = na_u * half_w
			var nb: Vector3 = nb_u * half_w
			var seg_len: float = pa.distance_to(pb)
			var u0: float = dist * 0.08
			var u1: float = (dist + seg_len) * 0.08
			dist += seg_len

			var aL: Vector3 = pa - na
			var aR: Vector3 = pa + na
			var bL: Vector3 = pb - nb
			var bR: Vector3 = pb + nb
			st_road.set_uv(Vector2(0.0, u0)); st_road.add_vertex(aL)
			st_road.set_uv(Vector2(1.0, u0)); st_road.add_vertex(aR)
			st_road.set_uv(Vector2(1.0, u1)); st_road.add_vertex(bR)
			st_road.set_uv(Vector2(0.0, u0)); st_road.add_vertex(aL)
			st_road.set_uv(Vector2(1.0, u1)); st_road.add_vertex(bR)
			st_road.set_uv(Vector2(0.0, u1)); st_road.add_vertex(bL)

			# White painted edge lines slightly above asphalt
			for sg in [-1.0, 1.0]:
				var l0: Vector3 = pa + na_u * (sg * (half_w - line_w * 1.4)) + Vector3(0.0, 0.015, 0.0)
				var l1: Vector3 = pa + na_u * (sg * (half_w - line_w * 0.3)) + Vector3(0.0, 0.015, 0.0)
				var l2: Vector3 = pb + nb_u * (sg * (half_w - line_w * 0.3)) + Vector3(0.0, 0.015, 0.0)
				var l3: Vector3 = pb + nb_u * (sg * (half_w - line_w * 1.4)) + Vector3(0.0, 0.015, 0.0)
				st_line.add_vertex(l0); st_line.add_vertex(l1); st_line.add_vertex(l2)
				st_line.add_vertex(l0); st_line.add_vertex(l2); st_line.add_vertex(l3)

			# 3D alternating red/white racing kerbs along both edges
			var is_red: bool = (int(floor(dist * 0.35)) % 2) == 0
			var kcol: Color = Color(0.84, 0.14, 0.12) if is_red else Color(0.92, 0.92, 0.90)
			for sg in [-1.0, 1.0]:
				var ki0: Vector3 = pa + na_u * (sg * half_w) + Vector3(0.0, 0.02, 0.0)
				var km0: Vector3 = pa + na_u * (sg * (half_w + kerb_w * 0.55)) + Vector3(0.0, kerb_h, 0.0)
				var ko0: Vector3 = pa + na_u * (sg * (half_w + kerb_w)) + Vector3(0.0, -0.02, 0.0)
				var ki1: Vector3 = pb + nb_u * (sg * half_w) + Vector3(0.0, 0.02, 0.0)
				var km1: Vector3 = pb + nb_u * (sg * (half_w + kerb_w * 0.55)) + Vector3(0.0, kerb_h, 0.0)
				var ko1: Vector3 = pb + nb_u * (sg * (half_w + kerb_w)) + Vector3(0.0, -0.02, 0.0)
				st_kerb.set_color(kcol)
				for v in [ki0, km0, km1, ki0, km1, ki1, km0, ko0, ko1, km0, ko1, km1]:
					st_kerb.add_vertex(v)

		st_road.generate_normals()
		_road_mat = StandardMaterial3D.new()
		var r_tex: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/asphalt.webp")
		if r_tex != null:
			_road_mat.albedo_texture = r_tex
		_road_mat.albedo_color = Color(0.24, 0.24, 0.26) if is_real else Color(0.11, 0.12, 0.14)
		_base_rough = 0.60 if is_real else 0.34
		_road_mat.roughness = _base_rough
		_road_mat.metallic_specular = 0.65
		var r_nrm: Texture2D = OmegaSimMeshLoader.load_texture_rel("img/tex/asphalt_n.webp")
		if r_nrm != null:
			_road_mat.normal_enabled = true
			_road_mat.normal_texture = r_nrm
		var ri: MeshInstance3D = MeshInstance3D.new()
		ri.name = "RoadRibbon"
		ri.mesh = st_road.commit()
		ri.material_override = _road_mat
		_road_node.add_child(ri)

		st_kerb.generate_normals()
		var km: StandardMaterial3D = StandardMaterial3D.new()
		km.vertex_color_use_as_albedo = true
		km.roughness = 0.55
		km.cull_mode = BaseMaterial3D.CULL_DISABLED
		var ki: MeshInstance3D = MeshInstance3D.new()
		ki.name = "TrackKerbs3D"
		ki.mesh = st_kerb.commit()
		ki.material_override = km
		_road_node.add_child(ki)

		st_line.generate_normals()
		var lm: StandardMaterial3D = StandardMaterial3D.new()
		lm.albedo_color = Color(0.92, 0.93, 0.90)
		lm.roughness = 0.65
		lm.cull_mode = BaseMaterial3D.CULL_DISABLED
		var li: MeshInstance3D = MeshInstance3D.new()
		li.name = "EdgeLines"
		li.mesh = st_line.commit()
		li.material_override = lm
		_road_node.add_child(li)

	if is_real:
		var sc: Dictionary = OmegaSimMeshLoader.load_circuit_scenery(frei_id)
		if bool(sc.get("ok", false)):
			_scenery_node = sc["node"]
			add_child(_scenery_node)
