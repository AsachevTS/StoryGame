#!/usr/bin/env python3
"""Сборка релизных архивов из готовых файлов в dist/.

    python3 tools/make_release.py

Что делает:
  1) берёт версию и метку сборки из desktop/server/main.go;
  2) складывает три комплекта: Windows x64, Linux x64, веб-версия;
  3) упаковывает их в dist/StoryGame-<версия>-*.zip;
  4) проверяет архивы: распаковывает обратно, сверяет sha256 и заново читает иконку
     из извлечённого exe (чтобы в архив не попал файл без иконки);
  5) пишет dist/SHA256SUMS.txt.

Ничего не собирает — бинарники должны быть уже готовы (tools/build_exe.sh all).
"""
import hashlib
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
RELEASE = ROOT / "release"
EXAMPLES = ROOT / "examples"


def version():
    src = (ROOT / "desktop" / "server" / "main.go").read_text(encoding="utf-8")
    ver = re.search(r'^const appVersion = "([^"]+)"', src, re.M)
    build = re.search(r'^const buildStamp = "([^"]+)"', src, re.M)
    if not ver or not build:
        sys.exit("в desktop/server/main.go нет appVersion или buildStamp")
    return ver.group(1), build.group(1)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def need(*paths):
    for p in paths:
        if not pathlib.Path(p).is_file():
            sys.exit("нет файла %s — сначала соберите: ./tools/build_exe.sh all" % p)


TRANSIENT = ("*-version.txt", "*-version-info.txt")


def clean_dist():
    """Убирает из dist файлы, которые пишет при запуске сам exe.

    StoryGameBuilder-version.txt и *-version-info.txt появляются рядом с работающим
    бинарником (адрес, порт, версия). В поставку они не входят, но остаются после
    локальных прогонов и путаются под руку при скачивании.
    """
    removed = []
    for pattern in TRANSIENT:
        for path in DIST.glob(pattern):
            path.unlink()
            removed.append(path.name)
    if removed:
        print("· убрал служебные файлы запуска: %s" % ", ".join(sorted(removed)))


def check_versions(ver, build):
    """Сверяет, что везде — в VERSION.txt, version.js и внутри самих бинарников — одна версия.

    Бинарник проверяется поиском строки: appVersion и buildStamp вкомпилированы
    в файл, поэтому по ним видно, что exe собран из текущего кода, а не остался
    от прошлой сборки. Иначе можно собрать архивы с прошлогодним exe и не заметить.
    """
    problems = []

    ver_txt = (DIST / "VERSION.txt").read_text(encoding="utf-8")
    if "version: %s" % ver not in ver_txt:
        problems.append("VERSION.txt: нет строки «version: %s»" % ver)
    if "build:   %s" % build not in ver_txt:
        problems.append("VERSION.txt: нет строки «build: %s»" % build)

    vjs = ROOT / "desktop" / "server" / "web" / "js" / "version.js"
    if vjs.is_file():
        js = vjs.read_text(encoding="utf-8")
        if "SG.VERSION = '%s'" % ver not in js:
            problems.append("web/js/version.js: версия не %s" % ver)
        if "SG.BUILD = '%s'" % build not in js:
            problems.append("web/js/version.js: метка сборки не %s" % build)
    else:
        problems.append("нет web/js/version.js — web/ не подготовлен сборкой")

    for exe in (DIST / ("StoryGameBuilder-%s.exe" % ver), DIST / ("StoryGamePlayer-%s.exe" % ver)):
        data = exe.read_bytes()
        if ver.encode() not in data:
            problems.append("%s: внутри нет строки версии %s" % (exe.name, ver))
        if build.encode() not in data:
            problems.append("%s: внутри нет метки сборки %s" % (exe.name, build))

    if problems:
        print("\nВерсии не сходятся:")
        for p in problems:
            print("  ✘", p)
        print("\nСкорее всего exe остались от прошлой сборки — пересоберите: ./tools/build_exe.sh all")
        sys.exit(1)
    print("· версии сходятся: %s (%s) в VERSION.txt, version.js и обоих бинарниках" % (ver, build))


