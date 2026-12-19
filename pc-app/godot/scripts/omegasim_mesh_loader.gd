class_name OmegaSimMeshLoader
extends RefCounted

## Runtime binary parser for OmegaSim auto.bin + auto.json (<8f verts, <H indices),
## Blender-modeled VR cockpit.bin + cockpit.json (shared PBR normal-mapped atlas,
## rotating steering wheel pivot, shift-light LEDs, single-mesh windshield cutout),
## and szene.bin + szene.json (real circuit scenery scaled * 100).
## Caches parsed mesh templates so spawning 20 concurrent NPC rigs is near-instant.

static var _tex_cache: Dictionary = {}
static var _meta_cache: Dictionary = {}
static var _car_bin_cache: Dictionary = {}
static var _cockpit_bin_cache: Dictionary = {}
static var _cutout_shader: Shader = null

static func load_texture_rel(rel_path: String) -> Texture2D:
	if rel_path.is_empty():
		return null
	if _tex_cache.has(rel_path):
		return _tex_cache[rel_path]
	var abs_path: String = AssetPaths.resolve_file(rel_path)
	if abs_path.is_empty():
		return null
	var bytes: PackedByteArray = FileAccess.get_file_as_bytes(abs_path)
	if bytes.is_empty():
		return null
	var img: Image = Image.new()
	var ext: String = abs_path.get_extension().to_lower()
	var err: Error = ERR_FILE_UNRECOGNIZED
	if ext == "webp":
		err = img.load_webp_from_buffer(bytes)
	elif ext == "png":
		err = img.load_png_from_buffer(bytes)
	elif ext == "jpg" or ext == "jpeg":
		err = img.load_jpg_from_buffer(bytes)
	if err != OK or img.is_empty():
		return null
	img.generate_mipmaps()
	var tex: ImageTexture = ImageTexture.create_from_image(img)
	_tex_cache[rel_path] = tex
	return tex

static func clear_cache() -> void:
	_tex_cache.clear()
	_meta_cache.clear()
	_car_bin_cache.clear()
	_cockpit_bin_cache.clear()
	_cutout_shader = null

static func _get_cutout_shader() -> Shader:
	if _cutout_shader == null:
		_cutout_shader = load("res://shaders/car_cockpit_cutout.gdshader")
	return _cutout_shader

static func _get_cached_json(rel_path: String) -> Dictionary:
	if _meta_cache.has(rel_path):
		return _meta_cache[rel_path]
	var abs_path: String = AssetPaths.resolve_file(rel_path)
	if abs_path.is_empty():
		return {}
	var v: Variant = JSON.parse_string(FileAccess.get_file_as_string(abs_path))
	if typeof(v) != TYPE_DICTIONARY:
		return {}
	_meta_cache[rel_path] = v
	return v

static func _get_cached_bin(rel_path: String, cache_dict: Dictionary) -> PackedByteArray:
	if cache_dict.has(rel_path):
		return cache_dict[rel_path]
	var abs_path: String = AssetPaths.resolve_file(rel_path)
	if abs_path.is_empty():
		return PackedByteArray()
	var bytes: PackedByteArray = FileAccess.get_file_as_bytes(abs_path)
	if not bytes.is_empty():
		cache_dict[rel_path] = bytes
	return bytes

static func parse_bin_arrays(bin_bytes: PackedByteArray, ecke0: int, ecken: int, index_ab: int, index0: int, indizes: int, scale: float = 1.0) -> Array:
	var verts: PackedVector3Array = PackedVector3Array()
	var norms: PackedVector3Array = PackedVector3Array()
	var uvs: PackedVector2Array = PackedVector2Array()
	verts.resize(ecken)
	norms.resize(ecken)
	uvs.resize(ecken)
	for i in range(ecken):
		var off: int = (ecke0 + i) * 32
		if off + 32 > bin_bytes.size():
			break
		verts[i] = Vector3(
			bin_bytes.decode_float(off) * scale,
			bin_bytes.decode_float(off + 4) * scale,
			bin_bytes.decode_float(off + 8) * scale
		)
		var nx: float = bin_bytes.decode_float(off + 12)
		var ny: float = bin_bytes.decode_float(off + 16)
		var nz: float = bin_bytes.decode_float(off + 20)
		var n: Vector3 = Vector3(nx, ny, nz)
		norms[i] = n.normalized() if n.length_squared() > 1e-8 else Vector3.UP
		uvs[i] = Vector2(
			bin_bytes.decode_float(off + 24),
			bin_bytes.decode_float(off + 28)
		)
	var idxs: PackedInt32Array = PackedInt32Array()
	idxs.resize(indizes)
	for i in range(indizes):
		var ioff: int = index_ab + (index0 + i) * 2
		if ioff + 2 > bin_bytes.size():
			break
		idxs[i] = bin_bytes.decode_u16(ioff)
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = norms
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_INDEX] = idxs
	return arrays

