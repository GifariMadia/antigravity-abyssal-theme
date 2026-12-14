@echo off
setlocal EnableExtensions
chcp 65001 >nul

echo ============================================================
echo   Abyssal Pelagic Theme for Antigravity - INSTALL
echo   (Preload-Only ^| 100%% Local ^| Zero Network ^| Auto Backup)
echo ============================================================
echo.

call :FindNode
if errorlevel 1 goto :EndPause

REM Pastikan Antigravity sudah ditutup total agar app.asar tidak terkunci
tasklist /FI "IMAGENAME eq Antigravity.exe" /NH 2>nul | find /I "Antigravity.exe" >nul
if not errorlevel 1 (
  echo [!] Antigravity masih berjalan!
  echo     Tutup Antigravity sepenuhnya ^(termasuk ikon di system tray^) lalu jalankan install.bat lagi.
  echo.
  goto :EndPause
)

echo Menjalankan instalasi tema dari "%~dp0presets.json"...
echo.
"%NODE_EXE%" "%~dp0manage-theme.cjs" install %*
if errorlevel 1 (
  echo.
  echo [X] Instalasi gagal. Tidak ada perubahan permanen yang diterapkan.
  goto :EndPause
)

echo.
echo [OK] Selesai! Silakan buka ulang Antigravity.
echo      - Tekan Alt+Shift+T untuk On/Off tema kapan saja.
echo      - Klik tombol "Tema: On" di kanan atas untuk ganti preset atau mode animasi.
echo.
goto :EndPause

:FindNode
set "NODE_EXE="
for /f "delims=" %%I in ('where node 2^>nul') do (
  if not defined NODE_EXE set "NODE_EXE=%%I"
)
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles(x86)%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE_EXE if exist "%NVM_SYMLINK%\node.exe" set "NODE_EXE=%NVM_SYMLINK%\node.exe"
if not defined NODE_EXE if exist "%USERPROFILE%\scoop\shims\node.exe" set "NODE_EXE=%USERPROFILE%\scoop\shims\node.exe"

if not defined NODE_EXE (
  echo [X] Node.js 18+ tidak ditemukan.
  echo     Install Node.js LTS dari https://nodejs.org atau jalankan: winget install OpenJS.NodeJS.LTS
  exit /b 1
)
exit /b 0

:EndPause
echo.
pause
endlocal
