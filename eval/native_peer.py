#!/usr/bin/env python3
"""MistLib native peer driven by JSON lines on stdin/stdout.

Usage: native_peer.py <path/to/libmistlib.so>

Commands: {"cmd":"info"} {"cmd":"init","nodeId":..,"config":{..},"reply":false} {"cmd":"join","room":..}
{"cmd":"burst","target":..,"method":0..3,"count":..,"intervalMs":..,"phase":..}
{"cmd":"hello","target":..,"tag":..} {"cmd":"stats","phase":..} {"cmd":"leave"} {"cmd":"quit"}

With "reply" true, each Raw message is answered to its sender with "Unity got: <text>"
(ReliableUnordered), like Samples~/BasicRoom with replyToMessages on.

The event callback only copies into a queue; the library is never re-entered from it.
Timestamps are CLOCK_REALTIME milliseconds, shared by all peers on this one machine.
"""
import ctypes as C
import json
import queue
import sys
import threading
import time

EVENT_CB = C.CFUNCTYPE(None, C.c_uint32, C.c_void_p, C.c_size_t, C.c_void_p, C.c_size_t,
                       C.c_void_p, C.c_size_t)
LOG_CB = C.CFUNCTYPE(None, C.c_uint32, C.c_void_p, C.c_size_t)

inbox = queue.Queue()  # everything the main thread must handle
out_lock = threading.Lock()
received = {}          # (phase, method) -> {"seqs": [], "lat": []}


def now():
    return time.time() * 1000.0


def emit(obj):
    with out_lock:
        sys.stdout.write(json.dumps(obj) + "\n")
        sys.stdout.flush()


def raw(ptr, n):
    return C.string_at(ptr, n) if ptr and n else b""


@EVENT_CB
def on_event(kind, room, rl, frm, fl, data, dl):
    inbox.put(("event", now(), kind, raw(room, rl), raw(frm, fl), raw(data, dl)))


@LOG_CB
def on_log(level, data, dl):
    if level >= 2:
        inbox.put(("log", now(), level, raw(data, dl)))


def load(path):
    lib = C.CDLL(path)
    P, N = C.c_char_p, C.c_size_t
    sig = {
        "get_version": ([C.c_void_p, N], C.c_uint32),
        "get_build_info": ([C.c_void_p, N], C.c_uint32),
        "get_config": ([C.c_void_p, N], C.c_uint32),
        "register_event_callback_v2": ([EVENT_CB], None),
        "register_log_callback": ([LOG_CB], None),
        "init_with_config": ([P, N, P, N], C.c_bool),
        "join_room": ([P, N], None),
        "leave_all_rooms": ([], None),
        "send_message": ([P, N, P, N, C.c_uint32], None),
        "send_message_in_room": ([P, N, P, N, P, N, C.c_uint32], None),
    }
    for name, (args, res) in sig.items():
        fn = getattr(lib, name)
        fn.argtypes, fn.restype = args, res
    return lib


def read_str(fn):
    buf = C.create_string_buffer(65536)
    n = fn(buf, len(buf))
    return buf.raw[:n].decode() if n <= len(buf) else ""


def send(lib, target, obj, method, room=""):
    t, d, r = target.encode(), json.dumps(obj).encode(), room.encode()
    if r:  # room-scoped; an empty target broadcasts (see Samples~/BasicRoom)
        lib.send_message_in_room(r, len(r), t, len(t), d, len(d), method)
    else:
        lib.send_message(t, len(t), d, len(d), method)


reply = False  # replyToMessages of Samples~/BasicRoom, set by the init command


