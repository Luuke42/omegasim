extends SceneTree

## Headless verification suite for OmegaSim Hybrid PC App (v1.9.83, Godot 4.8).
## Run: Godot_v4.8-stable_win64_console.exe --headless --xr-mode off --path pc-app/godot --script res://tests/test_headless.gd

var _fails: Array[String] = []
var _passed: int = 0

func _check(cond: bool, name: String, detail: String = "") -> void:
	if cond:
		_passed += 1
		print("PASS: " + name)
	else:
		_fails.append(name + (": " + detail if not detail.is_empty() else ""))
		print("FAIL: " + name + (": " + detail if not detail.is_empty() else ""))

func _initialize() -> void:
	print("=== OmegaSim PC App Headless Verification (Godot %s) ===" % Engine.get_version_info()["string"])

	# 1. Real binary mesh loading (cars + Hockenheim scenery)
	var imp: Dictionary = OmegaSimMeshLoader.load_car_rig("img/autos/rally_impreza")
	_check(bool(imp.get("ok", false)) and int(imp.get("surfaces", 0)) > 0 and int(imp.get("wheel_count", 0)) == 4,
		"1a. Load rally_impreza auto.bin + 4 wheel pivots", str(imp))
	if bool(imp.get("ok", false)): (imp["root"] as Node3D).free()

	var yar: Dictionary = OmegaSimMeshLoader.load_car_rig("img/autos/rally_yaris")
	_check(bool(yar.get("ok", false)) and int(yar.get("surfaces", 0)) > 0,
		"1b. Load rally_yaris auto.bin", str(yar.get("error", "")))
	if bool(yar.get("ok", false)): (yar["root"] as Node3D).free()

	var v5: Dictionary = OmegaSimMeshLoader.load_car_rig("img/autos/v5r")
	_check(bool(v5.get("ok", false)) and int(v5.get("wheel_count", 0)) == 4,
		"1c. Load v5r auto.bin + 4 wheel pivots", "wheels=%d err=%s" % [int(v5.get("wheel_count", 0)), str(v5.get("error", ""))])
	if bool(v5.get("ok", false)): (v5["root"] as Node3D).free()

	var hock: Dictionary = OmegaSimMeshLoader.load_circuit_scenery("hockenheim")
	_check(bool(hock.get("ok", false)) and int(hock.get("surfaces", 0)) > 0,
		"1d. Load hockenheim szene.bin", str(hock.get("error", "")))
	if bool(hock.get("ok", false)): (hock["node"] as Node3D).free()

	# 2. RallyeRenderer chunk generation across biomes
	var rr: RallyeRenderer = RallyeRenderer.new()
	root.add_child(rr)
	rr._ready()
	rr.generate_showcase_stage(42026)
	_check(rr.chunks.size() >= 4, "2. RallyeRenderer generates >= 4 PBR + MultiMesh chunks", "chunks=%d" % rr.chunks.size())

	# 3. BridgeServer loopback WS init + message parsing
	var bs: BridgeServer = BridgeServer.new()
	var bport: int = bs.start_server(18991)
	var parsed: Dictionary = BridgeServer.parse_message('{"t":"frame","car":{"kmh":123}}')
	_check(bport >= 18991 and str(parsed.get("t", "")) == "frame", "3. BridgeServer loopback start & JSON parse", "port=%d" % bport)
	bs.stop_server()
	bs.free()

	# 4. LocalWebServer asset lookup & path traversal protection
	var ok_idx: String = LocalWebServer.resolve_request_path("/")
	var bad_trav: String = LocalWebServer.resolve_request_path("/../../Windows/System32/drivers/etc/hosts")
	var bad_win: String = LocalWebServer.resolve_request_path("/..\\secret.txt")
	_check(not ok_idx.is_empty() and bad_trav.is_empty() and bad_win.is_empty(),
		"4. LocalWebServer resolves /index.html & blocks traversal", "ok=%s bad=%s" % [ok_idx, bad_trav])

	# 5. WebUpdater SHA-256 & app-update.json check
	var mf_abs: String = AssetPaths.resolve_file("app-update.json")
	var mf_ok: bool = false
	if not mf_abs.is_empty():
		var mf_str: String = FileAccess.get_file_as_string(mf_abs)
		var mf_var: Variant = JSON.parse_string(mf_str)
		if typeof(mf_var) == TYPE_DICTIONARY:
			var files: Array = mf_var.get("dateien", [])
			if files.size() > 0:
				var e0: Dictionary = files[0]
				var p0: String = AssetPaths.resolve_file(str(e0["p"]))
				var h0: String = WebUpdater.compute_file_sha256(p0)
				mf_ok = (h0 == str(e0["h"]).to_lower())
	_check(mf_ok, "5. WebUpdater SHA-256 matches app-update.json (CRLF->LF normalized)")

	# 6. VrController graceful handling without HMD
	var vrc: VrController = VrController.new()
	root.add_child(vrc)
	vrc._ready()
	var vr_started: bool = vrc.start_vr()
	_check(not vr_started and not vrc.last_status.is_empty() and vrc.cycle_cam_mode() == "Verfolger VR",
		"6. VrController graceful fallback without HMD + cam cycling", vrc.last_status)
	vrc.free()

	# 7. Blender VR Cockpits (Rally, F1, GT, Speed Dreams)
	var cp_ids: Array[String] = ["rally_impreza", "formel26", "amggt", "v5r", "gt3", "mc12gt1"]
	var cp_ok: bool = true
	var cp_err: String = ""
	for cid in cp_ids:
		var rig: Dictionary = OmegaSimMeshLoader.load_car_rig("img/autos/" + cid, "", "", false)
		if not bool(rig.get("ok", false)) or not bool(rig.get("has_cockpit", false)):
			cp_ok = false; cp_err = cid + " missing cockpit"; break
		if rig.get("steering_pivot") == null:
			cp_ok = false; cp_err = cid + " missing steering_pivot"; break
		var eye: Vector3 = rig.get("vr_eye", Vector3.ZERO)
		if eye.y < 0.3:
			cp_ok = false; cp_err = cid + " bad vr_eye=" + str(eye); break
		OmegaSimMeshLoader.set_cockpit_view(rig, true)
		OmegaSimMeshLoader.set_cockpit_view(rig, false)
		(rig["root"] as Node3D).free()
	_check(cp_ok, "7. Load Blender VR cockpits (6 representative cars + cutout + steer pivot)", cp_err)

	# 8. Stress-test 20 concurrent lightweight NPC car rigs (zero SpotLight3D overhead)
	var npc_pool: Array[String] = [
		"v5r", "fmcgt4", "boxer96", "lynx220", "cavallo360",
		"nsx", "archerr9", "vortexgt", "spirit300", "kongei",
		"audirs5", "p992gt3r", "mustanggt3", "mc12gt1", "carson96",
		"morley900", "capri_gr5", "amggt", "gt3", "spider",
	]
	var npc_roots: Array[Node3D] = []
	var npc_lights: int = 0
	for i in range(npc_pool.size()):
		var nr: Dictionary = OmegaSimMeshLoader.load_car_rig("img/autos/" + npc_pool[i], "", "", true)
		if bool(nr.get("ok", false)):
			var rnode: Node3D = nr["root"]
			rnode.position = Vector3(float(i % 2) * 6.0, 0.0, -float(i) * 10.0)
			npc_lights += (nr.get("head_lights", []) as Array).size()
			npc_roots.append(rnode)
	var n_loaded: int = npc_roots.size()
	for rn in npc_roots:
		rn.free()
	_check(n_loaded == 20 and npc_lights == 0, "8. Load 20 concurrent NPC car rigs (is_npc=true, 0 SpotLight3D)", "loaded=%d lights=%d" % [n_loaded, npc_lights])

	# 9. Upgraded RallyeRenderer & TrackRenderer (guardrails, soft dust tex, skidmark, 3D kerbs)
	var has_rail: bool = false
	var has_arch: bool = false
	var c0: Node3D = rr.chunks.get(0, null)
	if c0 != null:
		has_arch = c0.find_child("StartArch", true, false) != null
	for cid in rr.chunks.keys():
		if (rr.chunks[cid] as Node3D).find_child("Guardrails", true, false) != null:
			has_rail = true
			break
	var has_skid: bool = rr.find_child("SkidmarkRibbon", false, false) != null
	rr.free()

	var tr: TrackRenderer = TrackRenderer.new()
	root.add_child(tr)
	var demo_pts: Array = [[0.0, 0.0, 0.0, 1.0, 0.0], [0.0, -20.0, 0.0, 1.0, 0.0], [18.0, -30.0, 0.0, 0.0, -1.0], [18.0, -10.0, 0.0, -1.0, 0.0]]
	tr.build_track("", 6.0, true, demo_pts)
	tr.set_wetness(0.6)
	var has_kerbs: bool = tr.find_child("TrackKerbs3D", true, false) != null
	var has_lines: bool = tr.find_child("EdgeLines", true, false) != null
	tr.free()
	_check(has_arch and has_rail and has_skid and has_kerbs and has_lines,
		"9. Upgraded RallyeRenderer (arch, guardrails, skidmarks) & TrackRenderer (3D kerbs, edge lines)",
		"arch=%s rail=%s skid=%s kerbs=%s lines=%s" % [has_arch, has_rail, has_skid, has_kerbs, has_lines])

	OmegaSimMeshLoader.clear_cache()
	print("=== RESULT: %d passed, %d failed ===" % [_passed, _fails.size()])
	quit(0 if _fails.is_empty() else 1)
