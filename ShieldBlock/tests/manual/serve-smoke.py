"""Loopback-only, dependency-free manual Chrome smoke-test server."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path in ("/", "/network-smoke-test.html", "/popup-smoke-test.html", "/cosmetic-smoke-test.html") and self.server.server_port == 8765:
            name = "network-smoke-test.html" if path == "/" else path[1:]
            body = (ROOT / name).read_bytes()
            content_type = "text/html; charset=utf-8"
        elif path in ("/shieldblock-ad-probe.js", "/shieldblock-content-probe.js") and self.server.server_port == 8766:
            body = b"/* benign ShieldBlock test probe */"
            content_type = "application/javascript"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

def main():
    page = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    probe = ThreadingHTTPServer(("127.0.0.1", 8766), Handler)
    Thread(target=probe.serve_forever, daemon=True).start()
    print("Network smoke test: http://localhost:8765/network-smoke-test.html", flush=True)
    print("Popup smoke test:   http://localhost:8765/popup-smoke-test.html", flush=True)
    print("Cosmetic smoke test: http://localhost:8765/cosmetic-smoke-test.html", flush=True)
    print("Use Ctrl+C to stop. Servers listen on loopback only.", flush=True)
    try:
        page.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        page.server_close()
        probe.shutdown()
        probe.server_close()

if __name__ == "__main__":
    main()
