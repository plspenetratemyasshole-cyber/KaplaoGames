@echo off
chcp 65001 >nul
setlocal

where node >nul 2>nul
if errorlevel 1 (
  echo [DuelHost] Node.js is not installed or not in PATH.
  echo Please install Node.js 18+ from https://nodejs.org/
  pause
  exit /b 1
)

if not exist "%~dp0duel-host-config.json" (
  echo [DuelHost] First run detected. Creating duel-host-config.json from example...
  copy "%~dp0duel-host-config.example.json" "%~dp0duel-host-config.json" >nul
  echo [DuelHost] Please edit DuelHost\duel-host-config.json with your publicIp, gameServerSecret, and serverExePath.
  start "" notepad "%~dp0duel-host-config.json"
  pause
)

node "%~dp0duel-host-runner.mjs"
pause
