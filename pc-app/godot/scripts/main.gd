extends Node3D

## Main controller for OmegaSim Hybrid PC App (v1.9.83, Godot 4.8 Vulkan Forward+ & OpenXR VR).
## Coordinates: LocalWebServer (8990), BridgeServer (8991), WebUpdater (app-update.json),
## WorldEnvironmentFX, RallyeRenderer, TrackRenderer, VrController, ReflectionProbe,
## live Blender VR cockpits (45/45 drivable cars), and up to 20 lightweight NPC rigs.

var web_server: LocalWebServer
var bridge: BridgeServer
var updater: WebUpdater
var env_fx: WorldEnvironmentFX
var rallye: RallyeRenderer
var track: TrackRenderer
var vr: VrController
var desktop_cam: Camera3D
var car_probe: ReflectionProbe

var _player_rig: Dictionary = {}
var _player_auto_id: String = ""
var _npc_rigs: Dictionary = {} # id -> {rig, auto_id}
var _ghost_rigs: Dictionary = {}

var _mode: String = "rallye"
var _units_per_m: float = 1.86046
var _connected: bool = false
var _last_car_xform: Transform3D = Transform3D()
var _spectator_anchor: Vector3 = Vector3(14.0, 4.5, -24.0)
var _cam_target_pos: Vector3 = Vector3(0.0, 3.6, 12.0)
var _cam_target_look: Vector3 = Vector3(0.0, 1.0, 0.0)
var _showcase_t: float = 0.0
var _showcase_cockpit: bool = false
var _prev_gas: float = 0.0
var _prev_gear: int = 1
var _backfire_timer: float = 0.0
var _last_tz: String = "tag"
var _last_wet: float = 0.0

var _hud_bar: PanelContainer
var _hud_status: Label
var _hud_vr_btn: Button
var _hud_gfx_btn: Button
var _hud_ui_btn: Button
var _hud_upd_btn: Button
var _hud_hide_timer: float = 0.0
var _last_hello_send: float = 0.0

func _ready() -> void:
	env_fx = WorldEnvironmentFX.new()
	add_child(env_fx)

	rallye = RallyeRenderer.new()
	add_child(rallye)

	track = TrackRenderer.new()
	add_child(track)

	vr = VrController.new()
	add_child(vr)
	vr.vr_state_changed.connect(_on_vr_state_changed)

	desktop_cam = Camera3D.new()
	desktop_cam.fov = 62.0
	desktop_cam.near = 0.08
	desktop_cam.far = 2600.0
	desktop_cam.current = true
	add_child(desktop_cam)

	car_probe = ReflectionProbe.new()
	car_probe.name = "CarReflectionProbe"
	car_probe.size = Vector3(48.0, 24.0, 48.0)
	car_probe.update_mode = ReflectionProbe.UPDATE_ALWAYS
	car_probe.intensity = 0.90
	car_probe.enable_shadows = false
	car_probe.box_projection = false
	car_probe.visible = true
	add_child(car_probe)

	web_server = LocalWebServer.new()
	add_child(web_server)
	var http_port: int = web_server.start_server(8990)

	bridge = BridgeServer.new()
	add_child(bridge)
	var ws_port: int = bridge.start_server(8991)
	bridge.client_connected.connect(_on_bridge_connected)
	bridge.client_disconnected.connect(_on_bridge_disconnected)
	bridge.message_received.connect(_on_bridge_message)

	updater = WebUpdater.new()
	add_child(updater)
	updater.update_checked.connect(_on_update_checked)
	updater.update_progress.connect(_on_update_progress)
	updater.update_done.connect(_on_update_done)
	updater.update_error.connect(_on_update_error)

	_build_hud()
	_setup_showcase()
	_set_status("Bereit · HTTP :%d · WS :%d · Warte auf OmegaSim UI" % [http_port, ws_port])

	var args: PackedStringArray = OS.get_cmdline_args()
	if "--vr" in args:
		call_deferred("_try_start_vr")
	if "--open-ui" in args:
		call_deferred("open_browser_ui")
	updater.call_deferred("check_for_updates")

