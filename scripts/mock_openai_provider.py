import argparse
import json
import threading
import time
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class BenchmarkHTTPServer(ThreadingHTTPServer):
    # ThreadingHTTPServer defaults to a listen backlog of only five sockets.
    # The benchmark opens 50 provider connections at once.
    request_queue_size = 128
    daemon_threads = True


class MockOpenAIHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        if self.path != "/healthz":
            self.send_error(404)
            return

        with self.server.stats_lock:
            snapshot = {
                "status": "ok",
                "requests": self.server.request_count,
                "first_chunk_delay_ms": self.server.first_chunk_delay * 1000,
                "models": dict(self.server.model_counts),
            }
        body = json.dumps(snapshot).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/v1/chat/completions":
            self.send_error(404)
            return

        length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(length) or b"{}")
        with self.server.stats_lock:
            self.server.request_count += 1
            self.server.model_counts[payload.get("model", "unknown")] += 1
        if not payload.get("stream"):
            self._send_json(payload)
            return

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Transfer-Encoding", "chunked")
        self.end_headers()

        time.sleep(self.server.first_chunk_delay)
        chunk = {
            "id": "chatcmpl-local-stub",
            "object": "chat.completion.chunk",
            "created": int(time.time()),
            "model": payload.get("model", "local-stub"),
            "choices": [{
                "index": 0,
                "delta": {"role": "assistant", "content": "OK"},
                "finish_reason": None,
            }],
        }
        self._write_event(chunk)
        self._write_event({
            "id": "chatcmpl-local-stub",
            "object": "chat.completion.chunk",
            "created": int(time.time()),
            "model": payload.get("model", "local-stub"),
            "choices": [],
            "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
        })
        self._write_chunk(b"data: [DONE]\n\n")
        self.wfile.write(b"0\r\n\r\n")
        self.wfile.flush()

    def _send_json(self, payload):
        body = json.dumps({
            "id": "chatcmpl-local-stub",
            "object": "chat.completion",
            "created": int(time.time()),
            "model": payload.get("model", "local-stub"),
            "choices": [{
                "index": 0,
                "message": {"role": "assistant", "content": "OK"},
                "finish_reason": "stop",
            }],
            "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _write_event(self, event):
        self._write_chunk(("data: " + json.dumps(event) + "\n\n").encode())

    def _write_chunk(self, data):
        self.wfile.write(
            ("{:X}\r\n".format(len(data))).encode() + data + b"\r\n"
        )
        self.wfile.flush()

    def log_message(self, _format, *_args):
        return


def main():
    parser = argparse.ArgumentParser(
        description="Serve local OpenAI-compatible responses for gateway-only benchmarks."
    )
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--first-chunk-delay-ms", type=float, default=80)
    args = parser.parse_args()

    server = BenchmarkHTTPServer((args.host, args.port), MockOpenAIHandler)
    server.first_chunk_delay = max(0, args.first_chunk_delay_ms) / 1000
    server.request_count = 0
    server.model_counts = Counter()
    server.stats_lock = threading.Lock()
    print("Local OpenAI stub listening on http://{}:{}".format(args.host, args.port))
    server.serve_forever()


if __name__ == "__main__":
    main()
