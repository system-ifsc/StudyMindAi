"""Loopback-only Whisper service. Installation downloads models; requests never do."""
import argparse
import io
import json
import os
from email import policy
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore


def timestamp(seconds):
    ms = max(0, round(seconds * 1000))
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02}.{ms % 1000:03}"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--directory", required=True)
    parser.add_argument("--model", choices=["tiny", "base", "small"], default="base")
    parser.add_argument("--port", type=int, default=9000)
    args = parser.parse_args()
    from faster_whisper import WhisperModel
    from faster_whisper.utils import download_model

    directory = Path(args.directory) / args.model
    if args.download:
        download_model(args.model, output_dir=str(directory), use_auth_token=False)
        print("Modelo local instalado.", flush=True)
        return
    model = WhisperModel(str(directory), device="cpu", compute_type="int8",
                         cpu_threads=min(4, os.cpu_count() or 1), local_files_only=True)
    available = BoundedSemaphore(1)

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(30)

        def respond(self, code, body, content_type="application/json"):
            data = body.encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", content_type + "; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path == "/health":
                self.respond(200, json.dumps({"ready": True, "model": args.model}))
            else:
                self.respond(404, '{"error":"Not found"}')

        def do_POST(self):
            if self.path != "/v1/audio/transcriptions":
                self.respond(404, '{"error":"Not found"}')
                return
            # The app calls this server-to-server; browser origins are never accepted.
            if self.headers.get("Origin"):
                self.respond(403, '{"error":"Server requests only"}')
                return
            if not available.acquire(blocking=False):
                self.respond(429, '{"error":"Transcription busy"}')
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                content_type = self.headers.get("Content-Type", "")
                if not 0 < length <= 5 * 1024 * 1024 or not content_type.startswith("multipart/form-data;"):
                    self.respond(400, '{"error":"Invalid audio request"}')
                    return
                raw = self.rfile.read(length)
                if len(raw) != length:
                    self.respond(400, '{"error":"Incomplete audio"}')
                    return
                message = BytesParser(policy=policy.default).parsebytes(
                    ("Content-Type: " + content_type + "\r\nMIME-Version: 1.0\r\n\r\n").encode() + raw)
                audio = next((part.get_payload(decode=True) for part in message.iter_parts()
                              if part.get_param("name", header="content-disposition") == "file"), None)
                if not audio:
                    self.respond(400, '{"error":"Missing audio"}')
                    return
                segments, _ = model.transcribe(io.BytesIO(audio), beam_size=3, vad_filter=True,
                                                condition_on_previous_text=False)
                cues = [f"{timestamp(s.start)} --> {timestamp(s.end)}\n{s.text.strip()}"
                        for s in segments if s.text.strip() and s.end > s.start]
                if not cues:
                    self.respond(422, '{"error":"No speech detected"}')
                    return
                self.respond(200, "WEBVTT\n\n" + "\n\n".join(cues), "text/vtt")
            except (ValueError, TimeoutError):
                self.respond(400, '{"error":"Invalid audio"}')
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception:
                self.respond(500, '{"error":"Local transcription failed"}')
            finally:
                available.release()

        def log_message(self, *_):
            pass  # No lesson content, credentials or filenames in logs.

    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.daemon_threads = True
    print(f"Transcrição local pronta em http://127.0.0.1:{args.port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