func _build_hud() -> void:
	var layer: CanvasLayer = CanvasLayer.new()
	add_child(layer)
	_hud_bar = PanelContainer.new()
	_hud_bar.position = Vector2(14, 14)
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = Color(0.05, 0.07, 0.11, 0.80)
	sb.border_color = Color(0.0, 0.64, 0.88, 0.65)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(6)
	sb.content_margin_left = 10
	sb.content_margin_right = 10
	sb.content_margin_top = 6
	sb.content_margin_bottom = 6
	_hud_bar.add_theme_stylebox_override("panel", sb)
	layer.add_child(_hud_bar)

	var hb: HBoxContainer = HBoxContainer.new()
	hb.add_theme_constant_override("separation", 8)
	_hud_bar.add_child(hb)

	_hud_status = Label.new()
	_hud_status.text = "OmegaSim PC (Vulkan)"
	hb.add_child(_hud_status)

	_hud_ui_btn = Button.new()
	_hud_ui_btn.text = "OmegaSim UI (U)"
	_hud_ui_btn.pressed.connect(open_browser_ui)
	hb.add_child(_hud_ui_btn)

	_hud_vr_btn = Button.new()
	_hud_vr_btn.text = "VR starten (F9)"
	_hud_vr_btn.pressed.connect(_try_start_vr)
	hb.add_child(_hud_vr_btn)

	_hud_gfx_btn = Button.new()
	_hud_gfx_btn.text = env_fx.get_preset_name() + " (F10)"
	_hud_gfx_btn.pressed.connect(_cycle_gfx)
	hb.add_child(_hud_gfx_btn)

	_hud_upd_btn = Button.new()
	_hud_upd_btn.text = "Updates"
	_hud_upd_btn.pressed.connect(func(): updater.check_for_updates())
	hb.add_child(_hud_upd_btn)

func _setup_showcase() -> void:
	_mode = "rallye"
	rallye.generate_showcase_stage(42026)
	_load_player_car("rally_impreza", "img/autos/rally_impreza", "", "")
	if not _player_rig.is_empty():
		var p: Dictionary = rallye.pts[4] if rallye.pts.size() > 4 else {"x": 0.0, "y": -20.0, "z": 0.0}
		var xform: Transform3D = Transform3D(Basis(Vector3.UP, PI).scaled(Vector3.ONE * _units_per_m), Vector3(float(p["x"]), float(p["z"]), float(p["y"])))
		(_player_rig["root"] as Node3D).global_transform = xform
		_last_car_xform = xform
		car_probe.global_position = xform.origin + Vector3(0.0, 2.2, 0.0)
		desktop_cam.global_position = xform.origin + Vector3(6.5, 4.2, 11.5)
		desktop_cam.look_at(xform.origin + Vector3(0.0, 1.4, -2.0), Vector3.UP)

func _load_player_car(auto_id: String, auto_path: String, lack: String, livree: String) -> void:
	if _player_auto_id == auto_id and not _player_rig.is_empty():
		return
	if not _player_rig.is_empty():
		var old_root: Node3D = _player_rig["root"]
		if is_instance_valid(old_root):
			old_root.queue_free()
		_player_rig.clear()
	var res: Dictionary = OmegaSimMeshLoader.load_car_rig(auto_path, lack, livree, false)
	if not bool(res.get("ok", false)) and auto_id != "v5r":
		res = OmegaSimMeshLoader.load_car_rig("img/autos/v5r", "", "", false)
	if bool(res.get("ok", false)):
		add_child(res["root"])
		_player_rig = res
		_player_auto_id = auto_id

