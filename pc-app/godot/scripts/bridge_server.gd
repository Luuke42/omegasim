class_name BridgeServer
extends Node

## Loopback-only WebSocket server (ws://127.0.0.1:8991) receiving live simulation
## state from OmegaSim (src/60n-pc-bridge.js) and returning camera/pause/VR commands.

signal client_connected()
signal client_disconnected()
signal message_received(msg: Dictionary)

var port: int = 8991
var is_running: bool = false
var client_active: bool = false

var _tcp: TCPServer = TCPServer.new()
var _ws: WebSocketPeer = null
var _pending_peers: Array[WebSocketPeer] = []

func start_server(preferred_port: int = 8991) -> int:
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
	for p in _pending_peers:
		p.close()
	_pending_peers.clear()
	if _ws != null:
		_ws.close()
		_ws = null
	if _tcp.is_listening():
		_tcp.stop()
	is_running = false
	client_active = false

func send_json(data: Dictionary) -> bool:
	if _ws == null or _ws.get_ready_state() != WebSocketPeer.STATE_OPEN:
		return false
	return _ws.send_text(JSON.stringify(data)) == OK

func send_command(cmd: String) -> bool:
	return send_json({"t": "cmd", "cmd": cmd})

static func parse_message(raw_text: String) -> Dictionary:
	var parsed: Variant = JSON.parse_string(raw_text)
	if typeof(parsed) != TYPE_DICTIONARY:
		return {}
	return parsed

func _process(_delta: float) -> void:
	if not is_running:
		return
	while _tcp.is_connection_available():
		var tcp_peer: StreamPeerTCP = _tcp.take_connection()
		if tcp_peer != null:
			tcp_peer.set_no_delay(true)
			var wsp: WebSocketPeer = WebSocketPeer.new()
			wsp.inbound_buffer_size = 262144
			wsp.outbound_buffer_size = 65536
			if wsp.accept_stream(tcp_peer) == OK:
				_pending_peers.append(wsp)

	var still_pending: Array[WebSocketPeer] = []
	for p in _pending_peers:
		p.poll()
		var st: int = p.get_ready_state()
		if st == WebSocketPeer.STATE_OPEN:
			if _ws != null:
				_ws.close(1000, "replaced")
			_ws = p
			client_active = true
			client_connected.emit()
		elif st == WebSocketPeer.STATE_CONNECTING:
			still_pending.append(p)
	_pending_peers = still_pending

	if _ws != null:
		_ws.poll()
		var st: int = _ws.get_ready_state()
		if st == WebSocketPeer.STATE_OPEN:
			while _ws.get_available_packet_count() > 0:
				var pkt: PackedByteArray = _ws.get_packet()
				var msg: Dictionary = parse_message(pkt.get_string_from_utf8())
				if not msg.is_empty():
					message_received.emit(msg)
		elif st == WebSocketPeer.STATE_CLOSED:
			_ws = null
			client_active = false
			client_disconnected.emit()
