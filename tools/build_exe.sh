#!/usr/bin/env bash
# Сборка исполняемого файла StoryGame Builder (Go-оболочка, один файл).
#   ./tools/build_exe.sh            -> dist/StoryGameBuilder.exe (Windows x64)
#   ./tools/build_exe.sh linux      -> dist/StoryGameBuilder (Linux x64)
#   ./tools/build_exe.sh all        -> обе платформы
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRV="$ROOT/desktop/server"
WEB="$SRV/web"
DIST="$ROOT/dist"
TARGET="${1:-windows}"

# версия и метка сборки берутся из main.go, чтобы имя файла не разошлось с содержимым
VER="$(sed -n 's/^const appVersion = "\(.*\)"$/\1/p' "$ROOT/desktop/server/main.go")"
BUILD="$(sed -n 's/^const buildStamp = "\(.*\)"$/\1/p' "$ROOT/desktop/server/main.go")"
VER="${VER:-0.0.0}"
BUILD="${BUILD:-unknown}"

# Go: берём из PATH, иначе из локальной папки sdk/
if ! command -v go >/dev/null 2>&1; then
  if [ -x "$ROOT/../sdk/go/bin/go" ]; then
    export GOROOT="$ROOT/../sdk/go"
    export PATH="$PATH:$GOROOT/bin"
  else
    echo "Не найден go. Установите Go 1.21+ или распакуйте его в ../sdk/go" >&2
    exit 1
  fi
fi
# rsrc кладёт иконку в exe; go install кладёт его в GOPATH/bin, а не в PATH
if ! command -v rsrc >/dev/null 2>&1; then
  for cand in "${GOPATH:-$HOME/gopath}/bin" "$HOME/go/bin"; do
    [ -x "$cand/rsrc" ] && PATH="$PATH:$cand"
  done
fi

export GOFLAGS=-mod=mod
export GOPATH="${GOPATH:-$HOME/gopath}"
if [ -z "${HOME:-}" ] && [ -w /tmp ]; then export HOME=/tmp; fi

echo "· подготовка web/"
rm -rf "$WEB"
mkdir -p "$WEB" "$DIST"
cp "$ROOT/index.html" "$ROOT/player.html" "$WEB/"
cp -r "$ROOT/css" "$ROOT/js" "$ROOT/assets" "$ROOT/docs" "$ROOT/examples" "$WEB/"

cd "$SRV"

# Иконка в exe: собираем .syso через rsrc и сразу проверяем, что она действительно в файле.
# Без этой проверки иконка может «потеряться» молча — тогда в Проводнике будет значок по умолчанию.
icon_syso() {
  local ico="$1" syso="$2"
  rm -f "$syso"
  if ! command -v rsrc >/dev/null 2>&1; then
    echo "· rsrc не найден — иконку в exe встроить нечем" >&2
    echo "  поставьте: go install github.com/akavel/rsrc@latest  (и добавьте \$GOPATH/bin в PATH)" >&2
    return 0
  fi
  rsrc -ico "$ico" -o "$syso"
}

check_icon() {
  local exe="$1" expect="$2"
  if [ "${SKIP_ICON_CHECK:-0}" = "1" ]; then
    echo "· проверка иконки пропущена (SKIP_ICON_CHECK=1)"
    return 0
  fi
  if ! command -v python3 >/dev/null 2>&1; then
    echo "· python3 нет — иконку в $(basename "$exe") не проверить"
    return 0
  fi
  if ! python3 "$ROOT/tools/check_exe_icon.py" "$exe" --expect "$expect"; then
    echo "" >&2
    echo "Иконка не попала в $(basename "$exe")." >&2
    echo "Скорее всего не установлен rsrc: go install github.com/akavel/rsrc@latest" >&2
    echo "Файл собран, но с иконкой по умолчанию. Установите rsrc и повторите сборку" >&2
    echo "(или запустите с SKIP_ICON_CHECK=1, если так и задумано)." >&2
    exit 1
  fi
}