func _apply_car_rig(rig: Dictionary, x: float, y: float, z: float, h_deg: float, pitch: float, roll: float, b_pitch: float, b_roll: float, b_heave: float, steer: float, spin: float, head_on: bool, brake_on: bool, rpm: float = 0.0, show_beams: bool = false, backfire_on: bool = false) -> Transform3D:
	if rig.is_empty():
		return Transform3D()
	var th: float = PI - deg_to_rad(h_deg)
	var b: Basis = Basis(Vector3.UP, th) * Basis(Vector3.RIGHT, -pitch) * Basis(Vector3.BACK, -roll)
	var xf: Transform3D = Transform3D(b.scaled(Vector3.ONE * _units_per_m), Vector3(x, z, y))
	var root: Node3D = rig["root"]
	root.global_transform = xf

	var body: Node3D = rig["body_root"]
	body.position = Vector3(0.0, -b_heave, 0.0)
	body.rotation = Vector3(b_pitch, 0.0, b_roll)

	var pivots: Dictionary = rig["wheel_pivots"]
	var spinners: Dictionary = rig["wheel_spinners"]
	for wk in pivots.keys():
		(pivots[wk] as Node3D).rotation.y = steer if wk.begins_with("F") else 0.0
	for wk in spinners.keys():
		(spinners[wk] as Node3D).rotation.x = spin

	# Live rotating 3D steering wheel inside Blender VR cockpit
	var sw_piv: Node3D = rig.get("steering_pivot")
	if sw_piv != null and is_instance_valid(sw_piv):
		sw_piv.rotation.z = -steer * 2.65

	# Dynamic shift-light LEDs in VR cockpit
	var shift_mats: Array = rig.get("shift_mats", [])
	if not shift_mats.is_empty():
		var col: Color = Color(0.18, 0.92, 0.34)
		var energy: float = 0.65
		if rpm > 6900.0:
			col = Color(1.0, 0.14, 0.10)
			energy = 3.8 if (int(Time.get_ticks_msec() / 70) % 2 == 0) else 0.8
		elif rpm > 5800.0:
			col = Color(1.0, 0.72, 0.10)
			energy = 2.4
		for sm in shift_mats:
			(sm as StandardMaterial3D).emission = col
			(sm as StandardMaterial3D).emission_energy_multiplier = energy

	for sl in rig.get("head_lights", []):
		(sl as SpotLight3D).visible = head_on
	for bc in rig.get("beam_cones", []):
		(bc as MeshInstance3D).visible = head_on and show_beams
	for hm in rig.get("head_mats", []):
		(hm as StandardMaterial3D).emission_energy_multiplier = 4.5 if head_on else 0.0
	for ol in rig.get("brake_lights", []):
		(ol as OmniLight3D).light_energy = 2.8 if brake_on else 0.30
	for bm in rig.get("brake_mats", []):
		(bm as StandardMaterial3D).emission_energy_multiplier = 5.4 if brake_on else 1.0
	var exh: Node3D = rig.get("exhaust_node")
	if exh != null and is_instance_valid(exh):
		exh.visible = backfire_on
	return xf

func _sync_pool(pool: Dictionary, list: Array) -> void:
	var seen: Dictionary = {}
	for item in list:
		if typeof(item) != TYPE_DICTIONARY:
			continue
		var id: String = str(item.get("id", ""))
		if id.is_empty():
			continue
		seen[id] = true
		var auto_id: String = str(item.get("auto", "v5r"))
		var auto_path: String = str(item.get("autoPath", "img/autos/" + auto_id))
		if not pool.has(id) or str(pool[id]["auto_id"]) != auto_id:
			if pool.has(id) and is_instance_valid(pool[id]["rig"]["root"]):
				(pool[id]["rig"]["root"] as Node3D).queue_free()
			var res: Dictionary = OmegaSimMeshLoader.load_car_rig(auto_path, str(item.get("lack", "")), str(item.get("livree", "")), true)
			if bool(res.get("ok", false)):
				add_child(res["root"])
				pool[id] = {"auto_id": auto_id, "rig": res}
		if pool.has(id):
			_apply_car_rig(
				pool[id]["rig"],
				float(item.get("x", 0.0)), float(item.get("y", 0.0)), float(item.get("z", 0.0)),
				float(item.get("h", 0.0)), 0.0, 0.0, 0.0, 0.0, 0.0,
				float(item.get("steer", 0.0)), float(item.get("spin", 0.0)),
				true, bool(item.get("brake", false))
			)
	var drop: Array[String] = []
	for k in pool.keys():
		if not seen.has(k):
			drop.append(str(k))
	for k in drop:
		if is_instance_valid(pool[k]["rig"]["root"]):
			(pool[k]["rig"]["root"] as Node3D).queue_free()
		pool.erase(k)