static func _is_old_interior_part(name_str: String) -> bool:
	var nl: String = name_str.to_lower()
	return (
		nl.contains("steering") or nl.contains("lenkrad") or nl.contains("seat") or
		nl.contains("dullint") or nl.contains("dulldash") or nl.contains("cabin") or
		nl.contains("cockpit") or nl.contains("interior") or nl.contains("innen") or
		nl.contains("console") or nl.contains("pedal") or nl.contains("cage")
	)

static func _is_driver_part(name_str: String) -> bool:
	var nl: String = name_str.to_lower()
	return nl.contains("driver") or nl.contains("fahrer") or nl.contains("helmet") or nl.contains("helm")

static func _make_car_material(role: String, name_str: String, tex: Texture2D, lack_hex: String, is_paint: bool) -> StandardMaterial3D:
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	if tex != null:
		mat.albedo_texture = tex
	var nl: String = name_str.to_lower()
	if role == "glas" or role == "scheinwerferglas" or role == "scheibe":
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.albedo_color = Color(0.14, 0.20, 0.26, 0.22 if role != "scheinwerferglas" else 0.18)
		mat.metallic = 0.18
		mat.roughness = 0.03
		mat.clearcoat_enabled = true
		mat.clearcoat = 1.0
		mat.clearcoat_roughness = 0.02
		return mat
	if role == "scheinwerfer":
		mat.albedo_color = Color(1.0, 0.96, 0.88)
		mat.roughness = 0.12
		mat.emission_enabled = true
		mat.emission = Color(1.0, 0.95, 0.85)
		mat.emission_energy_multiplier = 4.2
		return mat
	if role == "ruecklicht" or role == "bremslicht":
		mat.albedo_color = Color(0.88, 0.10, 0.08)
		mat.roughness = 0.18
		mat.emission_enabled = true
		mat.emission = Color(1.0, 0.12, 0.06)
		mat.emission_energy_multiplier = 1.4
		return mat
	if role == "rad":
		if nl.contains("rim") or nl.contains("felge") or nl.contains("wheel"):
			mat.metallic = 0.86
			mat.roughness = 0.22
			mat.clearcoat_enabled = true
			mat.clearcoat = 0.65
			mat.clearcoat_roughness = 0.10
		else:
			mat.metallic = 0.0
			mat.roughness = 0.84
		return mat
	if nl.contains("carbon") or nl.contains("wing") or nl.contains("diff") or nl.contains("grille"):
		mat.metallic = 0.16
		mat.roughness = 0.36
		mat.clearcoat_enabled = true
		mat.clearcoat = 0.55
		mat.clearcoat_roughness = 0.20
		return mat
	if nl.contains("exhaust") or nl.contains("mirror") or nl.contains("chrome"):
		mat.metallic = 0.92
		mat.roughness = 0.14
		return mat
	if is_paint and not lack_hex.is_empty() and Color.html_is_valid(lack_hex):
		mat.albedo_color = Color.html(lack_hex)
	mat.metallic = 0.38
	mat.roughness = 0.18
	mat.clearcoat_enabled = true
	mat.clearcoat = 1.0
	mat.clearcoat_roughness = 0.04
	return mat

static func _make_cutout_material(tex: Texture2D, lack_hex: String, is_paint: bool, clip_min: Vector3, clip_max: Vector3) -> ShaderMaterial:
	var mat: ShaderMaterial = ShaderMaterial.new()
	mat.shader = _get_cutout_shader()
	if tex != null:
		mat.set_shader_parameter("albedo_tex", tex)
		mat.set_shader_parameter("use_tex", true)
	else:
		mat.set_shader_parameter("use_tex", false)
	var col: Color = Color(1.0, 1.0, 1.0, 1.0)
	if is_paint and not lack_hex.is_empty() and Color.html_is_valid(lack_hex):
		col = Color.html(lack_hex)
	mat.set_shader_parameter("albedo_tint", col)
	mat.set_shader_parameter("metal_val", 0.36)
	mat.set_shader_parameter("rough_val", 0.19)
	mat.set_shader_parameter("clearcoat_val", 1.0)
	mat.set_shader_parameter("clearcoat_rough", 0.04)
	mat.set_shader_parameter("cockpit_clip", false)
	mat.set_shader_parameter("clip_min", clip_min)
	mat.set_shader_parameter("clip_max", clip_max)
	return mat

