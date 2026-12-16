# Сборка StoryGameBuilder.exe / StoryGamePlayer.exe под Windows (PowerShell)
#   .\tools\build_exe.ps1
# Требуется установленный Go 1.21+ (https://go.dev/dl/).
# Для иконки в exe: go install github.com/akavel/rsrc@latest (и $env:GOPATH\bin в PATH).
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Srv  = Join-Path $Root "desktop\server"
$Web  = Join-Path $Srv "web"
$Dist = Join-Path $Root "dist"

Write-Host "· подготовка web\"
if (Test-Path $Web) { Remove-Item $Web -Recurse -Force }
New-Item -ItemType Directory -Path $Web -Force | Out-Null
New-Item -ItemType Directory -Path $Dist -Force | Out-Null
Copy-Item (Join-Path $Root "index.html") $Web
Copy-Item (Join-Path $Root "player.html") $Web
foreach ($d in @("css", "js", "assets", "docs", "examples")) {
  Copy-Item (Join-Path $Root $d) $Web -Recurse
}

# ---------- иконка в exe ----------
# rsrc собирает .syso, Go подмешивает его к бинарнику. Имя файла должно оканчиваться
# на _windows_amd64.syso, иначе Go его проигнорирует и exe соберётся без иконки.
$rsrc = Get-Command rsrc -ErrorAction SilentlyContinue
if (-not $rsrc) {
  $cand = Join-Path $env:GOPATH "bin\rsrc.exe"
  if (Test-Path $cand) { $rsrc = Get-Command $cand; $env:PATH = "$env:PATH;$(Split-Path $cand)" }
}
if (-not $rsrc) {
  Write-Host "· rsrc не найден — иконку встроить нечем" -ForegroundColor Yellow
  Write-Host "  поставьте: go install github.com/akavel/rsrc@latest" -ForegroundColor Yellow
}

function New-IconSyso($ico, $syso) {
  if (Test-Path $syso) { Remove-Item $syso -Force }
  if ($rsrc) {
    Write-Host "· иконка: $(Split-Path -Leaf $ico)"
    & rsrc -ico $ico -o $syso
  }
}

function Test-Icon($exe, $expect) {
  if (-not $exe -or -not (Test-Path $exe)) { return }
  $py = Get-Command python -ErrorAction SilentlyContinue
  if (-not $py) { $py = Get-Command py -ErrorAction SilentlyContinue }
  if (-not $py) { Write-Host "· python нет — иконку в exe не проверить"; return }
  $check = Join-Path $Root "tools\check_exe_icon.py"
  & $py.Source $check $exe --expect $expect
  if ($LASTEXITCODE -ne 0) {
    throw "Иконка не попала в $(Split-Path -Leaf $exe). Установите rsrc (go install github.com/akavel/rsrc@latest) и повторите сборку."
  }
}

Push-Location $Srv
$env:GOOS = "windows"; $env:GOARCH = "amd64"; $env:CGO_ENABLED = "0"

Write-Host "· сборка конструктора (Windows x64)"
New-IconSyso (Join-Path $Root "desktop\build\icon.ico") "rsrc_windows_amd64.syso"
go build -trimpath -ldflags "-H windowsgui -s -w" -o (Join-Path $Dist "StoryGameBuilder.exe") .
Test-Icon (Join-Path $Dist "StoryGameBuilder.exe") (Join-Path $Root "desktop\build\icon.ico")

Write-Host "· сборка плеера (Windows x64)"
Remove-Item "rsrc_windows_amd64.syso" -Force -ErrorAction SilentlyContinue
New-IconSyso (Join-Path $Root "desktop\build\icon-player.ico") "rsrcplayer_windows_amd64.syso"
go build -trimpath -ldflags "-H windowsgui -s -w" -o (Join-Path $Dist "StoryGamePlayer.exe") .
Remove-Item "rsrcplayer_windows_amd64.syso" -Force -ErrorAction SilentlyContinue
Test-Icon (Join-Path $Dist "StoryGamePlayer.exe") (Join-Path $Root "assets\player\icon-256.png")
Copy-Item (Join-Path $Root "desktop\build\icon-player.ico") (Join-Path $Dist "icon-player.ico") -Force

Pop-Location

Get-Item (Join-Path $Dist "StoryGameBuilder.exe"), (Join-Path $Dist "StoryGamePlayer.exe") |
  Select-Object Name, Length
Write-Host "Готово: dist\StoryGameBuilder.exe, dist\StoryGamePlayer.exe"
