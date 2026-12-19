class_name VrController
extends Node3D

## OpenXR VR Controller for OmegaSim PC App (v1.9.83).
## Positions the VR headset at each car's exact Blender-modeled vr_eye inside the 3D cockpit.
## Supports 3 VR camera modes: Cockpit (with Horizon Lock), Chase VR, Spectator VR.
## Diegetic 3D HUD shows ONLY speed, gear, RPM bar, and rally pacenote (no trick banners).

signal vr_state_changed(active: bool, message: String)

const CAM_MODES := ["Cockpit", "Verfolger VR", "Zuschauer VR"]

var vr_active: bool = false
var horizon_lock: bool = true
var cam_mode_idx: int = 0
var last_status: String = "VR aus"

var xr_origin: XROrigin3D
var xr_cam: XRCamera3D
var _hud_vp: SubViewport
var _hud_mesh: MeshInstance3D
var _hud_speed: Label
var _hud_gear: Label
var _hud_rpm: ProgressBar
var _hud_note: Label
var _xr_iface: XRInterface = null

func _ready() -> void:
	xr_origin = XROrigin3D.new()
	xr_origin.name = "XROrigin"
	xr_cam = XRCamera3D.new()
	xr_cam.name = "XRCamera"
	xr_cam.near = 0.08
	xr_cam.far = 2600.0
	xr_origin.add_child(xr_cam)
	add_child(xr_origin)
	_build_diegetic_hud()
	xr_origin.visible = false

func _build_diegetic_hud() -> void:
	_hud_vp = SubViewport.new()
	_hud_vp.size = Vector2i(512, 160)
	_hud_vp.transparent_bg = true
	_hud_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(_hud_vp)

	var panel: PanelContainer = PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = Color(0.04, 0.06, 0.10, 0.78)
	sb.border_color = Color(0.0, 0.64, 0.88, 0.85)
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(8)
	panel.add_theme_stylebox_override("panel", sb)
	_hud_vp.add_child(panel)

	var vb: VBoxContainer = VBoxContainer.new()
	vb.add_theme_constant_override("separation", 6)
	panel.add_child(vb)

	var hb: HBoxContainer = HBoxContainer.new()
	vb.add_child(hb)
	_hud_speed = Label.new()
	_hud_speed.text = "0 km/h"
	_hud_speed.add_theme_font_size_override("font_size", 44)
	_hud_speed.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hb.add_child(_hud_speed)

	_hud_gear = Label.new()
	_hud_gear.text = "N"
	_hud_gear.add_theme_font_size_override("font_size", 44)
	_hud_gear.modulate = Color(0.24, 0.86, 0.52)
	hb.add_child(_hud_gear)

	_hud_rpm = ProgressBar.new()
	_hud_rpm.min_value = 0.0
	_hud_rpm.max_value = 8000.0
	_hud_rpm.value = 0.0
	_hud_rpm.show_percentage = false
	_hud_rpm.custom_minimum_size = Vector2(0, 14)
	vb.add_child(_hud_rpm)

	_hud_note = Label.new()
	_hud_note.text = ""
	_hud_note.add_theme_font_size_override("font_size", 24)
	_hud_note.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hud_note.modulate = Color(0.98, 0.82, 0.25)
	vb.add_child(_hud_note)

	var qm: QuadMesh = QuadMesh.new()
	qm.size = Vector2(0.72, 0.22)
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.albedo_texture = _hud_vp.get_texture()
	mat.no_depth_test = true
	_hud_mesh = MeshInstance3D.new()
	_hud_mesh.mesh = qm
	_hud_mesh.material_override = mat
	# Compact readout hovering cleanly above the dashboard cowl
	_hud_mesh.position = Vector3(0.0, 0.14, -1.18)
	xr_cam.add_child(_hud_mesh)

func toggle_vr() -> bool:
	if vr_active:
		stop_vr()
		return false
	return start_vr()

func start_vr() -> bool:
	_xr_iface = XRServer.find_interface("OpenXR")
	if _xr_iface == null:
		last_status = "Keine OpenXR-Laufzeit gefunden (z. B. SteamVR / Meta Quest Link)."
		vr_state_changed.emit(false, last_status)
		return false
	if not _xr_iface.is_initialized():
		if not _xr_iface.initialize():
			last_status = "OpenXR-Brille nicht bereit (Headset verbinden & Runtime starten)."
			vr_state_changed.emit(false, last_status)
			return false
	get_viewport().use_xr = true
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	vr_active = true
	xr_origin.visible = true
	xr_cam.current = true
	recenter()
	last_status = "OpenXR VR aktiv (" + CAM_MODES[cam_mode_idx] + ")"
	vr_state_changed.emit(true, last_status)
	return true

func stop_vr() -> void:
	vr_active = false
	xr_origin.visible = false
	xr_cam.current = false
	if get_viewport() != null:
		get_viewport().use_xr = false
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_ENABLED)
	last_status = "VR beendet"
	vr_state_changed.emit(false, last_status)

func recenter() -> void:
	if vr_active:
		XRServer.center_on_hmd(XRServer.RESET_BUT_KEEP_TILT, true)

func cycle_cam_mode() -> String:
	cam_mode_idx = (cam_mode_idx + 1) % CAM_MODES.size()
	if vr_active:
		last_status = "OpenXR VR aktiv (" + CAM_MODES[cam_mode_idx] + ")"
		vr_state_changed.emit(true, last_status)
	return CAM_MODES[cam_mode_idx]

func update_pose(car_xform: Transform3D, cam_basis_yaw_only: Basis, spectator_anchor: Vector3, vr_eye_local: Vector3 = Vector3(0.30, 0.98, 0.0), units_per_m: float = 1.86046) -> void:
	if not vr_active:
		return
	var use_basis: Basis = cam_basis_yaw_only if horizon_lock else car_xform.basis.orthonormalized()
	match cam_mode_idx:
		0: # Seated Blender VR Cockpit at exact car-specific vr_eye
			xr_origin.global_position = car_xform.origin + use_basis * (vr_eye_local * units_per_m)
			xr_origin.global_basis = use_basis * Basis(Vector3.UP, PI)
		1: # Chase VR
			xr_origin.global_position = car_xform.origin + cam_basis_yaw_only * Vector3(0.0, 3.6, -9.2)
			xr_origin.global_basis = cam_basis_yaw_only * Basis(Vector3.UP, PI)
		2: # Trackside spectator VR
			xr_origin.global_position = spectator_anchor
			xr_origin.look_at(car_xform.origin + Vector3(0.0, 1.0, 0.0), Vector3.UP)

func update_hud(kmh: float, gear: int, rpm: float, note_text: String) -> void:
	if not vr_active:
		return
	_hud_speed.text = "%d km/h" % int(roundf(kmh))
	_hud_gear.text = "R" if gear < 0 else ("N" if gear == 0 else str(gear))
	_hud_rpm.value = clampf(rpm, 0.0, 8000.0)
	_hud_note.text = note_text
