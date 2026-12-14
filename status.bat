@echo off
setlocal EnableExtensions
chcp 65001 >nul

echo ============================================================
echo   Abyssal Pelagic Theme - STATUS ^& DRY-RUN VERIFY
echo   (Read-Only: tidak mengubah file aplikasi apa pun)
echo ============================================================
echo.

set "NODE_EXE="
for /f "delims=" %%I in ('where node 2^>nul') do (
  if not defined NODE_EXE set "NODE_EXE=%%I"
)
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"

if not defined NODE_EXE (
  echo [X] Node.js 18+ tidak ditemukan.
  pause
  exit /b 1
)

"%NODE_EXE%" "%~dp0manage-theme.cjs" status %*
echo.
echo --- Dry-Run Verify ---
"%NODE_EXE%" "%~dp0manage-theme.cjs" verify %*
echo.
pause
endlocal
