#!/usr/bin/env python3
"""Сборка автономного HTML-файла игры из .storygame.

    python3 tools/bundle.py examples/demo.storygame examples/demo.html [Заголовок] [--plain]

--plain пересобирает контейнер без gzip: нужно для старых браузеров и окружений
без DecompressionStream (например, jsdom в тестах).
"""
import base64
import gzip
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent

FILES = [
    "js/util.js", "js/richtext.js", "js/model.js", "js/cond.js", "js/actions.js",
    "js/runtime.js", "js/container.js", "js/player_ui.js", "js/player_boot.js",
]

TEMPLATE = """<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<style>{css}
html, body {{ margin: 0; height: 100%; background: #101216; }}
#app {{ height: 100%; }}
</style>
</head>
<body>
<div id="app"></div>
{scripts}
<script>window.__SG_GAME__="{payload}";</script>
<script>
  document.addEventListener("DOMContentLoaded", function () {{
    SG.playerBoot(document.getElementById("app"));
  }});
</script>
</body>
</html>
"""


MAGIC = b"SGF1"


def repack_plain(raw: bytes) -> bytes:
    """Пересобирает контейнер без сжатия: заголовок ast JSON + payload JSON."""
    if not raw.startswith(MAGIC):
        return raw  # уже JSON проекта, а не контейнер
    header_len = int.from_bytes(raw[4:8], "little")
    header = json.loads(raw[8:8 + header_len].decode("utf-8"))
    payload = raw[8 + header_len:]

    if header.get("encryption"):
        return raw  # зашифрованный файл пересобрать нельзя — нужен пароль

    if header.get("encoding") == "gzip":
        payload = gzip.decompress(payload)
        header["encoding"] = "json"

    header["title"] = header.get("title") or ""
    hb = json.dumps(header, ensure_ascii=False).encode("utf-8")
    return MAGIC + len(hb).to_bytes(4, "little") + hb + payload


def build(game_path: pathlib.Path, out_path: pathlib.Path, title: str | None = None,
          plain: bool = False) -> pathlib.Path:
    raw = game_path.read_bytes()
    if plain:
        raw = repack_plain(raw)
    payload = base64.b64encode(raw).decode("ascii")
    css = (ROOT / "css/player.css").read_text(encoding="utf-8")
    scripts = "\n".join("<script>\n" + (ROOT / n).read_text(encoding="utf-8") + "\n</script>" for n in FILES)
    html = TEMPLATE.format(title=title or game_path.stem, css=css, scripts=scripts, payload=payload)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html, encoding="utf-8")
    return out_path


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 1
    args = [a for a in argv[1:] if not a.startswith("--")]
    flags = {a for a in argv[1:] if a.startswith("--")}
    game = pathlib.Path(args[0])
    if not game.exists():
        print(f"Файл не найден: {game}")
        return 1
    out = pathlib.Path(args[1]) if len(args) > 1 else game.with_suffix(".html")
    title = args[2] if len(args) > 2 else None
    build(game, out, title, plain="--plain" in flags)
    print(f"Готово: {out} ({out.stat().st_size} байт)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
