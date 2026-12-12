@echo off
setlocal
cd /d "%~dp0.."
echo ============================================================================
echo   Google Flow Feature-Film Studio v2.3.0 — Windows Quick Launcher
echo ============================================================================

if not exist "dist\index.html" (
  where npm >nul 2>nul
  if %ERRORLEVEL% neq 0 (
    echo For zero-install portable mode, download Google-Flow-Film-Studio-2.3.0-Windows-Portable.exe from GitHub Releases.
    pause
    exit /b 1
  )
  if not exist "node_modules" (
    echo Installing studio web dependencies once...
    call npm install
  )
  echo Building static studio bundle...
  call npm run build
)

where npx >nul 2>nul
if %ERRORLEVEL% equ 0 (
  echo Launching Google Flow Feature-Film Studio at http://127.0.0.1:4173 ...
  start "" "http://127.0.0.1:4173"
  call npx vite preview --port 4173 --host 127.0.0.1
) else (
  start "" "dist\index.html"
)