def check_archive_contents(arch, ver, build):
    """Проверяет то, что внутри архива, а не только контрольные суммы.

    Суммы доказывают, что архив не побился при упаковке, но не что в нём свежие
    файлы и правильная версия в инструкции.
    """
    problems = []
    with zipfile.ZipFile(arch) as z:
        names = z.namelist()
        for bad in names:
            if pathlib.Path(bad).name.endswith(("-version.txt", "-version-info.txt")):
                problems.append("%s: служебный файл в поставке — %s" % (arch.name, bad))
        if any(n.endswith("/js/version.js") for n in names):
            vjs = next(n for n in names if n.endswith("/js/version.js"))
            js = z.read(vjs).decode("utf-8")
            if "SG.VERSION = '%s'" % ver not in js or "SG.BUILD = '%s'" % build not in js:
                problems.append("%s: в js/version.js не %s (%s)" % (arch.name, ver, build))
        if any(n.endswith("/VERSION.txt") for n in names):
            vt = z.read(next(n for n in names if n.endswith("/VERSION.txt"))).decode("utf-8")
            if "version: %s" % ver not in vt:
                problems.append("%s: в VERSION.txt не версия %s" % (arch.name, ver))
        if any(n.endswith("ЧИТАЙ-МЕНЯ.txt") for n in names):
            rm = z.read(next(n for n in names if n.endswith("ЧИТАЙ-МЕНЯ.txt"))).decode("utf-8")
            if ver not in rm:
                problems.append("%s: в инструкции нет версии %s" % (arch.name, ver))
        # в архивах с exe не должно быть одноимённых файлов разной версии
        for n in names:
            stem = pathlib.Path(n).name
            if stem.endswith(".exe") and ver not in stem:
                problems.append("%s: exe без версии в имени — %s" % (arch.name, n))
    return problems


READ_ME_WIN = """StoryGame Builder {ver} ({build}) — Windows x64
=========================================================

Что в папке
-----------
StoryGameBuilder-{ver}.exe   конструктор: сцены, условия, действия, экспорт игры
StoryGamePlayer-{ver}.exe    плеер: только играет, своего интерфейса сборки не имеет
icon-player.ico              иконка плеера — для ярлыка или «Сменить значок»
demo.storygame               пример игры для проверки плеера
run-{ver}.bat                запуск конструктора (сначала закрывает прежний экземпляр)
run-player-{ver}.bat         запуск плеера
VERSION.txt                  версия, метка сборки и контрольные суммы файлов
SHA256SUMS.txt               контрольные суммы архива

Запуск
------
Двойной клик по StoryGameBuilder-{ver}.exe. Exe — это локальный сервер: он поднимает
адрес 127.0.0.1:случайный_порт и открывает его в браузере. Поэтому в панели задач
во время работы виден браузер, а не отдельное окно. Закрывать — через страницу
(«Выход») или просто закрыть вкладку; сервер завершится сам.

Плеер: положите файл игры рядом с exe (в этой папке уже лежит demo.storygame) и
запустите StoryGamePlayer-{ver}.exe — на экране открытия появится кнопка «Открыть игру».
Файл игры можно положить и в подпапку game\\.

Проверка, что запустился нужный файл
------------------------------------
В шапке интерфейса видно версию и метку сборки: v{ver} от {build}. Если там другое —
запустился старый файл из другой папки. Рядом с exe создаётся
StoryGameBuilder-version.txt с адресом, портом и версией запущенного экземпляра.

Иконка
------
Иконка встроена в оба exe и проверяется при сборке. Если Проводник показывает
прежний значок — это кэш значков; скопируйте файл в другую папку, обновите окно
или выполните ie4uinit.exe -show. Ярлык помнит свою иконку: пересоздайте его либо
Свойства → Сменить значок → icon-player.ico из этой папки.

Без интернета
-------------
Всё работает офлайн: интерфейс, редактор и плеер лежат внутри exe.
"""

READ_ME_LINUX = """StoryGame Builder {ver} ({build}) — Linux x64
=======================================================

StoryGameBuilder   конструктор
StoryGamePlayer    плеер (тот же движок, режим определяется именем файла)

Запуск: ./StoryGameBuilder  (возможно, понадобится chmod +x)
Дальше как в Windows: поднимается локальный сервер на 127.0.0.1 и открывается браузер.
Файл игры кладётся рядом с бинарником или в подпапку game/.

SHA256SUMS.txt — контрольные суммы.
"""

