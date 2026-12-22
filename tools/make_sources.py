#!/usr/bin/env python3
"""Архив исходников для сборки: dist/StoryGame-<версия>-src.zip.

    python3 tools/make_sources.py            # собрать архив
    python3 tools/make_sources.py --check    # только показать, что войдёт

В архив попадает всё, что нужно, чтобы собрать exe с нуля: приложение
(index.html, player.html, css/, js/, assets/), Go-оболочка (desktop/),
иконки (desktop/build/), скрипты сборки и тесты (tools/), документация (docs/)
и примеры (examples/).

НЕ попадают:
  * dist/, release/               — это результаты сборки;
  * desktop/server/web/, desktop/web/ — сгенерированные копии приложения
    (их заново создают tools/build_exe.sh, tools/build_exe.ps1 и
    desktop/sync-web.js при каждом запуске);
  * *.syso, tools/__pycache__, tools/_tmp_inv.html — служебный мусор.

В корне архива лежит СБОРКА.md с краткими шагами сборки.
"""
import hashlib
import pathlib
import re
import stat
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

FILES = ["README.md", "index.html", "player.html"]
DIRS = ["css", "js", "assets", "docs", "examples", "desktop", "tools"]

# Пути (от корня), которые в архив не входят: папки целиком или отдельные файлы
SKIP_PREFIXES = (
    "desktop/server/web/",
    "desktop/web/",
    "tools/__pycache__/",
)
SKIP_NAMES = {"_tmp_inv.html", "Thumbs.db", "desktop.ini"}
SKIP_SUFFIXES = (".syso", ".pyc", ".pyo")

BUILD_NOTE = """StoryGame Builder {ver} ({build}) — исходники для сборки
=========================================================

Что нужно
---------
* Go 1.21+ — https://go.dev/dl/
* rsrc — утилита, встраивает иконку в exe (по желанию, но без неё exe
  соберётся с иконкой по умолчанию):
      go install github.com/akavel/rsrc@latest
  и добавьте %GOPATH%\\bin (обычно %USERPROFILE%\\go\\bin) в PATH.
* Python 3 — нужен скриптам сборки для проверки иконки и упаковки релиза.
  Если python нет, скрипт просто предупредит.

Windows (PowerShell)
--------------------
    cd <распакованная папка>
    .\\tools\\build_exe.ps1

Готовые файлы: dist\\StoryGameBuilder.exe и dist\\StoryGamePlayer.exe.

Linux / macOS
-------------
    ./tools/build_exe.sh all       # exe для Windows + бинарники для Linux
    ./tools/build_exe.sh windows   # только exe для Windows
    ./tools/build_exe.sh linux     # только бинарники для Linux

Готовые файлы: dist/StoryGameBuilder.exe, dist/StoryGamePlayer.exe
(и dist/StoryGameBuilder, dist/StoryGamePlayer для Linux).

Что где лежит
-------------
  index.html, player.html   страницы конструктора и плеера
  css/, js/, assets/        само приложение (чистый браузерный JS, без сборки)
  desktop/server/           Go-оболочка: встраивает web/ в бинарник и поднимает
                            локальный сервер на 127.0.0.1 (main.go, go.mod)
  desktop/build/            иконки программы (icon.ico, icon-player.ico, png)
  desktop/                  Electron-обёртка (main.js, package.json, sync-web.js)
  tools/                    сборка: build_exe.sh, build_exe.ps1, make_release.py,
                            bump_version.py; тесты: test_*.js, smoke_dom.js
  docs/                     документация: EXE.md — про сборку exe, FORMAT.md —
                            формат файла игры, PLAYER.md, RELEASE.md
  examples/                 примеры игр и проекта

Как это собирается
------------------
tools/build_exe.sh (и build_exe.ps1) копирует index.html, player.html, css,
js, assets, docs, examples в desktop/server/web — эту папку Go встраивает в
бинарник через //go:embed web, — затем встраивает иконку через rsrc и
вызывает go build. Поэтому desktop/server/web и desktop/web в архиве нет:
их каждый раз создаёт скрипт сборки. Для ручной сборки см. docs/EXE.md,
раздел «Ручная сборка» (сначала нужно сделать те же копии в web/).

Проверка
--------
    node tools/test_logic.js        # модель, рантайм, валидация (нужен Node.js)
    node tools/smoke_dom.js         # интерфейс в jsdom (npm i jsdom)
    node tools/test_features25.js   # проверки последней версии

Релиз (после сборки exe)
------------------------
    python3 tools/make_release.py   # архивы win64/linux64/web + SHA256SUMS
    python3 tools/bump_version.py --check   # версия сходится в main.go и js/version.js

Пересобрать этот архив исходников:
    python3 tools/make_sources.py
"""