static func set_cockpit_view(rig: Dictionary, active: bool) -> void:
	if rig.is_empty():
		return
	var drv: Node3D = rig.get("driver_node")
	if drv != null and is_instance_valid(drv):
		drv.visible = not active
	for cm in rig.get("cutout_mats", []):
		(cm as ShaderMaterial).set_shader_parameter("cockpit_clip", active)
	var cp: Node3D = rig.get("cockpit_node")
	if cp != null and is_instance_valid(cp):
		cp.visible = true

static func _load_blender_cockpit(base: String, body_root: Node3D) -> Dictionary:
	var cp_meta: Dictionary = _get_cached_json(base + "/cockpit.json")
	if cp_meta.is_empty():
		return {}
	var bin_bytes: PackedByteArray = _get_cached_bin(base + "/cockpit.bin", _cockpit_bin_cache)
	if bin_bytes.is_empty():
		return {}

	var atlas_rel: String = str(cp_meta.get("atlas", "img/autos/vr_cockpit_atlas.webp"))
	var atlas_n_rel: String = str(cp_meta.get("atlas_n", "img/autos/vr_cockpit_atlas_n.webp"))
	var atlas_tx: Texture2D = load_texture_rel(atlas_rel)
	var atlas_n_tx: Texture2D = load_texture_rel(atlas_n_rel)
	var index_ab: int = int(cp_meta.get("indexAb", 0))
	var teile: Array = cp_meta.get("teile", [])

	var cp_root: Node3D = Node3D.new()
	cp_root.name = "CockpitVR"
	body_root.add_child(cp_root)

	var cp_mesh: ArrayMesh = ArrayMesh.new()
	var sw_pivot_info: Variant = cp_meta.get("lenkrad")
	var sw_pivot_pos: Vector3 = Vector3.ZERO
	var sw_tilt_rad: float = deg_to_rad(20.0)
	if typeof(sw_pivot_info) == TYPE_DICTIONARY:
		var pv_arr: Array = sw_pivot_info.get("pivot", [0.0, 0.0, 0.0])
		if pv_arr.size() >= 3:
			sw_pivot_pos = Vector3(float(pv_arr[0]), float(pv_arr[1]), float(pv_arr[2]))
		sw_tilt_rad = deg_to_rad(float(sw_pivot_info.get("tilt_deg", 20.0)))

	var sw_pivot: Node3D = Node3D.new()
	sw_pivot.name = "SteeringPivot"
	sw_pivot.position = sw_pivot_pos
	sw_pivot.rotation.x = sw_tilt_rad
	cp_root.add_child(sw_pivot)
	var sw_spin: Node3D = Node3D.new()
	sw_spin.name = "SteeringSpin"
	sw_pivot.add_child(sw_spin)
	var sw_mesh: ArrayMesh = ArrayMesh.new()

	var shift_mats: Array[StandardMaterial3D] = []
	for t_var in teile:
		if typeof(t_var) != TYPE_DICTIONARY:
			continue
		var t: Dictionary = t_var
		var ecke0: int = int(t.get("ecke0", 0))
		var ecken: int = int(t.get("ecken", 0))
		var index0: int = int(t.get("index0", 0))
		var indizes: int = int(t.get("indizes", 0))
		if ecken <= 0 or indizes <= 0:
			continue
		var arr: Array = parse_bin_arrays(bin_bytes, ecke0, ecken, index_ab, index0, indizes, 1.0)
		var mat: StandardMaterial3D = StandardMaterial3D.new()
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		if atlas_tx != null:
			mat.albedo_texture = atlas_tx
		if atlas_n_tx != null:
			mat.normal_enabled = true
			mat.normal_texture = atlas_n_tx
			mat.normal_scale = 0.85
		mat.roughness = float(t.get("rough", 0.78))
		mat.metallic = float(t.get("metal", 0.08))
		var role: String = str(t.get("rolle", "cockpit"))
		if role == "cockpit_emissive":
			mat.emission_enabled = true
			mat.emission_texture = atlas_tx
			mat.emission_energy_multiplier = 1.65
			mat.roughness = 0.14
		elif role == "cockpit_shift":
			mat.emission_enabled = true
			mat.emission = Color(0.20, 0.95, 0.35)
			mat.emission_energy_multiplier = 0.8
			mat.roughness = 0.10
			shift_mats.append(mat)

		if str(t.get("gruppe", "")) == "lenkrad":
			var src_v: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			var shifted: PackedVector3Array = PackedVector3Array()
			shifted.resize(src_v.size())
			var inv_tilt: Basis = Basis(Vector3.RIGHT, -sw_tilt_rad)
			for i in range(src_v.size()):
				shifted[i] = inv_tilt * (src_v[i] - sw_pivot_pos)
			var out_arr: Array = arr.duplicate()
			out_arr[Mesh.ARRAY_VERTEX] = shifted
			var si_w: int = sw_mesh.get_surface_count()
			sw_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, out_arr)
			sw_mesh.surface_set_material(si_w, mat)
		else:
			var si: int = cp_mesh.get_surface_count()
			cp_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
			cp_mesh.surface_set_material(si, mat)

	var cp_inst: MeshInstance3D = MeshInstance3D.new()
	cp_inst.name = "CockpitMesh"
	cp_inst.mesh = cp_mesh
	cp_root.add_child(cp_inst)

	if sw_mesh.get_surface_count() > 0:
		var sw_inst: MeshInstance3D = MeshInstance3D.new()
		sw_inst.name = "SteeringWheelMesh"
		sw_inst.mesh = sw_mesh
		sw_spin.add_child(sw_inst)

	var vr_eye: Vector3 = Vector3(0.30, 0.98, 0.0)
	var eye_arr: Variant = cp_meta.get("vr_eye")
	if typeof(eye_arr) == TYPE_ARRAY and (eye_arr as Array).size() >= 3:
		vr_eye = Vector3(float(eye_arr[0]), float(eye_arr[1]), float(eye_arr[2]))

	return {
		"cockpit_node": cp_root,
		"steering_pivot": sw_spin,
		"shift_mats": shift_mats,
		"vr_eye": vr_eye,
		"hide_old_interior": bool(cp_meta.get("hide_old_interior", false)),
		"cutout_win": cp_meta.get("cutout_win", null),
		"style": str(cp_meta.get("style", "rally")),
	}