READ_ME_WEB = """StoryGame Builder {ver} ({build}) — веб-версия
====================================================

Готовый статический сайт: index.html (конструктор), player.html (плеер),
css, js, assets, docs, examples.

Как разместить
--------------
1. Скопируйте содержимое папки на любой статический хостинг (nginx, GitHub Pages,
   Netlify, внутренний сервер) — сборка не требует бэкенда.
2. Откройте сайт по http(s). Открывать index.html прямо с диска (file://) не стоит:
   браузер блокирует часть запросов, и примеры/документация могут не подгрузиться.

Локальная проверка без хостинга
-------------------------------
    python3 -m http.server 8080
    # затем http://127.0.0.1:8080/index.html

Страницы
--------
index.html    конструктор, сохраняет проекты в браузере, экспортирует .storygame
player.html   плеер: открывает файл игры, в том числе по ссылке ?game=путь/к/файлу

Для настольной версии без браузера используйте сборку win64/linux64.
"""


def build_win(ver, build, stage):
    d = stage / ("StoryGame-%s-win64" % ver)
    d.mkdir(parents=True)
    shutil.copy2(DIST / ("StoryGameBuilder-%s.exe" % ver), d)
    shutil.copy2(DIST / ("StoryGamePlayer-%s.exe" % ver), d)
    shutil.copy2(DIST / "icon-player.ico", d)
    shutil.copy2(DIST / "VERSION.txt", d)
    shutil.copy2(DIST / ("run-%s.bat" % ver), d)
    (d / ("run-player-%s.bat" % ver)).write_text(
        "@echo off\r\n"
        "rem StoryGame Player %s (%s) -- stops any previous instance and starts this build\r\n"
        "taskkill /IM StoryGamePlayer.exe /F >nul 2>&1\r\n"
        "taskkill /IM StoryGamePlayer-%s.exe /F >nul 2>&1\r\n"
        "timeout /t 1 /nobreak >nul\r\n"
        "start \"\" \"%%~dp0StoryGamePlayer-%s.exe\"\r\n" % (ver, build, ver, ver),
        encoding="utf-8", newline="")
    if (EXAMPLES / "demo.storygame").is_file():
        shutil.copy2(EXAMPLES / "demo.storygame", d / "demo.storygame")
    (d / "ЧИТАЙ-МЕНЯ.txt").write_text(
        READ_ME_WIN.format(ver=ver, build=build), encoding="utf-8")
    return d


def build_linux(ver, build, stage):
    d = stage / ("StoryGame-%s-linux64" % ver)
    d.mkdir(parents=True)
    for name in ("StoryGameBuilder", "StoryGamePlayer"):
        src = DIST / name
        shutil.copy2(src, d / name)
        (d / name).chmod(0o755)
    (d / "ЧИТАЙ-МЕНЯ.txt").write_text(
        READ_ME_LINUX.format(ver=ver, build=build), encoding="utf-8")
    return d


def build_web(ver, build, stage):
    src = ROOT / "desktop" / "server" / "web"
    if not (src / "index.html").is_file():
        sys.exit("нет desktop/server/web — сначала соберите exe (он готовит web/)")
    d = stage / ("StoryGame-%s-web" % ver)
    shutil.copytree(src, d)
    (d / "ЧИТАЙ-МЕНЯ.txt").write_text(
        READ_ME_WEB.format(ver=ver, build=build), encoding="utf-8")
    return d


