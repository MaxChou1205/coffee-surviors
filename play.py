"""Coffee RO single player: serves the game and keeps the save in saves/state.json.

Usage: python play.py [port]   (default 8787). Standard library only.
"""
import http.server
import json
import mimetypes
import os
import shutil
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CLIENT = ROOT / 'client'
CONFIG = ROOT / 'game-config.js'
SAVE = ROOT / 'saves' / 'state.json'
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
HOSTS = {f'127.0.0.1:{PORT}', f'localhost:{PORT}'}
MAX_SAVE = 64 * 1024 * 1024
lock = threading.Lock()
# Windows may map .js to text/plain from the registry; module scripts need this.
mimetypes.add_type('text/javascript', '.js')
mimetypes.add_type('text/javascript', '.mjs')


def serial():
    return json.loads(SAVE.read_text('utf8')).get('serial', 0) if SAVE.exists() else 0


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(CLIENT), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def send_bytes(self, status, data, kind='application/json'):
        self.send_response(status)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        # Rejecting other Host names blocks DNS-rebinding pages from reading the save.
        if self.headers.get('Host') not in HOSTS:
            return self.send_error(403)
        path = self.path.split('?')[0]
        if path == '/game-config.js':
            return self.send_bytes(200, CONFIG.read_bytes(), 'text/javascript')
        if path == '/local/state':
            return self.send_bytes(200, SAVE.read_bytes() if SAVE.exists() else b'{}')
        return super().do_GET()

    def do_PUT(self):
        origin = self.headers.get('Origin', '')
        if self.path != '/local/state' or self.headers.get('Host') not in HOSTS or origin.removeprefix('http://') not in HOSTS:
            return self.send_error(403)
        length = int(self.headers.get('Content-Length', 0))
        if not 0 < length <= MAX_SAVE:
            return self.send_error(413)
        body = self.rfile.read(length)
        try:
            state = json.loads(body)
            assert isinstance(state, dict) and isinstance(state.get('serial'), int)
        except (ValueError, AssertionError):
            return self.send_error(400)
        with lock:
            # Two open game tabs would overwrite each other; only the next serial wins.
            if state['serial'] != serial() + 1:
                return self.send_bytes(409, b'{"error":"otherTab"}')
            temp = SAVE.with_suffix('.tmp')
            with open(temp, 'wb') as f:
                f.write(body)
                f.flush()
                os.fsync(f.fileno())
            os.replace(temp, SAVE)
        self.send_bytes(200, b'{"ok":true}')

    def log_message(self, format, *args):
        if not str(args[1] if len(args) > 1 else '').startswith(('2', '3')):
            super().log_message(format, *args)


if __name__ == '__main__':
    SAVE.parent.mkdir(exist_ok=True)
    if SAVE.exists():
        shutil.copy2(SAVE, SAVE.with_name('state.bak.json'))  # state as of this launch
    server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    print(f'Coffee RO: http://127.0.0.1:{PORT}/  (Ctrl+C to stop)', flush=True)
    server.serve_forever()
