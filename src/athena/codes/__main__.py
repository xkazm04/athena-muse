"""`uv run python -m athena.codes`: writes the registry for the window's catalog test (run it from the
repository's root after adding or changing a code)."""

from __future__ import annotations

from athena.codes import EXPORT, REGISTRY, export_text


def main() -> None:
    EXPORT.write_text(export_text(), encoding="utf-8", newline="\n")
    print(f"{len(REGISTRY)} codes written to {EXPORT.as_posix()}")


if __name__ == "__main__":
    main()