def zip_dir(folder, target):
    """Папка -> zip. Права файлов сохраняются: иначе после распаковки на Linux
    бинарники оказываются без +x и не запускаются."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for p in sorted(folder.rglob("*")):
            if not p.is_file():
                continue
            rel = p.relative_to(folder.parent).as_posix()
            info = zipfile.ZipInfo(rel, date_time=time.localtime(p.stat().st_mtime)[:6])
            info.create_system = 3  # unix: тогда external_attr читается как права
            mode = 0o755 if (p.stat().st_mode & 0o111) else 0o644
            info.external_attr = mode << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, p.read_bytes())
    return target


def verify_exe_icon(exe, expect):
    r = subprocess.run([sys.executable, str(ROOT / "tools" / "check_exe_icon.py"),
                        str(exe), "--expect", str(expect)],
                       capture_output=True, text=True)
    return r.returncode == 0, (r.stdout + r.stderr).strip()


def main():
    ver, build = version()
    need(DIST / ("StoryGameBuilder-%s.exe" % ver),
         DIST / ("StoryGamePlayer-%s.exe" % ver),
         DIST / "icon-player.ico",
         DIST / "VERSION.txt",
         DIST / ("run-%s.bat" % ver))

    clean_dist()
    check_versions(ver, build)

    others = sorted(p.name for p in DIST.glob("StoryGame-*.zip") if ver not in p.name)
    if others:
        print("· рядом лежат архивы других версий (не трогаю): %s" % ", ".join(others))

    if RELEASE.exists():
        shutil.rmtree(RELEASE)
    RELEASE.mkdir()

    stage = RELEASE / ("StoryGame-%s" % ver)
    stage.mkdir()
    folders = [build_win(ver, build, stage), build_linux(ver, build, stage),
               build_web(ver, build, stage)]

    archives = []
    for folder in folders:
        tag = folder.name.split("-", 2)[-1]
        arch = DIST / ("StoryGame-%s-%s.zip" % (ver, tag))
        if arch.exists():
            arch.unlink()
        zip_dir(folder, arch)
        archives.append(arch)
        size = arch.stat().st_size
        print("· %s  %.1f МБ  файлов %d" % (arch.name, size / 1048576,
                                            len([p for p in folder.rglob('*') if p.is_file()])))

    # проверка: распаковать каждый архив и убедиться, что внутри то же самое
    print("\n· проверка архивов")
    problems = []
    with tempfile.TemporaryDirectory() as tmp:
        for arch in archives:
            out = pathlib.Path(tmp) / arch.stem
            with zipfile.ZipFile(arch) as z:
                bad = z.testzip()
                if bad:
                    problems.append("%s: повреждён файл %s" % (arch.name, bad))
                z.extractall(out)
            folder = out / ("StoryGame-%s" % ver) if (out / ("StoryGame-%s" % ver)).is_dir() else out
            # в архиве верхняя папка — берём её как корень распакованного комплекта
            tops = [p for p in out.iterdir() if p.is_dir()]
            if len(tops) == 1:
                folder = tops[0]
            # сверяем всё, что лежит в исходной папке релиза
            src_folder = RELEASE / ("StoryGame-%s" % ver) / folder.name
            wrong = [p.name for p in src_folder.rglob("*") if p.is_file()
                     and sha256(p) != sha256(folder / p.relative_to(src_folder))]
            if wrong:
                problems.append("%s: не совпадает после распаковки: %s" % (arch.name, ", ".join(wrong)))

            for exe in folder.glob("*.exe"):
                expect = (ROOT / "assets" / "player" / "icon-256.png"
                          if "Player" in exe.name else ROOT / "desktop" / "build" / "icon.ico")
                ok, out_text = verify_exe_icon(exe, expect)
                print("  %s %s: %s" % ("✔" if ok else "✘", exe.name,
                                       out_text.splitlines()[-1].strip() if out_text else ""))
                if not ok:
                    problems.append("%s: %s" % (arch.name, out_text))
            with zipfile.ZipFile(arch) as z:
                execs = [pathlib.Path(i.filename).name for i in z.infolist()
                         if (i.external_attr >> 16) & 0o111]
            bad_names = check_archive_contents(arch, ver, build)
            if bad_names:
                problems.extend(bad_names)
                print("  ✘ %s: содержимое не сходится" % arch.name)
            else:
                print("  ✔ %s: версия %s (%s) в файлах и инструкции%s"
                      % (arch.name, ver, build,
                         (", +x записан у: " + ", ".join(execs)) if execs else ""))

    # SHA256SUMS
    lines = ["# StoryGame %s (%s)" % (ver, build), ""]
    for path in archives:
        lines.append("%s  %s" % (sha256(path), path.name))
    for name in ("StoryGameBuilder-%s.exe" % ver, "StoryGamePlayer-%s.exe" % ver,
                 "icon-player.ico", "VERSION.txt"):
        p = DIST / name
        if p.is_file():
            lines.append("%s  %s" % (sha256(p), name))
    (DIST / "SHA256SUMS.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n· dist/SHA256SUMS.txt записан")

    if problems:
        print("\nПРОБЛЕМЫ:")
        for p in problems:
            print("  ✘", p)
        return 1
    print("\nГотово: %d архива в dist/" % len(archives))
    return 0


if __name__ == "__main__":
    sys.exit(main())
