from __future__ import annotations

import argparse
from pathlib import Path
import shutil
import subprocess
import sys

from .config import load_config
from .manpages import build_entries, filter_entries, package_repo
from .server import run_server


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="zhman-tool")
    parser.add_argument("--config", type=Path, default=None, help="配置文件路径，默认 ./config.toml")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("clone", help="克隆英文 man-pages 和中文 manpages-zh 到 repos/")
    sub.add_parser("list-missing", help="列出英文有、中文没有的条目")
    sub.add_parser("package", help="将当前 zh-manpage 工作树打包为 tar.gz")

    serve = sub.add_parser("serve", help="启动本地 Web 页面")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8765)

    args = parser.parse_args(argv)
    cfg = load_config(config_file=args.config)

    if args.command == "clone":
        return clone_repos(
            cfg.repos.base_dir,
            cfg.repos.english_dir,
            cfg.repos.chinese_dir,
            cfg.repos.english_url,
            cfg.repos.chinese_url,
        )
    if args.command == "list-missing":
        entries = filter_entries(build_entries(cfg.repos.english_dir, cfg.repos.chinese_dir), "missing_zh")
        for entry in entries:
            print(entry.id)
        print(f"total: {len(entries)}", file=sys.stderr)
        return 0
    if args.command == "package":
        archive = package_repo(cfg.repos.chinese_dir, cfg.root / "packages")
        print(archive)
        return 0
    if args.command == "serve":
        run_server(cfg, host=args.host, port=args.port)
        return 0
    return 2


def clone_repos(base_dir: Path, english_dir: Path, chinese_dir: Path, english_url: str, chinese_url: str) -> int:
    """克隆外部仓库。已存在时跳过，避免覆盖使用者修改。"""

    if shutil.which("git") is None:
        print("未找到 git 命令", file=sys.stderr)
        return 1

    base_dir.mkdir(parents=True, exist_ok=True)
    targets = [
        (english_url, english_dir),
        (chinese_url, chinese_dir),
    ]
    for url, target in targets:
        if target.exists():
            print(f"skip existing: {target}")
            continue
        print(f"clone {url} -> {target}")
        subprocess.run(["git", "clone", url, str(target)], check=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
