@echo off
setlocal EnableExtensions
chcp 65001 >nul

echo ============================================================
echo   Abyssal Pelagic Theme for Antigravity - RESTORE (ASLI)
echo ============================================================
echo.

call :FindNode
if errorlevel 1 goto :EndPause

REM Pastikan Antigravity sudah ditutup total sebelum mengembalikan app.asar
tasklist /FI "IMAGENAME eq Antigravity.exe" /NH 2>nul | find /I "Antigravity.exe" >nul
if not errorlevel 1 (
  echo [!] Antigravity masih berjalan!
  echo     Tutup Antigravity sepenuhnya ^(termasuk ikon di system tray^) lalu jalankan restore.bat lagi.
  echo.
  goto :EndPause
)

echo Mengembalikan app.asar Antigravity ke backup asli ^(dengan verifikasi SHA-256^)...
echo.
"%NODE_EXE%" "%~dp0manage-theme.cjs" restore %*
if errorlevel 1 (
  echo.
  echo [X] Restore gagal. File aplikasi tidak diubah.
  goto :EndPause
)

echo.
echo [OK] Antigravity berhasil dikembalikan ke kondisi asli!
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
  exit /b 1
)
exit /b 0

:EndPause
echo.
pause
endlocal
