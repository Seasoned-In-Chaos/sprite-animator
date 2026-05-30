@echo off
title Sprite Animator - Client + Server
echo ============================================
echo   Sprite Animator - Starting Client+Server
echo ============================================
echo.

echo [1/2] Starting backend (FastAPI on :8000)...
start "Sprite Animator - Server" cmd /c "cd /d D:\code\sprite-animator\backend && venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000"

timeout /t 3 /nobreak >nul

echo [2/2] Starting frontend (Vite on :5173)...
start "Sprite Animator - Client" cmd /c "cd /d D:\code\sprite-animator && npm run dev"

echo.
echo  Server:  http://localhost:8000
echo  Client:  http://localhost:5173
echo.
echo  Close the two windows to stop, or press Ctrl+C here.
pause
