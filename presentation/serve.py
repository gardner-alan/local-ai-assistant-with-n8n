import argparse
import functools
import http.server
import pathlib


PRESENTATION_DIR = pathlib.Path(__file__).resolve().parent


class NoCacheRequestHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main():
    parser = argparse.ArgumentParser(description="Serve the workshop presentation locally.")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    handler = functools.partial(
        NoCacheRequestHandler,
        directory=str(PRESENTATION_DIR),
    )
    server = http.server.ThreadingHTTPServer((args.host, args.port), handler)
    print(f"Serving presentation at http://{args.host}:{args.port}/")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping presentation server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
