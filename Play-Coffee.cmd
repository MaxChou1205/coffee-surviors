@echo off
rem Single-player launcher: no Docker needed. Game settings: game-config.js. Save: saves\state.json
cd /d "%~dp0"
set PY=python
where py >nul 2>&1 && set PY=py -3
%PY% -X utf8 scripts\prepare-client.py || goto :fail
start "" http://127.0.0.1:8787/
%PY% play.py
goto :eof
:fail
echo Client preparation failed.
pause
