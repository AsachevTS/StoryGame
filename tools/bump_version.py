#!/usr/bin/env python3
"""Версия сборки в одном действии.

    python3 tools/bump_version.py 1.5.4 2026-12-16.4   # поднять версию
    python3 tools/bump_version.py --check               # только сверить, что всё сходится

Версия живёт в двух местах, и это главная причина расхождений: константы в
desktop/server/main.go (их печатает exe и VERSION.txt) и SG.VERSION/SG.BUILD в
js/version.js (их показывает интерфейс). Если поднять только одну — в шапке
интерфейса будет старая версия при новом файле, или наоборот. Поэтому обе
правятся здесь вместе, а --check пригодится в сборке и в ревью.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MAIN = ROOT / "desktop" / "server" / "main.go"
VJS = ROOT / "js" / "version.js"
VJS_WEB = ROOT / "desktop" / "server" / "web" / "js" / "version.js"


def read(path):
    if not path.is_file():
        sys.exit("нет файла %s" % path.relative_to(ROOT))
    return path.read_text(encoding="utf-8")


def current():
    src = read(MAIN)
    ver = re.search(r'^const appVersion = "([^"]*)"', src, re.M)
    build = re.search(r'^const buildStamp = "([^"]*)"', src, re.M)
    if not ver or not build:
        sys.exit("в main.go не найдены appVersion/buildStamp")
    return ver.group(1), build.group(1)


def set_main(ver, build):
    src = read(MAIN)
    src = re.sub(r'^const appVersion = "[^"]*"', 'const appVersion = "%s"' % ver, src, count=1, flags=re.M)
    src = re.sub(r'^const buildStamp = "[^"]*"', 'const buildStamp = "%s"' % build, src, count=1, flags=re.M)
    MAIN.write_text(src, encoding="utf-8")


def set_js(path, ver, build):
    if not path.is_file():
        return False
    js = read(path)
    js = re.sub(r"SG\.VERSION = '[^']*'", "SG.VERSION = '%s'" % ver, js, count=1)
    js = re.sub(r"SG\.BUILD = '[^']*'", "SG.BUILD = '%s'" % build, js, count=1)
    path.write_text(js, encoding="utf-8")
    return True


def check():
    ver, build = current()
    problems = []
    for path in (VJS, VJS_WEB):
        if not path.is_file():
            if path == VJS:
                problems.append("нет %s" % path.relative_to(ROOT))
            continue  # web/ появляется только после сборки — это не ошибка
        js = read(path)
        m_ver = re.search(r"SG\.VERSION = '([^']*)'", js)
        m_build = re.search(r"SG\.BUILD = '([^']*)'", js)
        if not m_ver or m_ver.group(1) != ver:
            problems.append("%s: версия %s, а в main.go %s"
                            % (path.relative_to(ROOT), m_ver.group(1) if m_ver else "?", ver))
        if not m_build or m_build.group(1) != build:
            problems.append("%s: метка сборки %s, а в main.go %s"
                            % (path.relative_to(ROOT), m_build.group(1) if m_build else "?", build))
    return ver, build, problems


def main(argv):
    if len(argv) >= 2 and argv[1] == "--check":
        ver, build, problems = check()
        if problems:
            print("версии не сходятся (main.go: %s от %s):" % (ver, build))
            for p in problems:
                print("  ✘", p)
            print("починить: python3 tools/bump_version.py %s %s" % (ver, build))
            return 1
        print("· версия %s (%s) совпадает в main.go и js/version.js" % (ver, build))
        return 0

    if len(argv) < 3:
        print("использование: bump_version.py <версия> <метка сборки> | --check")
        return 2
    ver, build = argv[1], argv[2]
    if not re.fullmatch(r"\d+\.\d+\.\d+", ver):
        sys.exit("версия должна быть вида 1.2.3, а не %s" % ver)

    old_ver, old_build = current()
    set_main(ver, build)
    touched = [MAIN]
    for path in (VJS, VJS_WEB):
        if set_js(path, ver, build):
            touched.append(path)

    # сразу сверяем: если что-то не переписалось, версия разъедется молча
    ver_now, build_now, problems = check()
    if problems or (ver_now, build_now) != (ver, build):
        for p in problems:
            print("  ✘", p)
        sys.exit("версия переписана не полностью — проверьте файлы вручную")

    print("· %s (%s) -> %s (%s)" % (old_ver, old_build, ver, build))
    for p in touched:
        print("   %s" % p.relative_to(ROOT))
    print("дальше: ./tools/build_exe.sh all && python3 tools/make_release.py")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
