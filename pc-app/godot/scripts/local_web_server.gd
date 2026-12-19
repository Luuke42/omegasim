class_name LocalWebServer
extends Node

## Lightweight non-blocking loopback HTTP/1.1 static file server for OmegaSim UI.
## Bound strictly to 127.0.0.1 so nothing is exposed to the LAN.

var port: int = 8990
var is_running: bool = false
var _tcp: TCPServer = TCPServer.new()
var _clients: Array[Dictionary] = []

func start_server(preferred_port: int = 8990) -> int:
	stop_server()
	for p in range(preferred_port, preferred_port + 10):
		var err: Error = _tcp.listen(p, "127.0.0.1")
		if err == OK:
			port = p
			is_running = true
			return port
	is_running = false
	return -1

func stop_server() -> void:
	for c in _clients:
		var peer: StreamPeerTCP = c["peer"]
		peer.disconnect_from_host()
	_clients.clear()
	if _tcp.is_listening():
		_tcp.stop()
	is_running = false

func get_app_url(bridge_port: int) -> String:
	return "http://127.0.0.1:%d/?pc_bridge=ws://127.0.0.1:%d" % [port, bridge_port]

func _process(_delta: float) -> void:
	if not is_running:
		return
	while _tcp.is_connection_available():
		var peer: StreamPeerTCP = _tcp.take_connection()
		if peer != null:
			peer.set_no_delay(true)
			_clients.append({"peer": peer, "buf": "", "t": Time.get_ticks_msec()})

	var alive: Array[Dictionary] = []
	var now: int = Time.get_ticks_msec()
	for c in _clients:
		var peer: StreamPeerTCP = c["peer"]
		peer.poll()
		var st: int = peer.get_status()
		if st != StreamPeerTCP.STATUS_CONNECTED:
			continue
		if now - int(c["t"]) > 5000:
			peer.disconnect_from_host()
			continue
		var avail: int = peer.get_available_bytes()
		if avail > 0:
			var res: Array = peer.get_data(mini(avail, 16384))
			if res[0] == OK:
				c["buf"] += (res[1] as PackedByteArray).get_string_from_utf8()
		var buf_str: String = c["buf"]
		if buf_str.contains("\r\n\r\n") or buf_str.contains("\n\n"):
			_handle_http(peer, buf_str)
			peer.disconnect_from_host()
		else:
			alive.append(c)
	_clients = alive

static func resolve_request_path(raw_target: String) -> String:
	var target: String = raw_target.split("?")[0].split("#")[0].uri_decode()
	if target == "/" or target.is_empty():
		target = "/index.html"
	var rel: String = target.trim_prefix("/")
	if not AssetPaths.is_safe_rel_path(rel):
		return ""
	return AssetPaths.resolve_file(rel)

func _handle_http(peer: StreamPeerTCP, req: String) -> void:
	var first_line: String = req.split("\n")[0].strip_edges()
	var parts: PackedStringArray = first_line.split(" ")
	if parts.size() < 2 or (parts[0] != "GET" and parts[0] != "HEAD"):
		_send_error(peer, 405, "Method Not Allowed")
		return
	var target: String = parts[1]
	var raw_clean: String = target.split("?")[0].uri_decode()
	if raw_clean.contains("..") or raw_clean.contains("\\"):
		_send_error(peer, 403, "Forbidden")
		return
	var full: String = resolve_request_path(target)
	if full.is_empty():
		_send_error(peer, 404, "Not Found")
		return
	var bytes: PackedByteArray = FileAccess.get_file_as_bytes(full)
	if bytes.is_empty() and FileAccess.get_open_error() != OK:
		_send_error(peer, 404, "Not Found")
		return
	var mime: String = AssetPaths.mime_for_path(full)
	var header: String = (
		"HTTP/1.1 200 OK\r\n"
		+ "Content-Type: %s\r\n" % mime
		+ "Content-Length: %d\r\n" % bytes.size()
		+ "Cache-Control: no-cache\r\n"
		+ "X-Content-Type-Options: nosniff\r\n"
		+ "Connection: close\r\n\r\n"
	)
	peer.put_data(header.to_utf8_buffer())
	if parts[0] == "GET" and bytes.size() > 0:
		peer.put_data(bytes)

func _send_error(peer: StreamPeerTCP, code: int, msg: String) -> void:
	var body: PackedByteArray = msg.to_utf8_buffer()
	var hdr: String = (
		"HTTP/1.1 %d %s\r\nContent-Type: text/plain\r\nContent-Length: %d\r\nConnection: close\r\n\r\n"
		% [code, msg, body.size()]
	)
	peer.put_data(hdr.to_utf8_buffer())
	peer.put_data(body)
