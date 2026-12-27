"""A shell no test may be changed by, for the suite and for the child pytest it starts."""

from __future__ import annotations

from pathlib import Path


def hostile(tmp: Path) -> dict[str, str]:
    """A shell a developer might really have: synthetic keys, an engine choice, addresses in the
    documentation ranges (never routed), proxies, and paths that do not exist."""
    nowhere = str(tmp / "nowhere")
    return {
        "META_API_KEY": "synthetic-meta-key-not-real",
        "ANTHROPIC_API_KEY": "synthetic-anthropic-key-not-real",
        "OPENAI_API_KEY": "synthetic-openai-key-not-real",
        "ATHENA_ENGINE": "muse",
        "ATHENA_MODEL": "synthetic-model",
        "META_MODEL": "synthetic-model",
        "META_BASE_URL": "https://192.0.2.10/v1",
        "ANTHROPIC_BASE_URL": "https://192.0.2.11",
        "ATHENA_LOCAL_URL": "http://192.0.2.12:11434/v1",
        "ATHENA_LOCAL_MODEL": "synthetic-model",
        "ATHENA_CLAUDE_TOOLS": "0",
        "ATHENA_PLAYBOOKS": nowhere,
        "ATHENA_MUSE": nowhere,
        "ATHENA_CHROME": nowhere,
        "ATHENA_TOKEN": "synthetic-token",
        "ATHENA_DATA_DIR": nowhere,
        "ATHENA_EXTRA_ORIGINS": "http://192.0.2.13",
        "HTTP_PROXY": "http://203.0.113.20:3128",
        "HTTPS_PROXY": "http://203.0.113.20:3128",
        "ALL_PROXY": "socks5://203.0.113.21:1080",
        "NO_PROXY": "",
        "SSL_CERT_FILE": nowhere,
        "SSL_CERT_DIR": nowhere,
        "REQUESTS_CA_BUNDLE": nowhere,
        "CURL_CA_BUNDLE": nowhere,
    }
