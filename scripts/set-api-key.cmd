@echo off
rem Asks for your setlist.fm API key and sets SETLISTFM_API_KEY for your
rem Windows account. Runs set-api-key.ps1, even where PowerShell's execution
rem policy blocks scripts. Double-click it, or run it from a terminal.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0set-api-key.ps1"
rem Keep the window open when started by double-clicking.
echo %cmdcmdline% | find /i "%~0" >nul && pause