func _on_bridge_connected() -> void:
	_connected = true
	_showcase_cockpit = false
	_set_status("Verbunden mit OmegaSim UI · " + env_fx.get_preset_name())
	_send_hello()

func _on_bridge_disconnected() -> void:
	_connected = false
	_set_status("OmegaSim UI getrennt · Warte …")

func _send_hello() -> void:
	bridge.send_json({
		"t": "hello_pc",
		"version": "1.9.83",
		"vr": vr.vr_active,
		"preset": env_fx.get_preset_name(),
		"fps": Engine.get_frames_per_second(),
	})

func _on_bridge_message(msg: Dictionary) -> void:
	var t: String = str(msg.get("t", ""))
	if t == "hello":
		_send_hello()
	elif t == "session_start":
		_mode = str(msg.get("mode", "rallye"))
		_units_per_m = float(msg.get("unitsPerM", 1.86046))
		if _mode == "rallye":
			track.clear_track()
			rallye.clear_stage(int(msg.get("seed", 12345)))
		else:
			rallye.clear_stage(0)
		_load_player_car(str(msg.get("auto", "v5r")), str(msg.get("autoPath", "img/autos/v5r")), str(msg.get("lack", "")), str(msg.get("livree", "")))
		env_fx.update_weather(str(msg.get("tz", "tag")), 0.0, null)
	elif t == "rallye_pts":
		rallye.ingest_points(int(msg.get("startIdx", 0)), msg.get("pts", []))
	elif t == "track_pts":
		track.build_track(str(msg.get("freiId", "")), float(msg.get("halfW", 6.0)), bool(msg.get("closed", true)), msg.get("pts", []))
	elif t == "frame":
		_apply_frame(msg)
	elif t == "session_end":
		_sync_pool(_npc_rigs, [])
		_sync_pool(_ghost_rigs, [])

