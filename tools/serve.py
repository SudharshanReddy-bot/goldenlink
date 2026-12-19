#!/usr/bin/env python3
"""Static dev server with gzip, so local runs match a real static host.

    py tools/serve.py              # http://localhost:8765, gzip on
    py tools/serve.py 9000         # another port
    py tools/serve.py --no-gzip    # mimic python -m http.server

Python's http.server sends everything uncompressed, which makes transfer
size audits (Lighthouse "uses-text-compression", ~3 s estimated savings
here) and the performance score look much worse than the deployed app.
Every static host (GitHub Pages, Netlify) compresses text responses.

Only text-like responses are compressed; images, GLB models and audio are
sent as-is. No cache headers: edit a file, reload, see it.
"""
import argparse
import gzip
import http.server
import os

COMPRESSIBLE = ("text/", "application/json", "application/javascript",
                "application/manifest+json", "image/svg+xml")


class GzipHandler(http.server.SimpleHTTPRequestHandler):
    gzip_enabled = True

    def do_GET(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            path = os.path.join(path, "index.html")
        if not os.path.isfile(path):
            self.send_error(404)
            return
        try:
            with open(path, "rb") as f:
                data = f.read()
        except OSError:
            self.send_error(404)
            return
        ctype = self.guess_type(path)
        compress = (self.gzip_enabled and len(data) > 512
                    and ctype.startswith(COMPRESSIBLE)
                    and "gzip" in self.headers.get("Accept-Encoding", ""))
        if compress:
            data = gzip.compress(data)
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        if compress:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    do_HEAD = do_GET


def main():
    parser = argparse.ArgumentParser(description="Serve this project with gzip.")
    parser.add_argument("port", nargs="?", type=int, default=8765)
    parser.add_argument("--no-gzip", action="store_true", help="send everything uncompressed")
    parser.add_argument("--dir", default=None, help="directory to serve (default: project root)")
    args = parser.parse_args()

    root = args.dir or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(root)
    GzipHandler.gzip_enabled = not args.no_gzip
    server = http.server.ThreadingHTTPServer(("0.0.0.0", args.port), GzipHandler)
    print("Setu on http://localhost:%d  (gzip %s, serving %s)"
          % (args.port, "off" if args.no_gzip else "on", root))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