static func load_car_rig(auto_path_rel: String, lack_hex: String = "", livree_id: String = "", is_npc: bool = false) -> Dictionary:
	var base: String = auto_path_rel.replace("\\", "/").trim_prefix("/").trim_suffix("/")
	var meta: Dictionary = _get_cached_json(base + "/auto.json")
	var bin_bytes: PackedByteArray = _get_cached_bin(base + "/auto.bin", _car_bin_cache)
	if meta.is_empty() or bin_bytes.is_empty():
		return {"ok": false, "error": "Missing auto.json/auto.bin: " + base}

	var index_ab: int = int(meta.get("indexAb", 0))
	var teile: Array = meta.get("teile", [])

	var livery_paint_map: Dictionary = {}
	var livery_wheel_map: Dictionary = {}
	if not livree_id.is_empty() and typeof(meta.get("livree")) == TYPE_DICTIONARY:
		var lv: Dictionary = meta["livree"]
		var paint_src: String = str(lv.get("paint", ""))
		for item in lv.get("list", []):
			if typeof(item) == TYPE_DICTIONARY and str(item.get("id", "")) == livree_id:
				if not paint_src.is_empty() and item.has("tex"):
					livery_paint_map[paint_src] = str(item["tex"])
				if typeof(item.get("radTex")) == TYPE_DICTIONARY:
					for k in item["radTex"].keys():
						livery_wheel_map[str(k)] = str(item["radTex"][k])

	var root: Node3D = Node3D.new()
	root.name = "Car_" + str(meta.get("kennung", "car"))
	var body_root: Node3D = Node3D.new()
	body_root.name = "BodyRoot"
	root.add_child(body_root)

	# Load Blender VR cockpit only for player car (keeps 20 NPCs ultra-lightweight!)
	var cp_info: Dictionary = {}
	var has_cockpit: bool = false
	var hide_old_int: bool = false
	var cutout_win: Variant = null
	if not is_npc:
		cp_info = _load_blender_cockpit(base, body_root)
		has_cockpit = not cp_info.is_empty()
		hide_old_int = bool(cp_info.get("hide_old_interior", false))
		cutout_win = cp_info.get("cutout_win", null)

	var use_cutout: bool = false
	var clip_min: Vector3 = Vector3.ZERO
	var clip_max: Vector3 = Vector3.ZERO
	if typeof(cutout_win) == TYPE_DICTIONARY:
		var mn: Array = cutout_win.get("min", [])
		var mx: Array = cutout_win.get("max", [])
		if mn.size() >= 3 and mx.size() >= 3:
			use_cutout = true
			clip_min = Vector3(float(mn[0]), float(mn[1]), float(mn[2]))
			clip_max = Vector3(float(mx[0]), float(mx[1]), float(mx[2]))

	var body_mesh: ArrayMesh = ArrayMesh.new()
	var driver_mesh: ArrayMesh = ArrayMesh.new()
	var head_mats: Array[StandardMaterial3D] = []
	var brake_mats: Array[StandardMaterial3D] = []
	var cutout_mats: Array[ShaderMaterial] = []
	var wheel_buckets: Dictionary = {"FL": [], "FR": [], "RL": [], "RR": []}

	var paint_tex_name: String = ""
	if typeof(meta.get("livree")) == TYPE_DICTIONARY:
		paint_tex_name = str(meta["livree"].get("paint", ""))

	for t_var in teile:
		if typeof(t_var) != TYPE_DICTIONARY:
			continue
		var t: Dictionary = t_var
		var role: String = str(t.get("rolle", "karosserie"))
		var grp: String = str(t.get("gruppe", "auto"))
		var tname: String = str(t.get("name", ""))

		if hide_old_int and role != "rad" and grp != "rad" and _is_old_interior_part(tname):
			continue

		var tex_name: String = str(t.get("tex", ""))
		if livery_paint_map.has(tex_name):
			tex_name = str(livery_paint_map[tex_name])
		elif livery_wheel_map.has(tex_name):
			tex_name = str(livery_wheel_map[tex_name])
		var ecke0: int = int(t.get("ecke0", 0))
		var ecken: int = int(t.get("ecken", 0))
		var index0: int = int(t.get("index0", 0))
		var indizes: int = int(t.get("indizes", 0))
		if ecken <= 0 or indizes <= 0:
			continue

		var tex: Texture2D = load_texture_rel(base + "/" + tex_name) if not tex_name.is_empty() else null
		var is_paint: bool = (role == "karosserie") and (not paint_tex_name.is_empty() and str(t.get("tex", "")) == paint_tex_name)
		var arr: Array = parse_bin_arrays(bin_bytes, ecke0, ecken, index_ab, index0, indizes, 1.0)

		if role == "rad" or grp == "rad":
			var mat_w: StandardMaterial3D = _make_car_material(role, tname, tex, "", false)
			var achse: String = str(t.get("achse", ""))
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			var min_x: float = 1e9; var max_x: float = -1e9
			var min_z: float = 1e9; var max_z: float = -1e9
			for v in verts:
				min_x = minf(min_x, v.x); max_x = maxf(max_x, v.x)
				min_z = minf(min_z, v.z); max_z = maxf(max_z, v.z)
			var spans_lr: bool = (min_x < -0.05 and max_x > 0.05)
			var spans_fb: bool = achse.is_empty() and (min_z < -0.05 and max_z > 0.05)
			if spans_lr or spans_fb:
				var splits: Dictionary = _split_mesh_by_quadrant(arr, achse)
				for qkey in ["FL", "FR", "RL", "RR"]:
					var s_arr: Array = splits[qkey]
					if (s_arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size() > 0:
						wheel_buckets[qkey].append({"arrays": s_arr, "mat": mat_w})
			else:
				var cx: float = (min_x + max_x) * 0.5
				var cz: float = (min_z + max_z) * 0.5
				var is_front: bool = (achse == "vorn") or (achse != "hinten" and cz >= 0.0)
				var key: String = ("F" if is_front else "R") + ("L" if cx >= 0.0 else "R")
				wheel_buckets[key].append({"arrays": arr, "mat": mat_w})
		elif not is_npc and _is_driver_part(tname):
			var mat_d: StandardMaterial3D = _make_car_material(role, tname, tex, "", false)
			var s_d: int = driver_mesh.get_surface_count()
			driver_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
			driver_mesh.surface_set_material(s_d, mat_d)
		elif use_cutout and role != "scheinwerfer" and role != "ruecklicht" and role != "bremslicht":
			var cmat: ShaderMaterial = _make_cutout_material(tex, lack_hex if livree_id.is_empty() else "", is_paint, clip_min, clip_max)
			var si_c: int = body_mesh.get_surface_count()
			body_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
			body_mesh.surface_set_material(si_c, cmat)
			cutout_mats.append(cmat)
		else:
			var mat: StandardMaterial3D = _make_car_material(role, tname, tex, lack_hex if livree_id.is_empty() else "", is_paint)
			var sidx: int = body_mesh.get_surface_count()
			body_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
			body_mesh.surface_set_material(sidx, mat)
			if role == "scheinwerfer":
				head_mats.append(mat)
			elif role == "ruecklicht" or role == "bremslicht":
				brake_mats.append(mat)

	var body_inst: MeshInstance3D = MeshInstance3D.new()
	body_inst.name = "BodyMesh"
	body_inst.mesh = body_mesh
	body_root.add_child(body_inst)

	var driver_node: MeshInstance3D = null
	if driver_mesh.get_surface_count() > 0:
		driver_node = MeshInstance3D.new()
		driver_node.name = "DriverMesh"
		driver_node.mesh = driver_mesh
		body_root.add_child(driver_node)

	# Build 4 centered wheel pivots
	var wheel_pivots: Dictionary = {}
	var wheel_spinners: Dictionary = {}
	for wkey in ["FL", "FR", "RL", "RR"]:
		var parts_list: Array = wheel_buckets[wkey]
		if parts_list.is_empty():
			continue
		var min_v: Vector3 = Vector3(1e9, 1e9, 1e9)
		var max_v: Vector3 = Vector3(-1e9, -1e9, -1e9)
		for item in parts_list:
			var vts: PackedVector3Array = item["arrays"][Mesh.ARRAY_VERTEX]
			for v in vts:
				min_v = min_v.min(v)
				max_v = max_v.max(v)
		var center: Vector3 = (min_v + max_v) * 0.5
		var pivot: Node3D = Node3D.new()
		pivot.name = "WheelPivot_" + wkey
		pivot.position = center
		root.add_child(pivot)
		var spin_node: Node3D = Node3D.new()
		spin_node.name = "WheelSpin_" + wkey
		pivot.add_child(spin_node)
		var wmesh: ArrayMesh = ArrayMesh.new()
		for item in parts_list:
			var src_arr: Array = item["arrays"]
			var shifted: PackedVector3Array = PackedVector3Array()
			var orig_v: PackedVector3Array = src_arr[Mesh.ARRAY_VERTEX]
			shifted.resize(orig_v.size())
			for i in range(orig_v.size()):
				shifted[i] = orig_v[i] - center
			var out_arr: Array = src_arr.duplicate()
			out_arr[Mesh.ARRAY_VERTEX] = shifted
			var s_i: int = wmesh.get_surface_count()
			wmesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, out_arr)
			wmesh.surface_set_material(s_i, item["mat"])
		var winst: MeshInstance3D = MeshInstance3D.new()
		winst.mesh = wmesh
		spin_node.add_child(winst)
		wheel_pivots[wkey] = pivot
		wheel_spinners[wkey] = spin_node

	# Headlights, volumetric beam cones, brake lights & exhaust backfire (player car only for 20-NPC FPS)
	var head_lights: Array[SpotLight3D] = []
	var beam_cones: Array[MeshInstance3D] = []
	var brake_lights: Array[OmniLight3D] = []
	var exhaust_node: Node3D = null
	var exhaust_light: OmniLight3D = null

	if not is_npc:
		var lichter: Variant = meta.get("lichter")
		if typeof(lichter) == TYPE_DICTIONARY:
			for fp in lichter.get("front", []):
				if typeof(fp) == TYPE_ARRAY and fp.size() >= 3:
					var pos: Vector3 = Vector3(float(fp[0]), float(fp[1]), float(fp[2]) + 0.06)
					var sl: SpotLight3D = SpotLight3D.new()
					sl.position = pos
					sl.rotation_degrees = Vector3(-4.0, 180.0, 0.0)
					sl.light_color = Color(1.0, 0.96, 0.88)
					sl.light_energy = 10.5
					sl.spot_range = 88.0
					sl.spot_angle = 38.0
					sl.spot_attenuation = 1.05
					sl.shadow_enabled = false
					body_root.add_child(sl)
					head_lights.append(sl)

					var cm: CylinderMesh = CylinderMesh.new()
					cm.top_radius = 0.09
					cm.bottom_radius = 2.6
					cm.height = 14.0
					cm.radial_segments = 14
					var bm: StandardMaterial3D = StandardMaterial3D.new()
					bm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
					bm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
					bm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
					bm.albedo_color = Color(1.0, 0.95, 0.82, 0.045)
					bm.cull_mode = BaseMaterial3D.CULL_DISABLED
					var cone: MeshInstance3D = MeshInstance3D.new()
					cone.mesh = cm
					cone.material_override = bm
					cone.position = pos + Vector3(0.0, -0.35, 7.0)
					cone.rotation_degrees = Vector3(93.0, 0.0, 0.0)
					cone.visible = false
					body_root.add_child(cone)
					beam_cones.append(cone)

			for bp in lichter.get("brems", []):
				if typeof(bp) == TYPE_ARRAY and bp.size() >= 3:
					var ol: OmniLight3D = OmniLight3D.new()
					ol.position = Vector3(float(bp[0]), float(bp[1]), float(bp[2]) - 0.14)
					ol.light_color = Color(1.0, 0.10, 0.06)
					ol.light_energy = 0.3
					ol.omni_range = 3.2
					body_root.add_child(ol)
					brake_lights.append(ol)

		# Exhaust backfire glow at rear left
		exhaust_node = Node3D.new()
		exhaust_node.name = "ExhaustBackfire"
		var ph: Dictionary = meta.get("physik", {})
		var half_l: float = float(ph.get("laenge", 4.2)) * 0.5
		exhaust_node.position = Vector3(0.45, 0.24, -half_l - 0.06)
		exhaust_node.visible = false
		var fm: SphereMesh = SphereMesh.new()
		fm.radius = 0.12
		fm.height = 0.38
		var fmat: StandardMaterial3D = StandardMaterial3D.new()
		fmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		fmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		fmat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
		fmat.albedo_color = Color(1.0, 0.58, 0.14, 0.92)
		var fmi: MeshInstance3D = MeshInstance3D.new()
		fmi.mesh = fm
		fmi.material_override = fmat
		fmi.rotation_degrees = Vector3(90.0, 0.0, 0.0)
		exhaust_node.add_child(fmi)
		exhaust_light = OmniLight3D.new()
		exhaust_light.light_color = Color(1.0, 0.52, 0.12)
		exhaust_light.light_energy = 4.2
		exhaust_light.omni_range = 4.5
		exhaust_node.add_child(exhaust_light)
		body_root.add_child(exhaust_node)

	# Smart default vr_eye for the 9 native-interior cars without cockpit.json
	var vr_eye: Vector3 = Vector3(0.32, 0.96, 0.02)
	if has_cockpit:
		vr_eye = cp_info["vr_eye"]
	elif typeof(meta.get("haube")) == TYPE_DICTIONARY:
		var hb: Dictionary = meta["haube"]
		vr_eye = Vector3(0.32, float(hb.get("hoch", 1.0)) - 0.02, float(hb.get("vor", 0.5)) - 0.58)

	return {
		"ok": true,
		"root": root,
		"body_root": body_root,
		"driver_node": driver_node,
		"cockpit_node": cp_info.get("cockpit_node", null),
		"steering_pivot": cp_info.get("steering_pivot", null),
		"shift_mats": cp_info.get("shift_mats", []),
		"cutout_mats": cutout_mats,
		"has_cockpit": has_cockpit,
		"vr_eye": vr_eye,
		"wheel_pivots": wheel_pivots,
		"wheel_spinners": wheel_spinners,
		"head_mats": head_mats,
		"brake_mats": brake_mats,
		"head_lights": head_lights,
		"beam_cones": beam_cones,
		"brake_lights": brake_lights,
		"exhaust_node": exhaust_node,
		"meta": meta,
		"surfaces": body_mesh.get_surface_count(),
		"wheel_count": wheel_pivots.size(),
	}