def handle_item(lib, item):
    if item[0] == "log":
        emit({"ev": "log", "t": item[1], "level": item[2], "msg": item[3].decode(errors="replace")})
        return
    _, t, kind, room, frm, data = item
    if kind == 0:  # Raw application message
        if reply:
            text = data.decode(errors="replace")
            if frm and not text.startswith("Unity got: "):
                answer = ("Unity got: " + text).encode()
                if room:
                    lib.send_message_in_room(room, len(room), frm, len(frm), answer, len(answer), 3)
                else:
                    lib.send_message(frm, len(frm), answer, len(answer), 3)
                emit({"ev": "replied", "t": t, "to": frm.decode(), "text": text[:300]})
            return
        try:
            msg = json.loads(data)
        except ValueError:
            return
        if msg.get("k") == "m":
            r = received.setdefault((msg["p"], msg["m"]), {"seqs": [], "lat": []})
            r["seqs"].append(msg["s"])
            r["lat"].append(t - msg["t"])
        elif msg.get("k") == "h":
            emit({"ev": "hello", "t": t, "from": frm.decode(), "tag": msg["tag"]})
        return
    if kind in (1, 4, 7, 8):  # high-volume engine events, not needed here
        return
    emit({"ev": "mist", "t": t, "kind": kind, "room": room.decode(), "from": frm.decode(),
          "data": data[:300].decode(errors="replace")})


def stats(phase):
    out = {}
    for (p, m), r in received.items():
        if p != phase:
            continue
        seen, dup, ooo, high = set(), 0, 0, -1
        for s in r["seqs"]:
            if s in seen:
                dup += 1
                continue
            seen.add(s)
            if s < high:
                ooo += 1
            high = max(high, s)
        out[str(m)] = {"unique": len(seen), "dup": dup, "outOfOrder": ooo, "latencies": r["lat"]}
    return out


def main():
    global reply
    lib = load(sys.argv[1])

    def reader():
        for line in sys.stdin:
            inbox.put(("cmd", line))
        inbox.put(("cmd", '{"cmd":"quit"}'))

    def register():
        lib.register_event_callback_v2(on_event)
        lib.register_log_callback(on_log)

    register()
    threading.Thread(target=reader, daemon=True).start()
    emit({"ev": "ready", "t": now(), "version": read_str(lib.get_version),
          "buildInfo": read_str(lib.get_build_info)})
    pending = None  # paced burst in progress
    while True:
        timeout = None
        if pending:
            timeout = max(0.0, pending["next"] - time.monotonic())
        try:
            item = inbox.get(timeout=timeout)
        except queue.Empty:
            item = None
        if item and item[0] != "cmd":
            handle_item(lib, item)
        elif item:
            c = json.loads(item[1])
            name = c["cmd"]
            if name == "init":
                reply = bool(c.get("reply"))
                register()  # replay of Unity Play Mode: register again before init
                node, cfg = c["nodeId"].encode(), json.dumps(c["config"]).encode()
                ok = lib.init_with_config(node, len(node), cfg, len(cfg))
                emit({"ev": "init", "t": now(), "ok": bool(ok), "config": read_str(lib.get_config)})
            elif name == "join":
                room = c["room"].encode()
                emit({"ev": "joinCalled", "t": now()})
                lib.join_room(room, len(room))
            elif name == "hello":
                send(lib, c["target"], {"k": "h", "tag": c["tag"]}, c.get("method", 0))
            elif name == "burst":
                pending = dict(c, seq=0, next=time.monotonic())
            elif name == "stats":
                emit({"ev": "stats", "phase": c["phase"], "methods": stats(c["phase"])})
            elif name == "leave":
                lib.leave_all_rooms()
                emit({"ev": "left", "t": now()})
            elif name == "quit":
                lib.leave_all_rooms()
                break
        if pending and time.monotonic() >= pending["next"]:
            send(lib, pending["target"], {"k": "m", "p": pending["phase"], "m": pending["method"],
                                          "s": pending["seq"], "t": now()}, pending["method"],
                 pending.get("room", ""))
            pending["seq"] += 1
            pending["next"] += pending["intervalMs"] / 1000.0
            if pending["seq"] >= pending["count"]:
                emit({"ev": "burstDone", "method": pending["method"], "phase": pending["phase"]})
                pending = None


if __name__ == "__main__":
    main()
