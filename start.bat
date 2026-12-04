@echo off
rem Double-click to play. Installs packages the first time, then starts the game in your browser.
cd /d "%~dp0"
if not exist node_modules goto install
goto run

:install
echo Installing packages - first run only...
call npm.cmd install
if errorlevel 1 goto failed

:run
echo Starting Octopush 3D - your browser will open. Close this window to stop the game.
call npm.cmd run dev
if errorlevel 1 goto failed
goto end

:failed
echo.
echo Something went wrong. Is Node.js installed? Get it from https://nodejs.org

:end
pause
