from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import gzip
import re
import tarfile
from typing import Iterable


MANPAGE_RE = re.compile(r"^(?P<name>.+)\.(?P<section>[0-9][A-Za-z0-9]*)(?:\.gz)?$")


@dataclass(frozen=True)
class ManPage:
    id: str
    name: str
    section: str
    path: Path
    compressed: bool


@dataclass(frozen=True)
class Entry:
    id: str
    name: str
    section: str
    english_path: Path | None
    chinese_path: Path | None

    @property
    def has_english(self) -> bool:
        return self.english_path is not None

    @property
    def has_chinese(self) -> bool:
        return self.chinese_path is not None


def scan_repo(root: Path) -> dict[str, ManPage]:
    """扫描仓库中的 manpage 文件，按 section/name 建索引。"""

    pages: dict[str, ManPage] = {}
    if not root.exists():
        return pages

    for path in root.rglob("*"):
        if not path.is_file():
            continue
        match = MANPAGE_RE.match(path.name)
        if not match:
            continue
        section = match.group("section")
        name = match.group("name")
        page_id = make_id(section, name)

        # 同一条目如果同时存在源码树和生成树，优先选择路径更短、更像源文件的位置。
        old = pages.get(page_id)
        if old is None or len(path.parts) < len(old.path.parts):
            pages[page_id] = ManPage(
                id=page_id,
                name=name,
                section=section,
                path=path,
                compressed=path.suffix == ".gz",
            )
    return pages


def build_entries(english_root: Path, chinese_root: Path) -> list[Entry]:
    english = scan_repo(english_root)
    chinese = scan_repo(chinese_root)
    ids = sorted(set(english) | set(chinese), key=_entry_sort_key)
    return [
        Entry(
            id=page_id,
            name=(english.get(page_id) or chinese[page_id]).name,
            section=(english.get(page_id) or chinese[page_id]).section,
            english_path=english.get(page_id).path if page_id in english else None,
            chinese_path=chinese.get(page_id).path if page_id in chinese else None,
        )
        for page_id in ids
    ]


def filter_entries(entries: Iterable[Entry], mode: str) -> list[Entry]:
    if mode == "missing_zh":
        return [entry for entry in entries if entry.has_english and not entry.has_chinese]
    if mode == "has_zh":
        return [entry for entry in entries if entry.has_chinese]
    if mode == "missing_en":
        return [entry for entry in entries if entry.has_chinese and not entry.has_english]
    return list(entries)


def read_manpage(path: Path | None) -> str:
    if path is None:
        return ""
    if path.suffix == ".gz":
        with gzip.open(path, "rt", encoding="utf-8", errors="replace") as fh:
            return fh.read()
    return path.read_text(encoding="utf-8", errors="replace")


def write_chinese_page(chinese_root: Path, entry: Entry, content: str) -> Path:
    """将校对后的中文内容写入 zh-manpage 仓库。"""

    if entry.chinese_path:
        target = entry.chinese_path
    else:
        target = chinese_root / f"man{entry.section[0]}" / f"{entry.name}.{entry.section}"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content.rstrip() + "\n", encoding="utf-8")
    return target


def package_repo(chinese_root: Path, output_dir: Path) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    archive = output_dir / "manpages-zh-work.tar.gz"
    with tarfile.open(archive, "w:gz") as tar:
        tar.add(chinese_root, arcname=chinese_root.name)
    return archive


def make_id(section: str, name: str) -> str:
    return f"{section}/{name}"


def _entry_sort_key(page_id: str) -> tuple[str, str]:
    section, name = page_id.split("/", 1)
    return section, name

