@echo off
start /min "BNU-DESK AI Tracker Service" cmd /c "cd /d %~dp0ai-tracker && python run.py --web"
start "BNU-DESK Web App" cmd /k "cd /d %~dp0web && npm run dev"
timeout /t 3 /nobreak >nul
start "" http://127.0.0.1:5173/
