#!/usr/bin/env python3
"""Сървър на учебната платформа — без допълнителни библиотеки (само Python 3).

Стартиране:
    python3 server.py                 # порт 8000, ПИН за преподавателя: 1234
    TEACHER_PIN=7391 PORT=8080 python3 server.py

Адреси:
    Преподавател:  http://<IP на сървъра>:8000/?role=teacher&pin=7391
    Курсисти:      http://<IP на сървъра>:8000/?role=student
    Самостоятелно: http://<IP на сървъра>:8000/

Курсистите (1–6 компютъра в залата или неограничен брой у дома) виждат в реално време
урока и слайда, които показва преподавателят. Ако преподавателят не е активен,
в часа на занятието се отваря урокът по график.
"""
import json
import os
import threading
import time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PIN = os.environ.get("TEACHER_PIN", "1234")
PORT = int(os.environ.get("PORT", "8000"))
STATE_FILE = ROOT / "data" / "state.json"
LOCK = threading.Lock()
STATE = {"course": None, "group": 0, "lesson": 0, "slide": 0, "startedAt": None, "updated": None}
if STATE_FILE.exists():
    try:
        STATE.update(json.loads(STATE_FILE.read_text(encoding="utf-8")))
    except ValueError:
        pass
CLIENTS = {}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, fmt, *args):
        if "/api/state" not in (args[0] if args else ""):
            super().log_message(fmt, *args)

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/state"):
            CLIENTS[self.client_address[0]] = time.time()
            with LOCK:
                return self._json(200, STATE)
        if self.path.startswith("/api/clients"):
            now = time.time()
            active = sorted(ip for ip, t in CLIENTS.items() if now - t < 10)
            return self._json(200, {"active": active, "count": len(active)})
        if self.path.startswith(("/data/state.json", "/server.py")):
            return self._json(404, {"error": "not found"})
        return super().do_GET()

    def do_POST(self):
        if not self.path.startswith("/api/state"):
            return self._json(404, {"error": "not found"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(min(length, 10000)) or b"{}")
        except ValueError:
            return self._json(400, {"error": "невалидни данни"})
        if str(data.get("pin")) != PIN:
            return self._json(403, {"error": "грешен ПИН"})
        with LOCK:
            for k in ("course", "group", "lesson", "slide", "startedAt"):
                STATE[k] = data.get(k)
            STATE["updated"] = int(time.time() * 1000)
            STATE_FILE.write_text(json.dumps(STATE, ensure_ascii=False), encoding="utf-8")
        return self._json(200, {"ok": True})


if __name__ == "__main__":
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"Учебна платформа: http://0.0.0.0:{PORT}/")
    print(f"Преподавател:     http://<IP>:{PORT}/?role=teacher&pin={PIN}")
    print(f"Курсисти:         http://<IP>:{PORT}/?role=student")
    if PIN == "1234":
        print("ВНИМАНИЕ: сменете ПИН-а:  TEACHER_PIN=xxxx python3 server.py")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
