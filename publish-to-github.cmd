@echo off
setlocal

cd /d "%~dp0"

echo.
echo ===== Paper Agent Publish =====
echo.

git rev-parse --is-inside-work-tree >nul 2>nul
if errorlevel 1 (
  echo This folder is not a Git repository.
  echo.
  pause
  exit /b 1
)

set "STATUS_FILE=%TEMP%\paper-agent-git-status.txt"
git status --porcelain > "%STATUS_FILE%"

for %%A in ("%STATUS_FILE%") do set "STATUS_SIZE=%%~zA"

if "%STATUS_SIZE%"=="0" (
  del "%STATUS_FILE%" >nul 2>nul
  echo No local changes detected.
  echo.
  pause
  exit /b 0
)

echo Changes to publish:
type "%STATUS_FILE%"
del "%STATUS_FILE%" >nul 2>nul
echo.

set "COMMIT_MSG=%*"
if not defined COMMIT_MSG (
  set /p "COMMIT_MSG=Commit message (blank = auto): "
)

if not defined COMMIT_MSG (
  for /f %%I in ('powershell -NoProfile -Command "(Get-Date).ToString(\"yyyy-MM-dd HH:mm\")"') do set "NOW_TEXT=%%I"
  set "COMMIT_MSG=update project %NOW_TEXT%"
)

echo.
echo Running git add -A ...
git add -A
if errorlevel 1 (
  echo git add failed.
  echo.
  pause
  exit /b 1
)

echo Running git commit -m "%COMMIT_MSG%" ...
git commit -m "%COMMIT_MSG%"
if errorlevel 1 (
  echo git commit failed.
  echo.
  pause
  exit /b 1
)

echo Running git push origin main ...
git push origin main
if errorlevel 1 (
  echo git push failed. Check network or repository permission.
  echo.
  pause
  exit /b 1
)

echo.
echo Publish completed. Wait for Vercel deployment to become Ready.
echo.
pause
exit /b 0