def version():
    src = (ROOT / "desktop" / "server" / "main.go").read_text(encoding="utf-8")
    ver = re.search(r'^const appVersion = "([^"]+)"', src, re.M)
    build = re.search(r'^const buildStamp = "([^"]+)"', src, re.M)
    if not ver or not build:
        sys.exit("в desktop/server/main.go нет appVersion или buildStamp")
    return ver.group(1), build.group(1)


def skipped(rel: str) -> bool:
    if rel.startswith(SKIP_PREFIXES):
        return True
    name = rel.rsplit("/", 1)[-1]
    if name in SKIP_NAMES or name.endswith(SKIP_SUFFIXES):
        return True
    return False


def collect():
    """Список (путь_от_корня, путь_на_диске) для архива, по порядку."""
    items = []
    for f in FILES:
        p = ROOT / f
        if not p.is_file():
            sys.exit("нет файла %s" % f)
        items.append((f, p))
    for d in DIRS:
        base = ROOT / d
        if not base.is_dir():
            sys.exit("нет папки %s" % d)
        for p in sorted(base.rglob("*")):
            if not p.is_file():
                continue
            rel = p.relative_to(ROOT).as_posix()
            if skipped(rel):
                continue
            items.append((rel, p))
    return items


def sha256(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main(argv):
    ver, build = version()
    items = collect()
    note = BUILD_NOTE.format(ver=ver, build=build).encode("utf-8")

    if "--check" in argv:
        print("версия %s (%s), файлов %d:" % (ver, build, len(items) + 1))
        for rel, _ in items:
            print("  " + rel)
        print("  СБОРКА.md (в корне архива)")
        return 0

    DIST.mkdir(exist_ok=True)
    out = DIST / ("StoryGame-%s-src.zip" % ver)
    root_name = "StoryGame-%s-src" % ver

    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        zi = zipfile.ZipInfo(root_name + "/СБОРКА.md", date_time=(2026, 12, 22, 0, 0, 0))
        zi.external_attr = (0o100644 & 0xFFFF) << 16
        zi.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(zi, note)

        for rel, path in items:
            arc = root_name + "/" + rel
            st = path.stat()
            zi = zipfile.ZipInfo.from_file(path, arcname=arc)
            # права сохраняем: после распаковки tools/build_exe.sh остаётся запускаемым
            mode = stat.S_IMODE(st.st_mode)
            zi.external_attr = ((stat.S_IFREG | mode) & 0xFFFF) << 16
            zi.compress_type = zipfile.ZIP_DEFLATED
            with open(path, "rb") as f:
                z.writestr(zi, f.read())

    # самопроверка: архив читается, build_exe.sh на месте и с правом запуска
    with zipfile.ZipFile(out) as z:
        bad = z.testzip()
        if bad:
            sys.exit("битая запись в архиве: %s" % bad)
        names = z.namelist()
        need = [n for n in names if n.endswith("/tools/build_exe.sh")]
        if not need:
            sys.exit("в архиве нет tools/build_exe.sh")
        mode = (z.getinfo(need[0]).external_attr >> 16) & 0o777
        if not mode & 0o111:
            sys.exit("tools/build_exe.sh в архиве без права запуска (mode %o)" % mode)

    print("· %s  %.1f МБ  файлов %d" % (out.name, out.stat().st_size / 1048576, len(names)))
    print("  sha256 %s" % sha256(out))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
