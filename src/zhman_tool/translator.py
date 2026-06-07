from __future__ import annotations

import json
from urllib import request, error

from .config import TranslationConfig


SYSTEM_PROMPT = """你是 Linux man-page 中文翻译助手。
要求：
1. 输入通常是从 manpage 转出的 Markdown 片段；保留 Markdown 标题、列表、代码、粗体/斜体、命令行选项、路径和交叉引用格式。
2. 翻译说明性英文，不要翻译函数名、命令名、环境变量名。
3. 用户可能只提供 manpage 的一小段片段；只输出对应译文，不要补全上下文。
4. 不要添加额外解释。"""


def translate_manpage(source: str, cfg: TranslationConfig) -> str:
    """调用翻译 API。未配置时返回便于人工编辑的草稿。"""

    if cfg.provider == "mock" or not cfg.api_key:
        return mock_translation(source)
    if cfg.provider != "openai_compatible":
        raise ValueError(f"不支持的翻译 provider: {cfg.provider}")
    return _translate_openai_compatible(source, cfg)


def mock_translation(source: str) -> str:
    header = [
        r".\" TODO: 请配置翻译 API 后重新生成，或在此手工校对。",
        r".\" 下面保留英文原文，避免丢失 roff 结构。",
        "",
    ]
    return "\n".join(header) + source


def _translate_openai_compatible(source: str, cfg: TranslationConfig) -> str:
    payload = {
        "model": cfg.model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": source},
        ],
        "temperature": 0.2,
    }
    url = cfg.base_url.rstrip("/") + "/chat/completions"
    req = request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {cfg.api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with request.urlopen(req, timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"翻译 API 返回错误 {exc.code}: {detail}") from exc
    except error.URLError as exc:
        raise RuntimeError(f"无法连接翻译 API: {exc.reason}") from exc

    return data["choices"][0]["message"]["content"]
