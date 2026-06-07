from __future__ import annotations

from dataclasses import asdict
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from .config import AppConfig
from .converter import markdown_to_roff, read_chinese_markdown, roff_to_markdown, write_chinese_markdown
from .manpages import build_entries, filter_entries, read_manpage, write_chinese_page, package_repo
from .translator import translate_manpage


WEB_ROOT = Path(__file__).resolve().parents[2] / "web"


def run_server(cfg: AppConfig, host: str = "127.0.0.1", port: int = 8765) -> None:
    handler = _make_handler(cfg)
    server = ThreadingHTTPServer((host, port), handler)
    print(f"zhman-tool listening on http://{host}:{port}")
    server.serve_forever()


def _make_handler(cfg: AppConfig):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            parsed = urlparse(self.path)
            if parsed.path.startswith("/api/"):
                self._handle_api_get(parsed.path, parse_qs(parsed.query))
                return
            self._serve_static(parsed.path)

        def do_POST(self) -> None:
            parsed = urlparse(self.path)
            body = self._read_json()
            try:
                if parsed.path == "/api/translate":
                    if body.get("text"):
                        source = body["text"]
                    else:
                        entry = self._find_entry(body["id"])
                        source = read_manpage(entry.english_path)
                    self._json({"content": translate_manpage(source, cfg.translation)})
                    return
                if parsed.path == "/api/apply":
                    entry = self._find_entry(body["id"])
                    markdown_path = write_chinese_markdown(cfg.markdown_dir, entry, body["content"])
                    roff = markdown_to_roff(body["content"], entry)
                    target = write_chinese_page(cfg.repos.chinese_dir, entry, roff)
                    self._json(
                        {
                            "path": str(target.relative_to(cfg.root)) if target.is_relative_to(cfg.root) else str(target),
                            "markdown_path": str(markdown_path.relative_to(cfg.root)),
                        }
                    )
                    return
                if parsed.path == "/api/package":
                    archive = package_repo(cfg.repos.chinese_dir, cfg.root / "packages")
                    self._json({"path": str(archive.relative_to(cfg.root))})
                    return
                self._json({"error": "not found"}, status=404)
            except Exception as exc:  # 页面需要拿到明确错误，方便使用者修正配置或路径。
                self._json({"error": str(exc)}, status=500)

        def _handle_api_get(self, path: str, query: dict[str, list[str]]) -> None:
            try:
                if path == "/api/config":
                    self._json(
                        {
                            "english_dir": str(cfg.repos.english_dir),
                            "chinese_dir": str(cfg.repos.chinese_dir),
                            "translation_provider": cfg.translation.provider,
                            "translation_configured": bool(cfg.translation.api_key),
                        }
                    )
                    return
                if path == "/api/entries":
                    mode = query.get("filter", ["missing_zh"])[0]
                    entries = filter_entries(build_entries(cfg.repos.english_dir, cfg.repos.chinese_dir), mode)
                    self._json({"entries": [_entry_json(entry) for entry in entries]})
                    return
                if path == "/api/entry":
                    entry = self._find_entry(unquote(query["id"][0]))
                    self._json(
                        {
                            **_entry_json(entry),
                            "english": roff_to_markdown(read_manpage(entry.english_path)),
                            "chinese": read_chinese_markdown(cfg.markdown_dir, entry),
                        }
                    )
                    return
                self._json({"error": "not found"}, status=404)
            except Exception as exc:
                self._json({"error": str(exc)}, status=500)

        def _find_entry(self, entry_id: str):
            for entry in build_entries(cfg.repos.english_dir, cfg.repos.chinese_dir):
                if entry.id == entry_id:
                    return entry
            raise KeyError(f"未找到条目: {entry_id}")

        def _serve_static(self, path: str) -> None:
            rel = "index.html" if path in ("", "/") else path.lstrip("/")
            target = (WEB_ROOT / rel).resolve()
            if not target.is_file() or not target.is_relative_to(WEB_ROOT):
                self._json({"error": "not found"}, status=404)
                return
            content_type = "text/html; charset=utf-8"
            if target.suffix == ".js":
                content_type = "application/javascript; charset=utf-8"
            elif target.suffix == ".css":
                content_type = "text/css; charset=utf-8"
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.end_headers()
            self.wfile.write(target.read_bytes())

        def _read_json(self) -> dict:
            length = int(self.headers.get("Content-Length", "0"))
            if length == 0:
                return {}
            return json.loads(self.rfile.read(length).decode("utf-8"))

        def _json(self, value: dict, status: int = 200) -> None:
            data = json.dumps(value, ensure_ascii=False, default=str).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    return Handler


def _entry_json(entry) -> dict:
    data = asdict(entry)
    data["english_path"] = str(entry.english_path) if entry.english_path else ""
    data["chinese_path"] = str(entry.chinese_path) if entry.chinese_path else ""
    data["has_english"] = entry.has_english
    data["has_chinese"] = entry.has_chinese
    return data