func _apply_frame(msg: Dictionary) -> void:
	var car: Variant = msg.get("car")
	var wx: Variant = msg.get("wx")
	var wet: float = 0.0
	var snow: float = 0.0
	var tz_id: String = "tag"
	if typeof(wx) == TYPE_DICTIONARY:
		tz_id = str(wx.get("tz", "tag"))
		wet = float(wx.get("regen", 0.0))
		snow = float(wx.get("schnee", 0.0))
		_last_tz = tz_id
		_last_wet = wet
		env_fx.update_weather(tz_id, wet, wx.get("fog"))
		if _mode != "rallye":
			track.set_wetness(wet)
	if typeof(car) == TYPE_DICTIONARY:
		var auto_id: String = str(car.get("auto", "v5r"))
		if auto_id != _player_auto_id:
			_load_player_car(auto_id, str(car.get("autoPath", "img/autos/" + auto_id)), str(car.get("lack", "")), str(car.get("livree", "")))
		var gas: float = float(car.get("gas", 0.0))
		var gear: int = int(car.get("gear", 1))
		var rpm: float = float(car.get("rpm", 0.0))
		if (rpm > 4800.0 and _prev_gas > 0.55 and gas < 0.15) or (gear < _prev_gear and rpm > 4200.0):
			_backfire_timer = 0.11
		_prev_gas = gas
		_prev_gear = gear

		var show_beams: bool = (tz_id == "nacht" or tz_id == "abend" or tz_id == "morgen" or wet > 0.35)
		var xf: Transform3D = _apply_car_rig(
			_player_rig,
			float(car.get("x", 0.0)), float(car.get("y", 0.0)), float(car.get("z", 0.0)),
			float(car.get("h", 0.0)), float(car.get("pitch", 0.0)), float(car.get("roll", 0.0)),
			float(car.get("bPitch", 0.0)), float(car.get("bRoll", 0.0)), float(car.get("bHeave", 0.0)),
			float(car.get("steer", 0.0)), float(car.get("spin", 0.0)),
			bool(car.get("headLight", true)), bool(car.get("brakeLight", false)),
			rpm, show_beams, _backfire_timer > 0.0
		)
		_last_car_xform = xf
		car_probe.global_position = xf.origin + Vector3(0.0, 2.2, 0.0)

		var cam_id: String = "verfolger"
		var cam_d: Variant = msg.get("cam")
		if typeof(cam_d) == TYPE_DICTIONARY and cam_d.has("eye") and cam_d.has("target"):
			cam_id = str(cam_d.get("id", "verfolger"))
			var eye: Array = cam_d["eye"]
			var tgt: Array = cam_d["target"]
			if eye.size() >= 3 and tgt.size() >= 3:
				_cam_target_pos = Vector3(float(eye[0]), float(eye[1]), float(eye[2]))
				_cam_target_look = Vector3(float(tgt[0]), float(tgt[1]), float(tgt[2]))
				desktop_cam.fov = clampf(float(cam_d.get("fov", 62.0)), 32.0, 105.0)

		var in_cockpit: bool = (vr.vr_active and vr.cam_mode_idx == 0) or (cam_id == "fahrer" or cam_id == "cockpit")
		OmegaSimMeshLoader.set_cockpit_view(_player_rig, in_cockpit)

		var vr_eye_local: Vector3 = _player_rig.get("vr_eye", Vector3(0.30, 0.98, 0.0))
		var yaw_basis: Basis = Basis(Vector3.UP, PI - deg_to_rad(float(car.get("h", 0.0))))
		vr.update_pose(xf, yaw_basis, _spectator_anchor, vr_eye_local, _units_per_m)
		var note_txt: String = _format_note(msg.get("note"))
		vr.update_hud(float(car.get("kmh", 0.0)), gear, rpm, note_txt)
		if _mode == "rallye":
			rallye.prune_behind(float(car.get("distM", 0.0)))
			rallye.update_fx(xf, desktop_cam.global_position, float(car.get("kmh", 0.0)), float(car.get("slip", 0.0)), str(car.get("surfId", "schotter")), wet, snow, msg.get("poller", []))
	_sync_pool(_npc_rigs, msg.get("npcs", []))
	_sync_pool(_ghost_rigs, msg.get("ghosts", []))

static func _format_note(note_var: Variant) -> String:
	if typeof(note_var) != TYPE_DICTIONARY:
		return ""
	var n: Dictionary = note_var
	var typ: String = str(n.get("typ", ""))
	if typ == "belag":
		return str(n.get("surfName", ""))
	if typ == "kuppe":
		return "KUPPE"
	if typ == "kurve":
		var grad: int = int(n.get("grad", 3))
		var d_txt: String = "L" if int(n.get("dir", 0)) < 0 else "R"
		var mod_s: String = str(n.get("mod", ""))
		if grad <= 1:
			return "HAARNADEL %s%s  %dm" % [d_txt, " eng" if mod_s == "eng" else "", int(n.get("dist", 0))]
		return "%s %d  %dm" % [d_txt, grad, int(n.get("dist", 0))]
	return ""