build_windows() {
  icon_syso "$ROOT/desktop/build/icon.ico" rsrc_windows_amd64.syso
  echo "· сборка Windows x64"
  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 \
    go build -trimpath -ldflags "-H windowsgui -s -w" -o "$DIST/StoryGameBuilder.exe" .
  ls -l "$DIST/StoryGameBuilder.exe"
  check_icon "$DIST/StoryGameBuilder.exe" "$ROOT/desktop/build/icon.ico"
  cp -f "$DIST/StoryGameBuilder.exe" "$DIST/StoryGameBuilder-$VER.exe"
  echo "· копия с версией: StoryGameBuilder-$VER.exe"
  # плеер — своя сборка со своей иконкой: открывает player.html и .storygame
  rm -f rsrc_windows_amd64.syso
  icon_syso "$ROOT/desktop/build/icon-player.ico" rsrcplayer_windows_amd64.syso
  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 \
    go build -trimpath -ldflags "-H windowsgui -s -w" -o "$DIST/StoryGamePlayer.exe" .
  rm -f rsrcplayer_windows_amd64.syso
  check_icon "$DIST/StoryGamePlayer.exe" "$ROOT/assets/player/icon-256.png"
  cp -f "$DIST/StoryGamePlayer.exe" "$DIST/StoryGamePlayer-$VER.exe"
  # иконка отдельным файлом: пригодится для ярлыка и когда Проводник показывает старый значок
  cp -f "$ROOT/desktop/build/icon-player.ico" "$DIST/icon-player.ico"
  echo "· плеер: StoryGamePlayer.exe (+ icon-player.ico)"
}

build_linux() {
  rm -f rsrc_windows_amd64.syso rsrcplayer_windows_amd64.syso
  echo "· сборка Linux x64"
  GOOS=linux GOARCH=amd64 CGO_ENABLED=0 \
    go build -trimpath -ldflags "-s -w" -o "$DIST/StoryGameBuilder" .
  chmod +x "$DIST/StoryGameBuilder"
  ls -l "$DIST/StoryGameBuilder"
  # плеер под Linux — тот же бинарник под другим именем
  cp -f "$DIST/StoryGameBuilder" "$DIST/StoryGamePlayer"
  chmod +x "$DIST/StoryGamePlayer"
  echo "· плеер: StoryGamePlayer"
}

case "$TARGET" in
  windows|win) build_windows ;;
  linux) build_linux ;;
  all) build_windows; build_linux ;;
  *) echo "Неизвестная цель: $TARGET (windows | linux | all)" >&2; exit 1 ;;
esac

echo "· VERSION.txt и запуск"
{
  echo "StoryGame Builder"
  echo "version: $VER"
  echo "build:   $BUILD"
  echo "built:   $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo ""
  for f in "$DIST"/StoryGameBuilder*.exe "$DIST"/StoryGamePlayer*.exe "$DIST"/StoryGameBuilder "$DIST"/StoryGamePlayer; do
    [ -f "$f" ] || continue
    sum="$(sha256sum "$f" 2>/dev/null | cut -d" " -f1)"
    [ -n "$sum" ] || sum="$(shasum -a 256 "$f" | cut -d" " -f1)"
    echo "$(basename "$f")  $(wc -c < "$f" | tr -d " ") bytes  sha256 $sum"
  done
  echo ""
  echo "Если в шапке интерфейса не v$VER от $BUILD — запустился другой файл."
  echo "Сверьте строку exe в version.txt (рядом с exe или в %LOCALAPPDATA%\\StoryGameBuilder)."
} > "$DIST/VERSION.txt"
# Копии VERSION.txt под другими именами не нужны: в поставке достаточно одного файла,
# а лишняя копия потом путается со служебным StoryGameBuilder-version.txt, который
# пишет сам exe при запуске.
rm -f "$DIST/StoryGameBuilder-version-info.txt"

if [ -f "$DIST/StoryGameBuilder-$VER.exe" ]; then
  cat > "$DIST/run-$VER.bat" <<BAT
@echo off
rem StoryGame Builder $VER ($BUILD) -- stops any previous instance and starts this build
taskkill /IM StoryGameBuilder.exe /F >nul 2>&1
taskkill /IM StoryGameBuilder-$VER.exe /F >nul 2>&1
timeout /t 1 /nobreak >nul
start "" "%~dp0StoryGameBuilder-$VER.exe"
BAT
  echo "· запуск: run-$VER.bat"
fi

echo "Готово. Файлы в $DIST"