static func _split_mesh_by_quadrant(arr: Array, achse: String) -> Dictionary:
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var norms: PackedVector3Array = arr[Mesh.ARRAY_NORMAL]
	var uvs: PackedVector2Array = arr[Mesh.ARRAY_TEX_UV]
	var idxs: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var out: Dictionary = {}
	var buckets: Dictionary = {}
	for qkey in ["FL", "FR", "RL", "RR"]:
		buckets[qkey] = {
			"v": PackedVector3Array(),
			"n": PackedVector3Array(),
			"u": PackedVector2Array(),
			"i": PackedInt32Array(),
			"remap": {},
		}
	var k: int = 0
	while k + 2 < idxs.size():
		var a: int = idxs[k]
		var b: int = idxs[k + 1]
		var c: int = idxs[k + 2]
		var cx: float = (verts[a].x + verts[b].x + verts[c].x) / 3.0
		var cz: float = (verts[a].z + verts[b].z + verts[c].z) / 3.0
		var is_front: bool = (achse == "vorn") or (achse != "hinten" and cz >= 0.0)
		var qkey: String = ("F" if is_front else "R") + ("L" if cx >= 0.0 else "R")
		var bk: Dictionary = buckets[qkey]
		var remap: Dictionary = bk["remap"]
		var sv: PackedVector3Array = bk["v"]
		var sn: PackedVector3Array = bk["n"]
		var su: PackedVector2Array = bk["u"]
		var si: PackedInt32Array = bk["i"]
		for oi in [a, b, c]:
			if not remap.has(oi):
				remap[oi] = sv.size()
				sv.append(verts[oi])
				sn.append(norms[oi])
				su.append(uvs[oi])
			si.append(int(remap[oi]))
		k += 3
	for qkey in ["FL", "FR", "RL", "RR"]:
		var bk: Dictionary = buckets[qkey]
		var res: Array = []
		res.resize(Mesh.ARRAY_MAX)
		res[Mesh.ARRAY_VERTEX] = bk["v"]
		res[Mesh.ARRAY_NORMAL] = bk["n"]
		res[Mesh.ARRAY_TEX_UV] = bk["u"]
		res[Mesh.ARRAY_INDEX] = bk["i"]
		out[qkey] = res
	return out

