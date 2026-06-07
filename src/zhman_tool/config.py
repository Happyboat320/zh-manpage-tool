from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import os
import tomllib


@dataclass(frozen=True)
class RepoConfig:
    base_dir: Path
    english_dir: Path
    chinese_dir: Path
    english_url: str
    chinese_url: str


@dataclass(frozen=True)
class TranslationConfig:
    provider: str
    base_url: str
    api_key: str
    model: str


@dataclass(frozen=True)
class AppConfig:
    root: Path
    markdown_dir: Path
    repos: RepoConfig
    translation: TranslationConfig


def load_config(root: Path | None = None, config_file: Path | None = None) -> AppConfig:
    """读取配置文件，并允许环境变量覆盖敏感项。"""

    project_root = (root or Path.cwd()).resolve()
    path = config_file or project_root / "config.toml"
    data: dict = {}
    if path.exists():
        with path.open("rb") as fh:
            data = tomllib.load(fh)

    repos = data.get("repos", {})
    trans = data.get("translation", {})

    base_dir = _resolve(project_root, repos.get("base_dir", "repos"))
    english_dir = _resolve(project_root, repos.get("english_dir", base_dir / "man-pages"))
    chinese_dir = _resolve(project_root, repos.get("chinese_dir", base_dir / "manpages-zh"))

    return AppConfig(
        root=project_root,
        markdown_dir=_resolve(project_root, data.get("markdown_dir", "work/zh-md")),
        repos=RepoConfig(
            base_dir=base_dir,
            english_dir=english_dir,
            chinese_dir=chinese_dir,
            english_url=os.getenv(
                "ZHMAN_ENGLISH_REPO_URL",
                repos.get("english_url", "https://git.kernel.org/pub/scm/docs/man-pages/man-pages.git"),
            ),
            chinese_url=os.getenv(
                "ZHMAN_CHINESE_REPO_URL",
                repos.get("chinese_url", "https://github.com/man-pages-zh/manpages-zh.git"),
            ),
        ),
        translation=TranslationConfig(
            provider=os.getenv("ZHMAN_TRANSLATION_PROVIDER", trans.get("provider", "mock")),
            base_url=os.getenv("ZHMAN_TRANSLATION_BASE_URL", trans.get("base_url", "https://api.openai.com/v1")),
            api_key=os.getenv("ZHMAN_TRANSLATION_API_KEY", trans.get("api_key", "")),
            model=os.getenv("ZHMAN_TRANSLATION_MODEL", trans.get("model", "gpt-4.1-mini")),
        ),
    )


def _resolve(root: Path, value: str | Path) -> Path:
    path = Path(value)
    return path if path.is_absolute() else root / path
