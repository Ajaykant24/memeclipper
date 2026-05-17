@echo off
cd /d "%~dp0backend"
"%CD%\venv\Scripts\python.exe" -m pip install -r "%CD%\requirements.txt"
pause
