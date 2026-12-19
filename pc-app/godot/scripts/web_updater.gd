class_name WebUpdater
extends Node

## Delta auto-updater reusing the exact same app-update.json as the Android APK!
## Text files normalize CRLF -> LF before SHA-256 hashing (identical to tools/app_update.py).

signal update_checked(remote_version: String, changed_count: int, total_bytes: int)
signal update_progress(done_count: int, total_count: int, current_file: String)
signal update_done(new_version: String, updated_files: int)
signal update_error(message: String)

const DEFAULT_MANIFEST_URL := "https://lukasroeseler.github.io/btsr/app-update.json"
const DEFAULT_BASE_URL := "https://lukasroeseler.github.io/btsr/"
const TEXT_EXTS := ["html", "json", "webmanifest", "svg", "js", "css", "txt", "md"]

var manifest_url: String = DEFAULT_MANIFEST_URL
var base_url: String = DEFAULT_BASE_URL
var checking: bool = false
var downloading: bool = false

var _http: HTTPRequest
var _pending: Array[Dictionary] = []
var _remote_version: String = ""
var _remote_manifest_raw: String = ""
var _done_count: int = 0
var _total_count: int = 0
var _current_entry: Dictionary = {}

func _ready() -> void:
	_http = HTTPRequest.new()
	_http.timeout = 20.0
	add_child(_http)
	_http.request_completed.connect(_on_request_completed)

static func normalize_for_hash(path: String, bytes: PackedByteArray) -> PackedByteArray:
	var ext: String = path.get_extension().to_lower()
	if ext in TEXT_EXTS:
		var s: String = bytes.get_string_from_utf8()
		if s.contains("\r\n"):
			return s.replace("\r\n", "\n").to_utf8_buffer()
	return bytes

static func compute_file_sha256(abs_path: String) -> String:
	if not FileAccess.file_exists(abs_path):
		return ""
	var bytes: PackedByteArray = FileAccess.get_file_as_bytes(abs_path)
	var norm: PackedByteArray = normalize_for_hash(abs_path, bytes)
	var ctx: HashingContext = HashingContext.new()
	ctx.start(HashingContext.HASH_SHA256)
	ctx.update(norm)
	return ctx.finish().hex_encode()

static func diff_manifest(manifest_json: String) -> Dictionary:
	var parsed: Variant = JSON.parse_string(manifest_json)
	if typeof(parsed) != TYPE_DICTIONARY:
		return {"ok": false, "error": "Invalid manifest JSON", "version": "", "changed": []}
	var d: Dictionary = parsed
	var files: Variant = d.get("dateien", [])
	if typeof(files) != TYPE_ARRAY:
		return {"ok": false, "error": "Missing dateien array", "version": "", "changed": []}
	var changed: Array[Dictionary] = []
	var total_bytes: int = 0
	for item in files:
		if typeof(item) != TYPE_DICTIONARY:
			continue
		var rel: String = str(item.get("p", ""))
		var want_h: String = str(item.get("h", "")).to_lower()
		var want_g: int = int(item.get("g", 0))
		if not AssetPaths.is_safe_rel_path(rel) or want_h.is_empty():
			continue
		var local_path: String = AssetPaths.resolve_file(rel)
		if local_path.is_empty() or compute_file_sha256(local_path) != want_h:
			changed.append({"p": rel, "h": want_h, "g": want_g})
			total_bytes += want_g
	return {
		"ok": true,
		"version": str(d.get("version", "")),
		"changed": changed,
		"bytes": total_bytes,
	}

func check_for_updates() -> void:
	if checking or downloading:
		return
	checking = true
	var err: Error = _http.request(manifest_url)
	if err != OK:
		checking = false
		update_error.emit("Update-Prüfung fehlgeschlagen (%d)" % err)

func apply_pending_updates() -> void:
	if downloading or _pending.is_empty():
		return
	downloading = true
	_done_count = 0
	_total_count = _pending.size()
	_next_download()

func _next_download() -> void:
	if _pending.is_empty():
		downloading = false
		# Persist manifest inside user://web so local version matches
		var dir_path: String = ProjectSettings.globalize_path("user://web")
		DirAccess.make_dir_recursive_absolute(dir_path)
		var mf: FileAccess = FileAccess.open(dir_path.path_join("app-update.json"), FileAccess.WRITE)
		if mf != null:
			mf.store_string(_remote_manifest_raw)
		update_done.emit(_remote_version, _total_count)
		return
	_current_entry = _pending.pop_front()
	var rel: String = str(_current_entry["p"])
	update_progress.emit(_done_count, _total_count, rel)
	var err: Error = _http.request(base_url + rel)
	if err != OK:
		downloading = false
		update_error.emit("Download fehlgeschlagen: " + rel)

func _on_request_completed(result: int, response_code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if checking:
		checking = false
		if result != HTTPRequest.RESULT_SUCCESS or response_code != 200:
			update_error.emit("Update-Server nicht erreichbar (%d)" % response_code)
			return
		_remote_manifest_raw = body.get_string_from_utf8()
		var diff: Dictionary = diff_manifest(_remote_manifest_raw)
		if not bool(diff.get("ok", false)):
			update_error.emit(str(diff.get("error", "Ungültiges Manifest")))
			return
		_remote_version = str(diff["version"])
		_pending = diff["changed"]
		update_checked.emit(_remote_version, _pending.size(), int(diff["bytes"]))
		return

	if downloading:
		var rel: String = str(_current_entry.get("p", ""))
		var want_h: String = str(_current_entry.get("h", "")).to_lower()
		if result != HTTPRequest.RESULT_SUCCESS or response_code != 200:
			downloading = false
			update_error.emit("HTTP %d bei %s" % [response_code, rel])
			return
		var norm: PackedByteArray = normalize_for_hash(rel, body)
		var ctx: HashingContext = HashingContext.new()
		ctx.start(HashingContext.HASH_SHA256)
		ctx.update(norm)
		var got_h: String = ctx.finish().hex_encode()
		if got_h != want_h:
			downloading = false
			update_error.emit("Prüfsummenfehler bei " + rel)
			return
		var dst: String = ProjectSettings.globalize_path("user://web").path_join(rel)
		DirAccess.make_dir_recursive_absolute(dst.get_base_dir())
		var f: FileAccess = FileAccess.open(dst, FileAccess.WRITE)
		if f == null:
			downloading = false
			update_error.emit("Schreibfehler bei " + rel)
			return
		f.store_buffer(body)
		f.close()
		_done_count += 1
		_next_download()
