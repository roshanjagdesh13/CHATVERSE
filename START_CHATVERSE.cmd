@echo off
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0START_CHATVERSE.ps1" %*
if errorlevel 1 pause
