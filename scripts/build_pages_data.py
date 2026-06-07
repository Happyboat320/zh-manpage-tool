from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from zhman_tool.converter import read_chinese_markdown, roff_to_markdown  # noqa: E402
from zhman_tool.manpages import build_entries, read_manpage  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Build static data for GitHub Pages.")
    parser.add_argument("--english", type=Path, default=ROOT / "repos/man-pages")
    parser.add_argument("--chinese", type=Path, default=ROOT / "repos/manpages-zh")
    parser.add_argument("--markdown", type=Path, default=ROOT / "work/zh-md")
    parser.add_argument("--output", type=Path, default=ROOT / "docs/data")
    parser.add_argument("--limit", type=int, default=0, help="仅用于本地调试，0 表示全部生成")
    args = parser.parse_args()

    entries = build_entries(args.english, args.chinese)
    if args.limit:
        entries = entries[: args.limit]

    pages_dir = args.output / "pages"
    pages_dir.mkdir(parents=True, exist_ok=True)

    index = []
    for entry in entries:
        data_path = _data_path(entry.section, entry.name)
        target = pages_dir / data_path
        target.parent.mkdir(parents=True, exist_ok=True)

        # GitHub Pages 静态站点使用 Markdown 作为展示和翻译输入格式。
        english = _safe_roff_to_markdown(read_manpage(entry.english_path), entry.id, "english") if entry.english_path else ""
        chinese = _safe_chinese_markdown(args.markdown, entry) if entry.chinese_path else ""
        target.write_text(
            json.dumps({"id": entry.id, "english": english, "chinese": chinese}, ensure_ascii=False),
            encoding="utf-8",
        )

        index.append(
            {
                "id": entry.id,
                "name": entry.name,
                "section": entry.section,
                "has_chinese": entry.has_chinese,
                "data_path": data_path.as_posix(),
            }
        )

    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "index.json").write_text(
        json.dumps({"entries": index}, ensure_ascii=False),
        encoding="utf-8",
    )
    print(f"generated {len(index)} entries into {args.output}")
    return 0


def _data_path(section: str, name: str) -> Path:
    safe = re.sub(r"[^A-Za-z0-9._+-]+", "_", name)
    return Path(section) / f"{safe}.json"


def _safe_chinese_markdown(markdown_root: Path, entry) -> str:
    try:
        return read_chinese_markdown(markdown_root, entry)
    except RuntimeError as exc:
        print(f"warn: {entry.id} chinese conversion failed: {exc}", file=sys.stderr)
        return _roff_fallback(read_manpage(entry.chinese_path))


def _safe_roff_to_markdown(source: str, entry_id: str, lang: str) -> str:
    try:
        return roff_to_markdown(source)
    except RuntimeError as exc:
        print(f"warn: {entry_id} {lang} conversion failed: {exc}", file=sys.stderr)
        return _roff_fallback(source)


def _roff_fallback(source: str) -> str:
    return "```roff\n" + source.rstrip().replace("```", "'''") + "\n```\n"


if __name__ == "__main__":
    raise SystemExit(main())
