from __future__ import annotations

from pathlib import Path
import shutil
import subprocess

from .manpages import Entry, read_manpage


def pandoc_available() -> bool:
    return shutil.which("pandoc") is not None


def roff_to_markdown(source: str) -> str:
    """将 roff/man 转为适合人工编辑的 Markdown。"""

    if not source.strip():
        return ""
    return _run_pandoc(["-f", "man", "-t", "gfm", "--wrap=preserve"], _normalize_roff(source))


def markdown_to_roff(source: str, entry: Entry | None = None) -> str:
    """将中文 Markdown 草稿转回 man/roff。"""

    if not source.strip():
        return ""
    prepared = source
    if entry is not None and not source.lstrip().startswith("%"):
        prepared = f"% {entry.name.upper()}({entry.section})\n\n{source}"
    return _run_pandoc(["-f", "markdown", "-t", "man", "-s", "--wrap=preserve"], prepared)


def markdown_path(markdown_root: Path, entry: Entry) -> Path:
    return markdown_root / f"man{entry.section[0]}" / f"{entry.name}.{entry.section}.md"


def read_chinese_markdown(markdown_root: Path, entry: Entry) -> str:
    """中文以 Markdown 作为工作稿；没有工作稿时从已有 roff 转换。"""

    draft = markdown_path(markdown_root, entry)
    if draft.exists():
        return draft.read_text(encoding="utf-8", errors="replace")
    return roff_to_markdown(read_manpage(entry.chinese_path))


def write_chinese_markdown(markdown_root: Path, entry: Entry, content: str) -> Path:
    target = markdown_path(markdown_root, entry)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content.rstrip() + "\n", encoding="utf-8")
    return target


def _run_pandoc(args: list[str], source: str) -> str:
    if not pandoc_available():
        raise RuntimeError("未找到 pandoc，请先安装 pandoc 后再使用 Markdown 转换流程。")
    proc = subprocess.run(
        ["pandoc", *args],
        input=source,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"pandoc 转换失败: {proc.stderr.strip()}")
    return proc.stdout


def _normalize_roff(source: str) -> str:
    """规整 pandoc man reader 不接受但旧 manpage 中可能出现的 roff 写法。"""

    return source.replace(r"\f@", r"\fP")