func _process(delta: float) -> void:
	if _backfire_timer > 0.0:
		_backfire_timer -= delta
	var preset: String = env_fx.get_preset_name()
	car_probe.visible = (preset == "Ultra" or preset == "Cinematic")

	if _connected:
		desktop_cam.global_position = desktop_cam.global_position.lerp(_cam_target_pos, clampf(delta * 18.0, 0.0, 1.0))
		desktop_cam.look_at(_cam_target_look, Vector3.UP)
		_last_hello_send += delta
		if _last_hello_send >= 1.0:
			_last_hello_send = 0.0
			_send_hello()
	else:
		if _showcase_cockpit and not _player_rig.is_empty():
			var vr_eye_local: Vector3 = _player_rig.get("vr_eye", Vector3(0.30, 0.98, 0.0))
			var b: Basis = _last_car_xform.basis.orthonormalized()
			var eye_w: Vector3 = _last_car_xform.origin + b * (vr_eye_local * _units_per_m)
			var look_w: Vector3 = eye_w + b * Vector3(0.0, -0.05, 10.0)
			desktop_cam.global_position = eye_w
			desktop_cam.look_at(look_w, Vector3.UP)
			OmegaSimMeshLoader.set_cockpit_view(_player_rig, true)
		else:
			OmegaSimMeshLoader.set_cockpit_view(_player_rig, false)
			_showcase_t += delta
			var ang: float = _showcase_t * 0.22
			var target: Vector3 = _last_car_xform.origin + Vector3(0.0, 1.4, -2.0)
			desktop_cam.global_position = target + Vector3(sin(ang) * 14.5, 4.6 + sin(ang * 0.7) * 0.8, cos(ang) * 14.5)
			desktop_cam.look_at(target, Vector3.UP)
		if _mode == "rallye":
			rallye.update_fx(_last_car_xform, desktop_cam.global_position, 0.0, 0.0, "schotter", 0.0, 0.0, [])

	if _hud_hide_timer > 0.0:
		_hud_hide_timer -= delta
		if _hud_hide_timer <= 0.0 and _connected:
			_hud_bar.visible = false

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		_hud_bar.visible = true
		_hud_hide_timer = 5.0
	elif event is InputEventKey and event.pressed and not event.echo:
		_hud_bar.visible = true
		_hud_hide_timer = 5.0
		match event.keycode:
			KEY_F8: vr.recenter()
			KEY_F9: _try_start_vr()
			KEY_F10: _cycle_gfx()
			KEY_F11:
				var m: int = DisplayServer.window_get_mode()
				DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED if m == DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN)
			KEY_V:
				_showcase_cockpit = not _showcase_cockpit
				_set_status("Cockpit-Vorschau" if _showcase_cockpit else "Außenansicht")
			KEY_C:
				if vr.vr_active:
					_set_status("VR Kamera: " + vr.cycle_cam_mode())
				elif _connected:
					bridge.send_command("cam_next")
				else:
					_showcase_cockpit = not _showcase_cockpit
			KEY_U:
				open_browser_ui()

func _try_start_vr() -> void:
	var active: bool = vr.toggle_vr()
	if active:
		env_fx.apply_preset("VR 90Hz")
		_hud_gfx_btn.text = "VR 90Hz (F10)"
		_hud_vr_btn.text = "VR beenden (F9)"
	else:
		_hud_vr_btn.text = "VR starten (F9)"
	_send_hello()

func _cycle_gfx() -> void:
	var p: String = env_fx.cycle_preset()
	_hud_gfx_btn.text = p + " (F10)"
	_set_status("Grafikprofil: " + p)
	_send_hello()

func _on_vr_state_changed(_active: bool, message: String) -> void:
	_set_status(message)

func _on_update_checked(ver: String, changed_count: int, total_bytes: int) -> void:
	if changed_count > 0:
		_set_status("Web-Update %s: %d Dateien (%.1f MB) …" % [ver, changed_count, float(total_bytes) / 1048576.0])
		updater.apply_pending_updates()
	else:
		_set_status("Web-Fassung aktuell (%s)" % ver)

func _on_update_progress(done_count: int, total_count: int, current_file: String) -> void:
	_set_status("Update %d/%d: %s" % [done_count + 1, total_count, current_file])

func _on_update_done(ver: String, updated_files: int) -> void:
	_set_status("Web-Update %s fertig (%d Dateien aktualisiert)" % [ver, updated_files])

func _on_update_error(msg: String) -> void:
	_set_status("Update: " + msg)

func _set_status(txt: String) -> void:
	if _hud_status != null:
		_hud_status.text = txt

func open_browser_ui() -> void:
	var url: String = web_server.get_app_url(bridge.port)
	if OS.get_name() == "Windows":
		var edge_paths: Array[String] = [
			"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
			"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
			"C:/Program Files/Google/Chrome/Application/chrome.exe",
		]
		for ep in edge_paths:
			if FileAccess.file_exists(ep):
				OS.create_process(ep, PackedStringArray(["--app=" + url, "--window-size=1280,860"]))
				return
	OS.shell_open(url)