static func load_circuit_scenery(track_id: String) -> Dictionary:
	var base: String = "img/strecken/" + track_id
	var meta: Dictionary = _get_cached_json(base + "/szene.json")
	var bin_bytes: PackedByteArray = _get_cached_bin(base + "/szene.bin", _car_bin_cache)
	if meta.is_empty() or bin_bytes.is_empty():
		return {"ok": false, "error": "Missing szene.json/szene.bin: " + base}
	var index_ab: int = int(meta.get("indexAb", 0))
	var tex_defs: Array = meta.get("texturen", [])
	var teile: Array = meta.get("teile", [])

	var mesh: ArrayMesh = ArrayMesh.new()
	for t_var in teile:
		if typeof(t_var) != TYPE_DICTIONARY:
			continue
		var t: Dictionary = t_var
		var ecke0: int = int(t.get("ecke0", 0))
		var ecken: int = int(t.get("ecken", 0))
		var index0: int = int(t.get("index0", 0))
		var indizes: int = int(t.get("indizes", 0))
		if ecken <= 0 or indizes <= 0:
			continue
		var arr: Array = parse_bin_arrays(bin_bytes, ecke0, ecken, index_ab, index0, indizes, 100.0)
		var mat: StandardMaterial3D = StandardMaterial3D.new()
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		mat.roughness = 0.82
		var t_idx: int = int(t.get("tex", -1))
		if t_idx >= 0 and t_idx < tex_defs.size() and typeof(tex_defs[t_idx]) == TYPE_DICTIONARY:
			var td: Dictionary = tex_defs[t_idx]
			var datei: String = str(td.get("datei", ""))
			var rel: String = datei if datei.begins_with("img/") else (base + "/" + datei)
			var tx: Texture2D = load_texture_rel(rel)
			if tx != null:
				mat.albedo_texture = tx
			var nrm_rel: String = rel.get_basename() + "_n.webp"
			if not AssetPaths.resolve_file(nrm_rel).is_empty():
				var ntx: Texture2D = load_texture_rel(nrm_rel)
				if ntx != null:
					mat.normal_enabled = true
					mat.normal_texture = ntx
		var si: int = mesh.get_surface_count()
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
		mesh.surface_set_material(si, mat)

	var inst: MeshInstance3D = MeshInstance3D.new()
	inst.name = "Scenery_" + track_id
	inst.mesh = mesh
	return {"ok": true, "node": inst, "surfaces": mesh.get_surface_count()}
