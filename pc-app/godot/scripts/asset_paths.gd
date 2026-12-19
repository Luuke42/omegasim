class_name AssetPaths
extends RefCounted

## Resolves OmegaSim assets with strict priority:
##   1. user://web/<rel>   (delta auto-updated files from app-update.json)
##   2. <exe_dir>/web/<rel> (bundled web assets shipped in OmegaSim-PC-win64.zip)
##   3. Repo root ../../.. (developer mode when running from pc-app/godot)

static func get_web_roots() -> PackedStringArray:
	var roots: PackedStringArray = PackedStringArray()
	var user_web: String = ProjectSettings.globalize_path("user://web")
	roots.append(user_web)
	var exe_dir: String = OS.get_executable_path().get_base_dir()
	if exe_dir != "":
		roots.append(exe_dir.path_join("web"))
	var proj_dir: String = ProjectSettings.globalize_path("res://").trim_suffix("/").trim_suffix("\\")
	# res:// is pc-app/godot -> parent is pc-app -> parent is OmegaSim repo root
	var repo_root: String = proj_dir.get_base_dir().get_base_dir()
	if repo_root != "":
		roots.append(repo_root)
	return roots

static func is_safe_rel_path(rel_path: String) -> bool:
	var clean: String = rel_path.replace("\\", "/").strip_edges()
	if clean.is_empty():
		return false
	if clean.begins_with("/") or clean.contains("://") or clean.contains(":"):
		return false
	if clean.contains("\u0000"):
		return false
	for part in clean.split("/"):
		if part == ".." or part == ".":
			return false
	return true

static func resolve_file(rel_path: String) -> String:
	var clean: String = rel_path.replace("\\", "/").trim_prefix("/")
	if not is_safe_rel_path(clean):
		return ""
	for root in get_web_roots():
		var full: String = root.path_join(clean)
		if FileAccess.file_exists(full):
			return full
	return ""

static func mime_for_path(path: String) -> String:
	var ext: String = path.get_extension().to_lower()
	match ext:
		"html", "htm": return "text/html; charset=utf-8"
		"js", "mjs": return "application/javascript; charset=utf-8"
		"css": return "text/css; charset=utf-8"
		"json", "webmanifest": return "application/json; charset=utf-8"
		"svg": return "image/svg+xml"
		"webp": return "image/webp"
		"png": return "image/png"
		"jpg", "jpeg": return "image/jpeg"
		"ogg": return "audio/ogg"
		"mp3": return "audio/mpeg"
		"wav": return "audio/wav"
		"bin": return "application/octet-stream"
		"txt", "md": return "text/plain; charset=utf-8"
		_: return "application/octet-stream"
